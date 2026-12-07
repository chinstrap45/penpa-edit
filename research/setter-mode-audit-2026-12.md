# Setter mode: what it would take (audit, 2026-12-06)

The first step the **Setter mode** map (#279) names: list every edit-mode-only control, dialog and mode, to turn
its rough size into a count. Read from `docs/index.html`, `docs/js/general.js`, `docs/js/class_p.js`,
`docs/js/engine_bridge.js` and `docs/js/main.js` at `730f9ef8`.

## Bottom line

The engine needs almost nothing; the page needs a lot. Penpa+'s engine has no setter mode of its own: edit
mode is `pu.mmode !== "solve"` plus `pu.mode.qa === "pu_q"` (the Problem layer). The solve page already drives
the same engine, so drawing givens works the day the Problem layer is reachable. The work is the dialogs a
setter needs and the solve page never built: about 8 dialogs or panels, 6 hidden tools, and one shared rework
(the answer check reads its options from page checkboxes).

## The engine side: five branches

`class_p.js` tests `this.mmode` at five places (2134, 2168, 2185, 2191, 2209). All five are in link export and
undo-history handling (keep the solver's undo, save the timer, a custom answer message). None changes how a
tool draws. `main.js` tests it at three (801, 829, 2140: key handling and the Sudoku box selection).

So no engine work is needed to enter givens. The split (#9) matters for a different reason: the dialogs below
reach the engine through page element ids, which is the coupling #9 removes.

## What `set_solvemode` hides (general.js:3155-3212)

This one function is the list of what solve mode takes away. Each line is something setter mode gives back.

| Hidden in solve mode | What it is | Setter-mode cost |
| --- | --- | --- |
| `pu_q_label`, `pu_a_label` | Problem / Solution switch | Small: one toggle setting `pu.mode.qa` |
| `newboard` | New grid dialog | Large: 14 grid types, each with its own size fields (`create_newboard`, general.js:198-423) |
| `rotation` | Rotate / flip / transform | Medium |
| `mo_board_lb` | Box mode (move the grid's edges) | Small: the catalog picks it up (below) |
| `sub_number2_lb`, `sub_number4_lb`, `sub_number11_lb` | Number's Arrow, Tapa, Killer sub-modes | Small: the catalog picks them up |
| `visibility_button0`, `visibility_button` | Hide layers while editing | Small |
| `input_url` | Load: a Penpa+ or puzz.link link only (`import_url`); Penpa+ only writes .pp / .gmp (`make_ppfile`, `make_gmpfile`) and has no file reader | Medium: `puzzlink.js` is 3,054 lines, already loaded |
| `save_settings_lb`, `mousemiddle_settings_*` | Saved setter settings, middle-button action | Small |
| `save6texttitle`, `custom_message` | Custom answer message | Small |
| `closeBtn_save5` | Answer check: pick which layers count, generate | Large: `make_solution` (class_p.js ~2606-3012) reads its options from page checkboxes |
| `constraints`, `constraints_settings_opt` | Constraint presets (`constraints.js`, 257 lines, select2) | Medium |
| `address_solve` | The solve link (setter shares it) | Part of Share |

Not hidden by `set_solvemode` but setter-only all the same: the Share dialog's edit, clone and contest links
(`savetext_edit` / `_clone` / `_comp` / `_withsolution`, general.js:1577-1606), the title, author, source,
rules and genre fields (`saveinfo*`), and Tab settings (which modes the link offers).

## What the solve page already gives a setter

- The tool catalog (engine_bridge.js:727 on) is read from Penpa+'s mode radios and skips any hidden one
  (`hiddenInPenpa`, 800). Outside solve mode those six tools are not hidden, so the catalog lists them with
  no new code. The Mode tree, pins, Recent and keys follow.
- Change Size (#274), Settings, the desk and its cards, undo and redo, the board view and zoom.
- An edit link is turned away today: `reopenInSolveMode` (engine_bridge.js:343, called at 401) reloads it as
  its solve link. A setter page starts by not doing that.

## Three ways in, by size

1. **A Problem/Solution toggle on solve.html, through the Bridge.** Let an edit link stay in edit mode, add
   the toggle, let the catalog surface the six tools, and reuse Penpa+'s own Share, New grid and answer-check
   dialogs unstyled. A few tickets. Against the ruling on #279 (build on the Engine API after the split, so
   the setter UI is not reworked twice, Chris, 2026-11-17).
2. **The #279 plan: setter UI on the Engine API, after #9.** New grid, Share and info, answer check, Load,
   constraints, transform, all rebuilt as cards and dialogs. About 8-13 tickets: the switch (1), New grid (1-2,
   square, Sudoku and Kakuro first), Share and info (1-2), the answer check (1-2), constraints, transform,
   visibility, custom message and Tab set (2-3), Load (0-1, `docs/ui/paste-link.js` already reads links),
   setter recordings (1-2). Well under the map's "the solve MVP again" (2026-11-17), which predates the desk,
   cards, Mode tree, pins, Recent, keys and Settings the setter page reuses. The large cost is the split it
   waits on, not the setter UI. Blocked: #9 is open, `class_p.js` is not yet owned (no `.gitattributes` line).
3. **Hybrid**: path 1 for drawing givens and the solution now (the toggle and the catalog are thin and outlive
   the split), path 2 for the dialogs. Its cost is the Bridge seam for the toggle, small, redone at the split.

## Largest single risks

- **The answer check.** `make_solution` reads which layers count from checkboxes, and its AND/OR branches
  already disagree (`research/class-p-split-inventory.md`). A setter UI cannot build this on the Bridge
  without touching the page coupling #9 is meant to remove.
- **New grid across 14 types.** Each type has its own size and option fields; the solve page so far handles
  square, Sudoku and Kakuro best (Board coordinates, crop).
- **Tests.** The Safety net records solving only; setter recordings and expected files are new (#279 item 6).

## Ruling (Chris, 2026-12-06)

Path 3's shape: setter mode is built now as the fork's own cards and dialogs over new Bridge calls, never on
Penpa+'s own setter dialogs. The answer-check setup is built now too, through one Bridge call that ticks the
hidden `#answersetting` checkboxes (as a link's load does, general.js:2362-2378); "Largest single risks" overstated
the checkbox coupling as a reason to wait. Recorded on #279.
