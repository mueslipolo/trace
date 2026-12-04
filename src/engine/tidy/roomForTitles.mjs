import { labelBox } from '../labels.mjs';
import { slideOffTitle } from '../title-room.mjs';
import { titleSpot } from '../title-spots.mjs';


// (zones written the same size grow together: their partners take the same band)
// A zone whose title has no free place (a narrow zone with a link through its middle) grows, when the room it
// grows into is empty (no node, no other zone, no label, no link running along it): by a title band below its
// contents, else above them, else wide enough to hold the title beside the links that cross its top, to the right
// or to the left. The zones round it grow with it where they would no longer hold it.
/** @param {import('../types').Drawing} rm */
function roomForTitles(rm) {
  const B = 18;
  const contains = (g, f) => g !== f && g.x <= f.x + 0.5 && g.y <= f.y + 0.5 && g.x + g.w >= f.x + f.w - 0.5 && g.y + g.h >= f.y + f.h - 0.5;
  const ov = (a, b, m) => a.x < b.x + b.w + m && b.x - m < a.x + a.w && a.y < b.y + b.h + m && b.y - m < a.y + a.h;
  const labBox = r => labelBox(r);
  for (const fr of rm.frames) {
    if (!fr.f.title || fr.lane || titleSpot(rm, fr, null, undefined, false)) continue;
    const tw = fr.titleFit || fr.f.titleW || fr.f.title.length * 6.5;
    // first, a link that drops through the title's strip onto a node in this zone slides along that node's side, far
    // enough that the title fits beside it (its stretch before keeps its height: only where it turns down moves)
    if (slideOffTitle(rm, fr, tw) && titleSpot(rm, fr, null, undefined, false)) continue;
    // the links crossing the strip under the top edge, where the title would go
    const xs = rm.edges.filter(r => r.pts && !r.e.lifeline).flatMap(r => r.pts.flatMap((q, i) => {
      if (!i) return [];
      const a = r.pts[i - 1];
      return Math.abs(a.x - q.x) < 0.5 && Math.min(a.y, q.y) < fr.y + 23 && fr.y + 9 < Math.max(a.y, q.y) && a.x > fr.x && a.x < fr.x + fr.w ? [a.x] : [];
    }));
    const wR = xs.length ? Math.max(...xs) + 6 + tw + 12 - (fr.x + fr.w) : 0;
    const wL = xs.length ? fr.x - (Math.min(...xs) - 6 - tw - 12) : 0;
    const tries = [
      { band: { x: fr.x, y: fr.y + fr.h, w: fr.w, h: B }, horiz: true },
      { band: { x: fr.x, y: fr.y - B, w: fr.w, h: B }, horiz: true },
      ...(wR > 0 && wR < tw + 24 ? [{ band: { x: fr.x + fr.w, y: fr.y, w: wR, h: fr.h }, horiz: false }] : []),
      ...(wL > 0 && wL < tw + 24 && fr.x - wL >= 8 ? [{ band: { x: fr.x - wL, y: fr.y, w: wL, h: fr.h }, horiz: false }] : []),
    ];
    for (const { band, horiz } of tries) {
      if (band.y < 0) continue;
      const anc = rm.frames.filter(g => contains(g, fr));
      const free = !rm.nodes.some(n => n.x !== undefined && ov(band, n, 4)) &&
        !rm.frames.some(g => g !== fr && !anc.includes(g) && !contains(fr, g) && ov(band, g, 4)) &&
        !rm.edges.some(r => r.lab && r.e.lab && ov(band, labBox(r), 2)) &&
        !rm.edges.some(r => r.pts && r.pts.some((q, i) => {
          if (!i) return false;
          const a = r.pts[i - 1];
          if (horiz ? Math.abs(q.y - a.y) >= 0.5 : Math.abs(q.x - a.x) >= 0.5) return false;   // a link crossing the band is fine
          return ov(band, { x: Math.min(q.x, a.x), y: Math.min(q.y, a.y), w: Math.abs(q.x - a.x), h: Math.abs(q.y - a.y) }, 2);
        }));
      if (!free) continue;
      const R = { x: Math.min(fr.x, band.x), y: Math.min(fr.y, band.y), x2: Math.max(fr.x + fr.w, band.x + band.w), y2: Math.max(fr.y + fr.h, band.y + band.h) };
      // zones written the same size as this one grow by as much, or this one does not grow
      const grow = { w: R.x2 - R.x - fr.w, h: R.y2 - R.y - fr.h };
      const partners = [];
      for (const ss of (rm.model && rm.model.sameSize) || []) {
        if (ss.kind !== 'frame' || !ss.ids.includes(fr.f.id) || grow[ss.axis] < 0.5) continue;
        for (const id of ss.ids) { const g = rm.frames.find(o => o.f.id === id); if (g && g !== fr && !partners.some(q => q.g === g)) partners.push({ g, axis: ss.axis }); }
      }
      const plans = partners.map(({ g, axis }) => {
        const A = axis === 'w' ? 'x' : 'y', d = grow[axis];
        const ancG = rm.frames.filter(o => contains(o, g));
        for (const pos of [g[A] - d / 2, g[A], g[A] - d]) {
          const c = { ...g, [A]: pos, [axis]: g[axis] + d };
          if (c.x < 8 || c.y < 0) continue;
          if (ancG.some(o => !(c.x >= o.x + 10 && c.y >= o.y + 10 && c.x + c.w <= o.x + o.w - 10 && c.y + c.h <= o.y + o.h - 10))) continue;
          if (rm.frames.some(o => o !== g && o !== fr && !ancG.includes(o) && !contains(g, o) && ov(c, o, 10))) continue;
          if (ov(c, R.x !== undefined ? { x: R.x, y: R.y, w: R.x2 - R.x, h: R.y2 - R.y } : fr, 10)) continue;
          if (rm.nodes.some(n => n.x !== undefined && !contains(g, { x: n.x, y: n.y, w: n.w, h: n.h }) && ov(c, n, 4))) continue;
          return { g, A, axis, pos, size: g[axis] + d };
        }
        return null;
      });
      if (plans.some(q => !q)) continue;
      const all = [fr, ...anc, ...partners.map(q => q.g)], was = all.map(g => [g.x, g.y, g.w, g.h]);
      fr.x = R.x; fr.y = R.y; fr.w = R.x2 - R.x; fr.h = R.y2 - R.y;
      for (const q of plans) { q.g[q.A] = q.pos; q.g[q.axis] = q.size; }
      for (const g of anc) {
        const x = Math.min(g.x, fr.x - 10), y = Math.min(g.y, fr.y - 10);
        const x2 = Math.max(g.x + g.w, fr.x + fr.w + 10), y2 = Math.max(g.y + g.h, fr.y + fr.h + 10);
        g.x = x; g.y = y; g.w = x2 - x; g.h = y2 - y;
      }
      if (titleSpot(rm, fr, null, undefined, false)) break;
      all.forEach((g, i) => { [g.x, g.y, g.w, g.h] = was[i]; });
    }
  }
  for (const f of rm.frames) { rm.width = Math.max(rm.width, f.x + f.w + 16); rm.height = Math.max(rm.height, f.y + f.h + 16); }
}
export { roomForTitles };
