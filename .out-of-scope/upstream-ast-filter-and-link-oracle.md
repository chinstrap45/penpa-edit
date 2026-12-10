# Method-level upstream filter and fuzzed link oracle

Two checks proposed for the engine/UI split are not built: an `acorn` parse of upstream commits that touch owned files, to
skip the ones that only change UI methods the fork retired, and a fuzz that runs the same action lists on upstream's
`index.html` and the fork's engine and requires byte-identical links.

## Why this is out of scope

**Method-level filter.** `.github/workflows/upstream-merge.yml` files one `needs-triage` issue per upstream commit that
touches an owned (`merge=ours`) file. The filter would cut that stream down. But upstream's last commit is `34e3fe97`
(2026-06-02), and the nightly has never filed such an issue, so there is nothing to filter. It would also make `acorn`, now
only a transitive dependency of `standard`, a direct one. Trigger to reconsider: owned-file triage issues arriving faster
than they can be read by hand.

**Fuzzed link oracle.** Links stay upstream's in both directions, and fork-only state never goes in a link (Chris,
2026-11-14). `live/upstream-links.live.mjs` (#86) already checks that rule: it writes the fork's links and opens them on a
page built from `upstream/master`'s files, comparing canonical state. The nightly's `REPLAY_FULL_ROUND_TRIPS` also round-trips
every recorded solve through a link. Byte equality is stricter than the rule needs, and the UI fuzz (`live/ui-fuzz/`) drives
only `solve.html`, not upstream's `index.html`. Trigger to reconsider: the split reaching the `maketext*` link writers, and
a link bug that slips past those two checks.

Dropped by Chris, 2026-12-10, in triage of #808.

## Prior requests

- #808 — "Add AST upstream diff triage and link oracle for engine/UI split"
