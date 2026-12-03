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
