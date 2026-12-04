import { simplifyPts } from '../geometry.mjs';


// Links that meet the same side of a node are kept at least `gap` px apart, so an arrowhead never touches
// the line next to it. Only ends that can slide are moved: the last stretch (across the side) and the one
// before it follow, and nothing moves when it would run into a node. Tables, span nodes and straight links
// keep their places.
// (14px apart: the step had moved nothing for a while, a clearance bug, and the drawings settled without it;
// it now parts ends that bunch up, as two links on one point, without reshaping the rest)
/** @param {import('../types').Drawing} rm */
function spreadEnds(rm, gap0 = 20) {
  const eq = (a, b) => Math.abs(a - b) < 0.5;
  const T = 8;
  const ends = [];
  for (const r of rm.edges) {
    if (r.e.rail || r.e.lifeline || !r.pts || r.pts.length < 2 || r.e.a === r.e.b) continue;
    // a bus branch counts where it leaves its own node (it stays put, the others keep clear of it); at the hub
    // the branches share one point, which counts once
    const q = r.merged ? r.pts : simplifyPts(r.pts);
    r.pts = q;
    for (const end of [0, 1]) {
      const i = end ? q.length - 1 : 0, p = q[i];
      for (const n of rm.nodes) {
        // a span box keeps one place per member for the links to the row it spans (each runs straight); its other
        // links are spread like any box's
        const other = end ? r.e.a : r.e.b;
        if (n.x === undefined || n.cols || (n.span && (!n.span.g || n.span.g.items.some(it => it.id === other)))) continue;
        const c = [['top', Math.abs(p.y - n.y), p.x >= n.x && p.x <= n.x + n.w, p.x], ['bottom', Math.abs(p.y - n.y - n.h), p.x >= n.x && p.x <= n.x + n.w, p.x],
          ['left', Math.abs(p.x - n.x), p.y >= n.y && p.y <= n.y + n.h, p.y], ['right', Math.abs(p.x - n.x - n.w), p.y >= n.y && p.y <= n.y + n.h, p.y]]
          .filter(x => x[1] <= T && x[2]).sort((a, b) => a[1] - b[1]);
        if (!c.length) continue;
        if (r.merged && n.id === r.mergeHub && !r.mergeRep) break;
        const side = c[0][0], pos = c[0][3];
        // the stretch leaving the node must run across the side, and a stretch before it must exist and run along the
        // side, so both stay straight as they slide (ELK can hand over one a fraction of a pixel off, at a zone border
        // its link crosses: slid, it would slant by the whole slide; fuzz seed 215)
        const nx = q[end ? i - 1 : i + 1], nn = q[end ? i - 2 : i + 2];
        const across = (side === 'top' || side === 'bottom') ? eq(p.x, nx.x) : eq(p.y, nx.y);
        const along = !!nn && ((side === 'top' || side === 'bottom') ? eq(nx.y, nn.y) : eq(nx.x, nn.x));
        ends.push({ r, n, side, pos, i, nx, nn, movable: across && along && !r.merged, end });
        break;
      }
    }
  }
  const groups = new Map();
  for (const e of ends) { const k = e.n.id + '|' + e.side; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(e); }
  // (6px from any other node, the clearance the router keeps: closer reads as touching it)
  // (skip: the link's own two boxes, by id: its end touches its own box)
  const hitsNode = (x1, y1, x2, y2, skip) => rm.nodes.some(n => n.x !== undefined && !skip.includes(n.id) &&
    Math.min(x1, x2) < n.x + n.w + 5.5 && n.x - 5.5 < Math.max(x1, x2) && Math.min(y1, y2) < n.y + n.h + 5.5 && n.y - 5.5 < Math.max(y1, y2));
  for (const [, list] of groups) {
    if (list.length < 2) continue;
    const horiz = list[0].side === 'top' || list[0].side === 'bottom';
    // ends on one point are put in the order that keeps their links apart once pushed: a link turning right goes
    // right of a straight one, which goes right of one turning left; of two turning the same way, the one that
    // turns sooner goes on the outside of the turn
    const turn = e => { if (!e.nn) return 0; const h = (horiz ? e.nn.x : e.nn.y) - e.pos; return Math.abs(h) < 0.5 ? 0 : Math.sign(h); };
    const reach = e => horiz ? Math.abs(e.nx.y - e.n.y - (e.side === 'bottom' ? e.n.h : 0)) : Math.abs(e.nx.x - e.n.x - (e.side === 'right' ? e.n.w : 0));
    list.sort((a, b) => {
      if (Math.abs(a.pos - b.pos) > 0.5) return a.pos - b.pos;
      const ta = turn(a), tb = turn(b);
      if (ta !== tb) return ta - tb;
      return ta < 0 ? reach(a) - reach(b) : ta > 0 ? reach(b) - reach(a) : 0;
    });
    const n = list[0].n, lo = (horiz ? n.x : n.y) + 5, hi = (horiz ? n.x + n.w : n.y + n.h) - 5;
    // a short side with many links: share the room out evenly, down to 7px between links
    const gap = Math.max(7, Math.min(gap0, (hi - lo) / (list.length - 1)));
    if (!list.some((e, k) => k && list[k].pos - list[k - 1].pos < gap - 0.5)) continue;
    // wanted positions: push apart from the middle of the crowd
    const want = list.map(e => e.pos);
    for (let pass = 0; pass < 20; pass++) {
      let moved = false;
      for (let k = 1; k < want.length; k++) {
        const d = want[k] - want[k - 1];
        if (d >= gap - 0.01) continue;
        const a = list[k - 1], b = list[k], need = gap - d;
        if (a.movable && b.movable) { want[k - 1] -= need / 2; want[k] += need / 2; }
        else if (b.movable) want[k] += need;
        else if (a.movable) want[k - 1] -= need;
        else continue;
        moved = true;
      }
      if (!moved) break;
    }
    if (want.some(v => v < lo || v > hi)) continue;
    const todo = [];
    let ok = true;
    list.forEach((e, k) => {
      if (!ok || !e.movable || Math.abs(want[k] - e.pos) < 0.5) return;
      const q = e.r.pts, ni = e.end ? e.i - 1 : e.i + 1, nj = e.end ? e.i - 2 : e.i + 2;
      const np = horiz ? { x: want[k], y: q[e.i].y } : { x: q[e.i].x, y: want[k] };
      const nm = horiz ? { x: want[k], y: q[ni].y } : { x: q[ni].x, y: want[k] };
      const other = q[nj], skip = [e.r.e.a, e.r.e.b];
      // the stretch across the side, and the stretch before it that now ends in a new place
      if (hitsNode(np.x, np.y, nm.x, nm.y, skip) || hitsNode(nm.x, nm.y, other.x, other.y, skip)) { ok = false; return; }
      todo.push({ q, i: e.i, ni, np, nm });
    });
    if (!ok) continue;
    // a spread that adds a crossing is not made: links that met at a point are better apart only if they still part
    // cleanly (the order above keeps them apart on most sides; where the links beyond say otherwise, they stay)
    const moving = new Set(todo.map(t => t.q));
    const crossings = () => {
      let c = 0;
      const segs = q => q.slice(1).map((p, i) => [q[i], p]);
      const X = (a, b, c2, d) => {
        const h1 = Math.abs(a.y - b.y) < 0.5, h2 = Math.abs(c2.y - d.y) < 0.5;
        if (h1 === h2) return false;
        const [H0, H1, V0, V1] = h1 ? [a, b, c2, d] : [c2, d, a, b];
        return Math.min(H0.x, H1.x) + 0.5 < V0.x && V0.x < Math.max(H0.x, H1.x) - 0.5 && Math.min(V0.y, V1.y) + 0.5 < H0.y && H0.y < Math.max(V0.y, V1.y) - 0.5;
      };
      for (const q of moving) for (const r of rm.edges) {
        if (!r.pts || r.pts === q) continue;
        for (const [a, b] of segs(q)) for (const [c2, d] of segs(r.pts)) if (X(a, b, c2, d)) c++;
      }
      return c;
    };
    const before = crossings();
    const saved = todo.map(t => [t.q[t.i], t.q[t.ni]]);
    for (const t of todo) { t.q[t.i] = t.np; t.q[t.ni] = t.nm; }
    if (crossings() > before) todo.forEach((t, k) => { t.q[t.i] = saved[k][0]; t.q[t.ni] = saved[k][1]; });
  }
}
export { spreadEnds };
