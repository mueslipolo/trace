import { crossSeg, overlapsLinks, simplifyPts } from '../geometry.mjs';


// Two links with one step each (out, across, in) that cross twice, each step at the height of the other's legs,
// swap their step heights when that clears both crossings and touches no node.
/** @param {import('../types').Drawing} rm */
function uncrossSteps(rm) {
  const eq = (a, b) => Math.abs(a - b) < 0.5;
  const steps = [];
  for (const r of rm.edges) {
    if (!r.pts || r.merged || r.e.rail || r.e.lifeline || r.e.divider) continue;
    const q = simplifyPts(r.pts);
    if (q.length !== 4) continue;
    const v = eq(q[0].x, q[1].x) && eq(q[1].y, q[2].y) && eq(q[2].x, q[3].x);
    const h = eq(q[0].y, q[1].y) && eq(q[1].x, q[2].x) && eq(q[2].y, q[3].y);
    if (v || h) steps.push({ r, q, A: v ? 'y' : 'x' });
  }
  const cross = (P, Q) => { let k = 0; for (let i = 1; i < P.length; i++) for (let j = 1; j < Q.length; j++) if (crossSeg(P[i - 1], P[i], Q[j - 1], Q[j])) k++; return k; };
  const hitsNode = (P, r) => P.some((p, i) => i && rm.nodes.some(n => n.x !== undefined && n.id !== r.e.a && n.id !== r.e.b &&
    Math.min(P[i - 1].x, p.x) < n.x + n.w + 6 && n.x - 6 < Math.max(P[i - 1].x, p.x) && Math.min(P[i - 1].y, p.y) < n.y + n.h + 6 && n.y - 6 < Math.max(P[i - 1].y, p.y)));
  for (let i = 0; i < steps.length; i++) for (let j = i + 1; j < steps.length; j++) {
    const a = steps[i], b = steps[j];
    if (a.A !== b.A || cross(a.q, b.q) < 2) continue;
    const A = a.A, ca = a.q[1][A], cb = b.q[1][A];
    const move = (q, c) => q.map((p, k) => k === 1 || k === 2 ? { ...p, [A]: c } : { ...p });
    const na = move(a.q, cb), nb = move(b.q, ca);
    // the legs must keep their direction (the new step between each link's two ends), and run at least 10px from their
    // boxes before they turn, as every link does (drawingFaults; fuzz seed 255)
    const okDir = (q, n) => Math.sign(n[1][A] - n[0][A]) === Math.sign(q[1][A] - q[0][A]) && Math.sign(n[3][A] - n[2][A]) === Math.sign(q[3][A] - q[2][A]) && Math.abs(n[1][A] - n[0][A]) >= 10 && Math.abs(n[3][A] - n[2][A]) >= 10;
    if (!okDir(a.q, na) || !okDir(b.q, nb) || cross(na, nb) !== 0 || hitsNode(na, a.r) || hitsNode(nb, b.r)) continue;
    // and add no crossing with the other links
    const others = rm.edges.filter(o => o !== a.r && o !== b.r && o.pts);
    const before = others.reduce((t, o) => t + cross(a.q, o.pts) + cross(b.q, o.pts), 0), after = others.reduce((t, o) => t + cross(na, o.pts) + cross(nb, o.pts), 0);
    if (after > before) continue;
    // nor lie on another link (closer than 8px they read as one)
    if (overlapsLinks(rm, na, new Set([a.r, b.r]), 8) || overlapsLinks(rm, nb, new Set([a.r, b.r]), 8)) continue;
    const lab = (s, c0, c1) => { if (s.r.lab && Math.abs((A === 'y' ? s.r.lab.y : s.r.lab.x) - c0) < 30) { if (A === 'y') s.r.lab.y += c1 - c0; else s.r.lab.x += c1 - c0; } };
    lab(a, ca, cb); lab(b, cb, ca);
    a.r.pts = na; b.r.pts = nb; a.q = na; b.q = nb;
  }
}
export { uncrossSteps };
