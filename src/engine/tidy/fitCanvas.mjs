import { labelBox } from '../labels.mjs';


// The drawing is as big as what it holds, plus its 16px margin: a tidy-up that moved things (align, a zone pulled
// in) leaves nothing past the left or top edge and no blank band at the right or the bottom.
/** @param {import('../types').Drawing} rm */
function fitCanvas(rm) {
  // 16px from the left and top edges (8px for a label), no more and no less: everything shifts right or down when it
  // is too close, left or up when a blank band was left
  const labBox = r => labelBox(r);
  const xs = [...rm.nodes.filter(n => n.x !== undefined).map(n => n.x), ...rm.frames.map(f => f.x), ...rm.edges.flatMap(r => (r.pts || []).map(p => p.x + 6)),
    ...rm.edges.filter(r => r.lab && r.e.lab).map(r => labBox(r).x + 8)];
  const ys = [...rm.nodes.filter(n => n.x !== undefined).map(n => n.y), ...rm.frames.map(f => f.y), ...rm.edges.flatMap(r => (r.pts || []).map(p => p.y + 6)),
    ...rm.edges.filter(r => r.lab && r.e.lab).map(r => labBox(r).y + 8)];
  for (const rl of rm.rails || []) { xs.push(rl.x); ys.push(rl.y); }
  const dx = xs.length ? 16 - Math.min(...xs) : 0, dy = ys.length ? 16 - Math.min(...ys) : 0;
  if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
    const ddx = Math.abs(dx) > 0.5 ? dx : 0, ddy = Math.abs(dy) > 0.5 ? dy : 0, mv = o => { o.x += ddx; o.y += ddy; };
    for (const n of rm.nodes) if (n.x !== undefined) mv(n);
    for (const g of (rm.model && rm.model.groups) || []) if (g.x !== undefined) mv(g);
    for (const f of rm.frames) mv(f);
    for (const r of rm.edges) { (r.pts || []).forEach(mv); (r.bez || []).forEach(mv); if (r.lab) mv(r.lab); }
    for (const rl of rm.rails || []) { mv(rl); (rl.bus || []).forEach(mv); (rl.dots || []).forEach(mv); }
    (rm.joins || []).forEach(mv);
    rm.width += ddx; rm.height += ddy;
  }
  let X = 0, Y = 0;
  const take = (x, y) => { if (x > X) X = x; if (y > Y) Y = y; };
  for (const n of rm.nodes) if (n.x !== undefined) take(n.x + n.w, n.y + n.h);
  for (const f of rm.frames) take(f.x + f.w, f.y + f.h);
  for (const r of rm.edges) {
    for (const p of r.pts || []) take(p.x, p.y);
    if (r.lab && r.e.lab) { const b = labelBox(r); take(b.x + b.w, b.y + b.h); }
  }
  for (const rl of rm.rails || []) take(rl.x + rl.w, rl.y + rl.h);
  // (and wider or taller when something reaches past the edge: a label drawn beside a link near it)
  if (X > 0) rm.width = X + 16;
  if (Y > 0) rm.height = Y + 16;
}
export { fitCanvas };
