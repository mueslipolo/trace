import { simplifyPts } from '../geometry.mjs';

/** @param {import('../types').Drawing} rm */
function alignJogs(rm) {
  const simp = simplifyPts;
  const eq = (a, b) => Math.abs(a - b) < 0.5;
  // single-step links: kind 'v' (vertical, horizontal, vertical: the step has a y) or 'h' (the step has an x)
  const zs = [];
  for (const r of rm.edges) {
    // (a merged line, a tree's bar, moves as one: none of its links has a step of its own to align)
    if (!r.pts || r.pts.length < 2 || r.e.a === r.e.b || r.merged) continue;
    const q = simp(r.pts);
    if (q.length !== 4) continue;
    // the ends must face each other: a link that enters its target from the far side would cut through it
    let sb = rm.nodes.find(n => n.id === r.e.a), tb = rm.nodes.find(n => n.id === r.e.b);
    // the points may run either way round (a link written with <-): take the node nearer the first point as its start
    const dd = (n, p) => n && n.x !== undefined ? Math.hypot(Math.max(n.x - p.x, 0, p.x - n.x - n.w), Math.max(n.y - p.y, 0, p.y - n.y - n.h)) : Infinity;
    if (dd(tb, q[0]) < dd(sb, q[0])) [sb, tb] = [tb, sb];
    const facing = (kind) => !sb || !tb || sb.x === undefined || tb.x === undefined || (kind === 'v'
      ? Math.abs(q[0].y - (sb.y + sb.h)) < 2 && Math.abs(q[3].y - tb.y) < 2
      : Math.abs(q[0].x - (sb.x + sb.w)) < 2 && Math.abs(q[3].x - tb.x) < 2);
    if (eq(q[0].x, q[1].x) && eq(q[1].y, q[2].y) && eq(q[2].x, q[3].x) && q[0].y < q[3].y && facing('v')) zs.push({ r, q, kind: 'v', lo: q[0].y, hi: q[3].y });
    else if (eq(q[0].y, q[1].y) && eq(q[1].x, q[2].x) && eq(q[2].y, q[3].y) && q[0].x < q[3].x && facing('h')) zs.push({ r, q, kind: 'h', lo: q[0].x, hi: q[3].x });
  }
  const groups = new Map();
  const used = new Set();
  for (const key of ['b', 'a']) for (const z of zs) {
    if (used.has(z)) continue;
    const k = z.kind + '|' + key + '|' + z.r.e[key];
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(z);
  }
  for (const [, list] of groups) {
    let fresh = list.filter(z => !used.has(z)), c, ok = false;
    // the group's links that cannot reach the shared step (a node in the way) leave the group, and the step is
    // placed again for the others
    const kind = list[0].kind;
    for (let attempt = 0; attempt < 4 && fresh.length && !ok; attempt++) {
      // the gap every link in the group can put its step in
      const lo = Math.max(...fresh.map(z => z.lo)) + 10, hi = Math.min(...fresh.map(z => z.hi)) - 10;
      if (lo > hi) break;
      // the middle of the gap, unless a frame border is there: then the place in the gap farthest from borders
      const borderGap = v => Math.min(Infinity, ...rm.frames.filter(f => fresh.some(z => kind === 'v'
        ? Math.min(z.q[0].x, z.q[3].x) < f.x + f.w && f.x < Math.max(z.q[0].x, z.q[3].x)
        : Math.min(z.q[0].y, z.q[3].y) < f.y + f.h && f.y < Math.max(z.q[0].y, z.q[3].y)))
        .flatMap(f => kind === 'v' ? [Math.abs(v - f.y), Math.abs(v - f.y - f.h)] : [Math.abs(v - f.x), Math.abs(v - f.x - f.w)]));
      c = (lo + hi) / 2;
      if (borderGap(c) < 10) {
        let best = c, gap = borderGap(c);
        for (let i = 0; i <= 12; i++) { const v = lo + (hi - lo) * i / 12, g = borderGap(v); if (g > gap + 0.5 || (Math.abs(g - gap) <= 0.5 && Math.abs(v - (lo + hi) / 2) < Math.abs(best - (lo + hi) / 2))) { best = v; gap = g; } }
        c = best;
      }
      // the new steps must clear every node and not run along another link
      const steps = fresh.map(z => kind === 'v'
        ? { x1: Math.min(z.q[0].x, z.q[3].x), x2: Math.max(z.q[0].x, z.q[3].x), y1: c, y2: c }
        : { x1: c, x2: c, y1: Math.min(z.q[0].y, z.q[3].y), y2: Math.max(z.q[0].y, z.q[3].y) });
      // and so must the stretches on either side, which grow or shrink to meet the new step (a link's own ends aside)
      const legs = fresh.flatMap(z => kind === 'v'
        ? [{ z, x1: z.q[0].x, x2: z.q[0].x, y1: Math.min(z.q[0].y, c), y2: Math.max(z.q[0].y, c) }, { z, x1: z.q[3].x, x2: z.q[3].x, y1: Math.min(z.q[3].y, c), y2: Math.max(z.q[3].y, c) }]
        : [{ z, x1: Math.min(z.q[0].x, c), x2: Math.max(z.q[0].x, c), y1: z.q[0].y, y2: z.q[0].y }, { z, x1: Math.min(z.q[3].x, c), x2: Math.max(z.q[3].x, c), y1: z.q[3].y, y2: z.q[3].y }]);
      // (the node a stretch starts on is its own: a link to a table row names the row, so it is found by place)
      const onIt = (n, z) => [z.q[0], z.q[3]].some(p => p.x >= n.x - 2 && p.x <= n.x + n.w + 2 && p.y >= n.y - 2 && p.y <= n.y + n.h + 2);
      const stepHits = st => rm.nodes.some(n => n.x !== undefined && st.x1 < n.x + n.w && n.x < st.x2 && st.y1 < n.y + n.h && n.y < st.y2);
      const blockedZ = new Set([...legs.filter(st => rm.nodes.some(n => n.x !== undefined && !onIt(n, st.z) && st.x1 < n.x + n.w && n.x < st.x2 + 0.01 && st.y1 < n.y + n.h && n.y < st.y2 + 0.01)).map(st => st.z),
        ...fresh.filter((z, k) => stepHits(steps[k]))]);
      if (blockedZ.size) { fresh = fresh.filter(z => !blockedZ.has(z)); continue; }
      const along = steps.some(st => rm.edges.some(o => {
        if (fresh.some(z => z.r === o) || !o.pts) return false;
        for (let i = 1; i < o.pts.length; i++) {
          const a = o.pts[i - 1], b = o.pts[i];
          if (kind === 'v' && eq(a.y, b.y) && Math.abs(a.y - c) < 3 && Math.min(a.x, b.x) < st.x2 && st.x1 < Math.max(a.x, b.x)) return true;
          if (kind === 'h' && eq(a.x, b.x) && Math.abs(a.x - c) < 3 && Math.min(a.y, b.y) < st.y2 && st.y1 < Math.max(a.y, b.y)) return true;
        }
        return false;
      }));
      if (along) break;
      ok = true;
    }
    if (!ok) continue;
    for (const z of fresh) {
      const [p0, , , p3] = z.q;
      const old = z.q[1][kind === 'v' ? 'y' : 'x'];
      z.r.pts = kind === 'v' ? [p0, { x: p0.x, y: c }, { x: p3.x, y: c }, p3] : [p0, { x: c, y: p0.y }, { x: c, y: p3.y }, p3];
      // a label that sat on the old step moves with it, and sits beside the new one (above a horizontal step,
      // to the right of a vertical one), never on the line
      const lab = z.r.lab, eh = z.r.e.lab ? z.r.e.lab.h : 14;
      if (lab && Math.abs((kind === 'v' ? lab.y : lab.x) - old) < 40) {
        if (kind === 'v') { lab.x = (p0.x + p3.x) / 2; lab.anchor = 'middle'; lab.y = c - 4 - eh; }
        else { lab.x = c + 6; lab.anchor = 'start'; lab.y = (p0.y + p3.y) / 2 - eh / 2; }
      }
      used.add(z);
    }
  }
}
export { alignJogs };
