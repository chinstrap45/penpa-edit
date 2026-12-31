#!/usr/bin/env bash
# Fetches the Penpa+ commit our code last merged, as the `upstream/master` ref the tests read. Not upstream's newest: a release
# there would fail every PR here (#1202). A hand merge of upstream (.agents/upstream-merge.md) moves the commit to the one it merged.
set -euo pipefail

commit=c9d80b5cebac388d51a1e8b5479205aa8a5f43b4
# A clone that has the commit only moves the ref back: a fetch at depth 1 would cut the clone's history there.
if git cat-file -e "$commit^{commit}" 2>/dev/null; then
  git update-ref refs/remotes/upstream/master "$commit"
else
  git fetch --no-tags --depth=1 https://github.com/swaroopg92/penpa-edit.git "+$commit:refs/remotes/upstream/master"
fi
