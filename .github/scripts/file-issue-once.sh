#!/usr/bin/env bash
# Comments on the open issue with the title <title>, or files one unless --comment-only. A filed issue ends in the "Blocked by"
# section, which tells a reader of ready tickets that nothing blocks it.
# Usage: file-issue-once.sh <title> <body-file> [--comment-only]
# A failed list stops the script: filing blind could duplicate.
set -euo pipefail
title=$1
body=$(cat "$2")
# Searched by title, so the lookup does not depend on how many other issues are open; the awk keeps only an exact match.
open=$(gh issue list --repo "$GITHUB_REPOSITORY" --state open --search "\"${title//\"/}\" in:title" --limit 100 --json number,title --jq '.[] | "\(.number)\t\(.title)"')
number=$(awk -F '\t' -v title="$title" '$2 == title { print $1; exit }' <<<"$open")
if [[ -n $number ]]; then
  gh issue comment "$number" --repo "$GITHUB_REPOSITORY" --body "$body"
elif [[ ${3:-} != --comment-only ]]; then
  gh issue create --repo "$GITHUB_REPOSITORY" --label bug,needs-info --title "$title" --body "$body"$'\n\n## Blocked by\n\n- None — can start immediately.'
fi
