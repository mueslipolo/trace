# CI integration: Trace diagrams in markdown

Status: approved in conversation, 2026-11-30. Spec for review before the implementation plan.

## Goal

Let a repository keep `.trace` sources next to its markdown, and have its pipeline render them to images that the
markdown links to, so the diagrams show in the GitLab or GitHub UI (files, merge requests, wikis), in clones and
offline. Works on any CI; GitLab and GitHub get ready-made wrappers. Organisation-specific values live in a private
wrapper outside this repository.

## Decisions

- **Images are committed back to the repository** by the pipeline. Markdown uses plain relative links
  (`![Network](network.svg)`); no absolute URLs, no Pages, no rewriting of the markdown.
- **Token: the platform's short-lived job token**, not a stored secret.
  - GitLab: `CI_JOB_TOKEN`; needs the project setting *Settings → CI/CD → Job token permissions → Allow Git push
    requests to the repository* (GitLab 17.2 or later, off by default). The token has the access of the user who
    started the job. A push with it starts no pipeline.
  - GitHub: `GITHUB_TOKEN` with `permissions: contents: write`.
  - Optional fallback input: a project access token (GitLab) for a protected branch the triggering user cannot
    push to.
- **Merge requests and forks are check-only**: the job fails when a committed image is stale and says to run
  `npm run render:docs`. Only the default branch (or a configured branch) commits.
- **Output**: SVG next to the source, same basename. PNG is opt-in (`--png`).

## Components

| Path | Role |
|------|------|
| `tools/render-all.js` | The one script every wrapper calls. Finds `*.trace` under `--root` (default `docs/`), renders each next to its source. `--check` renders in memory and compares. `--png`, `--dark` optional. Exit 0 ok, 1 a diagram has errors (printed `file:line: message`), 3 stale in `--check`. |
| `npm run render:docs` | Script entry for `render-all.js`. |
| `ci/Containerfile` | Image with Node, Trace, resvg and the Inter fonts, built from this repository (Trace is private and not on npm). |
| `ci/gitlab/trace.yml` | Generic GitLab CI component with `spec: inputs:` (root, image, mode, branch, tags, push token variable). No organisation values; image and runner tags have no defaults. |
| `ci/github/trace.yml` | Equivalent GitHub Actions workflow. |
| `docs/ci-integration.md` | User page: the contract, snippets for GitLab, GitHub and a plain shell script, token setup, protected branches, pull mirrors, check-only mode. Linked from `README.md` and `docs/getting-started.md`. |

The private wrapper (registry image path, the three runner tags, token variable) is not in this repository. The page
says it exists and what it fills in, and nothing more.

## Behaviour of the job

1. Run `render-all.js` (`--check` on merge requests and forks).
2. If any output changed: configure a bot identity, `git add` only the rendered files, commit
   `Render Trace diagrams [skip ci]`, push to the branch with the job token.
3. Nothing changed: exit 0 and say so. No `.trace` file found: exit 0 with a message.
4. The job runs only when a `.trace` file or the component changes.

Safeguards: a push never includes anything but the rendered images; the job never pushes from a merge request;
`[skip ci]` is kept as a fallback for CI systems that would loop.

## Determinism

The same input must give byte-identical output, so the bot never commits noise. The engine measures text with the
bundled `inter-metrics.js` and a test asserts two runs agree.

## Testing

- `render-all.js`: finds files, writes siblings, `--check` detects a stale image and a missing one, an error exits 1
  with file and line, two runs are byte-identical, an empty root exits 0.
- The component and workflow YAML parse, and the snippets in `docs/ci-integration.md` match the real files (as
  the docs sources already do).
- Not testable here: a real GitLab or GitHub run. The scripted steps are run locally against a throwaway git
  repository, and the report says the platform side was not run.

## Out of scope

Rewriting markdown, hosting the images elsewhere, the private wrapper, publishing Trace to npm.

## Addendum: GitLab Pages for the playground pages (2026-11-30)

Requested after the first approval. Decisions: the playground, showcase and features pages are published as GitLab
Pages by a generic component, `ci/gitlab/pages.yml` (inputs `image`, `tags`, `stage`; no organisation values), built
by `tools/build-pages.js` into `public/` with an index. elkjs is vendored into `public/vendor/` and the Google Fonts
links are dropped (`tools/vendor.js`), so the site works where a browser cannot reach a CDN. The comparison page is
left out: it draws Mermaid live from a CDN, and Mermaid is not a dependency of the project. Publishes from the default
branch only. A GitHub Pages workflow was offered and not asked for: not included. The private wrapper includes this
component too.
