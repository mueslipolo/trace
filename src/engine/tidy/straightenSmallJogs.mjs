import { simplifyPts } from '../geometry.mjs';


// A link with one small step (12px or less) is made straight, by sliding its end along the side of its
// target (or its start along its source), when that side has room and no other link ends there.
/** @param {import('../types').Drawing} rm */
function straightenSmallJogs(rm) {
  const eq = (a, b) => Math.abs(a - b) < 0.5;
  for (const r of rm.edges) {
    const e = r.e;
    if (e.rail || e.lifeline || r.merged || !r.pts || e.a === e.b) continue;
    const q = simplifyPts(r.pts);
    if (q.length !== 4) continue;
    const S = rm.nodes.find(n => n.id === e.a), T = rm.nodes.find(n => n.id === e.b);
    if (!S || !T || S.cols || T.cols) continue;
    const hv = eq(q[0].y, q[1].y) && eq(q[1].x, q[2].x) && eq(q[2].y, q[3].y);
    const vh = eq(q[0].x, q[1].x) && eq(q[1].y, q[2].y) && eq(q[2].x, q[3].x);
    if (!hv && !vh) continue;
    const A = hv ? 'y' : 'x', L = hv ? 'h' : 'w';
    const off = q[3][A] - q[0][A];
    if (Math.abs(off) < 0.5 || Math.abs(off) > 12) continue;
    const clear = (node, v, skip) => v >= node[A] + 6 && v <= node[A] + node[L] - 6 &&
      !rm.edges.some(o => o !== r && o.pts && [o.pts[0], o.pts[o.pts.length - 1]].some(p => p !== skip && Math.abs(p[A] - v) < 8 && (hv ? Math.abs(p.x - (skip === 'end' ? q[3].x : q[0].x)) < 2 : Math.abs(p.y - (skip === 'end' ? q[3].y : q[0].y)) < 2)));
    const hit = (a, b) => rm.nodes.some(n => n !== S && n !== T && n.x !== undefined && Math.min(a.x, b.x) < n.x + n.w && n.x < Math.max(a.x, b.x) && Math.min(a.y, b.y) < n.y + n.h && n.y < Math.max(a.y, b.y));
    // a span node keeps its attachment points: only the other end slides
    if (!T.span && clear(T, q[0][A], 'end')) {
      const end = { ...q[3], [A]: q[0][A] };
      if (!hit(q[0], end)) { r.pts = [q[0], end]; continue; }
    }
    if (!S.span && clear(S, q[3][A], 'start')) {
      const st = { ...q[0], [A]: q[3][A] };
      if (!hit(st, q[3])) r.pts = [st, q[3]];
    }
  }
}
export { straightenSmallJogs };
