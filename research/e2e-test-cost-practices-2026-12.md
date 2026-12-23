# Keeping a browser end-to-end suite from slowing every change (2026-12-23)

Question: how do fast-moving projects keep a browser E2E suite from slowing every change, and what applies to
penpa-edit's live suite (157 files, about 3,430 tests, about 74 summed file-minutes, run on every PR on 4 CI shards and
again by workers on the shared WSL box before they push)? Primary sources only; each is listed under Sources with what was
read. Local numbers come from this repo's notes, `gh`, and one probe run for this note (§ Method).

## Verdict

Ranked by likely saving for penpa-edit:

1. **Run the live suite in one place, not two.** The biggest cost on the box is the worker's own run of the Narrowed seam
   (about 20 min wall and about 3.1 GB per run, run E in `research/live-file-seconds-2026-12.md`), which repeats what
   CI's `live` job runs anyway on free runners (median 13 min for a green PR run, 51 runs). Google's guidance puts
   automated presubmit in CI and the developer's own loop at edit-compile-debug, and runs "only fast, reliable" tests
   before submit (SWE at Google, ch. 23). A worker that runs lint, `npm test` and only the live files its change names or
   imports, then lets CI's selection gate the PR, frees the box of up to 6 concurrent 20-minute Chromium runs. The risk
   is more red CI round trips; today's PR failure rate after a local seam is 3 of 79 runs since 2026-12-09, and the rate
   without it is not measured.
2. **Move logic checks down and delete the E2E copies.** Fowler, Google and Vocke agree that UI-level tests are the slow,
   flaky layer and that a condition proven lower down needs no E2E copy ("hit the delete key", Vocke). The repo already
   has the pattern (`test/pin-list.test.mjs` runs `docs/ui/pin-list.js` in a `node:vm` sandbox with no page). The
   heaviest single feature, the board-coordinates gutter, is 5 live files and about 640 of 4,429 summed seconds (14%);
   whether its width and colour rules can be checked in Node is not yet read.
3. **Drop the strict rule or put a merge queue in front of it.** GitHub's own docs say strict "may require more builds".
   Measured here: 1.39 CI runs per PR branch since 2026-12-09 (79 runs, 57 branches), an upper bound on the re-run
   multiplier since it counts fix pushes too. Loose checks plus the existing full run on every push to `dev` (and the
   nightly) cost the fewest runs; a merge queue (available: `chinstrap45` is an organization, the repo public) keeps the
   guarantee but adds a `merge_group` run per PR unless the PR check gets lighter.
4. **Per-test fixtures are a small lever.** Measured on this box: Chromium launch 40 ms, new context 2-3 ms, new page
   21-22 ms, `solve.html` boot to `pu` 204-221 ms, a reused page's reboot 143-146 ms. A file's own browser costs about
   6 s across the whole suite; reusing one page per file for tests that can take it saves about 60-100 ms a test, about
   200-340 summed seconds (5-8%). Playwright Test's worker fixtures and `reuseContext` cannot run under `node:test`, and
   its reuse does what `openReloader` already does (navigate to `about:blank`, reset storage). Moving to
   `@playwright/test` is not a speed win.
5. **Selection is near its ceiling.** Meta and Google skip half or more of affected tests, but both keep a full run after
   submit, and Microsoft's TIA falls back to all tests for any HTML or CSS change, which is most of penpa's UI work. The
   repo's own measurement (#864) found a finer rule saves 2.8 summed minutes for the median affected PR.
6. **Quarantine flakes and give tests a time budget.** Google quarantines a too-flaky test off the critical path with a
   bug filed; Google's test sizes put a time limit on each size. Penpa has closed 9 issues whose title names a flaky test and found
   its slowest waste (#878's 10 s welcome wait, #880) only by timing every test by hand.

## 1. Per-test cost in Playwright

**What the docs say.** Each test gets its own context: contexts "are fast and cheap to create and are completely
isolated, even when running in a single browser" (Playwright, Browser contexts). The docs prefer "start from scratch"
over "cleanup in between" because cleanup is easy to forget and "some things are impossible to clean up such as 'visited
links'". In Playwright Test, each worker process "starts its own browser", the runner "reuses a single worker as much as
it can", and workers are shut down after a failure (Parallelism). The `browser` fixture is shared "to optimize
resources" (Fixtures). Worker-scoped fixtures (`{ scope: 'worker' }`) are set up once per worker, for example one account
per worker (Fixtures; Authentication's "one account per parallel worker"). `storageState` saves cookies, local storage
and, when asked, IndexedDB, so tests "start already authenticated" (Authentication). The component-testing page names
`reuseContext: true`, which "reuses the browser context between tests in a worker — a large speedup for component
suites" (Components).

**Published numbers.** None found. Playwright's pages say "fast and cheap" and "large speedup" with no figures.

**Measured here** (§ Method): launch 40 ms, `newContext` 2-3 ms, `newPage` 21-22 ms, context close 3 ms, `goto(solve.html)`
until `pu` exists 204-221 ms, and the same boot on one reused page (through `about:blank`, cookies cleared) 143-146 ms.
`research/round-trip-cost-2026-11.md` found the same split on 2026-11-15: about 300 ms of CPU per fresh page, of which
Penpa+'s own JS is under 10 ms; the rest is Chromium parsing 43 scripts, styling 2,165 elements and starting a renderer.

**Under `node:test`.** `@playwright/test`'s fixtures, `reuseContext` and `storageState`-in-config belong to its runner;
the library gives `chromium.launch`, `browser.newContext` and the rest with explicit setup and teardown (Library). What
`reuseContext` does was read in the installed `playwright-core` 1.64.1 (`coreBundle.js`, `resetForReuse`): it closes
other pages, navigates the first page to `about:blank`, uninstalls the clock, resets emulation and viewport, and sets
the storage state back. The entry point under the library is the private `browser._newContextForReuse()`. `openReloader`
in `live/page.mjs` already does the same by hand, plus an init script that empties localStorage, sessionStorage and the
`localforage` IndexedDB database.

**Cost and risk.** Reuse brings back the cleanup risk the docs warn about. Penpa+ saves progress to IndexedDB on
`beforeunload` and reads it at boot, so a reused page that kept storage would hide a link that drops data
(`research/round-trip-cost-2026-11.md`); a test that changes routes or settings in its context would leak them too.

**For penpa-edit.** Launch per file is not a cost (157 × 40 ms). The context is not a cost. The page boot is, at about
0.2 s on every test (about 3,430 × 0.2 s, roughly 700 summed seconds, 16% of 4,429), and only reuse of a page (saves
about a third of it) or not opening a page at all (§ 2) cuts it. A per-file reloader for read-only tests is worth it
only where a file has many short tests; the ceiling is 5-8% of summed time.

## 2. Moving checks down the pyramid

**What it is.** Fowler (2012): "you should have many more low-level UnitTests than high level BroadStackTests running
through a GUI"; UI tests are "brittle, expensive to write, and time consuming to run"; "a rich javascript UI should have
most of its UI behavior tested with javascript unit tests"; and "before fixing a bug exposed by a high level test, you
should replicate the bug with a unit test". He also notes the pyramid rests on an assumption: "If my high level tests
are fast, reliable, and cheap to modify - then lower-level tests aren't needed."

Google (Wacker, 2015) suggests "as a good first guess" a 70/20/10 split of unit, integration and E2E tests, and warns
that "if you mostly use E2E tests, then your test runtime (and the number of test flakes) will inflate significantly."

Vocke (2018, on Fowler's site) gives two rules: "If a higher-level test spots an error and there's no lower-level test
failing, you need to write a lower-level test" and "Push your tests as far down the test pyramid as you can". "If you
have tested all conditions confidently on a lower-level test, there's no need to keep a higher-level test", and "I
delete high-level tests that are already covered on a lower level (given they don't provide extra value)."

Dodds's testing trophy weights integration tests for JS UIs and frames the choice as return on investment, "'return' is
'confidence' and 'investment' is 'time'" (Dodds, trophy post). It argues for more tests through the DOM, not more full
browser E2E.

Playwright's own component testing now runs a component "in a real browser" from a story gallery served by your dev
server (Components); it is a cheaper browser test, not a Node test, and penpa has no dev server or framework for it.

**Measured effect.** No source above publishes a before/after runtime for a push-down. Google's post asserts the runtime
and flake inflation but gives no numbers for it.

**For penpa-edit.** The Node pattern exists: `test/pin-list.test.mjs` loads `docs/ui/tool-guide.js` and
`docs/ui/pin-list.js` into a `node:vm` context and tests the Pin model with no page. jsdom and happy-dom were not
researched (no docs opened); the vm pattern needs no new dependency. The candidates are live tests whose assertion is a
computed value (a width, a label, a colour) rather than layout, focus or a real event. The 15 slowest files are 41% of
summed time; the board-coordinates family alone is 14%. Reading those files for logic that a Node test could own, then
deleting the live copies under Vocke's rule, is the step with the largest possible saving and the most work.

## 3. Test impact analysis and selection

| who | rule | what is skipped | what catches the rest |
| --- | --- | --- | --- |
| Meta, predictive test selection (Machalica et al., 2019; Meta engineering post, 2018) | gradient-boosted model over historical outcomes | runs "just a third of all tests that transitively depend on modified code"; infrastructure cost halved | over 95% of test failures and over 99.9% of faulty changes still reported; flaky failures retried aggressively in training data; every change "undergoes exhaustive testing before it is deployed from the trunk" |
| Google TAP (Memon et al., ICSE-SEIP 2017) | dependency distance | simulated: tests within distance 10 ran 61% of targets and saved 42% of resources, distance 6 ran 50% and saved 55%, "we did not miss a single breakage or fix" | post-submit milestones; only 1.23% of test executions found a breakage or fix |
| Microsoft TIA (Azure Pipelines docs) | per-test dependency map of managed code | impacted tests only, plus "previously failing tests, and newly added tests" | "falls back to running all tests" for anything it cannot reason about, such as HTML or CSS changes; "run all tests at a configured periodicity" is recommended |
| Datadog Test Impact Analysis (docs) | per-test code coverage against changed files | tests whose covered files did not change | default branch excluded by default "to ensure that all of your tests run prior to reaching production"; `ITR:NoSkip` and unskippable tests |

**Risk handling, common to all four.** Selection is a presubmit optimization; a full run happens later (post-submit,
periodic, or on the default branch). SWE at Google says the same: tests "can be restricted to certain scopes, or selected
based on a model", accepting "some loss of coverage on presubmit" that post-submit must catch.

**For penpa-edit.** `live/run-live.mjs` already selects by path and import graph, leaves the UI fuzz's own test out of
PRs (#880), and CI runs the full set on every push to `dev` and nightly, which is the industry's safety net. The finer
per-script and per-function rules were measured and closed (`research/live-selection-savings-2026-12.md`, #856: median
2.8 summed minutes), for the reason TIA gives: most UI changes touch a script or stylesheet nearly every live file loads.
Meta's model-based approach needs a history of failures that penpa does not have (3 failing PR runs since 2026-12-09).

## 4. Merge queues and the strict rule

**What it is.** Strict required checks ("Require branches to be up to date before merging") mean "More builds may be
required, as you'll need to bring the head branch up to date after other collaborators update the target branch"; loose
checks give "fewer required builds" at the risk that "Status checks may fail after you merge" (GitHub, About protected
branches). A merge queue "provides the same benefits as the Require branches to be up to date before merging branch
protection, but does not require a pull request author to update their pull request branch and wait for status checks to
finish" (GitHub, Managing a merge queue). It tests each queued PR on a temporary branch with the base and every PR ahead
of it, merges in order, and drops a PR whose group fails. Workflows must add the `merge_group` trigger. It is "available
in any public repository owned by an organization". Build concurrency (1-100) and group sizes are settings. Google's book
names the problem these solve, a "mid-air collision", and notes that smaller projects "can avoid this problem by
serializing submits".

**Measured effect.** GitHub publishes no numbers. Here: 79 PR runs of `ci.yml` over 57 branches since 2026-12-09, mean
1.39 runs per branch, median 1, max 4; 68 succeeded, 3 failed, 8 were cancelled (`gh run list`, § Method).

**For penpa-edit.** `.github/scripts/require-checks.sh` sets `strict_required_status_checks_policy: true` on `dev`. The
re-run multiplier is at most 1.39, so the saving from removing it is at most about 28% of PR CI runs, plus the worker's
wait and, if it re-runs the seam locally after merging `dev` in, a second local run. Options, smallest first:

- Loose checks: no new workflow trigger, one fewer setting. Mid-air collisions surface on the push run to `dev` and the
  nightly, and revert is the undo. Most of penpa's PRs touch different files, but the 2 same-`docs/js/` file dispatch cap
  shows collisions are expected.
- Merge queue: keeps the guarantee, adds `merge_group:` to `ci.yml`, and runs the checks again in the queue. With 1.39
  runs per PR today, a queue that runs the full live set in `merge_group` on top of the PR run adds runs; it saves only
  if the PR run is cut to lint, unit and selected live files and the queue run carries the full set.

## 5. Per-PR against post-merge, budgets, retirement and flakes

**Split.** SWE at Google: run "only fast, reliable" tests on presubmit; "on post-submit, you can accept longer times and
some instability"; and large tests may run presubmit only if they are hermetic, or if teams "disable them aggressively
when they start failing". Google Takeout moved its E2E tests from after the nightly deploy to a post-submit run every two
hours, which "cut the 'culprit set' by 12 times" (ch. 23).

**Budgets.** Google's test sizes attach a time limit to each size and police it with the harness; a medium test's limit
is 300 s and a large test's 900 s or more (Stewart, 2010; the small column did not render in the fetched copy, and a
comment on the post reads it as 60 s). These are per-test limits, not a suite budget. No primary source found for a
per-PR wall-clock budget.

**Retirement.** Vocke's rule above is the clearest. Google Takeout tagged failing tests with a bug so the suite stayed
green, and automated the cleanup when the bug closed or the test passed again (ch. 23). No primary source found for a
general deletion policy (for example, deleting tests that have never failed in N months), though TAP's data is the
argument for one: of 5.5 million affected tests in the period studied, "only 63K ever failed" (Memon et al.).

**Flakes.** Google (Micco, 2016): about 1.5% of test runs flaky, almost 16% of tests with some flakiness, 84% of observed
pass-to-fail transitions involving a flaky test. Mitigations: re-run only failing tests, a flaky mark that fails only on
3 failures in a row (which Micco says encourages ignoring flakiness), and "a tool that monitors the flakiness of tests
and if the flakiness is too high, it automatically quarantines the test. Quarantining removes the test from the critical
path and files a bug", which "could easily mask a real race condition". Spotify (Palmer, 2019) found that publishing a
table of each team's slow and flaky tests "reduced test flakiness at Spotify from 6% to 4% in two months", and advises
for E2E: "Instead of having 500 end to end tests for your organization, have 5." No primary Shopify or Uber post was
opened.

**For penpa-edit.** The PR/nightly split exists (CI, nightly seam, UI corpus, UI fuzz). What is missing:

- A per-test time budget enforced by the runner, for example a reporter in `live/run-live.mjs` that prints every test
  over a few seconds. #878's 10 s wait in 37 tests and #880's repeated replay chain were found only by a hand-made timing
  run (`research/live-test-timing-2026-12-20.md`).
- A quarantine rule. A live test that flakes on CI leaves the PR gate for the nightly with a ticket, instead of being
  fixed under a waiting PR. The repo's `{ todo: '#<n>' }` mark for audit bugs is the mechanism already in use. Each
  flaky PR failure costs one 13-minute CI re-run plus the worker's diagnosis.
- A deletion rule. Only 11 live files have ever been deleted while 157 exist; Vocke's rule applied at each push-down (§ 2)
  is the one with a primary source.

## Method

- Probe (not kept as a tool): one Node script in the session scratchpad, run twice on 2026-12-23 at 17:40 on the shared
  32-core WSL box (`uptime` load 11.2 and 12.5), against this branch at `22f5e8e5`, Playwright 1.64.1 headless Chromium.
  It timed 5 launches, then 15 rounds of `newContext`, `newPage`, `goto(file://…/docs/solve.html)` until
  `typeof pu !== 'undefined'` (network stubbed as `penpaContext` does), and context close; then 15 reboots of one reused
  page through `about:blank` with cookies cleared. Medians: launch 41/40 ms, context 3/2, page 22/21, boot 221/204,
  close 3/3, reused reboot 146/143. The probe skips the welcome-dialog wait that `openPenpa(..., { solve: true })` adds.
- CI: `gh run list --repo chinstrap45/penpa-edit --workflow ci.yml --event pull_request`, the 400 most recent runs
  (back to 2026-11-17), counted per head branch from 2026-12-09; wall times are `updatedAt − createdAt` of the 51 green
  runs among the latest 60. `gh api users/chinstrap45` gives `Organization`, the repo `public`.
- Summed seconds are `live/file-seconds.json` (4,429 s over 152 files, from 2026-12-20).
- Flaky issues: `gh issue list --search "flake OR flaky in:title" --state all` (12 hits; 9 closed issues name a flaky test in the
  title). Deleted live files: `git log --diff-filter=D -- 'live/*.live.mjs'` (11).

## Sources

Opened and read this session unless marked otherwise.

- Playwright, "Browser contexts" (Isolation), https://playwright.dev/docs/browser-contexts
- Playwright, "Parallelism", https://playwright.dev/docs/test-parallel
- Playwright, "Fixtures", https://playwright.dev/docs/test-fixtures
- Playwright, "Authentication" (storageState), https://playwright.dev/docs/auth
- Playwright, "Library", https://playwright.dev/docs/library
- Playwright, "Components", https://playwright.dev/docs/test-components
- Playwright, "Browsers", https://playwright.dev/docs/browsers (no launch-cost statement found there)
- Playwright source, `node_modules/playwright/lib/index.js` (`reuseContext`, `_reuseContext`) and
  `node_modules/playwright-core/lib/coreBundle.js` (`resetForReuse`), version 1.64.1, read in the primary checkout
- Mike Wacker, Google Testing Blog, "Just Say No to More End-to-End Tests", 2015-04-22,
  https://testing.googleblog.com/2015/04/just-say-no-to-more-end-to-end-tests.html
- Martin Fowler, "Test Pyramid", 2012-05-01, https://martinfowler.com/bliki/TestPyramid.html
- Ham Vocke, "The Practical Test Pyramid", martinfowler.com, 2018-02-26,
  https://martinfowler.com/articles/practical-test-pyramid.html
- Kent C. Dodds, "The Testing Trophy and Testing Classifications" (undated on the page; it links the 2018-02-06 tweet that
  introduced the trophy), https://kentcdodds.com/blog/the-testing-trophy-and-testing-classifications. The original
  post "Write tests. Not too many. Mostly integration." (https://kentcdodds.com/blog/write-tests) was not opened.
- Mateusz Machalica, Alex Samylkin, Meredith Porth, Satish Chandra, "Predictive Test Selection", arXiv:1810.05286 v2,
  2019-05-29 (ICSE-SEIP 2019), abstract page https://arxiv.org/abs/1810.05286
- Same authors, Engineering at Meta, "Predictive test selection", 2018-11-21,
  https://engineering.fb.com/2018/11/21/developer-tools/predictive-test-selection/
- Atif Memon, Zebao Gao, Bao Nguyen, Sanjeev Dhanda, Eric Nickell, Rob Siemborski, John Micco, "Taming Google-Scale
  Continuous Testing", ICSE-SEIP 2017, listing https://research.google/pubs/taming-google-scale-continuous-testing/.
  The figures were read from the paper's text as a web search returned it from a course-hosted copy
  (https://huang.isis.vanderbilt.edu/cs8395/paper/google-testing-icse-seip-17.pdf); the PDF itself was not fetched.
- Rachel Tannenbaum (ed. Lisa Carey), "Continuous Integration", Software Engineering at Google, ch. 23,
  https://abseil.io/resources/swe-book/html/ch23.html
- Simon Stewart, Google Testing Blog, "Test Sizes", 2010-12-13, https://testing.googleblog.com/2010/12/test-sizes.html
- John Micco, Google Testing Blog, "Flaky Tests at Google and How We Mitigate Them", 2016-05-27,
  https://testing.googleblog.com/2016/05/flaky-tests-at-google-and-how-we.html
- Jason Palmer, Spotify Engineering, "Test Flakiness – Methods for identifying and dealing with flaky tests", 2019-11-18,
  https://engineering.atspotify.com/2019/11/test-flakiness-methods-for-identifying-and-dealing-with-flaky-tests
  (read from the page text a web search returned; the page was not fetched)
- Microsoft, "Speed up testing by using Test Impact Analysis (TIA)", Azure DevOps docs, last updated 2025-10-27,
  https://learn.microsoft.com/en-us/azure/devops/pipelines/test/test-impact-analysis
- Datadog, "Test Impact Analysis", https://docs.datadoghq.com/tests/test_impact_analysis/
- GitHub Docs, "Managing a merge queue",
  https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue
- GitHub Docs, "About protected branches",
  https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches

Not found or not opened: any published Playwright timing of launch, context or page; Launchable's docs; jsdom and
happy-dom docs; Shopify and Uber posts on flaky tests or test selection; a primary source for a suite-level per-PR time
budget or a never-failed-test deletion policy.

Repo notes this builds on: `research/round-trip-cost-2026-11.md`, `research/live-test-timing-2026-12-20.md`,
`research/live-file-seconds-2026-12.md`, `research/live-suite-timing-2026-12.md`,
`research/live-selection-savings-2026-12.md`, `research/live-memory-peaks-2026-12.md`.
