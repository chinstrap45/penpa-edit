# Where the heaviest live files spend their time (2026-12-24, #975)

The 15 heaviest files of a PR's set, by `live/file-seconds.json` as it stood: each test's time split into page loads, waits and the
rest. What it justified: two harness fixes, and two tickets. Spec #968, phase 3.

## Method

- A scratch preload (not committed) on `node --test`: Playwright's client instrumentation timed every API call, `openPenpa`,
  `openSolvePage`, `loadLink`, `withPage` and `settle` were wrapped, and each test's records were written out after it.
- **Page loads**: those `open*`, `loadLink` and `withPage` calls whole, plus any `goto`, `reload`, new context or page outside them.
  **Waits**: `settle`, and `waitFor*` outside a load. **Rest**: the test's time less those two: clicks, keys, mouse moves,
  `page.evaluate` sweeps and the test's own code. A replay file loads round-trip pages beside its steps, so its loads and waits can
  add to more than its time.
- **Before and after** are one `job-run` job: the 15 files at 5 at once from a checkout of `spec-968`, then from this branch, on the
  shared 32-core box (1-minute load about 12 to 23). Seconds are summed over each file's tests.
- **file-seconds** old and new are `live/file-seconds.json` before and after this change. New is the full set (160 files, 3511 tests,
  all passing) at 5 at once, summed as `live-file-seconds-2026-12.md` says, on a box whose 1-minute load ran from about 10 to 23.
  The old numbers are from another day and load, so old against new says nothing about this change.

## The split

| file | tests | page loads | waits | rest (actions) | before | after | file-seconds old | new |
|---|---|---|---|---|---|---|---|---|
| `edit-new-grid.live.mjs` | 30 | 42 | 144 | 18 | 204 | 207 | 80 | 250 |
| `mouse-card.live.mjs` | 376 | 3 | 0 | 162 | 165 | 173 | 133 | 209 |
| `settings-dialog.live.mjs` | 74 | 74 | 31 | 28 | 133 | 136 | 134 | 186 |
| `top-bar.live.mjs` | 52 | 29 | 31 | 28 | 89 | 90 | 82 | 118 |
| `engine-replay-0.live.mjs` | 188 | 69 | 23 | 0 | 86 | 93 | 65 | 119 |
| `engine-replay-2.live.mjs` | 188 | 67 | 23 | 0 | 86 | 94 | 65 | 119 |
| `engine-replay-1.live.mjs` | 188 | 65 | 23 | 0 | 85 | 92 | 65 | 119 |
| `reset-layout.live.mjs` | 15 | 20 | 6 | 55 | 81 | 83 | 68 | 105 |
| `answer-label.live.mjs` | 22 | 36 | 8 | 30 | 74 | 73 | 66 | 89 |
| `board-coordinates-typical.live.mjs` | 21 | 30 | 8 | 35 | 73 | 68 | 58 | 79 |
| `cards-menu.live.mjs` | 17 | 28 | 13 | 30 | 71 | 70 | 59 | 82 |
| `column-bars.live.mjs` | 20 | 28 | 5 | 38 | 71 | 71 | 57 | 78 |
| `replay.live.mjs` | 32 | 20 | 35 | 0 | 54 | 56 | 78 | 64 |
| `tools.live.mjs` | 70 | 3 | 0 | 50 | 53 | 54 | 68 | 98 |
| `pin-presets.live.mjs` | 48 | 15 | 7 | 26 | 48 | 50 | 56 | 84 |

## What it says

- **The before and after columns do not differ by more than the box's noise.** The three engine-replay files, which no fix touches,
  read 8% slower in the after run. The welcome fix is too small to see in a whole file at that noise: 30 opens of one served solve
  page each way, alternating, took a median 814 ms before and 653 ms after (load about 11).
- **Welcome.** Every `openSolvePage` showed the first-visit welcome, closed it and waited out its closing animation, though no test
  on such a page looks at it. A served page now starts with the welcome seen; `welcome: true` still shows it. The 15 files make 227
  such opens. A `file://` page has no storage to seed, so it is as before.
- **`boardLinkOf`** loaded a whole Penpa+ page for every call; it now builds each distinct board once per file, as `newBoardSolveLink`
  does. Its heavy users are the nightly board-coordinates files.
- **One product stall, not a test's wait (#1005).** The first "New grid" on a Setter page holds the main thread about 8 s:
  `engine.fitBoard` walked the cell size from 62 to 227 px, a redraw per pixel. It is most of `edit-new-grid`'s wait column.
- **A settle that can never match (#1006).** A replay's checkpoint 0 with no expected state calls `settle(read)` with no value, so it
  waits out `settle`'s 1 s floor: 23.9 s in `replay.live.mjs`, 6.2 s in `answer-label.live.mjs`.
- **No shared-page fixture.** New contexts and pages were about 2% of these files' time (first timed run, `newContext` 15 s and
  `newPage` 32 s of about 2,100 s), as the probe in `e2e-test-cost-practices-2026-12.md` found.
- **No extra page load was dropped** beyond the link builds: the other loads are a test's own fresh page or the Penpa+ board it
  compares against.
- **The rest column is real work**: `mouse-card`'s many short drags, and the sweeps of every tool and style in `tools` and
  `reset-layout`.
- **For the per-PR budget (#968, phase 5):** the PR set's seconds in `file-seconds.json` went from 3221 to 4811 and the full set's
  from 4571 to 6552, with load and the suite's growth both in that. The budget's constant should not be set from one loaded run.

## Phase 4: UI logic checks moved to Node (#976)

`file-seconds.json` for the files whose tests moved, before (`435643a6`, the #975 run) and after (the #974 and finish runs; the
box's load differed between runs).

| file | before | after |
|---|---|---|
| `pins.live.mjs` | 82 | 48 |
| `pin-presets.live.mjs` | 84 | 57 |
| `desk.live.mjs` | 15 | 9 |
| `added-card.live.mjs` | 31 | 19 |
| `board-coordinates-inner.live.mjs` (nightly tier) | 179 | 112 |
