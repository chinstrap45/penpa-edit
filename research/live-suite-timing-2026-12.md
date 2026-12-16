# Live suite timing: full against narrowed (#816, 2026-12-15)

On this box the full live set took 19 min 37 s. The narrowed sets took 18 min 2 s and 18 min 0 s, so selection saved
95 to 97 s, about 8%. This note records the numbers only; whether the seam drops the selection is Chris's decision.

## Runs

All runs: commit `e09c0f2ea865ca37ed8789c0f979affa97d1b89e`, one at a time, `--test-concurrency=4`, 2026-12-15 (local time),
on a 32-core WSL2 VM. Wall-clock time is taken inside `job-run`, around the `npm run` alone, so a wait for memory is not
in it. Each went as:

```
job-run --name <n> --memory 14G --await-memory 1800 --timeout 7200 -- <script that prints uptime, then runs the command>
```

| Run | Command | `uptime` before the run | Wall clock | Files | Tests | Result |
| --- | --- | --- | --- | --- | --- | --- |
| Full | `npm run test:live` | 18:11:16, up 4:50, load 0.68, 0.55, 1.50 | 1177 s (19:37) | 144 | 3297 pass, 0 fail | exit 0 |
| Narrowed: off the skip list | `npm run test:live:changed` | 18:34:58, up 5:14, load 0.11, 1.35, 2.76 | 1082 s (18:02) | 136 | 2635 pass, 0 fail | exit 0 |
| Narrowed: skip list only | `npm run test:live:changed` | 19:15:30, up 5:54, load 0.10, 2.14, 3.73 | 1080 s (18:00) | 132 | 2595 pass, 0 fail | exit 0 |

The box had one logged-in user and no other test run of this session's. Load was read only before each run, so other
sessions' work during a run is not ruled out. Each cell is one run; run-to-run spread was not measured.

## What each narrowed run was measured against

Each change was one newline appended to a tracked file, left uncommitted for the run and then reverted.
`npm run test:live:changed` compares the working tree with its merge base with `origin/master`, which was the commit above.

- **Off the skip list:** `docs/gallery.js`. `run-live.mjs` printed: `docs/gallery.js is off the skip list and no changed
  file is an input of the engine side: every live file but the engine side's (136 files)`.
- **Skip list only:** `docs/ui/desk.js`. It printed: `the 1 changed files are all on the skip list: every live file but
  the safety net's (132 files)`.

**Engine-side change:** the set is the full set, so it was not timed twice. With `docs/js/general.js` changed,
`node live/run-live.mjs --base HEAD --list` printed `docs/js/general.js is an input of the engine side: the full set
(144 files)`.

The ticket calls the middle rule "UI-only". The solve UI in `docs/ui/` is in fact on the skip list, so a change there
takes the third rule.

## A run that was thrown away

A first attempt at the skip-list run started at 18:57:05 and was killed with `TERM` (rc 143) at 19:11, when the shell
driving all three runs hit its one-hour limit. It gave no result and is not in the table; the run above is its rerun.
