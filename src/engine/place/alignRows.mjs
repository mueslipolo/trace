import { crossSeg } from '../geometry.mjs';


// align a b: the stacks were padded so the two nodes sit at the same offset, and the link between them
// was made straight, but ELK still leaves them a few pixels apart (long links put placeholder nodes in
// the layers). Slide one stack the last bit, re-route the links that touch it with a small step, and
// draw the link between the two nodes as a straight line. A pair that cannot be slid without touching
// a node or crossing a link is left as it is, and said so.
/**
 * @param {import('../types').Drawing} rm
 * @param {import('../types').Model} model
 */
function alignRows(rm, model, HIER) {
  const within = (a, b) => { for (let q = a; q; q = q.parent) if (q === b) return true; return false; };
  // Slide a region along X by dd: its nodes, the stacks in it, the frames in it; the links with a point in its
  // box move with it and get a small step where they enter it. Refused (false) when the moved box would touch
  // a node outside it, or a link that does not touch it would cross it.
  function slide(inRegion, box, X, Y, dd, stacks, frames) {
    const moved = { ...box, [X]: box[X] + dd };
    const hits = [...model.nodes.values()].some(o => o.x !== undefined && !inRegion(o) &&
      o.x < moved.x + moved.w && moved.x < o.x + o.w && o.y < moved.y + moved.h && moved.y < o.y + o.h);
    if (hits) return false;
    const inside = q => q.x >= box.x - 0.5 && q.x <= box.x + box.w + 0.5 && q.y >= box.y - 0.5 && q.y <= box.y + box.h + 0.5;
    const cuts = rm.edges.some(r => {
      if (r.pts.some(inside)) return false;
      for (let i = 1; i < r.pts.length; i++) {
        const q = r.pts[i - 1], w = r.pts[i];
        const x1 = Math.min(q.x, w.x), x2 = Math.max(q.x, w.x), y1 = Math.min(q.y, w.y), y2 = Math.max(q.y, w.y);
        if (x1 < moved.x + moved.w && moved.x < x2 + 0.01 && y1 < moved.y + moved.h && moved.y < y2 + 0.01) return true;
      }
      return false;
    });
    if (cuts) return false;
    for (const o of model.nodes.values()) if (o.x !== undefined && inRegion(o)) o[X] += dd;
    for (const g of stacks) g[X] += dd;
    for (const f of frames) f[X] += dd;
    // (a link may end on a zone itself, on its border: when the zone is in the region, that end moves with it, as an
    // end on a box in it does; the box above is the zone's members with a margin, and its border can lie outside it)
    const zoneIn = id => { const F = !model.nodes.has(id) && model.frames.get(id); return !!F && inRegion(F); };
    const endIn = id => { const n = model.nodes.get(id); return n ? n.x !== undefined && inRegion(n) : zoneIn(id); };
    for (const r of rm.edges) {
      // a link with both ends in the region moves whole; one that leaves it gets a step where it does
      const whole = endIn(r.e.a) && endIn(r.e.b);
      const flags = whole ? r.pts.map(() => true) : r.pts.map(inside);
      if (!whole && r.pts.length) { if (zoneIn(r.e.a)) flags[0] = true; if (zoneIn(r.e.b)) flags[flags.length - 1] = true; }
      if (!flags.some(Boolean)) continue;
      const out = [];
      r.pts.forEach((q, i) => {
        const n = { ...q };
        if (flags[i]) n[X] += dd;
        if (i > 0 && flags[i] !== flags[i - 1]) {
          const prev = out[out.length - 1];
          if (Math.abs(prev[X] - n[X]) > 0.5 && Math.abs(r.pts[i - 1][X] - q[X]) < 0.5) {
            const m = (prev[Y] + n[Y]) / 2;
            out.push({ [X]: prev[X], [Y]: m }, { [X]: n[X], [Y]: m });
          }
        }
        out.push(n);
      });
      r.pts = out;
      if (r.lab && (whole || inside({ x: r.lab.x, y: r.lab.y }))) r.lab[X] += dd;
    }
    return true;
  }
  // the link between two nodes that are now level: one straight line from the near side of one to the other
  function straighten(A, B, X, Y, W, L) {
    const r = rm.edges.find(o => (o.e.a === A.id && o.e.b === B.id) || (o.e.a === B.id && o.e.b === A.id));
    if (!r) return;
    const lo = A[Y] + A[L] <= B[Y] ? [A, B] : B[Y] + B[L] <= A[Y] ? [B, A] : null;
    if (!lo) return;
    const [first, second] = lo;
    const c = A[X] + A[W] / 2, a0 = first[Y] + first[L], a1 = second[Y];
    const line = [{ [X]: c, [Y]: a0 }, { [X]: c, [Y]: a1 }].map(q => ({ x: Y === 'x' ? q[Y] : q[X], y: Y === 'x' ? q[X] : q[Y] }));
    const blocked = [...model.nodes.values()].some(o => o !== A && o !== B && o.x !== undefined &&
      o[X] < c + 1 && c - 1 < o[X] + o[W] && o[Y] < a1 && a0 < o[Y] + o[L]);
    if (blocked) return;
    r.pts = r.e.a === first.id ? line : line.reverse();
    if (r.lab) { r.lab = { ...r.lab, anchor: 'middle', x: (a0 + a1) / 2, y: c - 6 - (r.e.lab ? r.e.lab.h : 0) }; }
  }

  // pairs inside two stacks (the stacks were padded; slide one the last bit)
  for (const al of model.alignPairs || []) {
    const { A, B, ga, gb, vert } = al;
    if (A.x === undefined || B.x === undefined) continue;
    const X = vert ? 'y' : 'x', Y = vert ? 'x' : 'y', W = vert ? 'h' : 'w', L = vert ? 'w' : 'h';
    const d = (A[X] + A[W] / 2) - (B[X] + B[W] / 2);
    if (Math.abs(d) >= 0.5) {
      let done = false;
      for (const [g, dd] of [[gb, d], [ga, -d]]) {
        if (slide(it => it.parent === g, { x: g.x, y: g.y, w: g.w, h: g.h }, X, Y, dd, [g], [])) { done = true; break; }
      }
      if (!done) { (model.alignNotes = model.alignNotes || []).push(`align ${A.id} ${B.id}: they could not be brought level without touching another node or link, so they are left as laid out`); continue; }
    }
    straighten(A, B, X, Y, W, L);
  }

  // pairs of single nodes, or nodes in zones: the node, or the outermost zone round it that does not hold the
  // other one, slides (with everything in it) until the two nodes are level
  for (const al of model.alignLoose || []) {
    const { A, B } = al;
    if (A.x === undefined || B.x === undefined) continue;
    const dx = Math.abs((A.x + A.w / 2) - (B.x + B.w / 2)), dy = Math.abs((A.y + A.h / 2) - (B.y + B.h / 2));
    const vert = dx >= dy;       // side by side: level means the same y
    const X = vert ? 'y' : 'x', Y = vert ? 'x' : 'y', W = vert ? 'h' : 'w', L = vert ? 'w' : 'h';
    const d = (A[X] + A[W] / 2) - (B[X] + B[W] / 2);
    if (Math.abs(d) >= 0.5) {
      const regionOf = (n, other) => {
        let frame = null;
        for (let q = n.parent; q; q = q.parent) if (q.type === 'frame') { if (within(other, q)) break; frame = q; }
        return frame;
      };
      const tries = [[B, A, d], [A, B, -d]].map(([n, other, dd]) => ({ n, F: regionOf(n, other), dd }));
      // the smaller region first: a single node before a zone
      tries.sort((p, q) => (p.F ? 1 : 0) - (q.F ? 1 : 0));
      // a zone slides with the nodes that hang from it alone (every link of theirs goes into it, as a browser
      // under its server), when there is room for them too; else on its own
      const hangers = F => [...model.nodes.values()].filter(o => o.x !== undefined && !within(o, F) && o !== A && o !== B && (() => {
        const es = model.edges.filter(e => e.a === o.id || e.b === o.id);
        return es.length && es.every(e => { const t = model.nodes.get(e.a === o.id ? e.b : e.a); return t && within(t, F); });
      })());
      let done = false;
      for (const { n, F, dd } of tries) for (const extra of F ? [hangers(F), []] : [[]]) {
        if (done) break;
        const inZone = F ? [...model.nodes.values()].filter(o => o.x !== undefined && within(o, F)) : [n];
        const members = [...inZone, ...extra];
        const pad = F ? 20 : 0;
        const x1 = Math.min(...members.map(o => o.x)) - pad, y1 = Math.min(...members.map(o => o.y)) - (F ? 36 : 0);
        const x2 = Math.max(...members.map(o => o.x + o.w)) + pad, y2 = Math.max(...members.map(o => o.y + o.h)) + pad;
        const box = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
        const stacks = model.groups.filter(g => g.x !== undefined && g.items.length && members.includes(g.items[0]));
        const frames = rm.frames.filter(f => F && within(f.f, F));
        if (slide(F ? (o => within(o, F) || extra.includes(o)) : (o => o === n), box, X, Y, dd, stacks, frames)) done = true;
      }
      if (!done) { (model.alignNotes = model.alignNotes || []).push(`align ${A.id} ${B.id}: they could not be brought level without touching another node or link, so they are left as laid out`); continue; }
    }
    straighten(A, B, X, Y, W, L);
  }

  // Zones side by side in one layer share their top (their left edge in a flow to the right) in the layouts that are
  // not per zone: a zone that starts later than a neighbour slides back, with everything in it, when the room is
  // free. (The per-zone layout does this as it goes, on the zones themselves; side zones keep their place.)
  if (!HIER) {
    const flowH = model.direction === 'RIGHT';
    const X = flowH ? 'x' : 'y', Y = flowH ? 'y' : 'x', W = flowH ? 'w' : 'h', L = flowH ? 'h' : 'w';
    const boxOf = F => {
      const ms = [...model.nodes.values()].filter(o => o.x !== undefined && within(o, F));
      if (!ms.length) return null;
      const x1 = Math.min(...ms.map(o => o.x)), y1 = Math.min(...ms.map(o => o.y)), x2 = Math.max(...ms.map(o => o.x + o.w)), y2 = Math.max(...ms.map(o => o.y + o.h));
      return { F, ms, x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
    };
    const byParent = new Map();
    for (const F of model.frames.values()) {
      // (a lane runs the whole length of the drawing: its steps stand where ELK put them along the flow)
      if (F.side || F.swim || F.id.startsWith('_')) continue;
      const b = boxOf(F);
      if (!b) continue;
      if (!byParent.has(F.parent)) byParent.set(F.parent, []);
      byParent.get(F.parent).push(b);
    }
    for (const list of byParent.values()) {
      if (list.length < 2) continue;
      // groups: zones whose spans along the flow overlap (as drawn: the title band before the contents, a margin
      // after) and that stand apart across it
      const groups = [];
      for (const b of [...list].sort((p, q) => p[X] - q[X])) {
        const g = groups.find(g => g.some(o => b[X] - 34 < o[X] + o[W] + 8 && o[X] - 34 < b[X] + b[W] + 8 && (b[Y] + b[L] <= o[Y] || o[Y] + o[L] <= b[Y])));
        if (g) g.push(b); else groups.push([b]);
      }
      for (const g of groups) {
        if (g.length < 2) continue;
        const top = Math.min(...g.map(b => b[X]));
        for (const b of g) {
          const dd = top - b[X];
          if (Math.abs(dd) < 0.5) continue;
          // the zone as drawn: its title above the contents (to the left when the flow runs right), a margin round them
          const pad = 8, box = { x: b.x - (flowH ? 34 : pad), y: b.y - (flowH ? pad : 34), w: b.w + pad + (flowH ? 34 : pad), h: b.h + pad + (flowH ? pad : 34) };
          const stacks = model.groups.filter(s2 => s2.x !== undefined && s2.items.length && b.ms.includes(s2.items[0]));
          const frames = rm.frames.filter(f => within(f.f, b.F));
          // kept only if it adds no crossing
          const crossings = () => { let k = 0; const E = rm.edges.filter(r => r.pts); for (let i = 0; i < E.length; i++) for (let j = i + 1; j < E.length; j++) for (let a = 1; a < E[i].pts.length; a++) for (let c = 1; c < E[j].pts.length; c++) if (crossSeg(E[i].pts[a - 1], E[i].pts[a], E[j].pts[c - 1], E[j].pts[c])) k++; return k; };
          const before = crossings();
          /** @type {any} */
          const snap = { nodes: b.ms.map(o => [o, o.x, o.y]), stacks: stacks.map(o => [o, o.x, o.y]), frames: frames.map(o => [o, o.x, o.y]), links: rm.edges.map(r => [r, r.pts, r.lab && { ...r.lab }]) };
          if (slide(o => within(o, b.F), box, X, Y, dd, stacks, frames) && crossings() > before) {
            for (const [o, x, y] of [...snap.nodes, ...snap.stacks, ...snap.frames]) { o.x = x; o.y = y; }
            for (const [r, pts, lab] of snap.links) { r.pts = pts; if (lab) r.lab = lab; }
          }
        }
      }
    }
  }
}
export { alignRows };
