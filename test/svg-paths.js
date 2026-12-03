// Reads the links of a drawn SVG back as geometry, for the tests that check what the eye sees (an arrowhead on a
// curve, a gap in a merged line): each <path class="arrow ..."> as its commands, its markers and a flattened polyline.
const num = /-?\d*\.?\d+(?:e-?\d+)?/gi;

// the commands of a path's d, absolute (the renderer writes only absolute M, L, H, V, Q, C, A)
function commands(d) {
  const out = [];
  for (const m of d.matchAll(/([MLHVQCAZ])([^MLHVQCAZ]*)/gi)) out.push({ c: m[1], v: (m[2].match(num) || []).map(Number) });
  return out;
}

// the path as pieces: each { kind: 'line' | 'curve', from, to, pts } with pts a flattened polyline
function pieces(d) {
  const out = [];
  let p = null, start = null;
  for (const { c, v } of commands(d)) {
    const C = c.toUpperCase();
    if (C === 'M') { p = { x: v[0], y: v[1] }; start = p; continue; }
    if (C === 'Z') { if (start) out.push({ kind: 'line', from: p, to: start, pts: [p, start] }); p = start; continue; }
    let to, pts;
    if (C === 'L') { to = { x: v[0], y: v[1] }; pts = [p, to]; out.push({ kind: 'line', from: p, to, pts }); }
    else if (C === 'H') { to = { x: v[0], y: p.y }; out.push({ kind: 'line', from: p, to, pts: [p, to] }); }
    else if (C === 'V') { to = { x: p.x, y: v[0] }; out.push({ kind: 'line', from: p, to, pts: [p, to] }); }
    else if (C === 'Q' || C === 'C') {
      const ctl = [];
      for (let i = 0; i + 1 < v.length; i += 2) ctl.push({ x: v[i], y: v[i + 1] });
      to = ctl[ctl.length - 1];
      const all = [p, ...ctl];
      pts = [];
      for (let k = 0; k <= 16; k++) pts.push(bezier(all, k / 16));
      out.push({ kind: 'curve', from: p, to, pts });
    } else if (C === 'A') {
      // the hops: a half circle over the line, from p to (x, y)
      to = { x: v[5], y: v[6] };
      const cx = (p.x + to.x) / 2, cy = (p.y + to.y) / 2, r = Math.hypot(to.x - p.x, to.y - p.y) / 2, a0 = Math.atan2(p.y - cy, p.x - cx);
      const sw = v[4] ? 1 : -1;
      pts = [];
      for (let k = 0; k <= 12; k++) { const a = a0 + sw * Math.PI * k / 12; pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) }); }
      out.push({ kind: 'curve', from: p, to, pts });
    } else continue;
    p = to;
  }
  return out;
}
function bezier(ps, t) {
  let q = ps;
  while (q.length > 1) q = q.slice(1).map((b, i) => ({ x: q[i].x + (b.x - q[i].x) * t, y: q[i].y + (b.y - q[i].y) * t }));
  return q[0];
}

// every link drawn in the SVG: { cls, d, end, start (marker ids, without the page prefix), pieces }
function links(svg) {
  const out = [];
  for (const m of svg.matchAll(/<path class="(arrow[^"]*)" d="([^"]*)"([^>]*)\/>/g)) {
    const end = /marker-end="url\(#([^)]*)\)"/.exec(m[3]), start = /marker-start="url\(#([^)]*)\)"/.exec(m[3]);
    out.push({ cls: m[1], d: m[2], end: end && end[1], start: start && start[1], pieces: pieces(m[2]) });
  }
  return out;
}

// how far back along the line a head reaches from the link's end, by its marker: the plain head (7 stroke widths of
// 1.2px, its tip at 9 of its 10 units), a main link's (11px, the same proportions) and a refused link's cross
const reach = id => /X$/.test(id) ? 14 : /Ms?$/.test(id) ? 9.9 : 7.56;

// the length of straight line from the end of the path back, until a curve or a turn
function straightBack(ps) {
  let len = 0, dir = null;
  for (let i = ps.length - 1; i >= 0; i--) {
    const s = ps[i];
    if (s.kind !== 'line') break;
    const l = Math.hypot(s.to.x - s.from.x, s.to.y - s.from.y);
    if (l < 1e-6) continue;
    const u = { x: (s.to.x - s.from.x) / l, y: (s.to.y - s.from.y) / l };
    if (dir && Math.abs(u.x * dir.x + u.y * dir.y - 1) > 1e-3) break;
    dir = dir || u;
    len += l;
  }
  return len;
}
const reverse = ps => [...ps].reverse().map(s => ({ ...s, from: s.to, to: s.from, pts: [...s.pts].reverse() }));

// the arrowheads that sit on a curve or a hop: [{ at: 'end' | 'start', marker, straight, reach, point }]
function headsOnCurves(svg) {
  const out = [];
  for (const l of links(svg)) {
    if (!l.pieces.length) continue;
    for (const [at, id, ps] of [['end', l.end, l.pieces], ['start', l.start, reverse(l.pieces)]]) {
      if (!id) continue;
      const straight = straightBack(ps), need = reach(id);
      if (straight < need - 0.15) out.push({ at, marker: id, straight: +straight.toFixed(2), reach: need, point: ps[ps.length - 1].to, d: l.d });
    }
  }
  return out;
}

const distToPolyline = (p, pts) => {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L)) : 0;
    best = Math.min(best, Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y));
  }
  return best;
};

module.exports = { commands, pieces, links, headsOnCurves, straightBack, reach, distToPolyline };

// The ends of drawn lines that touch nothing: a merged line drawn in pieces (each link of a bus draws only what is
// its own) must join up, every piece starting on a line already drawn, and every link must reach its boxes. An end
// is loose when it is farther than `tol` from every other drawn line, from every box's outline (`near` px: the gap a
// head or a link's end leaves short of a box) and from every zone's border. [{ point, d }]
function looseEnds(res, { tol = 0.8, near = 12 } = {}) {
  // (a sequence's messages stop 1.5px short of the lifelines, which end in the open; a key's sample line, 32px
  // level, stands alone in the legend)
  if (res.model.mode === 'sequence') return [];
  const sample = l => l.pieces.length === 1 && l.pieces[0].kind === 'line' && l.pieces[0].from.y === l.pieces[0].to.y && Math.abs(l.pieces[0].to.x - l.pieces[0].from.x - 32) < 0.01;
  const ls = links(res.svg).filter(l => l.pieces.length && !sample(l));
  const polys = ls.map(l => l.pieces.flatMap((p, i) => i ? p.pts.slice(1) : p.pts));
  const boxes = [...res.rm.nodes, ...res.rm.frames];
  const nearBox = p => boxes.some(b => p.x >= b.x - near && p.x <= b.x + b.w + near && p.y >= b.y - near && p.y <= b.y + b.h + near &&
    !(p.x > b.x + near && p.x < b.x + b.w - near && p.y > b.y + near && p.y < b.y + b.h - near));
  const out = [];
  ls.forEach((l, i) => {
    const ps = polys[i];
    for (const p of [ps[0], ps[ps.length - 1]]) {
      if (nearBox(p)) continue;
      if (polys.some((q, k) => k !== i && distToPolyline(p, q) <= tol)) continue;
      out.push({ point: { x: +p.x.toFixed(1), y: +p.y.toFixed(1) }, d: l.d });
    }
  });
  return out;
}
module.exports.looseEnds = looseEnds;
