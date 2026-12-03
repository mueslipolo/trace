import { simplifyPts } from '../geometry.mjs';


// Links on a concentrator: in the order their other ends lie, 14px apart, centred on its one link, each
// arriving straight; the step of each link stands beside the concentrator, staggered so that none cross.
/** @param {import('../types').Drawing} rm */
function placeOnConcentrators(rm) {
  for (const j of rm.nodes.filter(n => n.kind === 'junction' && n.x !== undefined)) {
    const vert = !!j.barV;                    // links arrive on the left or right side
    const A = vert ? 'y' : 'x', B = vert ? 'x' : 'y', S = vert ? 'h' : 'w', Bs = vert ? 'w' : 'h';
    const fanIn = j.junction === 'last';
    const mine = rm.edges.filter(r => r.pts && (r.e.a === j.id || r.e.b === j.id));
    const one = mine.find(r => r.e.trunk);
    const many = mine.filter(r => r !== one);
    const c = j[A] + j[S] / 2;
    // the wide side faces the many links: left (or top) for a fan-in, right (or bottom) for a fan-out
    const wide = fanIn ? j[B] : j[B] + j[Bs], narrow = fanIn ? j[B] + j[Bs] : j[B];
    const dir = fanIn ? -1 : 1;                    // from the wide side toward the members
    const other = r => rm.nodes.find(n => n.id === (r.e.a === j.id ? r.e.b : r.e.a));
    const items = /** @type {any[]} */ (many.map(r => ({ r, n: other(r) })).filter(x => x.n && x.n.x !== undefined));
    // a route that passes through no box but the two it joins (and the concentrator)
    const blocksAny = (q, r) => q.some((b, i) => i && rm.nodes.some(m => m.x !== undefined && m !== j && m.id !== r.e.a && m.id !== r.e.b &&
      Math.min(q[i - 1].x, b.x) < m.x + m.w + 4 && m.x - 4 < Math.max(q[i - 1].x, b.x) && Math.min(q[i - 1].y, b.y) < m.y + m.h + 4 && m.y - 4 < Math.max(q[i - 1].y, b.y)));
    items.sort((a, b) => (a.n[A] + a.n[S] / 2) - (b.n[A] + b.n[S] / 2));
    // each link arrives level with its member, so it runs straight; two members at nearly the same level
    // share out the room 14px apart. The bar then reaches from the first link to the last (and its own link).
    items.forEach((it, k) => { it.from = it.n[A] + it.n[S] / 2; it.at = Math.max(it.from, k ? items[k - 1].at + 14 : -Infinity); });
    if (items.length) {
      const lo = Math.min(items[0].at, c), hi = Math.max(items[items.length - 1].at, c);
      j[A] = lo - 7; j[S] = hi - lo + 14;
    }
    // steps: links going toward the middle from above step nearer the concentrator the higher they arrive
    const down = items.filter(it => it.from <= it.at), up = items.filter(it => it.from > it.at);
    down.sort((a, b) => a.at - b.at); up.sort((a, b) => b.at - a.at);
    const stepAt = new Map();
    down.forEach((it, k) => stepAt.set(it, wide + dir * (12 + 8 * k)));
    up.forEach((it, k) => stepAt.set(it, wide + dir * (12 + 8 * k)));
    for (const it of items) {
      const n = it.n, nearSide = fanIn ? n[B] + n[Bs] : n[B];
      const P = (a, b) => vert ? { x: b, y: a } : { x: a, y: b };
      const st = stepAt.get(it);
      let pts = Math.abs(it.from - it.at) < 0.5 ? [P(it.at, nearSide), P(it.at, wide)] : [P(it.from, nearSide), P(it.from, st), P(it.at, st), P(it.at, wide)];
      if (!fanIn) pts = pts.reverse();
      // the plain route only when nothing stands in its way; otherwise the layout's route, its last stretch
      // moved to the link's place on the concentrator
      const blocks = q => q.some((b, i) => i && rm.nodes.some(m => m.x !== undefined && m !== n && m !== j &&
        Math.min(q[i - 1].x, b.x) < m.x + m.w + 4 && m.x - 4 < Math.max(q[i - 1].x, b.x) && Math.min(q[i - 1].y, b.y) < m.y + m.h + 4 && m.y - 4 < Math.max(q[i - 1].y, b.y)));
      if (blocks(pts)) {
        // the layout's route, arriving at a free place on the bar: not level with the bar's own link (it would
        // read as one line through the bar) nor with another link; tried at its own level, then 14px steps away
        const q0 = it.r.pts.map(p => ({ ...p })), L = q0.length;
        const e = fanIn ? L - 1 : 0, e1 = fanIn ? L - 2 : 1, e2 = fanIn ? L - 3 : 2;
        const taken = v => Math.abs(v - c) < 10 || items.some(o => o !== it && o.placed !== undefined && Math.abs(o.placed - v) < 10);
        pts = it.r.pts;
        if (L >= 3 && Math.abs(q0[e][A] - q0[e1][A]) < 0.5 && Math.abs(q0[e1][B] - q0[e2][B]) < 0.5) {
          for (const d of [0, 14, -14, 28, -28, 42, -42]) {
            const v = q0[e][A] + d;
            if (taken(v)) continue;
            const q = q0.map(p => ({ ...p }));
            q[e] = { ...q[e], [A]: v, [B]: wide }; q[e1] = { ...q[e1], [A]: v };
            if (!blocks(q)) { pts = q; break; }
          }
        }
      }
      it.placed = (fanIn ? pts[pts.length - 1] : pts[0])[A];
      it.r.pts = pts;
    }
    if (items.length) {
      const lo = Math.min(c, ...items.map(it => it.placed)), hi = Math.max(c, ...items.map(it => it.placed));
      j[A] = lo - 7; j[S] = hi - lo + 14;
    }
    if (one) {
      // the bar's own link arrives at a free level, as a bus's trunk does: level with a member's link it would
      // read as one line through the bar, and a few pixels beside one as a slip, so it takes a gap between two
      // of them, the one nearest the middle of all of them (with a short step before the bar)
      const P = (a, b) => vert ? { x: b, y: a } : { x: a, y: b };
      const lv = items.map(it => it.placed).sort((u, v) => u - v);
      let t = c;
      if (lv.some(v => Math.abs(v - t) < 14)) {
        const mid = lv.length ? (lv[0] + lv[lv.length - 1]) / 2 : c;
        const gaps = [];
        for (let k = 1; k < lv.length; k++) if (lv[k] - lv[k - 1] >= 28) gaps.push((lv[k] + lv[k - 1]) / 2);
        const order = g => g.sort((u, v) => Math.abs(u - mid) - Math.abs(v - mid) || Math.abs(u - c) - Math.abs(v - c));
        // failing a gap wide enough, the nearest of the narrower ones, then a place past either end
        if (!gaps.length) for (let k = 1; k < lv.length; k++) if (lv[k] - lv[k - 1] >= 20) gaps.push((lv[k] + lv[k - 1]) / 2);
        if (!gaps.length && lv.length) gaps.push(lv[0] - 14, lv[lv.length - 1] + 14);
        t = order(gaps)[0];
      }
      const q = one.pts.map(p => ({ ...p })), L = q.length;
      const step = narrow - dir * 12;            // just outside the narrow side, away from the members
      // the trunk meets the line straight from its hub when the hub stands over the line: where it leaves the hub,
      // if that is within the line's reach, level with a branch (it runs straight on into it) or clear of them all
      // by 14px, and nothing stands in the way (two bends fewer, and the line is seen to come from the hub)
      const h0 = fanIn ? q[L - 1] : q[0], h1 = fanIn ? q[L - 2] : q[1];
      const ts = h0[A], spot = P(ts, narrow);
      if (L > 2 && Math.abs(h1[A] - h0[A]) < 0.5 && lv.length && ts >= lv[0] - 0.5 && ts <= lv[lv.length - 1] + 0.5 &&
        lv.every(v => Math.abs(v - ts) < 0.5 || Math.abs(v - ts) >= 14) && !blocksAny(fanIn ? [spot, h0] : [h0, spot], one)) {
        one.pts = fanIn ? [spot, { ...h0 }] : [{ ...h0 }, spot];
        continue;
      }
      if (fanIn) {
        if (Math.abs(t - q[0][A]) < 0.5 && L > 1 && Math.abs(q[1][A] - q[0][A]) < 0.5) { q[0] = P(t, narrow); }
        else if (L > 1 && Math.abs(q[1][A] - c) < 0.5) { q.splice(0, 1, P(t, narrow), P(t, step), P(q[1][A], step)); }
        else q[0] = P(t, narrow);
      } else {
        if (L > 1 && Math.abs(q[L - 2][A] - c) < 0.5 && Math.abs(t - c) > 0.5) q.splice(L - 1, 1, P(q[L - 2][A], step), P(t, step), P(t, narrow));
        else q[L - 1] = P(t, narrow);
      }
      one.pts = simplifyPts(q);
      // the node at the other end, when nothing else is tied to it and the room is free, slides level with the
      // place the link leaves the line, so the link is one straight line
      const O = rm.nodes.find(n => n.id === (one.e.a === j.id ? one.e.b : one.e.a));
      if (O && O.x !== undefined && !O.cols && !O.span && rm.edges.filter(r => r.e.a === O.id || r.e.b === O.id).length === 1) {
        const d = t - (O[A] + O[S] / 2);
        const nb = { x: O.x, y: O.y, w: O.w, h: O.h }; nb[A] += d;
        const near = (a, b, g) => a.x < b.x + b.w + g && b.x < a.x + a.w + g && a.y < b.y + b.h + g && b.y < a.y + a.h + g;
        const inside = (a, f, g) => a.x >= f.x + g && a.y >= f.y + g && a.x + a.w <= f.x + f.w - g && a.y + a.h <= f.y + f.h - g;
        const free = Math.abs(d) > 0.5 && rm.nodes.every(n => n === O || n === j || n.x === undefined || !near(n, nb, 12)) &&
          (rm.frames || []).every(f => inside(O, f, 0) ? inside(nb, f, 10) : !near(nb, f, 6)) &&
          rm.edges.every(r => r === one || !r.pts || r.e.rail || r.e.lifeline || !r.pts.some((p, k) => k && near({ x: Math.min(p.x, r.pts[k - 1].x), y: Math.min(p.y, r.pts[k - 1].y), w: Math.abs(p.x - r.pts[k - 1].x), h: Math.abs(p.y - r.pts[k - 1].y) }, nb, 6)));
        if (free) {
          O[A] += d;
          const far = O[B] > j[B] ? O[B] : O[B] + O[Bs];        // the side of O facing the line
          one.pts = fanIn ? [P(t, narrow), P(t, far)] : [P(t, far), P(t, narrow)];   // as the link runs: out of the line, or into it
        }
      }
      const lo = Math.min(t, ...lv), hi = Math.max(t, ...lv);
      j[A] = lo - 7; j[S] = hi - lo + 14;
    }
  }
}
export { placeOnConcentrators };
