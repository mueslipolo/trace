import { labelBox, onOwnLink } from './labels.mjs';
import { layoutOnce } from './layout-once.mjs';
import { isReference } from './zones.mjs';
import { leafItems } from './place/compactBridges.mjs';
import { drawingCost } from './score.mjs';


const CHOICE_CACHE = new WeakMap();          // per diagram: the layout chosen for each state of the model
async function chooseLayout(model, measure, ELK, tidy, quick) {
  // Three ways to place frames, best valid one wins (fewest link bends, then the earlier one):
  //  1. per frame: each frame laid out by its own ELK run, then composed (null if it cannot)
  //  2. flat: only members are laid out, frames are drawn around them afterwards
  //  3. compound: frames are ELK compound nodes (always valid, the fallback)
  // A candidate is valid when no frame covers a node that is not its own and no two unrelated
  // frames overlap. TRACE_LAYOUT=hier|flat|compound forces one.
  const env = (typeof process !== 'undefined' && process.env) || {};
  const owns = (fr, n) => { for (let p = n.parent; p; p = p.parent) if (p === fr) return true; return false; };
  const ov = (a, b) => a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1;
  const within = (a, b) => { for (let p = a; p; p = p.parent) if (p === b) return true; return false; };
  // every link must start at its source and end at its target (ELK's wrapping can cut a link short)
  const near = (p, n) => p.x >= n.x - 4 && p.x <= n.x + n.w + 4 && p.y >= n.y - 4 && p.y <= n.y + n.h + 4;
  const linked = rm => rm.edges.every(({ e, pts }) => {
    const A = model.nodes.get(e.a), B = model.nodes.get(e.b);
    return !A || !B || !pts.length || (near(pts[0], A) && near(pts[pts.length - 1], B));
  });
  // a concentrator stands beyond what it gathers: after its members for a fan-in, before them for a fan-out
  const flowH = model.direction === 'RIGHT';
  const barsOk = rm => rm.nodes.every(j => {
    if (j.kind !== 'junction' || j.x === undefined) return true;
    const A = flowH ? 'x' : 'y', S = flowH ? 'w' : 'h';
    const members = model.edges.filter(e => !e.trunk && (e.a === j.id || e.b === j.id)).map(e => rm.nodes.find(n => n.id === (e.a === j.id ? e.b : e.a))).filter(n => n && n.x !== undefined);
    return j.junction === 'last' ? members.every(n => n[A] + n[S] <= j[A] + 1) : members.every(n => n[A] >= j[A] + j[S] - 1);
  });
  const valid = rm => linked(rm) && barsOk(rm) && !(rm.frames.some(fr => rm.nodes.some(n => !owns(fr.f, n) && !n.tags.includes('bridge') && ov(fr, n))) ||
    rm.frames.some(a => rm.frames.some(b => a.f.id < b.f.id && !within(a.f, b.f) && !within(b.f, a.f) &&
      Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 2 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 2)));
  const modes = { hier: [false, true], hierwrap: [false, true, true], flat: [true, false], compound: [false, false] };
  // rows and columns that hold frames (lanes) only exist in the per-frame mode; if that cannot place
  // the diagram, the others draw it without the lanes
  // cost: link bends, plus how small the text gets when the drawing is fitted to a page 1100px wide
  const cost = (rm, bends) => bends + 160 * (1 - Math.min(1, 1100 / rm.width));
  const bendsOf = rm => rm.edges.reduce((t, e) => t + Math.max(0, e.pts.length - 2), 0);
  // lanes (swimlanes) are laid out flat: the whole flow at once, each box then in its lane's band
  if (model.swim) return layoutOnce(model, measure, ELK, true, false, false, 'MODEL_ORDER');
  const hasLane = (function f(c) { return c.items.some(i => i.type === 'lane' || (i.items && f(i))); })(model.root);
  if (hasLane && !env.TRACE_LAYOUT) {
    // A block is a grid, so its children are placed simply (no sliding to straighten links). When the
    // children are linked, ELK's normal placement can draw those links straighter; try both and keep the
    // better one, preferring the simple one unless the other wins by a margin.
    const cands = [];
    for (const lp of ['SIMPLE', 'NETWORK_SIMPLEX']) {
      const h = await layoutOnce(model, measure, ELK, false, true, false, undefined, lp);
      if (!h) break;
      cands.push({ lp, rm: h, cost: cost(h, bendsOf(h)) });
      if (quick) break;
    }
    if (cands.length) {
      let best = cands[0];
      for (const c of cands.slice(1)) if (c.cost < best.cost * 0.97) best = c;
      return best === cands[cands.length - 1] ? best.rm : layoutOnce(model, measure, ELK, false, true, false, undefined, best.lp);
    }
    const rm = await layoutOnce(model, measure, ELK, false, false);
    rm.notes = ['This diagram could not be placed in the rows and columns you wrote, so they were ignored.'];
    return rm;
  }
  const forced = modes[env.TRACE_LAYOUT || (model.tuned && model.tuned.layout)];
  const tunedCyc = model.tuned && model.tuned.cycles === 'MODEL_ORDER' ? 'MODEL_ORDER' : undefined;
  if (forced) return (await layoutOnce(model, measure, ELK, forced[0], forced[1], forced[2], tunedCyc)) || layoutOnce(model, measure, ELK, false, false, false, tunedCyc);
  // the same question asked again (a drawing drawn again once a try is undone) gets the same answer without the
  // candidates being judged again: the choice is remembered by what the layout depends on
  const sig = it => it.type === 'lane' ? '[' + it.axis + ':' + it.items.map(sig).join(',') + ']' : it.id || it.type;
  // (and everything else the layout's input depends on: labels given upright)
  const key = tidy && JSON.stringify([!!model.partsAcross, model.edges.filter(e => e.labelLayer).map(e => e.i), model.root.items.map(sig), !!model.noUpright]);
  const memo = CHOICE_CACHE.get(model) || new Map();
  CHOICE_CACHE.set(model, memo);
  if (key && memo.has(key)) { const c = memo.get(key); return layoutOnce(model, measure, ELK, modes[c.m][0], modes[c.m][1], modes[c.m][2], c.cyc); }
  const tried = [];
  let last = null;
  // A link written against the order of the nodes (a -> b, with b above a) makes a cycle. ELK can break
  // cycles by declaration order, which is what `<-` asks for by hand: when such a link exists, every
  // layout is also tried that way (it has to win by a margin, so a fine diagram keeps its layout).
  const order = [...model.nodes.keys()];
  const hasBack = model.edges.some(e => e.a !== e.b && order.indexOf(e.a) > order.indexOf(e.b));
  const cycles = model.tuned && model.tuned.cycles ? [model.tuned.cycles === 'GREEDY' ? undefined : model.tuned.cycles] : hasBack && !env.TRACE_NOCYCLE ? [undefined, 'MODEL_ORDER'] : [undefined];
  // without frames the three ways are the same layout, so only the plain one is tried
  // (quick: the first valid way is kept, without trying the others)
  for (const m of model.frames.size ? ['hier', 'hierwrap', 'flat', 'compound'] : ['compound', 'hierwrap']) {
    if (quick && tried.length) break;
    // folding into rows is only tried for a strip much wider than it is tall
    if (m === 'hierwrap' && !(tried.length && tried[0].w0 / tried[0].h0 > 4 && !env.TRACE_NOWRAP && !model.noWrap)) continue;
    for (const cyc of cycles) {
      if (quick && tried.length) break;
      // ELK itself throws on a few combinations (fixed table ports with MODEL_ORDER cycle breaking): that way of placing is skipped
      let rm = null;
      try { rm = await layoutOnce(model, measure, ELK, modes[m][0], modes[m][1], modes[m][2], cyc); } catch (err) { if (cyc === undefined && m === 'compound') throw err; if (env.TRACE_DEBUG) console.error(m, cyc || '', 'THREW', err.message); }
      last = m + '|' + (cyc || '');
      if (!rm) continue;
      if (m !== 'compound' && !valid(rm)) { if (env.TRACE_DEBUG) console.error(m, cyc || '', 'INVALID'); continue; }
      // a link written forward (its source declared first) that the drawing runs backward goes against the story
      // as written (part 2, rule 8): of two layouts that cost the same, the one with fewer reads in the written order
      const at = new Map(rm.nodes.map(n => [n.id, n]));
      const back = rm.edges.filter(({ e }) => { const A = at.get(e.a), B = at.get(e.b); if (!A || !B || e.a === e.b || isReference(e) || order.indexOf(e.a) > order.indexOf(e.b)) return false; return flowH ? B.x + B.w <= A.x : B.y + B.h <= A.y; }).length;
      const bends = rm.edges.reduce((t, e) => t + Math.max(0, e.pts.length - 2), 0);
      // judged by the drawing's own cost once tidied up, as every other choice of the engine (it used to count
      // bends only): the candidate itself is tidied, once its bends and back links are counted (the winner is put back
      // as its tidy-up left it, tidy.reuse; placed and tidied again only where that cannot be, as for the pictures of
      // each step in docs/how-it-works.md)
      const old = cost(rm, bends), w0 = rm.width, h0 = rm.height;
      const judged = tidy ? drawingCost(tidy(rm)) : drawingCost(rm);
      tried.push({ m, cyc, id: m + '|' + (cyc || ''), rm, bends, back, cost: judged, old, w0, h0 });
      if (env.TRACE_DEBUG) console.error(m, cyc || '', Math.round(rm.width) + 'x' + Math.round(rm.height), 'bends', bends, 'cost', cost(rm, bends).toFixed(1));
    }
  }
  let best = tried[0];
  // a later candidate has to win by a margin (3%, 8% for folding: its long return links are a real cost),
  // so a near tie keeps the earlier, simpler layout
  // (folding into rows keeps its own conditions: a strip wider than 4:1, fewer bends and less shrinking by 8%; and it
  // must cost less)
  // (by the drawing's cost a lower one wins, with no margin: a near tie by bends hid a crossing it now sees)
  const wins = c => c.m === 'hierwrap' ? c.old < best.old * 0.92 && c.cost < best.cost : c.cost < best.cost - 0.01;
  for (const c of tried.slice(1)) if (wins(c) || (c.cost <= best.cost && c.back < best.back)) best = c;
  // the model carries the state of the last run, so run the winner again if it was not last
  if (key) memo.set(key, { m: best.m, cyc: best.cyc });
  for (const c of tried) if (c !== best) delete c.rm.finished;
  if (tidy && tidy.reuse && best.rm.finished) return tidy.reuse(best.rm);
  return best.id === last && !tidy ? best.rm : layoutOnce(model, measure, ELK, modes[best.m][0], modes[best.m][1], modes[best.m][2], best.cyc);
}

// Crossings between links that do not share a node.
/** @param {import('./types').Drawing} rm */
function crossingsOf(rm) {
  const segs = rm.edges.map(({ pts }) => (pts || []).slice(1).map((p, i) => [pts[i], p]));
  const o = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const X = (a, b, c, d) => o(a, b, c) * o(a, b, d) < -1e-6 && o(c, d, a) * o(c, d, b) < -1e-6;
  let n = 0;
  for (let i = 0; i < rm.edges.length; i++) for (let j = i + 1; j < rm.edges.length; j++) {
    const a = rm.edges[i].e, b = rm.edges[j].e;
    if (a.a === b.a || a.a === b.b || a.b === b.a || a.b === b.b) continue;
    for (const s of segs[i]) for (const t of segs[j]) if (X(s[0], s[1], t[0], t[1])) n++;
  }
  return n;
}

// The longest stretch of one link that runs against the direction of flow (leftwards, in a diagram that flows
// right). A strip has none; every fold adds one, where the row ends and the next begins.
/** @param {import('./types').Drawing} rm */
function longestReturn(rm) {
  let max = 0;
  for (const { e, pts } of rm.edges) {
    if (!pts || e.rail || e.lifeline) continue;
    let len = 0;
    for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i]; if (Math.abs(a.y - b.y) < 0.5 && b.x < a.x - 1) len += a.x - b.x; }
    max = Math.max(max, len);
  }
  return max;
}

// Link labels with another link running through them (after the labels are placed).
/** @param {import('./types').Drawing} rm */
function labelHits(rm) {
  let n = 0;
  for (const r of rm.edges) {
    if (!r.lab || !r.e.lab) continue;
    const { x: x0, y: y0, w, h } = labelBox(r);
    // (its own link counts too: a label lying across its own line is as unreadable, unless it is drawn on it; the
    // tests and the metrics count it so)
    for (const o of rm.edges) {
      if (!o.pts || (o === r && onOwnLink(r))) continue;
      for (let i = 1; i < o.pts.length; i++) {
        const a = o.pts[i - 1], b = o.pts[i];
        if (Math.min(a.x, b.x) < x0 + w && x0 < Math.max(a.x, b.x) && Math.min(a.y, b.y) < y0 + h && y0 < Math.max(a.y, b.y)) { n++; break; }
      }
    }
  }
  return n;
}

// Try the rows of a folded layout on a model whose top level is in `best.rm` (laid out as a strip). The model
// is changed while trying and put back when the fold does not win; when it wins the model keeps its rows.
async function foldCandidate(model, rm, choose) {
  const DEBUG = typeof process !== 'undefined' && process.env && process.env.TRACE_DEBUG;
  const root = model.root;
  const cost = (r, bends) => bends + 160 * (1 - Math.min(1, 1100 / r.width));
  const bendsOf = r => r.edges.reduce((t, e) => t + Math.max(0, e.pts.length - 2), 0);
  const best = { rm, cost: cost(rm, bendsOf(rm)), dc: drawingCost(rm) };
  const movable = root.items.filter(it => it.type === 'node' || it.type === 'frame' || it.type === 'group' || it.type === 'lane');
  if (movable.length < 3 || movable.length !== root.items.filter(it => it.type !== 'rail').length) return null;
  const boxOf = it => {
    if (it.type === 'frame') { const f = rm.frames.find(x => x.f === it); return f && { x: f.x, y: f.y, w: f.w, h: f.h }; }
    if (it.type === 'node' || it.type === 'group') return it.x === undefined ? null : { x: it.x, y: it.y, w: it.w, h: it.h };
    const bs = [...leafItems(it)].map(boxOf).filter(Boolean);
    if (!bs.length) return null;
    const x = Math.min(...bs.map(b => b.x)), y = Math.min(...bs.map(b => b.y));
    return { x, y, w: Math.max(...bs.map(b => b.x + b.w)) - x, h: Math.max(...bs.map(b => b.y + b.h)) - y };
  };
  const boxes = movable.map(it => ({ it, b: boxOf(it) }));
  if (boxes.some(x => !x.b)) return null;
  boxes.sort((a, b) => a.b.x - b.b.x);
  // items that lie above each other (they share most of their x range) form one column
  const clusters = [];
  for (const x of boxes) {
    const c = clusters[clusters.length - 1];
    if (c && Math.min(c.x2, x.b.x + x.b.w) - Math.max(c.x1, x.b.x) > 0.5 * Math.min(c.x2 - c.x1, x.b.w)) { c.items.push(x); c.x1 = Math.min(c.x1, x.b.x); c.x2 = Math.max(c.x2, x.b.x + x.b.w); }
    else clusters.push({ items: [x], x1: x.b.x, x2: x.b.x + x.b.w });
  }
  if (clusters.length < 2) return null;
  const saved = { items: root.items.slice(), parents: new Map(), groups: model.groups.slice() };
  for (const it of movable) saved.parents.set(it, it.parent);
  const restore = () => { root.items = saved.items; for (const [it, p] of saved.parents) it.parent = p; model.groups = saved.groups; };
  let n = 0;
  const lane = (axis, items, parent) => { const l = { type: 'lane', id: '_fold' + (++n), axis, title: '', items, parent, line: 0 }; for (const it of items) it.parent = l; return l; };
  const wOf = c => c.x2 - c.x1;
  let winner = null;
  for (const rows of [2, 3]) {
    if (clusters.length < rows) break;
    // split the clusters into `rows` runs of about equal width
    const total = clusters.reduce((t, c) => t + wOf(c), 0);
    const runs = [[]];
    let acc = 0;
    for (const c of clusters) {
      if (runs.length < rows && acc >= total * runs.length / rows - wOf(c) / 2 && runs[runs.length - 1].length) runs.push([]);
      runs[runs.length - 1].push(c); acc += wOf(c);
    }
    if (runs.length < rows) continue;
    restore();
    const outer = { type: 'lane', id: '_fold0', axis: 'v', title: '', items: [], parent: root, line: 0 };
    outer.items = runs.map(run => {
      const kids = run.map(c => c.items.length === 1 ? c.items[0].it : lane('v', c.items.sort((a, b) => a.b.y - b.b.y).map(x => x.it), null));
      const r = lane('h', kids, outer);
      for (const k of kids) k.parent = r;
      return r;
    });
    root.items = [outer, ...root.items.filter(it => it.type === 'rail')];
    outer.parent = root;
    let r2 = null;
    try { r2 = await choose(); } catch (err) { if (DEBUG) console.error('fold', rows, 'failed:', err.message); }
    if (!r2) continue;
    const c2 = cost(r2, bendsOf(r2)), d2 = drawingCost(r2);
    if (DEBUG) console.error('fold', rows, Math.round(r2.width) + 'x' + Math.round(r2.height), 'cost', c2.toFixed(1), 'vs', best.cost.toFixed(1));
    // a fold may not trade the width for a tangle: no more crossings, no more than 15% more bends, and no return link longer than 30% of the width than the strip
    const worse = crossingsOf(r2) > crossingsOf(best.rm) || bendsOf(r2) > bendsOf(best.rm) * 1.15 + 2 || labelHits(r2) > labelHits(best.rm)
      // the link that comes back to the start of the next row must not cross most of the page
      || longestReturn(r2) > Math.max(0.3 * r2.width, longestReturn(best.rm));
    // and the folded drawing must cost less by its own score (of two folds, the cheaper)
    if (!worse && c2 < best.cost * 0.92 && d2 < best.dc && (!winner || d2 < winner.dc)) winner = { cost: c2, dc: d2, rows };
  }
  if (!winner) { restore(); return null; }
  // build the winning fold again, so the model holds it
  const runsFor = rows => { const total = clusters.reduce((t, c) => t + wOf(c), 0); const runs = [[]]; let acc = 0; for (const c of clusters) { if (runs.length < rows && acc >= total * runs.length / rows - wOf(c) / 2 && runs[runs.length - 1].length) runs.push([]); runs[runs.length - 1].push(c); acc += wOf(c); } return runs; };
  restore();
  const outer = { type: 'lane', id: '_fold0', axis: 'v', title: '', items: [], parent: root, line: 0 };
  outer.items = runsFor(winner.rows).map(run => { const kids = run.map(c => c.items.length === 1 ? c.items[0].it : lane('v', c.items.map(x => x.it), null)); const r = lane('h', kids, outer); for (const k of kids) k.parent = r; return r; });
  root.items = [outer, ...root.items.filter(it => it.type === 'rail')];
  return choose();
}
export { chooseLayout, foldCandidate, labelHits };
