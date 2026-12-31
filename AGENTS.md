# penpa-edit (caneff's fork of Penpa+)

Chris's fork of Penpa+ (`swaroopg92/penpa-edit`), served by GitHub Pages at `https://chinstrap45.github.io/penpa-edit/`: prod (branch `main`) at the root, dev (branch `dev`, the default) under `/dev/`.
The fork has split from upstream (Chris, 2026-11-09): upstream's engine files (parsers, grid classes, checkers) stay; the UI is ours and reaches the engine only through the Bridge (one `engine` object, built by `docs/js/engine_bridge.js` and its topic files `engine_bridge_*.js`); `docs/js/class_p.js` and its topic files (`class_p_*.js`) are ours and hold the engine alone (`adr/0002-upstream-engine-own-ui.md`).
The plan is the `/wayfinder` maps on the tracker; the split's is #9. A Tampermonkey script, Penpa+ Redirect, whose home is `chinstrap45/sudokupad-scripts` (`penpa-redirect.user.js`), sends every
`swaroopg92.github.io/penpa-edit/` and `zwegner.github.io/penpa-edit/` (Zach Wegner's Penpa+ copy, Chris 2026-12-06) link to the fork with its query and `#` data unchanged, so shared puzzle links open here, except one marked `ui=penpa`, which the Penpa+ button sent to upstream's site (#906) (Chris,
2026-11-09). A change to how the fork's links work (a new page, the `ui=penpa` mark) needs its change in the script there. `userscript/penpa-redirect.user.js` here is a frozen handover that moves installed copies to it (Chris, 2026-12-24). The page names itself `Penpa (chinstrap45 fork)`, never `chinstrap45` alone
(Chris, 2026-12-07; the one exception is the footer at the bottom left, "chinstrap45 Penpa · built on Penpa+ © 2020-2026", Chris, 2026-12-26, #1148), and never ChinStrap, Chris's setter name: only the Discord handle in Settings (a contact address) and the handover userscript's `@name` (an
installed copy is known by it) keep it (Chris, 2026-12-03). The label under the phone app's icon is `Penpa` (`Penpa dev` for the dev site), since a phone cuts a long one; the app's full name is the page's (Chris, 2026-12-27). The page's identity only stops naming Swaroop or upstream as its owner,
with no self-promotion (Chris, 2026-11-22). Penpa+'s MIT copyright lines stay.

- **Read `docs/agents.md` first**: upstream's architecture overview and its four rules for AI agents (minimal modifications, readability, no
  guessing, document new code). Rules 1-3 hold here; rule 4: `CODING_STANDARDS.md` rule 6. A worker meets rule 3's "ask" by stopping and reporting to its controller (Chris, 2026-11-24).
- **Upstream**: the `upstream` remote is `swaroopg92/penpa-edit`, branch `master`. Nothing merges it on a schedule (Chris,
  2026-12-15, #815: it had not moved since 2026-06-02). A merge by hand is a merge into our `dev`, never a rebase, run as
  `git -c merge.ours.driver=true merge upstream/master` so a file we own (`merge=ours` in `.gitattributes`) keeps our side
  where both sides changed it; never write the driver to a config. Upstream's change to an owned file only they changed, or a
  file they add, still comes in: restore or drop it before committing. Every other upstream file follows `CODING_STANDARDS.md`
  § Upstream files. The merge also moves the commit in `.github/scripts/fetch-upstream.sh`, which CI compares against. The driver shows no conflict where it drops upstream's change to an owned file, so read those diffs by hand. The PR lands with a merge commit, never a squash, which would bring every change up again at the next merge (#1209). Nothing ever goes back to upstream: no commit, push or PR (Chris, 2026-11-13), and the remote's push URL
  stays disabled. `gh repo set-default` names `chinstrap45/penpa-edit`, so `gh pr create` targets the fork.
- **Share links point at the fork** (Chris, 2026-11-09). `maketext_baseurl()` in `docs/js/class_p_links.js` already builds links from
  `location.href`; its localhost / `file://` branch names the fork's address too.
- **Our files**, outside upstream's: `.gitattributes` is the record, one `merge=ours` line per owned file or directory, and the lint and
  `test/owned-files.test.mjs` read it. A file that needs explaining has it in its header or its `.gitattributes` comment. `docs/solve.html`, `docs/edit.html` and `docs/phone.html` are built
  from `live/solve.template.html` (the phone page with `live/phone-frame.html` for its body; `node live/build-solve.mjs`, whose header says how), never edited by hand. `docs/index.html`
  only forwards; `docs/engine-test.html` is the live tests' default page, the engine alone, which the site builder leaves out. Every fork setting goes through the settings store,
  `docs/js/settings_store.js`.
- **The site builder** (#889, spec #887): `node live/build-site.mjs <main checkout> <dev checkout> <out>` writes the folder Pages
  deploys: prod at the root, dev under `/dev/` (noindex); `pages.yml` runs it (§ Workflows).
  Where a checkout's own `package.json` lists esbuild, its scripts and style sheets are deployed without comments and spaces (#1282), but for
  `docs/js/libs/` and `docs/ui/vendor/`; the files in the repo stay as they are. The version is exact, and each site uses its own branch's, so
  prod changes only at a promotion. `check:live` has one install for both sites, so once `main` lists esbuild too, a change of its version on `dev`
  fails the whole check, dev's part included, until it is promoted: change the version just before a promotion.
- **`GLOSSARY.md`**: the vocabulary.
- **The Phone page's screens are Lit** (spec #1285): `CODING_STANDARDS.md` § Phone page: Lit, and `adr/0003-lit-on-the-phone-page.md`.
- **Themes** (agent-skills #2086): the solve page has two, `light` and `dark`. Switch with the `theme` setting of the
  settings store set to `light` or `dark` before the page loads (`settingsEntry` in `live/page.mjs`; `setTheme` there switches a page that is already loaded).
  The setting's third value, `system` ("Same as my system" in Settings), is also what no value or an unknown one means: the page
  takes the system's theme and follows its changes (#642). The live harness's contexts emulate a light system; a test of the
  system's theme asks for one with `contextOptions.colorScheme` and changes it with `page.emulateMedia`. A visual PR's pre-merge
  screenshot is taken in both and judged in each: the canvas stays white in dark, so canvas-drawn text can vanish there.
- **Phones and tablets**: no change of ours is checked, styled or demonstrated at a phone or tablet size, and no ticket asks for it,
  but for the **Phone page** (`docs/phone.html`, spec #1131), which is made for a phone alone: its live tests (`live/phone*.live.mjs`, through `openPhonePage`) run at 412x768 and 412x824, and some on narrower phones too,
  with a touch screen, in both themes. An Android phone's front page is the Phone page's (`phone.html?home`, Chris, 2026-12-30, #1333) and its solve links go to it (Chris, 2026-12-28, #1143); an iPhone's front page and solve links go to upstream's site until Chris says yes to iPhones, one line in `docs/js/solve_forward.js` (`PHONE_PAGE_AGENT`).
  The finger test page (`docs/finger-test.html`, #1363), which no page links to, is made for a phone alone too (`live/phone-finger-test.live.mjs`).
  Upstream's own phone support is left as it is. The other exception is routing: a touch-first screen (`pointer: coarse`) is checked to leave every other fork page, for the Phone page as above or for upstream's site
  (`live/solve-forward.live.mjs`, spec #373, #907).
- **Test data holds only made-up puzzles or ChinStrap's own** (ChinStrap is
  Chris's setter name). Nobody else's real puzzle goes into a test, fixture,
  corpus, benchmark or live test: not its link, id, grid, rules text, solution
  or picture. A test that needs a real link form encodes a made-up puzzle in
  that form. (Chris, 2026-12-23: "only use chinstrap puzzles or simulated
  ones".) One exception: the puzz.link cases inherited from Penpa+
  (`test/public/example_urls.js`) and what is made from them stay. A
  recorded solve of one of those boards does not. (Chris, 2026-12-23.)

## Agent skills

- **Prod and dev** (spec #887): work lands on `dev`, the default branch: every PR, spec branch and auto-shipped doc. `main` is prod
  and moves only on a promotion, on Chris's word, by the shared procedure in the flow docs (caneff/agent-skills#3132).
  **Prod branch**: `main`
- **Dispatch cap**: a controller has at most 6 workers out at once, and at most 2 whose tickets change the same file under `docs/js/`.

### Issue tracker

GitHub issues at `chinstrap45/penpa-edit`, through `gh`. See `.agents/issue-tracker.md`.

### Triage labels

The six default roles, each label string equal to its role: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `backlog`, `wontfix`. See `.agents/triage-labels.md`.

### Domain docs

Single-context: a root `GLOSSARY.md` and upstream's `docs/agents.md`, plus a root `adr/` (outside `docs/`, so Pages does not serve it). See `.agents/domain.md`.

## Include closure

- **Directive**: `"./<path>"`
- **Paths**: relative to the including file
- **Generator**: `node live/build-solve.mjs`
- **Shared files**, which no include line shows, so a ticket's body names them: a new owned file changes `.gitattributes` (and
  `package.json`'s `standard.globals` when it defines a global); a new `docs/js/` script changes `live/solve.template.html`,
  `docs/engine-test.html`, `docs/solve.html`, `docs/edit.html` and `docs/phone.html` (the build makes the last two from `solve.html`; the phone page's own `docs/ui/` list is `PHONE_UI_SCRIPTS` in `live/build-solve.mjs`), or, when only the Setter page loads it, `live/build-solve.mjs` (`EDIT_EDITS`) and `docs/edit.html`; a change to `live/solve.template.html`, `docs/js/solve_forward.js`, `docs/js/settings_store.js` or `live/build-solve.mjs` changes `docs/solve.html`, `docs/edit.html` and `docs/phone.html` (so does one to `docs/js/dev_storage.js`), and one to `live/phone-frame.html` changes `docs/phone.html`. The directive finds `solve.template.html`,
  `engine-test.html` and `solve.html` only for a script that already exists.

## Coding standards

Before you write or review code: read `CODING_STANDARDS.md`.

## End-to-end seam

- **Seam**: `npm run lint && npm test && npm run test:live:changed` (CI's own selection; a worker's local check before it pushes is the Narrowed command, whose live set is narrower and leaves the rest to CI). Run it and the Narrowed command under `job-run --memory 4G --name seam-penpa-$$ --await-memory 1800 --`: the cap counts the Playwright browsers, and stays spelled out so it does not move with `job-run`'s default (`research/live-memory-peaks-2026-12.md` § Why the seam's cap is 4G); a launch that does not fit the free memory waits instead of being refused. `npm run lint` (`live/lint.mjs`, #396; before you change it, read its header), which also fails a line of
  `docs/js/class_p.js` or a `class_p_*.js` that names `document`, `$(`, `Swal` or `UserSettings`: the engine takes what a page supplies through `Puzzle.host`
  (`docs/js/settings.js`). It also fails a script or style sheet of ours over 1,000 lines; `live/size-limits.json` lists the files over it, each with its present size: a listed file may only shrink, its entry lowered with it, and an entry no longer needed fails too. `npm test` runs the Node checks under
  `test/` (the `engine-*` ones load the engine with no page, `test/engine-node.mjs`), some of them in headless Chromium (Playwright).
  `npm run test:live` is every `live/**/*.live.mjs` file (`node:test` + Playwright); `npm run test:live:changed` runs the ones the change
  since `origin/dev`'s merge base needs. The selection is `live/run-live.mjs`'s (`chooseLiveFiles`), and it prints which set it chose and why. In both commands, a page error or `console.error` on a page `openPenpa` or `openReloader` opened fails the test it
  happened in (`useBrowser`), the network is stubbed, and waits use `settle` or `settleTo`, never a sleep.
  The nightly tier, `NIGHTLY_FILES` there, is the UI fuzz's own test, `live/ui-fuzz.live.mjs`, alone (#1283): it is in no selected set, only in the full one (`npm run test:live`). An edit to it runs it neither locally nor on the PR: run it by hand (`node --test <file>`).
  `PENPA_BROWSER=firefox` runs them in Firefox instead of Chromium (unset is Chromium, `webkit` as below, any other value an error), and `live/run-live.mjs` then
  leaves out what `live/firefox.mjs` lists, with its reasons; a known Firefox failure is marked there by ticket (`inFirefox`).
  `PENPA_BROWSER=webkit` runs the phone page's files (`live/phone*.live.mjs`) in WebKit, Safari's engine, as an iPhone:
  `live/webkit.mjs` lists what it cannot run (`inWebKit`), and its touches are events made in the page (`touchOf`).
  `live/run-live.mjs` holds the live files' flags (#879; the measurements are `research/live-file-seconds-2026-12.md`). Refresh
  `live/file-seconds.json` from a full run after a change that moves a live file's time a lot, and add an entry for a new live file.
  `test/live-budget.test.mjs` (#974) holds the per-PR time budget; raising it takes Chris's ruling. A run that replays every
  recording on the UI driver (`REPLAY_UI_CORPUS=all`, the nightly) gives each test 180 s.
- **Screenshot scripts** reach a Web Awesome dialog through `live/page.mjs`'s helpers: `openSettings`, `showSection`,
  `showSectionOf`, `flipSwitch`, `waInput`, `footerButton`. An open `wa-dialog` host reads as hidden, so wait on its
  `dialog` role.
- **Narrowed**: `job-run --memory 4G --name seam-penpa-$$ --await-memory 1800 -- node live/run-narrowed.mjs --changed origin/dev`: `npm run lint`, `npm test`, then only the live files `live/run-live.mjs --local` picks for the change since that ref (#969, #984; the rule is `chooseLocalFiles` in `live/run-live.mjs`). CI's `live` job runs the wider selection above and is the gate.
- **Deploy**: `npm run check:live`
  - The post-deploy step after every merge drain or `/implement` makes (`live/check-live.mjs`, #810, #893; its header has the usage
    and what it checks).
- **CI**: runs the seam on PRs into spec-<p>
- **Workflows**:
  - `.github/workflows/pages.yml` deploys both sites on every push to `main` or `dev` and by hand (#893).
  - `.github/workflows/ci.yml` runs on every PR and push to `dev`: `npm run lint` and `npm test` (job `unit`) and the live files over eight runners, split by their recorded seconds (job `live`; a push runs the full set, a PR what its change needs), behind job `test`, which fails unless both passed; on a PR also the expected-file gate (job `expected-files`, below).
  - `.github/workflows/nightly.yml` runs CI's jobs on `dev` every night (#268, #926) and adds to the push's full set the full replays, the UI driver's of every recording (#1080), the live files again in Firefox (#1060), and the phone page's in WebKit (#1142).
  - `.github/workflows/ios-simulator.yml`, by hand, screenshots the phone page in Safari on a simulated iPhone (`live/ios-simulator.mjs`).
  - `.github/workflows/ui-fuzz-nightly.yml` runs `npm run fuzz:ui:nightly` (`live/ui-fuzz/nightly.mjs`) nightly (#234); its manual dispatch has a `dry_run` input.
  - `.github/workflows/soak-nightly.yml` runs `npm run soak` nightly and files or comments on the issue `Nightly soak failed` (#979), and comments on it when the soak is green again.
  - `.github/scripts/require-checks.sh` makes `test` and `expected-files` required on `dev`, not strict (#970; its header says why).
- **Expected-file changes** (#33): a ticket whose fix changes a recording's expected file lists each recording before the
  fix, under a `## Expected changes` heading, one bullet per id: a backticked id, a colon, the change in words. The
  controller approves only those ids, with the approve command (`npm run recordings:approve -- <id> ...`, no "update
  all"), which prints each file's change in plain words before it writes; every other change goes to Chris. CI's `expected-files` job fails a PR that changes an expected file no ticket it
  closes listed before the fix started (the earliest author date of the PR's commits), passes a new recording, and posts
  each change in plain words as a PR comment. For a PR into another branch than `dev` (a slice), "closes" is a closing line in the PR body; on a
  spec's integration PR each slice's squash commit is judged by that slice's own PR, its tickets and its start (#1109). A ticket edit starts no run: re-run the job after one. A new recording is written by
  `node live/generate-recordings.mjs` or `node live/generate-tier-c.mjs`, never by hand. The first names a recording whose steps it would change and leaves it,
  unless given `--overwrite`. Workers in
  `.claude/worktrees/` are denied writes to `live/recordings/**` and the approve command
  (`.claude/hooks/deny-recording-writes.mjs`), and `npm ci` where `node_modules` is the shared symlink (`.claude/hooks/deny-npm-ci-symlink.mjs`).
- **Blind to**: tablets, a real phone, a phone's screen on any page but the phone page's, and anything `TESTING.md`'s links exercise that no test opens. `npm run soak` (`live/soak.mjs`, #979: slowdown and save growth over a long session) runs only nightly or by hand. Not part of the seam, run by
  hand: `npm run time:solve` (`live/time-solve.mjs`, #397: four solve-page timings, the baseline `perf-baseline.json`); `npm run measure` (`live/measure.mjs`,
  #32), which replays the whole corpus with JS coverage on and hunts every plant (nothing
  enforces when; its last tables are in `research/safety-net-measure-2026-11.md`); and `npm run fuzz:ui` (`live/ui-fuzz/run.mjs`, #195: random action lists on `solve.html`; its header gives the flags).
- **shellcheck** is the system's, on PATH (`sudo apt-get install shellcheck`; GitHub's ubuntu runners ship it): a tool a check
  needs is installed, never downloaded while the check runs (Chris, 2026-11-24, #416).
- **CI runs on GitHub Actions here**, an exception to the local-CI rule: the repo is public, so Actions minutes are free, and
  the Pages deploy and the nightly seam and UI fuzz runs need an unattended runner (Chris's 2026-11-09 reason, the nightly upstream merge, went with #815).
