import { TraceError } from './parse-helpers.mjs';
import { parse } from './parse.mjs';
import { drawingCost } from './score.mjs';
import { compile } from './compile.mjs';


// The version of Trace, written on every tuned line it finds (tuned v0.1.0, ...): a line found by another version still
// draws, with a note that this one may draw it differently and that tuning again finds its clearest drawing. Kept
// equal to package.json's version (a test checks it).
const TRACE_VERSION = '0.1.0';

// The tuned line, written by npm run tune: the layout parameters the genetic search found clearest for this diagram,
// so it is drawn the same way every time without searching again. The version that found it first (v0.1.0), then keys,
// each once, comma separated:
//   direction right|down   across on|off   seed N   place simplex|brandes|linear   order nodes|edges|none
//   cycles greedy|order    layout zones|flat|compound    spacing 0.5..3
//   rows a+b+c/x+y (rows across the flow of sibling boxes or zones)    span gw+lb    bridge fw
const TUNED = {
  direction: v => ['right', 'down'].includes(v) ? v : null,
  across: v => ['on', 'off'].includes(v) ? v : null,
  seed: v => /^\d{1,9}$/.test(v) ? +v : null,
  place: v => ({ simplex: 'NETWORK_SIMPLEX', brandes: 'BRANDES_KOEPF', linear: 'LINEAR_SEGMENTS' })[v] || null,
  order: v => ({ nodes: 'NODES_AND_EDGES', edges: 'PREFER_EDGES', none: 'NONE' })[v] || null,
  cycles: v => ({ greedy: 'GREEDY', order: 'MODEL_ORDER' })[v] || null,
  layout: v => ({ zones: 'hier', flat: 'flat', compound: 'compound' })[v] || null,
  spacing: v => /^[\d.]+$/.test(v) && +v >= 0.5 && +v <= 3 ? +v : null,
  // structure: rows of boxes or zones (ids joined by +, rows apart by /), span and bridge boxes (ids joined by +)
  rows: v => /^[\w.-]+(\+[\w.-]+)+(\/[\w.-]+(\+[\w.-]+)+)*$/.test(v) ? v.split('/').map(r => r.split('+')) : null,
  span: v => /^[\w.-]+(\+[\w.-]+)*$/.test(v) ? v.split('+') : null,
  bridge: v => /^[\w.-]+(\+[\w.-]+)*$/.test(v) ? v.split('+') : null,
};
function parseTuned(text, ln) {
  const t = { line: ln, raw: {} };
  for (const part of text.split(',').map(x => x.trim()).filter(Boolean)) {
    if (/^v\d+(\.\d+){0,2}$/i.test(part)) { t.version = part.slice(1); continue; }
    const [k, v, extra] = part.split(/\s+/);
    if (!TUNED[k] || v === undefined || extra !== undefined) throw new TraceError(`The tuned line holds key value pairs, comma separated (${Object.keys(TUNED).join(', ')}): "${part}" is not one. It is written by npm run tune: delete the line and tune again`);
    const keepCase = ['rows', 'span', 'bridge'].includes(k);
    const val = TUNED[k](keepCase ? v : v.toLowerCase());
    if (val === null) throw new TraceError(`tuned: "${v}" is not a value for ${k}. Delete the line and run npm run tune again`);
    t[k] = val; t.raw[k] = keepCase ? v : v.toLowerCase();
  }
  return t;
}
// The genetic search behind npm run tune and the playground's Tune button. Each individual is a set of tuned keys,
// each one a value or 'auto' (left out of the line: the engine chooses as it does untuned), the first one all auto so
// the result is never worse than the untuned drawing; its fitness is drawingCost of the finished drawing (opts.fitness
// can add to it). Population pop, the two best kept as they are, the rest children of parents picked by tournament,
// mixed key by key and mutated now and then, until opts.time seconds have passed or opts.stop() says so. What the
// author wrote is not searched: a written direction or spacing stays. Returns { line, before, after, tried } with line
// '' when nothing clearer was found. opts.onProgress({ gen, best, before, tried }) after every generation.
const TUNE_GENES = {
  direction: ['right', 'down'], across: ['on', 'off'], seed: null, place: ['simplex', 'brandes', 'linear'],
  order: ['nodes', 'edges', 'none'], cycles: ['greedy', 'order'], layout: ['zones', 'flat', 'compound'],
  spacing: ['0.8', '0.9', '1', '1.1', '1.2', '1.35'],
};
const tunedText = (g, spanRow = {}) => {
  const kv = Object.keys(TUNE_GENES).filter(k => g[k] !== undefined && g[k] !== 'auto').map(k => `${k} ${g[k]}`);
  // structure genes: 'rows:a+b', 'span:gw', 'bridge:fw' switched on
  const on = pre => Object.keys(g).filter(k => k.startsWith(pre + ':') && g[k] === 'on').map(k => k.slice(pre.length + 1));
  const rows = on('rows'), bridge = on('bridge');
  // a span box only with the row it feeds
  const span = on('span').filter(id => spanRow[id] && rows.includes(spanRow[id]));
  // rows that share a member cannot both be: the first one listed wins
  const used = new Set(), keep = [];
  for (const r of rows) { const ids = r.split('+'); if (ids.some(id => used.has(id))) continue; ids.forEach(id => used.add(id)); keep.push(r); }
  if (keep.length) kv.push(`rows ${keep.join('/')}`);
  if (span.length) kv.push(`span ${span.join('+')}`);
  if (bridge.length) kv.push(`bridge ${bridge.join('+')}`);
  return kv.length ? 'tuned ' + kv.join(', ') : '';
};
const withoutTuned = src => src.split('\n').filter(l => !/^\s*tuned\b/i.test(l)).join('\n');
const withTuned = (src, line) => line ? src.replace(/\n*$/, '\n') + line + '\n' : src;
async function tuneLayout(src0, measure, ELK, opts = {}) {
  const time = opts.time ?? 60, pop = opts.pop ?? 16, now = () => Date.now();
  // a seeded random source (opts.random) and a number of generations (opts.gens) make a run repeatable
  const random = opts.random || Math.random;
  const src = withoutTuned(src0);
  const model = parse(src);
  if (model.errors.length) throw new Error(`Line ${model.errors[0].line}: ${model.errors[0].msg}`);
  if (model.mode !== 'flow' || !model.nodes.size) return { line: '', before: 0, after: 0, tried: 0 };
  const genes = Object.keys(TUNE_GENES).filter(k => !(k === 'direction' && model.directionSet) && !(k === 'spacing' && model.spacingSet));
  // structure genes, on or off, for what the author has not written (a diagram with rows or columns of its own keeps them as they are)
  const cand = tuneCandidates(model);
  const written = model.groups.length > 0 || (function lane(c) { return (c.items || []).some(i => i.type === 'lane' || lane(i)); })(model.root);
  if (!written) for (const r of cand.rows) genes.push('rows:' + r.join('+'));
  for (const id of cand.span) if (!model.nodes.get(id).tags.includes('span')) genes.push('span:' + id);
  for (const id of cand.bridge) if (!model.nodes.get(id).tags.includes('bridge')) genes.push('bridge:' + id);
  const pick = k => k.includes(':') ? (random() < 0.5 ? 'on' : 'off') : random() < 0.2 ? 'auto' : TUNE_GENES[k] ? TUNE_GENES[k][Math.floor(random() * TUNE_GENES[k].length)] : String(1 + Math.floor(random() * 9999));
  const key = g => genes.map(k => g[k]).join('|');
  const cache = new Map();
  const fit = async g => {
    const k = key(g);
    if (!cache.has(k)) {
      let f = Infinity;
      try { const res = await compile(withTuned(src, tunedText(g, cand.spanRow)), measure, ELK, {}); if (!res.errors.length && res.rm) f = drawingCost(res.rm) + (opts.fitness ? opts.fitness(res) : 0); } catch (e) { /* that combination cannot be drawn */ }
      cache.set(k, f);
      // let the page breathe between layouts
      await new Promise(r => setTimeout(r, 0));
    }
    return cache.get(k);
  };
  const auto = Object.fromEntries(genes.map(k => [k, k.includes(':') ? 'off' : 'auto']));
  const before = await fit(auto);
  let people = [auto, ...Array.from({ length: pop - 1 }, () => Object.fromEntries(genes.map(k => [k, pick(k)])))];
  const t0 = now();
  let best = { g: auto, f: before }, gen = 0;
  while (true) {
    const scored = [];
    for (const g of people) { scored.push({ g, f: await fit(g) }); if (opts.stop && opts.stop()) break; }
    scored.sort((a, b) => a.f - b.f);
    if (scored[0].f < best.f) best = scored[0];
    gen++;
    if (opts.onProgress) opts.onProgress({ gen, best: best.f, before, tried: cache.size, line: tunedText(best.g, cand.spanRow) });
    if (opts.onGeneration) opts.onGeneration({ gen, people: scored.map(x => ({ line: tunedText(x.g, cand.spanRow), f: x.f, g: x.g })) });
    if ((opts.gens ? gen >= opts.gens : (now() - t0) / 1000 > time) || (opts.stop && opts.stop()) || scored.length < 2) break;
    const tour = () => { const a = scored[Math.floor(random() * scored.length)], b = scored[Math.floor(random() * scored.length)]; return a.f < b.f ? a.g : b.g; };
    const next = [scored[0].g, scored[1].g];
    while (next.length < pop) {
      const a = tour(), b = tour();
      const from = {};
      const child = Object.fromEntries(genes.map(k => { const fa = random() < 0.5; from[k] = fa ? 'a' : 'b'; return [k, fa ? a[k] : b[k]]; }));
      for (const k of genes) if (random() < 0.15) { child[k] = pick(k); from[k] = 'mutation'; }
      if (opts.onChild) opts.onChild({ gen, a: tunedText(a, cand.spanRow), b: tunedText(b, cand.spanRow), child: tunedText(child, cand.spanRow), ga: a, gb: b, gc: child, from });
      next.push(child);
    }
    people = next;
  }
  const found = best.f < before - 0.5 ? tunedText(best.g, cand.spanRow) : '';
  const line = found && found.replace(/^tuned /, `tuned v${TRACE_VERSION}, `);
  return { line, before, after: line ? best.f : before, tried: cache.size, gens: gen };
}

// The structure a tuned line adds, as if it were written: rows across the flow of sibling boxes or zones (a row of
// zones is a lane, as the parser makes it), and the span and bridge tags. An id that is gone, or boxes that are no
// longer siblings, are skipped: the diagram changed since it was tuned.
function applyTunedStructure(model) {
  const t = model.tuned;
  const item = id => model.nodes.get(id) || model.frames.get(id);
  let n = 0;
  for (const ids of t.rows || []) {
    const items = ids.map(item);
    if (items.some(x => !x) || new Set(items.map(x => x.parent)).size !== 1) continue;
    const C = items[0].parent;
    if (!C || !C.items || C.type === 'group' || C.type === 'lane' || C.type === 'rail') continue;
    const zones = items.some(x => x.type === 'frame');
    if (zones && items.some(x => x.type !== 'frame')) continue;
    const g = { type: zones ? 'lane' : 'group', id: '_tuned' + (++n), axis: model.direction === 'DOWN' ? 'h' : 'v', title: '', items: items.sort((a, b) => C.items.indexOf(a) - C.items.indexOf(b)), parent: C, line: t.line };
    const at = C.items.indexOf(g.items[0]);
    C.items = C.items.filter(x => !items.includes(x));
    C.items.splice(Math.min(at, C.items.length), 0, g);
    for (const x of items) x.parent = g;
    if (!zones) model.groups.push(g);
  }
  for (const [key, tag] of [['span', 'span'], ['bridge', 'bridge']]) for (const id of t[key] || []) { const nd = model.nodes.get(id); if (nd && !nd.tags.includes(tag)) nd.tags.push(tag); }
}

// What the tuner may try for a diagram's structure: rows of sibling boxes or zones fed by one node (and that node,
// to span the row), and boxes with links into two or more sibling zones (to bridge their border)
function tuneCandidates(model) {
  const out = { rows: [], span: [], bridge: [], spanRow: {} };
  const frameOf = x => { for (let p = x.parent; p; p = p.parent) if (p.type === 'frame') return p; return null; };
  const containers = [model.root, ...model.frames.values()];
  for (const C of containers) {
    for (const kind of ['node', 'frame']) {
      const sibs = (C.items || []).filter(i => i.type === kind && !(kind === 'frame' && i.side) && !(kind === 'node' && ['junction', 'table'].includes(i.kind)));
      if (sibs.length < 2) continue;
      const inside = (id, x) => { if (x.type === 'node') return id === x.id; let p = model.nodes.get(id) || model.frames.get(id); for (; p; p = p.parent) if (p === x) return true; return false; };
      const feeds = new Map();
      for (const e of model.edges) {
        // (the feeding node may stand among them, a service beside its pods; a link inside one sibling does not count)
        const tgt = sibs.find(x => inside(e.b, x));
        if (!tgt || inside(e.a, tgt)) continue;
        if (!feeds.has(e.a)) feeds.set(e.a, new Set());
        feeds.get(e.a).add(tgt);
      }
      for (const [src, set] of feeds) if (set.size >= 2) {
        const ids = [...set].map(x => x.id);
        if (!out.rows.some(r => r.join('+') === ids.join('+'))) out.rows.push(ids);
        // the node that feeds a row of boxes may span it (only when that row is chosen: see tunedText)
        if (kind === 'node' && model.nodes.has(src) && !out.span.includes(src)) { out.span.push(src); out.spanRow[src] = ids.join('+'); }
      }
    }
  }
  // a box between two zones, as a firewall on their border: everything comes in from one side and goes out to the
  // other, its own zone on one side and a sibling zone on the other (a topic read and written by the same services is
  // not between anything)
  const zoneOfId = id => { const x = model.nodes.get(id) || model.frames.get(id); return x ? (x.type === 'frame' ? x : frameOf(x)) : null; };
  for (const nd of model.nodes.values()) {
    const own = frameOf(nd);
    if (!own) continue;
    const ins = new Set(model.edges.filter(e => e.b === nd.id && e.a !== nd.id).map(e => zoneOfId(e.a)));
    const outs = new Set(model.edges.filter(e => e.a === nd.id && e.b !== nd.id).map(e => zoneOfId(e.b)));
    if (ins.size !== 1 || outs.size !== 1) continue;
    const [i] = ins, [o] = outs;
    if (i === o) continue;
    const other = i === own ? o : o === own ? i : null;
    if (other && other.parent === own.parent) out.bridge.push(nd.id);
  }
  return out;
}

// the ELK options a tuned line sets (seed, node placement, model order)
const tunedOpts = model => {
  const t = model.tuned || {};
  return { ...(t.seed !== undefined ? { 'elk.randomSeed': String(t.seed) } : {}), ...(t.place ? { 'elk.layered.nodePlacement.strategy': t.place } : {}), ...(t.order ? { 'elk.layered.considerModelOrder.strategy': t.order } : {}) };
};
export { TRACE_VERSION, applyTunedStructure, parseTuned, tuneLayout, tunedOpts, withTuned, withoutTuned };
