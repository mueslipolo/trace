import { cellIndex, minHeap } from './labels.mjs';
import { endOnBorder } from './elk.mjs';
import { crossSeg, crossingsWith, overlapSeg, overlapsLinks, simplifyPts } from './geometry.mjs';
import { drawingCost, drawingFaults, restoreDrawing, snapshotDrawing, turnsAtBox } from './score.mjs';


/** @param {import('./types').Drawing} rm */
function rerouteBlocked(rm, force, siblingsOnly) {
  const M = 8;                                             // the route keeps this far from every node
  /** @type {any[]} */
  const boxes = rm.nodes.filter(n => n.x !== undefined && n.kind !== 'start');
  const inside = (b, x, y, m) => x > b.x - m + 0.01 && x < b.x + b.w + m - 0.01 && y > b.y - m + 0.01 && y < b.y + b.h + m - 0.01;
  const segHits = (a, p, b, m) => Math.min(a.x, p.x) < b.x + b.w + m - 0.5 && b.x - m + 0.5 < Math.max(a.x, p.x) && Math.min(a.y, p.y) < b.y + b.h + m - 0.5 && b.y - m + 0.5 < Math.max(a.y, p.y);
  for (const r of force ? rm.edges.filter(x => force.has(x)) : rm.edges) {
    const e = r.e;
    if (e.rail || e.lifeline || e.divider || (r.merged && !force) || !r.pts || r.pts.length < 2 || e.a === e.b) continue;
    // a link may end on a zone: its box is the end (the route stops at its border, so what is inside stays in the
    // way of a route that would cut through)
    const zoneBox = id => { const fr = rm.frames.find(f => f.f.id === id); return fr ? { id, x: fr.x, y: fr.y, w: fr.w, h: fr.h, zone: fr.f } : null; };
    /** @type {any} */
    let S = boxes.find(n => n.id === e.a) || zoneBox(e.a), T = boxes.find(n => n.id === e.b) || zoneBox(e.b);
    if (!S || !T) continue;
    // the points may run either way round (a link written with <-): S is the node at the first point
    const dd = (n, p) => Math.hypot(Math.max(n.x - p.x, 0, p.x - n.x - n.w), Math.max(n.y - p.y, 0, p.y - n.y - n.h));
    if (dd(T, r.pts[0]) < dd(S, r.pts[0])) [S, T] = [T, S];
    const others = boxes.filter(n => n !== S && n !== T);
    // through a node, or brushing past one closer than 6px: both read as touching it
    // a link through or brushing a node; or through its own source or target, arriving from the far side (a stretch
    // across the box's inside, not just touching its edge)
    const blocked = r.pts.some((p, i) => i && (others.some(b => segHits(r.pts[i - 1], p, b, 6)) ||
      [S, T].some(b => !b.zone && !b.cols && !b.span && segHits(r.pts[i - 1], p, b, -3))));
    // a link that turns right against its node (a first or last stretch under 10px) reads as touching it
    const len = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
    const q0 = simplifyPts(r.pts), n = q0.length;
    const hugs = n > 2 && ((len(q0[n - 2], q0[n - 1]) < 10 && !T.cols && !T.span) || (len(q0[0], q0[1]) < 10 && !S.cols && !S.span));
    // a stretch that runs along a frame border, closer than 8px, for more than 20px
    const along = r.pts.some((p, i) => i && rm.frames.some(f => {
      const a = r.pts[i - 1];
      if (Math.abs(a.x - p.x) < 0.5) return Math.min(Math.max(a.y, p.y), f.y + f.h) - Math.max(Math.min(a.y, p.y), f.y) > 20 && (Math.abs(a.x - f.x) < 8 || Math.abs(a.x - f.x - f.w) < 8);
      if (Math.abs(a.y - p.y) < 0.5) return Math.min(Math.max(a.x, p.x), f.x + f.w) - Math.max(Math.min(a.x, p.x), f.x) > 20 && (Math.abs(a.y - f.y) < 8 || Math.abs(a.y - f.y - f.h) < 8);
      return false;
    }));
    // an end where a zone border crosses its box (a bridge), on that border or closer than 8px: the link sets off
    // along the border, however short the stretch (every link of the box, in or out, each against the others)
    const border = !!S.zone || !!T.zone ? false : [[r.pts[0], S], [r.pts[r.pts.length - 1], T]].some(([p, b]) => !b.cols && !b.span && b.kind !== 'junction' && endOnBorder(rm, b, p));
    const along2 = along || border;
    // a link with three or more bends is tried again too, and kept only if the new route is clearly shorter:
    // it catches the detours (out one way, round, and back) that a layout leaves behind
    const curCost = q0.reduce((t, p, i) => i ? t + len(q0[i - 1], p) : 0, 0) + 60 * Math.max(0, q0.length - 2);
    const detour = !force && !blocked && !hugs && !along2 && q0.length >= 5;
    // a link that crosses another link leaving or reaching the same node: it may leave by another side (a pass of its
    // own, last, once the links are spread and pulled apart, so the new route is judged as it will be drawn)
    const sibling = !!siblingsOnly && !force && !blocked && !hugs && !along2 && !detour && rm.edges.some(o => o !== r && o.pts && (o.e.a === e.a || o.e.b === e.a || o.e.a === e.b || o.e.b === e.b) &&
      r.pts.some((p, i) => i && o.pts.some((q, j) => j && crossSeg(r.pts[i - 1], p, o.pts[j - 1], q))));
    if (siblingsOnly ? !sibling : (!force && !blocked && !hugs && !along2 && !detour)) continue;
    // first choice: one straight line, when the two nodes overlap across the gap between them (not in the pass for
    // links crossing their siblings: there a new route must prove it crosses less)
    if (!siblingsOnly && !S.cols && !S.span && !T.cols && !T.span) {
      const ox0 = Math.max(S.x, T.x) + 10, ox1 = Math.min(S.x + S.w, T.x + T.w) - 10;
      const oy0 = Math.max(S.y, T.y) + 10, oy1 = Math.min(S.y + S.h, T.y + T.h) - 10;
      // (the middle of the overlap, or another place in it when the middle is on a zone border crossing either box)
      const at = (a0, a1) => [0.5, 0.25, 0.75, 1 / 3, 2 / 3, 0, 1].map(k => a0 + (a1 - a0) * k);
      let sts = [];
      if (ox1 >= ox0) sts = at(ox0, ox1).map(x => S.y + S.h <= T.y ? [{ x, y: S.y + S.h }, { x, y: T.y }] : T.y + T.h <= S.y ? [{ x, y: S.y }, { x, y: T.y + T.h }] : null);
      else if (oy1 >= oy0) sts = at(oy0, oy1).map(y => S.x + S.w <= T.x ? [{ x: S.x + S.w, y }, { x: T.x, y }] : T.x + T.w <= S.x ? [{ x: S.x, y }, { x: T.x + T.w, y }] : null);
      const st = sts.find(c => c && !endOnBorder(rm, S, c[0]) && !endOnBorder(rm, T, c[1]));
      if (st && !others.some(b => segHits(st[0], st[1], b, 4))) { r.pts = st; continue; }
    }
    // no route from S to T is shorter than the gap between them, with a bend when they share no row or column: a
    // detour (kept only at 0.8 of its length) or a link crossing its siblings (kept only when no longer) that cannot
    // be that short is not searched for (the same drawings, with the search they would refuse left out)
    const gapX = Math.max(0, S.x - T.x - T.w, T.x - S.x - S.w), gapY = Math.max(0, S.y - T.y - T.h, T.y - S.y - S.h);
    const least = gapX + gapY + (gapX > 0 && gapY > 0 ? 60 : 0);
    if ((detour && least > curCost * 0.8 + 0.01) || (sibling && least > curCost + 0.01)) continue;
    // where it leaves: as it did, a short way straight out of its side
    let p0 = r.pts[0];
    const sideOf = (b, p) => Math.abs(p.x - b.x) < 2 ? [-1, 0] : Math.abs(p.x - b.x - b.w) < 2 ? [1, 0] : Math.abs(p.y - b.y) < 2 ? [0, -1] : [0, 1];
    const [dx0, dy0] = sideOf(S, p0);
    const nearB = (v, vert) => rm.frames.some(f => vert ? Math.abs(v - f.x) < 9 || Math.abs(v - f.x - f.w) < 9 : Math.abs(v - f.y) < 9 || Math.abs(v - f.y - f.h) < 9);
    // a stub long enough that the turn after it is not on a frame border: the first such place within 44px (12px out
    // when there is none); and, out of nested zones whose borders are too close together to turn between, a second
    // one, past the last of them (140px at most, never into a box). Both are offered to the search below, each priced
    // by its length past 12px, so it takes the long one only where the route it opens is worth the way
    const clearAt = (p, dx, dy, max) => {
      for (let L = 12; L <= max; L += 8) {
        const q = { x: p.x + dx * L, y: p.y + dy * L };
        if (L > 12 && boxes.some(b => b !== S && b !== T && segHits(p, q, b, M - 2))) return null;
        if (!(dx ? nearB(q.x, true) : nearB(q.y, false))) return q;
      }
      return null;
    };
    const stubOuts = (p, dx, dy) => {
      // (12px out when none is clear within 44px: its turn then stands on a border, priced as the drawing's own score
      // prices a stretch along a border, five bends' worth, 500px here, where a bend is 60px and the score's 100px of
      // line is 1)
      const long = clearAt(p, dx, dy, 140), clear = clearAt(p, dx, dy, 44);
      const short = clear || { x: p.x + dx * 12, y: p.y + dy * 12 };
      const out = [{ s: short, cost: Math.abs(short.x - p.x) + Math.abs(short.y - p.y) - 12 + (clear ? 0 : 500) }];
      if (long && (long.x !== short.x || long.y !== short.y)) out.push({ s: long, cost: Math.abs(long.x - p.x) + Math.abs(long.y - p.y) - 12 });
      return out;
    };
    // a start that would send the link up along a frame border slides along its side, away from it
    if (!S.cols && !S.span && S.kind !== 'junction') {
      const along = dy0 ? 'x' : 'y', lo = (dy0 ? S.x : S.y) + 8, hi = (dy0 ? S.x + S.w : S.y + S.h) - 8;
      // (the nearest of these steps; when the border crosses the box itself, a bridge's, and the box is too short for
      // them, a quarter or a third of the side, on the half facing the other end first)
      const lo2 = (dy0 ? S.x : S.y) + 6, span2 = (dy0 ? S.w : S.h) - 12, towards = dy0 ? T.x + T.w / 2 : T.y + T.h / 2;
      if (nearB(p0[along], !!dy0)) for (const v of [16, -16, 28, -28, 40, -40].map(k => p0[along] + k).filter(v => v >= lo && v <= hi).concat(endOnBorder(rm, S, p0) ? [0.25, 0.75, 1 / 3, 2 / 3, 0.15, 0.85].map(k => lo2 + span2 * k).sort((u, w) => Math.abs(u - towards) - Math.abs(w - towards)) : [])) { if (!nearB(v, !!dy0)) { p0 = { ...p0, [along]: v }; break; } }
    }
    // it may also leave from the middle of another side of its source (a little dearer than where it was)
    // the other links' ends on one side of a box, and the places on it clear of them: a quarter of the side away from
    // them, or when both are taken (a side crowded with ends) the middle of the widest gap between them, if it leaves
    // 7px either side (with no place at all to arrive, the link could not be routed again)
    const endsOn = (B, dx, dy) => rm.edges.filter(o => o !== r && o.pts && o.pts.length > 1).flatMap(o => [o.pts[0], o.pts[o.pts.length - 1]]).filter(q => dx ? Math.abs(q.x - (dx < 0 ? B.x : B.x + B.w)) < 2 && q.y > B.y - 1 && q.y < B.y + B.h + 1 : Math.abs(q.y - (dy < 0 ? B.y : B.y + B.h)) < 2 && q.x > B.x - 1 && q.x < B.x + B.w + 1);
    const clearOn = (B, dx, dy, ends) => {
      const out = [];
      for (const k of [0.25, 0.75]) {
        const p = dx ? { x: dx < 0 ? B.x : B.x + B.w, y: B.y + B.h * k } : { x: B.x + B.w * k, y: dy < 0 ? B.y : B.y + B.h };
        if (!ends.some(q => Math.abs(dx ? q.y - p.y : q.x - p.x) < 10)) out.push(p);
      }
      if (!out.length) {
        const lo = (dx ? B.y : B.x) + 6, hi = (dx ? B.y + B.h : B.x + B.w) - 6;
        const at = [lo, ...ends.map(q => dx ? q.y : q.x).filter(v => v > lo && v < hi).sort((a, b) => a - b), hi];
        let w = 0, mid = 0;
        for (let i = 1; i < at.length; i++) if (at[i] - at[i - 1] > w) { w = at[i] - at[i - 1]; mid = (at[i] + at[i - 1]) / 2; }
        if (w >= 14) out.push(dx ? { x: dx < 0 ? B.x : B.x + B.w, y: mid } : { x: mid, y: dy < 0 ? B.y : B.y + B.h });
      }
      return out;
    };
    const starts = stubOuts(p0, dx0, dy0).map(o => ({ p: p0, s: o.s, d: [dx0, dy0], extra: o.cost }));
    // a [span] node keeps the side a link leaves from, but the link may leave near either end of it, past the links
    // to its stack, instead of between them
    if (S.span && !S.cols) for (const k of [0.04, 0.96]) {
      const p = dy0 ? { x: S.x + S.w * k, y: p0.y } : { x: p0.x, y: S.y + S.h * k };
      if (Math.abs((dy0 ? p.x - p0.x : p.y - p0.y)) < 12 || nearB(dy0 ? p.x : p.y, !!dy0)) continue;
      for (const o of stubOuts(p, dx0, dy0)) starts.push({ p, s: o.s, d: [dx0, dy0], extra: 20 + o.cost });
    }
    if (!S.cols && !S.span && S.kind !== 'junction') for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      if (dx === dx0 && dy === dy0) continue;
      const p = { x: dx < 0 ? S.x : dx > 0 ? S.x + S.w : S.x + S.w / 2, y: dy < 0 ? S.y : dy > 0 ? S.y + S.h : S.y + S.h / 2 };
      if (nearB(dx ? p.y : p.x, !dx)) continue;
      for (const o of stubOuts(p, dx, dy)) starts.push({ p, s: o.s, d: [dx, dy], extra: 40 + o.cost });
    }
    // where it may arrive: the middle of each side of the target, a short way out
    // where it may arrive: the middle of each side of the target, or level with where it leaves (a straight
    // link when the two overlap); a table or a span node keeps the attachment point it was given
    const pend = r.pts[r.pts.length - 1];
    // a table, a span node or a concentrator keeps the place the link was given on it
    const sides = T.cols || T.span || T.kind === 'junction' ? [sideOf(T, pend)] : [[-1, 0], [1, 0], [0, -1], [0, 1]];
    const ports = [];
    for (const [dx, dy] of sides) {
      const cands = [];
      if (T.cols || T.span || T.kind === 'junction') cands.push({ ...pend });
      else {
        cands.push({ x: dx < 0 ? T.x : dx > 0 ? T.x + T.w : T.x + T.w / 2, y: dy < 0 ? T.y : dy > 0 ? T.y + T.h : T.y + T.h / 2 });
        // (a side whose middle is on a zone border crossing the box, a bridge's: a quarter of it either way as well)
        const mid = cands[cands.length - 1];
        if (endOnBorder(rm, T, mid)) for (const k of [0.25, 0.75]) cands.push(dx ? { x: dx < 0 ? T.x : T.x + T.w, y: T.y + T.h * k } : { x: T.x + T.w * k, y: dy < 0 ? T.y : T.y + T.h });
        if (dy && p0.x > T.x + 10 && p0.x < T.x + T.w - 10) cands.push({ x: p0.x, y: dy < 0 ? T.y : T.y + T.h });
        if (dx && p0.y > T.y + 10 && p0.y < T.y + T.h - 10) cands.push({ x: dx < 0 ? T.x : T.x + T.w, y: p0.y });
      }
      // a side where other links already arrive costs more: arrowheads side by side read as one
      const ends = endsOn(T, dx, dy);
      // and where one already arrives, the new one takes a quarter of the side away from it
      if (ends.length && !T.cols && !T.span && T.kind !== 'junction') cands.splice(0, cands.length, ...clearOn(T, dx, dy, ends));
      // and not where the link would run along a frame border
      for (const p of cands) if (T.cols || T.span || T.kind === 'junction' || !nearB(dx ? p.y : p.x, !dx)) for (const o of stubOuts(p, dx, dy)) ports.push({ p, q: o.s, d: [dx, dy], extra: ends.length * 150 + o.cost });
    }
    // the search: a grid of the lines a route may take (beside the boxes, clear of the zone borders, out of its ends,
    // and the lanes it is given), Dijkstra over it
    const search = (lanes, more) => {
      const from0 = starts.concat(more);
      const xs = new Set([...from0.map(o => o.s.x), ...ports.map(o => o.q.x), ...lanes.x]), ys = new Set([...from0.map(o => o.s.y), ...ports.map(o => o.q.y), ...lanes.y]);
      for (const b of others.concat([S, T])) { xs.add(b.x - M - 2); xs.add(b.x + b.w + M + 2); ys.add(b.y - M - 2); ys.add(b.y + b.h + M + 2); }
      // lines that stay clear of the frame borders: a route is not drawn along a border
      for (const f of rm.frames) { for (const v of [f.x - 14, f.x + 14, f.x + f.w - 14, f.x + f.w + 14]) xs.add(v); for (const v of [f.y - 14, f.y + 14, f.y + f.h - 14, f.y + f.h + 14]) ys.add(v); }
      const keep = new Set([...from0.flatMap(o => [o.s.x, o.s.y]), ...ports.flatMap(o => [o.q.x, o.q.y])]);
      const nearX = v => rm.frames.some(f => Math.abs(v - f.x) < 8 || Math.abs(v - f.x - f.w) < 8), nearY = v => rm.frames.some(f => Math.abs(v - f.y) < 8 || Math.abs(v - f.y - f.h) < 8);
      const X = [...xs].filter(v => keep.has(v) || !nearX(v)).sort((a, b) => a - b), Y = [...ys].filter(v => keep.has(v) || !nearY(v)).sort((a, b) => a - b);
      const all = others.concat([S, T]);
      // nodes and the other links in a coarse grid of cells, so each test below looks only at what is near (the
      // tests are the same; a box or segment far from a move can neither block it nor cross it)
      const boxIx = cellIndex(all.map(b => ({ x0: b.x - M - 1, y0: b.y - M - 1, x1: b.x + b.w + M + 1, y1: b.y + b.h + M + 1, v: b })));
      const NY = Y.length, NK = X.length * NY;
      const key = (i, j) => i * NY + j;
      // whether a grid point is clear of every box, worked out once per point (0 not yet, 1 clear, 2 in a box)
      const freeAt = new Uint8Array(NK);
      const free = (i, j) => {
        const k = key(i, j);
        if (!freeAt[k]) { const x = X[i], y = Y[j]; freeAt[k] = boxIx.some(x, y, x, y, b => inside(b, x, y, M - 1)) ? 2 : 1; }
        return freeAt[k] === 1;
      };
      const ix = new Map(X.map((v, i) => [v, i])), iy = new Map(Y.map((v, j) => [v, j]));
      // (each search prices its own copies of the starts and the ports: a second search starts from the same prices)
      const sts = from0.map(o => ({ ...o })), pls = ports.map(o => ({ ...o }));
      const startAt = new Map(sts.map(o => [key(ix.get(o.s.x), iy.get(o.s.y)), o]));
      const goals = new Map(pls.map(o => [key(ix.get(o.q.x), iy.get(o.q.y)), o]));
      // Dijkstra over (grid point, direction): length plus a price per bend
      // (cost and previous state per state, in flat arrays: -1 for none)
      const BEND = 60, dist = new Float64Array(NK * 4).fill(Infinity), prev = new Int32Array(NK * 4).fill(-1), heap = minHeap();
      const occupied = rm.edges.filter(o => o !== r && o.pts && !o.e.rail && !o.e.lifeline).flatMap(o => o.pts.slice(1).map((p, i) => [o.pts[i], p]));
      const segIx = cellIndex(occupied.map(sg => ({ x0: Math.min(sg[0].x, sg[1].x) - 9, y0: Math.min(sg[0].y, sg[1].y) - 9, x1: Math.max(sg[0].x, sg[1].x) + 9, y1: Math.max(sg[0].y, sg[1].y) + 9, v: sg })));
      const push = (k, d, c) => { const id = k * 4 + d; if (c < dist[id]) { dist[id] = c; heap.push(c, id); } };
      // what a move from one grid point to the next costs, beyond its length (Infinity when a node is in the way);
      // the same whatever direction the route arrived from, so it is worked out once per move
      const moveCost = new Float64Array(NK * 2).fill(NaN);
      const costOf = (i, j, ni, nj) => {
        const mk = Math.min(key(i, j), key(ni, nj)) * 2 + (i === ni ? 1 : 0);
        let v = moveCost[mk];
        if (v === v) return v;
        const P = { x: X[i], y: Y[j] }, Q = { x: X[ni], y: Y[nj] };
        const x0 = Math.min(P.x, Q.x), y0 = Math.min(P.y, Q.y), x1 = Math.max(P.x, Q.x), y1 = Math.max(P.y, Q.y);
        if (boxIx.some(x0, y0, x1, y1, bx => segHits(P, Q, bx, M - 2))) v = Infinity;
        else {
          // running on top of another link is never wanted: it costs as much as a long detour
          let over = false, crossed = 0;
          segIx.some(x0, y0, x1, y1, ([u, w]) => { if (!over && overlapSeg(P, Q, u, w, 8)) over = true; if (crossSeg(P, Q, u, w)) crossed++; return false; });
          v = (over ? 600 : 0) + 40 * crossed;
        }
        moveCost[mk] = v;
        return v;
      };
      const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      // a start whose first stub already lies on another link (the trunk of a bus) is as dear as running on one
      // (closer than 8px counts, as everywhere: two lines that near read as one)
      for (const o of sts) if (occupied.some(([u, w]) => overlapSeg(o.p, o.s, u, w, 8))) o.extra += 600;
      for (const o of pls) if (occupied.some(([u, w]) => overlapSeg(o.q, o.p, u, w, 8))) o.extra = (o.extra || 0) + 600;
      for (const [k, o] of startAt) { const d0 = DIRS.findIndex(([a, b]) => a === o.d[0] && b === o.d[1]); push(k, d0 < 0 ? 0 : d0, o.extra); }
      let best = null;
      while (heap.size()) {
        const id = heap.take(), c = heap.cost;
        // (every state still to come costs at least c, and every move adds to it: once c reaches the best route found,
        // none can be cheaper, nor change the way back along it)
        if (best && c >= best.c) break;
        if (c > dist[id]) continue;
        const k = id >> 2, d = id & 3, i = Math.floor(k / NY), j = k % NY;
        if (goals.has(k)) {
          const o = goals.get(k);
          // arrive straight: the last stretch runs into the side, so the direction must point at the node
          const need = DIRS.findIndex(([a, b]) => a === -o.d[0] && b === -o.d[1]);
          const back = DIRS[d][0] === o.d[0] && DIRS[d][1] === o.d[1];      // arriving the wrong way round
          const total = c + (d === need ? 0 : BEND) + (o.extra || 0);
          if (!back && (!best || total < best.c)) best = { c: total, id, o };
        }
        for (let nd = 0; nd < 4; nd++) {
          const ni = i + DIRS[nd][0], nj = j + DIRS[nd][1];
          if (ni < 0 || nj < 0 || ni >= X.length || nj >= NY) continue;
          const nk = key(ni, nj);
          if (!free(ni, nj) && !goals.has(nk)) continue;
          const onLink = costOf(i, j, ni, nj);
          if (onLink === Infinity) continue;
          const nc = c + Math.abs(X[ni] - X[i]) + Math.abs(Y[nj] - Y[j]) + (nd === d ? 0 : BEND) + onLink, nid = nk * 4 + nd;
          push(nk, nd, nc);
          if (prev[nid] === -1 || dist[nid] === nc) prev[nid] = id;
        }
      }
      if (!best) return null;
      const path = [];
      let from = sts[0];
      for (let id = best.id; id !== -1; id = prev[id]) { const k = id >> 2; path.unshift({ x: X[Math.floor(k / NY)], y: Y[k % NY] }); if (startAt.has(k) && prev[id] === -1) { from = startAt.get(k); break; } if (startAt.has(k) && dist[id] === startAt.get(k).extra) { from = startAt.get(k); break; } }
      return simplifyPts([from.p, ...path, best.o.p]);
    };
    let pts = search({ x: [], y: [] }, []);
    if (!pts) continue;
    // a route found only on top of another link (the grid had no free line where it runs) is searched for again with
    // a lane on either side of every other link's stretches, 10px off it, as a hand draws a line beside one; and where
    // another link already leaves or arrives at the point a start sets off from (two lines from one point read as
    // one), from the places on that side clear of the other ends as well
    if (overlapsLinks(rm, pts, new Set([r]), 8)) {
      const more = [];
      if (!S.cols && !S.span && S.kind !== 'junction') for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const own = dx === dx0 && dy === dy0;
        const p = own ? p0 : { x: dx < 0 ? S.x : dx > 0 ? S.x + S.w : S.x + S.w / 2, y: dy < 0 ? S.y : dy > 0 ? S.y + S.h : S.y + S.h / 2 };
        const ends = endsOn(S, dx, dy);
        if (!ends.some(q => Math.abs(q.x - p.x) + Math.abs(q.y - p.y) < 4)) continue;
        for (const c of clearOn(S, dx, dy, ends)) if (!nearB(dx ? c.y : c.x, !dx)) for (const o of stubOuts(c, dx, dy)) more.push({ p: c, s: o.s, d: [dx, dy], extra: (own ? 20 : 40) + o.cost });
      }
      const lx = [], ly = [];
      for (const o of rm.edges) if (o !== r && o.pts && !o.e.rail && !o.e.lifeline) for (let i = 1; i < o.pts.length; i++) {
        const a = o.pts[i - 1], b = o.pts[i];
        if (Math.abs(a.x - b.x) < 0.5) lx.push(a.x - 10, a.x + 10);
        if (Math.abs(a.y - b.y) < 0.5) ly.push(a.y - 10, a.y + 10);
      }
      const again = search({ x: lx, y: ly }, more);
      if (again && !overlapsLinks(rm, again, new Set([r]), 8)) pts = again;
    }
    // a route on top of another link is refused, unless the old one runs right through a node: a link through a
    // box reads as joining it, which is worse than two links side by side
    const through = r.pts.some((p, i) => i && others.some(b => segHits(r.pts[i - 1], p, b, -2)));
    if (!through && overlapsLinks(rm, pts, new Set([r])) && (force || !overlapsLinks(rm, r.pts, new Set([r])))) continue;
    // a new route may not cross more links than the old one, unless the old one ran through a node; a detour
    // may cross one more link when the new route is at most half as long (a hop reads better than going round)
    const newCost = pts.reduce((t, p, i) => i ? t + len(pts[i - 1], p) : 0, 0) + 60 * Math.max(0, pts.length - 2);
    const spare = force ? 2 : detour && newCost <= curCost * 0.5 ? 1 : 0;
    if (!blocked && crossingsWith(rm, pts, r) > crossingsWith(rm, r.pts, r) + spare) continue;
    // (crossings with the links of its own two nodes count here: those are the ones a new side avoids)
    const sibX = P => rm.edges.reduce((t, o) => t + (o !== r && o.pts && (o.e.a === e.a || o.e.b === e.a || o.e.a === e.b || o.e.b === e.b) ? P.reduce((u, p, i) => u + (i ? o.pts.filter((q, j) => j && crossSeg(P[i - 1], p, o.pts[j - 1], q)).length : 0), 0) : 0), 0);
    if (sibling && !(crossingsWith(rm, pts, r) + sibX(pts) < crossingsWith(rm, r.pts, r) + sibX(r.pts) && newCost <= curCost && simplifyPts(pts).length <= simplifyPts(r.pts).length)) continue;
    // nor beside another link (closer than 8px they read as one), nor along a zone border, nor over a zone's title
    // band (a zone with a link on its title grows to free it)
    if (sibling && overlapsLinks(rm, pts, new Set([r]), 8)) continue;
    if (sibling && pts.some((p, i) => i && rm.frames.some(f => {
      const a = pts[i - 1];
      if (Math.abs(a.x - p.x) < 0.5) return Math.min(Math.max(a.y, p.y), f.y + f.h) - Math.max(Math.min(a.y, p.y), f.y) > 20 && (Math.abs(a.x - f.x) < 8 || Math.abs(a.x - f.x - f.w) < 8);
      if (Math.abs(a.y - p.y) < 0.5) return (Math.min(Math.max(a.x, p.x), f.x + f.w) - Math.max(Math.min(a.x, p.x), f.x) > 20 && (Math.abs(a.y - f.y) < 8 || Math.abs(a.y - f.y - f.h) < 8)) || (a.y > f.y && a.y < f.y + 30 && Math.min(Math.max(a.x, p.x), f.x + f.w) - Math.max(Math.min(a.x, p.x), f.x) > 20);
      return false;
    }))) continue;
    if (detour && newCost > curCost * 0.8) continue;
    if (pts.some((p, i) => i && others.some(b => segHits(pts[i - 1], p, b, 0)))) continue;
    // nor one that turns right against a box (unless the old one did too)
    if (turnsAtBox(rm, r, pts) && !turnsAtBox(rm, r, r.pts)) continue;
    r.pts = pts;
  }
  // the first pass, once every link has its route: links held off their way by others are given it back (ripUpReroute)
  if (!force && !siblingsOnly) ripUpReroute(rm);
}

// Rip up and reroute. The router routes one link at a time, each taking the best way for itself given those already
// placed, so a link can take the lane another needed more, and that one goes the long way round. A link whose route
// costs clearly more than it would alone (routed as if no other link were there, by the same router: two bends' worth
// more, 120) is given that route, and the links lying on it are routed again around it; the swap is kept only when the
// drawing is clearer by its own cost and breaks no rule of the drawing (drawingFaults), else everything is put back.
// The worst detours first, six at most.
/** @param {import('./types').Drawing} rm */
function ripUpReroute(rm) {
  const len = q => q.reduce((t, p, i) => i ? t + Math.abs(p.x - q[i - 1].x) + Math.abs(p.y - q[i - 1].y) : 0, 0);
  const price = q => { const s = simplifyPts(q); return len(s) + 60 * Math.max(0, s.length - 2); };
  const live = r => r.pts && r.pts.length > 1 && !r.merged && !r.e.rail && !r.e.lifeline && !r.e.divider && r.e.a !== r.e.b;
  // its route as if it were the only link (the others out of the drawing while it is routed)
  const alone = r => {
    const all = rm.edges, old = r.pts;
    rm.edges = all.filter(o => o === r || o.merged || o.e.rail);
    try { rerouteBlocked(rm, new Set([r])); return r.pts; } finally { r.pts = old; rm.edges = all; }
  };
  // (only a link whose route costs more than any route between its two ends could, two bends' worth over the straight
  // distance and one bend, is routed alone to see: the others are on their way already)
  const bound = r => { const a = r.pts[0], b = r.pts[r.pts.length - 1]; return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + (Math.abs(a.x - b.x) > 0.5 && Math.abs(a.y - b.y) > 0.5 ? 60 : 0); };
  const worst = rm.edges.filter(r => live(r) && price(r.pts) - bound(r) > 120).map(r => { const ideal = alone(r); return { r, ideal, gain: price(r.pts) - price(ideal) }; }).filter(c => c.gain > 120).sort((a, b) => b.gain - a.gain).slice(0, 6);
  // (a link's route alone depends on its own ends only, the other links out of the drawing: it is routed again only
  // once a rip-up was kept, which may have moved them)
  let kept = false;
  for (const w of worst) {
    const r = w.r, ideal = kept ? alone(r) : w.ideal;
    if (price(r.pts) - price(ideal) <= 120) continue;
    const blockers = rm.edges.filter(o => o !== r && live(o) && o.pts.some((p, j) => j && ideal.some((q, i) => i && overlapSeg(ideal[i - 1], q, o.pts[j - 1], p, 8))));
    if (!blockers.length) continue;
    const snap = snapshotDrawing(rm, rm.model), f0 = drawingFaults(rm), c0 = drawingCost(rm);
    r.pts = ideal;
    rerouteBlocked(rm, new Set(blockers));
    const f1 = drawingFaults(rm);
    if (Object.keys(f1).some(k => f1[k] > f0[k]) || overlapsLinks(rm, r.pts, new Set([r]), 8) || drawingCost(rm) >= c0 - 0.5) restoreDrawing(snap);
    else kept = true;
  }
}
export { rerouteBlocked };
