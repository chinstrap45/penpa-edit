#!/usr/bin/env bash
# Fetches the Penpa+ commit our code last merged, as the `upstream/master` ref the tests read. Not upstream's newest: a release
# there would fail every PR here (#1202). A hand merge of upstream (AGENTS.md § Upstream) moves the commit to the one it merged.
set -euo pipefail

commit=34e3fe97804e518288870b70d919e7e76ee18b4d
git fetch --no-tags --depth=1 https://github.com/swaroopg92/penpa-edit.git "$commit:refs/remotes/upstream/master"
