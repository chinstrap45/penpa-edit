# Live-file selection by `docs/ui/` script

A change to a `docs/ui/` file keeps running every live file but the engine side's (`chooseLiveFiles` in
`live/run-live.mjs`). The seam does not narrow it to the live files that load the changed script, or that call a
changed function.

## Why this is out of scope

It was measured, not guessed (#864, `research/live-selection-savings-2026-12.md`). Over the last 30 merged PRs, 9 ran
the "every live file but the engine side's" set, and for them a per-script rule and a per-function rule each saved a
median of 2.8 summed live minutes, about 0.7 minutes of wall time on 4 cores. Chris set the bar at a median of 10
minutes before the measurement (2026-12-19, #856).

The two reasons it saves so little: the desk scripts (`desk.js`, `cards-menu.js`, `desk.css`) run in 116 of the 142
files, so a change to them still selects nearly everything; and a PR that also changes a path outside `docs/ui/`,
`live/` and `test/` (`docs/js/engine_bridge.js`, `.gitattributes`) cannot be narrowed by either rule. Dropped by
Chris, 2026-12-20, in triage.

The large savings the measurement found came from PRs that changed only `live/` or `test/` helper modules, which an
import-graph rule handles without any coverage map; that rule was filed on its own. Reopen this if `docs/ui/` is split
so that most live files no longer load the desk scripts.

## Prior requests

- #856: "Seam: narrow the live set for a change to one docs/ui/ file"
