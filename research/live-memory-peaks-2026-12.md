# Live files' memory peaks, 2026-12-19 (#861)

Each `live/**/*.live.mjs` file (150) run alone on master `24d2edab` as `job-run --memory 8G -- node --test --test-timeout=60000 <file>`, three at a time on the shared box; `peak=` is the one `job-run --status` prints. Every file passed. Median 453M. A full run's peak was 3382M (#849), so four typical files at once do not explain it: the heaviest file does, with the next few.

Sorted heaviest first (`answer-label` measured before the fix below; after it, 689M):

| File | Peak (M) |
| --- | --- |
| `live/answer-label.live.mjs` | 2350 |
| `live/top-bar.live.mjs` | 1244 |
| `live/fuzz.live.mjs` | 1040 |
| `live/board-coordinates-text-look.live.mjs` | 1007 |
| `live/board-coordinates-bands.live.mjs` | 946 |
| `live/replay.live.mjs` | 931 |
| `live/gallery.live.mjs` | 911 |
| `live/board-zoom.live.mjs` | 868 |
| `live/board-coordinates-grids.live.mjs` | 868 |
| `live/change-size.live.mjs` | 863 |
| `live/link-origin.live.mjs` | 851 |
| `live/desk-window-sizes.live.mjs` | 835 |
| `live/side-columns.live.mjs` | 826 |
| `live/solve-forward.live.mjs` | 780 |
| `live/ui-fuzz.live.mjs` | 764 |
| `live/round-trip.live.mjs` | 758 |
| `live/settings-dialog.live.mjs` | 742 |
| `live/board-coordinates-selection.live.mjs` | 734 |
| `live/edit-share.live.mjs` | 725 |
| `live/solve-loading.live.mjs` | 720 |
| `live/settings-file.live.mjs` | 715 |
| `live/board-brightness.live.mjs` | 711 |
| `live/dark-theme.live.mjs` | 710 |
| `live/tool-name-look.live.mjs` | 706 |
| `live/axe-contrast.live.mjs` | 684 |
| `live/settings-store.live.mjs` | 681 |
| `live/board-coordinates-inner.live.mjs` | 681 |
| `live/cards-menu.live.mjs` | 675 |
| `live/system-theme.live.mjs` | 673 |
| `live/engine-replay-0.live.mjs` | 673 |
| `live/engine-replay-1.live.mjs` | 668 |
| `live/pin-presets.live.mjs` | 636 |
| `live/engine-replay-2.live.mjs` | 630 |
| `live/mouse-card.live.mjs` | 625 |
| `live/edit-saved-puzzles.live.mjs` | 624 |
| `live/edit-settings.live.mjs` | 620 |
| `live/big-board.live.mjs` | 613 |
| `live/auto-size.live.mjs` | 605 |
| `live/board-coordinates-top-bar-menu.live.mjs` | 603 |
| `live/board-options.live.mjs` | 601 |
| `live/selection-outline.live.mjs` | 600 |
| `live/open-in-penpa.live.mjs` | 587 |
| `live/empty-cards.live.mjs` | 586 |
| `live/text-outline.live.mjs` | 582 |
| `live/ui-replay-0.live.mjs` | 566 |
| `live/edit-journey.live.mjs` | 558 |
| `live/tools.live.mjs` | 557 |
| `live/tool-names.live.mjs` | 544 |
| `live/edit-new-grid.live.mjs` | 536 |
| `live/edit-answer-check.live.mjs` | 536 |
| `live/reset-layout.live.mjs` | 534 |
| `live/linedir-drag.live.mjs` | 533 |
| `live/conflicts.live.mjs` | 533 |
| `live/check-live.live.mjs` | 529 |
| `live/safety-net.live.mjs` | 525 |
| `live/mouse-card-close.live.mjs` | 524 |
| `live/laptop-desk.live.mjs` | 519 |
| `live/ui-replay-3.live.mjs` | 516 |
| `live/ui-replay-2.live.mjs` | 516 |
| `live/pins.live.mjs` | 509 |
| `live/mode-tree.live.mjs` | 509 |
| `live/pin-names.live.mjs` | 506 |
| `live/fold.live.mjs` | 505 |
| `live/ui-replay-1.live.mjs` | 500 |
| `live/coordinates-solver-walk.live.mjs` | 500 |
| `live/docked-desk.live.mjs` | 484 |
| `live/resize-solution.live.mjs` | 479 |
| `live/solved-state.live.mjs` | 473 |
| `live/keys.live.mjs` | 469 |
| `live/unsolved-puzzles.live.mjs` | 463 |
| `live/edit-transform.live.mjs` | 459 |
| `live/copy-replay.live.mjs` | 457 |
| `live/desk.live.mjs` | 456 |
| `live/tier-c.live.mjs` | 455 |
| `live/rules-card.live.mjs` | 455 |
| `live/move-card.live.mjs` | 450 |
| `live/column-bars.live.mjs` | 449 |
| `live/chip-click.live.mjs` | 448 |
| `live/identity.live.mjs` | 445 |
| `live/edit-background.live.mjs` | 442 |
| `live/pins-polish.live.mjs` (split since, #928) | 441 |
| `live/draw-edges.live.mjs` | 438 |
| `live/card-bars.live.mjs` | 436 |
| `live/about.live.mjs` | 434 |
| `live/solve-replay.live.mjs` | 433 |
| `live/added-card.live.mjs` | 432 |
| `live/solve-progress.live.mjs` | 427 |
| `live/keyboard-reach.live.mjs` | 426 |
| `live/recent.live.mjs` | 424 |
| `live/paste-link.live.mjs` | 422 |
| `live/edit-load.live.mjs` | 422 |
| `live/card-accent.live.mjs` | 422 |
| `live/edit-solution-tint.live.mjs` | 420 |
| `live/screenshot-pixels.live.mjs` | 414 |
| `live/unpin-all.live.mjs` | 413 |
| `live/edit-link.live.mjs` | 413 |
| `live/welcome.live.mjs` | 411 |
| `live/tool-reload.live.mjs` | 406 |
| `live/solve-page.live.mjs` | 402 |
| `live/mode-swatches.live.mjs` | 402 |
| `live/keys-focus.live.mjs` | 399 |
| `live/quiet-look.live.mjs` | 397 |
| `live/tool-change-board.live.mjs` | 392 |
| `live/picker-float.live.mjs` | 392 |
| `live/coordinates-button-icon.live.mjs` | 392 |
| `live/picker-pin.live.mjs` | 388 |
| `live/chip-size.live.mjs` | 386 |
| `live/settings-contact.live.mjs` | 384 |
| `live/pin-drop-line.live.mjs` | 383 |
| `live/line-width.live.mjs` | 382 |
| `live/edit-page.live.mjs` | 380 |
| `live/index-autosave.live.mjs` | 379 |
| `live/holds.live.mjs` | 379 |
| `live/empty-pins.live.mjs` | 377 |
| `live/penpa-cookies.live.mjs` | 373 |
| `live/popup-style.live.mjs` | 372 |
| `live/tooltips.live.mjs` | 367 |
| `live/style-samples.live.mjs` | 362 |
| `live/thermo-tip.live.mjs` | 357 |
| `live/mouse-card-style.live.mjs` | 357 |
| `live/shortcut-sheet.live.mjs` | 354 |
| `live/dialog-helpers.live.mjs` | 353 |
| `live/linedir-drag-index.live.mjs` | 351 |
| `live/copy-page-text.live.mjs` | 349 |
| `live/header-text.live.mjs` | 345 |
| `live/tool-change-polygon.live.mjs` | 340 |
| `live/undo-reload.live.mjs` | 339 |
| `live/shape-click.live.mjs` | 337 |
| `live/change-watcher.live.mjs` | 337 |
| `live/copy-paste.live.mjs` | 329 |
| `live/cage-key.live.mjs` | 329 |
| `live/canonical-state.live.mjs` | 312 |
| `live/answer-check.live.mjs` | 308 |
| `live/page-reach.live.mjs` | 286 |
| `live/upstream-prs.live.mjs` | 284 |
| `live/bad-puzzlink.live.mjs` | 282 |
| `live/link-script.live.mjs` | 274 |
| `live/upstream-links.live.mjs` | 270 |
| `live/bad-links.live.mjs` | 268 |
| `live/redirect.live.mjs` | 266 |
| `live/share-base-url.live.mjs` | 265 |
| `live/recorder.live.mjs` | 262 |
| `live/no-google-tag.live.mjs` | 261 |
| `live/undo-number.live.mjs` | 255 |
| `live/sudoku-corner-marks.live.mjs` | 243 |
| `live/stale-selection.live.mjs` | 240 |
| `live/smoke.live.mjs` | 228 |
| `live/redraw.live.mjs` | 228 |
| `live/constraint-all.live.mjs` | 228 |
| `live/use-browser.live.mjs` | 225 |

## What the heaviest was

`live/answer-label.live.mjs` (2350M, five times the median) opened one solve page per gallery entry in a single test and closed every context only when the test ended, so the run held a Chromium page for every entry at once. It now closes each page after its read: 689M, with the same assertions.

## Full run, before and after

`node live/run-live.mjs` under `job-run`: 3382M before (#849), 2625M after (3373 tests, all passing). The cap on the Seam and Narrowed lines of `AGENTS.md` goes from 5G to 4G (2625M plus 50% is 3938M).

The next heaviest files, `top-bar` (1244M), `fuzz` (1040M) and `board-coordinates-text-look` (1007M), are left as they are: none holds contexts across a loop the way `answer-label` did, and a flag or a weighted concurrency would be a guess the table does not back.

## Full run at 4, 6 and 8 files at once (#879)

`node --test --test-concurrency=<cap>` over the full set, 3395 tests, all passing: 2650M at 4 (alphabetical order), 2769M at 4, 3849M at 6 and 4578M at 8 (both longest first). The cap on the Seam and Narrowed lines of `AGENTS.md` stays 4G: 8 and 6 files do not fit it with a margin, so the live files run 5 at once, which peaked at 3138M under the 4G cap. Timings and method: `research/live-file-seconds-2026-12.md`.

## Why the seam's cap is 4G

Moved from `AGENTS.md`'s Seam line (2026-12-23). The default 4G cap, which counts the Playwright browsers, killed the seam
while `gallery.live.mjs` leaked contexts (#813, fixed by #833). The full live set peaked at 3382M under `job-run` on
2026-12-19 (#849), and at 2625M once `answer-label.live.mjs` closed its pages as it went (#861), so 4G is that plus about
50%, rounded up; it now equals `job-run`'s default. 8 files at once peaked at 4578M and 6 at 3849M, over it
(`research/live-file-seconds-2026-12.md`, #879).
