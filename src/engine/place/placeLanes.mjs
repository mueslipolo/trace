// Lanes (swimlanes, the owner's design A for user journeys, December 2026): one band per actor, the whole length of
// the diagram, stacked in the order written, the flow running across them. ELK has no lanes: its layered layout
// orders and places the boxes of the whole flow at once, and is then given each box in its lane's band (along the
// flow where it put it, across it in the band) to route the links with its interactive strategies, which keep the
// places they are given. Each lane is as deep as its deepest layer; boxes alone in their layer stand in the middle
// of their band, so a lane's steps line up and the links between them run straight. Lanes keep LANE_GAP apart.
// The lane's title stands in a header at its start. ELK's interactive placement keeps a box where it is given unless
// something of its own (the placeholder of a long link) stands in the way: such a box is put back in its band, and its
// links get new routes from the router (rerouteBlocked), the one router there is.

const LANE_GAP = 8, LANE_PAD = 18, EDGE = 16;
// the room a lane's title takes at its start: beside it going right (the widest title, 180px at most, then cut
// short), above it going down
const laneHeader = (model, flowH) => flowH
  ? Math.min(180, Math.max(0, ...[...model.frames.values()].filter(f => f.swim).map(f => f.titleW || 0))) + 28
  : 30;

/**
 * The ELK graph again, each box in its lane's band, for ELK to route; and the bands, in the drawing's coordinates.
 * @param {import('../types').Model} model
 * @param {any} graph the graph ELK laid out
 * @param {any} res ELK's result
 * @param {boolean} flowH
 */
function laneGraph(model, graph, res, flowH) {
  const A = flowH ? 'x' : 'y', C = flowH ? 'y' : 'x', SA = flowH ? 'width' : 'height', SC = flowH ? 'height' : 'width';
  const lanes = /** @type {import('../types').ModelFrame[]} */ (model.root.items.filter(it => it.type === 'frame' && /** @type {any} */ (it).swim));
  const laneOf = new Map();
  for (const l of lanes) for (const it of l.items) laneOf.set(it.id, l);
  // a box the author did not write (a concentrator) goes in the lane of the first box it links
  const lane = id => { const e = model.edges.find(e => e.a === id || e.b === id); return laneOf.get(id) || (e && laneOf.get(e.a === id ? e.b : e.a)) || lanes[0]; };
  // the layers: boxes whose spans along the flow overlap stand in one
  const items = res.children.map(c => ({ c, l: lane(c.id) })).sort((p, q) => p.c[A] - q.c[A]);
  let layer = -1, end = -Infinity;
  for (const it of items) { if (it.c[A] >= end - 0.5) layer++; it.k = layer; end = Math.max(end, it.c[A] + it.c[SA]); }
  const GAP = Math.round(30 * model.spacing);
  const stacks = new Map();
  for (const it of items) { const key = it.l.id + '|' + it.k; if (!stacks.has(key)) stacks.set(key, []); stacks.get(key).push(it); }
  const depth = new Map(lanes.map(l => [l, 0]));
  for (const st of stacks.values()) { st.sort((p, q) => p.c[C] - q.c[C]); st.size = st.reduce((t, it) => t + it.c[SC], 0) + GAP * (st.length - 1); depth.set(st[0].l, Math.max(depth.get(st[0].l), st.size)); }
  const head = laneHeader(model, flowH);
  // the bands, from EDGE across; each box in the middle of its band, a layer's boxes one after the other
  const bands = [];
  let at = EDGE;
  for (const l of lanes) { const size = depth.get(l) + 2 * LANE_PAD; bands.push({ f: l, c0: at, size }); at += size + LANE_GAP; }
  const bandOf = new Map(bands.map(b => [b.f, b]));
  const want = new Map();
  for (const st of stacks.values()) {
    const b = bandOf.get(st[0].l);
    let c = b.c0 + (b.size - st.size) / 2;
    for (const it of st) { want.set(it.c.id, c); c += it.c[SC] + GAP; }
  }
  const minC = Math.min(...want.values()), maxC = Math.max(...items.map(it => want.get(it.c.id) + it.c[SC]));
  const last = bands[bands.length - 1], farC = last.c0 + last.size;
  // ELK keeps the places given (up to a shift of the whole): the padding puts the first band's edge at EDGE
  const pad = flowH
    ? `[top=${minC},left=${EDGE + head + LANE_PAD},bottom=${farC - maxC + EDGE},right=${EDGE + LANE_PAD}]`
    : `[top=${EDGE + head + LANE_PAD},left=${minC},bottom=${EDGE + LANE_PAD},right=${farC - maxC + EDGE}]`;
  const children = graph.children.map(ch => {
    const r = res.children.find(c => c.id === ch.id);
    return r ? { ...ch, [A]: r[A], [C]: want.get(ch.id) } : ch;
  });
  const g2 = {
    ...graph, children,
    layoutOptions: {
      ...graph.layoutOptions, 'elk.padding': pad,
      'elk.layered.layering.strategy': 'INTERACTIVE', 'elk.layered.crossingMinimization.strategy': 'INTERACTIVE',
      'elk.layered.nodePlacement.strategy': 'INTERACTIVE', 'elk.layered.cycleBreaking.strategy': 'INTERACTIVE',
    },
  };
  return { graph: g2, bands, want, head };
}

/**
 * The lanes as zones: each band the whole length of the drawing; a box ELK moved out of its place in its band is put
 * back. Returns the links of the boxes put back, to be routed again.
 * @param {import('../types').Drawing} rm
 * @param {{ bands: any[], head: number, want: Map<string, number> }} lanes
 * @param {boolean} flowH
 */
function placeLanes(rm, lanes, flowH) {
  const len = flowH ? rm.width : rm.height, C = flowH ? 'y' : 'x';
  // ELK keeps the places given up to a shift of the whole (room for the labels over the first band's links): the
  // bands move with it
  const shifts = rm.nodes.filter(n => lanes.want.has(n.id)).map(n => n[C] - lanes.want.get(n.id)).sort((a, b) => a - b);
  const shift = shifts.length ? shifts[Math.floor(shifts.length / 2)] : 0;
  const back = new Set();
  for (const n of rm.nodes) {
    if (!lanes.want.has(n.id) || Math.abs(n[C] - lanes.want.get(n.id) - shift) < 0.5) continue;
    n[C] = lanes.want.get(n.id) + shift;
    for (const r of rm.edges) if (r.e.a === n.id || r.e.b === n.id) back.add(r);
  }
  for (const b of lanes.bands) {
    const fr = rm.frames.find(f => f.f === b.f);
    if (!fr) continue;
    if (flowH) Object.assign(fr, { x: EDGE, y: b.c0 + shift, w: len - 2 * EDGE, h: b.size });
    else Object.assign(fr, { x: b.c0 + shift, y: EDGE, w: b.size, h: len - 2 * EDGE });
    fr.lane = { head: lanes.head, flowH };
    fr.widen = null;
  }
  return back;
}
export { laneGraph, placeLanes };
