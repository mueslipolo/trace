#!/usr/bin/env node
// What a change does to the drawings: every diagram drawn by the engine at a git ref and by the working tree, compared
// by geometry (boxes, zones, links, labels) and by picture (the SVG). Those that differ are listed, and shown before and
// after, side by side, in dist/diff.html: the page the owner reviews before an engine change is committed.
//
//   npm run diff                       against HEAD (what the uncommitted changes do)
//   npm run diff -- main~3             against another ref
//   npm run diff -- --only holdout     some sets (as tools/bench.js)
//   npm run diff -- --check            exit 1 when any drawing differs (a change meant to change nothing)
//   npm run diff -- --out file.html    write the page elsewhere
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { listFiles, draw } = require('./drawings.js');

const root = path.join(__dirname, '..');
const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : def; };
const valued = new Set(['--only', '--out']);
const ref = args.find((a, i) => !a.startsWith('--') && !valued.has(args[i - 1])) || 'HEAD';
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// sorts the diagrams by what changed between two runs of draw(): moved (geometry), drawn differently (the same
// geometry, another picture), new (not drawn before), failing (no drawing now)
function compare(files, a, b) {
  const geo = [], pic = [], added = [], failed = [];
  for (const f of files) {
    const x = a[f], y = b[f];
    if (y.error) failed.push([f, y.error]);
    else if (!x) added.push(f);
    else if (x.error || x.geo !== y.geo) geo.push(f);
    else if (x.pic !== y.pic) pic.push(f);
  }
  return { geo, pic, added, failed };
}

// the after picture with every line it draws that the before picture does not (a path, by its class and its d) gone
// over again in a wide translucent red, in place, so a change of a few pixels is seen at once
function markChanged(before, after) {
  const key = el => (/\bclass="([^"]*)"/.exec(el) || [])[1] + '|' + (/\bd="([^"]*)"/.exec(el) || [])[1];
  const had = new Set((before.match(/<path\b[^>]*\/>/g) || []).map(key));
  return after.replace(/<path\b[^>]*\/>/g, el => had.has(key(el)) || !/\bd="/.test(el) ? el
    : `${el}<path d="${/\bd="([^"]*)"/.exec(el)[1]}" fill="none" stroke="#e5484d" stroke-width="6" stroke-opacity=".45" stroke-linecap="round" stroke-linejoin="round"/>`);
}

async function main() {
  const sha = git('rev-parse', '--short', ref);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'trace-diff-'));
  const before = path.join(tmp, 'tree');
  // the engine as it was at the ref, in a worktree of its own (with this tree's node_modules)
  git('worktree', 'add', '--detach', '--quiet', before, sha);
  try {
    fs.symlinkSync(path.join(root, 'node_modules'), path.join(before, 'node_modules'), 'dir');
    const only = opt('--only', null);
    // the diagrams of the working tree; those that did not exist at the ref are new, not changed
    const files = listFiles(root, only && only.split(','));
    const old = new Set(listFiles(before, only && only.split(',')));
    const svgA = path.join(tmp, 'a'), svgB = path.join(tmp, 'b');
    const jobs = Math.max(1, os.cpus().length >> 1);
    const [a, b] = await Promise.all([draw(before, files.filter(f => old.has(f)), { outDir: svgA, jobs }), draw(root, files, { outDir: svgB, jobs })]);
    const { geo, pic, added, failed } = compare(files, a, b);
    const same = files.length - geo.length - pic.length - added.length - failed.length;
    console.log(`\n${files.length} diagrams against ${ref} (${sha}): ${same} the same, ${geo.length} moved, ${pic.length} drawn differently, ${added.length} new${failed.length ? `, ${failed.length} failing` : ''}`);
    if (geo.length) console.log('\nmoved (the layout changed):\n' + geo.map(f => '  ' + f).join('\n'));
    if (pic.length) console.log('\ndrawn differently (the same layout):\n' + pic.map(f => '  ' + f).join('\n'));
    if (added.length) console.log('\nnew:\n' + added.map(f => '  ' + f).join('\n'));
    for (const [f, e] of failed) console.log(`\nfailing: ${f}: ${e}`);

    // the page: each changed drawing before and after, each in an <img> of its own (two SVGs of one diagram share
    // their marker ids: inlined side by side, one would take the other's arrowheads)
    const read = (dir, f) => { const p = path.join(dir, f.replace(/\.trace$/, '.svg')); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null; };
    const img = svg => svg ? `<img alt="" src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}">` : '<p class="none">none</p>';
    const card = (f, kind) => {
      const before = read(svgA, f), after = read(svgB, f);
      return `<section><h2>${esc(f)} <span>${kind}</span></h2><div class="ab"><figure><figcaption>Before (${esc(sha)})</figcaption>${img(before)}</figure><figure><figcaption>After, every line that changed marked in red</figcaption>${img(before && after ? markChanged(before, after) : after)}</figure></div></section>`;
    };
    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Trace: drawings changed since ${esc(sha)}</title>
<style>body{margin:0;font:15px/1.5 Inter,system-ui,sans-serif;background:#eceef2;color:#1d2330}main{max-width:1600px;margin:auto;padding:24px 16px}
h1{font-size:26px;margin:0 0 6px}p{margin:0 0 10px;color:#5d6677}section{background:#fff;border-radius:8px;padding:12px 14px;margin:14px 0}
h2{font-size:15px;margin:0 0 8px}h2 span{font-weight:400;color:#5d6677}.ab{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr));gap:12px}
figure{margin:0}figcaption{font-size:13px;color:#5d6677;margin-bottom:4px}img{display:block;max-width:100%;height:auto;border:1px solid #e3e6ec;border-radius:4px}.none{font-style:italic}</style></head>
<body><main><h1>Drawings changed since ${esc(sha)}</h1><p>${files.length} diagrams: ${same} the same, ${geo.length} moved, ${pic.length} drawn differently, ${added.length} new.</p>
${geo.map(f => card(f, 'moved')).join('')}${pic.map(f => card(f, 'drawn differently')).join('')}${added.map(f => card(f, 'new')).join('')}</main></body></html>`;
    const out = path.resolve(opt('--out', path.join(root, 'dist/diff.html')));
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, html);
    console.log(`\npage: ${path.relative(process.cwd(), out)}`);
    if (failed.length || (args.includes('--check') && (geo.length || pic.length))) process.exitCode = 1;
  } finally {
    git('worktree', 'remove', '--force', before);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
if (require.main === module) main().catch(e => { console.error(e.message || e); process.exit(1); });
module.exports = { compare, markChanged };
