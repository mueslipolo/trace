// The fuzzer (tools/fuzz.js): seeded random diagrams through every rule a drawing must keep. Its runs are made by
// hand (npm run fuzz); here, that its diagrams are the same at every run and always valid, and that each diagram it
// found a fault in (test/fixtures/fuzz-<seed>.trace, one per cause) keeps every rule now.
const test = require('node:test');
const assert = require('node:assert');
const { fs, path, root, parse, compileFile } = require('./helpers.js');
const { generate, check } = require('../tools/fuzz.js');

test('the fuzzer’s diagrams are the same for a seed, differ between seeds, and are written without an error', () => {
  assert.strictEqual(generate(7), generate(7));
  assert.notStrictEqual(generate(7), generate(8));
  const bad = [];
  for (let seed = 1; seed <= 500; seed++) {
    const m = parse(generate(seed));
    if (m.errors.length) bad.push(`seed ${seed}: ${m.errors.map(e => e.message).join('; ')}`);
  }
  assert.deepStrictEqual(bad, []);
});

test('every diagram the fuzzer found a fault in keeps every rule now', async () => {
  const fx = fs.readdirSync(path.join(root, 'test/fixtures')).filter(f => /^fuzz-\d+\.trace$/.test(f));
  assert.ok(fx.length > 0);
  for (const f of fx) assert.deepStrictEqual(check(await compileFile('test/fixtures/' + f)), [], f);
});

test('simplifying a route never leaves a slanted stretch: points drifting a fraction of a pixel each are kept', () => {
  const { simplifyPts } = require('../src/trace.js');
  // (found by the fuzzer, seed 448: 198.2, 198, 197.67 are each within half a pixel of the next, not end to end)
  const q = simplifyPts([{ x: 162, y: 257 }, { x: 198.2, y: 257 }, { x: 198, y: 290 }, { x: 198, y: 436 }, { x: 197.67, y: 562 }, { x: 197.67, y: 601 }]);
  for (let i = 1; i < q.length; i++) assert.ok(Math.abs(q[i].x - q[i - 1].x) < 0.5 || Math.abs(q[i].y - q[i - 1].y) < 0.5, JSON.stringify(q));
  // a run that is straight end to end still loses its middle points
  assert.strictEqual(simplifyPts([{ x: 0, y: 0 }, { x: 0, y: 10 }, { x: 0.2, y: 20 }, { x: 0, y: 30 }]).length, 2);
});
