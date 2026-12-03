import { labelBox } from './labels.mjs';
import { titleClearTight } from './title-spots.mjs';
import { turnsAtBox } from './score.mjs';


// Where a zone's title goes: the first corner where it clears every node, link and label, then the first free
// place along the top edge, then the bottom edge, nearest the right. null when there is none.
/** @param {import('./types').Drawing} rm */
function slideOffTitle(rm, fr, tw) {
  const eq = (a, b) => Math.abs(a - b) < 0.5;
  const top = fr.y + 9, bot = fr.y + 23;          // the strip under the top edge where the title goes
  let moved = false;
  for (const r of rm.edges) {
    if (!r.pts || r.pts.length < 3 || r.merged || r.e.lifeline) continue;
    for (const atEnd of [true, false]) {
      const q = r.pts, n = q.length;
      const [i0, i1, i2] = atEnd ? [n - 3, n - 2, n - 1] : [2, 1, 0];      // i2 on the node, i1 where it turns down
      const P = q[i0], A = q[i1], E = q[i2];
      if (!eq(A.x, E.x) || !eq(P.y, A.y) || Math.min(A.y, E.y) > top || Math.max(A.y, E.y) < bot || A.x <= fr.x || A.x >= fr.x + fr.w) continue;
      const node = rm.nodes.find(m => m.x !== undefined && m.id === (atEnd ? r.e.b : r.e.a));
      if (!node || node.cols || node.span || !(node.x >= fr.x && node.x + node.w <= fr.x + fr.w) || !(E.y <= node.y + 1 || E.y >= node.y + node.h - 1)) continue;
      // places along the node's side, nearest first, where the title fits right or left of the link
      const fits = x => x <= fr.x + fr.w - 12 - tw - 8 || x >= fr.x + 12 + tw + 8;
      const xs = [];
      for (let x = node.x + 10; x <= node.x + node.w - 10; x += 4) if (fits(x)) xs.push(x);
      xs.sort((u, v) => Math.abs(u - A.x) - Math.abs(v - A.x));
      const others = rm.edges.filter(o => o !== r && o.pts);
      const ok = x => {
        const lo = Math.min(A.y, E.y), hi = Math.max(A.y, E.y), l2 = Math.min(P.x, x), h2 = Math.max(P.x, x);
        if (rm.nodes.some(m => m.x !== undefined && m !== node && m.x - 6 < x && x < m.x + m.w + 6 && m.y < hi && lo < m.y + m.h)) return false;
        if (rm.nodes.some(m => m.x !== undefined && m !== node && m.x < h2 && l2 < m.x + m.w && m.y - 6 < A.y && A.y < m.y + m.h + 6)) return false;
        // not along a zone's border (closer than 8px reads as part of it)
        if (rm.frames.some(f => [f.x, f.x + f.w].some(v => Math.abs(v - x) < 9) && f.y < hi && lo < f.y + f.h)) return false;
        // no other link's upright stretch within 10px, nor its end on the node's side within 10px
        return !others.some(o => o.pts.some((p, k) => k && eq(o.pts[k - 1].x, p.x) && Math.abs(p.x - x) < 10 && Math.min(p.y, o.pts[k - 1].y) < hi && lo < Math.max(p.y, o.pts[k - 1].y)));
      };
      // the link's label, when it stands beside the moving stretch, moves with it: to a place no other link crosses
      // and no box covers
      const labMoves = r.lab && r.e.lab && Math.abs(r.lab.y + r.e.lab.h / 2 - (A.y + E.y) / 2) < Math.abs(A.y - E.y) / 2 + 2 && r.lab.anchor !== 'middle';
      const labClear = x => {
        if (!labMoves) return true;
        const lx = r.lab.x + x - (r.lab.anchor === 'start' ? r.lab.x - 6 : r.lab.x + 6), w = r.e.lab.w, h = r.e.lab.h;
        const b = { x: r.lab.anchor === 'end' ? lx - w : lx, y: r.lab.y, w, h };
        const hitB = (a, q) => Math.min(a.x, q.x) < b.x + b.w && b.x < Math.max(a.x, q.x) && Math.min(a.y, q.y) < b.y + b.h && b.y < Math.max(a.y, q.y);
        return !others.some(o => o.pts.some((q, k) => k && hitB(o.pts[k - 1], q))) && !rm.nodes.some(m => m.x !== undefined && b.x < m.x + m.w && m.x < b.x + b.w && b.y < m.y + m.h && m.y < b.y + b.h);
      };
      // (nor so that the link turns right against a box, at either end, nor runs across another link's label)
      const noTurn = x => { const c = q.map(p => ({ ...p })); c[i1].x = x; c[i2].x = x; return !turnsAtBox(rm, r, c) || turnsAtBox(rm, r, q); };
      const boxesOf = others.filter(o => o.lab && o.e.lab).map(o => labelBox(o));
      const noLabel = x => {
        const segs = [[P, { x, y: A.y }], [{ x, y: A.y }, { x, y: E.y }]];
        return !boxesOf.some(b => segs.some(([u, w]) => Math.min(u.x, w.x) < b.x + b.w && b.x < Math.max(u.x, w.x) && Math.min(u.y, w.y) < b.y + b.h && b.y < Math.max(u.y, w.y)));
      };
      const x = xs.find(x => ok(x) && labClear(x) && noTurn(x) && noLabel(x));
      if (x === undefined) continue;
      if (labMoves) r.lab.x += x - (r.lab.anchor === 'start' ? r.lab.x - 6 : r.lab.x + 6);
      A.x = x; E.x = x;
      moved = true;
    }
  }
  return moved;
}

// a zone's four title corners, in the order they are tried: top right, top left, bottom right, bottom left
const TITLE_CORNERS = ['tr', 'tl', 'br', 'bl'];
const cornerSpots = fr => [
  { x: fr.x + fr.w - 12, y: fr.y + 20, a: 'end' }, { x: fr.x + 12, y: fr.y + 20, a: 'start' },
  { x: fr.x + fr.w - 12, y: fr.y + fr.h - 10, a: 'end' }, { x: fr.x + 12, y: fr.y + fr.h - 10, a: 'start' },
];
// a title at sp covers no node, label or link, and keeps room round it (the owner: a title squeezed against a box or a
// line reads badly): 8px from boxes and links, 6px from labels, 14px from a box standing on a zone border (a bridge,
// which takes the band round that border)
/** @param {import('./types').Drawing} rm */
function titleClear(rm, fr, sp, tw = fr.titleFit || fr.f.titleW || fr.f.title.length * 6.5, tight = false) {
  const x0 = sp.a === 'end' ? sp.x - tw : sp.x, y0 = sp.y - 11, H = 14;
  // tight: only clear, with no room round it (when no place has room, a tight one beats one across a link)
  if (tight) return titleClearTight(rm, sp, tw);
  const near = (x, y, w, h, m) => x < x0 + tw + m && x0 - m < x + w && y < y0 + H + m && y0 - m < y + h;
  const onLabel = rm.edges.some(r => r.lab && r.e.lab && (() => {
    const b = labelBox(r);
    return near(b.x, b.y, b.w, b.h, 6);
  })());
  return !onLabel && !rm.nodes.some(n => n.x !== undefined && near(n.x, n.y, n.w, n.h, (n.tags || []).includes('bridge') ? 14 : 8)) &&
    !rm.edges.some(r => r.pts && !r.e.lifeline && r.pts.some((q, i) => {
      if (!i) return false;
      const a = r.pts[i - 1];
      return near(Math.min(a.x, q.x), Math.min(a.y, q.y), Math.abs(a.x - q.x), Math.abs(a.y - q.y), 8);
    }));
}
export { TITLE_CORNERS, cornerSpots, slideOffTitle, titleClear };
