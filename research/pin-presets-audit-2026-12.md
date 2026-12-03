# Audit of the built-in pin presets (2026-12-02)

Chris, 2026-12-02: "a lot of them dont really make sense", "I find a lot of overlap when I try to load them", and the rule
"if a set has linex it does not also need normal line". This reads `BUILT_IN` in `docs/ui/pin-presets.js` at d2688805.

## Method

Each tool was used on a blank square solve board on `solve.html` (click, drag, a digit), and what it stored in `pu.pu_a` was read
back. The missing tools per grid come from `engine.listTools()` on the links in `live/recordings/grid/`. Which tools a genre's
solver wants is a judgement, not a measurement.

## What overlaps

28 presets hold 25 different sets. Identical: Kakuro and Skyscrapers; Heyawake and LITS; Tapa and Kurotto.

Tools that store the same thing with their default style, so a set needs only one:

| Stored | Tools |
|---|---|
| line through cell centres, `line` 3 | `line/1`, `combi/linex`, `combi/linedir`, `combi/yajilin`, `combi/lineox`, `combi/hashi` |
| × between two cells, `line` 98 | `line/4`, and a right click of `combi/linex`, `combi/linedir`, `combi/yajilin` |
| grid line, `lineE` 3 | `lineE/1`, `combi/edgex`, `combi/edgexoi` |
| × on a grid line, `lineE` 98 | `lineE/4`, and a right click of `combi/edgex`, `combi/edgexoi` |
| dark grey cell, `surface` 1 | `surface/` on its first colour, `combi/blpo`, `combi/yajilin` |
| a digit, `number` type "1" | `number/1` (green, 2), `sudoku/1` (dark blue, 9); the answer check in `make_solution` accepts both colours |

`combi/linex` is on every grid type in those recordings (square presets were tried on a square board). `combi/linedir`,
`combi/battleship` and `sudoku/2` are missing on hex, triangle, pyramid and truncated-square grids.

## What is wrong in a preset

- **Hotaru beam**: `line/1` and `line/4` are both inside `combi/linedir`.
- **Anglers**, **Paths with walls**: `line/1` + `line/4` is `combi/linex`.
- **Yajilin**: `line/4` is inside `combi/yajilin`.
- **Masyu**: `combi/linex` and `combi/lineox` draw the same line.
- **Slitherlink**: `combi/edgex` is inside `combi/edgexoi`, which also colours cells, but for its right drag over edges.
- **Fillomino**, **Pentominous**: `lineE/1` + `lineE/4` is `combi/edgex`.
- **Statue park**: `symbol/square_L` is a stamp; the shape is shaded, and the check counts `square_LL`, never `square_L`.
- **Kakuro**, **Skyscrapers**: small number and candidates are two ways to take the same note.
- **Minesweeper**, **Anglers**, **Darts**: `number/1` writes numbers, which are the puzzle's clues.
- **Sun and moon**, **Pencils**, **Darts**: a click stamps only the first picture; the others need a digit key. These genres were
  seeded from names commented out in Penpa+'s own list (`docs/js/constraints.js`).
- **Missing**: Yin-Yang, which has a tool of its own (`combi/blwh`).

## The new list (Chris, 2026-12-02: yes)

Chris took all three recommendations: genres share rows, Sun and moon and Darts go, and Slitherlink is `combi/edgexoi` alone.

Rule: no tool in a set is covered by another tool in it, and no two sets are equal. Genres solved with the same tools share one row
that names them, and typing any of the names finds it. It replaces one row per genre (#159). 28 rows become 14.

| Group | Row | Tools |
|---|---|---|
| Number placement | Sudoku, Kakuro, Skyscrapers | `sudoku/1`, `sudoku/2`, `sudoku/3`, `surface/` |
| Number placement | Sudoku with lines and marks | the same and `combi/linex` |
| Loops and paths | Masyu, Anglers, Hotaru beam, Pencils, Paths with walls | `combi/linex`, `surface/` |
| Loops and paths | Slitherlink | `combi/edgexoi` |
| Loops and paths | Yajilin | `combi/yajilin` |
| Loops and paths | Hashi | `combi/hashi` |
| Shading | Nurikabe, Heyawake, LITS, Tapa, Kurotto, Statue park, Nonogram | `combi/blpo`, `surface/` |
| Shading | Yin-Yang | `combi/blwh`, `surface/` |
| Regions | Fillomino, Pentominous | `number/1`, `number/7`, `combi/edgex`, `surface/` |
| Objects and placement | Star battle | `combi/star`, `surface/` |
| Objects and placement | Tents | `combi/tents`, `surface/` |
| Objects and placement | Battleships | `combi/battleship`, `surface/` |
| Objects and placement | Akari | `combi/akari`, `surface/` |
| Objects and placement | Minesweeper | `combi/mines`, `surface/` |

Dropped: Sun and moon, Darts.
