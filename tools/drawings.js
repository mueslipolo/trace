// Draws a set of diagrams with the engine of a given tree (this one, or a git ref checked out elsewhere), in
// parallel, for tools/bench.js (how long each takes) and tools/diff-drawings.js (what each looks like). Each diagram
// gives its compile time (the median of `runs`), a hash of its geometry (boxes, zones, links, labels) and a hash of its
// picture (the standalone SVG, light), and, with outDir, the SVG itself.
//
// Run as a worker: node tools/drawings.js --worker <root> <outDir|-> <runs> <file>...  (one JSON line per diagram)
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

// the diagrams every tool looks at, by set, relative to the repository's root
const SETS = {
  cases: 'examples/cases', simple: 'examples/cases/simple', playground: 'examples/playground', features: 'examples/features',
  holdout: 'examples/holdout', 'holdout-full': 'examples/holdout/full', fixtures: 'test/fixtures',
};
function listFiles(root, only = null) {
  const out = [];
  for (const [set, dir] of Object.entries(SETS)) {
    if (only && !only.includes(set)) continue;
    const abs = path.join(root, dir);
    if (!fs.existsSync(abs)) continue;
    for (const f of fs.readdirSync(abs).filter(f => f.endsWith('.trace')).sort()) out.push(path.join(dir, f));
  }
  return out;
}
const setOf = file => Object.entries(SETS).filter(([, d]) => path.dirname(file) === d).map(([s]) => s)[0] || 'other';

// the drawing's geometry, rounded to a tenth of a pixel: what a layout change moves
function geometry(rm) {
  const r = v => Math.round(v * 10) / 10;
  return JSON.stringify([
    rm.nodes.map(n => [n.id, r(n.x), r(n.y), r(n.w), r(n.h)]),
    rm.frames.map(f => [f.f && f.f.id, r(f.x), r(f.y), r(f.w), r(f.h)]),
    rm.edges.map(e => [(e.pts || []).map(p => [r(p.x), r(p.y)]), e.lab ? [r(e.lab.x), r(e.lab.y)] : null]),
  ]);
}
const hash = s => crypto.createHash('sha1').update(s).digest('hex').slice(0, 12);

async function worker([root, outDir, runs, ...files]) {
  // the engine, its text measure and ELK as the tree at `root` has them (its package's main: src/trace.js today)
  const engine = require(path.resolve(root));
  const { measure } = require(path.join(root, 'tools/measure.js'));
  const ELK = require(path.join(root, 'node_modules/elkjs'));
  for (const file of files) {
    const src = fs.readFileSync(path.join(root, file), 'utf8');
    const times = [];
    let res = null, error = null;
    for (let k = 0; k < +runs; k++) {
      const t = process.hrtime.bigint();
      try { res = await engine.compile(src, measure, ELK, {}); } catch (e) { error = String(e && e.message || e); break; }
      times.push(Number(process.hrtime.bigint() - t) / 1e6);
    }
    const line = { file, set: setOf(file), ms: times.length ? times.sort((a, b) => a - b)[times.length >> 1] : null, error };
    if (res && !error) {
      const svg = res.standalone ? res.standalone('light') : res.svg;
      Object.assign(line, { nodes: res.rm.nodes.length, links: res.rm.edges.length, errors: res.errors.length, geo: hash(geometry(res.rm)), pic: hash(svg) });
      if (outDir !== '-') {
        const to = path.join(outDir, file.replace(/\.trace$/, '.svg'));
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.writeFileSync(to, svg);
      }
    }
    process.stdout.write(JSON.stringify(line) + '\n');
  }
}

// draws `files` with the engine at `root`, in `jobs` processes; resolves to { file: line }
function draw(root, files, { outDir = null, runs = 1, jobs = Math.max(1, require('os').cpus().length >> 1), onLine = null } = {}) {
  const chunks = Array.from({ length: Math.min(jobs, files.length) }, () => []);
  // the slow sets spread over every process (files in order would put all the held-out diagrams in one)
  files.forEach((f, i) => chunks[i % chunks.length].push(f));
  const out = {};
  return Promise.all(chunks.map(chunk => new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [__filename, '--worker', root, outDir || '-', String(runs), ...chunk], { stdio: ['ignore', 'pipe', 'inherit'] });
    let buf = '';
    p.stdout.on('data', d => {
      buf += d;
      let k;
      while ((k = buf.indexOf('\n')) >= 0) {
        const line = JSON.parse(buf.slice(0, k));
        buf = buf.slice(k + 1);
        out[line.file] = line;
        if (onLine) onLine(line);
      }
    });
    p.on('error', reject);
    p.on('close', code => code === 0 ? resolve() : reject(new Error(`a drawing process stopped with code ${code}`)));
  }))).then(() => out);
}

if (require.main === module && process.argv[2] === '--worker') worker(process.argv.slice(3)).catch(e => { console.error(e); process.exit(1); });
module.exports = { SETS, listFiles, draw, geometry };
