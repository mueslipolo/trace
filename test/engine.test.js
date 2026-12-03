// The engine's modules (src/engine/*.mjs) and the one script made from them (src/trace.js, by tools/build-engine.js).
const test = require('node:test');
const assert = require('node:assert');
const { createRequire } = require('module');
const { fs, path, root, ELK, measure, compile } = require('./helpers.js');
const { build } = require('../tools/build-engine.js');

test('src/trace.js is what the modules make (npm run build:engine)', () => {
  assert.ok(fs.readFileSync(path.join(root, 'src/trace.js'), 'utf8') === build(), 'src/trace.js is out of date: run npm run build:engine');
});

test('the modules run as ES modules, each with what it imports, and draw what the one script draws', async () => {
  // (the data files are CommonJS, read the way the script reads them in Node: with require, which an ES module has
  // not, so it is lent one here)
  globalThis.require = globalThis.require || createRequire(path.join(root, 'src/trace.js'));
  const esm = await import(path.join(root, 'src/engine/index.mjs'));
  for (const name of ['compile', 'parse', 'layout', 'render', 'drawingCost', 'drawingFaults', 'measureText']) assert.strictEqual(typeof esm[name], 'function', name);
  // diagrams that between them go through most of the engine: zones, a tree, a sequence, a data model, rails, the
  // hand style, buses, a fold into rows
  const some = ['examples/cases/dmz.trace', 'examples/cases/orgchart.trace', 'examples/playground/job-sequence.trace', 'examples/playground/data-model.trace',
    'examples/playground/sketch.trace', 'examples/cases/hub.trace', 'test/fixtures/fuzz-130.trace', 'examples/features/rails.after.trace', 'examples/cases/simple/pipeline.trace'];
  for (const f of some.filter(f => fs.existsSync(path.join(root, f)))) {
    const src = fs.readFileSync(path.join(root, f), 'utf8');
    const [a, b] = await Promise.all([esm.compile(src, measure, ELK, {}), compile(src, measure, ELK, {})]);
    assert.strictEqual(a.svg, b.svg, f);
  }
});

test('the one script runs as a page runs it: a plain script after the data files, with no module, require or process', async () => {
  const vm = require('vm');
  // (as tools/build-playground.js puts it in the page)
  const core = ['lucide-core', 'lucide-names', 'logo-core', 'logo-names', 'inter-metrics', 'trace'].map(n => fs.readFileSync(path.join(root, 'src', n + '.js'), 'utf8')).join('\n');
  // (a page loads ELK as a script of its own, in the same global scope as the engine; here ELK stays outside the page
  // and a stand-in inside it hands it a copy of the graph made with ELK's own JSON, and writes ELK's positions back
  // into the graph it was given, as ELK does: objects of one scope fail the other's array checks)
  const page = vm.createContext({ console, OuterELK: ELK, outerJSON: JSON });
  vm.runInContext(core + `
    class PageELK {
      constructor(o) { this.elk = new OuterELK(o); }
      layout(g, o) { return this.elk.layout(outerJSON.parse(JSON.stringify(g)), o).then(r => { assignDeep(g, JSON.parse(outerJSON.stringify(r))); return g; }); }
    }
    globalThis.__trace = { compile, measureText, IN_NODE, PageELK };`, page);
  const { compile: pageCompile, measureText, IN_NODE, PageELK } = page.__trace;
  assert.strictEqual(IN_NODE, false);
  // (diagrams whose icons are all in the bundled core: a page fetches the others, and here there is no network)
  for (const f of ['examples/playground/data-model.trace', 'examples/features/hand.after.trace', 'test/fixtures/fuzz-130.trace', 'test/fixtures/fuzz-68.trace', 'test/fixtures/fuzz-200.trace']) {
    const src = fs.readFileSync(path.join(root, f), 'utf8');
    const [a, b] = await Promise.all([pageCompile(src, measureText, PageELK, {}), compile(src, measure, ELK, {})]);
    assert.deepStrictEqual([...(a.warnings || [])].filter(w => /Could not load/.test(w)), [], f);
    assert.strictEqual(a.svg, b.svg, f);
  }
});
