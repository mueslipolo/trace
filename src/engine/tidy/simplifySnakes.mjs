import { simplifyPts } from '../geometry.mjs';


// A link that goes across, down, across, down, across (or down, across, down, across, down) has one step more
// than it needs: ELK's channel assignment put two runs side by side where one would do. When one run in the
// gap, at the place farthest from frame borders, is clear of nodes and other links, the link takes that.
/** @param {import('../types').Drawing} rm */
function simplifySnakes(rm) {
  const eq = (a, b) => Math.abs(a - b) < 0.5;
  for (const r of rm.edges) {
    if (r.e.rail || r.e.lifeline || !r.pts || r.pts.length < 6) continue;
    const q = simplifyPts(r.pts);
    if (q.length !== 6) continue;
    const vertical = eq(q[0].x, q[1].x) && eq(q[1].y, q[2].y) && eq(q[2].x, q[3].x) && eq(q[3].y, q[4].y) && eq(q[4].x, q[5].x);
    const horizontal = eq(q[0].y, q[1].y) && eq(q[1].x, q[2].x) && eq(q[2].y, q[3].y) && eq(q[3].x, q[4].x) && eq(q[4].y, q[5].y);
    if (vertical === horizontal) continue;
    const A = vertical ? 'y' : 'x';       // A runs along the link's direction
    const a0 = q[0][A], a5 = q[5][A], dir = Math.sign(a5 - a0);
    if (!dir) continue;
    // the two runs across, and a few places between them, each far enough from both ends for a link to turn (10px, as
    // drawingFaults asks)
    const m1 = q[1][A], m2 = q[3][A];
    if (Math.sign(m1 - a0) !== dir || Math.sign(a5 - m2) !== dir) continue;
    const cands = [m1, m2, (m1 + m2) / 2, (a0 + a5) / 2].filter(v => Math.sign(v - a0) === dir && Math.sign(a5 - v) === dir && Math.abs(v - a0) >= 10 - 1e-6 && Math.abs(a5 - v) >= 10 - 1e-6);
    const borderGap = v => Math.min(Infinity, ...rm.frames.filter(f => (vertical
      ? Math.min(q[0].x, q[5].x) < f.x + f.w && f.x < Math.max(q[0].x, q[5].x)
      : Math.min(q[0].y, q[5].y) < f.y + f.h && f.y < Math.max(q[0].y, q[5].y)))
      .flatMap(f => vertical ? [Math.abs(v - f.y), Math.abs(v - f.y - f.h)] : [Math.abs(v - f.x), Math.abs(v - f.x - f.w)]));
    const segs = v => vertical
      ? [{ x1: q[0].x, x2: q[0].x, y1: Math.min(a0, v), y2: Math.max(a0, v) }, { x1: Math.min(q[0].x, q[5].x), x2: Math.max(q[0].x, q[5].x), y1: v, y2: v }, { x1: q[5].x, x2: q[5].x, y1: Math.min(a5, v), y2: Math.max(a5, v) }]
      : [{ y1: q[0].y, y2: q[0].y, x1: Math.min(a0, v), x2: Math.max(a0, v) }, { y1: Math.min(q[0].y, q[5].y), y2: Math.max(q[0].y, q[5].y), x1: v, x2: v }, { y1: q[5].y, y2: q[5].y, x1: Math.min(a5, v), x2: Math.max(a5, v) }];
    const clear = v => segs(v).every(sg => !rm.nodes.some(n => n.x !== undefined && sg.x1 < n.x + n.w - 0.5 && n.x + 0.5 < sg.x2 + (sg.x1 === sg.x2 ? 0.01 : 0) && sg.y1 < n.y + n.h - 0.5 && n.y + 0.5 < sg.y2 + (sg.y1 === sg.y2 ? 0.01 : 0))) &&
      // only the new run across can lie along another link: the first and last run are where they were
      !segs(v).filter((sg, i) => i === 1).some(sg => rm.edges.some(o => {
        if (o === r || !o.pts) return false;
        for (let i = 1; i < o.pts.length; i++) {
          const u = o.pts[i - 1], w = o.pts[i];
          if (sg.y1 === sg.y2 && eq(u.y, w.y) && Math.abs(u.y - sg.y1) < 3 && Math.min(u.x, w.x) < sg.x2 && sg.x1 < Math.max(u.x, w.x)) return true;
          if (sg.x1 === sg.x2 && eq(u.x, w.x) && Math.abs(u.x - sg.x1) < 3 && Math.min(u.y, w.y) < sg.y2 && sg.y1 < Math.max(u.y, w.y)) return true;
        }
        return false;
      }));
    let best = null;
    for (const v of cands) { if (!clear(v)) continue; const g = Math.min(borderGap(v), 40); if (!best || g > best.g + 0.5) best = { v, g }; }
    if (!best) continue;
    const v = best.v;
    r.pts = vertical ? [q[0], { x: q[0].x, y: v }, { x: q[5].x, y: v }, q[5]] : [q[0], { x: v, y: q[0].y }, { x: v, y: q[5].y }, q[5]];
  }
}
export { simplifySnakes };
