import { simplifyPts } from '../geometry.mjs';
import { turnsAtBox } from '../score.mjs';


// Columns across tiers: a box slides across the flow to share its centre with the nearest box in the tier just
// before or after it (another zone), when that one is within 70px, so the columns of one tier carry on through the
// next (zones side by side inside a zone shift their members by their paddings and the gap between them). The box in
// the roomier zone moves; it keeps its order in its row, 20px from its neighbours, and stays inside its zone. The
// links at a moved box follow along their end stretches; the routing steps after it clean up.
/**
 * @param {import('../types').Drawing} rm
 * @param {import('../types').Model} model
 */
function alignTierColumns(rm, model) {
  const flowH = model.direction === 'RIGHT';
  const A = flowH ? 'x' : 'y', AS = flowH ? 'w' : 'h', C = flowH ? 'y' : 'x', CS = flowH ? 'h' : 'w';
  const zoneOf = n => { const m = model.nodes.get(n.id); for (let p = m && m.parent; p; p = p.parent) if (p.type === 'frame') return p; return null; };
  const fbox = f => f && rm.frames.find(b => b.f === f);
  const boxes = rm.nodes.filter(n => n.x !== undefined && !n.cols && !n.span && !['junction', 'start', 'final', 'end'].includes(n.kind) && !(n.tags || []).includes('span') && !(n.tags || []).includes('bridge'));
  const mid = n => n[C] + n[CS] / 2;
  const depth = f => { let d = 0; for (let p = f; p; p = p.parent) if (p.type === 'frame') d++; return d; };
  // (again until nothing moves: a box blocked by its neighbour can follow once that one has moved)
  for (let pass = 0, moved = true; pass < 3 && moved; pass++) { moved = false; for (const n of boxes) {
    const z = zoneOf(n), fz = fbox(z);
    // the nearest box in the tier just before or after, in another zone
    let best = null;
    for (const o of boxes) {
      if (o === n || zoneOf(o) === z) continue;
      const gap = o[A] > n[A] ? o[A] - (n[A] + n[AS]) : n[A] - (o[A] + o[AS]);
      if (gap < 0 || gap > 320) continue;
      // the very next box that way: none stands between them (a span or bridge box across the row does not count)
      const lo = Math.min(n[A] + n[AS], o[A] + o[AS]), hi = Math.max(n[A], o[A]);
      const cl = Math.min(mid(n), mid(o)) - 20, ch = Math.max(mid(n), mid(o)) + 20;
      if (boxes.some(m => m !== n && m !== o && m[A] < hi && m[A] + m[AS] > lo && m[C] < ch && m[C] + m[CS] > cl)) continue;
      const d = mid(o) - mid(n);
      if (Math.abs(d) < 1 || Math.abs(d) > 70) continue;
      // the box in the shallower (roomier) zone moves
      if (depth(z) > depth(zoneOf(o))) continue;
      if (!best || Math.abs(d) < Math.abs(best.d)) best = { o, d };
    }
    if (!best) continue;
    // a line it has already (its centre shared with another box) stays, and so does a straight link to an ordinary
    // box: a straight link is worth more than a column (one from a box across the row slides with it)
    if (boxes.some(o => o !== n && Math.abs(mid(o) - mid(n)) < 1)) continue;
    const straight = rm.edges.some(r => {
      if (!r.pts || (r.e.a !== n.id && r.e.b !== n.id) || r.e.a === r.e.b) return false;
      const q = simplifyPts(r.pts);
      if (q.length !== 2 || Math.abs(q[0][C] - q[1][C]) > 1.5) return false;
      const far = rm.nodes.find(m => m.id === (r.e.a === n.id ? r.e.b : r.e.a));
      return !(far && far[C] + 8 <= q[0][C] + best.d && q[0][C] + best.d <= far[C] + far[CS] - 8);
    });
    if (straight) continue;
    const to = { x: n.x, y: n.y, w: n.w, h: n.h, [C]: n[C] + best.d };
    if (rm.nodes.some(o => o !== n && o.x !== undefined && to.x < o.x + o.w + 20 && o.x - 20 < to.x + to.w && to.y < o.y + o.h + 20 && o.y - 20 < to.y + to.h)) continue;
    if (fz && !(to.x >= fz.x + 10 && to.y >= fz.y + 10 && to.x + to.w <= fz.x + fz.w - 10 && to.y + to.h <= fz.y + fz.h - 10)) continue;
    // no frame of another zone in the way (one it already stands in, a bridge on its border, excepted: a box that only
    // touches a border, by less than a pixel as drawingFaults counts, is not in it)
    if (rm.frames.some(f => f !== fz && !(fz && (function inner(g) { for (let p = /** @type {any} */ (g); p; p = p.parent) if (p === z) return true; return false; })(f.f)) && to.x < f.x + f.w && f.x < to.x + to.w && to.y < f.y + f.h && f.y < to.y + to.h && !(n.x < f.x + f.w - 1 && f.x < n.x + n.w - 1 && n.y < f.y + f.h - 1 && f.y < n.y + n.h - 1))) continue;
    const dv = best.d;
    // (its links as they were: the move is taken back when one of them comes to turn within 10px of a box, at either
    // end, as a stretch that follows the box gets shorter)
    const mine = rm.edges.filter(r => r.pts && r.pts.length > 1 && (r.e.a === n.id || r.e.b === n.id));
    /** @type {[import('../types').DrawnLink, import('../types').Point[], boolean][]} */
    const was = mine.map(r => [r, r.pts.map(p => ({ ...p })), turnsAtBox(rm, r, r.pts)]);
    const n0 = n[C];
    n[C] += dv;
    for (const r of rm.edges) {
      if (!r.pts || r.pts.length < 2 || (r.e.a !== n.id && r.e.b !== n.id)) continue;
      if (!r.merged) r.pts = simplifyPts(r.pts);         // (no repeated points: the end stretch is the real one)
      for (const atEnd of [false, true]) {
        if ((atEnd ? r.e.b : r.e.a) !== n.id) continue;
        const q = r.pts, last = q.length - 1, step = atEnd ? -1 : 1, i = atEnd ? last : 0, c0 = q[i][C];
        // the points of the end stretch: from the end along the flow until the link turns
        let k = i;
        while (k + step >= 0 && k + step <= last && Math.abs(q[k + step][C] - c0) < 1.5) k += step;
        const whole = (atEnd ? k === 0 : k === last);
        if (k === i) { q[i][C] += dv; continue; }         // the end stretch runs across: only the end moves
        if (!whole) { for (let m = i; m !== k + step; m += step) q[m][C] = c0 + dv; continue; }
        // a straight link: it slides whole when the box at its other end has room there (a span or bridge box across
        // the row), or gets a step halfway, its two ends where they now are
        const far = rm.nodes.find(m => m.id === (atEnd ? r.e.a : r.e.b));
        if (far && far[C] + 8 <= c0 + dv && c0 + dv <= far[C] + far[CS] - 8) { for (const pt of q) pt[C] = c0 + dv; continue; }
        const p0 = q[i], pn = q[atEnd ? 0 : last], mA = (p0[A] + pn[A]) / 2;
        p0[C] = c0 + dv;
        r.pts = /** @type {any[]} */ (atEnd ? [pn, { [A]: mA, [C]: pn[C] }, { [A]: mA, [C]: p0[C] }, p0] : [p0, { [A]: mA, [C]: p0[C] }, { [A]: mA, [C]: pn[C] }, pn]);
      }
    }
    if (was.some(([r, , hugged]) => !hugged && turnsAtBox(rm, r, r.pts))) { for (const [r, pts] of was) r.pts = pts; n[C] = n0; continue; }
    moved = true;
  } }
}
export { alignTierColumns };
