# Diagrams in your markdown, from CI

## The idea

Keep the `.trace` file next to the markdown that shows it. A pipeline draws it and commits `name.svg` beside it. The
markdown says `![Network](network.svg)`, and every Git host shows that image in files, merge requests and wikis, in
clones and offline. One diagram, one link, no build step for the reader.

```
docs/
  network.trace
  network.svg      <- written by the pipeline
  README.md        <- ![Network zones](network.svg)
```

SVG is the format to use in CI. It follows the reader’s light or dark theme, and it is byte for byte the same on every
run. A PNG (`format: png`) is also possible, but `--check` on a PNG is stable only with the same image and the same
fonts, so a PNG can read as out of date on a runner that differs from the one that drew it.

## What the pipeline does

1. **Find** every `.trace` file under one folder (`docs` by default).
2. **Draw** each of them in memory.
3. **Compare** the drawing with the image next to it.
4. **Commit** the images that changed, but only on the one branch that owns them.

That last point is the one rule: only the push branch (the default branch, unless you say otherwise) commits.
Everywhere else (other branches, merge requests, forks) the job only checks. When an image is out of date it fails and
tells you to render again (see Run it by hand) and commit the images: with the pipeline's image, the `docker run` command there; `npm run render:docs` only inside the Trace repository.

`ci/publish.sh` ends with one of these exit codes:

| Code | Meaning |
|------|---------|
| 0 | Ok, or nothing to do (no change in the images, or no `.trace` file found) |
| 1 | A diagram has errors; they are printed as `file:line: message` |
| 2 | A missing setting (`TRACE_PUSH_URL` when the job would push), or bad usage of `render-all.js` |
| 3 | Check mode: an image is missing or out of date |
| 4 | The push was refused |

The commit message is `Render Trace diagrams [skip ci]`, so a push by the pipeline starts no new pipeline on most
platforms. (On GitLab a push with a job token starts none anyway.)

## Run it by hand

The same script a pipeline calls, from the repository that has the diagrams:

```
node tools/render-all.js --root docs            # draws every .trace under docs, next to itself
node tools/render-all.js --root docs --check    # writes nothing; exits 3 when an image is missing or out of date
node tools/render-all.js --root docs --png      # name.png instead of name.svg
node tools/render-all.js --root docs --dark     # drawn for a dark page (or --light)
node tools/render-all.js --root docs --no-embed-fonts   # SVGs lettered by the reader's fonts (smaller files)
```

An SVG carries the faces of Inter it uses (and the hand font of a hand-drawn diagram, and JetBrains Mono for code),
each cut to the characters it draws, so it reads the same on a machine without them, offline too. That adds about
10 to 20 KB to a drawing; `--no-embed-fonts` leaves it out.

It prints the path of each file it wrote on stdout, and everything else on stderr. In the Trace repository,
`npm run render:docs` is the same command, but it exists only inside the Trace repository. `--root` must be a subfolder: the GitLab job only starts when a changed file
matches `<root>/**/*.trace`, and a root of `.` never matches.

A project that only has diagrams has neither `npm` script nor `tools/render-all.js`. A contributor renders with the
pipeline's own image:

```
docker run --rm --user "$(id -u):$(id -g)" -v "$PWD:/w" -w /w <registry>/trace-ci:<tag> node /opt/trace/tools/render-all.js --root docs
```

Use the same image tag as the pipeline: images drawn by another version of Trace fail the check.

## Build the image

The job runs in an image that holds Node, git and Trace with its fonts. Trace is not on npm, so you build it once from
the repository root and push it to your own registry:

```
docker build -f ci/Containerfile -t <registry>/trace-ci:<tag> .
docker push <registry>/trace-ci:<tag>
```

`BASE_IMAGE` (a build argument) is the image it starts from, `docker.io/library/node:22-slim` by default. Replace it
with an internal mirror or a hardened Node image if you want to: `--build-arg BASE_IMAGE=<registry>/node:22`. The base
needs node 20 or later, git AND bash (the scripts are bash), either already there or installable with `apt`. A Node image on Debian
or Ubuntu works as is; a UBI (`dnf`) or Alpine base needs a Containerfile of its own.

Behind a proxy that re-signs HTTPS, the build needs your network’s CA. Add it to the image, and never turn certificate checks off. Copying the certificate and
refreshing the operating system’s trust store is not enough for `npm ci`, because Node does not read that store by
default: set `NODE_EXTRA_CA_CERTS` to the certificate file as well (git uses the system store). The shipped Containerfile
has no CA hook, so this is a line you add to your copy, before `RUN npm ci`, for example
`COPY <your-ca>.crt /usr/local/share/ca-certificates/` and `ENV NODE_EXTRA_CA_CERTS=/usr/local/share/ca-certificates/<your-ca>.crt`.
`npm ci` is the step that fails when the CA is missing.

<!-- source ci/Containerfile "ci/Containerfile" -->
<details><summary>ci/Containerfile</summary>

```
# The image a pipeline job runs: Node, git and Trace with its fonts. Trace is not on npm, so build this from the
# repository root and push it to your own registry:
#   docker build -f ci/Containerfile -t <registry>/trace-ci:<tag> .
# BASE_IMAGE is yours to replace (an internal mirror, a hardened Node image); it needs node 20+, git AND bash (the scripts are
# bash), either present or installable by apt, and the CA of your network. Never turn certificate checks off inside the image: add the CA instead.
ARG BASE_IMAGE=docker.io/library/node:22-slim
FROM ${BASE_IMAGE}
USER root
RUN command -v git >/dev/null || (apt-get update && apt-get install -y --no-install-recommends git ca-certificates \
  && rm -rf /var/lib/apt/lists/*)
WORKDIR /opt/trace
COPY package.json package-lock.json ./
RUN npm ci
COPY . /opt/trace
RUN chmod +x /opt/trace/ci/publish.sh
# jobs run in the project's checkout, not here; the scripts are called by path
WORKDIR /
```

</details>
<!-- /source -->

## GitLab

`ci/gitlab/trace.yml` is a GitLab CI component. The job pushes with the job token, which GitLab allows only when you
switch it on, once per project: **Settings > CI/CD > Job token permissions > Allow Git push requests to the
repository** (GitLab 17.2 or later). The token has the access of the user who started the job. A push made with a job
token starts no pipeline.

Add the include to the `.gitlab-ci.yml` of the project that has the diagrams:

```yaml
include:
  - project: <group>/<this-project>
    file: ci/gitlab/trace.yml
    inputs:
      image: <registry>/trace-ci:<tag>
      tags: [<your runner tags>]
```

The inputs are `image` and `tags` (both required), `root`, `format`, `stage`, `push_branch` and
`push_token_variable`. The job runs on merge requests and branches only when a file under `root` changed: a `.trace`
file on a branch, a `.trace`, `.svg` or `.png` file in a merge request. A project that has both branch and merge
request pipelines runs the job twice for the same change. On the default branch that is once as a check and once as the commit; on a feature
branch with an open merge request both only check. That is normal GitLab behaviour.

<!-- source ci/gitlab/trace.yml "ci/gitlab/trace.yml" -->
<details><summary>ci/gitlab/trace.yml</summary>

```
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
      git config --global --add safe.directory "$CI_PROJECT_DIR"
      token_var=$[[ inputs.push_token_variable ]]
      user=gitlab-ci-token; [ "$token_var" = CI_JOB_TOKEN ] || user=oauth2
      export TRACE_PUSH_URL="${CI_PROJECT_URL%%://*}://${user}:${!token_var}@${CI_PROJECT_URL#*://}.git"
      /opt/trace/ci/publish.sh
```

</details>
<!-- /source -->

**Protected branch.** On a protected branch the job token may push only if the user who started the pipeline may. If
the pipeline is started by people who cannot push, either allow the role that merges, or set `push_token_variable` to
the name of a CI/CD variable, **masked and protected** (otherwise any branch pipeline of any developer can read it), that holds a project access token with the `write_repository` scope. The branch the token pushes to must be protected too. Never use a
personal token.

**Pull mirrors.** GitLab advises against enabling the push setting on a project that is a pull mirror. Keep the pipeline on the project that owns the diagrams.

`ci/publish.sh` must be executable in git. If you copy the files to another repository, run
`git update-index --chmod=+x ci/publish.sh`. The repository’s `.gitattributes` keeps `*.sh` files on LF endings, so a
Windows checkout does not break the script.

## GitLab Pages

`ci/gitlab/pages.yml` is a second GitLab CI component. It publishes Trace's own playground, showcase and features page
as GitLab Pages, from the image (Trace is at `/opt/trace`), not from the diagrams of your project. It runs on the
default branch only, in a job named `pages` (GitLab requires that name), and keeps `public/` as the artifact.

```yaml
include:
  - project: <group>/<this-project>
    file: ci/gitlab/pages.yml
    inputs:
      image: <registry>/trace-ci:<tag>
      tags: [<your runner tags>]
```

The inputs are `image` and `tags` (both required) and `stage` (`deploy`). A project that needs another branch wraps
the job with its own `rules` through `extends`.

<!-- source ci/gitlab/pages.yml "ci/gitlab/pages.yml" -->
<details><summary>ci/gitlab/pages.yml</summary>

```
# GitLab CI component: publishes the playground, the showcase and the features page as GitLab Pages.
# The pages load elkjs and the fonts from the site; only an icon outside the bundled set is still fetched on demand
# from jsDelivr (docs/ci-integration.md).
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

</details>
<!-- /source -->

The pages work on a network that blocks the internet: `node tools/build-pages.js` loads elkjs from `vendor/` on the
site instead of jsDelivr, and leaves out the Google Fonts links, so the page uses the fonts of the viewer's system. The
icons and logos Trace bundles are drawn offline; an icon outside the bundled set is fetched from a CDN when a diagram
asks for it, and is missing on a network that blocks it.

The comparison page is not part of the site: it draws Mermaid live from a CDN (Mermaid is only a dev dependency of
this project, for scoring its drawings). `npm run build:compare` builds it for a browser that can reach one. To try the site on your machine,
run `npm run build:pages` (it writes `public/`) and serve that folder with any static server.

## GitHub Pages

`.github/workflows/pages.yml` publishes the same site from the Trace repository on GitHub, at
`https://<owner>.github.io/<repository>/`. It runs on every push to `main` (and by hand, from the Actions tab): it
installs the dependencies, runs `node tools/build-pages.js --out public` and hands `public/` to GitHub Pages. It needs
no image and no secret, only one setting, once: Settings > Pages > Source: GitHub Actions. Pages is free for a public
repository; a private one needs a paid plan, and its site is public all the same unless the plan is Enterprise.

A repository kept on another forge (Forgejo, Gitea) can push-mirror to GitHub: every push there then updates the site.

<!-- source .github/workflows/pages.yml ".github/workflows/pages.yml" -->
<details><summary>.github/workflows/pages.yml</summary>

```
# Publishes Trace's own playground, showcase and features page as GitHub Pages, on every push to the default branch.
# The pages load elkjs from the site and use the system fonts; only an icon outside the bundled set is still fetched on demand
# from jsDelivr. Once per repository: Settings > Pages > Source: GitHub Actions. See docs/ci-integration.md.
name: Pages
on:
  push:
    branches: [main]
  workflow_dispatch:
permissions:
  contents: read
  pages: write
  id-token: write
concurrency:
  group: pages
  cancel-in-progress: false
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: node tools/build-pages.js --out public
      - uses: actions/upload-pages-artifact@v3
        with:
          path: public
  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - id: deployment
        uses: actions/deploy-pages@v4
```

</details>
<!-- /source -->

## GitHub

`ci/github/trace.yml` is a reusable workflow. A reusable workflow is only callable from `.github/workflows/`, so copy
the file to `.github/workflows/trace.yml` of the repository that has the diagrams, and call it from a workflow of your
own. The calling workflow carries the change filter (`paths`) and the permission to push (`contents: write`); a reusable
workflow cannot do either for its caller.

```yaml
name: Diagrams
on:
  push:
    paths: ['docs/**/*.trace']
  pull_request:
    paths: ['docs/**/*.trace', 'docs/**/*.svg', 'docs/**/*.png']
permissions:
  contents: write
jobs:
  trace:
    uses: ./.github/workflows/trace.yml
    with:
      image: <registry>/trace-ci:<tag>
```

A private image needs the caller to add `credentials:` to the workflow's `container:` (the shipped file has none: edit your copy).

The job commits on pushes to the default branch and only checks everywhere else. If a branch protection rule blocks
pushes made with `GITHUB_TOKEN` (exit code 4), there are two ways out. Let the pushing identity bypass the rule for the
default branch (if that identity is the workflow's `GITHUB_TOKEN`, any workflow on any branch with `contents: write` can
then push to the default branch, so prefer a dedicated app or bot token kept in a secret). Or edit your copy of the workflow (it is a file in your repository): the workflow has no input for
another token, so change it to read a secret that holds the token of a bot or app that may push, in place of
`secrets.GITHUB_TOKEN`.

<!-- source ci/github/trace.yml "ci/github/trace.yml" -->
<details><summary>ci/github/trace.yml</summary>

```
# GitHub Actions reusable workflow: draws the .trace files of the repository and commits the images back.
# A reusable workflow is only callable from .github/workflows/: copy this file to .github/workflows/trace.yml of the
# repository that has the diagrams, then call it from a workflow of your own (docs/ci-integration.md has the full example):
#   on:
#     push: {paths: ['docs/**/*.trace']}
#     pull_request: {paths: ['docs/**/*.trace', 'docs/**/*.svg', 'docs/**/*.png']}
#   permissions: {contents: write}
#   jobs:
#     trace:
#       uses: ./.github/workflows/trace.yml
#       with: {image: <registry>/trace-ci:<tag>}
# The CALLING workflow carries the change filter (the paths above), since a reusable workflow cannot, and it must grant
# the token the right to push: permissions: {contents: write}.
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
          TRACE_CURRENT_BRANCH: ${{ github.event_name == 'push' && github.ref_type == 'branch' && github.ref_name || '' }}
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
        run: |
          git config --global --add safe.directory "$GITHUB_WORKSPACE"
          export TRACE_PUSH_URL="${GITHUB_SERVER_URL%%://*}://x-access-token:${GITHUB_TOKEN}@${GITHUB_SERVER_URL#*://}/${GITHUB_REPOSITORY}.git"
          /opt/trace/ci/publish.sh
```

</details>
<!-- /source -->

## Any other CI

The wrappers are thin. Anything that can run a shell script from a checkout of the project can do the same: run
the job in the image built from `ci/Containerfile`, with the project’s checkout as its working directory (git and
`--root` are relative to it), and call `/opt/trace/ci/publish.sh` with these variables. Without the image, install the
script and Trace so that `ci/publish.sh` finds `tools/render-all.js` next to it (it looks relative to itself), and still
run it from the project’s checkout.

| Variable | Meaning | Default |
|----------|---------|---------|
| `TRACE_PUSH_BRANCH` | The only branch that commits images | none: without it, the job only checks |
| `TRACE_CURRENT_BRANCH` | The branch being built; empty for a merge request or a fork | empty (check only) |
| `TRACE_PUSH_URL` | The remote URL with the platform’s short-lived token in it; read only when pushing, exit 2 when missing | none |
| `TRACE_ROOT` | The folder to search | `docs` |
| `TRACE_FORMAT` | `svg` or `png` | `svg` |
| `TRACE_GIT_NAME` | Author name of the commit | `trace-bot` |
| `TRACE_GIT_EMAIL` | Author email of the commit | `trace-bot@noreply.invalid` |

The script switches `set -x` off, since the push URL holds a token. Keep the token out of your job log in the same
way, and give the job only the access it needs to push to one branch.

## Your own wrapper

A company usually keeps a private wrapper: it includes the generic component and fills in what only it knows (the image
in its registry, its runner tags, its token variable). Keep those values out of this repository. Where the examples
above say `<registry>` and `<your runner tags>`, your wrapper says the real ones, once, for every project.

## Troubleshooting

| What you see | Why, and what to do |
|--------------|---------------------|
| The job passes but nothing is committed | No `.trace` file changed: the job’s `changes:` rule did not match, or the images were already current. Check `root` (a subfolder, never `.`). |
| The push is refused (exit 4) | The job token push setting is off, the branch is protected against the user who started the pipeline, or the branch moved meanwhile (run the pipeline again). |
| `is out of date` on a merge request | Render again with the pipeline's image (the `docker run` command in Run it by hand; `npm run render:docs` only inside the Trace repository) and commit the images. |
| A commit appears but no pipeline starts | By design: a push with a job token starts no pipeline, and the message says `[skip ci]`. |
| The same diagram differs between runs | It should not: the tests check byte equality. For a PNG, the image and its fonts must be the same. Otherwise, report it. |
| The job runs twice for one change | Branch and merge request pipelines both exist: on the default branch one checks and one commits, elsewhere both check. Normal GitLab behaviour. |
| `npm ci` fails while building the image | Usually your network’s CA is missing from the image: add it, do not disable certificate checks. |
| The Pages job is green but the site shows a 404 | Pages is not enabled for the project, or its access control hides the site from the viewer (Settings > General > Visibility, Pages). |
