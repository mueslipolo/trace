#!/usr/bin/env node
// Writes docs/how-tuning-works.md, the visual explanation of npm run tune, and its pictures in docs/images/tune/.
// The pictures are a real run of the engine's genetic search (tuneLayout) on one held-out diagram, with a seeded
// random source and a fixed number of generations, so the page is the same at every build.
// Run by npm run build:docs. One line of text per picture, no more.
const fs = require('fs');
const path = require('path');
const ELK = require('elkjs/lib/elk.bundled.js');
const { compile, tuneLayout, withTuned, drawingCost } = require('../src/trace.js');
const { measure } = require('./measure.js');
const { toPng, available } = require('./png.js');

const root = path.join(__dirname, '..');
const imgDir = path.join(root, 'docs/images/tune');
const OUT = path.join(root, 'docs/how-tuning-works.md');
const FILE = 'examples/holdout/online-boutique.trace';
const GENS = 8, POP = 12, SEED = 7;

// a small seeded random source (mulberry32): the same run every time
function seeded(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

async function draw(src, name, zoom = 0.9) {
  const res = await compile(src, measure, ELK, { idPrefix: 'tw' + name.replace(/\W/g, '') });
  if (res.errors.length) throw new Error(`${name}: ${res.errors[0].msg}`);
  fs.writeFileSync(path.join(imgDir, name + '.png'), toPng(res.standalone('light'), { zoom }));
  return { cost: drawingCost(res.rm), res };
}

// the best cost per generation, as a small line chart (an SVG drawn to PNG)
function chart(points, before) {
  const W = 520, H = 220, L = 52, R = 16, T = 18, B = 40;
  const max = Math.max(before, ...points), min = Math.min(...points) * 0.9;
  const x = i => L + (W - L - R) * (points.length === 1 ? 0 : i / (points.length - 1));
  const y = v => T + (H - T - B) * (1 - (v - min) / (max - min || 1));
  const font = 'font-family="Inter" font-size="12"';
  const o = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#fff"/>`];
  o.push(`<line x1="${L}" y1="${y(before)}" x2="${W - R}" y2="${y(before)}" stroke="#9aa3b2" stroke-dasharray="4 3"/>`);
  o.push(`<text x="${W - R}" y="${y(before) - 6}" text-anchor="end" ${font} fill="#5d6677">untuned ${before.toFixed(0)}</text>`);
  o.push(`<polyline fill="none" stroke="#f08c00" stroke-width="2.5" points="${points.map((v, i) => `${x(i)},${y(v)}`).join(' ')}"/>`);
  points.forEach((v, i) => o.push(`<circle cx="${x(i)}" cy="${y(v)}" r="3.5" fill="#f08c00"/>`));
  o.push(`<text x="${x(points.length - 1)}" y="${y(points[points.length - 1]) + 18}" text-anchor="end" ${font} fill="#1d2330" font-weight="600">best ${points[points.length - 1].toFixed(0)}</text>`);
  points.forEach((v, i) => o.push(`<text x="${x(i)}" y="${H - 14}" text-anchor="middle" ${font} fill="#5d6677">${i + 1}</text>`));
  o.push(`<text x="${L}" y="${H - 1}" ${font} fill="#5d6677">generation</text><text x="12" y="${T + 4}" ${font} fill="#5d6677">cost</text>`);
  o.push(`<line x1="${L}" y1="${T}" x2="${L}" y2="${H - B}" stroke="#c3c8d0"/><line x1="${L}" y1="${H - B}" x2="${W - R}" y2="${H - B}" stroke="#c3c8d0"/></svg>`);
  return o.join('');
}

const img = (name, alt, width = '100%') => `<img src="images/tune/${name}.png" alt="${alt}" width="${width}">`;
const code = s => '`' + s + '`';
const html = s => '<code>' + s.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</code>';
// a knob's name, short: a long row is its first members and a count
const short = label => label.replace(/rows ([^,]+)/, (m, r) => { const ids = r.split('+'); return ids.length > 3 ? `rows ${ids.slice(0, 2).join('+')}+… (${ids.length} boxes)` : m; });

(async () => {
  if (!available) { console.log('PNG output needs @resvg/resvg-js: run npm install'); return; }
  fs.mkdirSync(imgDir, { recursive: true });
  for (const f of fs.readdirSync(imgDir)) if (f.endsWith('.png')) fs.unlinkSync(path.join(imgDir, f));
  const src = fs.readFileSync(path.join(root, FILE), 'utf8');

  // the run
  const gens = [], children = [];
  const r = await tuneLayout(src, measure, ELK, { gens: GENS, pop: POP, random: seeded(SEED), onGeneration: g => gens.push(g), onChild: c => children.push(c) });
  const before = await draw(src, 'untuned');
  const after = await draw(withTuned(src, r.line), 'tuned');

  // the knobs: one setting at a time
  const knobs = [['direction right', 'direction right'], ['direction down', 'direction down'], ['spacing 0.8', 'tuned spacing 0.8'], ['spacing 1.35', 'tuned spacing 1.35']];
  const rowLine = (r.line.match(/rows [^,]+/) || [])[0], spanLine = (r.line.match(/span [^,]+/) || [])[0];
  if (rowLine) knobs.push([rowLine, 'tuned ' + rowLine]);
  if (rowLine && spanLine) knobs.push([`${rowLine}, ${spanLine}`, `tuned ${rowLine}, ${spanLine}`]);
  const knobCells = [];
  for (const [label, line] of knobs) {
    const name = 'knob-' + label.replace(/[^a-z0-9]+/gi, '-').replace(/-+$/, '');
    const d = await draw(withTuned(src, line), name, 0.6);
    knobCells.push({ label, name, cost: d.cost });
  }

  // the first generation: the drawings the search starts from
  const first = gens[0].people.slice().sort((a, b) => a.f - b.f).slice(0, 8);
  const genCells = [];
  for (const [k, p] of first.entries()) {
    const d = await draw(withTuned(src, p.line), `gen1-${k}`, 0.45);
    genCells.push({ name: `gen1-${k}`, cost: d.cost, line: p.line || '(nothing: the engine left to itself)' });
  }

  // a child: the first one whose parents differ and that improved on both
  const scoreOf = new Map(gens.flatMap(g => g.people.map(p => [p.line, p.f])));
  const kid = children.find(c => c.a !== c.b && scoreOf.has(c.child) && scoreOf.get(c.child) < Math.min(scoreOf.get(c.a) ?? Infinity, scoreOf.get(c.b) ?? Infinity)) || children[0];
  const pa = await draw(withTuned(src, kid.a), 'parent-a', 0.45), pb = await draw(withTuned(src, kid.b), 'parent-b', 0.45), pc = await draw(withTuned(src, kid.child), 'child', 0.45);
  // what each line really holds (a span only counts with its row, so a switch can be on and do nothing)
  const holds = (line, k) => { if (!k.includes(':')) return null; const [kind, ids] = k.split(':'); const m = line.match(new RegExp(kind + ' ([^,]+)')); return !!m && m[1].split(/[/+]/).length && (kind === 'rows' ? m[1].split('/').includes(ids) : m[1].split('+').includes(ids)); };
  const eff = (g, line, k) => k.includes(':') ? (holds(line, k) ? 'on' : 'off') : g[k];
  const genesShown = Object.keys(kid.from).filter(k => eff(kid.ga, kid.a, k) !== eff(kid.gb, kid.b, k) || eff(kid.gc, kid.child, k) !== eff(kid.ga, kid.a, k) && eff(kid.gc, kid.child, k) !== eff(kid.gb, kid.b, k));
  const val = v => v === 'auto' ? '*auto*' : v === 'on' ? 'yes' : v === 'off' ? 'no' : code(v);
  const geneName = k => { if (!k.includes(':')) return k; const [kind, ids] = k.split(':'), list = ids.split('+'); return `${kind} ${code(list.length > 3 ? list.slice(0, 2).join('+') + '+…' : ids)}${list.length > 3 ? ` (${list.length} boxes)` : ''}`; };

  // progress
  const best = []; let b = Infinity;
  for (const g of gens) { b = Math.min(b, ...g.people.map(p => p.f)); best.push(b); }
  fs.writeFileSync(path.join(imgDir, 'progress.png'), toPng(chart(best, r.before), { zoom: 1.5 }));

  const pct = Math.round(100 * (1 - after.cost / before.cost));
  const md = [];
  md.push('# How tuning works');
  md.push('');
  md.push(`Pictures first: every picture below is a real run of ${code('npm run tune')} on one diagram, drawn by the engine (${code('npm run build:docs')}). Lower cost is clearer: fewer crossings and bends, boxes lined up and evenly spread.`);
  md.push('');
  md.push('## The journey');
  md.push('');
  md.push('<table>');
  md.push(`<tr><th>1. As written: cost ${before.cost.toFixed(0)}</th><th>2. Tuned: cost ${after.cost.toFixed(0)} (${pct}% clearer)</th></tr>`);
  md.push(`<tr><td valign="top">${img('untuned', 'The diagram as the engine draws it on its own')}</td><td valign="top">${img('tuned', 'The same diagram with its tuned line')}</td></tr>`);
  md.push('</table>');
  md.push('');
  md.push(`The search wrote one line at the end of the file; the diagram is drawn with it from then on, the same every time:`);
  md.push('');
  md.push('```');
  md.push(r.line);
  md.push('```');
  md.push('');
  md.push(`<!-- source ${FILE} "Trace source of this diagram" -->`);
  md.push('<!-- /source -->');
  md.push('');
  md.push('## 1. The knobs');
  md.push('');
  md.push('One setting changed at a time. The search tries them together.');
  md.push('');
  md.push('<table>');
  for (let i = 0; i < knobCells.length; i += 2) {
    const row = knobCells.slice(i, i + 2);
    md.push('<tr>' + row.map(c => `<th>${html(short(c.label))}: ${c.cost.toFixed(0)}</th>`).join('') + '</tr>');
    md.push('<tr>' + row.map(c => `<td valign="top">${img(c.name, c.label)}</td>`).join('') + '</tr>');
  }
  md.push('</table>');
  md.push('');
  md.push('## 2. A generation');
  md.push('');
  md.push(`${POP} sets of knobs, each drawn and scored ([how the score works](how-scoring-works.md)). The first is always the engine left to itself, so the result is never worse. The best eight of the first generation:`);
  md.push('');
  md.push('<table>');
  for (let i = 0; i < genCells.length; i += 4) {
    const row = genCells.slice(i, i + 4);
    md.push('<tr>' + row.map((c, k) => `<th>${i + k === 0 ? '★ ' : ''}${c.cost.toFixed(0)}</th>`).join('') + '</tr>');
    md.push('<tr>' + row.map(c => `<td valign="top">${img(c.name, c.line)}</td>`).join('') + '</tr>');
  }
  md.push('</table>');
  md.push('');
  md.push('## 3. Children');
  md.push('');
  md.push('The best two stay. The others are children of two good parents: each knob from one parent or the other, now and then a random one.');
  md.push('');
  md.push('<table>');
  md.push(`<tr><th>Parent A: ${pa.cost.toFixed(0)}</th><th>Parent B: ${pb.cost.toFixed(0)}</th><th>Child: ${pc.cost.toFixed(0)}</th></tr>`);
  md.push(`<tr><td valign="top">${img('parent-a', 'Parent A')}</td><td valign="top">${img('parent-b', 'Parent B')}</td><td valign="top">${img('child', 'Their child')}</td></tr>`);
  md.push('</table>');
  md.push('');
  md.push('| knob | A | B | child | from |');
  md.push('|---|---|---|---|---|');
  for (const k of genesShown) md.push(`| ${geneName(k)} | ${val(eff(kid.ga, kid.a, k))} | ${val(eff(kid.gb, kid.b, k))} | ${val(eff(kid.gc, kid.child, k))} | ${kid.from[k] === 'mutation' ? 'random' : kid.from[k].toUpperCase()} |`);
  md.push('');
  md.push('## 4. Progress');
  md.push('');
  md.push(`The best cost, generation after generation (${GENS} here; ${code('npm run tune')} goes on for a minute, the playground's Tune button for 30 seconds).`);
  md.push('');
  md.push(img('progress', 'The best cost over the generations', '520'));
  md.push('');
  md.push('## 5. What the author writes wins');
  md.push('');
  md.push(`A ${code('direction')} or ${code('spacing')} you wrote is never tuned, nor rows you wrote. The tuned line is text: keep it, edit it, delete it. After a big edit, tune again.`);
  md.push('');
  fs.writeFileSync(OUT, md.join('\n'));
  console.log(`wrote ${path.relative(root, OUT)}: ${GENS} generations, ${before.cost.toFixed(0)} -> ${after.cost.toFixed(0)}`);
})().catch(e => { console.error(e); process.exit(1); });
