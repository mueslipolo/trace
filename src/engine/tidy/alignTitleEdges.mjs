import { titleSpot } from '../title-spots.mjs';


// Zones side by side in a row (same parent, same top) put their titles on the same edge: when some sit at the
// bottom (a link crosses their top) the others go to the bottom too, growing by a title band below their contents
// where that room is free, so the row's titles and bottoms line up; else all stay at the top when they can.
/** @param {import('../types').Drawing} rm */
function alignTitleEdges(rm) {
  const B = 18;
  const groups = new Map();
  for (const fr of rm.frames) {
    if (!fr.f.title || fr.lane) continue;
    const k = [fr.f.parent && fr.f.parent.id, Math.round(fr.y / 2)].join('|');
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(fr);
  }
  const ov = (a, b, m) => a.x < b.x + b.w + m && b.x - m < a.x + a.w && a.y < b.y + b.h + m && b.y - m < a.y + a.h;
  const contains = (g, f) => g !== f && g.x <= f.x + 0.5 && g.y <= f.y + 0.5 && g.x + g.w >= f.x + f.w - 0.5 && g.y + g.h >= f.y + f.h - 0.5;
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const bottom = fr => { const sp = titleSpot(rm, fr); return sp && sp.y > fr.y + fr.h / 2; };
    const nb = list.filter(bottom).length;
    if (!nb || nb === list.length) continue;
    if (list.every(fr => titleSpot(rm, fr, 'top'))) { list.forEach(fr => { fr.titleEdge = 'top'; }); continue; }
    // the others grow by a band below their contents, when it is free
    const was = list.map(fr => fr.h);
    let ok = true;
    for (const fr of list) {
      if (titleSpot(rm, fr, 'bottom')) continue;
      const band = { x: fr.x, y: fr.y + fr.h, w: fr.w, h: B };
      const free = !rm.nodes.some(n => n.x !== undefined && ov(band, n, 4)) &&
        !rm.frames.some(g => g !== fr && !contains(g, fr) && !contains(fr, g) && ov(band, g, 4)) &&
        !rm.edges.some(r => r.pts && r.pts.some((q, i) => i && Math.abs(q.y - r.pts[i - 1].y) < 0.5 && ov(band, { x: Math.min(q.x, r.pts[i - 1].x), y: q.y, w: Math.abs(q.x - r.pts[i - 1].x), h: 0 }, 2)));
      if (!free) { ok = false; break; }
      fr.h += B;
      if (!titleSpot(rm, fr, 'bottom')) { ok = false; break; }
    }
    if (!ok) { list.forEach((fr, i) => { fr.h = was[i]; }); continue; }
    // the row's bottoms line up
    const bot = Math.max(...list.map(fr => fr.y + fr.h));
    for (const fr of list) {
      const band = { x: fr.x, y: fr.y + fr.h, w: fr.w, h: bot - fr.y - fr.h };
      if (band.h > 0.5 && !rm.nodes.some(n => n.x !== undefined && ov(band, n, 2))) fr.h = bot - fr.y;
      fr.titleEdge = 'bottom';
    }
  }
  for (const f of rm.frames) rm.height = Math.max(rm.height, f.y + f.h + 16);
}
export { alignTitleEdges };
