#!/usr/bin/env node
// How long each diagram takes to draw, and how that compares with the last saved run.
//
//   npm run bench                          every diagram once, compared with bench/baseline.json
//   npm run bench -- --runs 3              the median of three runs each (steadier, three times as long)
//   npm run bench -- --only holdout,cases  some sets (cases, simple, playground, features, holdout, holdout-full, fixtures)
//   npm run bench -- --jobs 2              how many diagrams are drawn at once (default: half the cores)
//   npm run bench -- --save                ... and make this run the baseline
//   npm run bench -- --json out.json       ... and write every time as JSON
//
// Times depend on the machine and on how busy it is: compare runs made on the same machine with the same --jobs.
// The baseline is local (bench/ is not in git).
const fs = require('fs');
const path = require('path');
const { listFiles, draw } = require('./drawings.js');

const root = path.join(__dirname, '..');
const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : def; };

async function main() {
  const only = opt('--only', null), runs = +opt('--runs', 1), jobs = opt('--jobs', null);
  const files = listFiles(root, only && only.split(','));
  const t0 = Date.now();
  const res = await draw(root, files, { runs, ...(jobs ? { jobs: +jobs } : {}) });
  const wall = (Date.now() - t0) / 1000;
  const basePath = path.join(root, 'bench/baseline.json');
  const base = fs.existsSync(basePath) ? JSON.parse(fs.readFileSync(basePath, 'utf8')) : null;
  const ms = v => v == null ? '      -' : `${Math.round(v)}`.padStart(7);
  const pct = (a, b) => b ? `${a >= b ? '+' : ''}${Math.round((a - b) / b * 100)}%`.padStart(6) : '';

  // the totals, set by set
  const sets = {};
  for (const r of Object.values(res)) {
    const s = sets[r.set] = sets[r.set] || { n: 0, ms: 0, base: 0, slowest: 0 };
    s.n++; s.ms += r.ms || 0; s.slowest = Math.max(s.slowest, r.ms || 0);
    if (base && base.times[r.file] != null) s.base += base.times[r.file];
  }
  console.log(`\n${files.length} diagrams, ${runs} run${runs > 1 ? 's' : ''} each, ${wall.toFixed(0)}s in all${base ? `  (compared with the baseline of ${base.date})` : ''}\n`);
  console.log('  set              diagrams   total ms  slowest ms' + (base ? '   baseline   change' : ''));
  for (const [name, s] of Object.entries(sets)) console.log(`  ${name.padEnd(16)} ${String(s.n).padStart(8)} ${ms(s.ms).padStart(10)} ${ms(s.slowest).padStart(11)}` + (base ? `${ms(s.base).padStart(11)} ${pct(s.ms, s.base)}` : ''));

  // the ten slowest, and the ones that changed most
  const rows = Object.values(res).sort((a, b) => (b.ms || 0) - (a.ms || 0));
  console.log('\n  slowest                                         ms  nodes links' + (base ? '  baseline  change' : ''));
  for (const r of rows.slice(0, 10)) console.log(`  ${r.file.padEnd(44)} ${ms(r.ms)} ${String(r.nodes ?? '-').padStart(6)} ${String(r.links ?? '-').padStart(5)}` + (base ? `${ms(base.times[r.file])}  ${pct(r.ms, base.times[r.file])}` : ''));
  if (base) {
    const moved = rows.filter(r => base.times[r.file] > 200 && Math.abs(r.ms - base.times[r.file]) / base.times[r.file] > 0.25);
    if (moved.length) {
      console.log('\n  more than 25% from the baseline (diagrams over 200 ms)');
      for (const r of moved) console.log(`  ${r.file.padEnd(44)} ${ms(r.ms)} ${ms(base.times[r.file])}  ${pct(r.ms, base.times[r.file])}`);
    }
  }
  const failed = rows.filter(r => r.error);
  for (const r of failed) console.log(`\n  ${r.file}: ${r.error}`);

  const times = Object.fromEntries(rows.map(r => [r.file, r.ms]));
  const record = { date: new Date().toISOString().slice(0, 16).replace('T', ' '), runs, jobs: jobs ? +jobs : null, times };
  const jsonAt = opt('--json', null);
  if (jsonAt) fs.writeFileSync(jsonAt, JSON.stringify(record, null, 1));
  if (args.includes('--save')) {
    fs.mkdirSync(path.dirname(basePath), { recursive: true });
    // a run of some sets updates their times and keeps the others'
    const merged = base && only ? { ...record, times: { ...base.times, ...times } } : record;
    fs.writeFileSync(basePath, JSON.stringify(merged, null, 1));
    console.log(`\nbaseline saved to ${path.relative(process.cwd(), basePath)}`);
  }
  if (failed.length) process.exit(1);
}
main().catch(e => { console.error(e); process.exit(1); });
