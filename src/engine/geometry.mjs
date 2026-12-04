

// A link with one step (down, across, down; or right, up/down, right) has its step wherever ELK's
// channel assignment put it: right under one source, near the target for another. Put the steps of the
// links that share a target (or a source) at one height, in the middle of the gap between them, so the
// bends line up. Skipped for a group when that would touch a node or run along another link.
// Do two orthogonal stretches lie on top of each other (closer than 4px, sharing more than 6px)?
function overlapSeg(a, b, c, d, near = 4) {
  const h1 = Math.abs(a.y - b.y) < 0.5, h2 = Math.abs(c.y - d.y) < 0.5, v1 = Math.abs(a.x - b.x) < 0.5, v2 = Math.abs(c.x - d.x) < 0.5;
  if (h1 && h2) return Math.abs(a.y - c.y) < near && Math.min(Math.max(a.x, b.x), Math.max(c.x, d.x)) - Math.max(Math.min(a.x, b.x), Math.min(c.x, d.x)) > 6;
  if (v1 && v2) return Math.abs(a.x - c.x) < near && Math.min(Math.max(a.y, b.y), Math.max(c.y, d.y)) - Math.max(Math.min(a.y, b.y), Math.min(c.y, d.y)) > 6;
  return false;
}
// How many times a path crosses other links (proper crossings of orthogonal stretches).
// Whether two segments of any slope cross (each strictly inside the other, not at an end): for curves, sampled
function anyCross(a, b, c, d) {
  const den = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x);
  if (Math.abs(den) < 1e-9) return false;
  const t = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / den, u = ((c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x)) / den;
  return t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6;
}
function crossSeg(a, b, c, d) {
  const h1 = Math.abs(a.y - b.y) < 0.5, h2 = Math.abs(c.y - d.y) < 0.5;
  if (h1 === h2) return false;
  const [H0, H1, V0, V1] = h1 ? [a, b, c, d] : [c, d, a, b];
  return Math.min(H0.x, H1.x) + 0.5 < V0.x && V0.x < Math.max(H0.x, H1.x) - 0.5 && Math.min(V0.y, V1.y) + 0.5 < H0.y && H0.y < Math.max(V0.y, V1.y) - 0.5;
}
/** @param {import('./types').Drawing} rm */
function crossingsWith(rm, path, self) {
  let n = 0;
  for (const o of rm.edges) {
    if (o === self || !o.pts || o.e.rail || o.e.lifeline || o.e.divider) continue;
    const share = o.e.a === self.e.a || o.e.a === self.e.b || o.e.b === self.e.a || o.e.b === self.e.b;
    if (share) continue;
    for (let i = 1; i < path.length; i++) for (let j = 1; j < o.pts.length; j++) if (crossSeg(path[i - 1], path[i], o.pts[j - 1], o.pts[j])) n++;
  }
  return n;
}
/** @param {import('./types').Drawing} rm */
function overlapsLinks(rm, path, skip, near = 4) {
  for (const o of rm.edges) {
    if (skip.has(o) || !o.pts || o.e.rail || o.e.lifeline || o.e.divider) continue;
    for (let i = 1; i < path.length; i++) for (let j = 1; j < o.pts.length; j++) if (overlapSeg(path[i - 1], path[i], o.pts[j - 1], o.pts[j], near)) return true;
  }
  return false;
}

// overlapsLinks for many paths against links that do not move meanwhile: their stretches sorted by where they lie,
// level ones by their height and upright ones by their x, so each test looks only at those within reach (the same
// answers: a stretch shorter than half a pixel both ways is level and upright, as in overlapSeg)
function linkIndex(rm, skip) {
  const H = [], V = [], P = [];
  for (const o of rm.edges) {
    if (skip.has(o) || !o.pts || o.e.rail || o.e.lifeline || o.e.divider) continue;
    for (let j = 1; j < o.pts.length; j++) {
      const c = o.pts[j - 1], d = o.pts[j], h = Math.abs(c.y - d.y) < 0.5, v = Math.abs(c.x - d.x) < 0.5;
      if (h) H.push([c.y, c, d]);
      if (v) V.push([c.x, c, d]);
      if (v && !h) P.push([c, d]);
    }
  }
  H.sort((p, q) => p[0] - q[0]); V.sort((p, q) => p[0] - q[0]);
  // the first entry at or above k
  const from = (L, k) => { let lo = 0, hi = L.length; while (lo < hi) { const m = (lo + hi) >> 1; if (L[m][0] < k) lo = m + 1; else hi = m; } return lo; };
  const any = (L, a, b, near, A) => {
    for (let i = from(L, (A === 'x' ? a.y : a.x) - near); i < L.length && L[i][0] <= (A === 'x' ? a.y : a.x) + near; i++)
      if (overlapSeg(a, b, L[i][1], L[i][2], near)) return true;
    return false;
  };
  return {
    overlaps(path, near = 4) {
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1], b = path[i], h = Math.abs(a.y - b.y) < 0.5, v = Math.abs(a.x - b.x) < 0.5;
        // (level against level, upright against upright; a point against a level stretch as level, against an upright
        // one that is not level as upright)
        if (h && any(H, a, b, near, 'x')) return true;
        if (v && !h && any(V, a, b, near, 'y')) return true;
        if (v && h && P.some(([c, d]) => overlapSeg(a, b, c, d, near))) return true;
      }
      return false;
    },
  };
}

function simplifyPts(pts) {
  const o = [{ ...pts[0] }];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = o[o.length - 1], b = pts[i], c = pts[i + 1];
    if (Math.hypot(a.x - b.x, a.y - b.y) < 0.5) continue;
    // (a point on a straight run goes, when the run without it is still straight: points drifting a fraction of a
    // pixel each, 198.2 then 198 then 197.7, would otherwise leave a slanted stretch)
    if ((Math.abs(a.x - b.x) < 0.5 && Math.abs(b.x - c.x) < 0.5 && Math.abs(a.x - c.x) < 0.5) || (Math.abs(a.y - b.y) < 0.5 && Math.abs(b.y - c.y) < 0.5 && Math.abs(a.y - c.y) < 0.5)) continue;
    o.push({ ...b });
  }
  o.push({ ...pts[pts.length - 1] });
  return o;
}
export { anyCross, crossSeg, crossingsWith, linkIndex, overlapSeg, overlapsLinks, simplifyPts };
