# Glossary

The words this repo uses for Penpa+ and our changes to it. Terms come from Penpa+'s own UI and source (`swaroopg92/penpa-edit`).

- **Penpa+**: the puzzle editor and solver at `https://swaroopg92.github.io/penpa-edit/`. Not "Penpa" alone, which names the older original.
- **Solve mode**: Penpa+ opened from a puzzle link for solving (`pu.mmode === "solve"`). Edit mode is the setter's.
- **Setter page**: `docs/edit.html`, the page for making puzzles, on the same desk as `solve.html`. An edit link opened there stays in Edit mode (`index.html` on a desktop screen and `solve.html` send one there),
  with the solver's clock, solved state, saved progress and crop off, and a Problem / Solution switch picks the **layer** drawings land in:
  Problem is `pu.pu_q` (what the solver is given), Solution is `pu.pu_a` (the answer); both are `pu.mode.qa`.
- **Share**: the Setter page's dialog (#725, `docs/ui/share.js`) for the puzzle's Title, Author, Source, Rules, Genre and the message a solver who finishes sees, with a button that copies each of the five links (edit, solve, clone, contest, replay) and a Test solve button that opens the solve link on `solve.html` in a new tab. The links are Penpa+'s own, written by `engine.getLinks()`: the solve, contest and replay ones name `solve.html`, and the solve link carries the answer check when one is set.
- **Saved puzzles**: the Setter page's list of unfinished puzzles (#727), up to 100, kept in this browser under keys of its own (`docs/js/saved_puzzles.js`, never a solve's progress keys). The open puzzle is saved after each change, as the link data of `pu.maketext()`; each puzzle has an id given when the page loads it, since the edit link changes with every edit. The top bar's list shows each title (or "Untitled") with its last change, newest first, and opens or deletes any. The 101st drops the oldest and a notice names it; a failed write is shown on the page. `edit.html` with no link opens the newest.
- **New grid**: the Setter page's dialog (#728, `docs/ui/new-grid.js`, a top-bar button) that starts a puzzle on a grid of a type and its options, the fields read from `engine.listGridTypes()`. It makes the grid as Penpa+'s own New grid dialog does, keeps it as a new Saved puzzles entry beside the open puzzle, and reloads on it. It offers all 14 of Penpa+'s grid types (#729).
- **Answer check card**: the Setter page's card (#726, `docs/ui/answer-check-card.js`, shown from the Cards menu, closed until then) that sets the answer check: one list of the layers an answer check compares (Shading, Numbers, Lines, Edges, Walls and the symbols), a One answer / Several answers switch, a layer drawn on the Solution layer marked "drawn", a ticked layer's options under it, a warning on a layer drawn but not ticked and on one ticked with nothing drawn, and "Check what is drawn". The first time it opens, a puzzle with no answer check gets the drawn layers ticked. It reads and writes Penpa+'s `#answersetting` boxes through `engine.getAnswerCheck`, `engine.setAnswerCheck` and `engine.getDrawnLayers`; the answer check is whatever those boxes hold, so every link the page writes carries it as Penpa+ does.
- **Mode**: one of Penpa+'s top-row input modes (Surface, Line, Number, Shape, Sudoku, ...), in `pu.mode[pu.mode.qa].edit_mode`.
- **Sub-mode**: the choice within a mode (Number's Normal, Long, Candidates, ...).
- **Style**: the color or look choice within a sub-mode (the digit keys pick one in Surface).
- **Tab set**: the modes checked in Penpa+'s Tab settings (`#mode_choices`), which a link carries; Penpa+'s Tab and
  Enter keys step through it. In the new solve UI it seeds the pins.
- **Pin**: a mode and one of its sub-modes the solver keeps for Tab in the new solve UI; its style is the last one used
  on it. The same mode can be pinned with different sub-modes.
- **Keycap tab**: the strip in a pin's colour at the start of its Pinned chip, and of the Board card's label while that
  pin is current, holding its jump key, blank for a pin with none and for every pin with the Z X C V shortcuts off. Not
  the Tab key, nor the Tab set or Tab cycle.
- **Empty slot**: one of the four dashed outlines the Pinned card draws while nothing is pinned, one per jump key, with a
  keycap tab of its own. Only a picture: not a pin, and not clickable.
- **Keycap**: a key's name drawn as a key (`<kbd>`): a modifier in a Mouse card gesture, or each key of a tooltip's
  shortcut. Not the Keycap tab.
- **Genre group**: one of the headings the Pinned card's preset list files its built-in presets under (Number placement,
  Loops and paths, Shading, Regions, Objects and placement); each preset is the pins for one genre, or for the genres its name
  lists, which are solved with the same tools. Not a Mode family or a Tool group.
- **Tab cycle**: Tab and Shift+Tab stepping through the pins in the new solve UI. Not the Tab set, which only seeds them.
- **Review page**: `docs/gallery.html` (the file keeps the name "gallery"): a list of representative puzzles, each opened in `solve.html` inside an iframe at a size the reviewer picks, for going through the solve page by hand.
- **Upstream**: `swaroopg92/penpa-edit`, the Penpa+ this repo forks.
- **The fork**: this repo, served at `https://chinstrap45.github.io/penpa-edit/`. Its pages name themselves `chinstrap45`, never
  ChinStrap, the setter name (`AGENTS.md` names the exceptions).
- **Redirect script**: `userscript/penpa-redirect.user.js`, which sends Penpa+ links (upstream's, and Zach Wegner's copy's) to the fork.
- **Engine**: Penpa+'s puzzle model, grid geometry, importers and checkers: the part of upstream the fork keeps merging. Not "core" or "backend".
- **Owned file**: an upstream file the fork has taken over, marked `merge=ours`; a merge keeps our side.
- **First release**: the fork's chinstrap45-branded solve UI, live on Pages, solving everything Penpa+ solves.
- **MVP**: the chinstrap45 solve page behind a flag, over the engine as it stands, on every grid type and mode; the first
  milestone before the First release. Not "prototype" (the throwaway variants on `prototype/solve-ui`).
- **Shared MVP**: the MVP as other solvers first use it, before the engine split: the default solve page for solve links,
  chinstrap45-branded, reached by fork links. The First release later is the same page on the split engine.
- **Welcome**: the one dialog of the solve page and the Setter page, shown once on a first visit (marked seen as it opens), showing three things
  to try, each as a picture (the Setter page's second is the Solution layer, in place of Try); Start solving (there, Start setting) or Escape close it, and Settings' Help section replays it and lists what differs
  from Penpa+'s page. Not "tour": the stepped walk it replaced.
- **Board coordinates**: the Settings switch that labels the board's columns and rows in a gutter outside the board, never on it. A **blank ring** (the unframed cells between the thick frame and the grid's edge, holding nothing in the puzzle and no solver entry) is cropped before the board is fitted (unless the "Crop a blank border" Settings switch, on at first, is off: nothing is then cropped), by the same depth on every side, the smallest any side has: a given or a solver's entry in the ring, or an outside-clue margin, stops the crop on its side and so on every side, and the board grows back when one appears. The board then fits, zooms and sizes as an ordinary board of the framed grid would, so a solver can name a place
  in chat. When the board is scrolled in its card the labels stay at the card's edges, over the cells, each such edge on a **gutter band** (#632): a plain strip in the gutter's colour, as deep as the gutter and as long as the board shows (not a selection band or a reference band). A press on a gutter band does nothing to the cell under it, a drag begun on the board passes over it, the arrow keys keep the cursor's cell clear of it, and a label that would reach into a corner of a banded edge is hidden. A square-cell grid gets its own row and column numbers. A hex, triangle, pyramid or truncated-square grid gets one number per row of cells and letters across as bands (#350), repeated on the far sides like a square grid's numbers; every other shape gets reference bands.
  "Number the inner grid only" (on by default, a sub-option of the switch) numbers only the grid inside the thick frame from 1 and leaves the clue margin around it unlabelled; off, every column and row the board shows is numbered from 1 (a cropped ring is not shown). The sub-options show in Settings only while the coordinates are on.
  "Labels on all four sides" (on by default, its own sub-option, independent of "Number the inner grid only") repeats the labels on the right and bottom edges, outside the clue margin; off, the top and left only (#509).
  On a square-cell grid the labels of every row and column the selection spans (each once) get a **selection band** with square corners (not a reference band) behind them on every side drawn; it follows the selection, never the mouse. In a tool that selects no cells the band marks the last press instead: a press on a cell marks its row and column, a press the tool snaps to an edge or a corner marks every row and column that touches it, a press off every cell clears it, and a new puzzle starts with none. Its own sub-option, "Highlight the selected row and column" (on by default), turns it off.
- **Draw on edges**: Penpa+'s option that lets a click land on a cell's edges and corners as well as its centre; a link carries
  its value. The solve page opens every load with the link's value, whatever either page saved, and a change lasts the visit (#487, #490);
  Penpa+'s page keeps its own change in the saved progress. Not "edge mode" or "border button".
- **Reference band**: one of the equal strips, about 1.5 cells wide, that the board coordinates cut a non-square grid's bounding box into: letters
  A, B, C... across the top, and, on a grid not built of horizontal rows (#350), numbers 1, 2, 3... down the left. Independent of the puzzle's geometry, so "the cell at C4" is a place, not a cell id.
- **Mode family**: one of six groups of modes by what they place and how (Value, Paint, Path, Stamp, Genre tool, Move), from `research/penpa-mode-key-map.md`.
- **Tool**: a mode with one of its sub-modes and, where it has them, one of its styles; what the solver picks and pins.
- **Tool group**: one of the seven headings the Mode card files tools under, by what the tool puts on the board
  (Shading and colour, Lines through cells, ...). It groups tools, not modes: the tools of Composite or Line sit in
  several. Not a Mode family, which groups whole modes by how their keys and clicks work.
- **Subgroup**: a heading under the Symbols and marks tool group (Solving marks, Shapes, Arrows, Signs and small marks, Genre
  symbols), so that group's tree is four levels deep and the others three.
- **Symbol entry**: a symbol of the Mode card's tree that comes in several sizes or colours; its sizes or colours are its variants,
  one level below it, each a tool.
- **Desk**: the solve page's work area under its top bar, holding the cards in three docked columns that fill it: a side
  column of Rules then Mouse, the Board, and a side column of Pinned, Mode then Recent. The Board takes the width the side
  columns leave and the full height. A side card's title bar drags it to another slot of either side column, where a drop
  line shows it will land. One layout, the side columns' widths and the Board's beside them, which column **Bar** moved
  last, each column's cards top to bottom, the card heights a **Bar** set and the folded cards, is saved for every puzzle. A side column with no card shown goes away,
  and the Board takes its width. A window too narrow for the saved widths and the Board's takes room first from the Board,
  down to its grid's width at the current zoom; then from the side columns, down to their smallest widths, the one whose
  column Bar moved last after the other (the left first before any has), the column with the open Pinned card no further
  than the width that wraps no pin's name; then from the Board and its grid, down to the Board's smallest. None of it is
  saved; past that the desk scrolls sideways.
- **Bar**: a thin strip with a grip mark, dragged, or moved 10px by an arrow key. The one between a side column and the
  Board widens the column and narrows the Board or the reverse. The one between two shown cards of a side column sets the
  upper card's height: the cards below move with it and the column's bottom unfolded card takes or gives the difference,
  neither going under its smallest height, which for Pinned, Mode and Recent is the whole of its content. Under a folded
  card, or with only folded cards below, it is a plain gap. What a Bar leaves is saved, until Reset layout. Not the top
  bar.
- **Automatic size**: a side column's width and a side card's height as the page chooses them. A column's width is measured
  from its content only when no width is saved for it (a first visit, the first time it shows) and on Reset layout; a
  width a **Bar** set is saved and wins. Each
  side card is as tall as its content, Mode and Mouse as tall as the tallest of the pinned tools and the current tool, and
  the column's bottom shown card takes the rest of it. Where a column is too short, Rules (down to 55% of it, unless a Bar
  set a height in the column) and Mouse give their height and scroll inside; Pinned, Mode and Recent keep their whole
  content, and the column itself scrolls only when that, with Rules and Mouse at their smallest, does not fit.
- **Card**: one panel of the desk: Board, Mouse, Rules, Pinned, Mode or Recent. Every card but the Board can be closed by its × and shown again from the top bar's **Cards menu**; a closed card stays closed through a reload, and Reset layout opens it again. A card with nothing to show is hidden without being closed, and its kept closed state stays: Rules on a link with no rules, Recent while it has no chip, and until it has once, in this visit, listed a tool other than the current one.
- **Reading card**: Rules or Mouse, the side cards that are read and scroll inside when their column is short of room,
  down to a least height (Rules 80px, Mouse 140px). Not a **Tool card**.
- **Tool card**: Pinned, Mode or Recent, the side cards that pick a tool. A short column never cuts one under its
  content: the reading cards give first, and past them the column scrolls (Chris, 2026-12-05).
- **Fold**: shrinking a side card to its title bar, by the ▾ arrow at the bar's left or a double-click on its title, and
  back. A folded card keeps its slot, and the room it gave up goes to its column's bottom unfolded card. Folded cards are
  saved in the desk's layout; Reset layout unfolds every card. The title bar's buttons that act on the body (Rules' −/+, Pinned's
  Unpin all) are hidden while folded. The Board cannot fold. Not closing a card.
- **Cards menu**: the top bar's menu that shows or hides each card but the Board, one checkbox per card, with Reset layout as its last item. A card hidden for having nothing to show (**Card**) has its checkbox disabled and unticked.
- **Trial**: the solve page's way to guess (#258): Try marks the undo history, and Keep or Discard later keeps or undoes
  everything entered since. Trials nest; puzz.link calls it trial mode. `docs/ui/trial.js` is its model (try, keep, discard, sync to the
  history length, depth); Discard takes the history back with the Bridge's `undoTo`.
- **Stage**: one Try's mark in a trial, ended by Keep, Discard, Restart, or an undo by hand to before it; the top bar
  shows how many are on as "Trial <n>". The Trial model holds each Stage as the history length its Try was pressed at:
  Discard undoes to that length with `undoTo`, and an undo by hand to below it ends the Stage.
- **Hold**: a held Shift or Ctrl lending Sudoku's Corner or Centre tool until the key comes up; the solve page always
  ends it (key-up, a lost window, a hidden tab, a dialog, Tab or a tool picked).
- **Recording**: one solve, or one setting session on the Setter page, kept for replay: a list of steps a human reviewed once, plus the expected states the tool
  generated from them. Not "trace" (Playwright's word) or "script". A failing fuzz run is saved as one, unreviewed and
  with no expected states until its bug is fixed.
- **Folder**: the first part of a recording's id, the directory it sits in under `live/recordings/`: a Mode family, `genre`, `grid`,
  `setter`, `solve` or `fuzz`. Not the Mode family itself, which only some folders are.
- **Step**: one input in a recording, in board terms: a pointer gesture on a board point, a content key, a mode change
  named by its mode, sub-mode (Shape's or Composite's tool) and style (and Number's orientation, and a setter's layer), a selection key
  (Escape or Ctrl+A), or an undo or redo. Solve mode checks the answer after every input, so the
  verdict is in every checkpoint and no step runs it.
  A pointer Step's `action` field is the gesture's phase, not an **Action** (Chris, 2026-11-24).
- **Checkpoint**: a point in a recording where the replay compares state: the board the link loads, after each finished
  gesture, content key, mode change, selection key, undo or redo, and at the end. The UI driver checks a digit in
  Surface and the colour change it makes as one, after both, and a Multicolor colour key and the style it sets the same way.
- **Solve history**: every board change a solver made on a puzzle, in order and with the timer's reading at each,
  which Penpa+'s Share > Replay link carries.
- **Answer-aimed fuzz**: many generated full solves of a puzzle with an answer check, each checked for no page error
  and for the answer check reading unsolved until the last correct entry and solved after it.
- **Engine driver**: replays a recording's steps as the engine calls their inputs made (`live/replay.mjs`).
- **UI driver**: replays a recording's steps as real mouse and keyboard input on the page; any checkpoint where it
  differs from the engine driver is a UI bug.
- **Bridge**: the layer the MVP calls to read and drive Penpa+'s engine as it stands (`docs/js/engine_bridge.js`); replaced
  by the engine API at the split.
- **MVP gap**: a bridge behaviour that has to read or patch Penpa+'s internals, marked so in its comment with the reason;
  the engine API must do it natively at the split.
- **Engine API**: the calls and events the solve UI uses to read and drive the engine. It starts as the Bridge's
  interface; the split re-implements it over the engine's own code. Not a second interface the UI is ported to.
- **Canonical state**: the engine's state written out the same way every time, so two replays can be compared line by
  line; timestamps and timers are left out. It holds the answer layer, and outside Solve mode also the Problem layer and
  the grid's cells.
- **Header**: the first lines of a link's saved text, holding the grid settings, Title, Author, Source and Rules as comma separated fields; `docs/js/header_text.js` escapes the text in them.
- **Safety net**: the recordings, the tests and the CI checks the migration runs under. Its live files (`SAFETY_NET_FILES` in
  `live/run-live.mjs`) are the recordings' replays, the fuzz, Tier C, the plants and the upstream links; a PR whose change
  cannot reach them skips them (#268), and one that cannot reach `docs/index.html` skips all but the UI driver's replays
  (#315).
- **Engine side**: the safety net's live files but the UI driver's replays (`ENGINE_FILES` in `live/run-live.mjs`): the
  engine driver's replays, the fuzz, Tier C, the plants and the upstream links, which open only `docs/index.html`. Its
  inputs are what that page loads and what those files import or read; a PR that changes none of them skips it (#315).
- **Plant**: a one-line bug served in place of a file while a test runs, to measure whether the safety net catches it
  (`live/plants.mjs`). A plant in `docs/js/` is served while recordings replay, and is caught when a replay with it differs
  from its expected file, fails its round trip (a duplicate link, or a setter's edit link), throws at a step, or raises a page error or `console.error`.
  A plant in `docs/ui/` (`UI_PLANTS`) is caught when the UI fuzz finds it, shrinks it and replays it.
- **UI fuzz**: random lists of actions on `solve.html`, checked by rules (`live/ui-fuzz/`, `npm run fuzz:ui`). Not the
  recordings' fuzz (`live/fuzz.mjs`), which drives the engine.
- **Action**: one thing a solver does in the UI fuzz (a kind and its numbers, `live/ui-fuzz/actions.mjs`). Not a **Step**,
  which is a recording's input. The fuzz prints an action's place in its list as "step N" (and `--max-steps` caps the list's
  length): a position, not a recording's Step.
- **Action list**: the actions one fuzz run draws, naming its puzzle first; shrunk on a failure and replayed from its path.
- **Rule**: something that must hold on the solve page after every action of a UI fuzz run (`live/ui-fuzz/rules.mjs`); a broken
  rule fails the run as a crash does.
- **Area**: the card or part of the page an action kind exercises; `--focus <area>` draws its kinds more often.
