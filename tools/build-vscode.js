#!/usr/bin/env node
// Fills vscode/media/ for the VS Code extension (vscode/): elkjs, the engine for a page (tools/build-npm.js) and the
// fonts the previews letter with, from the font packages, cut to Latin text (fonts.css and fonts/*.woff). Then, in
// vscode/, npx @vscode/vsce package makes the .vsix to install or publish.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const media = path.join(root, 'vscode', 'media');
const { browserBundle } = require('./build-npm.js');
const { subset } = require('./fonts.js');
const { face } = require('./measure.js');

fs.mkdirSync(path.join(media, 'fonts'), { recursive: true });
fs.copyFileSync(require.resolve('elkjs/lib/elk.bundled.js'), path.join(media, 'elk.bundled.js'));
fs.writeFileSync(path.join(media, 'trace.browser.js'), browserBundle());
// Latin text: ASCII, Latin-1, Latin Extended-A, and the typographic marks a label may hold
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => String.fromCodePoint(a + i)).join('');
const LATIN = range(0x20, 0x7e) + range(0xa0, 0x17f) + '‐–—‘’‚“”„†‡•…‰‹›€™←↑→↓↔⇄✓✗';
const FACES = [['Inter', 400, false], ['Inter', 400, true], ['Inter', 600, false], ['Inter', 700, false],
  ['JetBrains Mono', 400, false], ['JetBrains Mono', 700, false], ['Kalam', 400, false], ['Kalam', 700, false]];
let css = '';
for (const [family, weight, italic] of FACES) {
  const f = face(family, weight, italic);
  if (!f) { console.error(`${family} ${weight}: its font package is not installed, left to the system's fonts`); continue; }
  const name = `${family.replace(/\s+/g, '')}-${weight}${italic ? 'i' : ''}.woff`;
  fs.writeFileSync(path.join(media, 'fonts', name), subset(f.file, LATIN));
  css += `@font-face{font-family:'${family}';font-style:${italic ? 'italic' : 'normal'};font-weight:${weight};src:url('fonts/${name}') format('woff')}\n`;
}
fs.writeFileSync(path.join(media, 'fonts.css'), css);
const size = d => fs.readdirSync(d, { withFileTypes: true }).reduce((t, e) => t + (e.isDirectory() ? size(path.join(d, e.name)) : fs.statSync(path.join(d, e.name)).size), 0);
console.log(`vscode/media: ${Math.round(size(media) / 1024)} KB`);
