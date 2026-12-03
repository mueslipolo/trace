// The code is linted (npm run lint, eslint.config.js) and the engine's modules are type-checked against the model
// and the drawing as src/engine/types.d.ts describes them (npm run types, tsconfig.json).
const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('child_process');
const path = require('path');

const root = path.join(__dirname, '..');
const run = (bin, args) => {
  try { execFileSync(process.execPath, [path.join(root, 'node_modules', ...bin), ...args], { cwd: root, encoding: 'utf8', stdio: 'pipe' }); return ''; }
  catch (err) { return (err.stdout || '') + (err.stderr || '') || String(err); }
};

test('the code passes the linter (npm run lint)', () => {
  const out = run(['eslint', 'bin', 'eslint.js'], ['.']);
  assert.strictEqual(out, '', out);
});

test('the engine passes the type check (npm run types)', () => {
  const out = run(['typescript', 'bin', 'tsc'], ['-p', '.']);
  assert.strictEqual(out, '', out);
});
