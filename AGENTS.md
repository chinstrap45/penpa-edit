# penpa-edit (caneff's fork of Penpa+)

Chris's fork of Penpa+ (`swaroopg92/penpa-edit`), served by GitHub Pages at `https://chinstrap45.github.io/penpa-edit/`: prod (branch `main`) at the root, dev (branch `dev`, the default) under `/dev/`.
The fork is splitting from upstream (Chris, 2026-11-09): upstream's engine files (parsers, grid classes, checkers) stay; the UI becomes ours, rebuilt against an engine API; `docs/js/class_p.js` is split step by step into the two.
The plan is the `/wayfinder` maps on the tracker; the split's is #9. A Tampermonkey script, `userscript/penpa-redirect.user.js`, sends every
`swaroopg92.github.io/penpa-edit/` and `zwegner.github.io/penpa-edit/` (Zach Wegner's Penpa+ copy, Chris 2026-12-06) link to the fork with its query and `#` data unchanged, so shared puzzle links open here, except one marked `ui=penpa`, which the Penpa+ button sent to upstream's site (#906) (Chris,
2026-11-09). It is released with the Shared MVP (Chris, 2026-11-22). The page names itself `Penpa (chinstrap45 fork)`, never `chinstrap45` alone
(Chris, 2026-12-07), and never ChinStrap, Chris's setter name: only the Discord handle in Settings (a contact address) and the userscript's `@name` (an
installed copy is known by it) keep it (Chris, 2026-12-03). The page's identity only stops naming Swaroop or upstream as its owner,
with no self-promotion (Chris, 2026-11-22). Penpa+'s MIT copyright lines stay.

- **Read `docs/agents.md` first**: upstream's architecture overview and its four rules for AI agents (minimal modifications, readability, no
  guessing, document new code). Rules 1-3 hold here; rule 4: `CODING_STANDARDS.md` rule 6. A worker meets rule 3's "ask" by stopping and reporting to its controller (Chris, 2026-11-24).
- **Upstream**: the `upstream` remote is `swaroopg92/penpa-edit`, branch `master`. Nothing merges it on a schedule (Chris,
  2026-12-15, #815: it had not moved since 2026-06-02). A merge by hand is a merge into our `dev`, never a rebase, run as
  `git -c merge.ours.driver=true merge upstream/master` so a file we own (`merge=ours` in `.gitattributes`) keeps our side
  where both sides changed it; never write the driver to a config. Upstream's change to an owned file only they changed, or a
  file they add, still comes in: restore or drop it before committing. Every other upstream file follows `CODING_STANDARDS.md`
  § Upstream files. Nothing ever goes back to upstream: no commit, push or PR (Chris, 2026-11-13), and the remote's push URL
  stays disabled. `gh repo set-default` names `chinstrap45/penpa-edit`, so `gh pr create` targets the fork.
- **Share links point at the fork** (Chris, 2026-11-09). `maketext_baseurl()` in `docs/js/class_p.js` already builds links from
  `location.href`; its localhost / `file://` branch names the fork's address too.
- **Our files**, outside upstream's: `.gitattributes` is the record, one `merge=ours` line per owned file or directory, and the lint and
  `test/owned-files.test.mjs` read it. Every owned file not named below is only such a line. The ones that need prose:
  `.agents/` holds the skills' tracker, label and domain docs (upstream already has a `docs/agents.md`, so ours cannot be `docs/agents/`);
  `research/` holds the notes the work relies on (reads of Penpa+'s source, measurements, audits, surveys), outside `docs/` so Pages does not serve them; `docs/js/tool_table.js` is the Engine's table of modes, sub-modes and styles that `engine.listTools()` lists from (#913): a change to `docs/index.html`'s menus changes it too, and `test/tool-table.test.mjs` fails otherwise; `docs/identity.js` holds the popup titles
  and the name the pages speak in, and marks the dev copy (#892: "(dev)" in the title and a strip linking the same address on prod; `gallery.html` loads it for that); `docs/js/settings_store.js` is the one
  localStorage store of every fork setting (#826), put inline in the head of `solve.html` and `edit.html` by the build; `index.html` loads it as a script, for `docs/js/settings.js`, Penpa+'s settings, which are kept in it too (#914); a fork setting goes through it, and `test/settings-store.test.mjs` lists the other localStorage writes; `docs/js/dev_storage.js` is the storage scope (#888), the first script of every page, which keeps dev's saved data apart from prod's (its header says how); `window.devStorage.isDev` says which a page is, and the build puts it inline in `solve.html` and `edit.html`; `docs/js/tool_calls.js` is the Puzzle calls that change the tool (one list) and `PuzzleCalls`, the one hook on the Puzzle calls the bridge's
  change notice, the autosave and the recorder subscribe to, none of them patching `Puzzle` for it (#422, #549); `docs/solve.html` is built from `index.html` plus the solve UI by `node live/build-solve.mjs`, never edited by hand
  (the script's header says how, #431); both leave out Penpa+'s page, so none of its controls is on them (#923): the engine's files touch a control through `hasPenpaControls()` or `setControl` (`docs/js/settings.js`), which only `index.html` satisfies, and what a control held that the engine reads lives on `Puzzle` or in the tool table; `docs/edit.html` is the Setter page (#724, spec #723), built by the same script from `solve.html` with `EDIT_EDITS`, never edited by hand: the same `engine_bridge.js` and
  `docs/ui/` (plus the setter's own cards and dialogs, which only it loads) run it with `window.solvePage.setterPage` set (`engine.isSetterPage`, `getLayer`, `setLayer`; the glossary's Setter page says what it changes), and `openPenpa`'s `edit: true` opens it; `docs/gallery.html`, `docs/gallery.js` and
  `docs/gallery-puzzles.js` are the review page (#256: representative puzzles opened in `solve.html`, or `edit.html` for the built ones, at set sizes), `gallery-puzzles.js`
  written by `node live/generate-gallery.mjs` from `live/gallery-puzzles.mjs`, which a live test checks it matches; `docs/ui/` is the solve
  UI, Web Awesome's bundle vendored in it; `docs/js/solve_forward.js` is `window.penpaLink`, the one reader of a Penpa+ link (which part holds the puzzle, the mark, the origins a pasted link may come from, #550; the link's Row 1, column 1, `o`, #828); `index.html` is no page of the fork's (#907, ADR 0001): its `forwardSolveLink` sends a desktop edit link to `edit.html`, any other desktop link or none (the site root: the Paste page) to `solve.html`, and a link carrying the mark the Penpa+ button adds, or any link on a phone-sized screen, to upstream's site with the link unchanged and marked (a phone with no link: upstream's front page); `forwardPhone` does the phone's part on `solve.html` and `edit.html` (#376, #735). Both leave a `file://` page alone, which the tests and import snapshots open, and `serveDocs` in `live/page.mjs` cuts both calls out of a page it serves unless a test asks for `forward: true`. `penpaLink.isEditLink` is the one reader of an edit link, for that forward, `solve.html`'s send-on and the Setter page's Load: a link with no `m` is one, and a solve's Clone (`m=edit` with `l=solvedup`) is not (it opens on `solve.html`), and the build puts it inline in `solve.html`, for the link on the message the page shows when it cannot finish loading (#645); `docs/js/puzzlink_import.js` wraps puzzlink's decode so a failed import keeps the board (#18).
- **The site builder** (#889, spec #887): `node live/build-site.mjs <main checkout> <dev checkout> <out>` writes the folder Pages
  deploys: prod at the root, dev under `/dev/` (noindex) with its own copy of the Redirect script; `pages.yml` runs it (§ CI).
- **`GLOSSARY.md`**: the vocabulary.
- **Themes** (agent-skills #2086): the solve page has two, `light` and `dark`. Switch with the `theme` setting of the
  settings store set to `light` or `dark` before the page loads (`settingsEntry` in `live/page.mjs`; `setTheme` there switches a page that is already loaded).
  The setting's third value, `system` ("Same as my system" in Settings), is also what no value or an unknown one means: the page
  takes the system's theme and follows its changes (#642). The live harness's contexts emulate a light system; a test of the
  system's theme asks for one with `contextOptions.colorScheme` and changes it with `page.emulateMedia`. A visual PR's pre-merge
  screenshot is taken in both and judged in each: the canvas stays white in dark, so canvas-drawn text can vanish there.
- **Phones and tablets**: no change of ours is checked, styled or demonstrated at a phone or tablet size, and no ticket asks for it.
  Upstream's own phone support is left as it is. The one exception is routing: a phone-sized screen is checked to leave every fork page for upstream's site
  (`live/solve-forward.live.mjs`, spec #373, #907).
- **Test data holds only made-up puzzles or ChinStrap's own** (ChinStrap is
  Chris's setter name). Nobody else's real puzzle goes into a test, fixture,
  corpus, benchmark or live test: not its link, id, grid, rules text, solution
  or picture. A test that needs a real link form encodes a made-up puzzle in
  that form. (Chris, 2026-12-23: "only use chinstrap puzzles or simulated
  ones".) One exception: the puzz.link cases inherited from Penpa+
  (`test/public/puzz_link_parser.js`) and what is made from them stay. A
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
- **Shared files**, which no include line shows, so a ticket's body names them: a new owned file changes `.gitattributes` (and `AGENTS.md`
  when it needs prose, and `package.json`'s `standard.globals` when it defines a global); a new `docs/js/` script changes `docs/index.html`,
  `docs/solve.html` and `docs/edit.html` (the build makes `edit.html` from `solve.html`), or, when only the Setter page loads it, `live/build-solve.mjs` (`EDIT_EDITS`) and `docs/edit.html`; a change to `docs/index.html`, `docs/js/solve_forward.js`, `docs/js/settings_store.js` or `live/build-solve.mjs` changes `docs/solve.html` and `docs/edit.html` (so does one to `docs/js/dev_storage.js`). The directive finds `index.html` and
  `solve.html` only for a script that already exists.

## Coding standards

Before you write or review code: read `CODING_STANDARDS.md`.

## End-to-end seam

- **Seam**: `npm run lint && npm test && npm run test:live:changed` (CI's own selection; a worker's local check before it pushes is the Narrowed command, whose live set is narrower and leaves the rest to CI). Run it and the Narrowed command under `job-run --memory 4G --name seam-penpa-$$ --await-memory 1800 --`: the cap counts the Playwright browsers, and stays spelled out so it does not move with `job-run`'s default (`research/live-memory-peaks-2026-12.md` § Why the seam's cap is 4G); a launch that does not fit the free memory waits instead of being refused. `npm run lint` (`live/lint.mjs`, #396) runs StandardJS and shellcheck
  over the `merge=ours` files, its scope read from git; before you change it, read its header. `npm test` runs the Node checks under
  `test/` and, in headless Chromium (Playwright) over `file://`, upstream's puzz.link import snapshots (`test/snapshots.test.mjs`), `useBrowser`'s page-error check (`test/use-browser.test.mjs`) and the settings store's left-out defaults (`test/settings-store.test.mjs`);
  a missing or changed snapshot, or a snapshot file with no puzzle in the list, fails it, and nothing writes one.
  `npm run test:live` is every `live/**/*.live.mjs` file (`node:test` + Playwright); `npm run test:live:changed` runs the ones the change
  since `origin/dev`'s merge base needs. The selection is `live/run-live.mjs`'s: its header says how, and it prints which set it chose and why. In both commands, a page error or `console.error` on a page `openPenpa` or `openReloader` opened fails the test it
  happened in (`useBrowser`), the network is stubbed, and waits use `settle` or `settleTo`, never a sleep.
  The nightly tier, `NIGHTLY_FILES` there (#971), is in no selected set, only in the full one (`npm run test:live`). An edit to one of its files runs it neither locally nor on the PR: run it by hand (`node --test <file>`).
  `live/run-live.mjs` holds the live files' flags: it caps the files at once (5 here, 4 on CI's 4-core runners) and starts them longest first
  from `live/file-seconds.json` (#879; the measurements are `research/live-file-seconds-2026-12.md`). Refresh the file's times from a full run
  after a change that moves a live file's time a lot, and add an entry for a new live file.
  `test/live-budget.test.mjs` (in `npm test`, #974) fails when the largest PR set's times sum to over its budget or a live
  file has no entry; raising the budget takes Chris's ruling. The UI corpus nightly keeps its own flags (`.github/workflows/ui-corpus.yml`).
- **Screenshot scripts** reach a Web Awesome dialog through `live/page.mjs`'s helpers: `openSettings`, `showSection`,
  `showSectionOf`, `flipSwitch`, `waInput`, `footerButton`. An open `wa-dialog` host reads as hidden, so wait on its
  `dialog` role.
- **Narrowed**: `job-run --memory 4G --name seam-penpa-$$ --await-memory 1800 -- node live/run-narrowed.mjs --changed origin/dev`: `npm run lint`, `npm test`, then only the live files `live/run-live.mjs --local` picks for the change since that ref (#969, #984; its header has the rule: no engine-side input or `docs/ui/` script adds one, nor does a helper more than `LOCAL_HELPER_MAX` live files import, and a comment-only change picks none, locally or for CI). CI's `live` job runs the wider selection above and is the gate. `--list` prints one suite per line. A detection that fails runs the full set and says why (#316).
- **Deploy**: `npm run check:live`
  - The post-deploy step after every merge drain or `/implement` makes, from a current checkout of `dev`
    (`live/check-live.mjs`, #810, #893; its header says what it checks on prod and dev).
- **CI**:
  - `.github/workflows/pages.yml` deploys both sites with GitHub Actions on every push to `main` or `dev` and by hand: it
    checks out both branches and runs `dev`'s `live/build-site.mjs` (#893).
  - `.github/workflows/ci.yml` runs `npm run lint` and `npm test` (job `unit`) and the live files spread over four runners (job `live`, `node live/run-live.mjs --part <k>/<n>`) on every PR and push to `dev`, behind job `test`, which fails unless both passed; a PR runs the live files its change needs, by the rule above, never the nightly tier (`NIGHTLY_FILES`, #971), and a push the full set, the tier included. It also runs the expected-file gate on every PR (job `expected-files`, below).
  - `.github/workflows/nightly.yml` runs CI's jobs on `dev` every night with the full set, which with a push to `dev` is what runs the nightly tier, and files one issue on a failure, or comments on the open one (#268); a green night comments on the open issue and files none (#926).
  - `.github/workflows/ui-corpus.yml` replays every recording on the UI driver nightly (#80). A red night, or one that compared no recording, files one `bug` + `needs-info` issue titled `UI corpus failed` naming the differing recordings, or comments on the open one; a green night comments on it; the nightly seam files the same issue when the corpus's last scheduled run is over 36 hours old (#324).
  - `.github/workflows/ui-fuzz-nightly.yml` runs `npm run fuzz:ui:nightly` (`live/ui-fuzz/nightly.mjs`) for 30 minutes, starting a new seed after each failure, and files one `bug` + `needs-info` issue per new failure title or comments on the open one (#234), or a did-not-run issue when the fuzz cannot start; its manual dispatch has a `dry_run` input that prints the issues instead.
  - `.github/scripts/require-checks.sh` makes both jobs required on `dev`, not strict (#970: a PR whose base is older than dev still merges once its checks pass; the push run on `dev` with the full set and `nightly.yml` are the backstop for a clash between two merged changes, revert the undo), with the admin role able to bypass.
- **Expected-file changes** (#33): a ticket whose fix changes a recording's expected file lists each recording before the
  fix, under a `## Expected changes` heading, one bullet per id: a backticked id, a colon, the change in words. The
  controller approves only those ids, with the approve command (`npm run recordings:approve -- <id> ...`, no "update
  all"), which prints each file's change in plain words before it writes; every other change goes to Chris. CI's `expected-files` job fails a PR that changes an expected file no ticket it
  closes listed before the fix started (the earliest author date of the PR's commits), passes a new recording, and posts
  each change in plain words as a PR comment. A ticket edit starts no run: re-run the job after one. A new recording is written by
  `node live/generate-recordings.mjs` or `node live/generate-tier-c.mjs`, never by hand. Workers in
  `.claude/worktrees/` are denied writes to `live/recordings/**` and the approve command
  (`.claude/hooks/deny-recording-writes.mjs`), and `npm ci` where `node_modules` is the shared symlink (`.claude/hooks/deny-npm-ci-symlink.mjs`).
- **Blind to**: phones and tablets, and anything `TESTING.md`'s links exercise that no test opens. Upstream's in-browser
  Mocha page stays as `npm run test:browser`; it is not part of the seam. Nor is `npm run time:solve` (`live/time-solve.mjs`, #397: four solve-page timings, the baseline `perf-baseline.json`), run by hand. Nor is `npm run measure` (`live/measure.mjs`,
  #32), which replays the whole corpus with JS coverage on and hunts every plant. It is run by hand, and nothing
  enforces when; its last tables are in `research/safety-net-measure-2026-11.md`. Nor is `npm run measure:selection -- run|report` (`live/measure-selection.mjs`, #864): one run of every live file but the engine side's with JS coverage on, and a report of what a per-script or per-function selection would have saved on the last merged PRs; run by hand, its note is `research/live-selection-savings-2026-12.md`. Nor is `npm run fuzz:ui` (`live/ui-fuzz/run.mjs`, #195: random action lists on `solve.html`; its header gives the flags).
- **Playwright** is an approved dev dependency (Chris, 2026-11-09).
- **fast-check** is an approved dev dependency, for the solve.html UI fuzz (#195) (Chris, 2026-11-16).
- **standard** is an approved dev dependency, for the lint (#396) (Chris, 2026-11-23). **shellcheck** is the system's, on PATH
  (`sudo apt-get install shellcheck`; GitHub's ubuntu runners ship it): a tool a check needs is installed, never downloaded
  while the check runs (Chris, 2026-11-24, #416).
- **axe-core** is an approved dev dependency, for the solve page's WCAG AA contrast check (Chris, 2026-11-22).
- **pngjs** is an approved dev dependency, to read a screenshot's pixels in the live tests (Chris, 2026-12-07).
- **CI runs on GitHub Actions here**, an exception to the local-CI rule: the repo is public, so Actions minutes are free, and
  the Pages deploy and the nightly seam, UI corpus and UI fuzz runs need an unattended runner (Chris's 2026-11-09 reason, the nightly upstream merge, went with #815).
- **An audit bug** gets a red test, marked `{ todo: '#<n>' }` with its ticket, until the fix lands.
