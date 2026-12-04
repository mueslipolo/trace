

// Where a [bridge] node sits on a frame border, ELK has left room for two frame paddings
// and the gap between frames. Squeeze that empty strip so the bridge sits close to what feeds it.
// a marked node whose links are all drawn as marks has nothing left to place it: it goes at the end of the
// flow (a shared library after what uses it), not among the first nodes
function markIsland(n) { return !!(n.markTarget && n.markTarget.links && !n.markTarget.rest); }
function frameOfItem(it) { let p = it.parent; while (p && p.type !== 'frame') p = p.parent; return p || null; }
// Whether a node, or a row holding one, is a [bridge] that a link from outside its zone reaches: the zone's border is
// moved to its centre (fitFrames), so it must stand first in its zone, before everything else the zone holds. ELK is
// told so (the first layer of the zone's own run): a link from inside the zone into it is then drawn backwards, up to
// it, instead of leaving its source above the border, outside its own zone
function bridgeFirst(it, model) {
  const ns = it.type === 'node' ? [it] : it.type === 'group' ? it.items.filter(x => x.type === 'node') : [];
  return ns.some(n => {
    if (!(n.tags || []).includes('bridge')) return false;
    const F = frameOfItem(n);
    if (!F) return false;
    const inF = id => { const m = model.nodes.get(id) || model.frames.get(id); for (let p = m; p; p = p.parent) if (p === F) return true; return false; };
    return model.edges.some(e => e.b === n.id && e.a !== n.id && !e.rail && !inF(e.a));
  });
}
// The zone across a bridge's border from its own zone F: not the innermost zone of the node linking in, but the
// outermost one holding that node and not F (a firewall between the data zone and an application network that holds
// a Kubernetes zone and a VM zone pairs with the application network, not with Kubernetes)
function bridgeSide(Q, F) {
  if (!Q) return Q;
  const within = (a, b) => { for (let p = a; p; p = p.parent) if (p === b) return true; return false; };
  let up = Q;
  for (let p = Q.parent; p; p = p.parent) if (p.type === 'frame') { if (within(F, p)) break; up = p; }
  return up;
}
// Whether a box of a bridge's own zone stands before the bridge along the flow: the border cannot then move to the
// bridge's centre (that box would be left outside its own zone), and the bridge stays inside its zone as any box
function bridgeAhead(n, model, flowH) {
  const F = frameOfItem(n), c = flowH ? n.x + n.w / 2 : n.y + n.h / 2;
  if (!F) return false;
  const ownsF = m => { for (let q = m.parent; q; q = q.parent) if (q === F) return true; return false; };
  return [...model.nodes.values()].some(m => m !== n && m.x !== undefined && !(m.tags || []).includes('bridge') && ownsF(m) && (flowH ? m.x : m.y) < c);
}
// The zone a bridge stands on the border with: the zone of the first link written into it from outside its own zone
// (the first link of any kind when none comes in), taken from the text, never from where the layout happens to put
// the zones: what the drawing says does not depend on it. When that zone does not end up before the bridge and level
// with it, the bridge stays inside its own zone (it never straddles another border instead)
// A reference: a link into a key column (orders.customer_id -> customers.id). Data models put the referenced table
// first, parents before the tables that refer to them, as SchemaSpy does: ELK is given such a link from the key to the
// reference, and the route it returns is turned back the way the link is written
const isReference = e => !!e.bCol && e.a !== e.b;
// A data model (every link ends on a table column) has curved links: ELK's own spline routing, which fans the
// references into each key and goes round the tables in their way (SchemaSpy's look). A curved link keeps ELK's
// control points (r.bez: a start, then three points per cubic piece) for drawing, and its route (r.pts) is the curve
// sampled finely, so everything that reads a route (through a box, crossings, labels) reads the curve
const isDataModel = model => model.edges.length > 0 && model.edges.every(e => e.rail || e.aCol || e.bCol);
// A link may end on a zone itself, on its border. A step that moves or resizes zones takes their places first
// (zoneRects) and, once done, carries each such end from the zone's old border to the same side of its new one
// (followZones): it keeps its place along the side, or comes 6px inside it when the side no longer reaches it; the
// stretch from the end only grows or shrinks when it runs across the side, else the end steps from the new border.
/** @param {import('./types').Drawing} rm */
function zoneRects(rm) { return new Map(rm.frames.map(fr => [fr, { x: fr.x, y: fr.y, w: fr.w, h: fr.h }])); }
/**
 * @param {import('./types').Drawing} rm
 * @param {Map<any, {x: number, y: number, w: number, h: number}>} was
 */
function followZones(rm, was) {
  const zone = new Map(rm.frames.map(fr => [fr.f.id, fr])), boxes = new Set(rm.nodes.map(n => n.id));
  for (const r of rm.edges) {
    if (r.bez || !r.pts || r.pts.length < 2) continue;
    for (const end of ['a', 'b']) {
      const id = r.e[end];
      if (boxes.has(id) || !zone.has(id)) continue;
      const fr = zone.get(id), o = was.get(fr);
      if (!o || (o.x === fr.x && o.y === fr.y && o.w === fr.w && o.h === fr.h)) continue;
      const i = end === 'a' ? 0 : r.pts.length - 1, j = end === 'a' ? 1 : r.pts.length - 2;
      const p = r.pts[i], q = r.pts[j];
      /** @type {[string, number, number, string][]} */
      const sides = [['y', o.y, fr.y, 'x'], ['y', o.y + o.h, fr.y + fr.h, 'x'], ['x', o.x, fr.x, 'y'], ['x', o.x + o.w, fr.x + fr.w, 'y']];
      const on = sides.find(([k, v]) => Math.abs(p[k] - v) < 1);
      if (!on) continue;
      const [k, , now, along] = on;
      const lo = along === 'x' ? fr.x : fr.y, hi = lo + (along === 'x' ? fr.w : fr.h);
      const a = p[along] >= lo - 0.5 && p[along] <= hi + 0.5 ? p[along] : Math.min(Math.max(p[along], lo + 6), hi - 6);
      if (Math.abs(now - p[k]) < 0.5 && Math.abs(a - p[along]) < 0.5) continue;
      const moved = { [k]: now, [along]: a };
      const add = Math.abs(a - p[along]) >= 0.5 ? [moved, { [k]: p[k], [along]: a }, p]
        : Math.abs(q[along] - p[along]) < 0.5 ? [moved] : [moved, p];
      const fresh = add.map(m => ({ x: m.x, y: m.y }));
      if (end === 'a') r.pts.splice(0, 1, ...fresh); else r.pts.splice(r.pts.length - 1, 1, ...fresh.reverse());
    }
  }
}
// A link that ends on a zone ends where it meets the zone's border: one laid out to what the zone holds (the zones
// drawn round their boxes afterwards, as in the flat layout) runs on inside it, and is cut at the border.
/** @param {import('./types').Drawing} rm */
function endOnZoneBorders(rm) {
  const zone = new Map(rm.frames.map(fr => [fr.f.id, fr])), boxes = new Set(rm.nodes.map(n => n.id));
  for (const r of rm.edges) {
    if (r.bez || !r.pts || r.pts.length < 2) continue;
    for (const end of ['a', 'b']) {
      const id = r.e[end];
      if (boxes.has(id) || !zone.has(id)) continue;
      const fr = zone.get(id);
      if (!fr.w || !fr.h) continue;
      const deep = q => q.x > fr.x + 1 && q.x < fr.x + fr.w - 1 && q.y > fr.y + 1 && q.y < fr.y + fr.h - 1;
      const pts = end === 'a' ? [...r.pts].reverse() : r.pts;
      if (!deep(pts[pts.length - 1])) continue;
      // the last point before the route goes in for good, and the stretch from it across the border
      let m = pts.length - 1;
      while (m > 0 && deep(pts[m - 1])) m--;
      if (m === 0) continue;
      const o = pts[m - 1], q = pts[m];
      let cut;
      if (Math.abs(o.x - q.x) < 0.5) cut = { x: q.x, y: o.y < fr.y + 1 ? fr.y : fr.y + fr.h };
      else if (Math.abs(o.y - q.y) < 0.5) cut = { x: o.x < fr.x + 1 ? fr.x : fr.x + fr.w, y: q.y };
      else continue;
      const kept = [...pts.slice(0, m), cut];
      r.pts = end === 'a' ? kept.reverse() : kept;
    }
  }
}
export { bridgeAhead, bridgeFirst, bridgeSide, endOnZoneBorders, followZones, frameOfItem, isDataModel, isReference, markIsland, zoneRects };
