# Glossary

The words this repo uses for Penpa+ and our changes to it. Terms come from Penpa+'s own UI and source (`swaroopg92/penpa-edit`).

- **Penpa+**: the puzzle editor and solver at `https://swaroopg92.github.io/penpa-edit/`. Not "Penpa" alone, which names the older original.
- **Prod**: the version of the fork's pages that solvers and setters get, at the site's root (`https://chinstrap45.github.io/penpa-edit/`). It changes only on a promotion.
- **Dev**: the version of the fork's pages with every landed change, under the site's `/dev/`, where Chris runs changes before a promotion gives them to everyone.
- **Promotion**: moving prod to exactly what dev holds, on Chris's word.
- **Solve mode**: Penpa+ opened from a puzzle link for solving (`pu.mmode === "solve"`). Edit mode is the setter's.
- **Page template**: `live/solve.template.html`, the solve page as it ships with a `{{js/<file>}}` mark where each inlined script goes. `solve.html` is built from it, and `edit.html` and `phone.html` from that. `docs/index.html` is no page: it forwards a link to one.
- **Phone page**: `docs/phone.html`, the solve page for a phone (spec #1131), with a layout of its own and no **Desk** or **Card**: the board, the **Key area** under it and the **Bar** at the bottom. It shares the engine, the **Settings store** and **Solve progress** with `solve.html`. It is opened by its own address: a phone that opens any other page goes to upstream's site.
- **Bar**: the phone page's five places, Undo, Redo, Try, Tools and Menu, always in that order at the bottom of the screen. One that does nothing now, or would change a hidden board, is dimmed. On the **Tools page** Tools reads Board. After a solve Try's place shows the time. While **Picking**, the Tools place is a check mark named Done.
- **Key area**: the part of the phone page between the board and the **Bar**, at least 216 px high whatever the board.
- **Keypad**: the twelve squares, three across, in the phone page's **Key area**: the digits in a phone's order with Letters and erase, a Shape's versions, or a tool's colours and styles (`docs/ui/keypad.js`). A tool with digits or versions has its colours and styles behind a second tap on its **Pinned mode**; choosing one brings the keys back, unless the tool has two kinds of choice ("On edges" is not one).
- **Pinned modes**: the first eight **pins**, beside the **Keypad** in one column for four or fewer and two for more (`docs/ui/mode-column.js`). The one in use has a strip along its bottom in its current colour or style, with an arrow, only where a second tap opens its choices. Holding one opens a **Sheet** with its full name and Unpin, whose Undo stands in the place it had. A tool in use that is none of the eight stands after them while it is in use, in the eighth place of a full set, and holding it offers Pin.
- **Tools page**: what the **Bar**'s Tools opens over the phone page's board and keys (`docs/ui/tools-page.js`): a search, the **pins** with Edit and Presets (`docs/ui/preset-sheet.js`), and the tools in the Mode card's **Tool groups**, with Sudoku's own first, each folding by itself. A tap on a tool chooses it and goes back to the board; Board and Android's Back go back too. While pins are edited a tap pins or unpins instead.
- **Picking**: choosing many cells one by one on the phone page (`engine.startPicking`), in a tool that selects cells. A cell held for 0.4s starts it and joins the selection; then a tap adds or takes out its cell, and a drag every cell it touches, while the outline is thicker. Typing, erasing, Done, another mode, Back or taking out the last cell ends it, with the cells still selected, and the next tap starts a new selection.
- **Fit**: the button on the phone page's board, there while two fingers have zoomed it, that shows the whole board again. While zoomed the board keeps the room it had.
- **Sheet**: a panel that rises over the bottom of the phone page, such as Rules or Menu, as tall as what it holds. One is open at a time; Close, Android's Back and a tap outside close it.
- **Setter page**: `docs/edit.html`, the page for making puzzles, on the same desk as `solve.html`. An edit link opened there stays in Edit mode (`index.html` on a desktop screen and `solve.html` send one there),
  with the solver's clock, solved state, saved progress and crop off, and a Problem / Solution switch picks the **layer** drawings land in:
  Problem is `pu.pu_q` (what the solver is given), Solution is `pu.pu_a` (the answer); both are `pu.mode.qa`. The page is tinted amber, the board aside, while the Solution layer is drawn (#783).
- **Share**: the Setter page's dialog (#725, `docs/ui/share.js`) for the puzzle's Title, Author, Source, Rules, Genre and the message a solver who finishes sees, with a button that copies each of the five links (edit, solve, clone, contest, replay), Copy for Discord (the solve link as `[Title by Author](<link>)`, a masked link with no preview card) and a Test solve button, also at the page's top right, that opens the solve link on `solve.html` in one tab kept for that Setter tab's test solves. The links are Penpa+'s own, written by `engine.getLinks()`: the solve and contest ones name `solve.html` and the replay one upstream's site, and the solve link carries the answer check when one is set.
- **Copy replay link**: the one of the solve page's **Actions** that copies Penpa+'s replay link of the solve so far (#825, `engine.getReplayLink()`). The link names upstream's site, whose replay player `solve.html` hides and the fork serves no page of its own for (#907), and carries the mark the Redirect script leaves alone. The Setter page's Share dialog writes the same replay link.
- **Settings store**: the one localStorage key that holds every setting of the Solve page and the Setter page as `{ version, settings }` (`docs/js/settings_store.js`): the fork's own, a setting at its default left out, and Penpa+'s, under Penpa+'s names, as `UserSettings` saves them (#914; the cookies a browser had are read in once and expired). A store from a newer version than the page's is left as it is: the page takes the defaults and keeps its choices until it reloads (#1004). A **setting** is a choice about the page, never **data** about a puzzle: progress, lists, drafts, placed pins and per-puzzle picks stay in keys of their own.
- **Settings file**: the JSON file Settings' Export settings downloads as `penpa-settings-<date>.json` and its Import settings reads (#845): the **Settings store**'s `{ version, settings }`, and a `file` field naming it (a file saved before #914 holds the outline setting beside them, as `outlineText`). Import replaces every setting with the file's (one it lacks goes to its default), then reloads the page; a file from an older version is migrated up, and one from a newer version, one that is not JSON and one that is not a settings file are refused with a message in the dialog and change nothing. Over a **Settings store** from a newer version, Export and Import are both refused. It holds no data (progress, drafts, placed pins, per-puzzle picks). One file serves the Solve page and the Setter page.
- **Solve progress**: what the solve page keeps of a solve in this browser, under a key of its own: the duplicate link with no undo, redo or replay, and those stacks beside it, `{ link, history }` once read (`docs/js/progress_autosave.js`, #790). The stacks are stored as full blocks under keys of their own and the rest with the link, so a save writes only what changed (#978). Saved after each change and when the page is hidden or left, except that a tab whose board has not changed writes nothing over a newer save from another tab; a full or refused storage still lets a kept solve open. A puzzle with none opens from Penpa+'s own saved progress; Penpa+'s page never reads ours.
- **Unsolved puzzles**: the solve page's list of the puzzles this browser holds Solve progress for and has not seen solved, newest first, shown under the paste box when `solve.html` opens with no puzzle (#611). Each entry shows a thumbnail, the title (or "Untitled puzzle"), the author and the last change, and opens the puzzle's own link, so its progress comes back as if the link were pasted. A solved puzzle leaves it. It keeps the newest 100; one dropped past that keeps its Solve progress. Delete forgets the entry and its Solve progress, with an Undo. The solve page's counterpart of the Setter page's Saved puzzles; Penpa+'s page has no part in it.
- **Paste page**: what `solve.html` shows with no puzzle in its link: the paste box, and the Unsolved puzzles under it. It takes a Penpa+ link, or a puzz.link, pzv.jp or pzprxs link (#648), which it imports into a Penpa+ solve link before opening, so the solve page only ever holds Penpa+ links. A link that does not load ends on it too; on `edit.html` it asks for an edit link and offers New grid and Saved puzzles instead.
- **Imported puzzle**: a puzzle the Paste page made from a puzz.link, pzv.jp or pzprxs link. It has no answer check, so it is never marked solved; its title is its genre and size; its Source is the link it came from. The same link always imports to the same Penpa+ link, so its Solve progress comes back.
- **Saved puzzles**: the Setter page's list of unfinished puzzles (#727), up to 100, kept in this browser under keys of its own (`docs/js/saved_puzzles.js`, never a solve's progress keys). The open puzzle is saved after each change, as the link data of `pu.maketext()` with its undo and redo stacks beside it, `{ link, history }` once read, stored as Solve progress stores them (#789, #978; an older entry is the link data alone and has no history); each puzzle has an id given when the page loads it, since the edit link changes with every edit. A thumbnail of the board as the canvas draws it is kept once the edits pause, and on leaving or hiding the page (#775). The Puzzle menu's list shows each thumbnail (an empty box for a puzzle with none), title (or "Untitled puzzle") and last change, newest first, and opens or deletes any. The 101st drops the oldest and a notice names it; a failed write, a list that cannot be read and a puzzle whose data is gone are shown on the page. While the open puzzle has a change that could not be saved, opening another asks first. `edit.html` with no link opens the newest, or a copy of it under a new id when another tab has it open (a Web Lock named for each open puzzle).
- **New grid**: the Setter page's dialog (#728, `docs/ui/new-grid.js`, in the Puzzle menu at the page's top left) that starts a puzzle on a grid of a type and its options, the fields read from `engine.listGridTypes()`. It makes the grid as Penpa+'s own New grid dialog does, keeps it as a new Saved puzzles entry beside the open puzzle, and reloads on it; while the open puzzle has a change that could not be saved, it asks first. It offers all 14 of Penpa+'s grid types (#729).
- **Answer check card**: the Setter page's card (#726, `docs/ui/answer-check-card.js`, on the desk by default) that sets the answer check: one list of the layers an answer check compares (Shading, Numbers, Lines, Edges, Walls and the symbols), a One answer / Several answers switch, a layer drawn on the Solution layer marked "drawn", a ticked layer's options under it, a warning on a layer drawn but not ticked and on one ticked with nothing drawn. A status line says how many layers are checked, with "Tick drawn layers" beside it once a layer is drawn; the list is folded under "All layers" and their count until the setter unfolds it or a new warning appears. Once for each puzzle, the first time the card shows it with something drawn and no answer check set, the drawn layers are ticked; after that the ticks are the setter's. It reads and writes the answer check through `engine.getAnswerCheck`, `engine.setAnswerCheck` and `engine.getDrawnLayers`; the puzzle holds the ticked boxes (`pu.answer_check`, by the ids of Penpa+'s boxes), so every link the page writes carries the check as Penpa+ does.
- **Mode**: one of Penpa+'s top-row input modes (Surface, Line, Number, Shape, Sudoku, ...), in `pu.mode[pu.mode.qa].edit_mode`.
- **Sub-mode**: the choice within a mode (Number's Normal, Long, Candidates, ...).
- **Style**: the color or look choice within a sub-mode (the digit keys pick one in Surface).
- **Tab set**: the tools a link carries for its solver (`pu.tab_set`), chosen on the Setter page or in Penpa+'s Tab
  settings; Penpa+'s Tab and Enter keys step through it. In the new solve UI it seeds the pins of a puzzle with none saved when no last pins exist to start from.
- **Pin**: a mode and one of its sub-modes the solver keeps for Tab in the new solve UI; its style is the last one used
  on it. The same mode can be pinned with different sub-modes.
- **Keycap tab**: the strip in a pin's colour at the start of its Pinned chip, and of the Board card's label while that
  pin is current, holding its jump key, blank for a pin with none and for every pin with the Z X C V B N shortcuts off. Not
  the Tab key, nor the Tab set or Tab cycle.
- **Tool cue**: the short-lived box in the white margin above the grid that names a pinned tool on a change to it.
- **Next pin slot**: the dashed outline the Pinned card draws after its pins while a jump key is free (under six pins), with
  the keycap tab the next pin will take and "Next pin goes here". Only a picture: not a pin, and not clickable.
- **Keycap**: a key's name drawn as a key (`<kbd>`): a modifier in a Mouse card gesture, or each key of a tooltip's
  shortcut. Not the Keycap tab.
- **Genre group**: one of the headings the Pinned card's preset list files its built-in presets under (Number placement,
  Loops and paths, Shading, Regions, Objects and placement); each preset is the pins for one genre, or for the genres its name
  lists, which are solved with the same tools. Not a Mode family or a Tool group.
- **Tab cycle**: Tab and Shift+Tab stepping through two or more pins in the new solve UI; with fewer, Tab is the browser's.
  Not the Tab set, which only seeds them at first.
- **Review page**: `docs/gallery.html` (the file keeps the name "gallery"): a list of representative puzzles, each opened in `solve.html` inside an iframe at a size the reviewer picks, for going through the solve page and the Setter page by hand. A puzzle built in the page can be opened in the Setter page instead.
- **Upstream**: `swaroopg92/penpa-edit`, the Penpa+ this repo forks.
- **The fork**: this repo, served at `https://chinstrap45.github.io/penpa-edit/`. Its pages name themselves `Penpa (chinstrap45 fork)`; the naming rules are `AGENTS.md`'s.
- **Redirect script**: `userscript/penpa-redirect.user.js`, which sends Penpa+ links (upstream's, and Zach Wegner's copy's) to the fork, except one marked `ui=penpa`, which the Penpa+ button sent to upstream's site and which stays there.
- **Engine**: Penpa+'s puzzle model, grid geometry, importers and checkers: the part of upstream the fork keeps. Not "core" or "backend".
- **Owned file**: a file of the fork's own, or an upstream one it has taken over, marked `merge=ours`: the lint reads
  it, and a hand merge of upstream keeps our side where both sides changed it.
- **First release**: the fork's own-branded solve UI, live on Pages, solving everything Penpa+ solves.
- **MVP**: the fork's solve page behind a flag, over the engine as it stands, on every grid type and mode; the first
  milestone before the First release. Not "prototype" (the throwaway variants on `prototype/solve-ui`).
- **Shared MVP**: the MVP as other solvers first use it, before the engine split: the default solve page for solve links,
  under the fork's own name, reached by fork links. The First release later is the same page on the split engine.
- **Welcome**: the one dialog of the solve page and the Setter page, shown once on a first visit (marked seen as it opens), showing three things
  to try, each as a picture (the Setter page's second is the Solution layer, in place of Try); Start solving (there, Start setting) or Escape close it, and the Help sheet replays it. Not "tour": the stepped walk
  it replaced.
- **Help sheet**: the one dialog of the solve page and the Setter page that the ? button at the page's top right and the `?` key open: the tips the Welcome does
  not give, "Show the welcome", and every keyboard shortcut.
- **Board coordinates**: the Settings switch that labels the board's columns and rows in a gutter outside the board. Where a blank ring of at least one cell is left on every side of the thick frame that the crop keeps (an outside-clue margin holding nothing), the labels move in from the board's edge by the smallest of the four sides' margins, onto the canvas, outside anything drawn there, in the light theme's ink in both themes (#939); they stay at the edge with a Pick or link origin in effect, with "Number the inner grid only" or "Crop a blank border" off, or where the canvas has no room for the whole gutter. A **blank ring** (the unframed cells between the thick frame and the grid's edge, holding nothing in the puzzle and no solver entry) is cropped before the board is fitted (unless the "Crop a blank border" Settings switch, on at first, is off: nothing is then cropped), by the same depth on every side, the smallest any side has: a given or a solver's entry in the ring, or an outside-clue margin, stops the crop on its side and so on every side, and the board grows back when one appears. The board then fits, zooms and sizes as an ordinary board of the framed grid would, so a solver can name a place
  in chat. When the board is scrolled in its card the labels stay at the card's edges, over the cells, each such edge on a **gutter band** (#632): a plain strip in the gutter's colour, as deep as the gutter and as long as the board shows (not a selection band or a reference band). A press on a gutter band does nothing to the cell under it, a drag begun on the board passes over it, the arrow keys keep the cursor's cell clear of it, and a label that would reach into a corner of a banded edge is hidden. A square-cell grid gets its own row and column numbers. A hex, triangle, pyramid or truncated-square grid gets one number per row of cells and letters across as bands (#350), repeated on the far sides like a square grid's numbers; every other shape gets reference bands.
  "Number the inner grid only" (on by default, a sub-option of the switch) numbers only the grid inside the thick frame from 1 and leaves the clue margin around it unlabelled; off, every column and row the board shows is numbered from 1 (a cropped ring is not shown). The sub-options show in Settings only while the coordinates are on.
  "Labels on all four sides" (off by default, its own sub-option, independent of "Number the inner grid only") repeats the labels on the right and bottom edges, outside any clue drawn in the margin; off, the top and left only (#509).
  The labels' look has five more sub-options, shown only while the coordinates are on, each its own setting, left out of the settings store at its default (#694): **Font size** (8 to 24 px in steps of 1, 11 by default, at text scale 1: the page's text scale multiplies it; the gutter is 30/19 of it. A size saved before in percent of 19px is converted once to the same size, within those bounds), **Colour** (the quiet default `#8a8a8a` in light and `#f3f4f6` in dark, a chosen `#rrggbb` in both themes, or the page text colour, today's ink, which follows the theme), **Bold** (off by default), **Background colour** (the light theme's gutter colour, the board card's own background by default so no band shows; the dark gutter is always its own, except behind labels moved onto the canvas, which take the light one) and **Highlight colour** (fills the selection band opaque in both themes; unset keeps the band's tints). Colour, Background colour and Highlight colour each have a Default button. The first load of this version saves today's look (all four sides, 19 px, the page text colour, bold, the band `#e4e1d8`) for a browser that had the coordinates on; any other browser gets the quiet defaults.
  On a square-cell grid the labels of every row and column the selection spans (each once) get a **selection band** with square corners (not a reference band) behind them on every side drawn; it follows the selection, never the mouse. In a tool that selects no cells the band marks the last press instead: a press on a cell marks its row and column, a press the tool snaps to an edge or a corner marks every row and column that touches it, a press off every cell clears it, and a new puzzle starts with none. Its own sub-option, "Highlight the selected row and column" (on by default), turns it off.
- **Draw on edges**: Penpa+'s option that lets a click land on a cell's edges and corners as well as its centre; a link carries
  its value. The solve page opens every load with the link's value, whatever either page saved, and a change lasts the visit (#487, #490); Not "edge mode" or "border button".
- **Reference band**: one of the equal strips, about 1.5 cells wide, that the board coordinates cut a non-square grid's bounding box into: letters
  A, B, C... across the top, and, on a grid not built of horizontal rows (#350), numbers 1, 2, 3... down the left. Independent of the puzzle's geometry, so "the cell at C4" is a place, not a cell id.
- **Tab set family**: one of the seven headings the Setter page's Tab set dialog lists tools under (Shading, Lines,
  Edges and walls, Numbers, Sudoku, Shapes and objects, Other). Not a Mode family or a Tool group.
- **Mode family**: one of six groups of modes by what they place and how (Value, Paint, Path, Stamp, Genre tool, Move), from `research/penpa-mode-key-map.md`.
- **Tool**: a mode with one of its sub-modes and, where it has them, one of its styles; what the solver picks and pins.
- **Tool group**: one of the seven headings the Mode card files tools under, by what the tool puts on the board
  (Shading and colour, Lines through cells, ...). It groups tools, not modes: the tools of Composite or Line sit in
  several. Not a Mode family, which groups whole modes by how their keys and clicks work.
- **Subgroup**: a heading under the Symbols and marks tool group (Solving marks, Shapes, Arrows, Signs and small marks, Genre
  symbols), so that group's tree is four levels deep and the others three.
- **Version**: one of the drawings of a Shape, entered by its digit (a symbol entry's variants are
  whole tools, not versions). A shape built from parts has one per part, and a digit switches its part on or off.
- **Shape picker**: the Mode card's pictures of every version of the current Shape that draws something, each with its digit
  (`docs/ui/tool-cards.js`, from the Engine API's `listVersions`). A click chooses the version a board click places, the first
  until one is picked, each Shape keeping its own until the page closes (`Puzzle.chosenVersions`); on a shape built from parts
  a click switches that part at the cursor.
- **Character picker**: the Mode card's way to enter any character with the Number tool (`docs/ui/character-picker.js`,
  through the Engine API's `enterText`): sets to click, the characters used lately and a box to type or paste text. It is
  folded until its button is pressed.
- **Symbol entry**: a symbol of the Mode card's tree that comes in several sizes or colours; its sizes or colours are its variants,
  one level below it, each a tool.
- **Desk**: the solve page's work area, the whole window, holding the cards in three docked columns that fill it: a side
  column of Rules then Mouse, stopping short of the bottom for the **Footer**, the Board, and a side column of Pinned, Mode then Recent. The Board takes the width the side
  columns leave and the full height. A side card's title bar drags it to another slot of either side column, where a drop
  line shows it will land. One layout, the side columns' widths and the Board's beside them, which column **Resize bar** moved
  last, each column's cards top to bottom, the card heights a **Resize bar** set and the folded cards, is saved for every puzzle. A side column with no card shown goes away,
  and the Board takes its width. A window too narrow for the saved widths and the Board's takes room first from the Board,
  down to its grid's width at the current zoom; then from the side columns, down to their smallest widths, the one whose
  column Resize bar moved last after the other (the left first before any has), the column with the open Pinned card no further
  than the width that wraps no pin's name; then from the Board and its grid, down to the Board's smallest. None of it is
  saved; past that the desk scrolls sideways. The page's controls are in the Board card's header (undo, redo, Try, the clock, the
  zoom, Board coordinates and, on the Setter page, Show Solution buttons, or **View menu**) and in a dark **corner** over a side column: at the top right the solve page's **Actions**, then Cards, Help and Settings, and on the
  Setter page Test solve and Share there and the Puzzle and Grid menus at the top left. A side whose cards are all closed keeps its
  corner (#1094).
- **Resize bar**: a thin strip with a grip mark, dragged, or moved 10px by an arrow key. The one between a side column and the
  Board widens the column and narrows the Board or the reverse. The one between two shown cards of a side column sets the
  upper card's height: the cards below move with it and the column's bottom unfolded card takes or gives the difference,
  neither going under its smallest height, which for Pinned, Mode and Recent is the whole of its content. Under a folded
  card, or with only folded cards below, it is a plain gap, and so is the Resize bar beside a column whose shown cards are all folded. What a Resize bar leaves is saved, until Reset layout.
- **Automatic size**: a side column's width and a side card's height as the page chooses them. A column's width is measured
  only when no width is saved for it (a first visit, the first time it shows, a width an earlier measure left) and on Reset
  layout; a width a **Resize bar** set is saved and wins. The measure leaves the Board card's body a square, whatever the shape of the
  open puzzle's grid, or as near one as the columns' least widths let it be (260px left and 280px right, 200px and 260px in a window
  under 1200px, times the text scale). Of the rest, the right column takes 370px (290px in a window under 1200px, times the text
  scale), or more where a pinned name needs it, and the left column what is over, up to 640px each (the right one past that only where the text scale takes its 370px there) (#1107). Each
  side card is as tall as its content, Mode and Mouse as tall as the tallest of the pinned tools and the current tool, and
  the column's bottom shown card takes the rest of it. Where a column is too short, Rules (down to 55% of it, unless a Resize bar
  set a height in the column) and Mouse give their height and scroll inside; Pinned, Mode and Recent keep their whole
  content, and the column itself scrolls only when that, with Rules and Mouse at their smallest, does not fit.
- **Card**: one panel of the desk: Board, Mouse, Rules, Pinned, Mode or Recent, the Setter page's Answer check, or an **Added card**. Every card but the Board and Rules can be closed by its × and shown again from the **Cards menu**; a closed card stays closed through a reload, and Reset layout opens it again. A card with nothing to show is hidden without being closed, and its kept closed state stays: Recent while it has no chip, and until it has once, in this visit, listed a tool other than the current one.
- **Reading card**: Rules, Mouse, the Setter page's Answer check or an **Added card**, the side cards that are read and scroll inside when their column is
  short of room, down to a least height (Rules 80px or its header and 52px of its text, whichever is more, Mouse 140px, Answer check 180px, an Added card 80px). Not a **Tool card**.
- **Rules card**: the side card headed by the puzzle's title and author, with the rules under them. It folds but never closes. On the solve
  page its last line says whether the link carries an answer check ("Answer check on" or "No answer check", #1126). With no rules that line
  is all it has under its header (on the Setter page nothing is), with nothing to fold, and with no title either the header says "Rules" (#1094).
- **Added card**: a side card another script puts on the desk with `deskReady`'s `addCard({ id, title, column })` (#850),
  which returns its body for that script to fill; the desk knows nothing of what it shows. It docks at the bottom of its
  column, and drags, folds, closes and shows in the Cards menu like a built-in side card; its slot, height and fold are
  saved in the layout. A saved layout keeps an added card's entries while no script adds it, and Reset layout forgets
  them. An id a built-in card has is refused.
- **Tool card**: Pinned, Mode or Recent, the side cards that pick a tool. A short column never cuts one under its
  content: the reading cards give first, and past them the column scrolls (Chris, 2026-12-05).
- **Fold**: shrinking a side card to its title bar, by the ▾ arrow at the bar's left or a double-click on its title, and
  back. A folded card keeps its slot, and the room it gave up goes to its column's bottom unfolded card; with every shown card of a
  column folded, the column narrows to their title bars and the Board takes the width. Folded cards are
  saved in the desk's layout; Reset layout unfolds every card. The title bar's buttons that act on the body (Rules' −/+, Pinned's
  Unpin all) are hidden while folded. The Board cannot fold. Not closing a card.
- **Cards menu**: the menu at the page's top right that shows or hides each card but the Board and Rules, one checkbox per card, with Reset layout as its last item. A card hidden for having nothing to show (**Card**) has its checkbox disabled and unticked.
- **View menu**: the menu at the right end of the Board card's header, for how the board is shown: Zoom (−, + and Fit), the Board coordinates button with its own menu, and the Setter page's **Show Solution** eye button. Where the header has room for them without cutting the tool's name, they are in the header itself and there is no View; where it has not, they are all in View. It stays open while its buttons are pressed (#1094, #1145).
- **Actions**: the solve page's icon buttons at the left of its top right corner, for what is not used mid-solve: Restart, Copy replay link, Save image (the Setter page has it in its Puzzle menu), Set a puzzle, Add or remove rows and columns (on a grid of square cells; the Setter page has it in its Grid menu) and Penpa+ (#1126).
- **Footer**: the small grey text at the bottom left of the window, under the left column of the Solve page and the Setter page: "chinstrap45 Penpa · built on Penpa+ © 2020-2026", on one line, on two without the dot where the column is narrower, and hidden where it is narrower than both or there is no left column (#1148). A button that opens Settings at About, its tooltip the page's full name. Only the left column gives up its room.
- **⋯ menu**: the overflow of the **Actions**, after the last of them: the ones whose icons do not fit the right column, and gone when all fit. They go into it in this order: Penpa+, Set a puzzle, Add or remove rows and columns, Save image, Copy replay link, Restart. The first two go together, since "⋯" takes the room of one icon. Cards, Help and Settings never go into it (#1126).
- **Board coordinates menu**: the menu of the **Board coordinates** button, in the Board card's header or the **View menu**. A click on the button's body switches the board coordinates on or off, the same saved setting as Settings' switch; the corner arrow, a right-click or a hold opens the menu, which holds **Show** (On or Off), **Sides** (2 sides or 4 sides), **Colour** (a swatch) and **Size** (a slider), saved as Settings' Colour and Font size are, **Row 1, column 1** (Pick and Reset), **Labelled cells** (Pick range and its Reset) and More settings…, which opens Settings on the switch.
- **Pick**: the Board coordinates menu's choice of the cell that is row 1, column 1, so the labels match a setter's or a chat's numbers. Pick starts **pick mode** (a crosshair, a prompt in the Board card's header (Decision 4, Chris 2026-12-06), a purple fill on the cell under the pointer, the labels counted live from it); the next primary press on a cell makes it label 1 and does nothing else (no digit, selection, line or undo step), and Escape or a press off every cell ends the mode with nothing saved. With a pick every row and column the board shows is labelled from it, the ones before it reading 0, -1 and so on, whatever "Number the inner grid only" says. It is saved per puzzle in this browser (the newest 50 puzzles), as the cell's own row and column; **Reset** forgets it (#693, #696).
- **Link origin**: the Row 1, column 1 a link carries, `o=<row>,<col>` with the cell counted as a Pick's is, beside the link's other parameters (Penpa+ ignores it). Every link the solve and Setter pages write for a square-cell puzzle that has a Pick or a link origin carries it, the Pick first. A page opening such a link numbers from it while the viewer has no Pick of their own, without saving it; a malformed or out-of-grid value is ignored (#828).
- **Labelled range**: the rectangle of cells the Board coordinates menu's **Pick range** (under Labelled cells) leaves numbered, so rows or columns outside it, such as a notes area beside the grid, get no label on any side. Pick range is pick mode for two presses, the first and the last labelled cell in either order, the fill the rectangle from the first to the pointer; the numbers do not move, the gutter and its bands stay, and the selection band draws nothing for a row or column outside it. Its **Reset** forgets only the range, and Reset under Row 1, column 1 only the pick. It is saved per puzzle in this browser (the newest 50 puzzles), as two corner cells (#693, #697).
- **Corner name**: the text the Settings field "Name selected cells in the top-left corner" (#699, off by default) writes in the corner square where the Board coordinates' top and left gutters meet, naming the cells the selection band marks (the selection, or the last press in a tool that selects none): `r3c5` for one cell; for two or more, the count with the word `cells` under it in smaller text; nothing for none. It counts as the labels do (after a **Pick**, leaving out cells outside the **Labelled range**) and is bold in the labels' colour. Its size depends on the board, the label size and the text scale, never on the selection: 62% of the label size but at least 10px times the text scale, and smaller than 62% where the board's widest one-cell name would not fit the square. While the name is on, the gutter is widened where needed to hold that widest name at 10px times the text scale, so the name never leaves the square (#765). Square-cell grids only.
- **Letters (A, B…) for rows and columns before 1**: the Settings field (#698, off by default) that draws the Board coordinates' labels before 1 as letters, the lowest A, when a pick leaves a label below 0 on that axis (a ring of -1 and 0 reads A, B; a lone 0 stays 0). Labels past the far end stay numbers, and the **Corner name** follows the labels as drawn (`rAc5`). Decided per axis over every label the grid has, before the **Labelled range** cuts any. Square-cell grids only.
- **Board coordinates dividers**: very faint hairlines (black at 6% in light, white at 6% in dark except on the canvas, where the light theme's apply, 1px) between neighbouring Board coordinates labels, across the gutter's full depth and on the cell boundaries, drawn on both axes when the labels of either axis crowd: the gap between two neighbours' ink under a quarter of the font size, measured at every redraw and decided once per board, so the Label size can add or remove them. Square-cell grids only; they sit behind the labels and the selection band, take no pointer and slide with the labels (#706).
- **Trial**: the solve page's way to guess (#258): Try marks the undo history, and Keep or Discard later keeps or undoes
  everything entered since. Trials nest; puzz.link calls it trial mode. `docs/ui/trial.js` is its model (try, keep, discard, sync to the
  history length, depth); Discard takes the history back with the Bridge's `undoTo`.
- **Stage**: one Try's mark in a trial, ended by Keep, Discard, Restart, or an undo by hand to before it; the trial strip at the top of the
  Board card shows how many are on as "Trial <n>". On the **Phone page** the strip is under the board where the keys leave it room; elsewhere the
  **Bar** takes the Try colour and Try opens Keep and Discard in a **Sheet**. A solve there ends every Stage and keeps what was entered. The Trial model holds each Stage as the history length its Try was pressed at:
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
- **Engine API**: the calls and events the solve page and the Setter page use to read and drive the engine. It starts as the Bridge's
  interface; the split re-implements it over the engine's own code. Not a second interface the UI is ported to.
- **Canonical state**: the engine's state written out the same way every time, so two replays can be compared line by
  line; timestamps and timers are left out. It holds the answer layer, and outside Solve mode also the Problem layer and
  the grid's cells.
- **Header**: the first lines of a link's saved text, holding the grid settings, Title, Author, Source and Rules as comma separated fields; `docs/js/header_text.js` escapes the text in them.
- **Safety net**: the recordings, the tests and the CI checks the migration runs under. Its live files (`SAFETY_NET_FILES` in
  `live/run-live.mjs`) are the recordings' replays, the fuzz, Tier C, the plants and the upstream links; a PR whose change
  cannot reach them skips them (#268), and one that cannot reach `docs/engine-test.html` skips all but the UI driver's replays
  (#315).
- **Engine side**: the safety net's live files but the UI driver's replays (`ENGINE_FILES` in `live/run-live.mjs`): the
  engine driver's replays, the fuzz, Tier C, the plants and the upstream links, which open only `docs/engine-test.html`. Its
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
- **Public names**: the `data-*` attributes through which a script outside penpa-edit reads the solve page (and the Setter page, which shares them), one per part. Renaming or removing one breaks such readers. A name says what the part is, never what a reader does with it. The names are set when the desk is built, so a reader looks for them after that (`window.deskReady`). `live/public-names.live.mjs` fails, naming the name, when one is gone.
  - `data-dialog="settings"`: the Settings dialog. (`data-dialog="close"` on a dialog's button is Web Awesome's own, and is not a public name.)
  - `data-tab="<section>"` and `data-tab-panel="<section>"`: a Settings section's tab and its panel, the section's title in lower case (`board`, `checking`, `progress`, `setter` on the Setter page only, `page`, `keyboard`, `about`).
  - `data-bar="top"`: the controls at the page's top right. `data-button="settings"`: their Settings (gear) button. `data-button="help"`: their ? button.
  - `data-part="<id>"`: the parts of Penpa+'s page the pages keep, named by their ids: `timer`, `puzzleinfo`, `stop_watch`, `ruletext`, `puzzle-container`, `saveinfotitle`, `saveinforules`. None is shown. The last two hold the puzzle's title and rules, and `#saveinfoauthor` (no public name) its author. Penpa+'s controls (`header`, `tool-container`, `tool-holder`, `float-key`) are not on these pages (#923), and its `btnarea` and `timerpanel` (pzpr's) never were.
