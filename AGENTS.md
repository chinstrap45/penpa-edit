# penpa-edit (caneff's fork of Penpa+)

Chris's fork of Penpa+ (`swaroopg92/penpa-edit`), served by GitHub Pages at `https://chinstrap45.github.io/penpa-edit/`: prod (branch `main`) at the root, dev (branch `dev`, the default) under `/dev/`.
The fork has split from upstream (Chris, 2026-11-09): upstream's engine files (parsers, grid classes, checkers) stay; the UI is ours and reaches the engine only through the Bridge (one `engine` object, built by `docs/js/engine_bridge.js` and its topic files `engine_bridge_*.js`); `docs/js/class_p.js` and its topic files (`class_p_*.js`) are ours and hold the engine alone (`adr/0002-upstream-engine-own-ui.md`).
A Tampermonkey script, Penpa+ Redirect (`penpa-redirect.user.js` in `chinstrap45/sudokupad-scripts`), sends every
`swaroopg92.github.io/penpa-edit/` and `zwegner.github.io/penpa-edit/` (Zach Wegner's Penpa+ copy, Chris 2026-12-06) link to the fork with its query and `#` data unchanged, so shared puzzle links open here, except one marked `ui=penpa`, which the Penpa+ button sent to upstream's site (#906) (Chris,
2026-11-09). A change to how the fork's links work: `CODING_STANDARDS.md` rule 13.
The page names itself `Penpa (chinstrap45 fork)`, never ChinStrap; the rest of the naming rules are `CODING_STANDARDS.md` rule 23.

- **Upstream's agent rules** (`docs/agents.md`, not required reading): change only what the task needs and reformat nothing else, keep code simple to read, and never guess: ask when in doubt, which for a worker
  is stopping and reporting to its controller (Chris, 2026-11-24). The architecture is in `adr/0002-upstream-engine-own-ui.md` and `GLOSSARY.md`.
- **Upstream**: nothing goes back to upstream: no commit, push or PR (Chris, 2026-11-13), and the `upstream` remote's push URL stays disabled. Never write the
  merge driver to a config. Before a merge from upstream, read `.agents/upstream-merge.md`.
- **Share links point at the fork** (Chris, 2026-11-09). `maketext_baseurl()` in `docs/js/class_p_links.js` already builds links from
  `location.href`; its localhost / `file://` branch names the fork's address too.
- **Our files**, outside upstream's: `.gitattributes` is the record, one `merge=ours` line per owned file or directory, and the lint and
  `test/owned-files.test.mjs` read it. A file that needs explaining has it in its header or its `.gitattributes` comment. `docs/solve.html`, `docs/edit.html`, `docs/phone.html` and `docs/phone-edit.html` are built
  from `live/solve.template.html` (the phone pages with `live/phone-frame.html` and `live/phone-edit-frame.html` for their bodies; `node live/build-solve.mjs`, whose header says how), never edited by hand. `docs/index.html`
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
  but for the **Phone page** (`docs/phone.html`, spec #1131), which is made for a phone alone, as is the **Phone Setter page** (`docs/phone-edit.html`, spec #1386): their live tests (`live/phone*.live.mjs`, through `openPhonePage`) run at 412x768 and 412x824, and some on narrower phones too,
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

Single-context: a root `GLOSSARY.md` and a root `adr/` (outside `docs/`, so Pages does not serve it). See `.agents/domain.md`.

## Include closure

- **Directive**: `"./<path>"`
- **Paths**: relative to the including file
- **Generator**: `node live/build-solve.mjs`
- **Shared files**, which no include line shows, so a ticket's body names them: a new owned file changes `.gitattributes` (and
  `package.json`'s `standard.globals` when it defines a global); a new `docs/js/` script changes `live/solve.template.html`,
  `docs/engine-test.html`, `docs/solve.html`, `docs/edit.html`, `docs/phone.html` and `docs/phone-edit.html` (the build makes the last three from `solve.html`; a phone page's own `docs/ui/` list is `PHONE_UI_SCRIPTS` or `PHONE_EDIT_UI_SCRIPTS` in `live/build-solve.mjs`), or, when only the Setter page loads it, `live/build-solve.mjs` (`EDIT_EDITS`) and `docs/edit.html`; a change to `live/solve.template.html`, `docs/js/solve_forward.js`, `docs/js/settings_store.js` or `live/build-solve.mjs` changes `docs/solve.html`, `docs/edit.html`, `docs/phone.html` and `docs/phone-edit.html` (so does one to `docs/js/dev_storage.js`), and one to `live/phone-frame.html` changes `docs/phone.html`, one to `live/phone-edit-frame.html` `docs/phone-edit.html`. The directive finds `solve.template.html`,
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
  A new live file needs an entry in `live/file-seconds.json` (refresh it from a full run after a change that moves a file's time a lot), raising the per-PR time budget takes Chris's ruling, and an edit to
  `live/ui-fuzz.live.mjs`, alone in the nightly tier, runs it neither locally nor on the PR: run it by hand (`node --test <file>`). The other browsers (`PENPA_BROWSER`), the flags and the timings are in the headers of
  `live/run-live.mjs`, `live/firefox.mjs`, `live/webkit.mjs` and `test/live-budget.test.mjs`.
- **Screenshot scripts** reach a Web Awesome dialog through `live/page.mjs`'s helpers: `openSettings`, `showSection`,
  `showSectionOf`, `flipSwitch`, `waInput`, `footerButton`. An open `wa-dialog` host reads as hidden, so wait on its
  `dialog` role.
- **Narrowed**: `job-run --memory 4G --name seam-penpa-$$ --await-memory 1800 -- node live/run-narrowed.mjs --changed origin/dev`: `npm run lint`, `npm test`, then only the live files `live/run-live.mjs --local` picks for the change since that ref (#969, #984; the rule is `chooseLocalFiles` in `live/run-live.mjs`). CI's `live` job runs the wider selection above and is the gate.
- **Deploy**: `npm run check:live`
  - The post-deploy step after every merge drain or `/implement` makes (`live/check-live.mjs`, #810, #893; its header has the usage
    and what it checks).
- **CI**: runs the seam on PRs into spec-<p>
- **Workflows**: in `.github/workflows/`, each saying what it does in its header. A PR needs the checks `test` and `expected-files` (`.github/scripts/require-checks.sh`); the nightly runs the full set.
- **Expected-file changes** (#33): a fix that changes a recording's expected file lists it under `## Expected changes` before the fix starts, and only the controller approves. Before such a ticket, or before writing a
  recording, read `.agents/expected-files.md`.
- **`npm ci`** is denied to a worker where `node_modules` is the shared symlink (`.claude/hooks/deny-npm-ci-symlink.mjs`).
- **Blind to**: tablets, a real phone, a phone's screen on any page but the phone page's, and anything `TESTING.md`'s links exercise that no test opens. `npm run soak` (`live/soak.mjs`, #979: slowdown and save growth over a long session) runs only nightly or by hand. Not part of the seam, run by
  hand: `npm run time:solve` (`live/time-solve.mjs`, #397: four solve-page timings, the baseline `perf-baseline.json`); `npm run measure` (`live/measure.mjs`,
  #32), which replays the whole corpus with JS coverage on and hunts every plant (nothing
  enforces when; its last tables are in `research/safety-net-measure-2026-11.md`); and `npm run fuzz:ui` (`live/ui-fuzz/run.mjs`, #195: random action lists on `solve.html`; its header gives the flags).
- **shellcheck** is the system's, on PATH (`sudo apt-get install shellcheck`; GitHub's ubuntu runners ship it): a tool a check
  needs is installed, never downloaded while the check runs (Chris, 2026-11-24, #416).
- **CI runs on GitHub Actions here**, an exception to the local-CI rule: the repo is public, so Actions minutes are free, and
  the Pages deploy and the nightly seam and UI fuzz runs need an unattended runner (Chris's 2026-11-09 reason, the nightly upstream merge, went with #815).
