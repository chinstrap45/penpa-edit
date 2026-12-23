#!/usr/bin/env bash
set -euo pipefail
# `result` is the seam's outcome: on success the script only comments on the open issue.
scripts=$(dirname "$0")
title='Nightly seam failed'
logdir=$1 url=$2 result=$3
body=$(mktemp)
if [[ $result == success ]]; then
  {
    echo 'The nightly full seam is green again.'
    echo
    echo "Run: $url"
  } >"$body"
  bash "$scripts/file-issue-once.sh" "$title" "$body" --comment-only
  exit 0
fi
shopt -s nullglob
logs=("$logdir"/*.log)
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
  echo "Run: $url"
} >"$body"
bash "$scripts/file-issue-once.sh" "$title" "$body"
