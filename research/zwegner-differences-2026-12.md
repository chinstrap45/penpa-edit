# zwegner's Penpa+ copy: what solvers prefer over upstream (2026-12)

A solver told Chris (2026-12-06) they prefer Zach Wegner's copy (`zwegner.github.io/penpa-edit`, repo
`zwegner/penpa-edit`, a fork of `swaroopg92/penpa-edit`, last push 2026-01-26) for two things: "the B N thing", and
directed loop lines. Both read from zwegner's commits through `gh api`.

## B and N: mode shortcuts, not pin slots

Commit `8bc9f1dd` (2024-02-16), "add B and N shortcuts for line/edge modes, add P/Esc to pause/unpause". In
`docs/js/main.js` its `shortcutModeMap` switches the mode, with shortcuts on and Caps Lock off:

| Key | Mode |
|---|---|
| Z / X / C | Sudoku normal / corner / centre |
| V | Surface |
| B | Line (`line`) |
| N | Edge line (`lineE`) |
| M | Symbol |
| P | pause; Esc resumes |

The map works from Surface, Sudoku, Line, Edge line, Symbol and Composite modes. In `Puzzle.key_number` it also drops
lowercase `p`, `z`, `x`, `c`, `v`, `b`, `n` and `m` from the letters a cell takes while shortcuts are on.

Upstream has Z/X/C/V only, in the same function, and `key_number` still types lowercase b, n and m.

The fork's Z X C V jump to the solver's pins 1-4 (`docs/ui/pins.js`), and #716 adds B and N for pins 5 and 6 (Chris,
2026-12-06). A solver who pins Line and Edge line to slots 5 and 6 gets zwegner's B and N; a solver with no pins gets
nothing from them.

## Directed loop lines: right-drag draws line and arrows together

Commit `75fc4ca6` (2024-02-10), "Change right click + drag behavior in the linedir composite mode to draw a continuous
line + arrows in the same direction". In Composite > Line + direction marks (`combi/linedir`):

- zwegner: a right-drag through cell centres draws the line and puts an arrowhead on each edge it crosses, pointing the
  way of the drag, in one stroke; starting a right-drag on a segment that already has a line and an arrowhead the same
  way deletes them along the drag. The right-drag uses normal point detection, not `flex`, in this mode (`main.js`).
- upstream: left-drag draws the line; a right-drag from a cell toward one edge puts one arrowhead on
  that edge on mouse-up (`re_combi_linedir_up`). A directed loop takes a line stroke, then one right-drag per arrow.

Upstream merged zwegner's change and then reverted it: `ff6d2cb6` "reverted linedir original code" (Swaroop, 2025-05-06).
The commit gives no reason; Swaroop's merge comment on the PR that carried both commits does
(https://github.com/swaroopg92/penpa-edit/pull/184, "Pr 5 cosmetics", item 4): "Reverted to old LINEDIR composite mode
code. The new changes were not working on mobile. I liked the idea that right click and drag should do both line and
arrow. I retained the new functions but need to revisit later to implement this idea by ensuring it continues to work on
mobile." What failed on mobile is not stated; zwegner's move handler drops the old `mouse_click !== 2 && center` guard on
the line drag, which touch input also passes through. Not reproduced here. The revert left `re_combi_linedir_get_arrow_side` and `re_combi_linedir_make_arrow` in
`docs/js/class_p.js` unused by the move handler.

This fork has zwegner's right-drag since #717 (`re_combi_linedir_right_drag`), reached only while a right mouse button
is held (`mouse_click` 2), so touch keeps upstream's path (Chris, 2026-12-06). It keeps upstream's mouse-up arrowhead
for a right-drag that reaches no neighbouring cell, and leaves `main.js` alone: `flex` detection is normal detection
for this mode. Phones were not checked.
Since #768 a right-drag from an edge draws too: reaching a centre beside that edge starts the stroke on the cell across
it, and the edge's own step (× → arrowhead → arrowhead → empty) happens on the release of a press that started no stroke.
The mouse's right-drag therefore no longer paints or clears × along edges in this mode, and a frame edge only steps.

Not checked: what else zwegner's copy changes (its other commits since 2023 include Ctrl+A select all, clipboard on
cells, and outlined text).
