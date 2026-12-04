#!/usr/bin/env node
// The command line of the npm package:
//   trace-diagrams diagram.trace [out.svg | out.png] [--dark | --light] [--zoom 2] [--no-embed-fonts] [--watch]
//   trace-diagrams render-all [--root docs] [--check] [--png] [--dark | --light] [--no-embed-fonts]
// The first is tools/render.js (one file), the second tools/render-all.js (every .trace under a folder, next to
// itself, as a pipeline does: docs/ci-integration.md).
const path = require('path');
const args = process.argv.slice(2);
const HELP = `Trace draws architecture and network diagrams from plain text.

  trace-diagrams diagram.trace                 the SVG on stdout
  trace-diagrams diagram.trace out.svg         a standalone SVG, its fonts in it (--no-embed-fonts: without)
  trace-diagrams diagram.trace out.png         a PNG (--zoom 2; needs @resvg/resvg-js)
      --dark | --light    one theme (an SVG otherwise follows the reader's setting)
      --watch             draw again whenever the file changes
  trace-diagrams render-all --root docs        every .trace under docs, drawn next to itself
      --check             write nothing; exit 3 when an image is missing or out of date
      --png               name.png instead of name.svg

The language: https://www.npmjs.com/package/trace-diagrams (docs/manual.md in the package).`;

if (!args.length) { console.error(HELP); process.exit(2); }
if (['--help', '-h', 'help'].includes(args[0])) { console.log(HELP); process.exit(0); }
if (args[0] === '--version' || args[0] === '-v') { console.log(require('../package.json').version); process.exit(0); }
const all = args[0] === 'render-all';
if (all || args[0] === 'render') args.shift();
process.env.TRACE_CMD = all ? 'trace-diagrams render-all' : 'trace-diagrams';
const tool = path.join(__dirname, '..', 'tools', all ? 'render-all.js' : 'render.js');
if (all) require(tool).main(args).then(c => process.exit(c), e => { console.error(e.stack || e.message); process.exit(1); });
else { process.argv = [process.argv[0], tool, ...args]; require(tool); }
