# penpa-edit (caneff's fork of Penpa+)

Chris's fork of Penpa+ (`swaroopg92/penpa-edit`), served by GitHub Pages at `https://chinstrap45.github.io/penpa-edit/`: prod (branch `main`) at the root, dev (branch `dev`, the default) under `/dev/`.
The fork is splitting from upstream (Chris, 2026-11-09): upstream's engine files (parsers, grid classes, checkers) stay; the UI becomes ours, rebuilt against an engine API; `docs/js/class_p.js` is split step by step into the two.
The plan is the `/wayfinder` map on the tracker. A Tampermonkey script, `userscript/penpa-redirect.user.js`, sends every
`swaroopg92.github.io/penpa-edit/` and `zwegner.github.io/penpa-edit/` (Zach Wegner's Penpa+ copy, Chris 2026-12-06) link to the fork with its query and `#` data unchanged, so shared puzzle links open here (Chris,
2026-11-09). It is released with the Shared MVP (Chris, 2026-11-22). The page names itself `Penpa (chinstrap45 fork)`, never `chinstrap45` alone
(Chris, 2026-12-07), and never ChinStrap, Chris's setter name: only the Discord handle in Settings (a contact address) and the userscript's `@name` (an
installed copy is known by it) keep it (Chris, 2026-12-03). The page's identity only stops naming Swaroop or upstream as its owner,
with no self-promotion (Chris, 2026-11-22). Penpa+'s MIT copyright lines stay.

- **Read `docs/agents.md` first**: upstream's architecture overview and its four rules for AI agents (minimal modifications, readability, no
  guessing, document new code). Rules 1-3 hold here; rule 4 yields to `CODING_STANDARDS.md` rule 6 (a description stays where it
  adds a fact). A worker meets rule 3's "ask" by stopping and reporting to its controller (Chris, 2026-11-24).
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
  `research/` holds notes read from Penpa+'s source, outside `docs/` so Pages does not serve them; `docs/identity.js` holds the popup titles
  and the name the pages speak in, and marks the dev copy (#892: "(dev)" in the title and a strip linking the same address on prod; `gallery.html` loads it for that); `docs/js/settings_store.js` is the one
  localStorage store of every fork setting (#826), put inline in the head of `solve.html` and `edit.html` by the build, so `index.html`
  does not load it; a fork setting goes through it, and `test/settings-store.test.mjs` lists the other localStorage writes; `docs/js/dev_storage.js` is the storage scope (#888), the first script of every page: under `/penpa-edit/dev/` it prefixes every localStorage and sessionStorage key, cookie name, Web Lock name and IndexedDB database name, so dev and prod share no saved data (they share an origin), and prod's names are untouched; `window.devStorage.isDev` says which a page is, and the build puts it inline in `solve.html` and `edit.html`; `docs/js/tool_calls.js` is the Puzzle calls that change the tool (one list) and `PuzzleCalls`, the one hook on the Puzzle calls the bridge's
  change notice, the autosave and the recorder subscribe to, none of them patching `Puzzle` for it (#422, #549); `docs/solve.html` is built from `index.html` plus the solve UI by `node live/build-solve.mjs`, never edited by hand
  (the script's header says how, #431); `docs/edit.html` is the Setter page (#724, spec #723), built by the same script from `solve.html` with `EDIT_EDITS`, never edited by hand: the same `engine_bridge.js` and
  `docs/ui/` (plus the setter's own cards and dialogs, which only it loads) run it with `window.solvePage.setterPage` set, which keeps an edit link in Edit mode and the clock, solved state, saved progress and crop off (`engine.isSetterPage`, `getLayer`, `setLayer`), and `openPenpa`'s `edit: true` opens it; `docs/gallery.html`, `docs/gallery.js` and
  `docs/gallery-puzzles.js` are the review page (#256: representative puzzles opened in `solve.html`, or `edit.html` for the built ones, at set sizes), `gallery-puzzles.js`
  written by `node live/generate-gallery.mjs` from `live/gallery-puzzles.mjs`, which a live test checks it matches; `docs/ui/` is the solve
  UI, Web Awesome's bundle vendored in it; `docs/js/chinstrap_button.js` is index.html's Back to Penpa (chinstrap45 fork) button to `solve.html` (#364);
  `docs/js/solve_forward.js` is `window.penpaLink`, the one reader of a Penpa+ link (which part holds the puzzle, the mark, the origins a pasted link may come from, #550; the link's Row 1, column 1, `o`, #828); it also forwards a desktop solve link from index.html to `solve.html` and an edit link to `edit.html`, unless the link carries the mark the Penpa+ button adds (#376, #735). `penpaLink.isEditLink` is the one reader of an edit link, for that forward, `solve.html`'s send-on and the Setter page's Load: a link with no `m` is one, and a solve's Clone (`m=edit` with `l=solvedup`) is not, and the build puts it inline in `solve.html`, for the link on the message the page shows when it cannot finish loading (#645); `docs/js/puzzlink_import.js` wraps puzzlink's decode so a failed import keeps the board (#18).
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
  Upstream's own phone support is left as it is. The one exception is routing: a phone-sized screen is checked to stay on
  `index.html` rather than forward to `solve.html` (`live/solve-forward.live.mjs`, spec #373).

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
  when it needs prose, and `package.json`'s `standard.globals` when it defines a global); a new `docs/js/` script changes `docs/index.html` and
  `docs/solve.html`; a change to `docs/index.html`, `docs/js/solve_forward.js`, `docs/js/settings_store.js` or `live/build-solve.mjs` changes `docs/solve.html` and `docs/edit.html` (so does one to `docs/js/dev_storage.js`). The directive finds `index.html` and
  `solve.html` only for a script that already exists.

## Coding standards

Before you write or review code: read `CODING_STANDARDS.md`.

## End-to-end seam

- **Seam**: `npm run lint && npm test && npm run test:live:changed`. Run it and the Narrowed command under `job-run --memory 4G --name seam-penpa-$$ --await-memory 1800 --`: the default 4G cap, which counts the
  Playwright browsers, killed it while `gallery.live.mjs` leaked contexts (#813, fixed by #833). The full live set peaked at 3382M under `job-run` on 2026-12-19 (#849), and at 2625M once `answer-label.live.mjs` closed its pages as it went (#861, `research/live-memory-peaks-2026-12.md`), so 4G is that plus about 50%, rounded up (it now equals `job-run`'s default, and stays spelled out so the cap does not move with the default); 8 files at once peaked at 4578M and 6 at 3849M, over it (`research/live-file-seconds-2026-12.md`, #879); a launch that does not fit the free memory waits instead of being refused. `npm run lint` (`live/lint.mjs`, #396) runs StandardJS and shellcheck
  over the `merge=ours` files, its scope read from git; before you change it, read its header. `npm test` runs the Node checks under
  `test/` and, once in headless Chromium (Playwright) over `file://`, upstream's puzz.link import snapshots (`test/snapshots.test.mjs`);
  a missing or changed snapshot, or a snapshot file with no puzzle in the list, fails it, and nothing writes one.
  `npm run test:live` is every `live/**/*.live.mjs` file (`node:test` + Playwright); `npm run test:live:changed` runs the ones the change
  since `origin/dev`'s merge base needs. The selection is `live/run-live.mjs`'s, and its header says how. Four rules of it (and one exception, the UI fuzz's test):
  a change to an input of the engine side runs the full set, but `live/fuzz.live.mjs` only when a changed file is one of the
  fuzz's inputs (`class_p.js` and `solve_forward.js`, the fuzz and what it imports, the recordings, the harness); any other
  change with a path off the skip list outside `live/` and `test/` runs every live file but the engine side's; a change made
  only of skip-list paths outside `live/` and `test/` runs every live file but the safety net's; a change made only of
  `live/` and `test/` files and skip-list paths runs each changed live test file and every live file that imports a changed
  module, directly or through others, plus every live file but the safety net's when a `docs/ui/` path is in it (its `.md`,
  `research/` and `adr/` paths add nothing, and none at all runs when nothing is picked). The UI fuzz's own test,
  `live/ui-fuzz.live.mjs`, is in none of those sets but the full one (no change, a failed detection, or a changed input of the fuzz) unless a changed path is under `live/ui-fuzz/`, is `live/plants.mjs`, or is
  the file itself, so a `docs/ui/` change does not run it; the nightly's full set does (Chris, 2026-12-20, #880). No change, or a detection that
  fails, runs the full set, and it prints which set it chose and why. In both commands, a page error or `console.error` on a page `openPenpa` or `openReloader` opened fails the test it
  happened in (`useBrowser`), the network is stubbed, and waits use `settle` or `settleTo`, never a sleep.
  Both cap node at `--test-concurrency=5` (`live/run-live.mjs` holds the live files' flags), so at most 5 test files run at once on
  the shared box, and start the files longest first from `live/file-seconds.json`, a file with no entry first (#879). CI (`CI` set) keeps 4 on
  its 4-core runners. The measured full set: 1324 s at 4, 1098 s at 6, 1039 s at 8, with peaks 2650M, 3849M and 4578M; 5 is the most that fits the seam's 4G (3138M, 1236 s
  of live files)
  (`research/live-file-seconds-2026-12.md`); refresh the file's times from a full run after a change that moves a live file's time a lot.
- **Screenshot scripts** reach a Web Awesome dialog through `live/page.mjs`'s helpers: `openSettings`, `showSection`,
  `showSectionOf`, `flipSwitch`, `waInput`, `footerButton`. An open `wa-dialog` host reads as hidden, so wait on its
  `dialog` role.
- **Narrowed**: `job-run --memory 4G --name seam-penpa-$$ --await-memory 1800 -- node live/run-narrowed.mjs --changed origin/dev`: `npm run lint`, `npm test`, then the live files CI's `live` job would run for
  the change since that ref (`live/run-live.mjs`'s rule above); `--list` prints one suite per line. A detection that fails runs the full set and says why (#316).
- **Deploy**: `npm run check:live`
  - The post-deploy step after every merge drain or `/implement` makes, from a current checkout of `dev`
    (`live/check-live.mjs`, #810, #893). It fetches `origin/main` and `origin/dev` and builds what Pages should serve from
    them, so the checkout's own `docs/` is not compared; the passes over the pages are the checkout's code. On the root
    (`main`) and on `/dev/` (`dev`) it waits for GitHub Pages to serve, byte for byte, the built pages and the files they
    and their style sheets name, and dev's Redirect script, then reloads one Review page puzzle 60 times and opens every
    Review page puzzle in both themes. It exits 1 on any failure, naming the site.
- **CI**:
  - `.github/workflows/pages.yml` deploys both sites with GitHub Actions on every push to `main` or `dev` and by hand: it
    checks out both branches and runs `dev`'s `live/build-site.mjs` (#893).
  - `.github/workflows/ci.yml` runs `npm run lint` and `npm test` (job `unit`) and the live files spread over four runners (job `live`, `node live/run-live.mjs --part <k>/<n>`) on every PR and push to `dev`, behind job `test`, which fails unless both passed; a PR runs the live files its change needs, by the rule above, and a push the full set. It also runs the expected-file gate on every PR (job `expected-files`, below).
  - `.github/workflows/nightly.yml` runs CI's jobs on `dev` every night with the full set and files one issue on a failure, or comments on the open one (#268).
  - `.github/workflows/ui-corpus.yml` replays every recording on the UI driver nightly (#80). A red night, or one that compared no recording, files one `bug` + `needs-info` issue titled `UI corpus failed` naming the differing recordings, or comments on the open one; a green night comments on it; the nightly seam files the same issue when the corpus's last scheduled run is over 36 hours old (#324).
  - `.github/workflows/ui-fuzz-nightly.yml` runs `npm run fuzz:ui:nightly` (`live/ui-fuzz/nightly.mjs`) for 30 minutes on a fresh seed each night, and files one `bug` + `needs-info` issue per new failure title or comments on the open one (#234); its manual dispatch has a `dry_run` input that prints the issues instead.
  - `.github/scripts/require-checks.sh` makes both jobs required on `dev` and strict (#221: a PR must contain the current dev, else GitHub reports it BEHIND), with the admin role able to bypass.
- **Expected-file changes** (#33): a ticket whose fix changes a recording's expected file lists each recording before the
  fix, under a `## Expected changes` heading, one bullet per id: a backticked id, a colon, the change in words. The
  controller approves only those ids, with the approve command (`npm run recordings:approve -- <id> ...`, no "update
  all"), which prints each file's change in plain words before it writes; every other change goes to Chris. CI's `expected-files` job fails a PR that changes an expected file no ticket it
  closes listed before the fix started (the earliest author date of the PR's commits), passes a new recording, and posts
  each change in plain words as a PR comment. A ticket edit starts no run: re-run the job after one. Workers in
  `.claude/worktrees/` are denied writes to `live/recordings/**` and the approve command
  (`.claude/hooks/deny-recording-writes.mjs`).
- **Blind to**: phones and tablets, and anything `TESTING.md`'s links exercise that no test opens. Upstream's in-browser
  Mocha page stays as `npm run test:browser`; it is not part of the seam. Nor is `npm run time:solve` (`live/time-solve.mjs`, #397: four solve-page timings, the baseline `perf-baseline.json`), run by hand. Nor is `npm run measure` (`live/measure.mjs`,
  #32), which replays the whole corpus with JS coverage on and hunts every plant. It is run by hand, and nothing
  enforces when; its last tables are in `research/safety-net-measure-2026-11.md`. Nor is `npm run measure:selection -- run|report` (`live/measure-selection.mjs`, #864): one run of every live file but the engine side's with JS coverage on, and a report of what a per-script or per-function selection would have saved on the last merged PRs; run by hand, its note is `research/live-selection-savings-2026-12.md`. Nor is `npm run fuzz:ui -- [--seed <n>] [--minutes <m>]
  [--puzzle <name>] [--max-steps <n>] [--path <printed path>] [--focus <area> ...]` (`live/ui-fuzz/run.mjs`, #195): random fast-check action
  lists on `solve.html`, 2 minutes by default, `--focus` drawing one area's actions more often, a crash or broken rule shrunk and printed
  with the command that replays it (naming its puzzle), and a run that checked no list printed as "gave no verdict" with exit 1.
- **Playwright** is an approved dev dependency (Chris, 2026-11-09).
- **fast-check** is an approved dev dependency, for the solve.html UI fuzz (#195) (Chris, 2026-11-16).
- **standard** is an approved dev dependency, for the lint (#396) (Chris, 2026-11-23). **shellcheck** is the system's, on PATH
  (`sudo apt-get install shellcheck`; GitHub's ubuntu runners ship it): a tool a check needs is installed, never downloaded
  while the check runs (Chris, 2026-11-24, #416).
- **axe-core** is an approved dev dependency, for the solve page's WCAG AA contrast check (Chris, 2026-11-22).
- **pngjs** is an approved dev dependency, to read a screenshot's pixels in the live tests (Chris, 2026-12-07).
- **CI runs on GitHub Actions here**, an exception to the local-CI rule: the repo is public, so Actions minutes are free, and
  Chris's reason on 2026-11-09 was that the nightly upstream merge (#3, deleted by #815) must run unattended.
- **The test plan** is `research/fork-audit-2026-11.md` § Test plan: each audit bug gets a red test, marked `todo` with its
  ticket until the fix lands.
