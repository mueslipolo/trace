// CI integration: tools/render-all.js (find, render, check) and ci/publish.sh (check or push, with git).
const test = require('node:test');
const assert = require('node:assert');
const os = require('os');
const { execFileSync, spawnSync } = require('child_process');
const { fs, path, root } = require('./helpers.js');

const renderAll = path.join(root, 'tools/render-all.js');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'trace-ci-'));
const run = (cwd, args) => spawnSync('node', [renderAll, ...args], { cwd, encoding: 'utf8' });

test('render-all writes an svg next to each .trace file under the root and lists what it wrote', () => {
  const d = tmp();
  fs.mkdirSync(path.join(d, 'docs/sub'), { recursive: true });
  fs.writeFileSync(path.join(d, 'docs/a.trace'), 'a -> b\n');
  fs.writeFileSync(path.join(d, 'docs/sub/b.trace'), 'x -> y\n');
  fs.mkdirSync(path.join(d, 'node_modules/m'), { recursive: true });
  fs.writeFileSync(path.join(d, 'node_modules/m/skip.trace'), 'a -> b\n');
  const r = run(d, []);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.deepStrictEqual(r.stdout.trim().split('\n').sort(), ['docs/a.svg', 'docs/sub/b.svg']);
  assert.match(fs.readFileSync(path.join(d, 'docs/a.svg'), 'utf8'), /^<svg/);
  assert.ok(!fs.existsSync(path.join(d, 'node_modules/m/skip.svg')));
  // a second run changes nothing and lists nothing
  const again = run(d, []);
  assert.strictEqual(again.status, 0);
  assert.strictEqual(again.stdout, '');
});

test('render-all is deterministic: the same source gives the same bytes in two folders', () => {
  const out = [tmp(), tmp()].map(d => {
    fs.mkdirSync(path.join(d, 'docs'));
    fs.copyFileSync(path.join(root, 'examples/playground/job-states.trace'), path.join(d, 'docs/s.trace'));
    assert.strictEqual(run(d, []).status, 0);
    return fs.readFileSync(path.join(d, 'docs/s.svg'), 'utf8');
  });
  assert.strictEqual(out[0], out[1]);
});

test('render-all --check exits 3 for a missing or stale image, 0 when current, and writes nothing', () => {
  const d = tmp();
  fs.mkdirSync(path.join(d, 'docs'));
  fs.writeFileSync(path.join(d, 'docs/a.trace'), 'a -> b\n');
  const missing = run(d, ['--check']);
  assert.strictEqual(missing.status, 3);
  assert.match(missing.stderr, /docs\/a\.svg is out of date.*render it again.*Run it by hand/s);
  assert.ok(!fs.existsSync(path.join(d, 'docs/a.svg')));
  assert.strictEqual(run(d, []).status, 0);
  assert.strictEqual(run(d, ['--check']).status, 0);
  fs.writeFileSync(path.join(d, 'docs/a.trace'), 'a -> b\nb -> c\n');
  assert.strictEqual(run(d, ['--check']).status, 3);
});

test('render-all reports a diagram error with file and line, exits 1, and still renders the others', () => {
  const d = tmp();
  fs.mkdirSync(path.join(d, 'docs'));
  fs.writeFileSync(path.join(d, 'docs/bad.trace'), 'a -> b\nfoo bar baz\n');
  fs.writeFileSync(path.join(d, 'docs/ok.trace'), 'a -> b\n');
  const r = run(d, []);
  assert.strictEqual(r.status, 1);
  assert.match(r.stderr, /docs\/bad\.trace:2: /);
  assert.ok(fs.existsSync(path.join(d, 'docs/ok.svg')));
  assert.ok(!fs.existsSync(path.join(d, 'docs/bad.svg')));
});

test('render-all with nothing to render exits 0 and says so', () => {
  const d = tmp();
  const r = run(d, ['--root', 'docs']);
  assert.strictEqual(r.status, 0);
  assert.match(r.stderr, /no \.trace files under docs/);
});

test('render-all --png writes a png instead of an svg', () => {
  const { available } = require('../tools/png.js');
  if (!available()) return;
  const d = tmp();
  fs.mkdirSync(path.join(d, 'docs'));
  fs.writeFileSync(path.join(d, 'docs/a.trace'), 'a -> b\n');
  const r = run(d, ['--png']);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.strictEqual(r.stdout.trim(), 'docs/a.png');
  assert.deepStrictEqual([...fs.readFileSync(path.join(d, 'docs/a.png')).subarray(1, 4)], [0x50, 0x4e, 0x47]);
  assert.ok(!fs.existsSync(path.join(d, 'docs/a.svg')));
});

test('render-all rejects --dark with --light and an unknown option, with what to write', () => {
  const d = tmp();
  assert.strictEqual(run(d, ['--dark', '--light']).status, 2);
  const r = run(d, ['--colour']);
  assert.strictEqual(r.status, 2);
  assert.match(r.stderr, /Usage: node tools\/render-all\.js/);
});

// ---- ci/publish.sh, against a throwaway repository and a bare remote -------------------------------------------
const publish = path.join(root, 'ci/publish.sh');
const git = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd, encoding: 'utf8' });
function repo(source = 'a -> b\n') {
  const remote = tmp(), work = tmp();
  git(remote, 'init', '--bare', '-b', 'main');
  git(work, 'init', '-b', 'main');
  fs.mkdirSync(path.join(work, 'docs'));
  fs.writeFileSync(path.join(work, 'docs/a.trace'), source);
  fs.writeFileSync(path.join(work, 'docs/notes.txt'), 'unrelated\n');
  git(work, 'add', '-A'); git(work, 'commit', '-m', 'init');
  git(work, 'push', remote, 'main');
  return { remote, work };
}
const pub = (work, env) => spawnSync('bash', [publish], { cwd: work, encoding: 'utf8', env: { ...process.env, TRACE_ROOT: 'docs', ...env } });
const subjects = remote => git(remote, 'log', '--format=%s', 'main').trim().split('\n');

test('publish on the push branch commits only the rendered images and pushes them, once', () => {
  const { remote, work } = repo();
  fs.writeFileSync(path.join(work, 'docs/notes.txt'), 'changed, not committed\n');
  const env = { TRACE_CURRENT_BRANCH: 'main', TRACE_PUSH_BRANCH: 'main', TRACE_PUSH_URL: remote };
  const r = pub(work, env);
  assert.strictEqual(r.status, 0, r.stderr);
  assert.deepStrictEqual(subjects(remote), ['Render Trace diagrams [skip ci]', 'init']);
  assert.strictEqual(git(remote, 'show', '--name-only', '--format=', 'main').trim(), 'docs/a.svg');
  const again = pub(work, env);
  assert.strictEqual(again.status, 0, again.stderr);
  assert.match(again.stderr, /images are up to date/);
  assert.strictEqual(subjects(remote).length, 2);
});

test('publish on any other branch, or on a merge request, only checks and never pushes', () => {
  const { remote, work } = repo();
  for (const cur of ['feature', '']) {
    const r = pub(work, { TRACE_CURRENT_BRANCH: cur, TRACE_PUSH_BRANCH: 'main', TRACE_PUSH_URL: remote });
    assert.strictEqual(r.status, 3, r.stderr);
    assert.match(r.stderr, /render it again.*Run it by hand/);
  }
  assert.strictEqual(subjects(remote).length, 1);
  assert.ok(!fs.existsSync(path.join(work, 'docs/a.svg')));
});

test('publish passes a diagram error through (exit 1) and pushes nothing', () => {
  const { remote, work } = repo('a -> b\nfoo bar baz\n');
  const r = pub(work, { TRACE_CURRENT_BRANCH: 'main', TRACE_PUSH_BRANCH: 'main', TRACE_PUSH_URL: remote });
  assert.strictEqual(r.status, 1);
  assert.match(r.stderr, /docs\/a\.trace:2: /);
  assert.strictEqual(subjects(remote).length, 1);
});

test('publish says what failed when the push is refused (exit 4)', () => {
  const { work } = repo();
  const r = pub(work, { TRACE_CURRENT_BRANCH: 'main', TRACE_PUSH_BRANCH: 'main', TRACE_PUSH_URL: path.join(os.tmpdir(), 'trace-ci-no-such-remote') });
  assert.strictEqual(r.status, 4);
  assert.match(r.stderr, /could not push.*protected branch.*job token/s);
});

test('publish in push mode without a push url says what to set', () => {
  const { work } = repo();
  const r = pub(work, { TRACE_CURRENT_BRANCH: 'main', TRACE_PUSH_BRANCH: 'main', TRACE_PUSH_URL: '' });
  assert.strictEqual(r.status, 2);
  assert.match(r.stderr, /TRACE_PUSH_URL/);
});

// no organisation value: every host named in a shipped file is a public one
const PUBLIC_HOSTS = ['docker.io', 'github.com', 'gitlab.com', 'example.com', 'cdn.jsdelivr.net', 'fonts.googleapis.com'];
function noOwnHosts(files) {
  for (const f of files)
    for (const m of f.matchAll(/https?:\/\/([^\/\s:"'$)]+)/g))
      assert.ok(PUBLIC_HOSTS.includes(m[1]), `host ${m[1]} is not a public one`);
}

test('the wrappers call the shared script, hold no organisation value, and keep to the spec', () => {
  const read = f => fs.readFileSync(path.join(root, f), 'utf8');
  const gl = read('ci/gitlab/trace.yml'), gh = read('ci/github/trace.yml'), cf = read('ci/Containerfile');
  for (const y of [gl, gh]) assert.match(y, /\/opt\/trace\/ci\/publish\.sh/);
  assert.match(gl, /^spec:\n {2}inputs:/m);
  assert.match(gl, /CI_JOB_TOKEN/);
  assert.match(gl, /image:\n\s+description:[^\n]*\n(?!\s+default)/, 'image has no default');
  assert.match(gl, /tags:\n\s+type: array\n\s+description:[^\n]*\n(?!\s+default)/, 'tags has no default');
  assert.match(gh, /permissions:\n\s+contents: write/);
  assert.match(gh, /GITHUB_TOKEN/);
  assert.match(cf, /ARG BASE_IMAGE/);
  assert.match(cf, /COPY \. \/opt\/trace/);
  assert.match(gl, /safe\.directory "\$CI_PROJECT_DIR"/);
  assert.match(gh, /github\.ref_type == 'branch'/);
  noOwnHosts([gl, gh, cf]);
  assert.ok(fs.statSync(path.join(root, 'ci/publish.sh')).mode & 0o111, 'publish.sh is executable');
});

// a <script> or <link> from a CDN (the page text may name one: the logo list has "jsdelivr", and trace.js fetches an
// icon that is not bundled on demand, which the page survives without)
const CDN_TAG = /<(?:script|link)\b[^>]*(?:jsdelivr|googleapis|gstatic)/;

test('build-pages writes the index and three pages that load elkjs from the site, not from a CDN', () => {
  const d = tmp();
  const r = spawnSync('node', [path.join(root, 'tools/build-pages.js'), '--out', d], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr);
  for (const f of ['index.html', 'playground.html', 'showcase.html', 'features.html', 'vendor/elk.bundled.js'])
    assert.ok(fs.existsSync(path.join(d, f)), f);
  for (const f of ['playground.html', 'showcase.html', 'features.html']) {
    const html = fs.readFileSync(path.join(d, f), 'utf8');
    assert.ok(html.includes('<script src="vendor/elk.bundled.js"></script>'), `${f} loads the local elkjs`);
    assert.ok(!CDN_TAG.test(html), `${f} loads nothing from a CDN`);
  }
  const index = fs.readFileSync(path.join(d, 'index.html'), 'utf8');
  for (const m of index.matchAll(/href="([^"#]+)"/g)) assert.ok(fs.existsSync(path.join(d, m[1])), `index links ${m[1]}`);
});

test('vendor.localise fails loudly when the elkjs script tag is not there', () => {
  const { localise } = require('../tools/vendor.js');
  assert.throws(() => localise('<html></html>'), /elkjs/);
});

test('vendor.localise handles LF and CRLF templates alike', () => {
  const { localise } = require('../tools/vendor.js');
  const lf = fs.readFileSync(path.join(root, 'playground/template.html'), 'utf8').replace(/\r\n/g, '\n');
  for (const html of [lf, lf.replace(/\n/g, '\r\n')]) {
    const out = localise(html);
    assert.ok(!CDN_TAG.test(out));
    assert.ok(out.includes('<script src="vendor/elk.bundled.js"></script>'));
  }
});

test('the Pages component has a job named pages that publishes public/, with no organisation value', () => {
  const y = fs.readFileSync(path.join(root, 'ci/gitlab/pages.yml'), 'utf8');
  assert.match(y, /^pages:/m);
  assert.match(y, /artifacts:\n\s+paths:\n\s+- public/);
  assert.match(y, /build-pages\.js/);
  assert.match(y, /image:\n\s+description:[^\n]*\n(?!\s+default)/);
  noOwnHosts([y]);
});

test('the GitHub Pages workflow builds the site with build-pages.js and deploys public/', () => {
  const y = fs.readFileSync(path.join(root, '.github/workflows/pages.yml'), 'utf8');
  assert.match(y, /build-pages\.js --out public/);
  assert.match(y, /upload-pages-artifact@v\d+\n\s+with:\n\s+path: public/);
  assert.match(y, /deploy-pages@v\d+/);
  assert.match(y, /pages: write/);
  assert.match(y, /id-token: write/);
  noOwnHosts([y]);
});

test('publish commits exactly the rendered images, even when a path looks like a glob and other files are staged', () => {
  const { remote, work } = repo();
  fs.writeFileSync(path.join(work, 'docs/a1.svg'), 'old\n');
  git(work, 'add', 'docs/a1.svg'); git(work, 'commit', '-m', 'a1');
  git(work, 'push', remote, 'main');
  fs.writeFileSync(path.join(work, 'docs/a1.svg'), 'modified in the work tree\n');
  fs.writeFileSync(path.join(work, 'staged.txt'), 'staged\n');
  git(work, 'add', 'staged.txt');
  fs.writeFileSync(path.join(work, 'docs/a[1].trace'), 'a -> b\n');
  const r = pub(work, { TRACE_CURRENT_BRANCH: 'main', TRACE_PUSH_BRANCH: 'main', TRACE_PUSH_URL: remote });
  assert.strictEqual(r.status, 0, r.stderr);
  const files = git(remote, 'show', '--name-only', '--format=', 'main').trim().split('\n').sort();
  assert.deepStrictEqual(files, ['docs/a.svg', 'docs/a[1].svg']);
});

test('publish rejects a TRACE_FORMAT other than svg or png (exit 2)', () => {
  const { work } = repo();
  const r = pub(work, { TRACE_FORMAT: 'jpg' });
  assert.strictEqual(r.status, 2);
  assert.match(r.stderr, /TRACE_FORMAT.*svg.*png/);
});
