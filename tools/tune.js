#!/usr/bin/env node
// Tunes a diagram's layout with the engine's genetic search (tuneLayout in src/trace.js) and writes the result into
// the file as a `tuned` line, so the diagram is drawn the same way every time without searching again.
//
//   npm run tune -- diagram.trace                  tune for about 60 seconds and write the tuned line
//   npm run tune -- diagram.trace --time 300       a longer search
//   npm run tune -- diagram.trace --dry            report what it found, change nothing
//
// The fitness is the engine's drawingCost, plus here a large penalty for a hard fault the metrics count (a link
// through a box, boxes on top of each other, a zone over a box not its own, a crossed label).
const fs = require('fs');
const path = require('path');
const ELK = require('elkjs/lib/elk.bundled.js');
const { tuneLayout, withoutTuned, withTuned } = require('../src/trace.js');
const { measure } = require('./measure.js');
const { measureOne } = require('./metrics.js');

async function tune(file, { time = 60, dry = false, pop = 16, log = console.log } = {}) {
  const src = fs.readFileSync(file, 'utf8');
  const t0 = Date.now();
  let shown = Infinity;
  const r = await tuneLayout(src, measure, ELK, {
    time, pop,
    fitness: res => { const m = measureOne(res); return 1000 * (m.through + m.nodeOverlap + m.frameCover + m.labels); },
    onProgress: p => { if (p.best < shown - 0.05) { shown = p.best; log(`generation ${p.gen}: ${p.best.toFixed(1)} (untuned ${p.before.toFixed(1)}), ${p.tried} layouts tried`); } },
  });
  log(`${r.gens || 0} generations, ${r.tried} layouts in ${Math.round((Date.now() - t0) / 1000)} s`);
  if (!r.line) { log(`the untuned drawing is already the clearest found (${r.before.toFixed(1)}): nothing written`); return null; }
  log(`best: ${r.line}\n  drawing cost ${r.before.toFixed(1)} -> ${r.after.toFixed(1)}`);
  if (!dry) fs.writeFileSync(file, withTuned(withoutTuned(src).replace(/\n+$/, ''), r.line));
  return r;
}

module.exports = { tune };

if (require.main === module) {
  const args = process.argv.slice(2);
  const file = args.find(a => !a.startsWith('--') && !/^\d+$/.test(a));
  const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? +args[i + 1] : d; };
  if (!file) { console.error('usage: npm run tune -- diagram.trace [--time seconds] [--dry]'); process.exit(2); }
  tune(path.resolve(file), { time: opt('--time', 60), dry: args.includes('--dry') }).catch(e => { console.error(e.message); process.exit(1); });
}
