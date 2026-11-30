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
case "${TRACE_FORMAT:-svg}" in
  svg) ;;
  png) opts+=(--png) ;;
  *) echo "TRACE_FORMAT is '${TRACE_FORMAT}': set it to svg or png" >&2; exit 2 ;;
esac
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

# A command substitution, not `mapfile < <(...)`: the exit code of a process substitution is lost on every bash.
# The script lists what it wrote even when another diagram failed; stdout is kept, and so is the exit code.
status=0
out=$(node "$here/../tools/render-all.js" "${opts[@]}") || status=$?
if [ "$status" -ne 0 ]; then exit "$status"; fi
changed=()
if [ -n "$out" ]; then mapfile -t changed <<<"$out"; fi
if [ "${#changed[@]}" -eq 0 ]; then
  echo "images are up to date: nothing to commit" >&2
  exit 0
fi

git --literal-pathspecs add -- "${changed[@]}"
git --literal-pathspecs -c "user.name=${TRACE_GIT_NAME:-trace-bot}" -c "user.email=${TRACE_GIT_EMAIL:-trace-bot@noreply.invalid}" \
  commit -m "Render Trace diagrams [skip ci]" -- "${changed[@]}" >&2
if ! git push "$TRACE_PUSH_URL" "HEAD:refs/heads/$target" >&2; then
  echo "could not push to $target. On GitLab, check that the job token may push (Settings > CI/CD > Job token permissions >" >&2
  echo "Allow Git push requests to the repository), and that the user who started the pipeline may push to a protected branch" >&2
  echo "(the job token has that user's access); if the branch moved meanwhile, run the pipeline again." >&2
  exit 4
fi
echo "pushed ${#changed[@]} image(s) to $target" >&2
