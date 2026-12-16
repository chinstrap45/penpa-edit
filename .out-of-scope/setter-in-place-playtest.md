# In-place Playtest on the Setter page

The Setter page (`edit.html`) does not switch into a solve of the puzzle in place. A setter test-solves with Test solve,
which opens the solve link in a tab of its own (`docs/ui/share.js`).

## Why this is out of scope

The page runs one Penpa+ engine, a global `Puzzle` that `engine_bridge.js` drives, and the Setter page keeps it in Edit
mode (`engine.isSetterPage`). Solving in place would need a second engine instance on the page, or a snapshot and swap
of the puzzle's state that also has to keep the edit undo history intact. Test solve in its own tab already gives the
setter the exact page solvers will see, and their saved progress, for the cost of one tab switch.

The cost the request named, a new tab for each test, is fixed apart from this: Test solve reuses one tab (#829).

The other half of the same request, a Solution Diff that shows which Solution-layer marks the answer check covers, is
kept: #823 holds it, parked behind #722. Dropped by Chris, 2026-12-15, in triage.

## Prior requests

- #823 — "Add in-place Playtest toggle and Solution-Diff overlay in edit.html" (the Playtest half)
