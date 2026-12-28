#!/usr/bin/env bash
set -euo pipefail
scripts=$(dirname "$0")
title='Nightly seam failed'
logdir=$1 url=$2 seam=$3 firefox=$4 webkit=$5
body=$(mktemp)
if [[ $seam == success && $firefox == success && $webkit == success ]]; then
  {
    echo 'The nightly full seam is green again.'
    echo
    echo "Run: $url"
  } >"$body"
  bash "$scripts/file-issue-once.sh" "$title" "$body" --comment-only
  exit 0
fi
shopt -s nullglob

failing() {
  local heading=$1
  shift
  echo "## $heading"
  echo
  if (($# == 0)); then
    echo '- No part left a log; read the run.'
  else
    local all names
    all=$(mktemp)
    cat "$@" >"$all"
    # Node's non-TTY report closes with a "failing tests:" block of "test at <file:line:col>" then "✖ <title> (<duration>)";
    # a failing todo test is listed there with ⚠ instead.
    names=$(awk '
      /^✖ failing tests:$/ { block = 1; next }
      block && /^test at / { at = substr($0, 9); next }
      block && at != "" && /^✖ / { title = $0; sub(/^✖ /, "", title); sub(/ \([0-9.]+m?s\)$/, "", title); print "- `" at "` " title }
      { if (!/^test at /) at = "" }
    ' "$all")
    if [[ -n $names ]]; then
      printf '%s\n' "$names"
    else
      echo "- No failing test is named in the log; read the run."
    fi
  fi
  echo
}

# A Firefox part's log is `firefox-<part>.log` and the WebKit run's `webkit.log`; every other log is the Chromium seam's.
chromium_logs=() firefox_logs=() webkit_logs=()
for log in "$logdir"/*.log; do
  case ${log##*/} in
    firefox-*) firefox_logs+=("$log") ;;
    webkit.log) webkit_logs+=("$log") ;;
    *) chromium_logs+=("$log") ;;
  esac
done
{
  if [[ $seam != success ]]; then
    # shellcheck disable=SC2016 # the backticks are Markdown
    echo 'The nightly full seam (`npm test` and every live file) failed on dev.'
  elif [[ $webkit == success ]]; then
    echo 'The nightly Firefox run failed on dev.'
  elif [[ $firefox == success ]]; then
    echo 'The nightly WebKit run failed on dev.'
  else
    echo 'The nightly Firefox and WebKit runs failed on dev.'
  fi
  echo
  [[ $seam == success ]] || failing 'Failing tests' "${chromium_logs[@]}"
  [[ $firefox == success ]] || failing 'Failing tests in Firefox' "${firefox_logs[@]}"
  [[ $webkit == success ]] || failing 'Failing tests in WebKit' "${webkit_logs[@]}"
  echo "Run: $url"
} >"$body"
bash "$scripts/file-issue-once.sh" "$title" "$body"
