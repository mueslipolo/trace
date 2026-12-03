import { frameOfItem } from '../zones.mjs';


// ELK sometimes leaves a [span] node offset from the stack it feeds, by the same amount on
// every link (it keeps frames centred on each other). Slide the span node's frame over when
// that is free, so the links drop straight; links crossing the slid frame's edge get a jog.
// ELK lesson: with INCLUDE_CHILDREN, ELK keeps compound nodes roughly centred on each other, which can leave a node
// offset from what it links to in another frame: hence this, and the per-zone layout (one ELK run per zone).
/**
 * @param {import('../types').Drawing} rm
 * @param {import('../types').Model} model
 * @param {boolean} flowH
 */
function straightenSpans(rm, model, flowH) {
  const X = flowH ? 'y' : 'x', Y = flowH ? 'x' : 'y';
  const within = (a, b) => { for (let p = a; p; p = p.parent) if (p === b) return true; return false; };
  for (const n of model.nodes.values()) {
    if (!n.span || n.x === undefined) continue;
    const g = n.span.g;
    const es = rm.edges.filter(r => !r.e.intra && ((r.e.a === n.id && g.idx.has(r.e.b)) || (r.e.b === n.id && g.idx.has(r.e.a))));
    if (!es.length) continue;
    const offs = es.map(r => {
      const p0 = r.e.a === n.id ? r.pts[0] : r.pts[r.pts.length - 1];
      const p1 = r.e.a === n.id ? r.pts[r.pts.length - 1] : r.pts[0];
      return p1[X] - p0[X];
    });
    const sorted = offs.slice().sort((u, v) => u - v);
    const d = sorted[Math.floor(sorted.length / 2)];
    if (Math.abs(d) < 1 || offs.some(o => Math.abs(o - d) > 16)) continue;
    const F = frameOfItem(n);
    const fbox = F && rm.frames.find(f => f.f === F);
    if (F && within(g, F)) continue;
    const inRegion = it => F ? within(it, F) : it === n;
    const box = fbox ? { x: fbox.x, y: fbox.y, w: fbox.w, h: fbox.h } : { x: n.x, y: n.y, w: n.w, h: n.h };
    const moved = { ...box, [X]: box[X] + d };
    const hits = [...model.nodes.values()].some(o => o.x !== undefined && !inRegion(o) &&
      o.x < moved.x + moved.w && moved.x < o.x + o.w && o.y < moved.y + moved.h && moved.y < o.y + o.h);
    if (hits) continue;
    const inside0 = p => p.x >= box.x - 0.5 && p.x <= box.x + box.w + 0.5 && p.y >= box.y - 0.5 && p.y <= box.y + box.h + 0.5;
    const cuts = rm.edges.some(r => {
      if (es.includes(r) || r.pts.some(inside0)) return false;
      for (let i = 1; i < r.pts.length; i++) {
        const p = r.pts[i - 1], q = r.pts[i];
        const x1 = Math.min(p.x, q.x), x2 = Math.max(p.x, q.x), y1 = Math.min(p.y, q.y), y2 = Math.max(p.y, q.y);
        if (x1 < moved.x + moved.w && moved.x < x2 + 0.01 && y1 < moved.y + moved.h && moved.y < y2 + 0.01) return true;
      }
      return false;
    });
    if (cuts) continue;
    const inside = p => p.x >= box.x - 0.5 && p.x <= box.x + box.w + 0.5 && p.y >= box.y - 0.5 && p.y <= box.y + box.h + 0.5;
    for (const o of model.nodes.values()) if (o.x !== undefined && inRegion(o)) o[X] += d;
    for (const gg of model.groups) if (gg.x !== undefined && gg.items.length && inRegion(gg.items[0])) gg[X] += d;
    if (fbox) fbox[X] += d;
    for (const r of rm.edges) {
      if (es.includes(r)) continue;
      const flags = r.pts.map(inside);
      if (!flags.some(Boolean)) continue;
      const out = [];
      r.pts.forEach((p, i) => {
        const q = { ...p };
        if (flags[i]) q[X] += d;
        if (i > 0 && flags[i] !== flags[i - 1]) {
          const prev = out[out.length - 1];
          if (Math.abs(prev[X] - q[X]) > 0.5 && Math.abs(r.pts[i - 1][X] - p[X]) < 0.5) {
            const mid = (prev[Y] + q[Y]) / 2;
            out.push({ [X]: prev[X], [Y]: mid }, { [X]: q[X], [Y]: mid });
          }
        }
        out.push(q);
      });
      r.pts = out;
      if (r.lab && inside({ x: r.lab.x, y: r.lab.y })) r.lab[X] += d;
    }
    for (const r of es) {
      const fromN = r.e.a === n.id;
      const a = fromN ? r.pts[0] : r.pts[r.pts.length - 1];
      const b = fromN ? r.pts[r.pts.length - 1] : r.pts[0];
      const a2 = { ...a, [X]: a[X] + d };
      /** @type {any[]} */
      let path = [a2, b];
      if (Math.abs(a2[X] - b[X]) > 0.5) {
        const mid = (a2[Y] + b[Y]) / 2;
        path = [a2, { [X]: a2[X], [Y]: mid }, { [X]: b[X], [Y]: mid }, b];
      }
      r.pts = fromN ? path : path.reverse();
      if (r.lab) r.lab[X] = (a2[X] + b[X]) / 2;
    }
  }
}
export { straightenSpans };
