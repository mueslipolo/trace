#!/usr/bin/env node
// Mermaid's drawings of the held-out set, scored as Trace's are: each <name>.mmd laid out by Mermaid (the version in
// package.json, as the comparison page draws it) in headless Chromium, read back from its SVG (boxes, zones, links,
// labels) and given to drawingCost and to the counts of npm run metrics. Dev only: Playwright drives the browser.
//
//   npm run score:mermaid                       every held-out flowchart; writes metrics/mermaid.json
//   npm run score:mermaid -- --only gitaly-clients
//   npm run score:mermaid -- --chromium /usr/bin/chromium   (or TRACE_CHROMIUM; else Playwright's own Chromium)
//   npm run score:mermaid -- --shot <dir>       each drawing as a PNG, what was read back drawn over it
//
// What is read and how it is scored, so the two sides are judged alike:
//   - Mermaid's own parser gives the nodes in the order they were written, the links with their two ends and the
//     zones (subgraphs) with what they hold; the SVG gives where each is drawn.
//   - Mermaid draws its links as curves: each is scored as Trace scores its own curves (a data model's links), with
//     no bends, its crossings wherever two lines meet. Its labels sit on their links, as Trace's own on-link labels.
//   - A flow written bottom to top or right to left is mirrored first, so a link drawn against the written order
//     reads as it does in Trace.
//   - Zone titles are not judged (Mermaid puts its own top centre, always).
// Only flowcharts are read (sequence and architecture diagrams are listed as skipped). Text widths come from the
// fonts of the machine's Chromium, so the numbers can differ a little from one machine to another.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const { measureOne } = require('./metrics.js');
const { drawingCost } = require('../src/trace.js');

const arg = (k, d) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : d; };
const HOLD = path.join(root, 'examples/holdout');
const OUT = path.join(root, 'metrics/mermaid.json');
const HARD = ['through', 'overlap', 'labels', 'nodeOverlap', 'frameCover'];

// in the page: one diagram parsed, drawn and read back (coordinates in the SVG's own frame, its viewBox at 0, 0)
async function readBack([src, rid, shot]) {
  /* global mermaid, document */
  let diag;
  try { diag = await mermaid.mermaidAPI.getDiagramFromText(src); } catch (e) { return { skip: 'Mermaid cannot read it: ' + e.message }; }
  if (diag.type !== 'flowchart-v2' && diag.type !== 'flowchart') return { skip: `a ${diag.type} diagram (only flowcharts are read)` };
  const db = diag.db;
  const { svg } = await mermaid.render(rid, src);
  const c = document.getElementById('c');
  c.innerHTML = svg;
  const el = c.querySelector('svg'), vb = el.viewBox.baseVal;
  const M = e => el.getScreenCTM().inverse().multiply(e.getScreenCTM());
  const pt = (m, x, y) => ({ x: m.a * x + m.c * y + m.e - vb.x, y: m.b * x + m.d * y + m.f - vb.y });
  const box = e => { const b = e.getBBox(), m = M(e), p = pt(m, b.x, b.y), q = pt(m, b.x + b.width, b.y + b.height); return { x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), w: Math.abs(q.x - p.x), h: Math.abs(q.y - p.y) }; };
  const nodes = [];
  for (const g of el.querySelectorAll('g.node')) { const m = g.id.match(new RegExp('^' + rid + '-flowchart-(.*)-\\d+$')); if (m) nodes.push({ id: m[1], ...box(g) }); }
  const frames = [];
  for (const g of el.querySelectorAll('g.cluster')) { const r = g.querySelector('rect'); if (r) frames.push({ id: g.id.slice(rid.length + 1), ...box(r) }); }
  const paths = new Map([...el.querySelectorAll('path.flowchart-link')].map(p => [p.dataset.id, p]));
  const labels = new Map([...el.querySelectorAll('g.edgeLabel g.label')].map(l => [l.dataset.id, l]));
  const edges = [];
  for (const e of db.getEdges()) {
    const p = paths.get(e.id);
    if (!p) continue;
    // the curve as drawn, a point every 6px or so
    const m = M(p), L = p.getTotalLength(), N = Math.max(8, Math.ceil(L / 6)), pts = [];
    for (let i = 0; i <= N; i++) { const q = p.getPointAtLength(L * i / N); pts.push(pt(m, q.x, q.y)); }
    const l = labels.get(e.id), lb = l && (l.textContent || '').trim() ? box(l) : null;
    edges.push({ a: e.start, b: e.end, text: (e.text || '').trim(), pts, lab: lb && lb.w > 0 ? lb : null });
  }
  if (shot) {
    // what was read, drawn over the drawing: boxes red, zones blue, label boxes orange, the links' points green
    const ns = 'http://www.w3.org/2000/svg', g = document.createElementNS(ns, 'g');
    g.setAttribute('transform', `translate(${vb.x},${vb.y})`);
    const mk = (tag, at) => { const n = document.createElementNS(ns, tag); for (const k in at) n.setAttribute(k, at[k]); g.appendChild(n); };
    const R = (b, col) => mk('rect', { x: b.x, y: b.y, width: b.w, height: b.h, fill: 'none', stroke: col, 'stroke-width': 2 });
    nodes.forEach(b => R(b, 'red')); frames.forEach(b => R(b, 'blue'));
    for (const e of edges) { if (e.lab) R(e.lab, 'orange'); e.pts.forEach((p, i) => { if (!(i % 4)) mk('circle', { cx: p.x, cy: p.y, r: 2, fill: 'green' }); }); }
    el.appendChild(g);
    el.style.maxWidth = 'none';
    el.style.width = vb.width + 'px';
  }
  return { nodes, frames, edges, order: [...db.getVertices().keys()], subs: db.getSubGraphs().map(s => ({ id: s.id, nodes: s.nodes })), dir: db.getDirection(), w: vb.width, h: vb.height };
}

// what was read, as a drawing the score reads (the shape of Trace's own: nodes, frames, edges, the model's order)
function asDrawing(got) {
  const flipY = got.dir === 'BT', flipX = got.dir === 'RL';
  const fl = b => ({ ...b, x: flipX ? got.w - b.x - (b.w || 0) : b.x, y: flipY ? got.h - b.y - (b.h || 0) : b.y });
  const zone = new Map(got.subs.map(s => [s.id, { id: s.id, type: 'frame', title: null, parent: null }]));
  const parentOf = new Map();
  for (const s of got.subs) for (const m of s.nodes) { if (zone.has(m)) zone.get(m).parent = zone.get(s.id); else parentOf.set(m, zone.get(s.id)); }
  return {
    nodes: got.nodes.map(b => ({ ...fl(b), kind: 'box', tags: [], parent: parentOf.get(b.id) || null })),
    frames: got.frames.filter(f => zone.has(f.id)).map(f => ({ ...fl(f), f: zone.get(f.id) })),
    edges: got.edges.map(e => {
      const pts = e.pts.map(fl), lab = e.lab && fl(e.lab);
      return { e: { a: e.a, b: e.b, label: e.text, lab: lab ? { w: lab.w, h: lab.h, lines: [e.text] } : null }, pts, bez: pts, lab: lab ? { x: lab.x, y: lab.y, anchor: 'start', on: true } : null };
    }),
    width: got.w, height: got.h,
    model: { nodes: new Map(got.order.map(id => [id, {}])), direction: got.dir === 'LR' || got.dir === 'RL' ? 'RIGHT' : 'DOWN' },
  };
}

async function launch(chromium) {
  const exe = arg('--chromium', process.env.TRACE_CHROMIUM);
  if (exe) return chromium.launch({ executablePath: exe, args: ['--no-sandbox'] });
  try { return await chromium.launch(); } catch (e) {
    for (const p of ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome']) if (fs.existsSync(p)) return chromium.launch({ executablePath: p, args: ['--no-sandbox'] });
    throw new Error('no Chromium found: run npx playwright install chromium, or give one with --chromium <path>');
  }
}

async function main() {
  const { chromium } = require('playwright-core');
  const version = require('mermaid/package.json').version;
  const only = arg('--only', null), shot = arg('--shot', null);
  if (shot) fs.mkdirSync(shot, { recursive: true });
  const browser = await launch(chromium);
  const page = await browser.newPage();
  await page.setContent('<html><body><div id="c"></div></body></html>');
  await page.addScriptTag({ path: require.resolve('mermaid/dist/mermaid.min.js') });
  // as the comparison page draws it (light)
  await page.evaluate(() => mermaid.initialize({ startOnLoad: false, theme: 'default', securityLevel: 'strict', flowchart: { useMaxWidth: false } }));
  const names = fs.readdirSync(HOLD).filter(f => f.endsWith('.mmd')).map(f => f.slice(0, -4)).filter(n => !only || n === only).sort();
  const rows = [], skipped = [];
  let k = 0;
  for (const name of names) {
    const got = await page.evaluate(readBack, [fs.readFileSync(path.join(HOLD, name + '.mmd'), 'utf8'), 'm' + (k++), !!shot]);
    if (shot && !got.skip) await page.locator('#c svg').screenshot({ path: path.join(shot, name + '.png') });
    if (got.skip) { skipped.push({ name, why: got.skip }); console.log(`${name.padEnd(30)} skipped: ${got.skip}`); continue; }
    const rm = asDrawing(got), m = measureOne({ rm });
    const row = { name, cost: Math.round(drawingCost(rm) * 10) / 10, crossings: m.crossings, ...Object.fromEntries(HARD.map(h => [h, m[h]])) };
    rows.push(row);
    console.log(`${name.padEnd(30)} cost ${String(row.cost).padStart(6)}  ${HARD.filter(h => row[h]).map(h => `${h} ${row[h]}`).join(', ')}`);
  }
  await browser.close();
  if (only) return;
  fs.writeFileSync(OUT, JSON.stringify({ mermaid: version, note: 'npm run score:mermaid: the held-out flowcharts as Mermaid draws them, scored by drawingCost (tools/mermaid-score.js says how)', rows, skipped }, null, 1) + '\n');
  console.log(`\n${rows.length} flowcharts scored, ${skipped.length} skipped: ${path.relative(root, OUT)}`);
}

if (require.main === module) main().catch(e => { console.error(e.message || e); process.exit(1); });
module.exports = { asDrawing };
