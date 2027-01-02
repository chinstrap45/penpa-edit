# Glossary

The words this repo uses for Penpa+ and our changes to it. Terms come from Penpa+'s own UI and source (`swaroopg92/penpa-edit`). An entry says what a thing is; sizes, formats and option lists are the code's.

## The project and the site

- **Penpa+**: the puzzle editor and solver at `https://swaroopg92.github.io/penpa-edit/`. Not "Penpa" alone, which names the older original.
- **Upstream**: `swaroopg92/penpa-edit`, the Penpa+ this repo forks.
- **The fork**: this repo, served at `https://chinstrap45.github.io/penpa-edit/`. How its pages name themselves is `CODING_STANDARDS.md` rule 23.
- **Owned file**: a file of the fork's own, or an upstream one it has taken over, marked `merge=ours`: the lint reads it, and a hand merge of upstream keeps our side where both sides changed it.
- **Prod**: the version of the fork's pages that solvers and setters get, at the site's root. It changes only on a **Promotion**.
- **Dev**: the version of the fork's pages with every landed change, under the site's `/dev/`.
- **Promotion**: moving **Prod** to exactly what **Dev** holds, on Chris's word.
- **Redirect script**: Penpa+ Redirect, `penpa-redirect.user.js` in `chinstrap45/sudokupad-scripts`, which sends Penpa+ links to the fork, except one marked as sent to upstream's site by the Penpa+ button.

## The engine

- **Engine**: Penpa+'s puzzle model, grid geometry, importers and checkers: the part of upstream the fork keeps. Not "core" or "backend".
- **Bridge**: the calls and events through which the fork's pages read and drive the **Engine** (`docs/js/engine_bridge*.js`, one `engine` object), and the only way they do. Not "engine API".
- **Solve mode**: Penpa+ opened from a puzzle link for solving (`pu.mmode === "solve"`). Edit mode is the setter's.
- **Mode**: one of Penpa+'s top-row input modes (Surface, Line, Number, Shape, Sudoku, ...).
- **Sub-mode**: the choice within a **Mode** (Number's Normal, Long, Candidates, ...).
- **Style**: the colour or look choice within a **Sub-mode**.
- **Tool**: a **Mode** with one of its **Sub-modes** and, where it has them, one of its **Styles**; what the solver picks and pins.
- **Version**: one of the drawings of a Shape, entered by its digit. A shape built from parts has one per part, and a digit switches its part on or off. The sizes and colours of a symbol are **Tools** of their own, not versions.
- **Draw on edges**: Penpa+'s option that lets a click land on a cell's edges and corners as well as its centre. Not "edge mode" or "border button".
- **Tab set**: the tools a link carries for its solver. Not the **Pins**, which it only seeds, nor the **Tab cycle**.
- **Header**: the first lines of a link's saved text, holding the grid settings, Title, Author, Source and Rules.

## What a page keeps

- **Settings store**: the one localStorage key that holds every setting of the fork's pages. A **setting** is a choice about the page, never **data** about a puzzle (progress, lists, drafts, placed pins, per-puzzle picks), which has keys of its own; the one exception is which **Saved puzzles** had their answer check ticked for them (Chris, 2026-12-23).
- **Solve progress**: what a solving page keeps in this browser of a solve, with its undo and redo history. Penpa+'s page never reads it.
- **Unsolved puzzles**: the list, on the **Paste page**, of the puzzles this browser holds **Solve progress** for and has not seen solved.
- **Recent puzzles**: the **Phone page**'s list of the puzzles this browser holds **Solve progress** for, the **Unsolved puzzles** and the ones it has seen solved. In the menu, and on the page with no puzzle.
- **Saved puzzles**: the Setter page's list of unfinished puzzles kept in this browser. The setter's counterpart of **Unsolved puzzles**.

## The solve page and the Setter page

- **Setter page**: `docs/edit.html`, the page for making puzzles, on the same **Desk** as the solve page. A Problem / Solution switch picks the **layer** drawings land in: Problem is what the solver is given, Solution is the answer.
- **Paste page**: what `solve.html` shows with no puzzle in its link: a box for a link, a sample puzzle and the way to set one, and the **Unsolved puzzles** under it.
- **Imported puzzle**: a puzzle the **Paste page** made from a puzz.link, pzv.jp or pzprxs link. It has no answer check, so it is never marked solved.
- **Review page**: `docs/gallery.html`: a list of representative puzzles, each opened in a frame at a size the reviewer picks, for going through the solve page and the Setter page by hand.
- **Desk**: the work area of the solve page and the Setter page, the whole window, holding the **Cards** in a side column, the Board and another side column.
- **Card**: one panel of the **Desk**: Board, Rules, Mouse, Pinned, Mode, Recent, the Setter page's Answer check, or an **Added card**.
- **Tool card**: Pinned, Mode or Recent, the side **Cards** that pick a **Tool**. A short column never cuts one under its content (Chris, 2026-12-05); only a drag of a **Resize bar** does, its own or one above it, and it then scrolls inside (Chris, 2026-12-29).
- **Reading card**: a side **Card** that is read (Rules, Mouse, Answer check, an **Added card**) and scrolls inside when its column is short of room.
- **Added card**: a side **Card** another script puts on the **Desk**, which knows nothing of what it shows.
- **Rules card**: the side **Card** headed by the puzzle's title and author, with the rules under them. It folds but never closes.
- **Answer check card**: the Setter page's **Card** that sets the answer check: which layers of the solution a solve is compared on. It says how many marks in a compared layer are still not compared, and can outline them on the board.
- **Fold**: shrinking a side **Card** to its title bar, and back. Not closing it.
- **Resize bar**: the strip dragged to change a side column's width or the height of one of its **Cards**, down to its title bar and about a row of its content. The right column's goes further than any window narrows it, to one pin per row (Chris, 2026-12-30).
- **Cards menu**: the menu that shows or hides each **Card** but the Board and Rules, and resets the layout.
- **View menu**: the menu in the Board card's header for how the board is shown, there when the header has no room for its buttons.
- **Actions**: the solve page's icon buttons at its top right for what is not used mid-solve, such as Restart and Save image. Those that do not fit are in its ⋯ menu. Not the UI fuzz's **Action**.
- **Footer**: the small grey line at the bottom left naming the fork and Penpa+'s copyright (#1148).
- **Welcome**: the dialog shown once on a first visit, with three things to try. Not "tour", the stepped walk it replaced.
- **Help sheet**: the dialog the ? button and the `?` key open: the tips the **Welcome** does not give, and every keyboard shortcut.
- **New grid**: the Setter page's dialog that starts a puzzle on a grid of a type and its options.
- **Share**: the Setter page's dialog for the puzzle's title, author, rules and solved message, and for copying its links.
- **Public names**: the `data-*` attributes through which a script outside penpa-edit reads the solve page and the Setter page, so renaming one breaks it. The list is in `live/public-names.live.mjs`'s header.

## Tools and pins

- **Pin**: a **Mode** and one of its **Sub-modes** the solver keeps at hand; its **Style** is the last one used on it.
- **Tab cycle**: Tab or Enter, Shift for backwards, or the wheel stepping through two or more **Pins**. Not the **Tab set**.
- **Keycap tab**: the strip in a **Pin's** colour at the start of its chip, holding the key that jumps to it. Not the Tab key.
- **Next pin slot**: the dashed outline after the **Pins** while a jump key is free: not a pin, and not clickable. With nothing pinned it spans the card and says how to pin.
- **Tool cue**: the short-lived box above the grid that names a pinned **Tool** on a change to it.
- **Keycap**: a key's name drawn as a key (`<kbd>`). Not the **Keycap tab**.
- **Mode family**: one of six groups of **Modes** by what they place and how (Value, Paint, Path, Stamp, Genre tool, Move), from `research/penpa-mode-key-map.md`.
- **Tool group**: one of the headings the Mode card and the **Tools page** file **Tools** under, by what the tool puts on the board. Not a **Mode family**, which groups whole modes.
- **Shape picker**: the Mode card's pictures of every **Version** of the current Shape, each with its digit.
- **Character picker**: the Mode card's way to enter any character with the Number tool.
- **Hold**: a held Shift or Ctrl lending Sudoku's Corner or Centre tool until the key comes up.
- **Trial**: the solve page's way to guess: Try marks the undo history, and Keep or Discard later keeps or undoes everything entered since. Trials nest; puzz.link calls it trial mode.
- **Stage**: one Try's mark in a **Trial**, ended by Keep, Discard, Restart, an undo by hand to before it or, on the **Phone page**, solving the puzzle.
- **Draw, Draw dashed**: the fork's own combined tools, on square grids: a drag draws a solid or a dashed line through cell centres, or, when it starts at a corner of the grid, edge lines along the grid lines (a finger's drag follows the **Drag rule**); a click steps the mark on a cell's centre, an edge or a corner; and the right button erases. They write Penpa+'s own lines, edges and symbols, and a link names Line x in their place.
- **Draw arrows**: the third of them: its drag draws a solid line with an arrowhead on each edge it crosses, pointing the way of the drag, and never diagonally or along the grid lines. A segment with an arrowhead on its edge is its own kind to all three, and a click on an edge also steps to the two arrowheads. The three are stored as `pen`, `pendash` and `penarrow`, and a search for "pen" finds them.

## Board coordinates

- **Board coordinates**: the labels on the board's columns and rows, outside the board, so a solver can name a place in chat. Their size is a percent of half a drawn cell, at most 64 px; on the **Phone page** it is 10 px, less where they would not fit, or 13 px beside a zoomed board. A grid with no square cells or rows to number gets map-style bands, letters across and numbers down; a band names a place, not a cell.
- **Blank ring**: the empty, unframed cells between a square grid's thick frame and the grid's edge, which the solve page crops, as deep as it is empty on all four sides, unless told not to.
- **Gutter band**: the plain strip under the **Board coordinates** where the board is scrolled under them.
- **Selection band**: the highlight behind the labels of the rows and columns the selection spans, or the last press in a tool that selects no cells.
- **Pick**: a viewer's own choice of the cell that is row 1, column 1, kept for that puzzle in this browser.
- **Link origin**: the row 1, column 1 a link carries. A viewer's own **Pick** wins over it.
- **Labelled range**: the rectangle of cells the viewer leaves numbered, so a notes area beside the grid gets no labels.
- **Corner name**: the text in the corner square where the top and left **Board coordinates** meet, naming the selected cells (`r3c5`).

## The Phone page

- **Phone page**: `docs/phone.html`, the solve page for a phone, with a layout of its own and no **Desk** or **Card**.
- **Phone Setter page**: `docs/phone-edit.html`, the **Setter page** for a phone: the **Phone page**'s board, **Keypad**, **Pins** and Tools page, with New grid, a **Problem / Solution switch** over the board, and a **Bar** of Undo, Redo, Edit, Tools and Puzzle. Edit, or a tap with the Cage, Arrow or Thermo tool, or a hold with a tool that picks no cells, puts the panel of the cage, arrow or thermometer in a cell where the **Keypad** stands, to change or delete it. **Outside**, beside the switch, puts the panel of the clues outside the grid there instead: it makes or takes away room on each side, and a tap then picks the nearest place outside the grid, which digits and eight arrows fill. It keeps the Setter page's own pins and **Saved puzzles**. The place a finger is about to mark is lit under it, and an **On edges** switch stands over the board for a tool that can mark edges. Nothing links to it yet.
- **Puzzle sheet**: the **Phone Setter page**'s **Sheet** for what is done with the puzzle as a whole.
- **Last puzzle**: the puzzle the **Phone page** last opened in this browser, opened again when its address has none and is not the **Phone front page**'s.
- **Phone front page**: `phone.html?home`, the **Phone page** with no puzzle: the box for a link, a sample puzzle, a link to Penpa+'s site and **Recent puzzles**, with no **Bar**. Where an Android phone lands from the site's root or `solve.html` with no puzzle in the address.
- **Bar**: the **Phone page**'s five places at the bottom of the screen: Undo, Redo, Try, Tools and Menu.
- **Keypad**: the twelve squares, three across, between the board and the **Bar**: digits, a Shape's **Versions**, a combined tool's **Marks** (and the **Drag key**), or a tool's colours and styles. The letters are smaller squares, seven across, and take the place of the **Pinned modes** too. A tool with none of these has the words of how to use it there.
- **Pinned modes**: the column beside the **Keypad**: the first eight **Pins**, then the **Tools just used**. A name for the code: the page itself says tools. The tool in use is always among them, in the last place when none is free, unless a held Shift or Ctrl lends it. A second tap on the one in use opens its colours, sizes and styles, and holding one offers Unpin, or Pin.
- **Tools just used**: the last tools used on this visit to the **Phone page** that are not **Pins**, in what the pins leave of one column of four places, one of a **Shape set**. Never saved with the pins.
- **Add tools**: the dashed square after them while nothing is pinned, which opens the presets on the **Tools page**.
- **Tools page**: what the **Bar**'s Tools opens over the board: a search, which lists pin presets too, the **Pins**, and every tool in its **Tool group**, a **Shape set** as one tile.
- **Shape set**: the Shapes that are one picture in several sizes (Circle) or colours (Bars), each still a tool and a **Pin** of its own. Its tile on the **Tools page** picks the one used last, and the others are behind the second tap on the mode.
- **Phone name**: a tool's one short name on the **Phone page**, the same everywhere there and no other tool's. The desktop pages show Penpa+'s name and the plain name instead.
- **Sheet**: a panel that rises over the bottom of the **Phone page**, such as Rules or Menu.
- **Mark**: one of the things a combined tool such as Stars places, each a key on the **Keypad**. The last key, **Combo**, reads "All in turn" and has repeated taps go through them instead, as Penpa+ does on touch.
- **Tap rule**: a finger's tap on the **Phone page** marks the nearest place the tool in use can mark: a cell, an edge or a corner. A mouse keeps Penpa+'s own areas (**Draw**, **Draw dashed** and **Draw arrows**, which are the fork's, have theirs).
- **Drag rule**: a finger's drag that draws a line draws it from the cell under the finger, wherever in the cell that is, or along grid lines from the nearest corner, and lays no **Mark**. **Draw** and **Draw dashed** draw either. They wait until the finger is 0.7 of a cell from where it landed (√2 as far on a diagonal), and from then until it lifts judge the drag anew at each move: the finger's whole way so far, with where it began and where it is, is compared with the path through cells and with the path along the grid lines that it would draw, and the nearer one is drawn. A drag turns into the other kind only when that is clearly nearer, and lifting changes nothing. A close call leans to the kind the last finger's drag that changed the board drew, or to the other kind when the very next thing was an Undo of that drag; a board no finger has drawn on has no lean. A first segment more than 60 degrees off the finger's way is not drawn, so a drag out over the frame draws nothing along it. Each later segment is drawn once the finger is 0.7 of a cell from the last point (√2 as far on a diagonal). Sliding back the way the finger came takes the last segment away, and back near the start the first, after which the drag begins again. The **Drag key** fixes the kind instead.
- **Drag key**: the **Keypad**'s key after the **Marks** of **Draw** and **Draw dashed**, one choice for both, which steps through Both, Lines (through cells alone) and Edges (along grid lines alone).
- **Finger test**: `docs/finger-test.html`, a page of its own that nothing links to: twenty lines and edges to trace on a phone, and how far off the finger was, to tune the **Drag rule** on.
- **Picking**: choosing many cells one by one on the **Phone page**, started by holding a cell, with an All button that picks every cell where the keys leave room for it, and ended by the check button beside the **Keypad**, an entry, an erase, another tool, Back, or taking out the last cell.
- **Number strip**: the strip along the **Phone page**'s board that holds the **Board coordinates** while the board is larger than its room.

## Tests

- **Safety net**: the recordings, tests and CI checks that hold the pages to what Penpa+ did before a change.
- **Recording**: one solve, or one setting session, kept for replay: a list of **Steps** a human reviewed once, with the expected states a tool generated. Not "trace" or "script".
- **Folder**: the first part of a **Recording**'s id, the directory it sits in under `live/recordings/`.
- **Step**: one input in a **Recording**, in board terms. A pointer Step's `action` field is the gesture's phase, not an **Action** (Chris, 2026-11-24).
- **Checkpoint**: a point in a **Recording** where the replay compares state.
- **Canonical state**: the engine's state written out the same way every time, so two replays can be compared line by line.
- **Solve history**: every board change a solver made on a puzzle, in order and timed, which Penpa+'s replay link carries.
- **Engine driver**: replays a **Recording**'s steps as the engine calls their inputs made.
- **UI driver**: replays a **Recording**'s steps as real mouse and keyboard input on the page; where it differs from the **Engine driver** is a UI bug.
- **Engine side**: the **Safety net**'s live files that open only the engine's own test page, so a change that cannot reach that page skips them.
- **Answer-aimed fuzz**: many generated full solves of a puzzle with an answer check, each of which must read unsolved until its last correct entry and solved after it.
- **Plant**: a one-line bug served in place of a file while a test runs, to measure whether the tests catch it.
- **UI fuzz**: random lists of **Actions** on `solve.html`, checked by **Rules**. Not the recordings' fuzz, which drives the engine.
- **Action**: one thing a solver does in the **UI fuzz**. Not a **Step** (the "step N" a run prints is a place in its list), nor the solve page's **Actions**.
- **Rule**: something that must hold on the solve page after every **Action** of the **UI fuzz**.
