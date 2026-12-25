# A plan to stop the test suite slowing every change (2026-12-23)

Proposal, not yet ruled on. Sources: `research/e2e-test-cost-practices-2026-12.md` (outside practice and a fixture-cost
probe), a second opinion from Fable read-only over the repo, and the measurements below. Each step names its saving,
its cost and the files it touches.

## Diagnosis

Every past ticket on the suite's cost (#82, #268, #533, #561, #813, #816, #830, #856, #861, #864, #871, #879) made one
run of the suite faster. None touched the two multipliers: how many times the suite runs per change, and how many tests
each ticket adds.

| Measure | Value | Source |
| --- | --- | --- |
| Live files, by date | 59 (11-16), 104 (11-30), 138 (12-07), 157 (12-23) | `git ls-tree` on `dev` by date |
| Live-file lines, same dates | 9,027 / 17,441 / 27,480 / 31,211 | same |
| Live tests / summed file time | about 3,430 / 4,429 s | CI logs; `live/file-seconds.json` |
| `npm test` | 1,291 tests in about 20 s | CI `unit` job |
| PR CI runs that ran the full live set | 9 of the last 10 | each run's `live files:` line |
| CI runs per PR branch | 1.39 (100 runs, 72 branches); 3-4 on #925-#928 | `gh run list --workflow ci.yml` |
| Local seam runs, 12-16 to 12-23 | 159 runs, 9,420 CPU-minutes | `journalctl --user`, `seam-penpa-*` scopes |
| Local runs over 30 CPU-minutes | 72, averaging 129 CPU-minutes, 2.5-2.8 GB peak | same |

So a change runs the live suite up to four or five times: the worker's local seam, the PR run, a re-run when strict
checks mark it behind `dev`, and the push run on `dev` after merge. The local runs alone cost the shared box about
22 CPU-hours a day, which competes with everything else on Chris's desktop.

Three causes keep it growing:

1. Rules add tests (test-first, a red test per audit bug, a live check per visual change) and nothing retires one or
   prices a new one.
2. The default test is a live test, about 200 times the cost of a Node test, because UI and engine logic need a page
   to run. The engine split (#9) is what lets most of it run in Node.
3. Each speed-up was judged alone against its own bar (#856 closed at 2.8 minutes against 10), never against the total.

## Where per-test time goes: settled before step 4

The two sources disagree. Fable reads the cost per test as mostly page setup: shared-page files run at about 0.33 s a
test, context-per-test files at 1.1-3.7 s. The research probe measured the setup itself: Chromium launch 40 ms, new
context 2-3 ms, new page 21 ms, `solve.html` boot 204-221 ms, a reused page's reboot 145 ms. Setup alone cannot
explain 3.7 s a test, so the time in the heavy files is in the test bodies: waits, animations, viewport changes, extra
page loads such as `boardLinkOf` (`live/board-coordinates.mjs:183`, uncached; `newBoardSolveLink` at
`live/page.mjs:432` is the cached form). #878 (a 10 s wait for a welcome that never showed) is the precedent. Step 4
measures this first.

## The plan, cheapest first

### Phase 1: run the suite once per change (policy and list edits)

1. **The local seam stops running the live selection.** A worker runs `npm run lint`, `npm test` and only the live
   files its diff adds or edits, plus the importers of a changed `live/` or `test/` helper (`importersOf`,
   `live/run-live.mjs`). CI's `live` job is the gate.
   - Saving: about 129 CPU-minutes and 2.5-2.8 GB per heavy run on the shared box, about 72 runs a week.
   - Cost: a regression in a file the worker did not touch shows up on the PR about 13 minutes later, not before the
     push. PR runs that failed after a local seam: 3 of 79 since 12-09.
   - Touches: `AGENTS.md` § End-to-end seam (the Seam and Narrowed lines), `live/run-narrowed.mjs` (one flag).
2. **Strict checks off; the push run on `dev` and the nightly are the backstop.** A merge no longer forces every
   other open PR to re-run.
   - Saving: up to about 28% of PR runs (the 1.39 multiplier is an upper bound; it counts fix pushes too).
   - Cost: `dev` can be red for about 15 minutes after a semantic conflict; revert is the undo. A merge queue is
     available (`chinstrap45` is an organization) but adds a `merge_group` run per PR, so it saves nothing unless the
     PR check gets lighter.
   - First: read the three push runs on `dev` that failed among the last 40 CI runs, all with strict on.
   - Touches: `.github/scripts/require-checks.sh`, the `strict` line in `AGENTS.md` § Workflows.

### Phase 2: breadth goes nightly

3. **A nightly-only tier.** A `NIGHTLY_FILES` list beside `SAFETY_NET_FILES` in `live/run-live.mjs`, left out of every
   PR set and run by `nightly.yml`'s full set.
   - Candidates: `ui-fuzz.live.mjs` (361 s; it runs on every `class_p.js` change, which is every #9 PR), and the sweep
     files: the board-coordinates files, the side-column and window-size viewport sweeps, the gallery and the axe
     contrast pass. Each keeps one representative case in the per-PR set.
   - Saving: about 1,200-1,300 of 4,429 s, about 30% of every PR run (Fable's estimate from `file-seconds.json`).
   - Cost: a layout regression found by a sweep surfaces the next morning; `nightly.yml` already files the issue.
   - Touches: `live/run-live.mjs`, the moved files' representative split, `AGENTS.md` § Workflows.

### Phase 3: cheaper tests

4. **Find the waits in the 15 heaviest files.** Time each test's body by phase (load, actions, waits) from a reporter
   run, fix the waits that wait on nothing (as #878 did), and cache `boardLinkOf`. A shared-page fixture comes only
   if the measurement shows setup matters; the probe puts that at 5-8%.
   - Saving: unknown until measured. #878 took one file from 465 s to 36 s.
   - Touches: the files found; `live/page.mjs` or `live/board-coordinates.mjs` for the cache.

### Phase 4: tests move down

5. **UI logic checked in Node.** `test/pin-list.test.mjs` already runs a `docs/ui/` script in a `node:vm` sandbox with no
   page. Logic the board-coordinates, desk-layout and pin files compute (sizes, labels, rules) moves to Node tests the
   same way, and the live copy is deleted once the Node test checks it.
6. **The engine loads in Node, as a #9 acceptance criterion.** Fable counts 40 live files (578 s) that only call the
   engine through `page.evaluate` (e.g. `live/undo-number.live.mjs`, `live/mode-values-engine.live.mjs`); they need
   Chromium only because `class_p.js` reads `document`. Each split ticket that removes a `document` read moves the
   files it frees to `npm test`. jsdom plus canvas is the alternative, a new dependency, and not recommended.

### Phase 5: it stays fixed

7. **A per-PR time budget, checked.** A Node test sums `live/file-seconds.json` over the per-PR set and fails over a
   constant (for example 1,800 s), and fails when a live file has no entry. A PR over budget moves a file to nightly or
   to Node, or raises the constant with Chris's ruling. About 30 lines.
8. **A layer rule in `CODING_STANDARDS.md`.** A check goes in the lowest layer that can see its failure; a live test
   must drive the UI; a parameter sweep is nightly. A new live file's ticket says why Node cannot see the failure.

## Expected result

Today: up to four or five live-suite runs per change, one of them about 129 CPU-minutes on the shared box, and about
13 minutes of CI wall per run. After phases 1-2: one local run of lint, `npm test` and a few files (minutes, not an
hour), about one PR run, and a per-PR set about 30% smaller. Phases 3-5 then cut the per-PR set further and hold it
under the budget.

## Out of plan

- A finer selection rule: #856 is `wontfix`, and outside practice (Meta, Google TAP, Microsoft TIA in
  `research/e2e-test-cost-practices-2026-12.md`) agrees selection is near its limit for a UI change.
- A move to `@playwright/test`: its context reuse does what `openReloader` already does (the research note, § 4).

## Watching phase 1 (#969, #970)

#970 (strict off) merged as 3afa3775 and #969 (local seam narrowed) as 99ceef6a, on 2026-12-23 at 21:06 local. The
baseline below is read from the same sources, over the 7 days before that time:

| Measure | Baseline | Source |
| --- | --- | --- |
| Local seam runs (not `--list`) | 147 runs, 8,456 CPU-minutes, mean 57.5 | `journalctl --user`, `seam-penpa-*` scopes |
| Local runs over 30 CPU-minutes | 63, max 237 CPU-minutes, peak 5.0 GB | same |
| CI runs per PR branch | 1.39 (and 3-4 on the PRs strict made BEHIND, e.g. #929-#932) | `gh run list --workflow ci.yml --event pull_request` |

What to expect: local runs over 30 CPU-minutes fall toward zero (#969's live check), since only a change to the engine
side still made the local seam run the full set, and #969 removes that; CI runs per PR fall to about 1 (#970).
CI's per-PR live set does not change in phase 1: the first two PRs after it (#977, #981) still ran the full set (157
and 158 files), as the engine-side rule says; phases 2-3 of spec #968 cut that.
