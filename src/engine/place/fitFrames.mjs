import { labelBox } from '../labels.mjs';
import { bridgeAhead, endOnZoneBorders, followZones, frameOfItem, zoneRects } from '../zones.mjs';
import { bridgeZone, leafItems } from './compactBridges.mjs';


// Frames hug their content (ELK leaves room for routing that reads as empty space),
// then [bridge] nodes are set on the border between their frame and the one linking in.
/**
 * @param {import('../types').Drawing} rm
 * @param {import('../types').Model} model
 * @param {boolean} flowH
 */
function fitFrames(rm, model, flowH) {
  const box = new Map(rm.frames.map(fr => [fr.f.id, fr]));
  const PAD = 18;
  const was = zoneRects(rm);
  for (const fr of [...rm.frames].sort((a, b) => b.depth - a.depth)) {
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    const add = (x, y, w, h) => { x1 = Math.min(x1, x); y1 = Math.min(y1, y); x2 = Math.max(x2, x + w); y2 = Math.max(y2, y + h); };
    for (const it of leafItems(fr.f)) {
      if ((it.type === 'node' || it.type === 'group') && it.x !== undefined) add(it.x, it.y, it.w, it.h);
      else if (it.type === 'frame' && box.has(it.id)) { const c = box.get(it.id); add(c.x, c.y, c.w, c.h); }
    }
    if (x1 === Infinity) continue;
    const top = fr.f.title ? 34 : PAD;
    let nx = x1 - PAD, nw = x2 - x1 + 2 * PAD;
    const minW = (fr.f.titleW || 0) + 36;
    fr.widen = null;
    if (nw < minW) { fr.widen = { cx1: nx, cx2: nx + nw, minW, ex: fr.x, ew: fr.w }; nx -= (minW - nw) / 2; nw = minW; }
    Object.assign(fr, { x: nx, y: y1 - top, w: nw, h: y2 - y1 + top + PAD });
  }
  // a frame widened to fit its title grows away from its neighbours
  const hit = (a, b) => a !== b && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const nested = (a, b) => { for (let p = a.f.parent; p; p = p.parent) if (p === b.f) return true; return false; };
  for (const fr of rm.frames) {
    if (!fr.widen) continue;
    const { cx1, cx2, minW, ex, ew } = fr.widen;
    // centred first, then where the layout had room for it (ELK puts the spare width on one side), then flush with
    // either end of the contents, then any place in between
    const tries = [fr.x];
    if (ex !== undefined && ew >= minW - 0.5) tries.push(ex, ex + ew - minW);
    tries.push(cx2 - minW, cx1);
    for (let x = cx2 - minW; x <= cx1; x += 4) tries.push(x);
    let placed = false;
    for (const x of tries) {
      const c = { ...fr, x };
      if (!rm.frames.some(o => o !== fr && !nested(fr, o) && !nested(o, fr) && hit(c, o))) { fr.x = x; placed = true; break; }
    }
    // no room beside its neighbours: the zone keeps the width of its contents and its title is shortened (the
    // whole title is kept as the zone's tooltip)
    if (!placed) { fr.x = cx1; fr.w = cx2 - cx1; fr.titleFit = Math.max(40, fr.w - 36); }
  }
  // (a link that ends on a zone itself goes to its new border, or is cut where it meets it)
  followZones(rm, was);
  endOnZoneBorders(rm);

  const frameOf = frameOfItem;
  const within = (a, b) => { for (let p = a; p; p = p.parent) if (p === b) return true; return false; };
  const plans = new Map();
  for (const n of model.nodes.values()) {
    if (!n.tags.includes('bridge') || n.x === undefined) continue;
    const F = frameOf(n);
    if (!F || !box.has(F.id)) continue;
    const fb = box.get(F.id);
    // the zone from the text (bridgeZone): only that one, and only when the layout put it before the bridge and level
    const Q = bridgeZone(n, model);
    if (!Q || !box.has(Q.id)) continue;
    const qb = box.get(Q.id);
    const level = flowH ? qb.y < n.y + n.h && n.y < qb.y + qb.h : qb.x < n.x + n.w && n.x < qb.x + qb.w;
    if (!level || !(flowH ? qb.x < fb.x : qb.y < fb.y)) continue;
    const best = { Q, qb };
    const c = flowH ? n.x + n.w / 2 : n.y + n.h / 2;
    if (bridgeAhead(n, model, flowH)) continue;
    const p = plans.get(F.id) || { fb, cut: Infinity, nodes: [], others: new Map() };
    p.cut = Math.min(p.cut, c);
    p.nodes.push(n);
    p.others.set(best.Q.id, best.qb);
    plans.set(F.id, p);
  }
  // growing a frame must not swallow a node or frame that belongs elsewhere
  const owns = (fr, n) => { for (let p = n.parent; p; p = p.parent) if (p === fr.f) return true; return false; };
  const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const related = (a, b) => within(a.f, b.f) || within(b.f, a.f);
  const clean = (fr, cand) => {
    for (const n of model.nodes.values()) if (n.x !== undefined && !n.tags.includes('bridge') && !owns(fr, n) && overlaps(cand, n)) return false;
    for (const o of rm.frames) if (o !== fr && !related(o, fr) && overlaps(cand, o)) return false;
    return true;
  };
  for (const p of plans.values()) {
    const { fb } = p;
    const grow = (b, n) => {
      if (flowH) { const y1 = Math.min(b.y, n.y - 14), y2 = Math.max(b.y + b.h, n.y + n.h + 14); b.y = y1; b.h = y2 - y1; }
      else { const x1 = Math.min(b.x, n.x - 14), x2 = Math.max(b.x + b.w, n.x + n.w + 14); b.x = x1; b.w = x2 - x1; }
    };
    if (flowH) { const r = fb.x + fb.w; fb.x = p.cut; fb.w = r - p.cut; }
    else {
      const b = fb.y + fb.h; fb.y = p.cut; fb.h = b - p.cut + (fb.f.title ? 16 : 0);
      fb.titleBottom = true;
    }
    const qbKey = (pl, q) => [...pl.others.entries()].find(([, v]) => v === q)[0];
    for (const qb of [...p.others.values()]) {
      const ext = { ...qb };
      if (flowH) { if (ext.x + ext.w < p.cut) ext.w = p.cut - ext.x; }
      else if (ext.y + ext.h < p.cut) ext.h = p.cut - ext.y;
      if (clean(qb, ext)) Object.assign(qb, { w: ext.w, h: ext.h });
      else { p.others.delete(qbKey(p, qb)); continue; }
      for (const n of p.nodes) {
        const c = { ...qb }; grow(c, n);
        if (clean(qb, c)) Object.assign(qb, { x: c.x, y: c.y, w: c.w, h: c.h });
        grow(fb, n);
      }
    }
  }
  // a bridged frame and the frame it touches share one span across the flow, like bands
  for (let pass = 0; pass < 4; pass++) for (const p of plans.values()) {
    for (const qb of p.others.values()) {
      const fb = p.fb;
      let cf, cq;
      if (flowH) { const y1 = Math.min(fb.y, qb.y), y2 = Math.max(fb.y + fb.h, qb.y + qb.h); cf = { ...fb, y: y1, h: y2 - y1 }; cq = { ...qb, y: y1, h: y2 - y1 }; }
      else { const x1 = Math.min(fb.x, qb.x), x2 = Math.max(fb.x + fb.w, qb.x + qb.w); cf = { ...fb, x: x1, w: x2 - x1 }; cq = { ...qb, x: x1, w: x2 - x1 }; }
      const others = rm.frames.filter(o => o !== fb && o !== qb);
      const save = rm.frames; rm.frames = others.concat([fb, qb]);
      if (clean(fb, cf)) Object.assign(fb, { x: cf.x, y: cf.y, w: cf.w, h: cf.h });
      if (clean(qb, cq)) Object.assign(qb, { x: cq.x, y: cq.y, w: cq.w, h: cq.h });
      rm.frames = save;
    }
  }
  // frames may now reach past ELK's canvas
  const labX = rm.edges.filter(r => r.lab && r.e.lab).map(r => labelBox(r).x);
  const labY = rm.edges.filter(r => r.lab && r.e.lab).map(r => labelBox(r).y);
  const minX = Math.min(16, ...rm.frames.map(f => f.x), ...labX.map(x => x + 8)), minY = Math.min(16, ...rm.frames.map(f => f.y), ...labY.map(y => y + 8));
  const dx = 16 - minX, dy = 16 - minY;
  if (dx > 0 || dy > 0) {
    const mv = o => { o.x += dx; o.y += dy; };
    for (const n of model.nodes.values()) if (n.x !== undefined) mv(n);
    for (const g of model.groups) if (g.x !== undefined) mv(g);
    for (const { pts, lab, bez } of rm.edges) { pts.forEach(mv); (bez || []).forEach(mv); if (lab) mv(lab); }
    for (const fr of rm.frames) mv(fr);
    rm.width += dx; rm.height += dy;
  }
  for (const r of rm.edges) {
    if (!r.lab || !r.e.lab) continue;
    const lb = labelBox(r);
    rm.width = Math.max(rm.width, lb.x + lb.w + 8);
    rm.height = Math.max(rm.height, lb.y + lb.h + 8);
  }
  for (const fr of rm.frames) {
    rm.width = Math.max(rm.width, fr.x + fr.w + 16);
    rm.height = Math.max(rm.height, fr.y + fr.h + 16);
  }
}
export { fitFrames };
