#!/usr/bin/env node
// Usage: node tools/render-all.js [--root docs] [--check] [--png] [--dark | --light] [--no-embed-fonts]
// Draws every .trace file under the root next to itself (name.svg, or name.png with --png) and prints the path of
// each file it wrote on stdout, one per line; everything else goes to stderr. Run from the repository to document.
//   an SVG carries the faces of its fonts it uses, cut to its characters, so it looks the same offline;
//   --no-embed-fonts leaves them to the viewer's fonts
//   --check   draws in memory and writes nothing; exits 3 when an image is missing or differs from its source
//   exit      0 ok, 1 a diagram has errors (printed as file:line: message), 2 bad usage, 3 stale in --check
// A pipeline calls this through ci/publish.sh; docs/ci-integration.md explains how.
const fs = require('fs');
const path = require('path');
const ELK = require('elkjs/lib/elk.bundled.js');
const { compile } = require('../src/trace.js');
const { measure } = require('./measure.js');
const { toPng, available } = require('./png.js');
const { withFonts } = require('./fonts.js');

const SKIP = new Set(['node_modules', '.git', 'dist', 'out']);
const USAGE = 'Usage: ' + (process.env.TRACE_CMD || 'node tools/render-all.js') + ' [--root docs] [--check] [--png] [--dark | --light] [--no-embed-fonts]';

function findTrace(dir, out = []) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return out; }
  for (const e of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP.has(e.name)) findTrace(p, out); }
    else if (e.name.endsWith('.trace')) out.push(p);
  }
  return out;
}

async function renderAll({ root = 'docs', check = false, png = false, theme = null, fonts = true } = {}) {
  const res = { written: [], stale: [], errors: [], found: 0 };
  for (const file of findTrace(root)) {
    res.found++;
    const out = file.replace(/\.trace$/, png ? '.png' : '.svg');
    const r = await compile(fs.readFileSync(file, 'utf8'), measure, ELK, {});
    if (r.errors.length) { for (const e of r.errors) res.errors.push(`${file}:${e.line}: ${e.msg}`); continue; }
    if (r.empty) { res.errors.push(`${file}:1: nothing to draw: write at least one node or link`); continue; }
    // a PNG has no media queries to follow: it is light unless --dark
    const svg = r.standalone(png ? (theme || 'light') : theme);
    const data = png ? toPng(svg, { zoom: 1.5, dark: theme === 'dark' }) : Buffer.from(fonts ? await withFonts(svg) : svg);
    const have = fs.existsSync(out) ? fs.readFileSync(out) : null;
    if (have && have.equals(data)) continue;
    if (check) res.stale.push(out);
    else { fs.writeFileSync(out, data); res.written.push(out); }
  }
  return res;
}

async function main(argv) {
  const args = argv.slice();
  const flag = f => { const i = args.indexOf(f); if (i < 0) return false; args.splice(i, 1); return true; };
  const check = flag('--check'), png = flag('--png'), dark = flag('--dark'), light = flag('--light'), plainFonts = flag('--no-embed-fonts');
  let root = 'docs';
  const ri = args.indexOf('--root');
  if (ri >= 0) { root = args[ri + 1]; args.splice(ri, 2); }
  if (args.length || !root || (dark && light)) { console.error(USAGE); return 2; }
  if (png && !available()) { console.error('PNG output needs @resvg/resvg-js: run npm install'); return 2; }
  const res = await renderAll({ root, check, png, theme: dark ? 'dark' : light ? 'light' : null, fonts: !plainFonts });
  if (!res.found) console.error(`no .trace files under ${root}: nothing to draw`);
  for (const e of res.errors) console.error(e);
  for (const s of res.stale) console.error(`${s} is out of date: render it again (see docs/ci-integration.md: Run it by hand) and commit it`);
  for (const w of res.written) console.log(w);
  return res.errors.length ? 1 : res.stale.length ? 3 : 0;
}

if (require.main === module) main(process.argv.slice(2)).then(c => process.exit(c), e => { console.error(e.stack || e.message); process.exit(1); });
module.exports = { renderAll, findTrace, main };
