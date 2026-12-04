import { simplifyPts } from '../geometry.mjs';
import { turnsAtBox } from '../score.mjs';


// Links that leave (or reach) one side of a node are put in the order that crosses least: the places where
// they meet the side are shared out again among them, trying every order (up to five links), and the best one
// is kept when it has fewer crossings. A straight link that has to move gets a short step near the node.
/** @param {import('../types').Drawing} rm */
function reorderEnds(rm) {
  const eq = (a, b) => Math.abs(a - b) < 0.5;
  const X = (a, b, c, d) => {                     // proper crossing of two orthogonal segments
    const h1 = eq(a.y, b.y), h2 = eq(c.y, d.y);
    if (h1 === h2) return false;
    const [H0, H1, V0, V1] = h1 ? [a, b, c, d] : [c, d, a, b];
    const y = H0.y, x = V0.x;
    return Math.min(H0.x, H1.x) + 0.5 < x && x < Math.max(H0.x, H1.x) - 0.5 && Math.min(V0.y, V1.y) + 0.5 < y && y < Math.max(V0.y, V1.y) - 0.5;
  };
  // two stretches on top of each other (closer than 4px, overlapping by more than 4px) count as a crossing
  const OV = (a, b, c, d) => {
    if (eq(a.y, b.y) && eq(c.y, d.y)) return Math.abs(a.y - c.y) < 4 && Math.min(Math.max(a.x, b.x), Math.max(c.x, d.x)) - Math.max(Math.min(a.x, b.x), Math.min(c.x, d.x)) > 4;
    if (eq(a.x, b.x) && eq(c.x, d.x)) return Math.abs(a.x - c.x) < 4 && Math.min(Math.max(a.y, b.y), Math.max(c.y, d.y)) - Math.max(Math.min(a.y, b.y), Math.min(c.y, d.y)) > 4;
    return false;
  };
  const cross = (P, Q) => { let n = 0; for (let i = 1; i < P.length; i++) for (let j = 1; j < Q.length; j++) if (X(P[i - 1], P[i], Q[j - 1], Q[j]) || OV(P[i - 1], P[i], Q[j - 1], Q[j])) n++; return n; };
  const perms = a => a.length <= 1 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map(p => [x, ...p]));
  // a merged link takes part at the far end of its branch, where its end is an ordinary arrow; its bus stays put
  // links on a concentrator were put in order when they were placed on it
  const onBar = r => rm.nodes.some(n => n.kind === 'junction' && (n.id === r.e.a || n.id === r.e.b));
  const live = rm.edges.filter(r => r.pts && r.pts.length > 1 && !r.e.rail && !r.e.lifeline && !r.e.divider && r.e.a !== r.e.b && !onBar(r));
  // points in a straight line are dropped first: moving an end moves the next point too, which must be a corner
  for (const r of live) if (r.pts.length > 2) r.pts = simplifyPts(r.pts);
  const orthogonal = q => q.every((p, i) => !i || eq(p.x, q[i - 1].x) || eq(p.y, q[i - 1].y));
  for (const n of rm.nodes) {
    if (n.x === undefined || n.cols || n.span) continue;
    for (const side of ['left', 'right', 'top', 'bottom']) {
      const horiz = side === 'left' || side === 'right';           // the stretch at the node is horizontal
      const sv = side === 'left' ? n.x : side === 'right' ? n.x + n.w : side === 'top' ? n.y : n.y + n.h;
      const ends = [];
      for (const r of live) {
        const q = r.pts, L = q.length;
        for (const at of [0, L - 1]) {
          const p = q[at], nx = q[at === 0 ? 1 : L - 2];
          const on = horiz ? Math.abs(p.x - sv) < 1.5 && p.y > n.y && p.y < n.y + n.h : Math.abs(p.y - sv) < 1.5 && p.x > n.x && p.x < n.x + n.w;
          if (!on || !(horiz ? eq(p.y, nx.y) : eq(p.x, nx.x))) continue;
          if (r.merged && (r.mergeHub === n.id || L < 5)) continue;   // with fewer points the moved corner is on the bus
          ends.push({ r, at });
        }
      }
      if (ends.length < 2 || ends.length > 5) continue;
      const A = horiz ? 'y' : 'x';
      const slots = ends.map(e => e.r.pts[e.at][A]).sort((a, b) => a - b);
      const out = side === 'right' || side === 'bottom' ? 1 : -1;
      // the links as they would be with their end at `pos`
      // the link as it would be with its end at `pos`; a straight link gets a step, near this node (near: true)
      // or near its other end
      const moved = (e, pos, near) => {
        const q = e.r.pts.map(p => ({ ...p })), L = q.length, i = e.at, j = i === 0 ? 1 : L - 2;
        if (eq(q[i][A], pos)) return q;
        if (L === 2) {
          const C = horiz ? 'x' : 'y';
          const sx = near ? q[i][C] + out * 24 : q[j][C] - out * 24;
          const s0 = { ...q[i], [A]: pos };
          const a = { [C]: sx, [A]: pos }, b = { [C]: sx, [A]: q[j][A] };
          return i === 0 ? [s0, a, b, q[1]] : [q[0], b, a, s0];
        }
        q[i] = { ...q[i], [A]: pos }; q[j] = { ...q[j], [A]: pos };
        return q;
      };
      const others = live.filter(r => !ends.some(e => e.r === r));
      const score = sets => {
        let c = 0;
        // links from the same side crossing each other read worst: a fan that twists on itself
        for (let a = 0; a < sets.length; a++) { for (const o of others) c += cross(sets[a], o.pts); for (let b = a + 1; b < sets.length; b++) c += 3 * cross(sets[a], sets[b]); }
        return c;
      };
      // a candidate may not pass within 6px of a node that is not one of its ends, nor run along a frame border
      const hitsNode = (q, r) => q.some((p, i) => {
        if (!i) return false;
        const a = q[i - 1];
        if (rm.nodes.some(m => m.x !== undefined && m.id !== r.e.a && m.id !== r.e.b &&
          Math.min(a.x, p.x) < m.x + m.w + 6 && m.x - 6 < Math.max(a.x, p.x) && Math.min(a.y, p.y) < m.y + m.h + 6 && m.y - 6 < Math.max(a.y, p.y))) return true;
        return rm.frames.some(f => eq(a.x, p.x) ? Math.min(Math.max(a.y, p.y), f.y + f.h) - Math.max(Math.min(a.y, p.y), f.y) > 6 && (Math.abs(a.x - f.x) < 8 || Math.abs(a.x - f.x - f.w) < 8)
          : Math.min(Math.max(a.x, p.x), f.x + f.w) - Math.max(Math.min(a.x, p.x), f.x) > 6 && (Math.abs(a.y - f.y) < 8 || Math.abs(a.y - f.y - f.h) < 8));
      });
      const now = score(ends.map(e => e.r.pts));
      if (!now) continue;
      let best = null;
      // (each link moved to each place, and each pair of them, comes back in many orders: what it costs is worked out
      // once; the same counts as scoring every order afresh)
      const one = new Map(), two = new Map();
      const at = (k, pos, near) => {
        const key = k + '|' + pos + '|' + near;
        let v = one.get(key);
        if (!v) {
          const e = ends[k], q = moved(e, pos, near), own = e.r.pts;
          // nor turn right against a box where it did not
          const ok = orthogonal(q) && !(q !== own && hitsNode(q, e.r) && !hitsNode(own, e.r)) && !(q !== own && turnsAtBox(rm, e.r, q) && !turnsAtBox(rm, e.r, own));
          v = { key, q, ok, c: ok ? others.reduce((t, o) => t + cross(q, o.pts), 0) : 0 };
          one.set(key, v);
        }
        return v;
      };
      const pair = (u, w) => { const key = u.key + '/' + w.key; let v = two.get(key); if (v === undefined) two.set(key, v = cross(u.q, w.q)); return v; };
      for (const perm of perms(slots)) for (const near of [false, true]) {
        const got = ends.map((e, k) => at(k, perm[k], near));
        if (got.some(g => !g.ok)) continue;
        const sets = got.map(g => g.q);
        let c = 0;
        for (let a = 0; a < got.length; a++) { c += got[a].c; for (let b = a + 1; b < got.length; b++) c += 3 * pair(got[a], got[b]); }
        const bends = sets.reduce((t, q) => t + q.length, 0);
        if (c < now && (!best || c < best.c || (c === best.c && bends < best.bends))) best = { c, bends, sets };
      }
      if (best) ends.forEach((e, k) => { e.r.pts = best.sets[k]; });
    }
  }
}
export { reorderEnds };
