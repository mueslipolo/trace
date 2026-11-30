#!/usr/bin/env node
// Usage: node tools/build-pages.js [--out public]
// Builds the site GitLab Pages serves: the playground, the showcase and the features page, each with elkjs from
// vendor/ (nothing loaded from a CDN), and an index. The comparison page is not in it: it draws Mermaid live from
// a CDN and Mermaid is not a dependency here (npm run build:compare builds it for a browser that can reach one).
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const root = path.join(__dirname, '..');
const oi = process.argv.indexOf('--out');
const out = path.resolve(oi >= 0 && process.argv[oi + 1] ? process.argv[oi + 1] : path.join(root, 'public'));

const PAGES = [
  ['playground', 'Playground', 'write a diagram and see it drawn'],
  ['showcase', 'Showcase', 'twenty real diagrams, with their notes'],
  ['features', 'Features', 'every feature of the language, without and with it'],
];
fs.mkdirSync(path.join(out, 'vendor'), { recursive: true });
for (const [id] of PAGES)
  execFileSync('node', [path.join(__dirname, `build-${id}.js`), '--vendor', '--out', path.join(out, `${id}.html`)], { stdio: ['ignore', 'ignore', 'inherit'] });
fs.copyFileSync(require.resolve('elkjs/lib/elk.bundled.js'), path.join(out, 'vendor/elk.bundled.js'));
const items = PAGES.map(([id, name, what]) => `  <li><a href="${id}.html">${name}</a>: ${what}</li>`).join('\n');
fs.writeFileSync(path.join(out, 'index.html'), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Trace</title>
<style>:root{color-scheme:light dark}body{font:16px/1.5 system-ui,sans-serif;max-width:40rem;margin:3rem auto;padding:0 1rem}</style>
</head><body>
<h1>Trace</h1>
<p>Architecture and network diagrams from plain text.</p>
<ul>
${items}
</ul>
<p>The comparison with Mermaid is built by <code>npm run build:compare</code>: it draws Mermaid from a CDN.</p>
</body></html>
`);
console.log(`${out}: index and ${PAGES.length} pages`);
