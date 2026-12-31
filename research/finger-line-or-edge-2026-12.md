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

## The rule as built (#1358)

The engine itself, driven by `test/finger-guess-rates.mjs` with the same assumed error, 20,000 drags of each kind, a guess left as it is. "Before"
is the same script on commit c51aef34.

| Grid | Line drawn as edge: before, built | Edge drawn as line: before, built |
|---|---|---|
| 6 wide | 0.6%, 4.7% | 15.0%, 4.7% |
| 9 wide | 5.8%, 19.2% | 42.4%, 19.4% |
| 10 wide | 8.6%, 24.3% | 49.6%, 24.7% |

Lines are taken for edges more often than before: the rule favours neither kind. With the Drag key on Lines or Edges nothing is guessed.
This rule was replaced by the next section's.

## The whole drag, and the kind drawn last (#1362)

At each move the finger's whole way so far is compared with the path through cells and with the one along grid lines, each built by the rule
above, and the drag is drawn anew when the other kind fits better by a margin (`pen_misfit`, `pen_judge` in `docs/js/class_p_pen.js`, whose
constants are the strengths). The engine driven by the same script with the same assumed error, 20,000 drags of 3 cells of each kind, no drag
taken back. "Before" is #1358's rule, which had no lean, so its rate is the same after any drag. "After an Undo" is after an Undo of a drag of the
other kind, as when a wrong guess is drawn again.

| Grid | Before | No drag before | After the same kind | After the other kind | After an Undo |
|---|---|---|---|---|---|
| 6 wide, line drawn as edge | 4.7% | 1.4% | 0.2% | 7.3% | 0.2% |
| 6 wide, edge drawn as line | 4.7% | 1.3% | 0.2% | 7.0% | 0.2% |
| 9 wide, line drawn as edge | 19.2% | 12.9% | 3.8% | 31.9% | 3.8% |
| 9 wide, edge drawn as line | 19.4% | 12.9% | 3.8% | 31.8% | 3.8% |
| 10 wide, line drawn as edge | 24.3% | 18.6% | 6.4% | 40.1% | 6.4% |
| 10 wide, edge drawn as line | 24.7% | 18.5% | 6.3% | 40.0% | 6.3% |

What the choice of the strengths showed, on the same drags at 9 wide with no lean:

- **Where the finger is along its path** is the one part that swings as it moves: half way between two cells it is at a corner's place. Counted
  as much as the rest it gives 11.5% wrong, and 26% of the drags turn twice or more on the way. Counted 0.3 as much, 12.9% and 7%. Not counted,
  13.4% and 1%. It counts 0.3.
- **A margin wide enough that hardly any steady drag turns twice** (0.09 with that weight) gives 13.5% wrong, over the 13% asked for. So the
  margin is 0.03 for a drag's first three turns and that wide after them, wider with each turn. A close call can still turn a few times: over
  eight cells, the straight drags tried in a test turned five times at most, and without the wider margin 16.
- **The way between the ends** adds nothing on these drags, which are straight, and is there for the ones that bend or begin wrong. Its
  weight grows with the way: a drag that begins at a corner and goes on through the middles of cells is a line after about 3 to 4 cells,
  and after 4 to 5 when the lean is to edges.
- **The lean** of 0.27 takes 9 points off the wrong guesses after the same kind and puts 19 on those after the other kind.

## The two apps side by side

Measured 2026-12-30 in headless Chromium at 412x768 with touch events: SudokuPad 0.621.1 itself (`tool-pen.js?v=0.621.1`, from the
`sudokupad-scripts` recording) on Center & Edge, and our Phone page at 02563fc8 on Both. Blank grids, the same seeded drags of 3 cells for both
apps, 300 aimed at each kind per grid, 12 moves a drag, the error assumed above at 160 dp an inch. No drag was taken back. With no error, 24 of 24 of each kind
were right in both apps at every size. With 300 drags a rate is good to about 5 points either way.

| Grid | Cell: SudokuPad, ours | Line drawn as edge: SudokuPad, ours | Edge drawn as line: SudokuPad, ours |
|---|---|---|---|
| 6 wide | 9.9 mm, 10.5 mm | 7%, 7% | 5%, 5% |
| 9 wide | 6.8 mm, 7.0 mm | 22%, 21% | 26%, 24% |
| 10 wide | 6.2 mm, 6.2 mm | 27%, 28% | 28%, 30% |

SudokuPad takes no touch within 500 ms of a mouse's event (`checkInput` in its `script.js`), so a test that clicks its pen button with a mouse
waits that long before the first touch.

## One real finger

Measured 2026-12-30 with `finger-test.html`: 20 drags by one person on one phone, page 443 px wide, ten targets on cells of 71 px (6 wide) and ten on
42 px (10 wide), some bent. mm at 160 px an inch. The raw drags are not in the repo.

- Start: 1.3 mm spread sideways and 1.1 mm up and down, against the 1.5 mm assumed. It lands 1.1 mm (6.8 px) low, against 0.5 mm assumed; the
  standard error of that is 1.6 px.
- The way is no straight line between two ends: it strays 1.7 to 6.7 mm off the target at its worst place. The end is 1.7 mm past the target on
  average, spread 3.4 mm.

Each drag was replayed through the engine of three commits, with `board-touch.js`'s steps. Wrong kind, of ten at each size:

| Rule | 6 wide | 10 wide |
|---|---|---|
| By the start alone (c51aef34) | 1 | 3 |
| Both ends, SudokuPad's (02563fc8) | 0 | 3 |
| Whole drag (87e26c5c), no lean | 0 | 2 |
| Whole drag, after the same kind | 0 | 1 |
| Whole drag, after the other kind | 0 | 3 |

Taking 5 to 7 px off for the low landing left one wrong of ten with no lean, none after the same kind and one or two after the other, and no new miss at 6 wide. At 8 px one
appeared there. The shift was tried on the drags it was measured from, and ten a size is few: a drag either way is 10 points.
