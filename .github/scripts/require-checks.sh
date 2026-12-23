#!/usr/bin/env bash
# The admin role bypasses the ruleset, so caneff's own direct pushes still land. The rule is not strict (#970): a PR
# whose base is older than dev reads mergeable once its checks pass, and merging one PR does not make every other open PR
# run its tests again. The backstop for two merged changes that clash is the push run on dev (the full set) and
# nightly.yml; revert is the undo. Run by Chris; an existing ruleset of the same name is updated, not duplicated.
set -euo pipefail
name='dev: safety-net checks'
ruleset=$(cat <<EOF_JSON
{
  "name": "$name",
  "target": "branch",
  "enforcement": "active",
  "conditions": { "ref_name": { "include": ["refs/heads/dev"], "exclude": [] } },
  "bypass_actors": [{ "actor_id": 5, "actor_type": "RepositoryRole", "bypass_mode": "always" }],
  "rules": [{
    "type": "required_status_checks",
    "parameters": {
      "strict_required_status_checks_policy": false,
      "do_not_enforce_on_create": false,
      "required_status_checks": [{ "context": "test" }, { "context": "expected-files" }]
    }
  }]
}
EOF_JSON
)

if [[ ${1:-} == --dry-run ]]; then
  printf '%s\n' "$ruleset"
  exit 0
fi
repo=$(gh repo view --json nameWithOwner --jq .nameWithOwner)
id=$(gh api "repos/$repo/rulesets" --jq ".[] | select(.name == \"$name\") | .id")
if [[ -n $id ]]; then
  gh api -X PUT "repos/$repo/rulesets/$id" --input - <<<"$ruleset" >/dev/null
else
  gh api -X POST "repos/$repo/rulesets" --input - <<<"$ruleset" >/dev/null
fi
echo "Ruleset '$name' is on for $repo."
