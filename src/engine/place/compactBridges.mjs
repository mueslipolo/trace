import { bridgeAhead, bridgeSide, frameOfItem } from '../zones.mjs';

function bridgeZone(n, model) {
  const F = frameOfItem(n);
  if (!F) return null;
  const within = (a, b) => { for (let p = a; p; p = p.parent) if (p === b) return true; return false; };
  const zoneOf = e => { const other = e.a === n.id ? e.b : e.a, on = model.nodes.get(other); return bridgeSide(on ? frameOfItem(on) : model.frames.get(other) || null, F); };
  const ok = Q => Q && !within(Q, F) && !within(F, Q);
  const into = model.edges.find(e => e.b === n.id && e.a !== n.id && !e.rail && ok(zoneOf(e)));
  const any = into || model.edges.find(e => (e.a === n.id) !== (e.b === n.id) && !e.rail && ok(zoneOf(e)));
  return any ? zoneOf(any) : null;
}
function bridgePartner(n, model, flowH) {
  if (bridgeAhead(n, model, flowH)) return null;
  const A = flowH ? 'x' : 'y';
  const F = frameOfItem(n);
  if (!F) return null;
  const Q = bridgeZone(n, model);
  if (!Q) return null;
  const end = contentEnd(Q, flowH);
  // the two frames must be level: a frame in another row or column of a lane shares no border
  const X = flowH ? 'y' : 'x', XS = flowH ? 'h' : 'w';
  const [q0, q1] = contentSpan(Q, X, XS);
  const level = q1 > n[X] && q0 < n[X] + n[XS];
  return level && end !== -Infinity && end <= n[A] ? { F, Q, end } : null;
}
function contentSpan(fr, A, SZ) {
  let lo = Infinity, hi = -Infinity;
  for (const it of leafItems(fr)) {
    if ((it.type === 'node' || it.type === 'group') && it[A] !== undefined) { lo = Math.min(lo, it[A]); hi = Math.max(hi, it[A] + it[SZ]); }
    else if (it.type === 'frame') { const [a, b] = contentSpan(it, A, SZ); lo = Math.min(lo, a); hi = Math.max(hi, b); }
  }
  return [lo, hi];
}
function* leafItems(c) { for (const it of c.items) { if (it.type === 'lane') yield* leafItems(it); else yield it; } }
function contentEnd(fr, flowH) {
  const A = flowH ? 'x' : 'y', SZ = flowH ? 'w' : 'h';
  let m = -Infinity;
  for (const it of leafItems(fr)) {
    if ((it.type === 'node' || it.type === 'group') && it[A] !== undefined) m = Math.max(m, it[A] + it[SZ]);
    else if (it.type === 'frame') m = Math.max(m, contentEnd(it, flowH));
  }
  return m;
}
/**
 * @param {import('../types').Drawing} rm
 * @param {import('../types').Model} model
 * @param {boolean} flowH
 */
function compactBridges(rm, model, flowH) {
  const A = flowH ? 'x' : 'y', SZ = flowH ? 'w' : 'h';
  const strips = [];
  for (const n of model.nodes.values()) {
    if (!n.tags.includes('bridge') || n[A] === undefined) continue;
    const bp = bridgePartner(n, model, flowH);
    if (bp) strips.push([bp.end, n[A]]);
  }
  if (!strips.length) return;
  // everything that occupies a stretch along the flow axis
  const occ = [];
  for (const n of rm.nodes) occ.push([n[A], n[A] + n[SZ]]);
  for (const g of model.groups) if (g[A] !== undefined) occ.push([g[A], g[A] + g[SZ]]);
  for (const { e, pts, lab } of rm.edges) {
    if (lab && e.lab) {
      if (flowH) { const x0 = lab.anchor === 'middle' ? lab.x - e.lab.w / 2 : lab.x; occ.push([x0, x0 + e.lab.w]); }
      else occ.push([lab.y, lab.y + e.lab.h]);
    }
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1], q = pts[i];
      if (Math.abs(p[A] - q[A]) < 0.5) occ.push([p[A], p[A]]);
    }
  }
  const cuts = [];
  for (const [lo, hi] of strips) {
    const inside = occ.filter(([a, b]) => b > lo + 0.5 && a < hi - 0.5).map(([a, b]) => [Math.max(a, lo), Math.min(b, hi)]).sort((u, v) => u[0] - v[0]);
    const T = inside.length ? 18 : 40;
    let cur = lo;
    const gaps = [];
    for (const [a, b] of inside) { if (a > cur) gaps.push([cur, a]); cur = Math.max(cur, b); }
    if (hi > cur) gaps.push([cur, hi]);
    for (const [a, b] of gaps) if (b - a > T) cuts.push({ from: a, at: b, d: b - a - T });
  }
  // apply from the far end so earlier cuts stay valid
  const uniq = [...new Map(cuts.map(c => [Math.round(c.at), c])).values()].sort((u, v) => v.at - u.at);
  for (const { from, at, d } of uniq) {
    const k = 1 - d / (at - from);
    const mv = o => {
      if (o[A] >= at - 0.5) o[A] -= d;
      else if (o[A] > from) o[A] = from + (o[A] - from) * k; // a bend inside the strip shrinks with it
    };
    for (const n of model.nodes.values()) if (n[A] !== undefined) mv(n);
    for (const g of model.groups) if (g[A] !== undefined) mv(g);
    for (const { pts, lab, bez } of rm.edges) { pts.forEach(mv); (bez || []).forEach(mv); if (lab) mv(lab); }
    for (const fr of rm.frames) mv(fr);
    if (flowH) rm.width -= d; else rm.height -= d;
  }
}
export { bridgeZone, compactBridges, leafItems };
