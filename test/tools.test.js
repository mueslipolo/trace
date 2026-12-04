// The tools that measure a change: tools/drawings.js (draws diagrams in worker processes), tools/diff-drawings.js
// (what a change does to the drawings) and tools/bench.js (how long they take).
const test = require('node:test');
const assert = require('node:assert');
const { path, root } = require('./helpers.js');
const { listFiles, draw, geometry, SETS } = require('../tools/drawings.js');
const { compare } = require('../tools/diff-drawings.js');

test('listFiles finds every set’s diagrams, and only the sets asked for', () => {
  const all = listFiles(root);
  for (const dir of Object.values(SETS)) assert.ok(all.some(f => path.dirname(f) === dir), `no diagram in ${dir}`);
  const fixtures = listFiles(root, ['fixtures']);
  assert.ok(fixtures.length > 0 && fixtures.every(f => f.startsWith('test/fixtures/')));
});

test('an unchanged tree gives an empty diff: two runs draw the same geometry and the same picture', async () => {
  const files = ['test/fixtures/logos.trace', 'test/fixtures/blocked-port.trace'];
  const [a, b] = await Promise.all([draw(root, files, { jobs: 2 }), draw(root, files, { jobs: 1 })]);
  for (const f of files) {
    assert.strictEqual(a[f].error, null);
    assert.ok(a[f].ms > 0 && a[f].nodes > 0 && a[f].geo && a[f].pic);
  }
  assert.deepStrictEqual(compare(files, a, b), { geo: [], pic: [], added: [], failed: [] });
});

test('the diff sorts what changed: moved, drawn differently, new, failing', () => {
  const ok = (geo, pic) => ({ error: null, geo, pic });
  const files = ['same', 'moved', 'redrawn', 'new', 'broken', 'mended'];
  const a = { same: ok(1, 1), moved: ok(1, 1), redrawn: ok(1, 1), broken: ok(1, 1), mended: { error: 'x' } };
  const b = { same: ok(1, 1), moved: ok(2, 2), redrawn: ok(1, 2), new: ok(1, 1), broken: { error: 'boom' }, mended: ok(1, 1) };
  assert.deepStrictEqual(compare(files, a, b), { geo: ['moved', 'mended'], pic: ['redrawn'], added: ['new'], failed: [['broken', 'boom']] });
});

test('the geometry sees a box move by a pixel, and not by less than a twentieth', () => {
  const rm = { nodes: [{ id: 'a', x: 10, y: 10, w: 100, h: 40 }], frames: [], edges: [] };
  const moved = { ...rm, nodes: [{ ...rm.nodes[0], x: 11 }] }, nudged = { ...rm, nodes: [{ ...rm.nodes[0], x: 10.01 }] };
  assert.notStrictEqual(geometry(rm), geometry(moved));
  assert.strictEqual(geometry(rm), geometry(nudged));
});

test('the diff page marks in red the lines the after picture draws and the before one does not', () => {
  const { markChanged } = require('../tools/diff-drawings.js');
  const before = '<svg><path class="arrow" d="M0 0 L10 0"/><path class="arrow" d="M0 5 L10 5"/></svg>';
  const after = '<svg><path class="arrow" d="M0 0 L10 0"/><path class="arrow" d="M0 5 L12 5"/></svg>';
  const marked = markChanged(before, after);
  assert.strictEqual((marked.match(/stroke="#e5484d"/g) || []).length, 1);
  assert.match(marked, /d="M0 5 L12 5" fill="none" stroke="#e5484d"/);
  assert.strictEqual(markChanged(before, before), before);
});

test('Mermaid’s scores (metrics/mermaid.json) cover every held-out diagram, drawn by the Mermaid in package.json', () => {
  const fs = require('fs');
  const got = JSON.parse(fs.readFileSync(path.join(root, 'metrics/mermaid.json'), 'utf8'));
  const names = fs.readdirSync(path.join(root, 'examples/holdout')).filter(f => f.endsWith('.mmd')).map(f => f.slice(0, -4)).sort();
  assert.deepStrictEqual(got.rows.concat(got.skipped).map(r => r.name).sort(), names, 'held-out set changed: run npm run score:mermaid');
  assert.strictEqual(got.mermaid, require('../package.json').devDependencies.mermaid, 'Mermaid updated: run npm run score:mermaid');
});

test('a drawing read back from Mermaid is scored as Trace’s: a curve through a box counts, bottom to top is mirrored', () => {
  const { asDrawing } = require('../tools/mermaid-score.js');
  const { measureOne } = require('../tools/metrics.js');
  const line = (x, y0, y1) => Array.from({ length: 11 }, (_, i) => ({ x, y: y0 + (y1 - y0) * i / 10 }));
  const got = {
    dir: 'BT', w: 200, h: 300, order: ['A', 'B', 'C'], subs: [], frames: [],
    nodes: [{ id: 'A', x: 50, y: 250, w: 100, h: 40 }, { id: 'B', x: 50, y: 130, w: 100, h: 40 }, { id: 'C', x: 50, y: 10, w: 100, h: 40 }],
    edges: [{ a: 'A', b: 'C', text: '', pts: line(100, 250, 50), lab: null }],
  };
  const rm = asDrawing(got);
  assert.ok(rm.nodes[0].y < rm.nodes[2].y, 'written bottom to top: mirrored, so A comes first');
  assert.strictEqual(measureOne({ rm }).through, 1);
});
