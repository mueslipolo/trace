#!/usr/bin/env node
// Builds src/trace.js, the engine in one script, from its modules in src/engine/: each module's text in the order
// below, without its import and export lines. The modules share no top-level name, so the one script is the same
// code: Node requires it (CommonJS, its module.exports at the end) and the pages inline it (plain globals). Edit the
// modules, then run npm run build:engine; a test fails when src/trace.js is out of date.
//
//   npm run build:engine            write src/trace.js
//   npm run build:engine -- --check exit 1 when src/trace.js is not what the modules make
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
// the order of the script: a module's top-level constants are set when the script runs, so one that another's
// constants are made from comes first (functions can be in any order)
const ORDER = [
  'tags', 'assets', 'parse-helpers', 'text', 'tuned', 'parse', 'size', 'sequence', 'tidy/simplifySnakes', 'labels',
  'elk', 'router', 'tidy/reorderEnds', 'tidy/resolveOverlaps', 'tidy/straightenSmallJogs', 'tidy/mergeHubs',
  'tidy/separateParallels', 'tidy/spreadEnds', 'tidy/sameSizeLines', 'tidy/alignTierColumns', 'tidy/spanSides',
  'tidy/slideToStraighten', 'tidy/uncrossSteps', 'tidy/squareUp', 'tidy/fitCanvas', 'layout', 'junctions',
  'tidy/placeOnConcentrators', 'tidy/splitDecisions', 'tidy/centreParents', 'choose-layout', 'layout-once', 'zones',
  'tidy/rerouteCurves', 'place/compactBridges', 'place/alignRows', 'place/sameSizeFrames', 'place/placeRails',
  'place/straightenSpans', 'place/placeLanes', 'geometry', 'tidy/alignJogs', 'place/fitFrames', 'style', 'fonts', 'svg-util', 'hand', 'draw',
  'sheet', 'tidy/roomForTitles', 'tidy/alignTitleEdges', 'title-room', 'tidy/sameTitleCorners', 'title-spots',
  'render', 'score', 'compile'
];
const NOTICE = '// Made by tools/build-engine.js from src/engine/*.mjs: edit those, then npm run build:engine.\n';

// a module's text without its imports (its first lines) and its exports (its last line)
function body(text, file) {
  const m = /^((?:import \{[^\n]*\} from '[^'\n]+';\n)*)([\s\S]*?)(\nexport \{[^\n]*\};\n)?$/.exec(text);
  if (!m) throw new Error(`${file}: cannot find its imports and exports`);
  if (/^\s*(import|export)\b/m.test(m[2])) throw new Error(`${file}: an import or export line in the middle of the module: imports go first, one export line last`);
  return m[2];
}

function build() {
  const files = fs.readdirSync(path.join(root, 'src/engine'), { recursive: true }).filter(f => f.endsWith('.mjs') && f !== 'index.mjs').map(f => f.replace(/\\/g, '/').replace(/\.mjs$/, ''));
  const missing = files.filter(f => !ORDER.includes(f));
  if (missing.length) throw new Error(`modules not in the order of tools/build-engine.js: ${missing.join(', ')}`);
  return NOTICE + ORDER.map(f => body(fs.readFileSync(path.join(root, 'src/engine', f + '.mjs'), 'utf8'), f)).join('');
}

if (require.main === module) {
  const out = build(), to = path.join(root, 'src/trace.js');
  if (process.argv.includes('--check')) {
    if (fs.readFileSync(to, 'utf8') !== out) { console.error('src/trace.js is out of date: run npm run build:engine'); process.exit(1); }
  } else fs.writeFileSync(to, out);
}
module.exports = { build, ORDER };
