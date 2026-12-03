import { turnsAtBox } from '../score.mjs';


// A node whose links all reach it with a short last step (a run along the flow, then a jog of under 80px to its
// side or end) slides across the flow, when that room is free, so the runs end straight on its side.
/**
 * @param {import('../types').Drawing} rm
 * @param {boolean} flowH
 */
function slideToStraighten(rm, flowH) {
  const A = flowH ? 'y' : 'x', B = flowH ? 'x' : 'y', S = flowH ? 'h' : 'w', L = flowH ? 'w' : 'h';
  const eq = (a, b) => Math.abs(a - b) < 0.5;
  for (const n of rm.nodes) {
    if (n.x === undefined || n.cols || n.span || n.kind === 'junction' || n.kind === 'start') continue;
    const mine = rm.edges.filter(r => r.pts && r.pts.length > 1 && !r.e.rail && !r.e.lifeline && !r.e.divider && !r.merged && (r.e.a === n.id || r.e.b === n.id) && r.e.a !== r.e.b);
    if (!mine.length || mine.length > 3) continue;
    // each link seen as arriving at n; its last long run along the flow, and how far the jog after it goes
    const plans = [];
    for (const r of mine) {
      const atEnd = Math.hypot(r.pts[r.pts.length - 1].x - (n.x + n.w / 2), r.pts[r.pts.length - 1].y - (n.y + n.h / 2)) < Math.hypot(r.pts[0].x - (n.x + n.w / 2), r.pts[0].y - (n.y + n.h / 2));
      const P = atEnd ? r.pts : [...r.pts].reverse();
      let k = -1;
      for (let i = P.length - 1; i > 0; i--) if (eq(P[i - 1][A], P[i][A]) && Math.abs(P[i][B] - P[i - 1][B]) > 30) { k = i; break; }
      if (k < 1) { plans.length = 0; break; }
      const tail = P.slice(k).reduce((t, p, i, a) => i ? t + Math.abs(p.x - a[i - 1].x) + Math.abs(p.y - a[i - 1].y) : 0, 0);
      const c = P[k][A];
      // the run must come from the side of n it would enter, and the jog be short
      const fromLow = P[k - 1][B] < n[B];
      if (tail > 80 || (fromLow ? P[k - 1][B] > n[B] - 4 : P[k - 1][B] < n[B] + n[L] + 4)) { plans.length = 0; break; }
      plans.push({ r, atEnd, P, k, c, fromLow });
    }
    if (plans.length !== mine.length) continue;
    const lo = Math.max(...plans.map(q => q.c)) - n[S] + 8, hi = Math.min(...plans.map(q => q.c)) - 8;
    if (lo > hi) continue;
    const to = Math.min(hi, Math.max(lo, n[A]));
    if (Math.abs(to - n[A]) < 0.5) continue;
    const moved = { x: n.x, y: n.y, w: n.w, h: n.h, [A]: to };
    const ov = (a, b, m) => a.x < b.x + b.w + m && b.x - m < a.x + a.w && a.y < b.y + b.h + m && b.y - m < a.y + a.h;
    if (rm.nodes.some(o => o !== n && o.x !== undefined && ov(moved, o, 10))) continue;
    // it stays in the zones that hold it and out of the others
    const holds = fr => { for (let q = n.parent; q; q = q.parent) if (q === fr.f) return true; return false; };
    if (rm.frames.some(fr => holds(fr) ? !(moved.x >= fr.x + 10 && moved.y >= fr.y + 10 && moved.x + moved.w <= fr.x + fr.w - 10 && moved.y + moved.h <= fr.y + fr.h - 10) : ov(moved, fr, 8))) continue;
    if (rm.edges.some(o => !mine.includes(o) && o.pts && o.pts.some((p, i) => i && ov(moved, { x: Math.min(p.x, o.pts[i - 1].x), y: Math.min(p.y, o.pts[i - 1].y), w: Math.abs(p.x - o.pts[i - 1].x), h: Math.abs(p.y - o.pts[i - 1].y) }, 4)))) continue;
    // (nor so that one of its links turns right against a box)
    const was = n[A];
    n[A] = to;
    const outs = plans.map(q => { const side = q.fromLow ? n[B] : n[B] + n[L]; const out = [...q.P.slice(0, q.k), { [A]: q.c, [B]: side }].map(p => ({ x: p.x, y: p.y })); return q.atEnd ? out : out.reverse(); });
    if (plans.some((q, i) => turnsAtBox(rm, q.r, outs[i]) && !turnsAtBox(rm, q.r, q.r.pts))) { n[A] = was; continue; }
    for (const [i, q] of plans.entries()) {
      const side = q.fromLow ? n[B] : n[B] + n[L];
      q.r.pts = outs[i];
      if (q.r.lab && q.r.e.lab) q.r.lab = { x: (q.P[q.k - 1][B] + side) / 2, y: q.c - 4 - q.r.e.lab.h, anchor: 'middle', ...(flowH ? {} : { x: q.c + 6, y: (q.P[q.k - 1][B] + side) / 2 - q.r.e.lab.h / 2, anchor: 'start' }) };
    }
  }
}
export { slideToStraighten };
