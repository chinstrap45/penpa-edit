# Line or edge: how a finger's drag is told apart (2026-12-30)

Why Draw on the Phone page often draws the wrong one, and what SudokuPad does.

## SudokuPad's rule

Read 2026-12-30 from `https://sudokupad.app/tool-pen.js` as served (`handleDragMove`, `getCenterEdgeLine`, `lineReset`). Not run.

- Nothing is decided until the pointer is 0.7 of a cell from where it went down (0.7 × √2 for a diagonal).
- Then two readings are scored: from the nearest cell centre to one of its eight neighbours, and from the nearest grid corner to one of its
  eight. A reading's score is the mean of the squared distances from the start to its first point and from the pointer to its second. The
  lower score wins, so neither kind is favoured.
- The kind then holds for the drag. While the path has at most one point, going back within 0.7 of the start clears it.
- Each later segment is measured from the last point of the path, again by 0.7 of a cell. Going back to the point before takes the last
  segment away.
- The path is a preview until the pointer lifts, and only then is it stored.
- A select on the panel has Center & Edge, Center Only and Edge Only; the last two fix the kind before the drag.

## Ours before the change

The start alone decides: an edge when it is over a quarter of a cell from the centre on both axes (`is_nearest_a_corner`), which is a quarter of the cell's area.

## Simulated error

Straight drags of 3 cells, 200,000 each, aimed at a centre or a corner. The finger's error is **assumed**, not measured: 1.5 mm standard
deviation on each axis at both ends, correlated 0.4, and 0.5 mm low; cells on a phone 65 mm wide. It counts no preview and no second try.

| Grid | Line drawn as edge: ours, SudokuPad's | Edge drawn as line: ours, SudokuPad's |
|---|---|---|
| 6 wide | 1%, 6% | 15%, 6% |
| 9 wide | 6%, 21% | 43%, 21% |
| 10 wide | 8%, 26% | 50%, 26% |
| 15 wide | 20%, 44% | 70%, 44% |

No rule tried (nearer point at the start, sideways place alone, the whole drag judged at its end) got under 16% each way at 10 wide, so a guess
needs a preview, a way to take it back and a way to fix the kind.
