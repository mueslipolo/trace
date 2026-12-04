import { labelBox, onOwnLink } from './labels.mjs';
import { isReference } from './zones.mjs';
import { anyCross, simplifyPts } from './geometry.mjs';
import { uncoveredPieces } from './draw.mjs';
import { titleSpot } from './title-spots.mjs';


// Placement the author asked for: rows or columns, align, equal sizes, rails, a reversed link, a node spanning or
// bridging, a side zone, a hierarchy, a direction. The drawing is then tuned for its direction, and the direction
// is the author's.
function placementHinted(model) {
  if (model.directionSet || model.tree || model.mode !== 'flow') return true;
  // links to table rows reach the rows from the side, so a data model flows right (going down they would all reach
  // the table's top edge)
  if (model.edges.some(e => e.aCol || e.bCol)) return true;
  if (model.swim) return true;   // lanes, one per actor
  if (model.groups.length || model.aligns.length || model.sameSize.length || model.rails.size) return true;
  if ((function lane(c) { return (c.items || []).some(i => i.type === 'lane' || lane(i)); })(model.root)) return true;   // a row or column of zones
  if (model.edges.some(e => e.start && !e.end)) return true;
  for (const n of model.nodes.values()) if ((n.tags || []).some(t => t === 'span' || t === 'bridge')) return true;
  for (const f of model.frames.values()) if ((f.tags || []).some(t => ['side', 'span', 'top', 'bottom', 'left', 'right'].includes(t))) return true;
  return false;
}

// a link's label box crossed by a link (its own too: a label lying on its own line cannot be read), over a box or
// across a zone's border
/** @param {import('./types').Drawing} rm */
function labelBlocked(rm, r) {
  if (!r.lab || !r.e.lab) return false;
  const lb = labelBox(r), b = { x: lb.x + 1, y: lb.y + 1, w: lb.w - 2, h: lb.h - 2 };
  const hit = (a, p) => Math.min(a.x, p.x) < b.x + b.w && b.x < Math.max(a.x, p.x) && Math.min(a.y, p.y) < b.y + b.h && b.y < Math.max(a.y, p.y);
  return rm.edges.some(o => o.pts && !(o === r && onOwnLink(r)) && o.pts.some((p, i) => i && hit(o.pts[i - 1], p)))
    || rm.nodes.some(n => n.x !== undefined && b.x < n.x + n.w && n.x < b.x + b.w && b.y < n.y + n.h && n.y < b.y + b.h)
    // across a zone's border it belongs to neither side
    || rm.frames.some(f => (b.y < f.y + f.h && f.y < b.y + b.h && [f.x, f.x + f.w].some(v => b.x + 1 < v && v < b.x + b.w - 1))
      || (b.x < f.x + f.w && f.x < b.x + b.w && [f.y, f.y + f.h].some(v => b.y + 1 < v && v < b.y + b.h - 1)));
}

// What makes a finished drawing hard to read, in one number (lower is better): link crossings, bends, links
// through a box, labels crossed by a link, links across half the page, two links on one point of a box, zone titles
// with no clean place, disorder (boxes on many edge lines, uneven gaps between them), and a page
// shape far from a screen or a sheet (wider than 3:1 or taller than 1:1.25). The engine compares its own candidates with it (the direction today).
// The rules a drawing keeps, whatever moved it: no two boxes on top of each other, no zone over a box not its own, no
// two zones that are not nested on top of each other, no link through a box that is not one of its ends, every
// stretch of a link horizontal or vertical. A count of each (the same tests as test/layout.test.js).
// How many stretches of links run along a zone border, closer than 8px for more than 12px, in the middle of their links
// (the first and last stretch stay on their boxes): a link there reads as part of the border
/** @param {import('./types').Drawing} rm */
function alongBorders(rm) {
  let n = 0;
  for (const r of rm.edges) {
    if (!r.pts || r.e.rail || r.e.lifeline || r.e.divider) continue;
    const q = simplifyPts(r.pts);
    for (let k = 1; k < q.length - 2; k++) {
      const a = q[k], b = q[k + 1];
      for (const f of rm.frames) {
        if (Math.abs(a.y - b.y) < 0.5) { const ov = Math.min(Math.max(a.x, b.x), f.x + f.w) - Math.max(Math.min(a.x, b.x), f.x); if (ov > 12 && [f.y, f.y + f.h].some(v => Math.abs(a.y - v) < 8)) n++; }
        else if (Math.abs(a.x - b.x) < 0.5) { const ov = Math.min(Math.max(a.y, b.y), f.y + f.h) - Math.max(Math.min(a.y, b.y), f.y); if (ov > 12 && [f.x, f.x + f.w].some(v => Math.abs(a.x - v) < 8)) n++; }
      }
    }
  }
  return n;
}
// Whether link r, drawn along pts, turns right against its box: its first or last stretch under 10px reads as touching
// it. A table, a span box and a junction place their links themselves, and the branches of a bus start on its line
/** @param {import('./types').Drawing} rm */
function turnsAtBox(rm, r, pts) {
  if (!pts || r.bez || r.merged || r.e.a === r.e.b || r.e.rail || r.e.lifeline || r.e.divider) return false;
  const q = simplifyPts(pts), L = q.length, len = (u, v) => Math.abs(u.x - v.x) + Math.abs(u.y - v.y);
  if (L < 3) return false;
  const fixed = id => { const n = rm.nodes.find(m => m.id === id && m.x !== undefined); return !n || n.cols || n.span || n.kind === 'junction'; };
  // (10px exactly is far enough: a step placed 10px out can come to 9.99999 in floating point)
  return (len(q[0], q[1]) < 10 - 1e-6 && !fixed(r.e.a)) || (len(q[L - 2], q[L - 1]) < 10 - 1e-6 && !fixed(r.e.b));
}
/** @param {import('./types').Drawing} rm */
function drawingFaults(rm) {
  const out = { boxes: 0, zoneOverBox: 0, zones: 0, through: 0, slanted: 0, hug: 0 };
  const ov = (a, b, m) => a.x < b.x + b.w - m && b.x < a.x + a.w - m && a.y < b.y + b.h - m && b.y < a.y + a.h - m;
  const owns = (f, n) => { for (let p = n.parent; p; p = p.parent) if (p === f) return true; return false; };
  const within = (a, b) => { for (let p = a; p; p = p.parent) if (p === b) return true; return false; };
  const ns = rm.nodes.filter(n => n.x !== undefined);
  for (let i = 0; i < ns.length; i++) for (let j = i + 1; j < ns.length; j++) if (ov(ns[i], ns[j], 1)) out.boxes++;
  if (!rm.model || rm.model.mode !== 'sequence') {
    for (const f of rm.frames) for (const n of ns) if (!owns(f.f, n) && !(n.tags || []).includes('bridge') && ov(f, n, 1)) out.zoneOverBox++;
    for (let i = 0; i < rm.frames.length; i++) for (let j = i + 1; j < rm.frames.length; j++) {
      const a = rm.frames[i], b = rm.frames[j];
      if (!within(a.f, b.f) && !within(b.f, a.f) && Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 2 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 2) out.zones++;
    }
  }
  for (const r of rm.edges) {
    if (!r.pts || r.e.rail || r.e.lifeline || r.e.divider) continue;
    for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1], b = r.pts[i];
      if (!r.bez && !(Math.abs(a.x - b.x) < 0.5 || Math.abs(a.y - b.y) < 0.5)) out.slanted++;
      for (const n of ns) if (n.id !== r.e.a && n.id !== r.e.b && Math.min(a.x, b.x) < n.x + n.w - 1 && n.x + 1 < Math.max(a.x, b.x) && Math.min(a.y, b.y) < n.y + n.h - 1 && n.y + 1 < Math.max(a.y, b.y)) out.through++;
    }
    if (turnsAtBox(rm, r, r.pts)) out.hug++;
  }
  return out;
}
// What a tidy-up step may change, kept to put back: boxes (the model's), zones, links and their labels, buses, the
// drawing's size, the rails
const FRAME_KEYS = ['x', 'y', 'w', 'h', 'titleCorner', 'titleSide', 'titleTurn', 'titleLevel', 'titleEdge', 'titleFit', 'titleBottom', 'titleLeft'];
/**
 * @param {import('./types').Drawing} rm
 * @param {import('./types').Model} model
 */
function snapshotDrawing(rm, model) {
  return {
    rm, width: rm.width, height: rm.height, joins: rm.joins && rm.joins.map(p => ({ ...p })),
    nodes: rm.nodes.map(n => [n, n.x, n.y, n.w, n.h]),
    groups: ((model && model.groups) || []).map(g => [g, g.x, g.y, g.w, g.h]),
    frames: rm.frames.map(f => [f, FRAME_KEYS.map(k => f[k])]),
    edges: rm.edges.map(r => [r, r.pts && r.pts.map(p => ({ ...p })), r.lab && { ...r.lab }, r.merged, r.mergeHub, r.mergeRep, r.endLabs, r.e.lab, r.bez && r.bez.map(p => ({ ...p }))]),
    edgeList: rm.edges.slice(),
    rails: (rm.rails || []).map(rl => [rl, rl.x, rl.y, rl.w, rl.h, rl.bus && rl.bus.map(p => ({ ...p })), rl.dots && rl.dots.map(p => ({ ...p }))]),
  };
}
function restoreDrawing(s) {
  const rm = s.rm;
  rm.width = s.width; rm.height = s.height; rm.joins = s.joins;
  for (const [n, x, y, w, h] of s.nodes) Object.assign(n, { x, y, w, h });
  for (const [g, x, y, w, h] of s.groups) Object.assign(g, { x, y, w, h });
  for (const [f, vals] of s.frames) FRAME_KEYS.forEach((k, i) => { if (vals[i] === undefined) delete f[k]; else f[k] = vals[i]; });
  rm.edges = s.edgeList;
  for (const [r, pts, lab, merged, hub, rep, endLabs, elab, bez] of s.edges) { Object.assign(r, { pts, lab, merged, mergeHub: hub, mergeRep: rep, endLabs }); r.e.lab = elab; if (bez) r.bez = bez; else delete r.bez; }
  for (const [rl, x, y, w, h, bus, dots] of s.rails) Object.assign(rl, { x, y, w, h, bus, dots });
}

// The drawing's cost: every fault adds to it, the lowest wins. Explained term by term in docs/how-scoring-works.md:
// a change here changes that page too
/** @param {import('./types').Drawing} rm */
function drawingCost(rm) {
  const E = rm.edges.filter(r => r.pts && r.pts.length > 1 && !r.e.rail && r.e.a !== r.e.b);
  const eq = (a, b) => Math.abs(a - b) < 0.5;
  const hit = (a, b, n, g) => Math.min(a.x, b.x) < n.x + n.w + g && n.x - g < Math.max(a.x, b.x) && Math.min(a.y, b.y) < n.y + n.h + g && n.y - g < Math.max(a.y, b.y);
  let cost = 0;
  const longest = (rm.width + rm.height) / 2;
  // what is drawn: the links of one bus share stretches, drawn once (as the renderer does, uncoveredPieces), so a
  // shared bend, length or crossing is scored once, not once per link
  const busCov = new Map(), pieces = new Map();
  for (const r of E) {
    if (!r.merged) { pieces.set(r, [r.pts]); continue; }
    const key = r.mergeHub + '|' + !!r.e.dashed, cov = busCov.get(key);
    pieces.set(r, cov ? uncoveredPieces(r.pts, cov) : [r.pts]);
    busCov.set(key, (cov || []).concat(r.pts.slice(1).map((q, i) => [r.pts[i], q])));
  }
  const segsOf = r => pieces.get(r).flatMap(pc => pc.slice(1).map((q, i) => [pc[i], q]));
  // how much line is drawn: 1 for every 100px (a crossing, 3, is worth a 300px detour); less line reads calmer
  for (const r of E) for (const [a, b] of segsOf(r)) cost += (Math.abs(b.x - a.x) + Math.abs(b.y - a.y)) / 100;
  for (const r of E) {
    const S = segsOf(r);
    // (a curve has no bends: it is one smooth line)
    if (!r.bez) for (const pc of pieces.get(r)) cost += Math.max(0, pc.length - 2);
    // a link running across half the page and more (the return links of a strip folded into rows)
    if (S.reduce((t, [a, b]) => t + Math.abs(b.x - a.x) + Math.abs(b.y - a.y), 0) > longest) cost += 3;
    if (S.some(([a, b]) => rm.nodes.some(n => n.x !== undefined && n.id !== r.e.a && n.id !== r.e.b && hit(a, b, n, -1)))) cost += 10;
    // a stretch along a zone's border, where it reads as part of the border: two lines on top of each other, as dear
    // as two links on top of each other (below)
    for (const [a, b] of S) {
      for (const f of rm.frames) {
        if (eq(a.x, b.x) && Math.min(Math.max(a.y, b.y), f.y + f.h) - Math.max(Math.min(a.y, b.y), f.y) > 20 && (Math.abs(a.x - f.x) < 8 || Math.abs(a.x - f.x - f.w) < 8)) cost += 5;
        if (eq(a.y, b.y) && Math.min(Math.max(a.x, b.x), f.x + f.w) - Math.max(Math.min(a.x, b.x), f.x) > 20 && (Math.abs(a.y - f.y) < 8 || Math.abs(a.y - f.y - f.h) < 8)) cost += 5;
      }
    }
  }
  // two links leaving or entering one box at the same point read as one line (not the branches of a bus, nor a
  // table row's links meeting on purpose)
  /** @type {{ p: import('./types').Point, id: string, col?: string }[]} */
  const endsAt = [];
  for (const r of E) if (!r.merged) for (const [p, id] of /** @type {[import('./types').Point, string][]} */ ([[r.pts[0], r.e.a], [r.pts[r.pts.length - 1], r.e.b]])) endsAt.push({ p, id, col: id === r.e.a ? r.e.aCol : r.e.bCol });
  for (let i = 0; i < endsAt.length; i++) for (let j = i + 1; j < endsAt.length; j++) {
    const u = endsAt[i], v = endsAt[j];
    if (u.id === v.id && !u.col && !v.col && Math.abs(u.p.x - v.p.x) + Math.abs(u.p.y - v.p.y) < 4) cost += 5;
  }
  // two links on top of each other (not two branches of one bus)
  const OV = (a, b, c, d) => (eq(a.y, b.y) && eq(c.y, d.y) && Math.abs(a.y - c.y) < 8 && Math.min(Math.max(a.x, b.x), Math.max(c.x, d.x)) - Math.max(Math.min(a.x, b.x), Math.min(c.x, d.x)) > 8)
    || (eq(a.x, b.x) && eq(c.x, d.x) && Math.abs(a.x - c.x) < 8 && Math.min(Math.max(a.y, b.y), Math.max(c.y, d.y)) - Math.max(Math.min(a.y, b.y), Math.min(c.y, d.y)) > 8);
  for (let i = 0; i < E.length; i++) for (let j = i + 1; j < E.length; j++) {
    const A = E[i], B = E[j];
    if ((A.merged && B.merged) || (A.e.a === B.e.a && A.e.b === B.e.b) || (A.e.a === B.e.b && A.e.b === B.e.a)) continue;
    if (A.pts.some((p, a) => a && B.pts.some((q, b) => b && OV(A.pts[a - 1], p, B.pts[b - 1], q)))) cost += 5;
  }
  const X = (a, b, c, d) => {
    const h1 = eq(a.y, b.y), h2 = eq(c.y, d.y);
    if (h1 === h2) return false;
    const [H0, H1, V0, V1] = h1 ? [a, b, c, d] : [c, d, a, b];
    return Math.min(H0.x, H1.x) + 0.5 < V0.x && V0.x < Math.max(H0.x, H1.x) - 0.5 && Math.min(V0.y, V1.y) + 0.5 < H0.y && H0.y < Math.max(V0.y, V1.y) - 0.5;
  };
  for (let i = 0; i < E.length; i++) for (let j = i + 1; j < E.length; j++) {
    const A = E[i], B = E[j];
    if (A.e.a === B.e.a || A.e.a === B.e.b || A.e.b === B.e.a || A.e.b === B.e.b) continue;
    const SA = segsOf(A), SB = segsOf(B);
    // a crossing: 5 (the owner: a drawing with one more crossing read worse than the score said at 3); between two
    // curves, or a curve and a line, wherever their pieces meet
    const XX = A.bez || B.bez ? anyCross : X;
    for (const [a0, a1] of SA) for (const [b0, b1] of SB) if (XX(a0, a1, b0, b1)) cost += 5;
  }
  for (const r of E) {
    if (!r.lab || !r.e.lab) continue;
    const lb = labelBox(r), box = { x: lb.x + 1, y: lb.y + 1, w: lb.w - 2, h: lb.h - 2 };
    // (its own link counts too: a label across its own line reads as crossed, unless it is drawn on it)
    if (E.some(o => !(o === r && onOwnLink(r)) && segsOf(o).some(([a, b]) => hit(a, b, box, 0)))) cost += 3;
    // a label that found no room beside its link reads less easily than one that did: turned along its link, 1; a
    // number on it, its text listed under the drawing, 2 (both still cheaper than a label crossed, which cannot be read)
    else if (r.lab.turn) cost += 1;
    else if (r.lab.num) cost += 2;
  }
  // order, what the owner's full diagrams have and plain ones lack: boxes lined up on few left and top edges (each
  // edge line costs as much as a crossing), and boxes evenly spread, each about as far from its nearest neighbour as
  // the others are (the spread of those gaps, relative to their mean, weighs with the number of boxes)
  // a rail and the boxes in it stand outside the layout: they take no part in its order or its shape
  const railBoxes = new Set(rm.edges.filter(r => r.e.rail && r.e.a === r.e.rail.id).map(r => r.e.b));
  const ns = rm.nodes.filter(n => n.x !== undefined && n.kind !== 'junction' && !railBoxes.has(n.id));
  if (ns.length > 1) {
    const lines = vals => { const v = [...vals].sort((a, b) => a - b); let c = 0, last = -Infinity; for (const x of v) if (x - last > 2) { c++; last = x; } return c; };
    cost += 3 * (lines(ns.map(n => n.x)) + lines(ns.map(n => n.y)));
    const gap = ns.map(n => Math.min(...ns.filter(o => o !== n).map(o => Math.hypot(Math.max(0, o.x - (n.x + n.w), n.x - (o.x + o.w)), Math.max(0, o.y - (n.y + n.h), n.y - (o.y + o.h))))));
    const mu = gap.reduce((t, v) => t + v, 0) / gap.length;
    if (mu > 0) cost += 1.5 * ns.length * Math.sqrt(gap.reduce((t, v) => t + (v - mu) ** 2, 0) / gap.length) / mu;
  }
  // a zone title with no place with room round it (in a corner, or turned up the side)
  // (with no place at all it is drawn over the links on its own ground: as dear as a crossing)
  for (const fr of rm.frames) if (fr.f && fr.f.title && !fr.lane && !titleSpot(rm, fr, null, false)) cost += titleSpot(rm, fr) ? 3 : 5;
  // a link written forward (its source declared first) that the drawing runs backward reads against the story as
  // written (the owner, part 2 rule 8): as dear as a link through a box, as both stop the reader
  if (rm.model && rm.model.nodes) {
    const order = new Map([...rm.model.nodes.keys()].map((id, i) => [id, i])), flowH = rm.model.direction === 'RIGHT';
    const at = new Map(rm.nodes.filter(n => n.x !== undefined).map(n => [n.id, n]));
    for (const r of E) {
      const A = at.get(r.e.a), B = at.get(r.e.b);
      // (a reference runs back to its key on purpose: parents stand first)
      if (!A || !B || r.e.lifeline || isReference(r.e) || !(order.get(r.e.a) < order.get(r.e.b))) continue;
      // (a strip folded into rows reads row by row: a link to a later row goes forward, wherever it points)
      const before = rm.folded && flowH ? B.y + B.h <= A.y || (B.y < A.y + A.h && A.y < B.y + B.h && B.x + B.w <= A.x) : flowH ? B.x + B.w <= A.x : B.y + B.h <= A.y;
      if (before) cost += 10;
    }
  }
  let W = rm.width, Hh = rm.height;
  for (const rl of rm.rails || []) { if (rl.side === 'bottom' || rl.side === 'top') Hh -= rl.h; else W -= rl.w; }
  // the size: a drawing much bigger than its boxes need is spread out, its parts far apart (the owner): 8 each time
  // its area doubles against the area of its boxes (priced as the shape below)
  const boxArea = ns.reduce((t, n) => t + n.w * n.h, 0);
  if (boxArea > 0) cost += 8 * Math.log2(Math.max(1, W * Hh) / boxArea);
  const ratio = Math.max(1, W) / Math.max(1, Hh);
  return cost + 8 * Math.max(0, Math.log2(ratio / 3)) + 8 * Math.max(0, Math.log2(0.8 / ratio));
}
export { alongBorders, drawingCost, drawingFaults, labelBlocked, placementHinted, restoreDrawing, snapshotDrawing, turnsAtBox };
