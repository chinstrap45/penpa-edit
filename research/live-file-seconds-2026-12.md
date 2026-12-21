# Live files: how many at once, and in what order (2026-12-20, #879)

The full live set (152 files, 3395 tests, all passing every time) ran at 4, 6 and 8 files at once on the shared 32-core box,
with the files started alphabetically and longest first. Each number comes from one run; other agents' work shared the box,
so the walls carry that noise.

## Method

- Command, under `job-run --memory 14G --await-memory 1800 --`:
  `node --test --test-concurrency=<cap> --test-timeout=60000 <the full set's files>`. The file list was `node live/run-live.mjs --list`
  with no `--base`; for the longest-first runs, that list through `startOrder` (`live/run-live.mjs`). Node starts the files in
  the order given.
- Run A used a checkout of `df3c20f5` (`master` after #878, before this change). B, C and D used this branch at its commit
  with `live/file-seconds.json` in. Memory peaks are the `peak=` of `job-run --status`. `uptime` was read as each run started.
- The per-file times in `live/file-seconds.json` are run A's: a scratch reporter summed each file's top-level tests' `duration_ms`
  (a `before` hook's time is in no test). The tests of a module that live files import (`engine-replay-part.mjs`,
  `ui-replay-part.mjs`, `linedir-drag.mjs`) report under the module, so each module's seconds were split evenly over its importers
  (3, 4 and 2 files). `ui-fuzz.live.mjs` is its time after #880 (361 s, not run A's 382 s). A file with no entry starts first.

## Runs

| run | cap | order | wall clock | job-run peak | `uptime` load (1, 5, 15 min) before |
| --- | --- | --- | --- | --- | --- |
| A | 4 | alphabetical | 1324 s (22 min 4 s) | 2650M | 6.87, 8.31, 8.17 |
| B | 4 | longest first | 1331 s (22 min 11 s) | 2769M | 6.16, 9.67, 11.07 |
| C | 6 | longest first | 1098 s (18 min 18 s) | 3849M | 8.03, 10.89, 12.39 |
| D | 8 | longest first | 1039 s (17 min 19 s) | 4578M | 8.04, 13.43, 15.39 |
| E | 5 | longest first, `node live/run-narrowed.mjs --changed origin/master` under `job-run --memory 4G` | 1236 s (20 min 36 s) of live files, 3395 tests passing | 3138M | not kept |

## What it says

- Order alone did nothing at 4: summed file time is about 4450 s, a quarter of it 1112 s, so at 4 files the run is bound by
  the sum, not by one file left to run last. The order is kept because it cannot make a run longer and it is what keeps a
  slow file from running alone at the end once the cap passes the number of long files.
- 6 files saved 233 s (17%) over 4, and 8 saved 59 s more (4%) at 729M more peak. Load was 8 to 15 on the box before the
  runs, other work included, so 8's extra gain may be larger on a quiet box and smaller on a busy one.
- 8 is the fastest of the three, but its 4578M does not fit the seam's `job-run --memory 4G`: drain's check of this PR ran 8 under the 4G of `master`'s `AGENTS.md` and `job-run` killed it. 6 (3849M) fits 4G by 6% only. The cap is 5 (run E, the seam's own command under 4G, 3138M), which keeps the cap at 4G. Raising the seam's cap to 7G for 8 files (4578M plus 50%) is the other way to take the 8; it needs the cap raised in `AGENTS.md` before the PR merges, since the pre-merge check reads `master`'s.
- CI's `live` job keeps 4: its runners have 4 cores and it was not measured.

## Other times worth knowing

`ui-fuzz.live.mjs` alone, before and after #880: 380 s to 361 s (`job-run` peaks 789M and 747M). The scripted lists on seven puzzles (about 140 s) and the one plant test that keeps the replay chain (130 s) are what is left.
