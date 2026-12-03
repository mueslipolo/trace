import { CARD_RE } from '../tags.mjs';

// A curved link through a table, or brushing one (ELK's spline between two columns can bow into a tall table), gets a
// curve of its own, by the same rule as every curve of a data model: leaving its row level and reaching the other
// level (the side each end is on says which way), first with a short pull, then a longer one; failing that round the
// tables in its way, past both corners of each on the side nearer its straight course, in pieces level at every turn.
// The first that touches no table is kept; when none does, ELK's stays
/** @param {import('../types').Drawing} rm */
function rerouteCurves(rm) {
  const boxes = rm.nodes.filter(n => n.x !== undefined && n.kind !== 'junction');
  const hit = (b, r, m = 8) => sampleBez(b, 16).some((p, i, P) => i && boxes.some(n => {
    const g = n.id === r.e.a || n.id === r.e.b ? -2 : m;
    const q = { x: (p.x + P[i - 1].x) / 2, y: (p.y + P[i - 1].y) / 2 };
    return q.x > n.x - g && q.x < n.x + n.w + g && q.y > n.y - g && q.y < n.y + n.h + g;
  }));
  // a column referring to a key of its own table (a parent row): a bracket from one row to the other on the side of
  // the table with fewer links, so it never runs under the table nor among the links reaching it
  for (const r of rm.edges) {
    const e = r.e, n = e.a === e.b && e.aCol && e.bCol && !e.stub && boxes.find(m => m.id === e.a);
    if (!n || !n.cols) continue;
    const i1 = n.cols.findIndex(c => c.name === e.aCol), i2 = n.cols.findIndex(c => c.name === e.bCol);
    if (i1 < 0 || i2 < 0) continue;
    const rowY = i => n.y + n.rowTop + i * n.rowH + n.rowH / 2;
    const y1 = rowY(i1) + (i1 === i2 ? -4 : 0), y2 = rowY(i2) + (i1 === i2 ? 4 : 0);
    const ends = x => rm.edges.filter(o => o !== r && o.pts && (o.e.a === n.id || o.e.b === n.id) &&
      [o.pts[0], o.pts[o.pts.length - 1]].some(p => Math.abs(p.x - x) < 1.5 && p.y > n.y && p.y < n.y + n.h)).length;
    const K = Math.max(60, Math.abs(y2 - y1) * 0.6);
    const tryOn = d => { const x0 = d > 0 ? n.x + n.w : n.x; return [{ x: x0, y: y1 }, { x: x0 + d * K, y: y1 }, { x: x0 + d * K, y: y2 }, { x: x0, y: y2 }]; };
    const order = ends(n.x + n.w) <= ends(n.x) ? [1, -1] : [-1, 1];
    const b = order.map(tryOn).find(b => !hit(b, r)) || tryOn(order[0]);
    const d = b[1].x > b[0].x ? 1 : -1;
    r.bez = b; r.pts = sampleBez(b);
    if (e.lab) r.lab = { x: b[0].x + d * (K * 0.75 + 6), y: (y1 + y2) / 2 - e.lab.h / 2, anchor: d > 0 ? 'start' : 'end' };
  }
  for (const r of rm.edges) {
    if (!r.bez || !hit(r.bez, r) || r.e.a === r.e.b) continue;
    const A = boxes.find(n => n.id === r.e.a), B = boxes.find(n => n.id === r.e.b);
    if (!A || !B) continue;
    const p0 = r.bez[0], p3 = r.bez[r.bez.length - 1];
    const d0 = Math.abs(p0.x - A.x) < 1.5 ? -1 : 1, d3 = Math.abs(p3.x - B.x) < 1.5 ? -1 : 1;
    let got = null;
    for (const f of [0.45, 0.7, 1]) {
      const k = Math.max(60, Math.abs(p3.x - p0.x) * f);
      const b = [p0, { x: p0.x + d0 * k, y: p0.y }, { x: p3.x + d3 * k, y: p3.y }, p3];
      if (!hit(b, r)) { got = b; break; }
    }
    if (!got) {
      const obst = [];
      let way = [];
      for (let round = 0; round < 6 && !got; round++) {
        const pts = [p0, ...way, p3], b = [p0];
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1], c = pts[i], k = Math.max(30, Math.abs(c.x - a.x) * 0.5);
          const da = i === 1 ? d0 : Math.sign(c.x - a.x) || 1, dc = i === pts.length - 1 ? d3 : Math.sign(a.x - c.x) || -1;
          b.push({ x: a.x + da * k, y: a.y }, { x: c.x + dc * k, y: c.y }, c);
        }
        const blocking = boxes.find(n => n.id !== r.e.a && n.id !== r.e.b && sampleBez(b, 16).some(p => p.x > n.x - 8 && p.x < n.x + n.w + 8 && p.y > n.y - 8 && p.y < n.y + n.h + 8));
        if (!hit(b, r)) { got = b; break; }
        if (!blocking || obst.includes(blocking)) break;
        obst.push(blocking);
        // past both corners of each table in the way, on the side nearer the straight course, in the order met
        way = obst.slice().sort((u, v) => (u.x - v.x) * Math.sign(p3.x - p0.x)).flatMap(n => {
          const cx = n.x + n.w / 2, ly = p0.y + (p3.y - p0.y) * (cx - p0.x) / ((p3.x - p0.x) || 1);
          const wy = Math.abs(n.y + n.h - ly) <= Math.abs(n.y - ly) ? n.y + n.h + 22 : n.y - 22;
          const xs = [n.x - 22, n.x + n.w + 22].sort((u, v) => (u - v) * Math.sign(p3.x - p0.x));
          return xs.map(x => ({ x, y: wy }));
        });
      }
    }
    if (got) { r.bez = got; r.pts = sampleBez(got); }
  }
  // links into one key leave ELK's curve level and run together a while before they part: each arrives instead at a
  // small angle of its own, the angles shared out in the order the links come from (the height of the curve's last
  // turn before the key), so they meet only at the key and never cross there; an angle that would touch a table is not
  // taken. The same at a reference row that two links leave (two columns of one row referring out)
  // (grouped by table, side and row: ELK may set the ends on one row a few pixels apart)
  const eased = new Set();
  const groups = new Map(), rowOf = (n, y) => n && n.cols ? Math.max(0, Math.min(n.cols.length - 1, Math.floor((y - n.y - n.rowTop) / n.rowH))) : Math.round(y);
  for (const r of rm.edges) if (r.bez) for (const end of [0, 1]) {
    const p = end ? r.bez[r.bez.length - 1] : r.bez[0], id = end ? r.e.b : r.e.a, n = boxes.find(q => q.id === id);
    // (links share a stretch when they look alike where they share it: same dashes and colour, and the same mark at
    // this end, a key's bar or an arrowhead; what they show at their other ends does not matter here (the owner, 2026-12-02))
    const c = (r.e.tags || []).map(t => CARD_RE.exec(t)).find(Boolean);
    const look = [r.e.dashed, (r.e.tags || []).filter(t => /^(ok|bad|muted)$/.test(t)).join(','), c ? c[end ? 2 : 1] : '', end ? r.e.end : r.e.start].join('|');
    const k = Math.round(p.x) + ',' + rowOf(n, p.y) + ',' + id + ',' + look;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push({ r, end });
  }
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    // where each comes from: the last point the curve passes before this end
    const from = ({ r, end }) => end ? r.bez[Math.max(0, r.bez.length - 4)].y : r.bez[Math.min(r.bez.length - 1, 3)].y;
    g.sort((u, v) => from(u) - from(v));
    // they share a short straight stretch in front of the table (which carries the one mark they share) and join it as
    // railway tracks join at a switch: each curve comes in level, so it runs into the stretch with no corner, and the
    // links read as one line parting into several. Arriving at angles, the curves would meet in a point that reads as
    // an arrowhead or a crow's foot
    const STUB = 24;
    g.forEach(m => {
      let b = m.r.bez.map(p => ({ ...p }));
      if (!m.end) b.reverse();
      const n = rm.nodes.find(q => q.id === (m.end ? m.r.e.b : m.r.e.a)), out = n && Math.abs(b[b.length - 1].x - n.x) < 1.5 ? -1 : 1;
      // (all of them end on the row's centre, as one line)
      const e = b[b.length - 1] = n && n.cols ? { x: b[b.length - 1].x, y: n.y + n.rowTop + (rowOf(n, b[b.length - 1].y) + 0.5) * n.rowH } : b[b.length - 1];
      const s0 = { x: e.x + out * STUB, y: e.y };
      b = easeIn(b, s0, out);
      b.push({ x: s0.x - out * STUB / 3, y: e.y }, { x: s0.x - out * 2 * STUB / 3, y: e.y }, e);
      if (!m.end) b.reverse();
      if (!hit(b, m.r, 4)) { m.r.bez = b; m.r.pts = sampleBez(b); eased.add(m.r.e.i + ',' + m.end); }
    });
  }
  // every other end at a table comes in the same way, level and gently: a curve climbing steeply to the last moment
  // would hook into the row (a link referring to its own table is a bracket already)
  for (const r of rm.edges) if (r.bez && r.e.a !== r.e.b) for (const end of [0, 1]) {
    if (eased.has(r.e.i + ',' + end)) continue;
    let b = r.bez.map(p => ({ ...p }));
    if (!end) b.reverse();
    const n = boxes.find(q => q.id === (end ? r.e.b : r.e.a)), z = b[b.length - 1];
    if (!n || !n.cols || !(Math.abs(z.x - n.x) < 1.5 || Math.abs(z.x - n.x - n.w) < 1.5)) continue;
    b = easeIn(b, z, Math.abs(z.x - n.x) < 1.5 ? -1 : 1);
    if (!end) b.reverse();
    if (!hit(b, r, 4)) { r.bez = b; r.pts = sampleBez(b); }
  }
}
// A curve made to end at s0 coming in level, from the side out (+1: from the right), with room to flatten: it is cut
// where it stands far enough from s0 to come down to it gently (at least 48px out, and more the higher it has to come
// down, up to 120px), and from there one S-shaped piece takes it in. Too short to cut, its last control point is only
// made level
function easeIn(b, s0, out) {
  b = b.map(p => ({ ...p }));
  const cut = cutBez(b, p => (p.x - s0.x) * out >= Math.max(48, Math.min(120, 1.3 * Math.abs(p.y - s0.y))));
  if (cut) {
    const { head, Q, T } = cut, k = Math.abs(Q.x - s0.x) * 0.5;
    return [...head, { x: Q.x + T.x * k, y: Q.y + T.y * k }, { x: s0.x + out * k, y: s0.y }, { ...s0 }];
  }
  b[b.length - 1] = { ...s0 };
  const P = b[b.length - 4], c = b[b.length - 2], room = (P.x - s0.x) * out;
  c.x = s0.x + out * Math.max(0, room * 0.6); c.y = s0.y;
  return b;
}
// A curve (a start, then three points per cubic piece) cut at the point nearest its end, going back along it, where
// ok(point) holds: the part before it (its points, ending on that point), the point, and the way the curve runs there
// (a unit vector, toward the end). Null when no point of it will do
function cutBez(b, ok, per = 24) {
  const at = (p0, p1, p2, p3, t) => {
    const u = 1 - t, l = (a, c) => ({ x: a.x * u + c.x * t, y: a.y * u + c.y * t });
    const a = l(p0, p1), m = l(p1, p2), c = l(p2, p3), d = l(a, m), f = l(m, c), q = l(d, f);
    return { left: [a, d, q], q, dir: { x: f.x - d.x, y: f.y - d.y } };
  };
  for (let j = (b.length - 1) / 3 - 1; j >= 0; j--) {
    const [p0, p1, p2, p3] = b.slice(3 * j, 3 * j + 4);
    for (let k = per; k >= 0; k--) {
      const s = at(p0, p1, p2, p3, k / per);
      if (!ok(s.q)) continue;
      let T = s.dir, len = Math.hypot(T.x, T.y);
      if (len < 1e-6) { T = { x: p3.x - p0.x, y: p3.y - p0.y }; len = Math.hypot(T.x, T.y) || 1; }
      const head = k === 0 ? b.slice(0, 3 * j + 1).map(p => ({ ...p })) : [...b.slice(0, 3 * j + 1).map(p => ({ ...p })), ...s.left];
      return { head, Q: s.q, T: { x: T.x / len, y: T.y / len } };
    }
  }
  return null;
}
function sampleBez(b, per = 12) {
  const out = [{ ...b[0] }];
  for (let i = 1; i + 2 < b.length; i += 3) {
    const p0 = b[i - 1], p1 = b[i], p2 = b[i + 1], p3 = b[i + 2];
    for (let k = 1; k <= per; k++) {
      const t = k / per, u = 1 - t;
      out.push({ x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x, y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y });
    }
  }
  return out;
}
export { rerouteCurves, sampleBez };
