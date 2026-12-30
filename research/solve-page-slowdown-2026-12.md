# What slowed the solve page since 11-30 (#1281)

Measured 2026-12-29 on Chris's machine (WSL, 32 threads, headless Chromium through Playwright). This settles what
`research/redraw-fix-timing-2026-12.md` left open.

## Verdict

- **`mode_card_pick`** was slower: 50 ms at 11-30, about 90 ms on `dev`. One style rule caused it. With the fix
  it is 53–58 ms: close to 11-30, not equal to it (§ Timings).
- **`tab_step`** was slower: 7 ms at 11-30, 44 ms on `dev`. The same rule was about 10 ms of it. The rest, to 34 ms, is the
  tool cue (#957), a feature that stays.
- **`solve_page_usable`** was not slower, on a machine this quiet: 350–373 ms at 11-30, 340–375 ms on `dev`.
- **`type_digit`** did not change.

## Timings

`node live/time-solve.mjs`, 9 runs a round, four rounds each, alternated with the order reversed every other round. The one-minute
load was 6.3 to 9.7 over the whole run. The ms of each round's median:

| Step | 11-30 (`41f6b808`) | `dev` (`26c7b3c2`) | `dev` + fix | `dev` + fix, no cue |
|---|---|---|---|---|
| `solve_page_usable` | 350 362 359 373 | 361 365 340 375 | 326 327 333 381 | 329 339 347 372 |
| `type_digit` | 15 16 16 16 | 18 15 14 17 | 15 16 16 18 | 16 16 15 18 |
| `tab_step` | 7 7 7 8 | 45 44 42 44 | 32 33 34 35 | 9 29 8 9 |
| `mode_card_pick` | 51 50 50 50 | 88 91 91 84 | 53 53 53 58 | 52 52 51 74 |

The spread of the single runs, 36 for each build (ms):

| Step | 11-30 | `dev` | `dev` + fix | `dev` + fix, no cue |
|---|---|---|---|---|
| `tab_step` | 30 at 6–9, 6 at 26–30 | 2 at 14, 34 at 38–52 | 7 at 10–14, 29 at 31–60 | 22 at 5–11, 14 at 27–41 |
| `mode_card_pick` | 33 at 44–56, 3 at 72–84 | 10 at 41–52, 26 at 84–106 | 22 at 44–60, 14 at 67–82 | 24 at 43–54, 12 at 68–93 |

Both steps have two groups because the script asks the page for its tool after the press: the answer comes back at once, or only
after the frame in which the page redraws for the new tool. So these two numbers also hold which side of that frame the question fell on.
The fix's group at 67–82 ms is the one that waited. A trace of the pick shows less work than at 11-30: the
frame after the click runs 13–17 ms of our code, against 23–48 ms (three traces each). **Open**: why the question now misses the gap
more often, 14 runs of 36 against 3. It is not the cue, without which it is 12.

## The cause: a `:has()` on `body`

`docs/ui/desk.css` hid the loading screen on the paste page with `body:has(> .ui-paste-page) .boot`. It came with the loading screen on
2026-12-03 (`5c2f85b4`, #650), found by bisecting the 11-30 commit to `81382f2b` on the time one added and removed node takes in the
Mode card: 1.2–1.5 ms before it, 7–9 ms from it on, at a high load.

With it, one node added to any card restyled 561 elements. It needed a partner, a `wa-select` rule ending in `::slotted(*)`;
`research/web-awesome-speed-2026-12.md` § 2 says why the two together cost the whole page. A tool pick
adds and measures nodes several times (the cards, the Recent chips, the height probes), and paid it each time.

The fix asks the loading screen instead of the body: `.boot:has(~ .ui-paste-page)`. It hides the same thing at the same time. Style
work per step, median of 7 (ms, load about 20, so read it across only):

| Step | 11-30 | `dev` | `dev` + fix |
|---|---|---|---|
| Tab | 17 | 35 | 19 |
| Pick from the Mode card | 26 | 54 | 19 |

`live/solve-page.live.mjs` holds it: one added node may restyle fewer than 200 elements.

## Left alone

- **The tool cue** (#957, `82b4d672`): naming the tool above the grid takes about 8 ms of the key press, 4–5 of them reading the
  canvas to find where the grid's ink starts. With the cue taken out, `tab_step` is back at 8–9 ms in three of four rounds.
  A possible later saving, not tried: keep the ink's top between two presses that draw nothing new, so the canvas is read once.
- **Web Awesome's rule**: the vendored library is not patched (the controller's ruling on #1281).
- **The board's fit at opening** draws the board at up to three sizes, twice on a first visit, at 12 ms or so a draw in a profile. 11-30
  did the same, so it is not a slowdown.

## `perf-baseline.json`

From `dev` at `0030a134` with the fix: each step's median of three rounds at load 5.0 to 5.3. Its `mode_card_pick`, 62 ms, is between the
two groups above; the three rounds read 51, 62 and 67.
