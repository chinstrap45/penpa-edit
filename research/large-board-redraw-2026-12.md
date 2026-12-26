# Redrawing only what changed on a large board (#987)

2026-12-23. Asked: can a change repaint part of the board instead of all of it? Yes, by a throwaway prototype run in the page
on made-up square boards. No `draw_*` function was changed.

## The method

1. Keep a snapshot of what was last drawn: every layer of `pu_q`, `pu_a` and their `_col` twins, `frame`, the selection, the
   cursor and the conflict cells, plus a signature of what affects the whole picture (mode, canvas size, cell size, rotation,
   the drawing settings).
2. At the next redraw, compare. A changed signature, or changed text long enough to run out of its cell, draws the whole board.
3. Each changed point gives a rectangle of 3 by 3 cells, on whole device pixels. Rectangles that touch are merged.
4. Each keyed layer is swapped for a copy holding only the entries within 2 cells of a rectangle. Layers kept as lists
   (thermometers, arrows, polygons) stay whole, because their colours are matched by position.
5. Clip to each rectangle and run the ordinary draw, then put the layers back.

Undo, redo and loading need nothing of their own, since the comparison finds whatever they changed.

## Time for one change

Every cell filled, some shaded, with lines, circles and thermometers. Headless Chromium, which draws without a graphics card,
on a busy machine. Medians, including the pixels being painted, without the answer check.

| Board | Whole board | One digit, shade, symbol, line or thermometer | Two far-apart cells |
| --- | --- | --- | --- |
| 40x40 | 23 ms | 4 to 5 ms | 8 ms |
| 60x60 | 50 ms | 6 to 9 ms | 12 ms |
| 100x100 | 139 ms | 17 to 22 ms | 22 ms |

- Painting the patch takes under 1 ms. The rest is comparing (1.5 ms at 60x60) and making the layer copies (about 5 ms).
- Each rectangle walks the layers again, so 50 scattered changes at once took 318 ms at 60x60: past a few rectangles, draw the
  whole board.
- Of a whole 60x60 redraw, about 29 ms of 50 is the drawing code itself, before any pixel is painted.

## Does it look the same?

Compared pixel by pixel with a whole redraw, for direct changes on all three sizes and, at 15x15, for digits, undo, redo,
delete, shading, selection and conflict marks through the engine. Nothing was missing or left behind. About 100 pixels of
several million differed per change: the smoothing of curves and lines that cross a patch's edge. Most were off by under 9
steps of 255, and single pixels by up to 87.

Two mistakes worth not repeating: one rectangle around two far-apart cells shows blank cells between them unless the copies
cover it all, and a clip made of many small pieces changes the smoothing on about 20 times as many pixels.

## Not tested

A real browser with a graphics card. Grid types other than square, sudoku and kakuro are drawn whole.

## As built (#987, 2026-12-25)

`docs/js/patch_redraw.js`. Headless Chromium without a graphics card, a filled square board (digits, some shading, circles,
lines, thermometers), medians of 15 redraws including a one-pixel read, without the answer check, on a busy machine (load
average about 19 of 32 cores). The size limit was lifted for the measurement. Cells are 38 px, but 20 px on the 100x100 board,
so that row does not compare with the others.

| Board | Whole board | One digit | Two far-apart digits | Nothing changed |
| --- | --- | --- | --- | --- |
| 10x10 | 2.8 ms | 0.8 ms | 1.4 ms | 0.2 ms |
| 15x15 | 4.9 ms | 1.5 ms | 1.8 ms | 0.3 ms |
| 20x20 | 12 ms | 2.2 ms | 2.1 ms | 0.3 ms |
| 25x25 | 20 ms | 2.7 ms | 3.8 ms | 0.6 ms |
| 30x30 | 28 ms | 3.1 ms | 3.4 ms | 0.9 ms |
| 40x40 | 48 ms | 5.3 ms | 5.5 ms | 1.5 ms |
| 60x60 | 105 ms | 9.3 ms | 9.3 ms | 3.2 ms |
| 100x100 | 159 ms | 30 ms | 33 ms | 13 ms |

- **The limit stays at 400 cells.** Patches are quicker from the smallest board, but a whole redraw of 400 cells fits in one
  frame, so there is nothing to see below it, and ordinary puzzles keep the exact picture.
- **Reach:** `darts` draws circles up to 4.5 cells from its point, and `sudokuetc` and `sudokumore` frames several cells.
  A `darts` spoke grows with the
  digit typed, so its reach does too. Every other shape stays within one cell; `live/patch-redraw-sweep.live.mjs` (nightly)
  measures each shape and value.
- **The answer check's colouring** lists a digit for every cell of its row and column. Comparing all of them made a
  conflict cover the board, so only cells holding a solver's mark are compared.
- **Smoothing:** long diagonal lines crossing a patch moved the most pixels, 1,060 by up to 29 steps of 255 in Chromium.
- **Canvas state:** a patch skips earlier strokes, so a `draw_*` that leaves a setting unset inherits another one there. The
  free-line preview inherited its line cap and now sets it.
- **Firefox:** the comparisons pass. Run by hand, since CI installs no Firefox.
- Only square, sudoku and kakuro grids are patched.

