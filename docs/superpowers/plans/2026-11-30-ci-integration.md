# CI integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A pipeline on any CI renders the `.trace` files of a repository to SVG next to their sources and commits the changed images back, so markdown shows them with plain relative links.

**Architecture:** One Node script (`tools/render-all.js`) finds and renders; one shell script (`ci/publish.sh`) decides check or push and does the git work with a platform token; thin wrappers (a GitLab component, a GitHub workflow) only supply the image, the token and two branch names. Everything platform-independent is in the two scripts, so it is tested locally.

**Tech Stack:** Node 22 (CommonJS, no new dependency), bash, git, `node:test`; elkjs and resvg already in the repo.

**Spec:** `docs/superpowers/specs/2026-11-30-ci-integration-design.md`

## Global Constraints

- No dependency added to the engine beyond elkjs (CLAUDE.md). No YAML library: wrapper files are checked by string tests plus a manual parse.
- Error messages tell the person what to write instead and carry a line number (CLAUDE.md).
- Output is SVG next to the source, same basename; `--png` writes PNG instead of SVG (spec, "Output").
- Merge requests and forks are check-only; only the push branch commits; a push contains only the rendered images (spec, "Behaviour of the job").
- Token is the platform's short-lived job token (`CI_JOB_TOKEN` / `GITHUB_TOKEN`); a project access token is an optional input on GitLab (spec, "Decisions").
- No organisation-specific value (image path, runner tags, hostnames) anywhere in the repository; image and runner tags have no defaults in the component (spec, "Components").
- Ports in docs examples name their protocol (CLAUDE.md); UI text and docs use typographic apostrophes, code keeps straight ones.
- Spec deviation, on purpose: `ci/publish.sh` is added as the shared script both wrappers call (the spec listed the wrappers as holding the steps). The wrappers stay thin.
- Do not commit unless the user asks. Commit steps below are for the executor once the user has said to commit.

---

### Task 1: `tools/render-all.js`

**Files:**
- Create: `tools/render-all.js`
- Create: `test/ci.test.js`
- Modify: `package.json` (add script `render:docs`)

**Interfaces:**
- Produces: `renderAll({ root, check, png, theme }) -> Promise<{ written: string[], stale: string[], errors: string[], found: number }>`. Paths are relative to `process.cwd()`. `theme` is `'light' | 'dark' | null`.
- Produces: CLI `node tools/render-all.js [--root <dir>] [--check] [--png] [--dark | --light]`. stdout: one written path per line (nothing else). stderr: diagnostics. Exit 0 ok, 1 a diagram has errors, 3 stale in `--check`, 2 bad usage.
- Produces: `npm run render:docs`.

- [ ] **Step 1: Write the failing tests**

Create `test/ci.test.js`:

```js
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
```

- [ ] **Step 2: Run to verify it fails**

Run: `node --test test/ci.test.js`
Expected: FAIL (the script does not exist; `status` is 1 or null, not 0).

- [ ] **Step 3: Write `tools/render-all.js`**

```js
#!/usr/bin/env node
// Usage: node tools/render-all.js [--root docs] [--check] [--png] [--dark | --light]
// Draws every .trace file under the root next to itself (name.svg, or name.png with --png) and prints the path of
// each file it wrote on stdout, one per line; everything else goes to stderr. Run from the repository to document.
//   --check   draws in memory and writes nothing; exits 3 when an image is missing or differs from its source
//   exit      0 ok, 1 a diagram has errors (printed as file:line: message), 2 bad usage, 3 stale in --check
// A pipeline calls this through ci/publish.sh; docs/ci-integration.md explains how.
const fs = require('fs');
const path = require('path');
const ELK = require('elkjs/lib/elk.bundled.js');
const { compile } = require('../src/trace.js');
const { measure } = require('./measure.js');
const { toPng, available } = require('./png.js');

const SKIP = new Set(['node_modules', '.git', 'dist', 'out']);
const USAGE = 'Usage: node tools/render-all.js [--root docs] [--check] [--png] [--dark | --light]';

function findTrace(dir, out = []) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return out; }
  for (const e of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP.has(e.name)) findTrace(p, out); }
    else if (e.name.endsWith('.trace')) out.push(p);
  }
  return out;
}

async function renderAll({ root = 'docs', check = false, png = false, theme = null } = {}) {
  const res = { written: [], stale: [], errors: [], found: 0 };
  for (const file of findTrace(root)) {
    res.found++;
    const out = file.replace(/\.trace$/, png ? '.png' : '.svg');
    const r = await compile(fs.readFileSync(file, 'utf8'), measure, ELK, {});
    if (r.errors.length) { for (const e of r.errors) res.errors.push(`${file}:${e.line}: ${e.msg}`); continue; }
    if (r.empty) { res.errors.push(`${file}:1: nothing to draw: write at least one node or link`); continue; }
    // a PNG has no media queries to follow: it is light unless --dark
    const svg = r.standalone(png ? (theme || 'light') : theme);
    const data = png ? toPng(svg, { zoom: 1.5, dark: theme === 'dark' }) : Buffer.from(svg);
    const have = fs.existsSync(out) ? fs.readFileSync(out) : null;
    if (have && have.equals(data)) continue;
    if (check) res.stale.push(out);
    else { fs.writeFileSync(out, data); res.written.push(out); }
  }
  return res;
}

async function main(argv) {
  const args = argv.slice();
  const flag = f => { const i = args.indexOf(f); if (i < 0) return false; args.splice(i, 1); return true; };
  const check = flag('--check'), png = flag('--png'), dark = flag('--dark'), light = flag('--light');
  let root = 'docs';
  const ri = args.indexOf('--root');
  if (ri >= 0) { root = args[ri + 1]; args.splice(ri, 2); }
  if (args.length || !root || (dark && light)) { console.error(USAGE); return 2; }
  if (png && !available()) { console.error('PNG output needs @resvg/resvg-js: run npm install'); return 2; }
  const res = await renderAll({ root, check, png, theme: dark ? 'dark' : light ? 'light' : null });
  if (!res.found) console.error(`no .trace files under ${root}: nothing to draw`);
  for (const e of res.errors) console.error(e);
  for (const s of res.stale) console.error(`${s} is out of date: render it again (see docs/ci-integration.md: Run it by hand) and commit it`);
  for (const w of res.written) console.log(w);
  return res.errors.length ? 1 : res.stale.length ? 3 : 0;
}

if (require.main === module) main(process.argv.slice(2)).then(c => process.exit(c), e => { console.error(e.stack || e.message); process.exit(1); });
module.exports = { renderAll, findTrace };
```

In `package.json` scripts, after `"render": ...` add `"render:docs": "node tools/render-all.js",`.

- [ ] **Step 4: Run to verify it passes**

Run: `node --test test/ci.test.js`
Expected: PASS, 7 tests. If the determinism test fails, the SVG holds something that differs between runs (an id from a counter or a time): find it in the diff of the two files and fix it at its source in `src/trace.js`, never by normalising in the script.

- [ ] **Step 5: Commit**

```bash
git add tools/render-all.js test/ci.test.js package.json
git commit -m "Render every .trace file under a folder next to itself, with a check mode for CI"
```

---

### Task 2: `ci/publish.sh`

**Files:**
- Create: `ci/publish.sh` (executable)
- Modify: `test/ci.test.js` (append)

**Interfaces:**
- Consumes: `tools/render-all.js` CLI from Task 1 (stdout = written paths; exit 0/1/3).
- Produces: `ci/publish.sh`, configured by environment:
  - `TRACE_ROOT` (default `docs`), `TRACE_FORMAT` (`svg` default | `png`)
  - `TRACE_CURRENT_BRANCH` (the branch being built; empty for a merge request or fork)
  - `TRACE_PUSH_BRANCH` (the one branch that commits images)
  - `TRACE_PUSH_URL` (remote URL with credentials; used only when pushing)
  - `TRACE_GIT_NAME`, `TRACE_GIT_EMAIL` (default `trace-bot`, `trace-bot@noreply.invalid`)
  - Mode is decided here: push when `TRACE_CURRENT_BRANCH` is non-empty and equals `TRACE_PUSH_BRANCH`, otherwise check.
  - Exit 0 ok or nothing to do, 1 diagram error, 3 stale in check mode, 4 push failed.

- [ ] **Step 1: Write the failing tests** (append to `test/ci.test.js`)

```js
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
```

- [ ] **Step 2: Run to verify it fails**

Run: `node --test test/ci.test.js`
Expected: the five new tests FAIL (no `ci/publish.sh`).

- [ ] **Step 3: Write `ci/publish.sh`**

```bash
#!/usr/bin/env bash
# Draws the .trace files and, on the one branch that owns the images, commits and pushes the ones that changed.
# Everywhere else (other branches, merge requests, forks) it only checks that the committed images are current.
# The wrappers in ci/gitlab and ci/github call it; docs/ci-integration.md lists the variables:
#   TRACE_ROOT            folder to search (default docs)       TRACE_FORMAT   svg (default) or png
#   TRACE_CURRENT_BRANCH  the branch being built; empty for a merge request or a fork
#   TRACE_PUSH_BRANCH     the only branch that commits images
#   TRACE_PUSH_URL        remote URL with the platform's job token in it (read only when pushing)
#   TRACE_GIT_NAME / TRACE_GIT_EMAIL   author of the commit (trace-bot)
# Exit: 0 ok or nothing to do, 1 a diagram has errors, 2 missing setting, 3 images out of date (check), 4 push refused.
set -euo pipefail
set +x # the push url holds a token

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
root=${TRACE_ROOT:-docs}
opts=(--root "$root")
[ "${TRACE_FORMAT:-svg}" = png ] && opts+=(--png)
current=${TRACE_CURRENT_BRANCH:-}
target=${TRACE_PUSH_BRANCH:-}

if [ -z "$current" ] || [ "$current" != "$target" ]; then
  echo "checking that the images under $root are current (only ${target:-the push branch} commits them)" >&2
  exec node "$here/../tools/render-all.js" "${opts[@]}" --check
fi

if [ -z "${TRACE_PUSH_URL:-}" ]; then
  echo "TRACE_PUSH_URL is not set: set it to the repository URL with the job token in it (see docs/ci-integration.md)" >&2
  exit 2
fi

status=0
mapfile -t changed < <(node "$here/../tools/render-all.js" "${opts[@]}") || status=$?
# the script lists what it wrote even when another diagram failed; stdout is not lost, the exit code is kept
[ "$status" -ne 0 ] && exit "$status"
if [ "${#changed[@]}" -eq 0 ]; then
  echo "images are up to date: nothing to commit" >&2
  exit 0
fi

git add -- "${changed[@]}"
git -c "user.name=${TRACE_GIT_NAME:-trace-bot}" -c "user.email=${TRACE_GIT_EMAIL:-trace-bot@noreply.invalid}" \
  commit -m "Render Trace diagrams [skip ci]" >&2
if ! git push "$TRACE_PUSH_URL" "HEAD:refs/heads/$target" >&2; then
  echo "could not push to $target. On GitLab, check that the job token may push (Settings > CI/CD > Job token permissions >" >&2
  echo "Allow Git push requests to the repository), and that the user who started the pipeline may push to a protected branch" >&2
  echo "(the job token has that user's access); if the branch moved meanwhile, run the pipeline again." >&2
  exit 4
fi
echo "pushed ${#changed[@]} image(s) to $target" >&2
```

Then `chmod +x ci/publish.sh` and `git update-index --chmod=+x ci/publish.sh` after `git add` (a non-executable script is the most common pipeline failure).

- [ ] **Step 4: Run to verify it passes**

Run: `node --test test/ci.test.js`
Expected: PASS, 12 tests. Note `mapfile ... || status=$?` captures the exit of the process substitution only in bash 4.4+; if the exit code of the render step is lost on the executor's bash, replace the substitution by `out=$(node ... ) || status=$?` followed by `mapfile -t changed <<<"$out"` guarded for an empty string, and keep the tests as they are.

- [ ] **Step 5: Commit**

```bash
git add ci/publish.sh test/ci.test.js
git commit -m "ci/publish.sh: check everywhere, commit and push the rendered images on one branch only"
```

---

### Task 3: Image and wrappers (Containerfile, GitLab component, GitHub workflow)

**Files:**
- Create: `ci/Containerfile`
- Create: `ci/gitlab/trace.yml`
- Create: `ci/github/trace.yml`
- Modify: `test/ci.test.js` (append)

**Interfaces:**
- Consumes: `ci/publish.sh` environment from Task 2.
- Produces: an image that holds the repository at `/opt/trace` (so `/opt/trace/ci/publish.sh` exists), with `node`, `git`; GitLab component inputs `image` (required), `tags` (required, array), `root` (`docs`), `format` (`svg`), `stage` (`test`), `push_branch` (`$CI_DEFAULT_BRANCH`), `push_token_variable` (`CI_JOB_TOKEN`); GitHub reusable workflow inputs `image` (required), `root`, `format`.

- [ ] **Step 1: Write the failing tests** (append to `test/ci.test.js`)

```js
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
  noOwnHosts([gl, gh, cf]); // every host named in a shipped file is in a public allowlist
  assert.ok(fs.statSync(path.join(root, 'ci/publish.sh')).mode & 0o111, 'publish.sh is executable');
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `node --test test/ci.test.js`
Expected: the new test FAILs (files missing).

- [ ] **Step 3: Write the three files**

`ci/Containerfile`:

```dockerfile
# The image a pipeline job runs: Node, git and Trace with its fonts. Trace is not on npm, so build this from the
# repository root and push it to your own registry:
#   docker build -f ci/Containerfile -t <registry>/trace-ci:<tag> .
# BASE_IMAGE is yours to replace (an internal mirror, a hardened Node image); it needs node 20+, git and the CA of your
# network. Never turn certificate checks off inside the image: add the CA instead.
ARG BASE_IMAGE=docker.io/library/node:22-slim
FROM ${BASE_IMAGE}
USER root
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /opt/trace
COPY package.json package-lock.json ./
RUN npm ci
COPY . /opt/trace
RUN chmod +x /opt/trace/ci/publish.sh
# jobs run in the project's checkout, not here; the scripts are called by path
WORKDIR /
```

`ci/gitlab/trace.yml`:

```yaml
# GitLab CI component: draws the .trace files of the project and commits the images back.
# Use it from a project or from your component catalog:
#   include:
#     - project: <group>/<this-project>
#       file: ci/gitlab/trace.yml
#       inputs: {image: <registry>/trace-ci:<tag>, tags: [<your runner tags>]}
# One-time setup: Settings > CI/CD > Job token permissions > "Allow Git push requests to the repository" (GitLab 17.2+).
# See docs/ci-integration.md.
spec:
  inputs:
    image:
      description: Image built from ci/Containerfile, with Trace at /opt/trace
    tags:
      type: array
      description: Runner tags of the runner that runs the job (all of them, as your runner team defines them)
    root:
      default: docs
      description: Folder searched for .trace files
    format:
      default: svg
      options: [svg, png]
    stage:
      default: test
    push_branch:
      default: $CI_DEFAULT_BRANCH
      description: The one branch that commits the images (merge requests and other branches only check)
    push_token_variable:
      default: CI_JOB_TOKEN
      description: Name of the variable holding the token that may push; the job token unless a protected branch needs a project access token
---
trace-diagrams:
  stage: $[[ inputs.stage ]]
  image:
    name: $[[ inputs.image ]]
    entrypoint: [""]
  tags: $[[ inputs.tags ]]
  rules:
    - if: $CI_PIPELINE_SOURCE == "merge_request_event"
      changes: ["$[[ inputs.root ]]/**/*.trace", "$[[ inputs.root ]]/**/*.svg", "$[[ inputs.root ]]/**/*.png"]
    - if: $CI_COMMIT_BRANCH
      changes: ["$[[ inputs.root ]]/**/*.trace"]
  variables:
    TRACE_ROOT: $[[ inputs.root ]]
    TRACE_FORMAT: $[[ inputs.format ]]
    TRACE_PUSH_BRANCH: $[[ inputs.push_branch ]]
    TRACE_CURRENT_BRANCH: $CI_COMMIT_BRANCH   # empty in a merge request pipeline: check only
  script:
    - |
      token_var=$[[ inputs.push_token_variable ]]
      user=gitlab-ci-token; [ "$token_var" = CI_JOB_TOKEN ] || user=oauth2
      export TRACE_PUSH_URL="https://${user}:${!token_var}@${CI_SERVER_HOST}/${CI_PROJECT_PATH}.git"
      /opt/trace/ci/publish.sh
```

`ci/github/trace.yml`:

```yaml
# GitHub Actions reusable workflow: draws the .trace files of the repository and commits the images back.
# Call it from a workflow of your own (docs/ci-integration.md has the full example):
#   jobs:
#     trace:
#       uses: <owner>/<this-repo>/.github/workflows/trace.yml@<ref>   # or copy this file into .github/workflows/
#       with: {image: <registry>/trace-ci:<tag>}
# The caller grants the token the right to push: permissions: {contents: write}.
name: Trace diagrams
on:
  workflow_call:
    inputs:
      image:
        required: true
        type: string
        description: Image built from ci/Containerfile, with Trace at /opt/trace
      root:
        type: string
        default: docs
      format:
        type: string
        default: svg
jobs:
  trace:
    runs-on: ubuntu-latest
    container: ${{ inputs.image }}
    permissions:
      contents: write
    steps:
      - uses: actions/checkout@v4
      - name: Draw the diagrams and commit them
        env:
          TRACE_ROOT: ${{ inputs.root }}
          TRACE_FORMAT: ${{ inputs.format }}
          TRACE_PUSH_BRANCH: ${{ github.event.repository.default_branch }}
          TRACE_CURRENT_BRANCH: ${{ github.event_name == 'push' && github.ref_name || '' }}
          TRACE_PUSH_URL: https://x-access-token:${{ secrets.GITHUB_TOKEN }}@github.com/${{ github.repository }}.git
        run: |
          git config --global --add safe.directory "$GITHUB_WORKSPACE"
          /opt/trace/ci/publish.sh
```

- [ ] **Step 4: Run to verify it passes, then check what the test cannot**

Run: `node --test test/ci.test.js` — Expected: PASS, 13 tests.

Then parse both YAML files once by hand (no YAML library in the repo, so a scratch check, not a test):
`python3 -c "import sys,yaml; [list(yaml.safe_load_all(open(f))) for f in ('ci/gitlab/trace.yml','ci/github/trace.yml')]; print('yaml ok')"`
Expected: `yaml ok` (a GitLab component file is two YAML documents; `safe_load_all` handles that). If PyYAML is missing: `pip install pyyaml` in a scratch venv, or say it was not checked.

If Docker is available: `docker build -f ci/Containerfile -t trace-ci:test .` then run `docker run --rm -v "$PWD/examples/playground:/w" -w /w trace-ci:test node /opt/trace/tools/render-all.js --root . --check` (expect exit 3 or 0, not a crash). If the build cannot reach a registry, say so in the report.

- [ ] **Step 5: Commit**

```bash
git add ci test/ci.test.js
git commit -m "ci: image, GitLab component and GitHub workflow around ci/publish.sh"
```

---

### Task 4: `docs/ci-integration.md` and links

**Files:**
- Create: `docs/ci-integration.md`
- Modify: `README.md` (the docs list near line 182), `docs/getting-started.md` (one line at its end), `CLAUDE.md` (layout list: `ci/`, `tools/render-all.js`)

**Interfaces:**
- Consumes: the files from Tasks 1–3 (shown in the page through `<!-- source -->` markers, kept current by `npm run build:docs`; the existing test in `test/pages.test.js` already fails when a block is out of date, for every `docs/*.md`).

- [ ] **Step 1: Write the page**

Create `docs/ci-integration.md` with these sections, in this order, in the voice of the other docs (plain, second person, typographic apostrophes in prose):

1. **The idea** — keep `.trace` next to the markdown; the pipeline draws it and commits `name.svg`; markdown says `![Network](network.svg)`, which every Git host shows in files, merge requests and wikis, in clones and offline. One diagram, one link, no build step for the reader. Include the example:

   ````
   docs/
     network.trace
     network.svg      <- written by the pipeline
     README.md        <- ![Network zones](network.svg)
   ````
2. **What the pipeline does** — the four steps (find, draw, compare, commit) and the one rule: only the push branch commits, everything else only checks and fails with the command to run (`npm run render:docs`). Exit codes table (0, 1, 2, 3, 4) from `ci/publish.sh`.
3. **Run it by hand** — `node tools/render-all.js --root docs`, `--check`, `--png`, `--dark`.
4. **Build the image** — why (Trace is not on npm), the `docker build -f ci/Containerfile` line, `BASE_IMAGE`, and the CA rule (add the CA to the image, never disable verification). Show the Containerfile: `<!-- source ci/Containerfile "ci/Containerfile" -->` `<!-- /source -->`.
5. **GitLab** — one-time setup (job token push setting, GitLab 17.2+; the token has the access of the user who started the job; a push starts no pipeline), the include example, then `<!-- source ci/gitlab/trace.yml "ci/gitlab/trace.yml" -->` `<!-- /source -->`. A "protected branch" paragraph: the user who started the pipeline must be allowed to push; otherwise allow the role that merges, or set `push_token_variable` to the name of a masked variable holding a project access token with `write_repository` (never a personal token). A "pull mirrors" warning (GitLab advises against enabling the push setting there).
6. **GitHub** — caller example with `permissions: contents: write` and the push/pull_request triggers, then `<!-- source ci/github/trace.yml "ci/github/trace.yml" -->` `<!-- /source -->`. Mention branch protection rules that block `GITHUB_TOKEN` pushes and the same two ways out.
7. **Any other CI** — the contract in six lines: run `ci/publish.sh` from the project's checkout with `TRACE_PUSH_BRANCH`, `TRACE_CURRENT_BRANCH` (empty for a merge request), `TRACE_PUSH_URL` (the platform's short-lived token in the URL) and `TRACE_ROOT`; list every variable with its default (copy from the header of `ci/publish.sh`).
8. **Your own wrapper** — "A company usually keeps a private wrapper: it includes the generic component and fills in what only it knows (the image in its registry, its runner tags, its token variable). Keep those values out of this repository." No organisation values here, not even as examples (use `<registry>` and `<your runner tags>`).
9. **Troubleshooting** — a table: job passes but nothing is committed (no `.trace` changed: the job's `changes:` rule did not match); push refused (exit 4: setting off, protected branch, branch moved); `is out of date` on a merge request (run `npm run render:docs`, commit the images); commit appears but no pipeline (by design); the same diagram differs between runs (should not happen: report it, the tests check byte equality).

- [ ] **Step 2: Fill the source blocks and link the page**

Run: `npm run build:docs`
Expected: prints `doc sources: N blocks` with N three higher than before, and the page now holds the three files. (This script rebuilds the documentation pictures too; if it changes images unrelated to this work, `git checkout -- docs/images` for those and say so.)

Add to `README.md`, after the "How tuning works" line in the docs list:
`- [Diagrams in your markdown, from CI](docs/ci-integration.md): a pipeline draws the .trace files and commits the images; GitLab, GitHub or any CI.`
Add to the end of `docs/getting-started.md`:
`To have a pipeline draw the diagrams of a repository for you, see [Diagrams in your markdown, from CI](ci-integration.md).`
In `CLAUDE.md`, in "Layout of the repository", add under `tools/`: `render-all.js` (every .trace file under a folder, next to itself, with a check mode) and a bullet `- ci/: what a pipeline needs to draw a repository's diagrams and commit them (publish.sh, the image, the GitLab component, the GitHub workflow); docs/ci-integration.md is the user page.`

- [ ] **Step 3: Run the whole suite**

Run: `npm test`
Expected: all pass, including `test/ci.test.js` (13) and the docs-source test (no block out of date). Report the count of tests and any failure with its output; do not claim a pass without it.

- [ ] **Step 4: Commit**

```bash
git add docs/ci-integration.md README.md docs/getting-started.md CLAUDE.md
git commit -m "docs: ci-integration page (generic contract, GitLab, GitHub, any CI) and links"
```

---

### Task 5: GitLab Pages for the playground pages (elkjs vendored)

Added after the first approval, on the user's request ("a pipeline to publish the playground pages as GitLab Pages"; elkjs vendored, answered 2). Follows the spec addendum.

**Files:**
- Create: `tools/vendor.js`, `tools/build-pages.js`, `ci/gitlab/pages.yml`
- Modify: `tools/build-playground.js`, `tools/build-showcase.js`, `tools/build-features.js` (add `--out <file>` and `--vendor`), `test/ci.test.js` (append), `docs/ci-integration.md` (a Pages section), `package.json` (script `build:pages`), `CLAUDE.md` (one line under `tools/`)
- Run `npm install` first: `node_modules` (elkjs, resvg) is not installed in every checkout.

**Interfaces:**
- Produces: `tools/vendor.js` exporting `localise(html) -> html`: replaces the pinned jsDelivr elkjs `<script>` with `<script src="vendor/elk.bundled.js"></script>` and removes the Google Fonts `<link>` lines (the three `preconnect`/`stylesheet` lines). It throws if the elkjs script tag is not found, so a template change cannot silently leave a CDN reference.
- Produces: each of the three build scripts accepts `--out <file>` (default unchanged: `dist/<name>.html`) and `--vendor` (apply `localise`), as `build-compare.js` already accepts `--out`.
- Produces: `node tools/build-pages.js [--out public]`: writes `public/index.html`, `public/playground.html`, `public/showcase.html`, `public/features.html`, `public/vendor/elk.bundled.js` (copied from `node_modules/elkjs/lib/`). The comparison page is left out: it draws Mermaid live from a CDN and Mermaid is not a dependency of this project. `index.html` links the three pages with one line of text each, and says the comparison is built by `npm run build:compare`.
- Produces: GitLab component `ci/gitlab/pages.yml`, inputs `image` (required, no default), `tags` (required array, no default), `stage` (`deploy`), `publish_branch` (`$CI_DEFAULT_BRANCH`); a job named `pages` (GitLab requires that name) whose script is `cd /opt/trace && node tools/build-pages.js --out "$CI_PROJECT_DIR/public"` and whose `artifacts: paths: [public]`, `rules: if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH` (see Step 3 for the input).

- [ ] **Step 1: Write the failing tests** (append to `test/ci.test.js`)

```js
test('build-pages writes the index and three pages that load elkjs from the site, not from a CDN', () => {
  const d = tmp();
  const r = spawnSync('node', [path.join(root, 'tools/build-pages.js'), '--out', d], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr);
  for (const f of ['index.html', 'playground.html', 'showcase.html', 'features.html', 'vendor/elk.bundled.js'])
    assert.ok(fs.existsSync(path.join(d, f)), f);
  for (const f of ['playground.html', 'showcase.html', 'features.html']) {
    const html = fs.readFileSync(path.join(d, f), 'utf8');
    assert.ok(html.includes('<script src="vendor/elk.bundled.js"></script>'), `${f} loads the local elkjs`);
    assert.ok(!/jsdelivr|googleapis|gstatic/.test(html), `${f} has no CDN reference`);
  }
  const index = fs.readFileSync(path.join(d, 'index.html'), 'utf8');
  for (const m of index.matchAll(/href="([^"#]+)"/g)) assert.ok(fs.existsSync(path.join(d, m[1])), `index links ${m[1]}`);
});

test('vendor.localise fails loudly when the elkjs script tag is not there', () => {
  const { localise } = require('../tools/vendor.js');
  assert.throws(() => localise('<html></html>'), /elkjs/);
});

test('the Pages component has a job named pages that publishes public/, with no organisation value', () => {
  const y = fs.readFileSync(path.join(root, 'ci/gitlab/pages.yml'), 'utf8');
  assert.match(y, /^pages:/m);
  assert.match(y, /artifacts:\n\s+paths:\n\s+- public/);
  assert.match(y, /build-pages\.js/);
  assert.match(y, /image:\n\s+description:[^\n]*\n(?!\s+default)/);
  noOwnHosts([y]);
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `node --test test/ci.test.js` — Expected: the three new tests FAIL (files missing).

- [ ] **Step 3: Implement**

`tools/vendor.js`:

```js
// Makes a page self-contained for a site that cannot reach a CDN: the pinned elkjs script comes from vendor/ next to
// the page (tools/build-pages.js copies it there) and the Google Fonts links go (the page falls back to the system's
// fonts). Throws when the elkjs tag is not found, so a template change cannot leave a CDN reference behind.
const ELK_TAG = /<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/elkjs@[\d.]+\/lib\/elk\.bundled\.js"><\/script>/;
const FONT_LINES = /^<link rel="(?:preconnect"|stylesheet") href="https:\/\/fonts\.(?:googleapis|gstatic)\.com[^\n]*\n/gm;

function localise(html) {
  if (!ELK_TAG.test(html)) throw new Error('vendor: no jsDelivr elkjs <script> in the page: update tools/vendor.js to the template');
  return html.replace(ELK_TAG, '<script src="vendor/elk.bundled.js"></script>').replace(FONT_LINES, '');
}
module.exports = { localise };
```

In each of `build-playground.js`, `build-showcase.js`, `build-features.js`: read `--out` and `--vendor` from `process.argv` (same shape as `build-compare.js:24-25`), apply `localise` to `page` when `--vendor`, write to the chosen path (`fs.mkdirSync(path.dirname(out), { recursive: true })`), and keep the existing log line printing the real path. The default output stays `dist/<name>.html`.

`tools/build-pages.js`:

```js
#!/usr/bin/env node
// Usage: node tools/build-pages.js [--out public]
// Builds the site GitLab Pages serves: the playground, the showcase and the features page, each with elkjs from
// vendor/ (nothing loaded from a CDN), and an index. The comparison page is not in it: it draws Mermaid live from
// a CDN and Mermaid is not a dependency here (npm run build:compare builds it for a browser that can reach one).
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const root = path.join(__dirname, '..');
const oi = process.argv.indexOf('--out');
const out = path.resolve(oi >= 0 && process.argv[oi + 1] ? process.argv[oi + 1] : path.join(root, 'public'));

const PAGES = [
  ['playground', 'Playground', 'write a diagram and see it drawn'],
  ['showcase', 'Showcase', 'twenty real diagrams, with their notes'],
  ['features', 'Features', 'every feature of the language, without and with it'],
];
fs.mkdirSync(path.join(out, 'vendor'), { recursive: true });
for (const [id] of PAGES)
  execFileSync('node', [path.join(__dirname, `build-${id}.js`), '--vendor', '--out', path.join(out, `${id}.html`)], { stdio: ['ignore', 'ignore', 'inherit'] });
fs.copyFileSync(require.resolve('elkjs/lib/elk.bundled.js'), path.join(out, 'vendor/elk.bundled.js'));
const items = PAGES.map(([id, name, what]) => `  <li><a href="${id}.html">${name}</a>: ${what}</li>`).join('\n');
fs.writeFileSync(path.join(out, 'index.html'), `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Trace</title>
<style>:root{color-scheme:light dark}body{font:16px/1.5 system-ui,sans-serif;max-width:40rem;margin:3rem auto;padding:0 1rem}</style>
</head><body>
<h1>Trace</h1>
<p>Architecture and network diagrams from plain text.</p>
<ul>
${items}
</ul>
<p>The comparison with Mermaid is built by <code>npm run build:compare</code>: it draws Mermaid from a CDN.</p>
</body></html>
`);
console.log(`${out}: index and ${PAGES.length} pages`);
```

Add `"build:pages": "node tools/build-pages.js",` to `package.json` scripts and add `public/` to `.gitignore`.

`ci/gitlab/pages.yml`:

```yaml
# GitLab CI component: publishes the playground, the showcase and the features page as GitLab Pages.
# The pages load nothing from a CDN (elkjs is served from the site), so they work on a network that blocks one.
#   include:
#     - project: <group>/<this-project>
#       file: ci/gitlab/pages.yml
#       inputs: {image: <registry>/trace-ci:<tag>, tags: [<your runner tags>]}
# See docs/ci-integration.md.
spec:
  inputs:
    image:
      description: Image built from ci/Containerfile, with Trace at /opt/trace
    tags:
      type: array
      description: Runner tags of the runner that runs the job (all of them, as your runner team defines them)
    stage:
      default: deploy
---
pages:
  stage: $[[ inputs.stage ]]
  image:
    name: $[[ inputs.image ]]
    entrypoint: [""]
  tags: $[[ inputs.tags ]]
  rules:
    - if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH
  script:
    - cd /opt/trace && node tools/build-pages.js --out "$CI_PROJECT_DIR/public"
  artifacts:
    paths:
      - public
```

Note on the spec's `publish_branch` input: GitLab's `rules: if:` cannot compare against an input given as a literal branch name without quoting problems (the same reason the diagram component decides the branch in a script), so Pages publishes from the default branch only and the interface above is trimmed to `image`, `tags`, `stage`. A project that needs another branch wraps the job with its own `rules` through `extends`.

The image builds Trace's own pages from `/opt/trace`, not from the project's checkout: the site is Trace's playground, not the project's diagrams. (Publishing the project's own rendered diagrams as a site is not in scope.)

- [ ] **Step 4: Run to verify they pass**

Run: `node --test test/ci.test.js` — Expected: PASS, 16 tests.
Then check what a test cannot: `node tools/build-pages.js --out /tmp/pages-check && python3 -m http.server -d /tmp/pages-check 8099` in the background and fetch `http://localhost:8099/playground.html` with `curl -sI`; open nothing else. If a browser is not available, say that the pages were not looked at in a browser, and that the elkjs path (`vendor/elk.bundled.js`) was only checked as present and referenced. Check also that the CSS `font-family` stacks in the templates end in a generic family (`grep -n "font-family" playground/*.html`); if one does not, add `system-ui, sans-serif` to it in the template (a fallback is a no-change for pages with the fonts).

- [ ] **Step 5: Docs and commit**

In `docs/ci-integration.md`, add a section "GitLab Pages" after "GitLab": what it publishes, the include example, `<!-- source ci/gitlab/pages.yml "ci/gitlab/pages.yml" -->` `<!-- /source -->`, why the pages work without a CDN, that the comparison page is not part of the site and why. Add a row to the troubleshooting table: Pages job green but the site shows a 404 (Pages is not enabled for the project, or access control hides it from the viewer). Run `npm run build:docs`, then `npm test`; report the count.

```bash
git add tools ci test docs package.json .gitignore CLAUDE.md
git commit -m "ci: GitLab Pages for the playground, showcase and features pages, elkjs served from the site"
```

---

## Self-review

- **Spec coverage:** images committed back with relative links (Tasks 1, 4); job-token push with optional project-token input (Task 3 `push_token_variable`, Task 2 error text, Task 4 sections 5–6); check-only on merge requests and forks (Task 2 mode rule, tests); SVG default and `--png` (Task 1); `render-all.js` exit codes 0/1/3 (Task 1; 2 for usage, 4 push in publish.sh, both documented); `npm run render:docs` (Task 1); Containerfile built from this repo (Task 3); generic GitLab component with `spec: inputs:` and no org defaults (Task 3, asserted by a test); GitHub workflow (Task 3); `docs/ci-integration.md` linked from README and getting-started (Task 4); private wrapper described, not included (Task 4 section 8); loop prevention `[skip ci]` (Task 2); determinism test (Task 1); only-images-pushed safeguard (Task 2 test with an uncommitted `notes.txt`); job runs only when `.trace` changes (Task 3 `changes:`).
- **Gaps accepted and said so:** the spec's "the job runs when the component changes" is not done (a component change does not itself need a redraw; the first pipeline after a `.trace` change draws). A real GitLab or GitHub run is not possible here; scripted steps are tested against a local bare repository, the YAML is parsed once by hand, and the Docker build is best effort.
- **Names checked across tasks:** `renderAll`, `findTrace`, `TRACE_ROOT`, `TRACE_FORMAT`, `TRACE_CURRENT_BRANCH`, `TRACE_PUSH_BRANCH`, `TRACE_PUSH_URL`, `TRACE_GIT_NAME`, `TRACE_GIT_EMAIL`, `/opt/trace/ci/publish.sh`, `render:docs` are the same in the scripts, wrappers, tests and the docs outline.
