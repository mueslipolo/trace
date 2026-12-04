import { followZones, zoneRects } from '../zones.mjs';
import { TITLE_CORNERS, cornerSpots, titleClear } from '../title-room.mjs';
import { canGrowForTurn, growForTurn, turnedSpot } from '../title-spots.mjs';


// Zone titles placed alike at each level of nesting (the owner): the zones at one depth (the top-level ones, the ones
// one level in, ...) all take the same orientation and the same place, each depth on its own. Level, in the first
// corner with room in every zone of that depth; else turned, up the first side (left, then right) where every one
// has room, a zone too short for its turned title growing taller where that room is free; else the way that suits
// the most zones, the others taking their best place in that orientation, and a zone with no place at all in it
// the other orientation when that gives it one
/** @param {import('../types').Drawing} rm */
function sameTitleCorners(rm) {
  const zonesBefore = zoneRects(rm);
  const list = rm.frames.filter(f => f.f.title && !f.lane);
  for (const f of list) { delete f.titleCorner; delete f.titleSide; delete f.titleTurn; delete f.titleLevel; delete f.titleEdge; }
  const inside = (g, f) => g !== f && g.x <= f.x + 0.5 && g.y <= f.y + 0.5 && g.x + g.w >= f.x + f.w - 0.5 && g.y + g.h >= f.y + f.h - 0.5;
  const depth = f => rm.frames.filter(g => inside(g, f)).length;
  const levels = new Map();
  for (const f of list) { const d = depth(f); if (!levels.has(d)) levels.set(d, []); levels.get(d).push(f); }
  const fits = (f, k) => titleClear(rm, f, cornerSpots(f)[k]);
  for (const zs of levels.values()) {
    const k = [0, 1, 2, 3].find(k => zs.every(f => fits(f, k)));
    if (k !== undefined) { for (const f of zs) { f.titleCorner = TITLE_CORNERS[k]; f.titleLevel = true; } continue; }
    const side = ['left', 'right'].find(sd => zs.every(f => turnedSpot(rm, f, [sd]) || canGrowForTurn(rm, f, sd)));
    if (side) {
      for (const f of zs) { if (!turnedSpot(rm, f, [side])) growForTurn(rm, f, side); f.titleTurn = side; }
      continue;
    }
    // no one place fits every zone: the same orientation still, each zone in its own place where the shared one
    // has no room (the corner most of them have room in, else the side). Level when every zone has a corner with
    // room; else turned when every zone can turn up one side or the other; else the way more zones have room in
    const counts = [0, 1, 2, 3].map(k => zs.filter(f => fits(f, k)).length);
    const best = counts.indexOf(Math.max(...counts));
    const level = zs.filter(f => [0, 1, 2, 3].some(k => fits(f, k))).length;
    const sideOf = f => ['left', 'right'].find(sd => turnedSpot(rm, f, [sd])) || ['left', 'right'].find(sd => canGrowForTurn(rm, f, sd));
    const turned = zs.filter(sideOf).length;
    if (level < zs.length && turned > level) {
      const nL = zs.filter(f => turnedSpot(rm, f, ['left']) || canGrowForTurn(rm, f, 'left')).length;
      const main = nL * 2 >= zs.length ? 'left' : 'right', other = main === 'left' ? 'right' : 'left';
      for (const f of zs) {
        const sd = turnedSpot(rm, f, [main]) ? main : turnedSpot(rm, f, [other]) ? other : canGrowForTurn(rm, f, main) ? main : canGrowForTurn(rm, f, other) ? other : null;
        // a zone with no room for its title turned stays level when a corner has room (a title with no place
        // reads worse than one standing apart)
        if (!sd) { const c = [0, 1, 2, 3].find(k => fits(f, k)); if (c !== undefined) { f.titleCorner = TITLE_CORNERS[c]; f.titleLevel = true; continue; } }
        if (sd && !turnedSpot(rm, f, [sd])) growForTurn(rm, f, sd);
        f.titleTurn = sd || main;
      }
    } else for (const f of zs) {
      // likewise, a zone with no corner with room turns when it can
      const sd = ![0, 1, 2, 3].some(k => fits(f, k)) && sideOf(f);
      if (sd) { if (!turnedSpot(rm, f, [sd])) growForTurn(rm, f, sd); f.titleTurn = sd; continue; }
      f.titleCorner = TITLE_CORNERS[best]; f.titleLevel = true;
    }
  }
  // (a link that ends on a zone itself goes to its new border)
  followZones(rm, zonesBefore);
}
export { sameTitleCorners };
