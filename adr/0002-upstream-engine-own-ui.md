# Upstream's engine, the fork's own UI

The fork keeps Penpa+'s **Engine** and has a UI of its own, whose pages reach the Engine only through the **Bridge**. It replaces ADR 0001, the plan for the split, now that the split is done (map #9).

Status: accepted (ruled by Chris 2026-11-09; the split charted 2026-11-14; links and `index.html` 2026-12-23, #88; the phone page 2026-12-26, #1131).

The audit (`research/fork-audit-2026-11.md`) put most of Penpa+'s bugs in its UI files, which also held nearly all the page code. Nothing goes back upstream (Chris, 2026-11-13), so the fork need not keep its UI mergeable.

## The split as built

- **`docs/js/class_p.js` is ours and holds the Engine alone,** with one `class_p_*.js` beside it for each topic of `Puzzle`'s methods (#1303). The lint fails a line of any of them that touches the page. Upstream's changes to `class_p.js` are ported by hand or dropped.
- **The Bridge is the one way in** (one `engine` object: `docs/js/engine_bridge.js`, start-up, and a `docs/js/engine_bridge_*.js` for each topic, each adding its own calls through `engine_calls.js`, which throws on a name added twice). The Bridge is one interface in several files (Chris, 2026-12-29). `test/ui-boundary.test.mjs` fails a UI file that reaches past it. It began as an interim layer over Penpa+'s hidden controls; the split removed those controls and kept its calls.
- **Any other upstream file is owned only when owning it makes more sense than patching it** (Chris, 2026-11-14). The rest keep merging, by hand (`.agents/upstream-merge.md`; Chris, 2026-12-15, #815).
- **One UI on the Engine.** The fork serves no page of Penpa+'s: `index.html` only forwards.

## Links (Chris, 2026-12-23)

- Every upstream link opens and works on the fork.
- The fork's own links are its own: they may name its pages and carry state only the fork reads.
- The Penpa+ button's link is the one the fork promises upstream opens: the same puzzle and the solver's entries, with the fork's extras allowed to drop.

## Phones (Chris, 2026-12-26)

- The phone UI is a page of its own, `docs/phone.html`, built from the same template, with none of the desktop's layout. What both pages need is in a file both load, never copied, but for the theme choices, which the phone words shorter.
- Which phones are sent there, with a solve link or with no puzzle (#1333), is Chris's call, one system at a time (#1143). Tablets, and a phone's edit and replay links, go to upstream's site; the replay links the fork writes name that site.

## Considered options

- **A keyboard layer and a mode indicator over upstream's UI**: merges cleanly, but leaves the layout, dialogs, dark theme and board size as upstream has them.
- **A new UI over upstream's hidden controls**: we did this first, to ship sooner (Chris, 2026-11-13), and dropped it, because every upstream UI change had to be checked against the hidden controls.
- **Overriding `class_p.js`'s UI methods from our own files while it kept merging**: rejected (Chris, 2026-11-14).
- **Cutting `class_p.js` into engine files and UI files**: the plan at first, dropped for changing it in place and deleting its UI code (Chris, 2026-12-23, #88).
- **Never merging upstream again**: simplest, but its new puzz.link genres and grid fixes would stop arriving.
- **Holding every link to upstream's format**: rules out any puzzle content only the fork has, for good.
- **Keeping `index.html` as a page**, on the split engine or on a frozen copy of the old one: two UIs, or two engines, to serve.
- **Restyling the desktop page for phones**: the prototype (#1114) did, and showed empty desktop cards for seconds first.

## Consequences

- An upstream fix to a file we own does not arrive by itself, and git shows no conflict where our side is kept.
- Phones not sent to our page, tablets and replay links depend on upstream's site staying up.
- Progress saved on the fork's old `index.html` stayed behind.
