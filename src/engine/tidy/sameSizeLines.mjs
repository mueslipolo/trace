


// [side span]: a side zone is as tall (as wide, beside a flow to the right) as the zones it is linked to, from
// the top of the first to the bottom of the last, and the nodes in it move level with what they are linked to,
// so the links across the gutter are straight. Done after the layout; the links that touch a moved node are
// drawn again, the others stay as they were.
// A side zone stands beside the whole main block, so a part of the drawing that is not level with it (a wide zone
// further down) can hold it far from the zones it serves. It slides back toward what is level with it, keeping the
// gutter it had; the parts of its links out in that gutter come with it. Nothing moves when nothing is level.
// Boxes lined up are the same size, when they can be (the owner): in a zone, boxes side by side whose span across the
// row lies within the tallest one's (lined up by their tops, centres or bottoms) take its top and bottom; boxes one
// above the other whose span lies within the widest one's take its left and right. The links on the sides that move
// follow along their own stretch, which only gets shorter (the step comes after the routing, before the labels). A
// box grows only if every such stretch is long enough, it then comes within 6px of no other box and 4px of no other
// link, and it stays 8px inside its zone. Tables, dots, junctions and span boxes keep their size.
/**
 * @param {import('../types').Drawing} rm
 * @param {import('../types').Model} model
 */
function sameSizeLines(rm, model) {
  const zoneOf = n => { const m = model.nodes.get(n.id); for (let p = m && m.parent; p; p = p.parent) if (p.type === 'frame') return p; return null; };
  const boxes = rm.nodes.filter(n => n.x !== undefined && !n.cols && !n.span && !['junction', 'start', 'final', 'end', 'table'].includes(n.kind) && !(n.tags || []).includes('span'));
  const frameBox = f => f && rm.frames.find(b => b.f === f);
  // a box a span box feeds keeps its width: the span box is as wide as the row it feeds
  const spans = new Set(rm.nodes.filter(n => n.span || (n.tags || []).includes('span')).map(n => n.id));
  const fedBySpan = new Set(model.edges.flatMap(e => spans.has(e.a) ? [e.b] : spans.has(e.b) ? [e.a] : []));
  const ov = (a, b, m) => a.x < b.x + b.w + m && b.x - m < a.x + a.w && a.y < b.y + b.h + m && b.y - m < a.y + a.h;
  for (const [C, S, P] of [['y', 'h', 'x'], ['x', 'w', 'y']]) {        // rows: same height; columns: same width
    const done = new Set();
    for (const T of [...boxes].sort((a, b) => b[S] - a[S])) {
      if (done.has(T)) continue;
      done.add(T);
      const z = zoneOf(T);
      if (S === 'w' && fedBySpan.has(T.id)) continue;
      const line = boxes.filter(n => !done.has(n) && zoneOf(n) === z && n[C] >= T[C] - 1 && n[C] + n[S] <= T[C] + T[S] + 1 && !(S === 'w' && fedBySpan.has(n.id)));
      for (const n of line) {
        done.add(n);
        const dLo = n[C] - T[C], dHi = T[C] + T[S] - (n[C] + n[S]);     // how far its two sides move out
        if (dLo + dHi < 1) continue;
        const grown = { x: n.x, y: n.y, w: n.w, h: n.h, [C]: T[C], [S]: T[S] };
        if (rm.nodes.some(o => o !== n && o !== T && o.x !== undefined && ov(grown, o, 6))) continue;
        // nor into another link's path (its own links only get shorter: the step comes after the routing)
        if (rm.edges.some(r => r.pts && r.e.a !== n.id && r.e.b !== n.id && r.pts.some((p, i) => i && ov(grown, { x: Math.min(p.x, r.pts[i - 1].x), y: Math.min(p.y, r.pts[i - 1].y), w: Math.abs(p.x - r.pts[i - 1].x), h: Math.abs(p.y - r.pts[i - 1].y) }, 4)))) continue;
        const fb = frameBox(z);
        if (fb && !(grown.x >= fb.x + 8 && grown.y >= fb.y + 8 && grown.x + grown.w <= fb.x + fb.w - 8 && grown.y + grown.h <= fb.y + fb.h - 8)) continue;
        // and 8px out of every zone it is not in
        const holds = f => { const m = model.nodes.get(n.id); for (let p = m && m.parent; p; p = p.parent) if (p === f) return true; return false; };
        if (rm.frames.some(f => !holds(f.f) && ov(grown, f, 8))) continue;
        // the links on the two sides that move: their end slides out along its own stretch
        const moves = [];
        let ok = true;
        for (const r of rm.edges) {
          if (!r.pts || r.pts.length < 2) continue;
          for (const atEnd of [false, true]) {
            if ((atEnd ? r.e.b : r.e.a) !== n.id) continue;
            const i = atEnd ? r.pts.length - 1 : 0, j = atEnd ? i - 1 : 1, p = r.pts[i], q = r.pts[j];
            const lo = Math.abs(p[C] - n[C]) < 1.5, hi = Math.abs(p[C] - (n[C] + n[S])) < 1.5;
            if (!lo && !hi) continue;                          // on a side that does not move
            const dv = lo ? dLo : dHi;
            if (dv < 0.5) continue;
            // (the end stretch keeps 10px at least: a turn closer to the box reads as touching it)
            if (Math.abs(p[P] - q[P]) >= 0.5 || Math.abs(q[C] - p[C]) < dv + 10) { ok = false; break; }
            moves.push([p, lo ? -dv : dv]);
          }
          if (!ok) break;
        }
        if (!ok) continue;
        for (const [p, dv] of moves) p[C] += dv;
        n[C] = T[C]; n[S] = T[S];
      }
    }
  }
}
export { sameSizeLines };
