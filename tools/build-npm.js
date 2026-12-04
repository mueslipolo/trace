#!/usr/bin/env node
// What the npm package holds beyond the repository's own files (npm pack runs it first, as prepack):
// dist-npm/trace.browser.js, the engine for a page in one script, as the pages have it inlined: the bundled icons and
// logos, Inter's widths and src/trace.js, as plain globals (compile, measureText, ...). A page loads elkjs first:
//   <script src="https://cdn.jsdelivr.net/npm/elkjs@0.9.3/lib/elk.bundled.js"></script>
//   <script src="node_modules/trace-diagrams/dist-npm/trace.browser.js"></script>
//   const r = await compile(text, measureText, ELK, {}); el.innerHTML = r.standalone();
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');

// the engine for a page, in one script
function browserBundle() {
  const parts = ['lucide-core', 'lucide-names', 'logo-core', 'logo-names', 'inter-metrics', 'trace'].map(n => fs.readFileSync(path.join(root, 'src', n + '.js'), 'utf8'));
  const head = `// Trace ${require('../package.json').version} for a page (MIT; icons: Lucide, ISC; logos: Simple Icons, CC0, their owners' trademarks).\n// Made by tools/build-npm.js from src/: load elkjs before it.\n`;
  return head + parts.join('\n');
}

if (require.main === module) {
  const out = path.join(root, 'dist-npm', 'trace.browser.js');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, browserBundle());
  console.log(path.relative(root, out), fs.statSync(out).size, 'bytes');
}
module.exports = { browserBundle };
