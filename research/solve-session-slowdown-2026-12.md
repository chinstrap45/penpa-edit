# Why the solve page slows down over a long session (2026-12-23)

Question: Chris reports Penpa getting "system hungry" and less responsive about 30-45 minutes into a solve, and a reload
does not seem to help. What grows with session length?

## Verdict

This and the sections up to "After" describe the code of 2026-12-23.

**The autosave writes the whole undo, redo and replay history on every change, and nothing caps that history.** Keystroke
latency rises with history length (about 8 ms plus one save), and a reload restores the full history, so the slowdown comes
back after a reload. Heap, DOM nodes, event listeners and idle CPU stay flat: no leak, and no timer doing growing work at rest.

- `docs/js/progress_autosave.js` (`SolveProgress.write`): copies every history stack and writes `{ link, history }` with
  `localforage.setItem`; `startProgressAutosave` saves after every call of kind edit, undo, restart or tool (one save per task).
- `docs/js/class_p.js` (`Stack.push`): upstream's 5000-entry cap is commented out ("[SG]"). `command_replay` gains an entry
  on every edit and again on every undo and redo, and nothing trims it.
- `docs/js/engine_bridge.js` reads the saved history at load and restores it in full through `PuzzleHistory.restore`.
- The Setter page does the same through `docs/js/saved_puzzles.js` (the full `pu.maketext()` link plus the undo and redo
  history, then a thumbnail, on every edit, undo and restart).

## Measurements

Headless Chromium on the shared WSL box at a load of 5-13, so absolute times are noisy; the fixed-size run (table 2) is the
cleanest. Made-up boards only: blank 15x15 boards and one 15x15 board with an invented answer. Action mix: 40% digits, 10%
Backspace, 15% line drags, 7% shading, 10% undo, 5% redo, 13% tool switches; samples every 100 actions after a forced GC.

Table 1, solve page, blank 15x15, 4064 actions in 606 s:

| actions | heap MB | DOM nodes | listeners | key latency ms | undo / replay entries | saved KB | mean save ms |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fresh | 8.8 | 14637 | 1973 | 7.5 | 0 / 0 | 1 | - |
| 2000 | 12.1 | 14616 | 1992 | 16.3 | 1548 / 1896 | 279 | 83 |
| 4064 | 12.9 | 14719 | 2050 | 27.3 | 2893 / 3659 | 536 | 122 |
| after reload | 10.3 | 14665 | 1983 | 24.9 | restored in full | 536 | - |

Restore took 885 ms after the session against 373 ms fresh. The board with an answer went from 7.6 to 17-20 ms (18.5 after a
reload); the Setter page from 7.2 to 22.8 ms (22.7-24.4 after a reload), its restore from 575 to 1030-1120 ms.

Table 2, cost at a set history size on the solve page (medians of 7; 1000 edits are about 2700 stack entries):

| edits | saved payload | one `SolveProgress.write` | its structured clone | key latency | restore |
| --- | --- | --- | --- | --- | --- |
| 0 | 1 KB | 1.3 ms | 0 ms | 8.2 ms | 466 ms |
| 1000 | 272 KB | 3.8 ms | 3.6 ms | 11.9 ms | 511 ms |
| 4000 | 1.1 MB | 22.9 ms | 19.6 ms | 27.1 ms | 733 ms |
| 16000 | 4.5 MB | 64.4 ms | 66.2 ms | 70.1 ms | 788 ms |

The thumbnail (about 1.2 ms) and the link (about 1.2 ms) stay constant; the write tracks the structured clone.

## Other costs found, constant per action

- A change of the unpinned current tool (`docs/ui/tool-cards.js`, `resizeForTools`) relays the desk and rebuilds the whole
  grid through `set displaysize` and `redraw_grid`: about 7.5 ms of self time per action in the mix.
- Refitting the Recent chip names (`docs/ui/recent.js` through `docs/ui/ui-kit.js`'s `isCut`) forces layout with
  `getBoundingClientRect`: about 7.5 ms per action in the mix.
- `check_solution` on every redraw (#52): 0.12 to 0.54 ms per redraw on the answer board, about 4.6 redraws per action; it
  grows with how full the board is, not with the session.

## Ruled out

The four `PuzzleCalls.subscribe` sites register once each, and listeners measured flat. The recorder runs only with
`?record=1`. The solve clock and the undo and redo hold timers do no growing work; idle CPU measured flat.

## Not measured

Windows Chrome on Chris's desktop; a dense real-style Sudoku; garbage-collection pressure from writing 0.5-4 MB per edit.
The onset Chris reports fits 2000-5000 actions of history (15-30 ms per key here), but that is an inference.

## After: a save writes only what changed (2026-12-25, #978)

The history is now kept in full blocks of 64 entries under keys of their own, and the later entries in the puzzle's head
(`HistoryStore`, `docs/js/progress_autosave.js`). A save writes the head, and a block only when one has filled or changed. The
head names only blocks already stored and holds every later entry, so a save asks for its write without reading the storage
first: one made as the tab closes still lands.

Before and after below are one driver on one box in one sitting, so compare them with each other and not with table 2: the box
was at a load of 26-30, the edits are surface shadings on a blank 15x15 solve board (one undo and redo in eight, 4.5 stack
entries per edit, so more history per edit than table 2), and "before" is the same checkout serving `progress_autosave.js` and
`saved_puzzles.js` as they were. Save is the median of 15 `SolveProgress.write` calls, one edit each; key is the median of 15
digit presses until that press's save resolved, by the driver's clock; restore is the median of 5 reloads until the desk is ready.

| edits | entries | save ms before | after | key ms before | after | restore ms before | after |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | 120 | 2.9 | 3.8 | 18 | 19 | 599 | 504 |
| 1000 | 4620 | 6.4 | 4.0 | 28 | 22 | 553 | 509 |
| 4000 | 18120 | 14.6 | 4.1 | 31 | 21 | 648 | 485 |
| 16000 | 72120 | 50.8 | 5.3 | 52 | 17 | 757 | 530 |

A save and a key press now cost about the same at any history length. Restore still grows with history, since a load reads all
of it: in this run it was no slower than before at any length, and the spread between runs on this box is as large as the growth.

The first save of a puzzle stored the old way, or last saved by another tab, writes the whole history once.

The Setter page saves through the same store; its times were not measured. `live/solve-progress.live.mjs` and
`live/edit-saved-puzzles.live.mjs` hold the bound on what one save writes.

## Fix direction (as written on 2026-12-23)

Cap or trim the history (upstream's commented-out cap is the existing hook), and stop writing the whole history on every
change (write only what changed, or save on a quiet moment instead of every task). A soak benchmark (a long scripted
session that fails when per-key latency or the saved size keeps growing) would hold the fix.

Scripts (scratch, not committed): a soak driver and a fixed-size scaling driver over `live/page.mjs`, run by hand.
