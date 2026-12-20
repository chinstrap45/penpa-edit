# Live test timing, per test (2026-12-20)

The full live set took 23 min 51 s on 4 files at a time: 3390 tests in 152 files, all passing, 4748 summed test-seconds,
job-run memory peak 2711M. Two causes of wasted time stood out. `welcomeClosed`'s 10 s wait on a page with no desk (#878)
cost 37 tests in `paste-link.live.mjs` and a few elsewhere. `ui-fuzz.live.mjs` proved the same replay chain once per plant
test (#880). A third finding: the files start in alphabetical order, so `ui-fuzz.live.mjs`, the second slowest, ran
alone in the last minutes (#879).

## Method

- Commit `1c4d1e11`, `master` with #873 merged and before #877, in the primary checkout. The file list was
  `node live/run-live.mjs --list` with no `--base`: the full set.
- Command, under `job-run --name time-live-tests --memory 4G --await-memory 1800 --timeout 3600`:
  `node --test --test-concurrency=4 --test-timeout=60000 --test-reporter=<reporter> --test-reporter-destination=stdout <files>`,
  which has the same flags as `NODE_TEST_FLAGS` in `live/run-live.mjs`. The reporter (scratch, not kept) printed one line per
  finished test (not suite): milliseconds, file, nesting, result, name.
- Start 20:02:38Z, end 20:26:29Z. `uptime` load was 11-12 on 32 cores before and after. The drain was building #874/#875
  and then #878 in parallel, so other work shared the box. Each number comes from one run.
- A test's seconds are its own `duration_ms`. A `before` hook's time is in no test. Files named `*-part.mjs` and
  `linedir-drag.mjs` are modules whose tests run inside the live files that import them.

## Tests between 10.0 and 11.2 s

The welcome wait's band. 37 of the 44 tests in it are in `paste-link.live.mjs`. Of the rest,
`shortcut-sheet.live.mjs` "? in the paste-a-link box types a ?" opens a bare `solve.html`, which pays the same wait.
`no-google-tag.live.mjs` "solve.html requests none" and `solve-loading.live.mjs` "leaves Reload and the link usable on a
first visit, whichever ui script is missing" open pages with no desk, which probably pay it too (not checked). The
`mouse-card.live.mjs` parts and `tools.live.mjs` "shows no row whose action is nothing, for any tool (#191)" walk every
tool, so their time is work. `check-live.live.mjs` "a save that leaves the digit out fails the typed puzzle" was not
read.

## A fixed 30 s wait

`replay.live.mjs` "reports a duplicate link whose page never loads" (31.4 s) plants a page that never loads. The replay's
reloader (`openReloader` in `live/page.mjs`) then waits out `waitForFunction`'s default 30 s timeout before it reports
`did not load`. The test checks that report, so its whole cost is that timeout.

## Slowest tests

| seconds | file | test |
| --- | --- | --- |
| 138.3 | `live/ui-fuzz.live.mjs` | finds the planted pin-keys-x-and-c-swapped, shrinks it, replays it on the same step, and passes on the same seed without it |
| 31.4 | `live/replay.live.mjs` | reports a duplicate link whose page never loads |
| 24.3 | `live/ui-fuzz.live.mjs` | runs a scripted list clean on killer |
| 23.3 | `live/ui-fuzz.live.mjs` | runs a scripted list clean on sudoku-6x6 |
| 22.9 | `live/ui-fuzz.live.mjs` | runs a scripted list clean on sudoku-9x9 |
| 22.7 | `live/ui-fuzz.live.mjs` | runs a scripted list clean on starbattle |
| 22.7 | `live/ui-fuzz.live.mjs` | runs a scripted list clean on slitherlink |
| 21.8 | `live/paste-link.live.mjs` | gives the same Penpa+ link whatever display size the page had |
| 21.0 | `live/ui-fuzz.live.mjs` | finds a gap planted on a card move and replays it from its printed path |
| 20.5 | `live/ui-fuzz.live.mjs` | runs a scripted list clean on akari |
| 20.4 | `live/ui-fuzz.live.mjs` | runs a scripted list clean on or-shading |
| 18.9 | `live/board-coordinates-selection.live.mjs` | widens the gutter to hold the widest name at 10px times the text scale, only while the name is on, on a 12 by 12 board |
| 18.9 | `live/board-coordinates-bands.live.mjs` | bands each covered edge in the gutter's colour, and its labels read at WCAG AA, in the dark theme |
| 18.4 | `live/board-coordinates-bands.live.mjs` | bands each covered edge in the gutter's colour, and its labels read at WCAG AA, in the light theme |
| 18.2 | `live/ui-fuzz.live.mjs` | finds a gap planted on a fold card and replays it from its printed path |
| 18.1 | `live/ui-fuzz.live.mjs` | finds a gap planted on a column bar drag and replays it from its printed path |
| 17.6 | `live/board-coordinates-selection.live.mjs` | widens the gutter to hold the widest name at 10px times the text scale, only while the name is on, on a 9 by 9 board |
| 13.8 | `live/board-zoom.live.mjs` | disable at the cell-size limits and wake again off them |
| 13.3 | `live/paste-link.live.mjs` | puts the focus in the box on load, and Enter in it opens the link |
| 12.9 | `live/tools.live.mjs` | keeps the card's height the same for every tool |
| 12.6 | `live/ui-fuzz.live.mjs` | finds a broken rule that reads the step's action on a seeded run, and its replay fails again on the same step |
| 12.4 | `live/answer-label.live.mjs` | says the check is on exactly where the link carries an answer |
| 11.9 | `live/paste-link.live.mjs` | gives the same Penpa+ link when pasted again, and the progress made on the first comes back |
| 11.4 | `live/paste-link.live.mjs` | lists the imported puzzle in Unsolved puzzles once it is changed |
| 11.4 | `live/paste-link.live.mjs` | titles a sudoku link with its genre name, not Penpa+'s tag for it |

## Slowest files (summed test seconds)

| seconds | tests | file |
| --- | --- | --- |
| 465.3 | 43 | `live/paste-link.live.mjs` |
| 398.7 | 20 | `live/ui-fuzz.live.mjs` |
| 194.6 | 53 | `live/board-coordinates-selection.live.mjs` |
| 186.4 | 564 | `live/engine-replay-part.mjs` |
| 147.5 | 30 | `live/board-coordinates-bands.live.mjs` |
| 147.5 | 54 | `live/board-coordinates-inner.live.mjs` |
| 129.3 | 74 | `live/settings-dialog.live.mjs` |
| 128.3 | 40 | `live/ui-replay-part.mjs` |
| 126.7 | 376 | `live/mouse-card.live.mjs` |
| 110.7 | 37 | `live/board-coordinates-grids.live.mjs` |
| 92.4 | 98 | `live/linedir-drag.mjs` |
| 85.3 | 48 | `live/top-bar.live.mjs` |
| 83.2 | 73 | `live/side-columns.live.mjs` |
| 78.3 | 51 | `live/laptop-desk.live.mjs` |
| 77.1 | 32 | `live/replay.live.mjs` |
| 72.4 | 47 | `live/gallery.live.mjs` |
| 71.6 | 30 | `live/edit-new-grid.live.mjs` |
| 66.2 | 22 | `live/answer-label.live.mjs` |
| 65.8 | 89 | `live/solve-loading.live.mjs` |
| 64.9 | 15 | `live/reset-layout.live.mjs` |
| 61.1 | 23 | `live/axe-contrast.live.mjs` |
| 57.2 | 20 | `live/column-bars.live.mjs` |
| 54.6 | 17 | `live/cards-menu.live.mjs` |
| 53.4 | 17 | `live/fuzz.live.mjs` |
| 51.6 | 22 | `live/desk-window-sizes.live.mjs` |
