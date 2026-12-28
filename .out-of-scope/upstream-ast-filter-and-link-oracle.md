# Method-level upstream filter

A check proposed for the engine/UI split is not built: an `acorn` parse of upstream commits that touch owned files, to
skip the ones that only change UI methods the fork retired. The other half of #808, a link oracle, is built as the fixed
link-write test of #909 (Chris, 2026-12-21), not as a fuzz.

## Why this is out of scope

It would cut down a stream of upstream commits to triage, and there is none: upstream releases rarely
(3.2.4 on 2026-06-02, then 3.2.5 on 2026-12-27, whose owned-file changes were read by hand in #1209), and the nightly merge
that would have filed triage issues was deleted on 2026-12-15 (#815). It would also make `acorn`, now only a transitive dependency of `standard`, a direct one. Trigger to reconsider:
upstream committing to owned (`merge=ours`) files faster than the commits can be read by hand.


Dropped by Chris, 2026-12-10, in triage of #808.

## Prior requests

- #808 — "Add AST upstream diff triage and link oracle for engine/UI split"
