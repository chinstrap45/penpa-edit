# Libraries outside Web Awesome that could make the site faster, sturdier or more useful (2026-12-26)

Asked by Chris. Web Awesome's own components are in `web-awesome-component-audit-2026-12.md`. Item 3 is adopted (#1282); nothing else here is.

## Worth a look

1. **A puzzle solver on the Setter page** (does it have an answer, is it the only one).
   [Noqx](https://github.com/T0nyX1ang/noqx/) is built on Penpa+'s own editor, claims 180+ puzzle types, runs wholly in the
   browser (clingo as WebAssembly, rules in Python through PyScript), and is Apache 2.0 or GPL 3.0, our choice. The
   alternative is [cspuz_core](https://github.com/semiexp/cspuz_core) (Rust and C++ as WebAssembly), the engine behind
   puzz.link solvers; GitHub shows its license as "Other", so read it first.
   Not checked: download size, speed on real boards, how much code reads our board into it.
   Related ruling: #824 (closed, `.out-of-scope/personal-tool-hooks.md`) refused a hook to solvers on Chris's own machine and
   sent solver checks to grid-hunts or a userscript. An in-page solver is a different thing, but needs a fresh ruling.
2. **Firefox in the nightly run.** No new library: Playwright, already installed, drives it. CI runs Chromium only;
   `live/patch-redraw.mjs` can run in Firefox by hand.
3. **esbuild at deploy**, stripping comments and spaces. Trial with 0.25.12 (`--minify-whitespace --minify-syntax`, names kept)
   on the scripts `docs/solve.html` names: 582 KB gzipped to 448 KB (23% less), each file gzipped alone. It helps a first
   visit on a slow connection; it does nothing for typing or drawing. Neither load time nor correct behaviour was tested.
   Adopted in #1282 with 0.28.2 and `--minify-whitespace` alone. First visits, median of 7 loads each, headless Chromium, local HTTP/2
   server with gzip, 1.6 Mbit/s and 150 ms (2026-12-29):

   | Page | Requests | Before | After |
   | --- | --- | --- | --- |
   | Solve | 74 | 640 KB, 4.18 s | 496 KB, 3.50 s |
   | Setter | 84 | 659 KB, 4.39 s | 511 KB, 3.67 s |
   | Phone | 72 | 511 KB, 3.28 s | 378 KB, 2.66 s |

   Size costs more than the number of requests: the stripped solve page takes 3.10 s with the bandwidth limit and no latency, 0.92 s with
   the latency and no bandwidth limit, and 0.46 s with neither.

## Not worth it

- **fflate or pako for `zlib.js`**: making the link was about 1.2 ms per save in all (`solve-session-slowdown-2026-12.md`).
- **idb-keyval for localForage**: localForage has had no push since July 2024 by one comparison, but it works, and the swap
  risks people's saved progress to drop about 9 KB.
- **A canvas library (Konva, Pixi)**: it means rewriting the engine's drawing code; #987 already draws only what changed.
- **Error reporting (Sentry-like)**: the ones found need a server to receive reports, and would send solvers' data off the page.
- **TypeScript as a checker of our JavaScript**: a trial of 7.0.2 on `docs/ui/` and eight of our `docs/js/` files gave 828 errors.
  814 were undeclared globals or unknown properties. None of the ones read looked like a real bug; not all were read.
  Reconsider with #819 (native modules), which removes most of the globals.

## Noqx against grid-hunts' solvers (2026-12-26)

Chris asked which performs better. **grid-hunts, by 12 to 59 times on five Fillomino boards, and over 300 times on the sixth.** Same
six made-up 9x9 boards (`caneff/grid-hunts`, `docs/research/2026-10-13-uniqueness-engine-timing/fixtures`); grid-hunts' PySAT
lazy-cut engine run natively with regions up to 20 cells, Noqx on its public site in headless Chromium. One run each, one
thread each, machine load 22 to 30. Seconds, solver only:

| Board | grid-hunts | Noqx, exact | Noqx, Fast Mode (its default) |
| --- | --- | --- | --- |
| seed03 | 0.07 | 0.98 | 0.52 |
| seed04 | 0.36 | 8.0 | 2.6 |
| seed04-drop1 (several answers) | 0.17 | 9.8 | 2.5 |
| seed08-drop1 (several answers) | 0.08 | not done at 26 | 0.78 |
| seed10 | 0.06 | 0.68 | 0.51 |
| shipped-gen | 0.06 | 1.02 | 0.54 |

- Verdicts agreed wherever both finished. On the boards with several answers Noqx looks for 10 and grid-hunts for 2.
- Fast Mode lets a region with no clue have at most 5 cells (`solver/fillomino.py`, `numberx(R, C, 1..5)`), so its "one
  answer" is not a proof.
- In the browser Noqx runs clingo with fixed options (`--trans-ext=dynamic --eq=1 --models=10`), one configuration for every
  puzzle type, and `app.js` sets no time limit there: a hard board runs until Reset.
- The gap mixes two things not separated here: the rules' encoding, and native code against WebAssembly.
- One built-in example each of Sudoku, Slitherlink, Heyawake, Yajilin, Masyu and Nurikabe took 0.5 to 1.2 s with the page's overhead.
- grid-hunts already has a bridge from a Penpa+ setting page to its solvers (`finders/penpa_bridge/`), today for U-Bahn only.
