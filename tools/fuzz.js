#!/usr/bin/env node
// Random diagrams, seeded, through every rule a drawing must keep: what the examples do not try, a fuzzer finds.
// Each seed gives one diagram (the same at every run): boxes of every kind, zones in zones, links of every kind with
// labels, and on some seeds the hints (a direction, a tree, gather, a label's place). Each is drawn and checked:
//   - it draws, without an error and in time;
//   - drawingFaults (boxes on top of each other, a zone over a box not its own, zones on top of each other, a slanted
//     link, a link through a box, a link turning within 10px of its box) all zero;
//   - no tidy-up step undone by the safety net;
//   - no arrowhead on a curve, no loose end in a merged line (test/svg-paths.js).
//
//   npm run fuzz                         seeds 1 to 100
//   npm run fuzz -- --from 500 --n 300   seeds 500 to 799
//   npm run fuzz -- --seed 42            one seed, its source printed
//   npm run fuzz -- --save               each diagram with a fault written to test/fixtures/fuzz-<seed>.trace
//   npm run fuzz -- --jobs 4 --timeout 60
// Exits 1 when any diagram has a fault.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const root = path.join(__dirname, '..');

function rng(seed) {
  let h = seed >>> 0 || 1;
  return () => { h = h + 0x6D2B79F5 | 0; let t = Math.imul(h ^ h >>> 15, 1 | h); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

const WORDS = ['api', 'web', 'auth', 'billing', 'cache', 'queue', 'worker', 'search', 'gateway', 'proxy', 'ledger', 'mail',
  'report', 'export', 'import', 'audit', 'login', 'catalog', 'cart', 'orders', 'stock', 'ship', 'notify', 'metrics', 'logs', 'backup'];
const NOTES = ['Go service', 'Postgres 16', 'nginx, TLS', 'two replicas', 'Kafka topic', 'S3 bucket', 'cron, nightly', 'Redis 7', 'Python, FastAPI'];
const PORTS = ['443/tcp', '80/tcp', '5432/tcp', '6379/tcp', '9092/tcp', '22/tcp', '514/udp', '8443/tcp, mTLS', 'gRPC 50051/tcp'];
const COLOURS = ['green', 'blue', 'orange', 'purple', 'grey'];

// one diagram from a seed
function generate(seed) {
  const r = rng(seed);
  const pick = a => a[Math.floor(r() * a.length)], chance = p => r() < p, int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const hints = chance(0.4);
  const n = int(3, 18);
  const ids = Array.from({ length: n }, (_, i) => `${WORDS[(i * 7 + seed) % WORDS.length]}${i}`);
  const lines = [];
  if (hints && chance(0.5)) lines.push(`direction ${pick(['down', 'right'])}`);
  // a tree on some seeds: each node below the first linked from one before it, and nothing else
  if (hints && chance(0.15)) {
    lines.push('tree');
    for (const id of ids) lines.push(`${id}: ${id}${chance(0.4) ? ' | ' + pick(NOTES) : ''}`);
    for (let i = 1; i < n; i++) lines.push(`${ids[int(0, i - 1)]} -> ${ids[i]}`);
    return lines.join('\n') + '\n';
  }
  // zones: up to four, one of them perhaps inside another; each node in one zone or none
  const zones = [];
  for (let z = 0, k = chance(0.7) ? int(1, 4) : 0; z < k; z++) zones.push({ id: `zone${z}`, title: `${pick(WORDS)} zone`, colour: pick(COLOURS), parent: z && chance(0.25) ? zones[int(0, z - 1)] : null, items: [] });
  const decl = id => {
    const kind = chance(0.6) ? '' : pick(['store ', 'engine ', 'pill ', 'state ', 'box ']);
    return `${kind}${id}: ${id.replace(/\d+$/, '')}${chance(0.4) ? ' | ' + pick(NOTES) : ''}`;
  };
  const free = [];
  for (const id of ids) (zones.length && chance(0.65) ? pick(zones).items : free).push(decl(id));
  const block = (z, ind) => {
    const out = [`${ind}frame ${z.id} "${z.title}" [${z.colour}] {`];
    for (const it of z.items) out.push(`${ind}  ${it}`);
    for (const c of zones.filter(c => c.parent === z)) out.push(...block(c, ind + '  '));
    out.push(`${ind}}`);
    return out;
  };
  lines.push(...free);
  // a zone with nothing in it (and no zone in it) is left out
  const full = z => z.items.length || zones.some(c => c.parent === z && full(c));
  for (const z of zones.filter(z => !z.parent && full(z))) lines.push(...block(z, ''));
  // links: a connected spine, then a few more, some of them into one node from many
  const ops = ['->', '->', '->', '-->', '<->', '--', '==>', '-x', '<-'];
  const link = (a, b) => {
    const op = hints ? pick(ops) : pick(ops.filter(o => o !== '==>' && o !== '<-'));
    const tags = [];
    if (chance(0.15)) tags.push(pick(['ok', 'bad', 'muted', 'dashed']));
    if (hints && chance(0.1)) tags.push(pick(['label-end', 'label-start', 'gather']));
    const lab = chance(0.5) ? (hints && chance(0.15) ? `eth0 | ${pick(PORTS)} | eth1` : pick(PORTS)) : '';
    return `${a} ${op} ${b}${lab || tags.length ? ' :' : ''}${lab ? ' ' + lab : ''}${tags.length ? ` [${tags.join(' ')}]` : ''}`;
  };
  const seen = new Set();
  const add = (a, b) => { const k = a < b ? a + b : b + a; if (a === b || seen.has(k)) return; seen.add(k); lines.push(link(a, b)); };
  for (let i = 1; i < n; i++) add(ids[int(0, i - 1)], ids[i]);
  for (let k = int(0, Math.ceil(n / 2)); k > 0; k--) add(pick(ids), pick(ids));
  if (chance(0.25)) { const hub = pick(ids); for (const id of ids) if (chance(0.35)) add(id, hub); }
  return lines.join('\n') + '\n';
}

// what is wrong with one drawn diagram: a list of short strings, empty when it keeps every rule
function check(res) {
  const { drawingFaults } = require(path.join(root, 'src/trace.js'));
  const { headsOnCurves, looseEnds } = require(path.join(root, 'test/svg-paths.js'));
  const out = [];
  for (const e of res.errors || []) out.push(`error: ${e.message || e}`);
  const f = drawingFaults(res.rm);
  for (const [k, v] of Object.entries(f)) if (v) out.push(`${k} ${v}`);
  for (const u of res.rm.undone || []) out.push(`undone ${u}`);
  for (const h of headsOnCurves(res.svg)) out.push(`head on a curve at (${h.point.x}, ${h.point.y})`);
  for (const l of looseEnds(res)) out.push(`loose end at (${l.point.x}, ${l.point.y})`);
  return out;
}

async function worker(seeds) {
  const { compile } = require(path.join(root, 'src/trace.js'));
  const { measure } = require(path.join(root, 'tools/measure.js'));
  const ELK = require(path.join(root, 'node_modules/elkjs'));
  for (const seed of seeds) {
    const src = generate(seed), t = Date.now();
    let faults;
    try { faults = check(await compile(src, measure, ELK, {})); } catch (e) { faults = [`throws: ${String(e && e.message || e).split('\n')[0]}`]; }
    process.stdout.write(JSON.stringify({ seed, ms: Date.now() - t, faults }) + '\n');
  }
}

// the seeds drawn in `jobs` processes, each diagram given `timeout` seconds; resolves to [{ seed, ms, faults }]
function run(seeds, { jobs = Math.max(1, os.cpus().length >> 1), timeout = 90, onLine = null } = {}) {
  const queue = seeds.slice(), out = [];
  const one = () => new Promise(resolve => {
    const next = () => {
      if (!queue.length) return resolve();
      const seed = queue.shift();
      // one process per seed: a diagram that hangs is stopped and reported, the others go on
      const p = spawn(process.execPath, [__filename, '--worker', String(seed)], { stdio: ['ignore', 'pipe', 'inherit'] });
      let buf = '', done = false;
      const finish = line => { if (done) return; done = true; clearTimeout(timer); out.push(line); if (onLine) onLine(line); next(); };
      const timer = setTimeout(() => { p.kill('SIGKILL'); finish({ seed, ms: timeout * 1000, faults: [`no drawing after ${timeout}s`] }); }, timeout * 1000);
      p.stdout.on('data', d => { buf += d; });
      p.on('close', () => finish(buf.trim() ? JSON.parse(buf.trim().split('\n').pop()) : { seed, ms: 0, faults: ['the drawing process stopped'] }));
    };
    next();
  });
  return Promise.all(Array.from({ length: Math.min(jobs, seeds.length) }, one)).then(() => out.sort((a, b) => a.seed - b.seed));
}

async function main(args) {
  const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : def; };
  if (opt('--seed', null) != null) {
    const seed = +opt('--seed');
    process.stdout.write(generate(seed));
    const [r] = await run([seed], { jobs: 1, timeout: +opt('--timeout', 90) });
    console.log(`\nseed ${seed}, ${r.ms} ms: ${r.faults.length ? r.faults.join('; ') : 'no fault'}`);
    process.exitCode = r.faults.length ? 1 : 0;
    return;
  }
  const from = +opt('--from', 1), n = +opt('--n', 100);
  const seeds = Array.from({ length: n }, (_, i) => from + i);
  const jobs = opt('--jobs', null);
  let k = 0;
  const res = await run(seeds, { ...(jobs ? { jobs: +jobs } : {}), timeout: +opt('--timeout', 90), onLine: l => { k++; if (l.faults.length) console.log(`seed ${l.seed}: ${l.faults.join('; ')}`); else if (process.stdout.isTTY) process.stdout.write(`\r${k}/${n}`); } });
  const bad = res.filter(r => r.faults.length);
  const slow = res.slice().sort((a, b) => b.ms - a.ms).slice(0, 3);
  console.log(`\n${n} diagrams (seeds ${from} to ${from + n - 1}): ${bad.length} with a fault. Slowest: ${slow.map(r => `seed ${r.seed} ${(r.ms / 1000).toFixed(1)}s`).join(', ')}`);
  if (args.includes('--save')) for (const r of bad) {
    const to = path.join(root, `test/fixtures/fuzz-${r.seed}.trace`);
    fs.writeFileSync(to, `# found by tools/fuzz.js, seed ${r.seed}: ${r.faults.join('; ')}\n` + generate(r.seed));
    console.log(`written: ${path.relative(process.cwd(), to)}`);
  }
  process.exitCode = bad.length ? 1 : 0;
}

if (require.main === module) {
  if (process.argv[2] === '--worker') worker(process.argv.slice(3).map(Number)).catch(e => { console.error(e); process.exit(1); });
  else main(process.argv.slice(2)).catch(e => { console.error(e); process.exit(1); });
}
module.exports = { generate, check, run };
