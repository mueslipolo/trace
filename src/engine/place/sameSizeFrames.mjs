

// same-width / same-height on frames: a frame takes its size from its contents, so the narrower ones are
// grown to the size of the widest afterwards, around their centre when that is free, else to the side
// that is, keeping a gap of 10px from other frames. A frame that cannot grow without covering another frame or node stays as it is, and says so.
/**
 * @param {import('../types').Drawing} rm
 * @param {import('../types').Model} model
 */
function sameSizeFrames(rm, model) {
  for (const ss of model.sameSize) {
    if (ss.kind !== 'frame') continue;
    const A = ss.axis === 'w' ? 'x' : 'y', S = ss.axis;
    const boxes = ss.ids.map(id => rm.frames.find(f => f.f.id === id)).filter(Boolean);
    if (boxes.length < 2) continue;
    const target = Math.max(...boxes.map(b => b[S]));
    const within = (a, b) => { for (let p = a; p; p = p.parent) if (p === b) return true; return false; };
    const owns = (fr, n) => within(n.parent, fr);
    const free0 = (b, pos) => {
      const c = { ...b, [A]: pos, [S]: target };
      const hit = (u, v) => u.x < v.x + v.w - 1 && v.x < u.x + u.w - 1 && u.y < v.y + v.h - 1 && v.y < u.y + u.h - 1;
      const gap = 10, cg = { x: c.x - gap, y: c.y - gap, w: c.w + 2 * gap, h: c.h + 2 * gap };
      if (rm.frames.some(o => o !== b && !boxes.includes(o) && !within(o.f, b.f) && !within(b.f, o.f) && hit(cg, o))) return false;
      if (rm.frames.some(o => o !== b && !boxes.includes(o) && !within(o.f, b.f) && !within(b.f, o.f) && hit(c, o))) return false;
      if (rm.nodes.some(n => n.x !== undefined && !owns(b.f, n) && !(n.tags && n.tags.includes('bridge')) && hit(c, n))) return false;
      return true;
    };
    // one common box that holds every frame as it is, so the edges line up as well as the sizes: from the
    // widest frame's edge when the others fit in it
    const lmin = Math.max(...boxes.map(b => b[A] + b[S])) - target, lmax = Math.min(...boxes.map(b => b[A]));
    if (lmin <= lmax + 0.5) {
      const widest = boxes.reduce((m, b) => b[S] > m[S] ? b : m, boxes[0]);
      const L = Math.min(lmax, Math.max(lmin, widest[A]));
      if (boxes.every(b => free0(b, L))) { for (const b of boxes) { b[A] = L; b[S] = target; } continue; }
    }
    for (const b of boxes) {
      const d = target - b[S];
      if (d < 0.5) continue;
      const free = pos => {
        const c = { ...b, [A]: pos, [S]: target };
        const hit = (u, v) => u.x < v.x + v.w - 1 && v.x < u.x + u.w - 1 && u.y < v.y + v.h - 1 && v.y < u.y + u.h - 1;
        // and keeps a gap from every other frame: a border touching another one reads as one zone
        const gap = 10, cg = { x: c.x - gap, y: c.y - gap, w: c.w + 2 * gap, h: c.h + 2 * gap };
        if (rm.frames.some(o => o !== b && !within(o.f, b.f) && !within(b.f, o.f) && hit(cg, o))) return false;
        if (rm.nodes.some(n => n.x !== undefined && !owns(b.f, n) && !(n.tags && n.tags.includes('bridge')) && hit(c, n))) return false;
        return true;
      };
      // and stays inside the zones round it, and on the page
      const inside = pos => { const c = { ...b, [A]: pos, [S]: target }; return c.x >= 8 && c.y >= 0 && rm.frames.every(o => !within(b.f, o.f) || o === b || (c.x >= o.x + 10 && c.y >= o.y + 10 && c.x + c.w <= o.x + o.w - 10 && c.y + c.h <= o.y + o.h - 10)); };
      const pos = [b[A] - d / 2, b[A], b[A] - d].find(p => free(p) && inside(p));
      if (pos === undefined) { (rm.notes = rm.notes || []).push(`same-${ss.axis === 'w' ? 'width' : 'height'}: the frame "${b.f.id}" cannot grow to match without covering something, so it keeps its size`); continue; }
      b[A] = pos; b[S] = target;
    }
  }
}
export { sameSizeFrames };
