import { simplifyPts } from '../geometry.mjs';


// Two links whose stretches run side by side closer than 8px (or on top of each other) are pulled apart to
// 12px. Only a stretch in the middle of a link moves (the one that has a bend at each end), by sliding
// sideways; the stretches before and after it follow. Nothing moves when it would run into a node or leave
// a stub shorter than 8px. Merged buses stay as they are.

function separateParallels(rm) {
  const NEAR = 8, GOAL = 12, MINSTUB = 10;     // (10px: a turn closer to a box reads as part of it)
  const eq = (a, b) => Math.abs(a - b) < 0.5;
  const segsOf = () => {
    const out = [];
    for (const r of rm.edges) {
      if (r.merged || r.e.rail || r.e.lifeline || r.e.divider || !r.pts || r.pts.length < 4) continue;
      r.pts = simplifyPts(r.pts);
      const q = r.pts;
      for (let i = 1; i + 2 < q.length; i++) {
        const a = q[i], b = q[i + 1];
        if (eq(a.x, b.x) && !eq(a.y, b.y)) out.push({ r, i, v: true, c: a.x, lo: Math.min(a.y, b.y), hi: Math.max(a.y, b.y) });
        else if (eq(a.y, b.y) && !eq(a.x, b.x)) out.push({ r, i, v: false, c: a.y, lo: Math.min(a.x, b.x), hi: Math.max(a.x, b.x) });
      }
    }
    // the first and last stretch too: they slide along the side of their node, when it has room
    for (const r of rm.edges) {
      if (r.merged || r.e.rail || r.e.lifeline || r.e.divider || !r.pts || r.pts.length < 3) continue;
      const q = r.pts, n = q.length;
      for (const [i, at] of [[0, q[0]], [n - 2, q[n - 1]]]) {
        const node = nodeAt(at);
        if (!node || node.cols || node.span) continue;
        const a = q[i], b = q[i + 1];
        if (eq(a.x, b.x) && !eq(a.y, b.y)) out.push({ r, i, v: true, c: a.x, lo: Math.min(a.y, b.y), hi: Math.max(a.y, b.y), end: i === 0 ? 'start' : 'end', node });
        else if (eq(a.y, b.y) && !eq(a.x, b.x)) out.push({ r, i, v: false, c: a.y, lo: Math.min(a.x, b.x), hi: Math.max(a.x, b.x), end: i === 0 ? 'start' : 'end', node });
      }
    }
    return out;
  };
  const nodeAt = p => rm.nodes.find(n => n.x !== undefined && p.x >= n.x - 1.5 && p.x <= n.x + n.w + 1.5 && p.y >= n.y - 1.5 && p.y <= n.y + n.h + 1.5);
  const allSegs = () => {   // every stretch of every link, to measure against
    const out = [];
    for (const r of rm.edges) {
      if (r.e.rail || r.e.lifeline || r.e.divider || !r.pts) continue;
      for (let i = 1; i < r.pts.length; i++) {
        const a = r.pts[i - 1], b = r.pts[i];
        if (eq(a.x, b.x) && !eq(a.y, b.y)) out.push({ r, v: true, c: a.x, lo: Math.min(a.y, b.y), hi: Math.max(a.y, b.y) });
        else if (eq(a.y, b.y) && !eq(a.x, b.x)) out.push({ r, v: false, c: a.y, lo: Math.min(a.x, b.x), hi: Math.max(a.x, b.x) });
      }
    }
    return out;
  };
  // (6px, the clearance every link keeps from a node it does not serve)
  const hitsNode = (a, b) => rm.nodes.some(n => n.x !== undefined && Math.min(a.x, b.x) < n.x + n.w + 6 && n.x - 6 < Math.max(a.x, b.x) && Math.min(a.y, b.y) < n.y + n.h + 6 && n.y - 6 < Math.max(a.y, b.y));
  for (let pass = 0; pass < 6; pass++) {
    let moved = false;
    const mov = segsOf();
    for (const s of mov) {
      const q = s.r.pts;
      if (s.end) { if (slideEnd(s)) moved = true; continue; }
      if (!q[s.i + 2] || !q[s.i - 1]) continue;
      const others = allSegs().filter(o => o.r !== s.r && o.v === s.v && Math.min(s.hi, o.hi) - Math.max(s.lo, o.lo) > 6 && Math.abs(o.c - s.c) < NEAR);
      if (!others.length) continue;
      // the side with more room, away from the nearest neighbour
      const o = others.sort((x, y) => Math.abs(x.c - s.c) - Math.abs(y.c - s.c))[0];
      const dirs = o.c >= s.c ? [-1, 1] : [1, -1];
      for (const d of dirs) {
        const want = o.c + (d < 0 ? -GOAL : GOAL);          // 12px from the neighbour, on this side
        const delta = want - s.c;
        if (Math.abs(delta) > 2 * GOAL) continue;
        const a = q[s.i], b = q[s.i + 1], p0 = q[s.i - 1], p3 = q[s.i + 2];
        const na = s.v ? { x: want, y: a.y } : { x: a.x, y: want }, nb = s.v ? { x: want, y: b.y } : { x: b.x, y: want };
        // the stretches before and after keep a length of at least MINSTUB
        const lenBefore = s.v ? Math.abs(p0.x - na.x) : Math.abs(p0.y - na.y), lenAfter = s.v ? Math.abs(p3.x - nb.x) : Math.abs(p3.y - nb.y);
        if (lenBefore < MINSTUB || lenAfter < MINSTUB) continue;
        // the ends of the link must not be this stretch's neighbours' ports: the first and last stretch stay
        if (hitsNode(p0, na) && !(s.i - 1 === 0) || hitsNode(na, nb) || hitsNode(nb, p3) && !(s.i + 2 === q.length - 1)) continue;
        if (s.i - 1 === 0 && hitsNodeBeyond(p0, na)) continue;
        // and not onto a frame border
        if (rm.frames.some(f => s.v
          ? (Math.min(s.hi, f.y + f.h) > Math.max(s.lo, f.y) && (Math.abs(want - f.x) < 9 || Math.abs(want - f.x - f.w) < 9))
          : (Math.min(s.hi, f.x + f.w) > Math.max(s.lo, f.x) && (Math.abs(want - f.y) < 9 || Math.abs(want - f.y - f.h) < 9)))) continue;
        // not into another link's stretch on the new side
        const clash = allSegs().some(x => x.r !== s.r && x.v === s.v && Math.min(s.hi, x.hi) - Math.max(s.lo, x.lo) > 6 && Math.abs(x.c - want) < NEAR - 0.5);
        if (clash) continue;
        q[s.i] = na; q[s.i + 1] = nb;
        moved = true;
        break;
      }
    }
    if (!moved) break;
  }
  function hitsNodeBeyond() { return false; }
  // a first or last stretch that lies on another link's: slide it, with the point where it meets its node,
  // along that node's side
  function slideEnd(s) {
    const q = s.r.pts, n = q.length, node = s.node;
    const others = allSegs().filter(o => o.r !== s.r && o.v === s.v && Math.min(s.hi, o.hi) - Math.max(s.lo, o.lo) > 6 && Math.abs(o.c - s.c) < NEAR);
    if (!others.length) return false;
    const o = others.sort((x, y) => Math.abs(x.c - s.c) - Math.abs(y.c - s.c))[0];
    const lo = (s.v ? node.x : node.y) + 6, hi = (s.v ? node.x + node.w : node.y + node.h) - 6;
    for (const d of o.c >= s.c ? [-1, 1] : [1, -1]) {
      const want = o.c + d * GOAL;
      if (want < lo || want > hi) continue;
      const a = q[s.i], b = q[s.i + 1];
      const na = s.v ? { x: want, y: a.y } : { x: a.x, y: want }, nb = s.v ? { x: want, y: b.y } : { x: b.x, y: want };
      const nxt = s.end === 'start' ? q[s.i + 2] : q[s.i - 1];
      if (!nxt) continue;
      const moving = s.end === 'start' ? nb : na;
      if ((s.v ? Math.abs(nxt.x - moving.x) : Math.abs(nxt.y - moving.y)) < MINSTUB) continue;
      const own = new Set([s.r.e.a, s.r.e.b]);
      const hit = (u, w) => rm.nodes.some(m => m.x !== undefined && !own.has(m.id) && Math.min(u.x, w.x) < m.x + m.w + 2 && m.x - 2 < Math.max(u.x, w.x) && Math.min(u.y, w.y) < m.y + m.h + 2 && m.y - 2 < Math.max(u.y, w.y));
      if (hit(na, nb) || hit(moving, nxt)) continue;
      if (allSegs().some(x => x.r !== s.r && x.v === s.v && Math.min(s.hi, x.hi) - Math.max(s.lo, x.lo) > 6 && Math.abs(x.c - want) < NEAR - 0.5)) continue;
      // no other link may end on that side within 8px of the new place
      const endsHere = rm.edges.some(x => x !== s.r && x.pts && [x.pts[0], x.pts[x.pts.length - 1]].some(p => nodeAt(p) === node && Math.abs((s.v ? p.x : p.y) - want) < 8));
      if (endsHere) continue;
      q[s.i] = na; q[s.i + 1] = nb;
      return true;
    }
    return false;
  }
}
export { separateParallels };
