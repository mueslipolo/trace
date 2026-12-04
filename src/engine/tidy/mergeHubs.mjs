import { crossSeg, linkIndex, simplifyPts } from '../geometry.mjs';
import { drawingCost } from '../score.mjs';


// Links that go to (or come from) one node, say the same thing and look the same are merged into a bus: a
// short trunk at the node, a line running along its side, and a branch from each of the others (a dot
// where a branch meets the line in the middle of it). The text is written once. A hand would draw it so;
// ten parallel lines into one box are hard to follow. Needs MIN links; a link that cannot reach the bus
// without crossing a node stays as it was.
/** @param {import('../types').Drawing} rm */
function mergeHubs(rm, MIN = 5) {
  const eq = (a, b) => Math.abs(a - b) < 0.5;
  const T = 8;
  // (a tree's buses, drawn before, have their joints already)
  rm.joins = rm.joins || [];
  const groups = new Map();
  for (const r of rm.edges) {
    const e = r.e;
    if (e.rail || e.lifeline || e.divider || !r.pts || r.pts.length < 2 || e.a === e.b) continue;
    for (const role of ['b', 'a']) {
      const id = e[role];
      const k = [id, role, e.label || '', (e.tags || []).join(','), !!e.dashed, !!e.start, !!e.end].join('|');
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(r);
    }
  }
  const used = new Set(), busLines = [];       // the line and trunk of every bus built so far
  const sorted = [...groups.entries()].sort((x, y) => y[1].length - x[1].length);
  for (const [k, list0] of sorted) {
    const list = list0.filter(r => !used.has(r));
    if (list.length < 2) continue;
    const role = k.split('|')[1];
    const hub = rm.nodes.find(n => n.id === list[0].e[role]);
    // a node tagged join asks for it from two links up
    // [gather] on the node (or its older name [join]), or on every one of these links, asks for it from two links up
    const asked = (hub && hub.tags && (hub.tags.includes('gather') || hub.tags.includes('join'))) || list.every(r => (r.e.tags || []).includes('gather'));
    const need = asked ? 2 : MIN;
    if (list.length < need) continue;
    if (!hub || hub.x === undefined || hub.cols || hub.span) continue;
    const rev = role === 'a';
    // every link seen as running toward the hub
    const items = list.map(r => ({ r, P: (rev ? [...r.pts].reverse() : r.pts).map(p => ({ ...p })) }));
    const sideOf = p => {
      const d = /** @type {[string, number, boolean][]} */ ([['top', Math.abs(p.y - hub.y), p.x >= hub.x && p.x <= hub.x + hub.w], ['bottom', Math.abs(p.y - hub.y - hub.h), p.x >= hub.x && p.x <= hub.x + hub.w],
        ['left', Math.abs(p.x - hub.x), p.y >= hub.y && p.y <= hub.y + hub.h], ['right', Math.abs(p.x - hub.x - hub.w), p.y >= hub.y && p.y <= hub.y + hub.h]])
        .filter(x => x[1] <= T && x[2]).sort((a, b) => a[1] - b[1]);
      return d.length ? d[0][0] : null;
    };
    const count = {};
    for (const it of items) { const sd = sideOf(it.P[it.P.length - 1]); if (sd) count[sd] = (count[sd] || 0) + 1; }
    const side = Object.keys(count).sort((a, b) => count[b] - count[a])[0];
    if (!side) continue;
    const vert = side === 'top' || side === 'bottom';           // the trunk runs along y
    const dir = side === 'left' || side === 'top' ? 1 : -1;     // direction of travel into the hub
    const M = p => vert ? p.y : p.x, C = p => vert ? p.x : p.y;
    const mk = (m, c) => vert ? { x: c, y: m } : { x: m, y: c };
    const last = items.find(it => sideOf(it.P[it.P.length - 1]) === side).P;
    // a junction is a point on its own bus: the bus line runs through it
    if (hub.kind === 'junction') continue;
    const J = false;
    const endM = J ? M({ x: hub.x + hub.w / 2, y: hub.y + hub.h / 2 }) : M(last[last.length - 1]);
    const trunkC = vert ? hub.x + hub.w / 2 : hub.y + hub.h / 2;
    // a bus and its branches keep 6px clear of every node they do not serve, like any link
    const hits = (a, b, skip) => rm.nodes.some(n => n.x !== undefined && !skip.has(n.id) && Math.min(a.x, b.x) < n.x + n.w + 6 && n.x - 6 < Math.max(a.x, b.x) && Math.min(a.y, b.y) < n.y + n.h + 6 && n.y - 6 < Math.max(a.y, b.y));
    const ok = items.filter(it => sideOf(it.P[it.P.length - 1]) === side);
    // the bus stands where the branches are short: just past the sources, as near to them as a free place allows
    const build = (busM, zj) => {
      const res = new Map(), taken = [];      // taken: runs across toward the bus already planned {c, m1, m2}
      // (the other links stay where they are while a bus is planned: indexed once for every path tried)
      const others = linkIndex(rm, new Set(ok.map(x => x.r)));
      const inflated = (a, b, skip, g) => rm.nodes.some(n => n.x !== undefined && !skip.has(n.id) && Math.min(a.x, b.x) < n.x + n.w + g && n.x - g < Math.max(a.x, b.x) && Math.min(a.y, b.y) < n.y + n.h + g && n.y - g < Math.max(a.y, b.y));
      const bounds = rm.nodes.filter(n => n.x !== undefined);
      const cLo = Math.min(...bounds.map(n => vert ? n.x : n.y)) - 8, cHi = Math.max(...bounds.map(n => vert ? n.x + n.w : n.y + n.h)) + 8;
      const tryPath = (it, head, c) => {
        const skip = new Set([hub.id, it.r.e.a, it.r.e.b]);
        const path = [...head, mk(busM, c), mk(busM, trunkC), mk(endM, trunkC)];
        for (let i = Math.max(1, head.length); i < path.length; i++) if (hits(path[i - 1], path[i], skip)) return null;
        // nor on another link (the links of this group share the bus, that is the point)
        // (7px: two links side by side closer than that read as one; another bus's line included)
        if (others.overlaps(path, 7)) return null;
        // nor beside another branch of its own bus, closer than 7px, before the bus line: two branches side by side
        // read as one (on the bus line and the trunk they share one line, on purpose; the members of a zone share
        // their zone's line exactly)
        const own = path.slice(0, path.length - 2);
        for (const g of res.values()) {
          const theirs = g.path.slice(0, g.path.length - 2);
          for (let i = 1; i < own.length; i++) for (let j = 1; j < theirs.length; j++) {
            const a = own[i - 1], b = own[i], u = theirs[j - 1], w = theirs[j];
            const hA = eq(a.y, b.y), hU = eq(u.y, w.y);
            if (hA !== hU || (!hA && (!eq(a.x, b.x) || !eq(u.x, w.x)))) continue;
            const d = hA ? Math.abs(a.y - u.y) : Math.abs(a.x - u.x);
            if (d < 0.5 || d >= 7) continue;
            const A = hA ? 'x' : 'y', ov = Math.min(Math.max(a[A], b[A]), Math.max(u[A], w[A])) - Math.max(Math.min(a[A], b[A]), Math.min(u[A], w[A]));
            if (ov > 8) return null;
          }
        }
        return { it, path, c };
      };
      const lane = (c, m1, m2) => !taken.some(t => Math.abs(t.c - c) < 14 && Math.min(t.m1, t.m2) < Math.max(m1, m2) && Math.min(m1, m2) < Math.max(t.m1, t.m2));
      const borderOk = (c, m1, m2) => !rm.frames.some(f => vert
        ? (Math.min(m1, m2) < f.y + f.h && f.y < Math.max(m1, m2) && (Math.abs(c - f.x) < 9 || Math.abs(c - f.x - f.w) < 9))
        : (Math.min(m1, m2) < f.x + f.w && f.x < Math.max(m1, m2) && (Math.abs(c - f.y) < 9 || Math.abs(c - f.y - f.h) < 9)));
      // 0. the members of a zone onto their zone's line, which runs on into the bus (zoneJoinPlans)
      if (zj) for (const cl of zj.clusters) {
        if (cl.members.some(m => (busM - m.m) * dir < 12)) continue;
        const got = cl.members.map(m => tryPath(m.it, [m.a0, mk(m.m, cl.c)], cl.c));
        if (got.some(g => !g) || !lane(cl.c, cl.m0, busM)) continue;
        got.forEach(g => res.set(g.it, g));
        taken.push({ c: cl.c, m1: cl.m0, m2: busM });
      }
      // 1. straight out of the source toward the bus
      // a link that leaves its node sideways (not toward the bus) is let out of the side that faces the bus
      const startOf = it => {
        const P = it.P, a0 = P[0], a1 = P[1];
        if ((vert ? eq(a0.x, a1.x) : eq(a0.y, a1.y)) && (M(a1) - M(a0)) * dir > 0) return { a0, a1 };
        const sn = rm.nodes.find(n => n.id === (rev ? it.r.e.b : it.r.e.a));
        if (!sn || sn.x === undefined || sn.cols || sn.span) return null;
        const mSide = vert ? (dir > 0 ? sn.y + sn.h : sn.y) : (dir > 0 ? sn.x + sn.w : sn.x);
        // (the middle of that side, or the nearest place on it 8px clear of every other link that ends there: two
        // links from one point lie on top of each other)
        const lo = (vert ? sn.x : sn.y) + 6, hi = (vert ? sn.x + sn.w : sn.y + sn.h) - 6, mid = (lo + hi) / 2;
        const taken = rm.edges.filter(o => o !== it.r && o.pts && o.pts.length > 1).flatMap(o => [o.pts[0], o.pts[o.pts.length - 1]]).filter(p => Math.abs(M(p) - mSide) < 1.5 && C(p) >= lo - 6 && C(p) <= hi + 6).map(C);
        let c0 = mid;
        for (let k = 0; mid - k >= lo || mid + k <= hi; k += 2) {
          const free = [mid - k, mid + k].find(c => c >= lo && c <= hi && taken.every(t => Math.abs(t - c) >= 8));
          if (free !== undefined) { c0 = free; break; }
        }
        return { a0: mk(mSide, c0), a1: mk(mSide + dir * 10, c0), fresh: true };
      };
      for (const it of ok) {
        if (res.has(it)) continue;
        const st = startOf(it); if (!st) continue;
        const a0 = st.a0;
        if ((busM - M(a0)) * dir > 4) {
          const got = tryPath(it, [a0], C(a0));
          if (got && lane(C(a0), M(a0), busM)) { res.set(it, got); taken.push({ c: C(a0), m1: M(a0), m2: busM }); }
        }
      }
      // 2. out a little, across to a free lane, then along it to the bus
      for (const it of ok) {
        if (res.has(it)) continue;
        const st = startOf(it); if (!st) continue;
        const a0 = st.a0, skip = new Set([hub.id, it.r.e.a, it.r.e.b]);
        let best = null;
        for (let off = 12; off <= 60; off += 8) {
          const mj = M(a0) + dir * off;
          if ((busM - mj) * dir < 12) break;
          // (the step out of the box is the same for every lane: when a box is in its way, no lane is tried)
          if (inflated(a0, mk(mj, C(a0)), skip, 0)) continue;
          for (let c = Math.ceil(cLo / 4) * 4; c <= cHi; c += 4) {
            if (Math.abs(c - C(a0)) < 6) continue;
            const cost = Math.abs(c - C(a0)) + off * 0.5;
            if (best && cost >= best.cost) continue;
            const p1 = mk(mj, C(a0)), p2 = mk(mj, c), p3 = mk(busM, c);
            if (inflated(p1, p2, skip, 8) || inflated(p2, p3, skip, 8)) continue;
            if (!lane(c, mj, busM) || !borderOk(c, mj, busM)) continue;
            const got = tryPath(it, [a0, p1, p2], c);
            if (got) best = { cost, got, c, mj };
          }
        }
        if (best) { res.set(it, best.got); taken.push({ c: best.c, m1: best.mj, m2: busM }); }
      }
      // 3. along its own route until it crosses the bus line
      for (const it of ok) {
        if (res.has(it)) continue;
        const P = it.P;
        let at = null;
        for (let i = 1; i < P.length && !at; i++) {
          const a = P[i - 1], b = P[i];
          if (vert ? eq(a.x, b.x) : eq(a.y, b.y)) { if ((M(a) - busM) * dir <= 0.5 && (M(b) - busM) * dir >= -0.5) at = { i, c: C(a) }; }
          else if (eq(M(a), busM)) at = { i: i - 1, c: C(a) };
        }
        const got = at && tryPath(it, P.slice(0, at.i), at.c);
        if (got) res.set(it, got);
      }
      return ok.filter(it => res.has(it)).map(it => res.get(it));
    };
    // a border only counts where the bus runs beside it: across the span of its branches and trunk
    const spanC = ok.map(it => C(it.P[0])).concat(trunkC), sLo = Math.min(...spanC) - 20, sHi = Math.max(...spanC) + 20;
    const frameNear = m => rm.frames.some(f => vert
      ? (Math.abs(m - f.y) < 20 || Math.abs(m - f.y - f.h) < 20) && f.x < sHi && sLo < f.x + f.w
      : (Math.abs(m - f.x) < 20 || Math.abs(m - f.x - f.w) < 20) && f.y < sHi && sLo < f.y + f.h);
    const startMax = Math.max(...ok.map(it => M(it.P[0]) * dir)) ;
    // the side of the bus that carries the arrowheads needs room for them (30px); the other side 16px
    const e0 = ok[0].r.e, arrowAtHub = role === 'b' ? !!e0.end : !!e0.start;
    // (a join that was asked for makes do with a little less)
    const ask = need === 2 ? 0.8 : 1;
    const TR = (arrowAtHub ? 30 : 16) * ask, BR = (arrowAtHub ? 16 : 30) * ask;
    // the members of one zone may first meet on a line of their own just outside their zone, on the same side for
    // every zone of the bus (the owner: a bus joined near its sources, every zone's join on one side), the line
    // running on into the bus; built both ways, the clearer drawing kept (drawingCost)
    const zoneJoins = zoneJoinPlans(rm, hub, ok, rev, vert, dir, M, C, mk);
    const attempt = zj => {
      const snap = { joins: rm.joins.length, lines: busLines.length, hub: [hub.x, hub.y], links: list.map(r => [r, r.pts, r.merged, r.mergeHub, r.mergeRep, r.lab, used.has(r)]) };
      const undo = () => {
        rm.joins.length = snap.joins; busLines.length = snap.lines; [hub.x, hub.y] = snap.hub;
        for (const [r, pts, m, mh, mr, lab, u] of snap.links) { r.pts = pts; r.merged = m; r.mergeHub = mh; r.mergeRep = mr; r.lab = lab; if (!u) used.delete(r); }
      };
      const ok2 = (() => {
      let plan = [], busM;
      if (J) {
        // the members' side needs room for arrowheads only when the branches have them there
        const arrowAtOthers = role === 'b' ? !!e0.start : !!e0.end;
        if (endM * dir - startMax < (arrowAtOthers ? 30 : 12)) return null;
        busM = endM;
        plan = build(busM, zj);
      } else {
        if (endM * dir - startMax < TR + BR) return null;
        const near = startMax + Math.min(BR + 10, endM * dir - startMax - TR);
        const far = endM * dir - Math.min(TR + 6, endM * dir - startMax - BR);
        busM = near * dir;
        for (let m = near; m <= far + 0.1; m += 6) {
          const bm = m * dir;
          if (frameNear(bm)) continue;
          const pl = build(bm, zj);
          if (pl.length > plan.length) { plan = pl; busM = bm; }
        }
        if (!plan.length && !frameNear(busM)) plan = build(busM, zj);
      }
      if (plan.length < need) return null;
      // a bus never crosses the line of another bus: a branch cutting across it reads as joining it, so such a
      // branch stays an ordinary link (crossing another bus's branch is an ordinary crossing, with a hop)
      // and a bus that would leave out more than a quarter of its links is not built: it would not say they are alike
      const whole = plan.length;
      plan = plan.filter(x => !x.path.some((p, j) => j && busLines.some(([u, w]) => crossSeg(x.path[j - 1], p, u, w))));
      if (plan.length < Math.max(need, Math.ceil(whole * 0.75))) return null;
      // the trunk never runs a few pixels beside a branch (it reads as a slip): it goes midway between two branches,
      // on the hub's side, or the hub slides to such a place when it is free to; else it lines up with the branch
      const placed = placeTrunk(rm, hub, plan.map(x => x.c), trunkC, vert, new Set(plan.map(x => x.it.r)));
      const trunkAt = placed.t;
      if (trunkAt !== trunkC) {
        const t = trunkAt;
        plan.forEach(x => {
          const n = x.path.length;
          x.path[n - 2] = mk(busM, t); x.path[n - 1] = mk(endM, t);
        });
      }
      const trunkC2 = trunkAt;
      const cs = plan.map(x => x.c).concat(trunkC2), lo = Math.min(...cs), hi = Math.max(...cs);
      // nor is it built where branches of a bus already drawn would cut across its own line
      const mine = [[mk(busM, lo), mk(busM, hi)], [mk(busM, trunkC2), mk(endM, trunkC2)]];
      if (rm.edges.some(o => o.merged && o.e.a !== hub.id && o.e.b !== hub.id && o.pts.some((p, j) => j && mine.some(([u, w]) => crossSeg(o.pts[j - 1], p, u, w))))) return null;
      if (placed.d) { if (vert) hub.x += placed.d; else hub.y += placed.d; }
      busLines.push([mk(busM, lo), mk(busM, hi)], [mk(busM, trunkC2), mk(endM, trunkC2)]);
      plan.forEach((x, i) => {
        const r = x.it.r;
        let out = x.path.filter((p, j, a) => j === 0 || Math.hypot(p.x - a[j - 1].x, p.y - a[j - 1].y) > 0.5);
        out = simplifyPts(out);
        r.pts = rev ? out.reverse() : out;
        r.merged = true; r.mergeHub = hub.id; r.mergeRep = i === 0; used.add(r);
        if (x.c > lo + 0.5 && x.c < hi - 0.5 && !eq(x.c, trunkC2)) rm.joins.push(mk(busM, x.c));
        if (i) r.lab = null;
      });
      // the trunk's foot is a joint when the line goes on two ways from it: branches to both sides, or one straight
      // on into the trunk and others beside it
      if ([plan.some(x => x.c < trunkC2 - 0.5), plan.some(x => x.c > trunkC2 + 0.5), plan.some(x => eq(x.c, trunkC2))].filter(Boolean).length > 1) rm.joins.push(mk(busM, trunkC2));
      const keep = plan[0].it.r;
      // the one label on the trunk, the stretch every link shares: above it when it runs across, beside it when it runs
      // up or down
      if (keep.lab && keep.e.lab) keep.lab = vert ? { x: trunkC2 + 6, y: (busM + endM) / 2 - keep.e.lab.h / 2, anchor: 'start' } : { x: (busM + endM) / 2, y: trunkC2 - 4 - keep.e.lab.h, anchor: 'middle' };

        return true;
      })();
      if (!ok2) { undo(); return null; }
      // a joint (drawn as a switch's curve) where a member's stub meets its zone's line (not at the far end, where the line turns into the stub)
      if (zj) for (const cl of zj.clusters) {
        const on = cl.members.filter(m => m.it.r.merged && m.it.r.mergeHub === hub.id && m.it.r.pts.some(p => Math.abs(M(p) - m.m) < 0.5 && Math.abs(C(p) - cl.c) < 0.5));
        if (on.length < 2) continue;
        const far = on.reduce((a, b) => (a.m * dir < b.m * dir ? a : b));
        for (const m of on) if (m !== far) rm.joins.push(mk(m.m, cl.c));
      }
      return undo;
    };
    let undo = attempt(null);
    if (zoneJoins.length) {
      let best = { cost: undo ? drawingCost(rm) : Infinity, zj: null };
      for (const zj of zoneJoins) {
        if (undo) undo();
        undo = attempt(zj);
        const c = undo ? drawingCost(rm) : Infinity;
        if (c < best.cost - 0.01) best = { cost: c, zj };
      }
      if (undo) undo();
      undo = best.cost < Infinity ? attempt(best.zj) : null;
    }
  }
  const seen = new Set();
  rm.joins = rm.joins.filter(p => { const k = Math.round(p.x) + ',' + Math.round(p.y); if (seen.has(k)) return false; seen.add(k); return true; });
}

// Plans for joining a bus's links zone by zone: the sources in one zone (the innermost holding them, not the hub)
// meet on a line just outside it, running along the flow toward the bus, on the same side for every zone (the two
// sides along the flow: below or above when the bus is reached going across, right or left when going down). Each
// member drops a stub straight onto the line from the side of its box that faces it. The line keeps clear of
// boxes and other zones: midway in the gap beyond the border, at most 12px out. A member whose stub is blocked, or
// lands within 14px of another's, joins the bus on its own. A plan per side where two or more zones have two or
// more members: { clusters: [{ c: the line, m0: where it starts, members: [{ it, a0: the stub's start, m }] }] }.
/** @param {import('../types').Drawing} rm */
function zoneJoinPlans(rm, hub, ok, rev, vert, dir, M, C, mk) {
  const inside = (g, f) => g !== f && g.x <= f.x + 0.5 && g.y <= f.y + 0.5 && g.x + g.w >= f.x + f.w - 0.5 && g.y + g.h >= f.y + f.h - 0.5;
  const holdsF = (f, n) => f.x <= n.x + 0.5 && f.y <= n.y + 0.5 && f.x + f.w >= n.x + n.w - 0.5 && f.y + f.h >= n.y + n.h - 0.5;
  const holds = (f, n) => f.x <= n.x + 0.5 && f.y <= n.y + 0.5 && f.x + f.w >= n.x + n.w - 0.5 && f.y + f.h >= n.y + n.h - 0.5;
  const byZone = new Map();
  for (const it of ok) {
    const sn = rm.nodes.find(n => n.id === (rev ? it.r.e.b : it.r.e.a));
    if (!sn || sn.x === undefined || sn.cols || sn.span) continue;
    const fs = rm.frames.filter(f => holds(f, sn) && !holds(f, hub));
    if (!fs.length) continue;
    const f = fs.reduce((a, b) => (a.w * a.h < b.w * b.h ? a : b));
    if (!byZone.has(f)) byZone.set(f, []);
    byZone.get(f).push({ it, sn });
  }
  const zones = [...byZone].filter(([, ms]) => ms.length >= 2);
  if (zones.length < 2) return [];
  const lo = f => (vert ? f.x : f.y), hi = f => (vert ? f.x + f.w : f.y + f.h);
  const mLo = f => (vert ? f.y : f.x), mHi = f => (vert ? f.y + f.h : f.x + f.w);
  const plans = [];
  for (const far of [true, false]) {                 // below (right) first, then above (left)
    const clusters = [];
    for (const [f, ms] of zones) {
      // the free gap beyond the border, across the zone's length
      const border = far ? hi(f) : lo(f);
      let room = 40;
      for (const o of [...rm.nodes.filter(n => n.x !== undefined), ...rm.frames.filter(g => g !== f && !inside(g, f) && !inside(f, g))]) {
        if (mHi(o) <= mLo(f) || mLo(o) >= mHi(f)) continue;
        const d = far ? lo(o) - border : border - hi(o);
        if (d >= 0 && d < room) room = d;
      }
      if (room < 14) continue;
      const c = border + (far ? 1 : -1) * Math.min(12, room / 2);
      // on its way to the bus the line keeps clear of the boxes (6px) and runs through no zone but its own and those
      // holding it (beside a border it may run: the score counts that)
      const hubM = vert ? hub.y + hub.h / 2 : hub.x + hub.w / 2, m1 = Math.min(mLo(f), hubM), m2 = Math.max(mHi(f), hubM);
      const across = (o, g) => mHi(o) > m1 && mLo(o) < m2 && lo(o) - g < c && c < hi(o) + g;
      if (rm.nodes.some(n => n.x !== undefined && n !== hub && !ms.some(x => x.sn === n) && across(n, 6))) continue;
      if (rm.frames.some(g => g !== f && !inside(g, f) && !holdsF(g, hub) && across(g, 0))) continue;
      const members = [];
      for (const { it, sn } of ms.sort((a, b) => (vert ? a.sn.y - b.sn.y : a.sn.x - b.sn.x))) {
        const m = vert ? sn.y + sn.h / 2 : sn.x + sn.w / 2, a0 = mk(m, far ? hi(sn) : lo(sn));
        const s1 = mk(m, c);
        const blocked = rm.nodes.some(n => n.x !== undefined && n !== sn && Math.min(a0.x, s1.x) < n.x + n.w + 6 && n.x - 6 < Math.max(a0.x, s1.x) && Math.min(a0.y, s1.y) < n.y + n.h + 6 && n.y - 6 < Math.max(a0.y, s1.y));
        if (blocked || members.some(x => Math.abs(x.m - m) < 14)) continue;
        members.push({ it, a0, m });
      }
      if (members.length < 2) continue;
      clusters.push({ c, m0: Math.min(...members.map(x => x.m * dir)) * dir, members });
    }
    if (clusters.length >= 2) plans.push({ clusters });
  }
  return plans;
}

// Where a bus's trunk meets its hub. A trunk a few pixels beside a branch reads as a slip, so when one is that
// close the trunk goes midway between two branches, preferring the gap nearest the middle of all the branches,
// on the hub's side; if no such place is on the side, the hub slides across to one (only when all its links are
// in this bus and the room is free); failing that, the trunk lines up with the branch. Returns { t: the trunk's
// coordinate across, d: how far the hub moves }.
/** @param {import('../types').Drawing} rm */
function placeTrunk(rm, hub, cs, trunkC, vert, planRs) {
  const NEAR = 14, R = 10, MAXMOVE = 60;
  if (!cs.some(c => Math.abs(c - trunkC) > 0.5 && Math.abs(c - trunkC) < NEAR)) return { t: trunkC, d: 0 };
  const sorted = [...cs].sort((a, b) => a - b).filter((c, i, a) => !i || c - a[i - 1] > 0.5);
  const mids = [];
  for (let i = 1; i < sorted.length; i++) if (sorted[i] - sorted[i - 1] >= 2 * NEAR) mids.push((sorted[i] + sorted[i - 1]) / 2);
  const lo = (vert ? hub.x : hub.y) + R, hi = (vert ? hub.x + hub.w : hub.y + hub.h) - R;
  const byNear = a => [...a].sort((x, y) => Math.abs(x - trunkC) - Math.abs(y - trunkC));
  // the gap nearest the middle of the branches first (the bus then reads as balanced on its trunk)
  const mid = (sorted[0] + sorted[sorted.length - 1]) / 2;
  const byMid = a => [...a].sort((x, y) => Math.abs(x - mid) - Math.abs(y - mid) || Math.abs(x - trunkC) - Math.abs(y - trunkC));
  // the hub may slide to a gap off its side when nothing else is tied to it and the room is free
  const own = rm.edges.filter(r => r.e.a === hub.id || r.e.b === hub.id);
  const canSlide = own.every(r => planRs.has(r));
  const box = d => vert ? { x: hub.x + d, y: hub.y, w: hub.w, h: hub.h } : { x: hub.x, y: hub.y + d, w: hub.w, h: hub.h };
  const near = (a, b, g) => a.x < b.x + b.w + g && b.x < a.x + a.w + g && a.y < b.y + b.h + g && b.y < a.y + a.h + g;
  const inside = (a, f, g) => a.x >= f.x + g && a.y >= f.y + g && a.x + a.w <= f.x + f.w - g && a.y + a.h <= f.y + f.h - g;
  const free = nb => rm.nodes.every(n => n === hub || n.x === undefined || !near(n, nb, 12)) &&
    (rm.frames || []).every(f => inside(hub, f, 0) ? inside(nb, f, 10) : !near(nb, f, 6)) &&
    rm.edges.every(r => planRs.has(r) || !r.pts || r.e.rail || r.e.lifeline || r.e.divider ||
      !r.pts.some((p, j) => j && near({ x: Math.min(p.x, r.pts[j - 1].x), y: Math.min(p.y, r.pts[j - 1].y), w: Math.abs(p.x - r.pts[j - 1].x), h: Math.abs(p.y - r.pts[j - 1].y) }, nb, 6)));
  // the gaps in order, the most central first: taken on the hub's side as it stands, or by sliding the hub
  for (const m of byMid(mids)) {
    if (m >= lo && m <= hi) return { t: m, d: 0 };
    const d = m - trunkC;
    if (canSlide && Math.abs(d) <= MAXMOVE && free(box(d))) return { t: m, d };
  }
  const on = byNear(sorted.filter(c => c >= lo && c <= hi));
  return on.length ? { t: on[0], d: 0 } : { t: trunkC, d: 0 };
}
export { mergeHubs };
