#!/usr/bin/env bash
set -euo pipefail
# `result` is the seam's outcome: on success the script only comments on the open issue, as `ui-corpus-issue.sh` does.
scripts=$(dirname "$0")
body=$(mktemp)
if [[ ${3:-} == success ]]; then
  {
    echo 'The nightly full seam is green again.'
    echo
    echo "Run: $2"
  } >"$body"
  bash "$scripts/file-issue-once.sh" 'Nightly seam failed' "$body" --comment-only
  exit 0
fi
shopt -s nullglob
logs=("$1"/*.log)
{
  echo 'The nightly full seam (`npm test` and every live file) failed on dev.'
  echo
  echo '## Failing tests'
  echo
  if ((${#logs[@]})); then
    all=$(mktemp)
    cat "${logs[@]}" >"$all"
    bash "$scripts/failing-tests.sh" "$all"
  else
    echo '- No part left a log; read the run.'
  fi
  echo
  echo "Run: $2"
} >"$body"
bash "$scripts/file-issue-once.sh" 'Nightly seam failed' "$body"
