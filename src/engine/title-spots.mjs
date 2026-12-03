import { labelBox } from './labels.mjs';
import { TITLE_CORNERS, cornerSpots, titleClear } from './title-room.mjs';


// a zone too short for its title turned up its side grows taller: by a band below it (else above) where no box, other
// zone or level stretch of a link is, the zones round it growing with it; true when its title then turns there
/** @param {import('./types').Drawing} rm */
function canGrowForTurn(rm, fr, side) { return growForTurn(rm, fr, side, true); }
/** @param {import('./types').Drawing} rm */
function growForTurn(rm, fr, side, dry = false) {
  const tw = fr.f.titleW || fr.f.title.length * 6.5;
  const need = Math.ceil(tw + 22 - fr.h);
  if (need <= 0 || need > 60) return false;
  const inside = (g, f) => g !== f && g.x <= f.x + 0.5 && g.y <= f.y + 0.5 && g.x + g.w >= f.x + f.w - 0.5 && g.y + g.h >= f.y + f.h - 0.5;
  const ov = (a, b, m) => a.x < b.x + b.w + m && b.x - m < a.x + a.w && a.y < b.y + b.h + m && b.y - m < a.y + a.h;
  const anc = rm.frames.filter(g => inside(g, fr));
  for (const below of [true, false]) {
    const band = { x: fr.x, y: below ? fr.y + fr.h : fr.y - need, w: fr.w, h: need };
    if (band.y < 0) continue;
    const free = !rm.nodes.some(n => n.x !== undefined && ov(band, n, 4)) &&
      !rm.frames.some(g => g !== fr && !anc.includes(g) && !inside(fr, g) && ov(band, g, 4)) &&
      !rm.edges.some(r => r.pts && r.pts.some((q, i) => i && Math.abs(q.y - r.pts[i - 1].y) < 0.5 &&
        ov(band, { x: Math.min(q.x, r.pts[i - 1].x), y: q.y, w: Math.abs(q.x - r.pts[i - 1].x), h: 0 }, 2)));
    if (!free) continue;
    // the zones round it keep 10px round it, growing where they must, into free room only
    const was = [fr, ...anc].map(g => [g.x, g.y, g.w, g.h]);
    if (!below) fr.y -= need;
    fr.h += need;
    let ok = true;
    for (const g of anc) {
      const y = Math.min(g.y, fr.y - 10), y2 = Math.max(g.y + g.h, fr.y + fr.h + 10);
      if (y < g.y - 0.5 || y2 > g.y + g.h + 0.5) {
        const grown = { x: g.x, y, w: g.w, h: y2 - y };
        if (rm.frames.some(o => o !== g && !anc.includes(o) && !inside(g, o) && o !== fr && ov(grown, o, 4))) { ok = false; break; }
        g.y = y; g.h = y2 - y;
      }
    }
    const turns = ok && !!turnedSpot(rm, fr, [side]);
    if (dry || !turns) [fr, ...anc].forEach((g, i) => { [g.x, g.y, g.w, g.h] = was[i]; });
    if (turns) {
      if (!dry) for (const g of [fr, ...anc]) rm.height = Math.max(rm.height, g.y + g.h + 16);
      return true;
    }
  }
  return false;
}

/** @param {import('./types').Drawing} rm */
function titleClearTight(rm, sp, tw) {
  const x0 = sp.a === 'end' ? sp.x - tw : sp.x, y0 = sp.y - 11;
  const onLabel = rm.edges.some(r => r.lab && r.e.lab && (() => {
    const b = labelBox(r);
    return b.x < x0 + tw + 4 && x0 - 4 < b.x + b.w && b.y < y0 + 14 && y0 < b.y + b.h;
  })());
  return !onLabel && !rm.nodes.some(n => n.x < x0 + tw + 4 && x0 - 4 < n.x + n.w && n.y < y0 + 14 && y0 < n.y + n.h) &&
    !rm.edges.some(r => r.pts && !r.e.lifeline && r.pts.some((q, i) => {
      if (!i) return false;
      const a = r.pts[i - 1];
      return Math.min(a.x, q.x) < x0 + tw + 4 && x0 - 4 < Math.max(a.x, q.x) && Math.min(a.y, q.y) < y0 + 14 && y0 < Math.max(a.y, q.y);
    }));
}

/** @param {import('./types').Drawing} rm */
function titleSpot(rm, fr, edge, tightOnly, turn) {
  // A zone's title stands in a corner or turned up a side, never in between: a title along an edge with a link
  // between it and the border reads as that link's label (the owner). The first corner with room round it (edge
  // 'top' or 'bottom' keeps to that edge), the corner the zones touching this one share first (titleCorner), a side
  // they share (titleSide) keeping to its two corners; then the title turned up a side; then a tight corner (clear,
  // with no room), with nothing between it and the borders of its corner
  const tw = fr.titleFit || fr.f.titleW || fr.f.title.length * 6.5;
  let spots = cornerSpots(fr);
  if (fr.titleBottom) spots.push(...spots.splice(0, 2));
  if (fr.titleLeft) spots.unshift({ x: fr.x + 10, y: fr.y + 17, a: 'start' });
  // the diagram's corner first, then the corner on the same side, then the one on the same edge, then the last
  if (fr.titleCorner) { const all = cornerSpots(fr), i = TITLE_CORNERS.indexOf(fr.titleCorner); spots = [i, i ^ 2, i ^ 1, i ^ 3].map(j => all[j]); }
  if (edge) spots = spots.filter(sp => edge === 'top' ? sp.y < fr.y + fr.h / 2 : sp.y > fr.y + fr.h / 2);
  const half = sp => { if (!fr.titleSide) return true; const cx = sp.a === 'end' ? sp.x - tw / 2 : sp.x + tw / 2; return fr.titleSide === 'right' ? cx >= fr.x + fr.w / 2 : cx <= fr.x + fr.w / 2; };
  // nothing between the title and the two borders of its corner
  const tucked = sp => {
    const x0 = sp.a === 'end' ? sp.x - tw : sp.x, y0 = sp.y - 11;
    const R = { x: sp.a === 'end' ? x0 : fr.x, y: sp.y < fr.y + fr.h / 2 ? fr.y : y0, x2: sp.a === 'end' ? fr.x + fr.w : x0 + tw, y2: sp.y < fr.y + fr.h / 2 ? y0 + 14 : fr.y + fr.h };
    return !rm.edges.some(r => r.pts && !r.e.lifeline && r.pts.some((q, i) => {
      if (!i) return false;
      const a = r.pts[i - 1];
      return Math.min(a.x, q.x) < R.x2 && R.x < Math.max(a.x, q.x) && Math.min(a.y, q.y) < R.y2 && R.y < Math.max(a.y, q.y);
    }));
  };
  // the titles at this depth turned (sameTitleCorners): this one too, where it has room, else where it fits best
  if (fr.titleTurn && !edge && turn !== false) return turnedSpot(rm, fr, [fr.titleTurn]) || (tightOnly === false ? null : turnedSpot(rm, fr, [fr.titleTurn], true));
  for (const tight of tightOnly === false ? [false] : [false, true]) {
    const clear = sp => titleClear(rm, fr, sp, tw, tight) && (!tight || tucked(sp));
    let sp = spots.find(q => half(q) && clear(q));
    if (sp) return sp;
    if (!tight && !edge && turn !== false && !fr.titleLevel) { sp = turnedSpot(rm, fr); if (sp) return sp; }
    if (fr.titleSide) { sp = spots.find(clear); if (sp) return sp; }
  }
  return null;
}

// A title turned to read up a zone's side, in the strip between its border and its boxes, where a box standing on
// the border between two stacked zones (a firewall) never reaches: centred in the longest stretch of that side that
// no box, link, label or other zone comes near, as high as it is clear. Left side first (the right when the touching
// zones share it); a logo turns with its title. A place { x, y, a: 'up' }: the text's baseline at x, its middle at y.
/** @param {import('./types').Drawing} rm */
function turnedSpot(rm, fr, only, loose = false) {
  const tw = fr.f.titleW || fr.f.title.length * 6.5;
  if (tw + 20 > fr.h && !loose) return null;
  const contains = (g, f) => g.x <= f.x + 0.5 && g.y <= f.y + 0.5 && g.x + g.w >= f.x + f.w - 0.5 && g.y + g.h >= f.y + f.h - 0.5;
  const anc = rm.frames.filter(g => g !== fr && contains(g, fr));
  const sides = only || (fr.titleSide === 'right' ? ['right', 'left'] : ['left', 'right']);
  for (const side of sides) {
    const x = side === 'left' ? fr.x + 12 : fr.x + fr.w - 6;
    const bx = x - 9, bw = 11.5;                 // the turned glyphs, ascenders to the left of the baseline
    const clear = y => {
      const by = y - tw / 2, bh = tw;
      const near = (X, Y, W, H, mx, my) => X < bx + bw + mx && bx - mx < X + W && Y < by + bh + my && by - my < Y + H;
      if (rm.nodes.some(n => n.x !== undefined && near(n.x, n.y, n.w, n.h, 3, (n.tags || []).includes('bridge') ? 14 : 8))) return false;
      if (rm.frames.some(g => g !== fr && !anc.includes(g) && near(g.x, g.y, g.w, g.h, 3, 8))) return false;
      if (rm.edges.some(r => r.lab && r.e.lab && (() => {
        const b = labelBox(r);
        return near(b.x, b.y, b.w, b.h, 4, 6);
      })())) return false;
      return !rm.edges.some(r => r.pts && !r.e.lifeline && r.pts.some((q, i) => {
        if (!i) return false;
        const a = r.pts[i - 1];
        return near(Math.min(a.x, q.x), Math.min(a.y, q.y), Math.abs(a.x - q.x), Math.abs(a.y - q.y), 3, 8);
      }));
    };
    // as high up the side as it is clear, so the turned titles of a diagram line up as corner titles do
    for (let y = fr.y + 10 + tw / 2; y <= fr.y + fr.h - 10 - tw / 2 + 0.01; y += 3) if (clear(y)) return { x, y, a: 'up' };
    // loose: no place has room, the title still turned (its depth's titles are): the top of the side
    if (loose) return { x: side === 'left' ? fr.x + 12 : fr.x + fr.w - 6, y: fr.y + (tw + 20 > fr.h ? fr.h / 2 : 10 + tw / 2), a: 'up' };
  }
  return null;
}

// a title box over a node hides its words: the last resort for a zone title still keeps off every node
/** @param {import('./types').Drawing} rm */
function titleOnNode(rm, fr, sp) {
  const tw = fr.titleFit || fr.f.titleW || fr.f.title.length * 6.5;
  const x0 = sp.a === 'end' ? sp.x - tw : sp.x, y0 = sp.y - 13;
  return rm.nodes.some(n => n.x !== undefined && n.x < x0 + tw + 4 && x0 - 4 < n.x + n.w && n.y < y0 + 17 && y0 < n.y + n.h);
}
export { canGrowForTurn, growForTurn, titleClearTight, titleOnNode, titleSpot, turnedSpot };
