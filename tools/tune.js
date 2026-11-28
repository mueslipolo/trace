#!/usr/bin/env node
// Tunes a diagram's layout with a genetic search and writes the result into the file as a `tuned` line, so the
// diagram is drawn the same way every time without searching again.
//
//   npm run tune -- diagram.trace                  tune for about 60 seconds and write the tuned line
//   npm run tune -- diagram.trace --time 300       a longer search
//   npm run tune -- diagram.trace --dry            report what it found, change nothing
//
// Each individual is a set of layout parameters (the keys of the tuned line); its fitness is the engine's own
// drawingCost of the finished drawing, plus a large penalty for a hard fault (a link through a box, boxes on top of
// each other, a zone over a box not its own, a crossed label). What the author wrote stays fixed: a written direction
// or spacing is never tuned, and the hints in the diagram are kept as they are.
const fs = require('fs');
const path = require('path');
const ELK = require('elkjs/lib/elk.bundled.js');
const { compile, parse, drawingCost } = require('../src/trace.js');
const { measure } = require('./measure.js');
const { measureOne } = require('./metrics.js');

const GENES = {
  direction: ['right', 'down'],
  across: ['on', 'off'],
  seed: null,                       // any number
  place: ['simplex', 'brandes', 'linear'],
  order: ['nodes', 'edges', 'none'],
  cycles: ['greedy', 'order'],
  layout: ['zones', 'flat', 'compound'],
  spacing: ['0.8', '0.9', '1', '1.1', '1.2', '1.35'],
};

// a gene can also be 'auto': left out of the line, the engine chooses as it does untuned (it tries both packings,
// both ways of breaking loops, its three layout ways), so the untuned drawing is one of the candidates
function tunedLine(g) { const kv = Object.keys(GENES).filter(k => g[k] !== undefined && g[k] !== 'auto').map(k => `${k} ${g[k]}`); return kv.length ? 'tuned ' + kv.join(', ') : ''; }
const withLine = (src, line) => line ? src.replace(/\n*$/, '\n') + line + '\n' : src;
const stripTuned = src => src.split('\n').filter(l => !/^\s*tuned\b/i.test(l)).join('\n');

async function fitness(src, g) {
  try {
    const res = await compile(withLine(src, tunedLine(g)), measure, ELK, {});
    if (res.errors.length || !res.rm) return Infinity;
    const m = measureOne(res);
    return drawingCost(res.rm) + 1000 * (m.through + m.nodeOverlap + m.frameCover + m.labels);
  } catch (e) { return Infinity; }
}

async function tune(file, { time = 60, dry = false, pop = 16, log = console.log } = {}) {
  const src0 = fs.readFileSync(file, 'utf8');
  const src = stripTuned(src0);
  const model = parse(src);
  if (model.errors.length) throw new Error(`${file}: line ${model.errors[0].line}: ${model.errors[0].msg}`);
  if (model.mode !== 'flow') { log(`${file}: a sequence diagram has no layout to tune`); return null; }
  // what the author wrote is not a gene
  const genes = Object.keys(GENES).filter(k => !(k === 'direction' && model.directionSet) && !(k === 'spacing' && model.spacingSet));
  const pick = k => { if (Math.random() < 0.2) return 'auto'; return GENES[k] ? GENES[k][Math.floor(Math.random() * GENES[k].length)] : String(1 + Math.floor(Math.random() * 9999)); };
  const random = () => Object.fromEntries(genes.map(k => [k, pick(k)]));
  const key = g => genes.map(k => g[k]).join('|');
  const cache = new Map();
  const score = async g => { const k = key(g); if (!cache.has(k)) cache.set(k, await fitness(src, g)); return cache.get(k); };
  // the untuned drawing is the one to beat
  const plain = await compile(src, measure, ELK, {});
  const base = plain.rm ? drawingCost(plain.rm) : Infinity;
  // the first generation: the engine left to itself (every gene auto), then random ones
  let people = [Object.fromEntries(genes.map(k => [k, 'auto'])), ...Array.from({ length: pop - 1 }, random)];
  const started = Date.now();
  let best = null, gen = 0;
  while (true) {
    const scored = [];
    for (const g of people) scored.push({ g, f: await score(g) });
    scored.sort((a, b) => a.f - b.f);
    gen++;
    if (!best || scored[0].f < best.f - 0.05) { best = scored[0]; log(`generation ${gen}: ${best.f.toFixed(1)} (untuned ${base.toFixed(1)}), ${cache.size} layouts tried`); }
    if ((Date.now() - started) / 1000 > time) break;
    // the next generation: the two best as they are, then children of parents picked by tournament, mixed gene by
    // gene and mutated now and then
    const tour = () => { const a = scored[Math.floor(Math.random() * scored.length)], b = scored[Math.floor(Math.random() * scored.length)]; return a.f < b.f ? a.g : b.g; };
    const next = [scored[0].g, scored[1].g];
    while (next.length < pop) {
      const a = tour(), b = tour();
      const child = Object.fromEntries(genes.map(k => [k, Math.random() < 0.5 ? a[k] : b[k]]));
      for (const k of genes) if (Math.random() < 0.15) child[k] = pick(k);
      next.push(child);
    }
    people = next;
  }
  const better = best.f < base - 0.5 && tunedLine(best.g) !== '';
  const line = tunedLine(best.g);
  log(`${gen} generations, ${cache.size} layouts in ${Math.round((Date.now() - started) / 1000)} s`);
  log(better ? `best: ${line}\n  drawing cost ${base.toFixed(1)} -> ${best.f.toFixed(1)}` : `the untuned drawing is already the clearest found (${base.toFixed(1)}): nothing written`);
  if (better && !dry) fs.writeFileSync(file, withLine(src.replace(/\n+$/, ''), line));
  return better ? { line, before: base, after: best.f } : null;
}

module.exports = { tune, tunedLine, GENES };

if (require.main === module) {
  const args = process.argv.slice(2);
  const file = args.find(a => !a.startsWith('--') && !/^\d+$/.test(a));
  const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? +args[i + 1] : d; };
  if (!file) { console.error('usage: npm run tune -- diagram.trace [--time seconds] [--dry]'); process.exit(2); }
  tune(path.resolve(file), { time: opt('--time', 60), dry: args.includes('--dry') }).catch(e => { console.error(e.message); process.exit(1); });
}
