#!/usr/bin/env bash
# The nightly soak's report (`.github/workflows/soak-nightly.yml`): files one issue with the end of the soak's log, or
# comments on the open one. A missing log means a step before the soak failed.
# Usage: soak-issue.sh <log> <run-url>
set -euo pipefail
log=$1
run_url=$2
body=$(mktemp)
trap 'rm -f "$body"' EXIT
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
  echo
  printf '## Blocked by\n\n- None — can start immediately.\n'
} >"$body"
bash "$(dirname "$0")/file-issue-once.sh" 'Nightly soak failed' "$body"
