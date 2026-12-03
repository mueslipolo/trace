

// Rails: a band along one edge of the diagram with a bus line facing it. Links to the rail (or to a node
// in it) are kept out of the layout, and drawn here once everything else is placed: each one runs from
// its node straight to the bus, and the bus feeds the nodes in the rail with an arrow.
/**
 * @param {import('../types').Drawing} rm
 * @param {import('../types').Model} model
 * @param {boolean} flowH
 */
function placeRails(rm, model, flowH) {
  rm.rails = [];
  if (!model.rails.size) return;
  rm.notes = rm.notes || [];
  const GAP = 30, PAD = 12;
  const shiftAll = (dx, dy) => {
    for (const n of rm.nodes) { n.x += dx; n.y += dy; }
    for (const g of model.groups) if (g.x !== undefined) { g.x += dx; g.y += dy; }
    for (const f of rm.frames) { f.x += dx; f.y += dy; }
    for (const r of rm.rails) { r.x += dx; r.y += dy; r.bus.forEach(q => { q.x += dx; q.y += dy; }); r.dots.forEach(q => { q.x += dx; q.y += dy; }); }
    for (const r of rm.edges) { r.pts.forEach(q => { q.x += dx; q.y += dy; }); if (r.lab) { r.lab.x += dx; r.lab.y += dy; } }
    rm.width += dx; rm.height += dy;
  };
  for (const rail of model.rails.values()) {
    const side = rail.side || (flowH ? 'bottom' : 'right');
    const horiz = side === 'bottom' || side === 'top';
    const sinks = rail.items.filter(i => i.type === 'node');
    const links = model.edges.filter(e => e.rail === rail);
    if (!links.length && !sinks.length) continue;
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    const add = (x, y, w, h) => { x1 = Math.min(x1, x); y1 = Math.min(y1, y); x2 = Math.max(x2, x + w); y2 = Math.max(y2, y + h); };
    for (const n of rm.nodes) add(n.x, n.y, n.w, n.h);
    for (const f of rm.frames) add(f.x, f.y, f.w, f.h);
    for (const r of rm.rails) add(r.x, r.y, r.w, r.h);
    for (const r of rm.edges) for (const q of r.pts) add(q.x, q.y, 0, 0);
    if (x1 === Infinity) { x1 = y1 = 16; x2 = y2 = 16; }
    const sw = Math.max(0, ...sinks.map(n => n.w)), sh = Math.max(0, ...sinks.map(n => n.h));
    // thickness of the band: the bus, a stub, the nodes, padding
    const T = 22 + (sinks.length ? 18 + (horiz ? sh : sw) : 0) + PAD;
    // the band's other dimension: the whole diagram, and enough for the nodes in the rail
    const need = sinks.reduce((t, n) => t + (horiz ? n.w : n.h) + 16, 0) + 120;
    // beside the diagram the labels of the links sit between its last border and the bus, so that gap grows
    // with the widest label
    const labW = Math.max(0, ...links.map(e => e.lab ? e.lab.w : 0));
    const gap = horiz ? GAP : Math.max(GAP, labW + 18 - 22);
    const L = Math.max(horiz ? x2 - x1 : y2 - y1, need);
    let band;
    if (side === 'bottom') band = { x: x1, y: y2 + gap, w: L, h: T };
    else if (side === 'right') band = { x: x2 + gap, y: y1, w: T, h: L };
    else if (side === 'top') { shiftAll(0, T + gap); band = { x: x1, y: y1, w: L, h: T }; }
    else { shiftAll(T + gap, 0); band = { x: x1, y: y1, w: T, h: L }; }
    // the bus: along the side of the band that faces the diagram
    const busAt = side === 'bottom' ? band.y + 22 : side === 'top' ? band.y + band.h - 22 : side === 'right' ? band.x + 22 : band.x + band.w - 22;
    const R = { rail, side, horiz, x: band.x, y: band.y, w: band.w, h: band.h, bus: [], dots: [] };
    // the nodes in the rail, along the bus; the title takes the start of the band
    let pos = horiz ? band.x + band.w - PAD : band.y + band.h - PAD;
    for (const n of sinks.slice().reverse()) {
      if (horiz) { pos -= n.w; n.x = pos; n.y = side === 'bottom' ? busAt + 18 : busAt - 18 - n.h; pos -= 16; }
      else { pos -= n.h; n.y = pos; n.x = side === 'right' ? busAt + 18 : busAt - 18 - n.w; pos -= 16; }
      rm.nodes.push(n);
    }
    /** @type {any[]} */
    const out = [];
    const sinkLinks = sinks.map(n => {
      const c = horiz ? n.x + n.w / 2 : n.y + n.h / 2;
      const inbound = links.some(e => e.b === n.id || (e.b === rail.id && !e.railFrom));
      const near = side === 'bottom' ? { x: c, y: busAt } : side === 'top' ? { x: c, y: busAt } : side === 'right' ? { x: busAt, y: c } : { x: busAt, y: c };
      const far = horiz ? { x: c, y: side === 'bottom' ? n.y : n.y + n.h } : { x: side === 'right' ? n.x : n.x + n.w, y: c };
      return { n, c, pts: [near, far], inbound };
    });
    // taps
    const taps = [];
    const blocked = new Set();
    for (const e of links) {
      const other = e.railFrom ? e.b : e.a;
      const o = model.nodes.get(other);
      if (!o || o.x === undefined || (o.parent && o.parent.type === 'rail')) continue;
      const used = taps.filter(t => t.o === o).length;
      let c = (horiz ? o.x + o.w / 2 : o.y + o.h / 2) + (used ? (used % 2 ? 1 : -1) * 8 * Math.ceil(used / 2) : 0);
      // a node on the border between two frames (a bridge) would send its tap along that border: take the
      // tap off the middle, towards whichever side of the node is clear of every border
      const nearBorder = v => rm.frames.some(f => horiz
        ? (Math.abs(v - f.x) < 7 || Math.abs(v - f.x - f.w) < 7) && o.y < f.y + f.h && f.y < o.y + o.h + 200
        : (Math.abs(v - f.y) < 7 || Math.abs(v - f.y - f.h) < 7) && o.x < f.x + f.w && f.x < o.x + o.w + 200);
      if (nearBorder(c)) {
        // the place on the node farthest from every border (6px in from its edge at most)
        const lo = (horiz ? o.x : o.y) + 6, hi = (horiz ? o.x + o.w : o.y + o.h) - 6, span = hi - lo;
        const dist = v => Math.min(Infinity, ...rm.frames.flatMap(f => horiz ? [Math.abs(v - f.x), Math.abs(v - f.x - f.w)] : [Math.abs(v - f.y), Math.abs(v - f.y - f.h)]));
        const options = [lo, hi, c - span / 3, c + span / 3, c - span / 4, c + span / 4].filter(v => v >= lo && v <= hi && !nearBorder(v));
        if (options.length) c = options.reduce((best, v) => dist(v) > dist(best) ? v : best);
      }
      const edge = side === 'bottom' ? o.y + o.h : side === 'top' ? o.y : side === 'right' ? o.x + o.w : o.x;
      const nodePt = horiz ? { x: c, y: edge } : { x: edge, y: c };
      const busPt = horiz ? { x: c, y: busAt } : { x: busAt, y: c };
      // anything between the node and the band is crossed
      const lo = Math.min(edge, busAt), hi = Math.max(edge, busAt);
      for (const m of rm.nodes) {
        if (m === o || m.parent === rail) continue;
        const across = horiz ? (m.x < c && c < m.x + m.w && m.y < hi && lo < m.y + m.h) : (m.y < c && c < m.y + m.h && m.x < hi && lo < m.x + m.w);
        if (across) blocked.add(`${e.railFrom ? rail.id : o.id} -> ${e.railFrom ? o.id : rail.id}: crosses ${m.id}`);
      }
      taps.push({ e, o, c, pts: e.railFrom ? [busPt, nodePt] : [nodePt, busPt] });
    }
    for (const b of blocked) rm.notes.push(`rail ${rail.id}: the link ${b}; a rail suits nodes near the edge it runs along`);
    // the bus itself
    const cs = [...taps.map(t => t.c), ...sinkLinks.map(t => t.c)];
    if (cs.length) {
      const a = Math.min(...cs), b = Math.max(...cs);
      R.bus = horiz ? [{ x: a, y: busAt }, { x: b, y: busAt }] : [{ x: busAt, y: a }, { x: busAt, y: b }];
      const busEdge = { a: rail.id, b: rail.id, tags: ['muted'], dashed: false, start: false, end: false, label: '', lab: null, rail };
      out.push({ e: busEdge, pts: R.bus.map(q => ({ ...q })), lab: null });
    }
    // a dot where a tap meets the bus, when two or more do, so the junction reads as a junction
    if (taps.length > 1) for (const t of taps) R.dots.push(t.e.railFrom ? t.pts[0] : t.pts[1]);
    for (const t of taps) {
      // the link's own look (dashes, colour, label), with the arrow where the link points
      const syn = { ...t.e, start: false, end: t.e.railFrom ? t.e.end : false };
      let lab = null;
      if (t.e.lab) {
        if (horiz) lab = { x: t.c + 6, y: (t.pts[0].y + t.pts[1].y) / 2 - t.e.lab.h / 2, anchor: 'start' };
        else {
          // between the border of the last frame the link crosses and the bus, where no zone title is
          const x0 = Math.min(t.pts[0].x, t.pts[1].x), x1 = Math.max(t.pts[0].x, t.pts[1].x);
          const past = Math.max(x0, ...rm.frames.filter(f => f.y < t.c && t.c < f.y + f.h && f.x + f.w > x0 && f.x < x1).map(f => f.x + f.w));
          const room = x1 - past;
          lab = room >= t.e.lab.w + 8 ? { x: (past + x1) / 2, y: t.c - 6 - t.e.lab.h, anchor: 'middle' } : { x: (x0 + x1) / 2, y: t.c - 6 - t.e.lab.h, anchor: 'middle' };
        }
      }
      out.push({ e: syn, pts: t.pts, lab });
    }
    for (const t of sinkLinks) {
      const syn = { a: rail.id, b: t.n.id, tags: ['muted'], dashed: false, start: false, end: t.inbound, label: '', lab: null, rail };
      out.push({ e: syn, pts: t.pts, lab: null });
    }
    rm.edges.push(...out);
    rm.rails.push(R);
    if (side === 'bottom') rm.height = Math.max(rm.height, band.y + band.h + 16);
    if (side === 'right') rm.width = Math.max(rm.width, band.x + band.w + 16);
    rm.width = Math.max(rm.width, band.x + band.w + 16);
    rm.height = Math.max(rm.height, band.y + band.h + 16);
  }
}
export { placeRails };
