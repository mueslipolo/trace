import { balanceRuns } from './text.mjs';
import { FONT_NOTE } from './size.mjs';


// A link label that a link, a node or another label runs through moves to the nearest clear place along its
// own link (above or below a horizontal stretch, left or right of a vertical one). Labels that are clear are
// not touched, so a diagram that was fine stays exactly as it was. ELK keeps labels off nodes but not off
// the other links, which is where the strike-throughs came from.
// The box a link's label covers, wherever it is drawn: beside its link (anchored at its start, middle or end), on a
// level stretch of its link (lab.on, anchored as the others), turned along an upright stretch of its link (lab.turn,
// centred on lab.x, lab.y), or as a number on its link (lab.num, centred there). Every reader of a label's place asks this, so a new way of drawing a label is one change here
function labelBox(r, lab = r.lab, L = r.e.lab) {
  if (lab.turn) return { x: lab.x - L.h / 2, y: lab.y - L.w / 2, w: L.h, h: L.w };
  if (lab.num) return { x: lab.x - NUM_R, y: lab.y - NUM_R, w: 2 * NUM_R, h: 2 * NUM_R };
  return { x: lab.anchor === 'middle' ? lab.x - L.w / 2 : lab.anchor === 'end' ? lab.x - L.w : lab.x, y: lab.y, w: L.w, h: L.h };
}
// a label drawn on its own link (turned along it, or a number on it) is not crossed by that link: it is meant to sit
// there, its halo breaking the line; a label beside its link that lies across it is (it cannot be read)
const onOwnLink = r => !!(r.lab && (r.lab.turn || r.lab.num || r.lab.on));
const NUM_R = 7;

// a curve's points cut into stretches of a few pieces each, each one level or upright by its main direction (for
// places beside it)
function alongCurve(pts) {
  const out = [];
  let tot = 0;
  for (let i = 1; i < pts.length; i++) tot += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  const step = Math.max(24, tot / 8);
  let from = 0, len = 0;
  for (let i = 1; i < pts.length; i++) {
    len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    if (len >= step || i === pts.length - 1) {
      const a = pts[from], b = pts[i];
      // level when it runs more across than up or down: the places then go above and below it
      out.push(Math.abs(b.x - a.x) >= Math.abs(b.y - a.y) ? [a, { x: b.x, y: a.y }] : [a, { x: a.x, y: b.y }]);
      from = i; len = 0;
    }
  }
  return out;
}

/**
 * @param {import('./types').Drawing} rm
 * @param {import('./types').Measure} measure
 */
function placeLabels(rm, measure) {
  // a box for a label (its own size unless another shape is given)
  const boxOf = (lab, e, shape) => {
    const w = shape ? shape.w : e.lab.w, h = shape ? shape.h : e.lab.h;
    const x0 = lab.anchor === 'middle' ? lab.x - w / 2 : lab.anchor === 'end' ? lab.x - w : lab.x;
    return { x: x0, y: lab.y, w, h };
  };
  const hitSeg = (b, a, p) => Math.min(a.x, p.x) < b.x + b.w && b.x < Math.max(a.x, p.x) && Math.min(a.y, p.y) < b.y + b.h && b.y < Math.max(a.y, p.y);
  const labelled = rm.edges.filter(r => r.lab && r.e.lab && r.pts && r.pts.length > 1 && !r.e.lifeline && !r.e.divider);
  const placed = [];       // boxes of labels already settled
  // (own: whether the label's own link counts; not for a label drawn on it)
  const collisions = (r, b, own = true) => {
    let n = 0;
    for (const o of rm.edges) {
      if (!o.pts || (!own && o === r)) continue;
      // crossing a link is worse than standing a little away from its own (below): a label crossed reads as the
      // other link's
      // (its own link as well: a label lying across its own line is as unreadable)
      for (let i = 1; i < o.pts.length; i++) if (hitSeg(b, o.pts[i - 1], o.pts[i])) n += 2;
    }
    for (const nd of rm.nodes) if (nd.x !== undefined && b.x < nd.x + nd.w && nd.x < b.x + b.w && b.y < nd.y + nd.h && nd.y < b.y + b.h) n += 2;
    for (const q of placed) if (b.x < q.x + q.w + 2 && q.x < b.x + b.w + 2 && b.y < q.y + q.h + 1 && q.y < b.y + b.h + 1) n += 2;
    // a zone's title goes in its top right corner (roomForTitles finds it another place only when that is taken)
    for (const f of rm.frames) {
      if (!f.f.title) continue;
      const tw = (f.f.titleW || f.f.title.length * 6.5) + 24;
      if (b.x < f.x + f.w && f.x + f.w - tw < b.x + b.w && b.y < f.y + 26 && f.y + 4 < b.y + b.h) n += 2;
    }
    // a label straddling a zone's border reads as belonging to neither side
    for (const f of rm.frames) {
      const inY = b.y < f.y + f.h && f.y < b.y + b.h, inX = b.x < f.x + f.w && f.x < b.x + b.w;
      if (inY && [f.x, f.x + f.w].some(v => b.x + 2 < v && v < b.x + b.w - 2)) n += 1;
      if (inX && [f.y, f.y + f.h].some(v => b.y + 2 < v && v < b.y + b.h - 2)) n += 1;
    }
    // a label belongs next to its own link: far from every stretch of it counts as a collision
    let near = Infinity;
    for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1], p = r.pts[i];
      const dx = Math.max(0, Math.min(a.x, p.x) - (b.x + b.w), b.x - Math.max(a.x, p.x));
      const dy = Math.max(0, Math.min(a.y, p.y) - (b.y + b.h), b.y - Math.max(a.y, p.y));
      near = Math.min(near, Math.hypot(dx, dy));
    }
    if (near > 16) n += 1;
    return n;
  };
  // places for a label of the given size beside the link, in the order a hint asks for: where 'start' or 'end'
  // (just past the source, just before the target, on the first or last stretch), else anywhere along it; side
  // 'above' / 'below' on a horizontal stretch, 'left' / 'right' on a vertical one (a side that does not fit the
  // stretch leaves both sides open)
  const spotsNear = (r, size, where, side) => {
    const out = [], q = r.pts, n = q.length;
    const idx = where === 'start' ? [1] : where === 'end' ? [n - 1] : q.map((_, i) => i).slice(1);
    for (const i of idx) {
      const a = q[i - 1], p = q[i], horiz = Math.abs(a.y - p.y) < 0.5, len = Math.hypot(p.x - a.x, p.y - a.y);
      if (len < 1) continue;
      const ux = (p.x - a.x) / len, uy = (p.y - a.y) / len;
      let at;
      if (where) {
        // measured from the end the label belongs to; past an arrowhead it keeps a little further off
        const head = where === 'end' ? r.e.end : r.e.start;
        const gap = (horiz ? size.w / 2 : size.h / 2) + 8 + (head ? 8 : 0);
        at = [0, 10, 20, 40].map(k => gap + k).filter(d => d <= len - 4).map(d => where === 'start' ? d : len - d);
        if (!at.length) at = [len / 2];
      } else at = [0.5, 0.3, 0.7, 0.15, 0.85].map(f => f * len);
      const sides = horiz ? (side === 'above' || side === 'below' ? [side] : ['above', 'below']) : (side === 'left' || side === 'right' ? [side] : ['right', 'left']);
      for (const d of at) {
        const mx = a.x + ux * d, my = a.y + uy * d;
        for (const sd of sides) {
          if (sd === 'above') out.push({ x: mx, y: my - 4 - size.h, anchor: 'middle' });
          else if (sd === 'below') out.push({ x: mx, y: my + 4, anchor: 'middle' });
          else if (sd === 'right') out.push({ x: mx + 6, y: my - size.h / 2, anchor: 'start' });
          else out.push({ x: mx - 6, y: my - size.h / 2, anchor: 'end' });
        }
      }
    }
    return out;
  };
  const hintOf = e => {
    const t = e.tags || [];
    return { where: t.includes('label-start') ? 'start' : t.includes('label-end') ? 'end' : null,
      side: ['above', 'below', 'left', 'right'].find(sd => t.includes('label-' + sd)) || null };
  };
  const linkName = e => `${e.a} ${e.op} ${e.b}`;
  for (const r of labelled) {
    const w = r.e.lab.w, h = r.e.lab.h;
    // a link that says where its label goes: the first free place there; otherwise placed as any other label
    const hint = hintOf(r.e);
    if (hint.where || hint.side) {
      const c = spotsNear(r, r.e.lab, hint.where, hint.side).map(lab => ({ lab, b: boxOf(lab, r.e) })).find(x => collisions(r, x.b) === 0);
      if (c) { r.lab = c.lab; placed.push(c.b); continue; }
      (rm.notes = rm.notes || []).push(`The label of ${linkName(r.e)} has no free place where its tags ask (${(r.e.tags || []).filter(t => t.startsWith('label-')).join(' ')}): it is placed where there is room.`);
    }
    const cur = boxOf(r.lab, r.e);
    if (collisions(r, cur) === 0) {
      // clear already; but a label below a horizontal stretch reads better above it, when that is clear too
      for (let i = 1; i < r.pts.length; i++) {
        const a = r.pts[i - 1], p = r.pts[i];
        if (Math.abs(a.y - p.y) > 0.5 || !(Math.min(a.x, p.x) - 2 < cur.x + cur.w / 2 && cur.x + cur.w / 2 < Math.max(a.x, p.x) + 2)) continue;
        if (Math.abs(cur.y - a.y) < 10 && cur.y >= a.y - 1) {
          const lab = { x: cur.x + cur.w / 2, y: a.y - 4 - h, anchor: 'middle' };
          const up = boxOf(lab, r.e);
          if (collisions(r, up) === 0) { r.lab = lab; placed.push(up); cur.moved = true; }
        }
        break;
      }
      if (!cur.moved) placed.push(cur);
      continue;
    }
    const cands = [];
    // the same label on two lines is narrower: a second shape to try when the single line has no room
    const words = r.e.lab.lines.length === 1 ? r.e.lab.lines[0].split(' ') : [];
    let two = null;
    if (measure && words.length > 1 && r.e.lab.w > 70) {
      let best = 0, bestGap = Infinity;
      for (let i = 1; i < words.length; i++) { const a = measure(words.slice(0, i).join(' '), FONT_NOTE), b = measure(words.slice(i).join(' '), FONT_NOTE); if (Math.abs(a - b) < bestGap) { bestGap = Math.abs(a - b); best = i; } }
      const lines = balanceRuns([words.slice(0, best).join(' '), words.slice(best).join(' ')]);
      two = { lines, w: Math.ceil(Math.max(...lines.map(l => measure(l, FONT_NOTE)))) + 6, h: 2 * 13 + 2 };
    }
    // (a curve is drawn as many short pieces: its places are taken along its whole length, beside the piece there)
    const stretches = r.bez ? alongCurve(r.pts) : r.pts.map((p, i) => [r.pts[i - 1], p]).slice(1);
    for (const [a, p] of stretches) {
      const horizontal = Math.abs(a.y - p.y) < 0.5, len = Math.hypot(p.x - a.x, p.y - a.y);
      if (len < 18) continue;
      for (const f of [0.5, 0.3, 0.7, 0.15, 0.85]) {
        const mx = a.x + (p.x - a.x) * f, my = a.y + (p.y - a.y) * f;
        for (const shape of two ? [null, two] : [null]) {
          const hh = shape ? shape.h : h;
          if (horizontal) cands.push({ shape, lab: { x: mx, y: my - 4 - hh, anchor: 'middle' } }, { shape, lab: { x: mx, y: my + 4, anchor: 'middle' } });
          else cands.push({ shape, lab: { x: mx + 6, y: my - hh / 2, anchor: 'start' } }, { shape, lab: { x: mx - 6, y: my - hh / 2, anchor: 'end' } });
        }
      }
    }
    let best = null;
    for (const c of cands) {
      const b = boxOf(c.lab, r.e, c.shape);
      const n = collisions(r, b);
      const dist = Math.hypot(b.x + b.w / 2 - (cur.x + w / 2), b.y + b.h / 2 - (cur.y + h / 2));
      const score = n * 1000 + dist + (c.shape ? 150 : 0);
      if (!best || score < best.score) best = { score, n, lab: c.lab, b, shape: c.shape };
    }
    if (best && best.n < collisions(r, cur)) {
      r.lab = best.lab; placed.push(best.b);
      if (best.shape) r.e.lab = { ...r.e.lab, lines: best.shape.lines, w: best.shape.w, h: best.shape.h };
    } else placed.push(cur);
  }
  // a label with no clear place beside its link (crossed, or over a box or another label, as when many links run side
  // by side and the room between them is taken) goes on its link, its halo breaking the line: along a straight stretch
  // long enough for it, clear of both ends and their arrowheads (turned on an upright stretch); when no stretch is long
  // enough, or the label has more than one line, as a number on the link, its text listed under the drawing. When
  // even that has no clear place, the label stays where it was
  const END = 18;          // kept clear at each end of a stretch: the arrowhead and a little air
  // (only a real collision sends it there, one that counts 2: crossed by a link, over a box, another label or a zone's
  // title; or a place so far from its link that it reads as no one's. A label across a zone's border still reads
  // better beside its link than as a number)
  // (first the labels that must move are found, each judged where the others are; then all of them are set aside,
  // so one still waiting its turn across another's link does not block that one's place; then each is placed)
  const boxAt = b => placed.findIndex(q => q.x === b.x && q.y === b.y && q.w === b.w && q.h === b.h);
  const movers = labelled.filter(r => {
    const b0 = labelBox(r), at = boxAt(b0);
    // (its own box, settled above, is set aside while it is judged: a label does not collide with itself)
    if (at >= 0) placed.splice(at, 1);
    // (far: more than 16px from every stretch of its own link, where it can no longer be told whose it is)
    const P = r.pts, far = !P.some((p, i) => i && Math.hypot(Math.max(0, Math.min(P[i - 1].x, p.x) - (b0.x + b0.w), b0.x - Math.max(P[i - 1].x, p.x)), Math.max(0, Math.min(P[i - 1].y, p.y) - (b0.y + b0.h), b0.y - Math.max(P[i - 1].y, p.y))) <= 16);
    const move = collisions(r, b0) >= 2 || far;
    placed.push(b0);
    return move;
  });
  for (const r of movers) { const at = boxAt(labelBox(r)); if (at >= 0) placed.splice(at, 1); }
  for (const r of movers) {
    const b0 = labelBox(r);
    const L = r.e.lab, stretches = [];
    const Q = r.pts;
    for (let i = 1; i < Q.length; i++) {
      const a = Q[i - 1], p = Q[i], len = Math.abs(p.x - a.x) + Math.abs(p.y - a.y);
      // (an end of the link keeps END clear, for its arrowhead; a bend only its rounded corner)
      if (len > 0.5) stretches.push({ a, p, len, level: Math.abs(a.y - p.y) < 0.5, e0: i === 1 ? END : 8, e1: i === Q.length - 1 ? END : 8 });
    }
    stretches.sort((u, v) => v.len - u.len);
    // places along a stretch for something `size` long, clear of both its ends
    // (every 6px from its middle outwards, so a crowd of labels on parallel links can take turns along them)
    // (a number, a filled dot, may cover the start of a rounded corner: at a bend it keeps only 2px clear)
    const along = (st, size, dot) => {
      const e0 = dot && st.e0 < END ? 2 : st.e0, e1 = dot && st.e1 < END ? 2 : st.e1;
      const lo = e0 + size / 2, hi = st.len - e1 - size / 2, mid = (lo + hi) / 2, out = [];
      if (hi < lo) return out;
      for (let k = 0; mid - k >= lo || mid + k <= hi; k += 6) for (const d of k ? [mid - k, mid + k] : [mid]) if (d >= lo && d <= hi) out.push(d);
      return out.map(d => ({ x: st.a.x + Math.sign(st.p.x - st.a.x) * d, y: st.a.y + Math.sign(st.p.y - st.a.y) * d }));
    };
    let got = null;
    if (L.lines.length === 1) for (const st of stretches) {
      for (const m of along(st, L.w)) {
        const lab = st.level ? { x: m.x, y: m.y - L.h / 2, anchor: 'middle', on: true } : { x: m.x, y: m.y, turn: true };
        const b = labelBox(r, lab);
        if (collisions(r, b, false) === 0) { got = { lab, b }; break; }
      }
      if (got) break;
    }
    if (!got) for (const st of stretches) {
      for (const m of along(st, 2 * NUM_R, true)) {
        const lab = { x: m.x, y: m.y, num: true }, b = labelBox(r, lab);
        if (collisions(r, b, false) === 0) { got = { lab, b }; break; }
      }
      if (got) break;
    }
    if (got) { r.lab = got.lab; placed.push(got.b); } else placed.push(b0);
  }
  // links between the same two boxes run side by side: when one of their labels had to go on its line, all of them do,
  // where each fits on its own line, so the group reads one way (a label left beside its line among labels on theirs
  // reads as someone else's)
  {
    const pairOf = r => [r.e.a, r.e.b].sort().join('|');
    const groups = new Map();
    for (const r of labelled) { const k = pairOf(r); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); }
    for (const g of groups.values()) {
      if (g.length < 2 || !g.some(r => r.lab.turn || r.lab.on) || g.every(r => r.lab.turn || r.lab.on || r.lab.num)) continue;
      for (const r of g) {
        if (r.lab.turn || r.lab.on || r.lab.num || r.e.lab.lines.length !== 1) continue;
        const b0 = labelBox(r), at = placed.findIndex(q => q.x === b0.x && q.y === b0.y && q.w === b0.w && q.h === b0.h);
        if (at >= 0) placed.splice(at, 1);
        let got = null;
        const L = r.e.lab;
        for (let i = 1; i < r.pts.length && !got; i++) {
          const a = r.pts[i - 1], p = r.pts[i], len = Math.abs(p.x - a.x) + Math.abs(p.y - a.y), level = Math.abs(a.y - p.y) < 0.5;
          const e0 = i === 1 ? END : 8, e1 = i === r.pts.length - 1 ? END : 8, lo = e0 + L.w / 2, hi = len - e1 - L.w / 2;
          for (let k = 0; !got && (lo + hi) / 2 - k >= lo; k += 6) for (const d of k ? [(lo + hi) / 2 - k, (lo + hi) / 2 + k] : [(lo + hi) / 2]) {
            if (d < lo || d > hi) continue;
            const m = { x: a.x + Math.sign(p.x - a.x) * d, y: a.y + Math.sign(p.y - a.y) * d };
            const lab = level ? { x: m.x, y: m.y - L.h / 2, anchor: 'middle', on: true } : { x: m.x, y: m.y, turn: true }, b = labelBox(r, lab);
            if (collisions(r, b, false) === 0) { got = { lab, b }; break; }
          }
        }
        if (got) { r.lab = got.lab; placed.push(got.b); } else placed.push(b0);
      }
    }
  }
  // labels at the ends of a link (a -> b : eth0 | uplink | port 24): beside its first and last stretch, just
  // past the source and just before the target, on whichever side is free
  for (const r of rm.edges) {
    if (!r.pts || r.pts.length < 2 || r.e.lifeline || r.e.divider || (!r.e.labS && !r.e.labE)) continue;
    r.endLabs = [];
    for (const [where, size] of [['start', r.e.labS], ['end', r.e.labE]]) {
      if (!size) continue;
      const cands = spotsNear(r, size, where, null).map(lab => { const b = boxOf(lab, r.e, size); return { lab, b, n: collisions(r, b) }; });
      if (!cands.length) continue;
      const best = cands.find(c => c.n === 0) || cands.reduce((m, c) => c.n < m.n ? c : m);
      if (best.n) (rm.notes = rm.notes || []).push(`The label at the ${where} of ${linkName(r.e)} has no free place: it is drawn over what is there.`);
      r.endLabs.push({ lab: best.lab, size });
      placed.push(best.b);
    }
  }
}

// A link that runs through a node that is not one of its ends is routed again: an orthogonal route on the
// grid of lines just outside every node, the shortest with the fewest bends, from where it leaves its source to
// the side of its target that its route reaches first. Links that are clear are not touched.
// Things with a box, filed in square cells, so a question about one place looks only at what is near it.
// near(x0, y0, x1, y1) returns every item whose box touches the cells that rectangle covers (each once, in the order
// they were given): a superset of what actually touches it, for the caller's own exact test.
function cellIndex(items, C = 96) {
  const cells = new Map();
  const cell = (cx, cy) => cx * 100003 + cy;
  const always = [];     // an item with no finite box is in every answer (the caller's test decides)
  items.forEach((it, n) => {
    if (![it.x0, it.y0, it.x1, it.y1].every(Number.isFinite)) { always.push(n); return; }
    for (let cx = Math.floor(it.x0 / C); cx <= Math.floor(it.x1 / C); cx++) for (let cy = Math.floor(it.y0 / C); cy <= Math.floor(it.y1 / C); cy++) {
      const k = cell(cx, cy); let a = cells.get(k); if (!a) cells.set(k, a = []); a.push(n);
    }
  });
  const seen = new Uint32Array(items.length); let stamp = 0;
  return {
    near(x0, y0, x1, y1) {
      stamp++;
      const hit = [];
      for (const n of always) { seen[n] = stamp; hit.push(n); }
      for (let cx = Math.floor(x0 / C); cx <= Math.floor(x1 / C); cx++) for (let cy = Math.floor(y0 / C); cy <= Math.floor(y1 / C); cy++) {
        const a = cells.get(cell(cx, cy)); if (!a) continue;
        for (const n of a) if (seen[n] !== stamp) { seen[n] = stamp; hit.push(n); }
      }
      return hit.sort((p, q) => p - q).map(n => items[n].v);
    },
    // each item near, once, in no set order, until fn returns true (then true): for tests whose answer does not
    // depend on the order (any, or a count), without the list near() builds
    some(x0, y0, x1, y1, fn) {
      stamp++;
      for (const n of always) { seen[n] = stamp; if (fn(items[n].v)) return true; }
      for (let cx = Math.floor(x0 / C); cx <= Math.floor(x1 / C); cx++) for (let cy = Math.floor(y0 / C); cy <= Math.floor(y1 / C); cy++) {
        const a = cells.get(cell(cx, cy)); if (!a) continue;
        for (const n of a) if (seen[n] !== stamp) { seen[n] = stamp; if (fn(items[n].v)) return true; }
      }
      return false;
    },
  };
}

// A priority queue of [cost, id], the cheapest first; between equal costs the one pushed first, as a list scanned
// from the front would give.
function minHeap() {
  // (cost, the order pushed, id) in three arrays: no array per entry. As the order pushed is never the same twice, the
  // entries come out in one order only, whatever the heap's shape
  const C = [], Q = [], I = []; let seq = 0;
  const less = (a, b) => C[a] < C[b] || (C[a] === C[b] && Q[a] < Q[b]);
  const swap = (a, b) => { let t = C[a]; C[a] = C[b]; C[b] = t; t = Q[a]; Q[a] = Q[b]; Q[b] = t; t = I[a]; I[a] = I[b]; I[b] = t; };
  const pop = () => {
    const n = C.length - 1;
    swap(0, n);
    C.pop(); Q.pop(); I.pop();
    for (let i = 0; ;) {
      const l = 2 * i + 1, r = l + 1; let m = i;
      if (l < n && less(l, m)) m = l;
      if (r < n && less(r, m)) m = r;
      if (m === i) break;
      swap(i, m); i = m;
    }
  };
  const heap = {
    size: () => C.length,
    push(c, id) {
      C.push(c); Q.push(seq++); I.push(id);
      for (let i = C.length - 1; i > 0;) { const p = (i - 1) >> 1; if (!less(i, p)) break; swap(i, p); i = p; }
    },
    pop() { const top = [C[0], I[0]]; pop(); return top; },
    // the cheapest entry's id, taken out; its cost in heap.cost
    take() { heap.cost = C[0]; const id = I[0]; pop(); return id; },
    cost: 0,
  };
  return heap;
}
export { NUM_R, cellIndex, labelBox, minHeap, onOwnLink, placeLabels };
