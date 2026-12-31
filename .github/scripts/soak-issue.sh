#!/usr/bin/env bash
# The nightly soak's report: a failed one files an issue with the end of the soak's log, or comments on the open one, and a green
# one comments on it. A missing log means a step before the soak failed.
# Usage: soak-issue.sh <log> <run-url> <job-status>
set -euo pipefail
log=$1
run_url=$2
status=$3
title='Nightly soak failed'
body=$(mktemp)
trap 'rm -f "$body"' EXIT
if [[ $status == success ]]; then
  {
    echo 'The nightly soak is green again.'
    echo
    echo "Run: $run_url"
  } >"$body"
  bash "$(dirname "$0")/file-issue-once.sh" "$title" "$body" --comment-only
  exit 0
fi
{
  echo 'The nightly soak (`npm run soak`, `live/soak.mjs`) failed.'
  echo
  if [[ -f $log ]]; then
    echo '```'
    tail -n 40 "$log"
    echo '```'
  else
    echo 'The soak never started: a step before it (npm ci or the Chromium install) failed.'
  fi
  echo
  echo "Run: $run_url"
} >"$body"
bash "$(dirname "$0")/file-issue-once.sh" "$title" "$body"
