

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
export { bridgeAhead, bridgeFirst, bridgeSide, frameOfItem, isDataModel, isReference, markIsland };
