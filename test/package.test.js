// The npm package and what it carries: the licence, the files it ships, the command line, the Node API, the
// Markdown plugins (markdown-it, remark) and the VS Code extension's Markdown part.
const test = require('node:test');
const assert = require('node:assert');
const { execFileSync, spawnSync } = require('child_process');
const os = require('os');
const { fs, path, root } = require('./helpers.js');
const pkg = require('../package.json');

test('the package: MIT, its version written on tuned lines and in the VS Code extension', () => {
  assert.strictEqual(pkg.license, 'MIT');
  assert.ok(!pkg.private, 'publishable');
  assert.match(fs.readFileSync(path.join(root, 'LICENSE'), 'utf8'), /^MIT License\n\nCopyright \(c\) \d{4} /);
  assert.strictEqual(fs.readFileSync(path.join(root, 'vscode/LICENSE'), 'utf8'), fs.readFileSync(path.join(root, 'LICENSE'), 'utf8'));
  assert.strictEqual(require('../src/trace.js').TRACE_VERSION, pkg.version);
  assert.strictEqual(require('../vscode/package.json').version, pkg.version);
});

test('the package ships every file its entry points, its command line and their requires need', () => {
  const listed = JSON.parse(execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { cwd: root, encoding: 'utf8' }))[0].files.map(f => f.path);
  const shipped = new Set(listed);
  // the browser bundle is made when the package is packed (prepack)
  assert.ok(pkg.files.includes('dist-npm/') && pkg.scripts.prepack === 'node tools/build-npm.js');
  const entries = [pkg.main, pkg.bin['trace-diagrams'], ...Object.values(pkg.exports).flatMap(e => typeof e === 'string' ? [e] : Object.values(e))]
    .map(f => f.replace(/^\.\//, '')).filter(f => !f.startsWith('dist-npm/'));
  const seen = new Set(), todo = [...entries];
  while (todo.length) {
    const f = todo.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    assert.ok(shipped.has(f), `${f} is needed but not in the package (package.json files)`);
    if (!/\.(m?js)$/.test(f)) continue;
    const text = fs.readFileSync(path.join(root, f), 'utf8');
    for (const [, rel] of text.matchAll(/(?:require\(|from |nodeRequire\()\s*'(\.{1,2}\/[^']+)'/g)) {
      // the engine's data files are read beside src/trace.js
      const base = /^src\/engine\//.test(f) ? 'src/trace.js' : f;
      let to = path.posix.normalize(path.posix.join(path.posix.dirname(base), rel));
      if (!/\.(m?js|json)$/.test(to)) to += '.js';
      todo.push(to);
    }
  }
  for (const f of listed) assert.ok(!/^(test|examples|playground|metrics|bench|ci)\//.test(f), `${f} does not belong in the package`);
});

test('the command line draws one file (SVG with its fonts, PNG) or a folder, and says how to use it', () => {
  const bin = path.join(root, 'bin/trace-diagrams.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trace-cli-'));
  try {
    fs.writeFileSync(path.join(dir, 'a.trace'), 'web: Web App\nweb -> db : 5432/tcp\n');
    const run = (...a) => spawnSync(process.execPath, [bin, ...a], { cwd: dir, encoding: 'utf8' });
    assert.strictEqual(run('--version').stdout.trim(), pkg.version);
    assert.match(run('--help').stdout, /trace-diagrams render-all --root docs/);
    assert.strictEqual(run().status, 2);
    let r = run('a.trace', 'a.svg');
    assert.strictEqual(r.status, 0, r.stderr);
    assert.match(fs.readFileSync(path.join(dir, 'a.svg'), 'utf8'), /@font-face\{font-family:'Inter'/);
    r = run('a.trace');
    assert.match(r.stdout, /^<svg /);
    r = run('a.trace', '--dark', '--light');
    assert.strictEqual(r.status, 2);
    assert.match(r.stderr, /^Usage: trace-diagrams diagram\.trace/);
    fs.writeFileSync(path.join(dir, 'bad.trace'), 'a -> b\nfoo bar baz\n');
    r = run('bad.trace', 'bad.svg');
    assert.strictEqual(r.status, 1);
    assert.match(r.stderr, /bad\.trace:2: /);
    fs.mkdirSync(path.join(dir, 'docs'));
    fs.copyFileSync(path.join(dir, 'a.trace'), path.join(dir, 'docs/a.trace'));
    assert.strictEqual(run('render-all', '--root', 'docs').stdout.trim(), path.join('docs', 'a.svg'));
    assert.strictEqual(run('render-all', '--root', 'docs', '--check').status, 0);
    assert.match(run('render-all', '--bogus').stderr, /^Usage: trace-diagrams render-all/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the Node API: an SVG with its fonts, a PNG, the errors with what to write, an <img> for a page', async () => {
  const { renderTrace, traceImg } = require('../lib/node.js');
  const ok = await renderTrace('title "Shop"\nweb: Web App\nweb -> db');
  assert.deepStrictEqual(ok.errors, []);
  assert.strictEqual(ok.title, 'Shop');
  assert.match(ok.svg, /@font-face/);
  assert.doesNotMatch((await renderTrace('a -> b', { fonts: false })).svg, /@font-face/);
  const png = await renderTrace('a -> b', { format: 'png' });
  assert.strictEqual(png.png.subarray(1, 4).toString(), 'PNG');
  const bad = await renderTrace('style hand\na -> b\nfoo bar baz', { lineOffset: 1 });
  assert.strictEqual(bad.errors[0].line, 2);
  assert.strictEqual(bad.svg, undefined);
  assert.strictEqual((await renderTrace('# nothing')).errors[0].line, 1);
  const img = await traceImg('title "Shop <1>"\na -> b');
  assert.match(img.html, /^<img class="trace-diagram" alt="[^"<]*Shop &lt;1&gt;[^"<]*" src="data:image\/svg\+xml;base64,/);
  const err = await traceImg('a -> b\nfoo <b>');
  assert.match(err.html, /^<div class="trace-error"><p>Line 2: [^<]*&lt;b&gt;/);
  assert.doesNotMatch(err.html, /<b>/, 'the text is escaped');
});

test('markdown-it: ```trace fences drawn (each text once), others left as code, md.render alone leaves them as code', async () => {
  const md = require('markdown-it')().use(require('../lib/markdown-it.js'), { theme: 'dark' });
  const html = await md.renderAsync('# Title\n\n```trace\na -> b\n```\n\n```trace\na -> b\n```\n\n```trace\nfoo bar baz\n```\n\n```js\nlet x = 1\n```\n');
  assert.strictEqual((html.match(/<img class="trace-diagram"/g) || []).length, 2);
  assert.match(html, /<div class="trace-error"><p>Line 1: /);
  assert.match(html, /<code class="language-js">let x = 1/);
  const svg = Buffer.from(html.match(/base64,([^"]+)/)[1], 'base64').toString();
  assert.doesNotMatch(svg, /prefers-color-scheme/, 'the options reach the drawing (one theme)');
  assert.match(md.render('```trace\na -> b\n```'), /<code class="language-trace">/);
});

test('remark: ```trace code blocks become HTML holding the drawing', async () => {
  const { remark } = await import('remark');
  const { default: remarkTrace } = await import('../lib/remark.mjs');
  const out = String(await remark().use(remarkTrace).process('Text\n\n```trace\na -> b\n```\n\n```js\nx\n```\n'));
  assert.match(out, /^Text\n\n<img class="trace-diagram" alt="[^"]*" src="data:image\/svg\+xml;base64,/);
  assert.match(out, /```js\nx\n```/);
});

test('VS Code: a ```trace fence becomes a block for the preview to draw, its text kept, escaped; its files are there', () => {
  const md = require('markdown-it')();
  require('../vscode/extension.js').extendMarkdownIt(md);
  const html = md.render('```trace\na -> b : "x" <y>\n```\n\n```js\nx\n```\n');
  assert.match(html, /<div class="trace-block" data-trace="a -&gt; b : &quot;x&quot; &lt;y&gt;\n">/);
  assert.match(html, /<code class="language-js">/);
  const ext = require('../vscode/package.json');
  const made = fs.readFileSync(path.join(root, 'tools/build-vscode.js'), 'utf8');
  for (const f of [...ext.contributes['markdown.previewScripts'], ...ext.contributes['markdown.previewStyles']]) {
    const name = f.replace(/^\.\//, '');
    assert.ok(fs.existsSync(path.join(root, 'vscode', name)) || made.includes(`'${path.basename(name)}'`), `${name}: in vscode/ or written by tools/build-vscode.js`);
  }
});
