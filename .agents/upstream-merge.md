# Merging upstream by hand

The `upstream` remote is `swaroopg92/penpa-edit`, branch `master`. Nothing merges it on a schedule (Chris, 2026-12-15, #815: it had
not moved since 2026-06-02).

- A merge by hand is a merge into our `dev`, never a rebase, run as `git -c merge.ours.driver=true merge upstream/master`, so a file
  we own (`merge=ours` in `.gitattributes`) keeps our side where both sides changed it. Never write the driver to a config.
- Upstream's change to an owned file only they changed, or a file they add, still comes in: restore or drop it before committing.
  Every other upstream file follows `CODING_STANDARDS.md` § Upstream files.
- The driver shows no conflict where it drops upstream's change to an owned file, so read those diffs by hand.
- The merge also moves the commit in `.github/scripts/fetch-upstream.sh`, which CI compares against.
- The PR lands with a merge commit, never a squash, which would bring every change up again at the next merge (#1209).
- Nothing goes back to upstream: no commit, push or PR (Chris, 2026-11-13), and the remote's push URL stays disabled.
  `gh repo set-default` names `chinstrap45/penpa-edit`, so `gh pr create` targets the fork.
