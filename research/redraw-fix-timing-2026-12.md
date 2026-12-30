# Timing #995 (redraw only when the board changed), and the solve page since 11-30

**Settled since** (2026-12-29, #1281): whether `dev` was slower than 11-30, left open below, is answered in
`research/solve-page-slowdown-2026-12.md`.

Measured 2026-12-24 on Chris's machine (WSL, headless Chromium through Playwright), with other work running: load average
2–3 for the first pair of runs, 5.5–7.4 for the second. Read every number against the others in its own table only.

## Redraws per action, before and after #995

Before is `5ba81d8a` (the commit before #995), after is `e6059ac9` (`dev`). A throwaway probe opened a made-up 25×25 board
(a given digit in every third cell) on `solve.html` in the Sudoku tool, wrapped `pu.redraw` to count calls and the
milliseconds inside them, and took the median of 5 runs.

| Action | Redraws | Time in redraw (ms) | Wall time (ms) |
|---|---|---|---|
| 40 mouse moves, no button | 40 → 0 | 74 → 0 | 701 → 696 |
| 40-move drag over 20 cells | 40 → 19 | 75 → 36 | 716 → 701 |
| 5 × (Shift, Ctrl) presses | 44 → 0 | 92 → 0 | 571 → 50 |
| 30 tool switches (`engine.setTool`, first 30 listed) | 94 → 30 | 236 → 89 | 2,189 → 1,307 |

One redraw of this board costs about 2 ms. The hover and drag wall times are almost all Playwright's round trip per move, so
they cannot show a 2 ms saving. What a solver feels: Shift and Ctrl no longer stall, and a tool switch costs a third of its
redraw time.

## `npm run time:solve`, same load

Seconds, median of 9 runs each. First pair: before and after #995, run back to back.

| Step | `perf-baseline.json` (11-30) | Before #995 | `dev` |
|---|---|---|---|
| `solve_page_usable` | 0.372 | 0.476 | 0.475 |
| `type_digit` | 0.017 | 0.019 | 0.018 |
| `tab_step` | 0.008 | 0.097 | 0.013 |
| `mode_card_pick` | 0.050 | 0.097 | 0.106 |

`tab_step` is bimodal, and its median only shows which mode won: before #995, 5 of 9 runs took about 100 ms and 4 about 8 ms;
on `dev`, 3 of 9 took about 55 ms and 6 took 6–13 ms.

Second pair: `41f6b808` (the commit that wrote the baseline, 11-30) and `dev`, alternated, two rounds each.

| Step | 11-30, round 1 | `dev`, round 1 | 11-30, round 2 | `dev`, round 2 |
|---|---|---|---|---|
| `solve_page_usable` | 0.472 | 0.517 | 0.420 | 0.521 |
| `type_digit` | 0.026 | 0.022 | 0.017 | 0.023 |
| `tab_step` | 0.034 | 0.052 | 0.034 | 0.053 |
| `mode_card_pick` | 0.089 | 0.118 | 0.076 | 0.112 |

Not a finding: load rose through this run (5.6 to 7.4) and `dev` ran second in each round, so these rows cannot tell a
slowdown from load.

## A scan from 11-30 to `dev`, and why it settles nothing

Eleven commits from `41f6b808` to `e6059ac9` (every tenth merge that changed `docs/`), timed forward then backward, while
other sessions' jobs drove the load average from 6 to 13. The 11-30 commit itself read `mode_card_pick` 0.049 s at load 6
(first) and 0.097 s at load 13 (last), the same doubling the forward pass showed between `ca38c9fc` (#634) and `30711080`
(#659). Load alone moves these steps by 2x, so whether `dev` is slower than 11-30 is open until a run on a quiet machine.
