// The linter (npm run lint, and in npm test): ESLint's recommended rules on the engine's modules, the tools and the
// tests. no-undef is what holds the modules together: a name a module uses without importing it is an error.
const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
  { ignores: ['src/trace.js', 'src/lucide*.js', 'src/logo-*.js', 'src/inter-metrics.js', 'dist/', 'out/', 'public/', 'vendor/', 'bench/', 'node_modules/', 'dist-npm/', 'vscode/media/elk.bundled.js', 'vscode/media/trace.browser.js', 'vscode/node_modules/'] },
  js.configs.recommended,
  // (an error caught and not looked at is a choice: catch (e) stays readable)
  { rules: { 'no-unused-vars': ['error', { caughtErrors: 'none' }] } },
  {
    files: ['src/engine/**/*.mjs'],
    languageOptions: {
      sourceType: 'module', ecmaVersion: 'latest',
      // the data a page inlines before the engine, and what Node lends it (assets.mjs, compile.mjs)
      globals: { ...globals.browser, process: 'readonly', require: 'readonly', module: 'writable',
        LUCIDE_CORE: 'readonly', LUCIDE_NAMES: 'readonly', LOGO_CORE_DATA: 'readonly', LOGO_NAME_LIST: 'readonly', INTER_METRICS: 'readonly' },
    },
  },
  { files: ['tools/**/*.js', 'test/**/*.js', 'eslint.config.js', 'ci/**/*.js', 'bin/**/*.js', 'lib/**/*.js', 'vscode/extension.js'], languageOptions: { sourceType: 'commonjs', ecmaVersion: 'latest', globals: { ...globals.node } } },
  { files: ['lib/**/*.mjs'], languageOptions: { sourceType: 'module', ecmaVersion: 'latest', globals: { ...globals.node } } },
  // the VS Code previews: a page, the engine and elkjs loaded before it
  { files: ['vscode/media/**/*.js'], languageOptions: { sourceType: 'script', ecmaVersion: 'latest', globals: { ...globals.browser } } },
];
