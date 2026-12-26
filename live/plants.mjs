// Planted bugs that measure the recordings: each plant is a one-line change to a file of `docs/js/`, served in
// place of the real file while recordings replay, so the files on disk never hold a bug. A plant is caught when a
// replay of some recording fails on it. Not a check itself, so `live/**/*.live.mjs` skips it.
//
// Each plant has an `id`, the `bug` in words, its `file` under `docs/js/`, and a `find` and `replace` of one line's
// text. `handler`, when given, names the method of `class_p.js` the change is in, and `find` is searched for in that
// method alone. `audit` names the finding of `research/fork-audit-2026-11.md` whose fix the plant undoes.
//
// `SHARE_PLANTS`, for the readers of the Share fields, are caught by `live/share-fields.live.mjs`.
//
// `FIELD_PLANTS`, for the readers of the other forms' state on Puzzle, are caught by `live/form-fields.live.mjs`.
//
// `SOLUTION_PLANTS`, for what the answer check collects, are caught by `live/make-solution.live.mjs`.
//
// `STACK_PLANTS`, for the history stacks a link holds, are caught by `live/link-stacks.live.mjs`.
//
// `NEW_GRID_PLANTS`, for the readers of the New grid state on Puzzle, are caught by `live/new-grid-state.live.mjs`.
//
// `MODE_PLANTS`, for the calls that pick a sub-mode or style, are caught by `live/mode-values*.live.mjs`.
//
// `TABLE_PLANTS`, for the tool table and what `engine.listTools()` takes from it, are caught by `live/tool-table.live.mjs`.
//
// `SETTING_PLANTS`, for the reads of the settings handed to Puzzle and for what the page supplies the engine, are caught by
// `live/handed-settings.live.mjs`. `nth` picks one of several same `find`s in a scope.
//
// `UI_PLANTS` are the same for the solve UI, a `file` under `docs/ui/`, caught by the UI fuzz
// rather than by a recording, so `npm run measure` does not hunt them.
import { readFile } from 'node:fs/promises'
import { Script } from 'node:vm'
import { jsRequest, openPenpa } from './page.mjs'
import { readExpected, readRecording } from './recordings.mjs'
import { methodStart, replay } from './replay.mjs'

const DOCS = new URL('../docs/', import.meta.url)

const auditPrefix = (audit) => `audit-${audit.toLowerCase()}-`

export const PLANTS = [
  // One per handler a solve mode can reach, and a second in `key_number`, whose modes take digits in different ways.
  {
    id: 'surface-right-click-paints-left',
    bug: 'a right click in Surface paints the left button\'s colour',
    file: 'class_p.js',
    handler: 'mouse_surface',
    find: 'this.re_surfaceR(num);',
    replace: 'this.re_surface_twobutton(num);'
  },
  {
    id: 'line-drag-draws-nothing',
    bug: 'a drag in Line draws no segment',
    file: 'class_p.js',
    handler: 'mouse_line',
    find: 'this.re_linemove(num);',
    replace: ''
  },
  {
    id: 'line-free-release-draws-nothing',
    bug: 'releasing a Line Free drag draws no line',
    file: 'class_p.js',
    handler: 'mouse_linefree',
    find: 'this.re_lineup_free(num);',
    replace: ''
  },
  {
    id: 'line-helper-on-right-click',
    bug: 'Line Helper (x) marks on a right click instead of a left one',
    file: 'class_p.js',
    handler: 'mouse_lineX',
    find: 'if (this.mouse_mode === "down_left") {',
    replace: 'if (this.mouse_mode === "down_right") {'
  },
  {
    id: 'edge-drag-draws-nothing',
    bug: 'a drag in Edge draws no segment',
    file: 'class_p.js',
    handler: 'mouse_lineE',
    find: 'this.re_linemoveE(num);',
    replace: ''
  },
  {
    id: 'edge-free-release-draws-nothing',
    bug: 'releasing an Edge Free drag draws no line',
    file: 'class_p.js',
    handler: 'mouse_lineEfree',
    find: 'this.re_lineEup_free(num);',
    replace: ''
  },
  {
    id: 'edge-helper-on-right-click',
    bug: 'Edge Helper (x) marks on a right click instead of a left one',
    file: 'class_p.js',
    handler: 'mouse_lineEX',
    find: 'if (this.mouse_mode === "down_left") {',
    replace: 'if (this.mouse_mode === "down_right") {'
  },
  {
    id: 'wall-drag-draws-nothing',
    bug: 'a drag in Wall draws no wall',
    file: 'class_p.js',
    handler: 'mouse_wall',
    find: 'this.re_wallmove(num);',
    replace: ''
  },
  {
    id: 'number-cursor-off-by-one',
    bug: 'a left click in Number Arrow puts the cursor on the next point',
    file: 'class_p.js',
    handler: 'mouse_number',
    find: 'this.lasty = y;\n            this.cursol = num;',
    replace: 'this.lasty = y;\n            this.cursol = num + 1;'
  },
  {
    id: 'number-corner-cursor-off-by-one',
    bug: 'a left click in Number 1/4 or Side puts the cursor on the next corner or side',
    file: 'class_p.js',
    handler: 'mouse_numberS',
    find: 'this.cursolS = num;\n\n',
    replace: 'this.cursolS = num + 1;\n\n'
  },
  {
    id: 'sudoku-click-keeps-selection',
    bug: 'a click without Ctrl in Sudoku adds to the selection instead of replacing it',
    file: 'class_p.js',
    handler: 'mouse_sudoku',
    find: 'if (!ctrl_key) {\n                this.selection = [];',
    replace: 'if (ctrl_key) {\n                this.selection = [];'
  },
  {
    id: 'shape-cursor-off-by-one',
    bug: 'a left click in Shape puts the cursor on the next point',
    file: 'class_p.js',
    handler: 'mouse_symbol',
    find: 'if (this.mouse_mode === "down_left") {\n            this.cursol = num;',
    replace: 'if (this.mouse_mode === "down_left") {\n            this.cursol = num + 1;'
  },
  {
    id: 'cage-click-adds-no-cell',
    bug: 'a click in Cage Killer adds no cell to the cage',
    file: 'class_p.js',
    handler: 'mouse_cage',
    find: 'if (num_index === -1) {\n                    this.cageselection.push(num);',
    replace: 'if (num_index !== -1) {\n                    this.cageselection.push(num);'
  },
  {
    id: 'special-drag-extends-nothing',
    bug: 'a drag in Special does not extend the shape past its first cell',
    file: 'class_p.js',
    handler: 'mouse_special',
    find: 'this.re_special(num, this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0]);',
    replace: ''
  },
  {
    id: 'move-drag-moves-nothing',
    bug: 'a drag in Move moves nothing',
    file: 'class_p.js',
    handler: 'mouse_move',
    find: 'this.re_movemove(num);',
    replace: ''
  },
  {
    id: 'composite-black-dot-as-black-white',
    bug: 'the Composite Black/dot tool acts as Black/white',
    file: 'class_p.js',
    handler: 'mouse_combi',
    find: 'case "blpo":\n                    this.re_combi_blpo(num);',
    replace: 'case "blpo":\n                    this.re_combi_blwh(num);'
  },
  {
    id: 'multicolor-digit-paints-nothing',
    bug: 'a digit in Multicolor adds its colour to no cell',
    file: 'class_p.js',
    handler: 'key_number',
    find: 'if (!remove)',
    replace: 'if (remove)'
  },
  {
    id: 'number-nine-takes-no-second-digit',
    bug: 'a digit typed after a 9 in Number replaces it instead of making a two-digit number',
    file: 'class_p.js',
    handler: 'key_number',
    find: 'if (con >= 1 && con <= 9 && this[this.mode.qa].number[k][2] != "7") {',
    replace: 'if (con >= 1 && con <= 8 && this[this.mode.qa].number[k][2] != "7") {'
  },
  {
    id: 'multicolor-delete-keeps-colour',
    bug: 'Delete in Multicolor leaves the selection\'s colour',
    file: 'class_p.js',
    handler: 'key_space',
    find: 'if (this[this.mode.qa].surface[k])',
    replace: 'if (false)'
  },
  {
    id: 'ctrl-space-keeps-number',
    bug: 'Ctrl+Space in Number or Shape leaves the cell\'s number',
    file: 'class_p.js',
    handler: 'key_shiftspace',
    find: 'delete this[this.mode.qa].number[this.cursol];',
    replace: ''
  },
  {
    id: 'backspace-corner-drops-two',
    bug: 'Backspace in Number 1/4 or Side deletes two characters',
    file: 'class_p.js',
    handler: 'key_backspace',
    find: 'number = this[this.mode.qa].numberS[k][0].slice(0, -1);',
    replace: 'number = this[this.mode.qa].numberS[k][0].slice(0, -2);'
  },
  {
    id: 'or-answer-empty-category-solves',
    bug: 'an empty OR answer category counts as solved',
    file: 'class_p.js',
    audit: 'C1',
    find: 'if (author_sol && this.solution[i].length > 0) {',
    replace: 'if (author_sol) {'
  },
  {
    id: 'tracking-parameter-hides-link',
    bug: 'a tracking parameter in the query hides the puzzle in the hash',
    file: 'general.js',
    audit: 'C4',
    find: 'if (!/(^|&)p=/.test(urlParam)) {',
    replace: 'if (!urlParam && location.hash) {'
  },
  {
    id: 'alphabet-box-check-throws-on-digit',
    bug: 'the box check of an alphabet sudoku throws on a digit',
    file: 'conflicts.js',
    audit: 'C7',
    find: 'if (String(el2).toLowerCase() === String(el).toLowerCase())',
    replace: 'if (el2.toLowerCase() === el.toLowerCase())'
  },
  {
    id: 'consecutive-every-symbol-a-bar',
    bug: 'the consecutive checker treats every edge symbol as a bar',
    file: 'conflicts.js',
    audit: 'C13',
    find: 'if (!Array.isArray(symbol) || (symbol[1] !== "bars_G" && symbol[1] !== "circle_SS")) {',
    replace: 'if (!Array.isArray(symbol) && (symbol[1] !== "bars_G" || symbol[1] !== "circle_SS")) {'
  },
  {
    id: 'sudoku-conflicts-only-on-9x9',
    bug: 'the sudoku conflict checker runs only on 9x9',
    file: 'conflicts.js',
    audit: 'C14',
    find: 'if (!box || data[0].length !== n) {',
    replace: 'if (n !== 9 || data[0].length !== n) {'
  },
  // Setter-only tools, which only the setter recordings reach.
  {
    id: 'box-click-keeps-the-cell',
    bug: 'a click in Box on a cell of the grid leaves it in',
    file: 'class_p.js',
    handler: 're_board',
    find: 'this.centerlist.splice(index, 1);',
    replace: ''
  },
  {
    id: 'move-release-not-logged',
    bug: 'a Move drag released on the board cannot be undone',
    file: 'class_p.js',
    handler: 'mouse_move',
    find: 'this.record("move", [this.start_point, num]);',
    replace: ''
  },
  {
    id: 'undo-restores-nothing',
    bug: 'undo leaves the cell as it was drawn',
    file: 'class_p.js',
    handler: 'undo',
    find: 'this[pu_mode][a[0]][a[1]] = JSON.parse(a[2]); //JSON.parse with decode',
    replace: ''
  },
  {
    id: 'undo-leaves-the-cell',
    bug: 'undo does not take away a cell it drew',
    file: 'class_p.js',
    handler: 'undo',
    find: 'delete this[pu_mode][a[0]][a[1]];',
    replace: ''
  },
  {
    id: 'undo-cannot-be-redone',
    bug: 'a step that is undone cannot be redone',
    file: 'class_p.js',
    handler: 'undo',
    find: 'stacks.command_redo.push([a[0], a[1], this[pu_mode][a[0]][a[1]], pu_mode].concat(a_45));',
    replace: ''
  },
  {
    id: 'undo-takes-the-whole-history',
    bug: 'one undo takes every group of a step with it',
    file: 'class_p.js',
    handler: 'undo',
    find: 'if (a[4] != groupindex) { // If part of different group, stop',
    replace: 'if (false) {'
  },
  {
    id: 'undo-leaves-the-list-item',
    bug: 'undo leaves a thermometer, arrow or cage list item in place',
    file: 'class_p.js',
    handler: 'undo',
    find: 'this[pu_mode][a[0]].pop(), pu_mode].concat(a_45));',
    replace: 'null, pu_mode].concat(a_45));'
  },
  {
    id: 'undo-move-stays',
    bug: 'undoing a Move leaves the cell where it went',
    file: 'class_p.js',
    handler: 'undo',
    find: 'this[pu_mode][i][a[1][i]] = this[pu_mode][i][a[2]];',
    replace: ''
  },
  {
    id: 'undo-edge-delete-in-wrong-layer',
    bug: 'undoing an erased edge line looks in the answer layer',
    file: 'class_p.js',
    handler: 'undo',
    find: 'pu_mode = "pu_q";',
    replace: ''
  },
  {
    id: 'undo-not-kept-for-live-replay',
    bug: 'an undo is left out of the live replay',
    file: 'class_p.js',
    handler: 'undo',
    find: 'stacks.command_replay.push(a_replay);',
    replace: ''
  },
  {
    id: 'redo-restores-nothing',
    bug: 'redo leaves the cell as it was undone',
    file: 'class_p.js',
    handler: 'redo',
    find: 'this[pu_mode][a[0]][a[1]] = a[2];',
    replace: ''
  },
  {
    id: 'redo-leaves-the-cell',
    bug: 'redo does not take away a cell',
    file: 'class_p.js',
    handler: 'redo',
    find: 'delete this[pu_mode][a[0]][a[1]];',
    replace: ''
  },
  {
    id: 'redo-cannot-be-undone',
    bug: 'a step that is redone cannot be undone again',
    file: 'class_p.js',
    handler: 'redo',
    find: 'stacks.command_undo.push([a[0], a[1], JSON.stringify(this[pu_mode][a[0]][a[1]]), pu_mode].concat(a_45));',
    replace: ''
  },
  {
    id: 'redo-takes-the-whole-history',
    bug: 'one redo takes every group of a step with it',
    file: 'class_p.js',
    handler: 'redo',
    find: 'if (a[4] != groupindex) { // if part of different group, stop',
    replace: 'if (false) {'
  },
  {
    id: 'redo-leaves-the-list-item',
    bug: 'redo leaves a thermometer, arrow or cage list item out',
    file: 'class_p.js',
    handler: 'redo',
    find: 'this[pu_mode][a[0]].push(a[2]);',
    replace: ''
  },
  {
    id: 'redo-edge-delete-in-wrong-layer',
    bug: 'redoing an erased edge line looks in the answer layer',
    file: 'class_p.js',
    handler: 'redo',
    find: 'pu_mode = "pu_q";',
    replace: ''
  },
  {
    id: 'redo-not-kept-for-live-replay',
    bug: 'a redo is left out of the live replay',
    file: 'class_p.js',
    handler: 'redo',
    find: 'stacks.command_replay.push(a);',
    replace: ''
  },
  {
    id: 'record-keeps-no-history',
    bug: 'a cell drawn is not put in the history',
    file: 'class_p.js',
    handler: 'record',
    find: 'push(num, json, color_json, store);',
    replace: ''
  },
  {
    id: 'record-keeps-no-empty-cell',
    bug: 'a cell drawn on an empty cell is not put in the history',
    file: 'class_p.js',
    handler: 'record',
    find: 'push(num, null, null, store);',
    replace: ''
  },
  {
    id: 'record-keeps-no-list-item',
    bug: 'a thermometer, arrow or cage started is not put in the history',
    file: 'class_p.js',
    handler: 'record',
    find: 'push(num, null, null, pu_mode, (answer || arr === "killercages") ? [groupcounter] : []);',
    replace: ''
  },
  {
    id: 'record-keeps-no-move',
    bug: 'a Move is not put in the history',
    file: 'class_p.js',
    handler: 'record',
    find: 'push(num[0], num[1], num[1], pu_mode); //num[0]:start_point num[1]:to_point',
    replace: ''
  },
  {
    id: 'record-keeps-redo',
    bug: 'a new step leaves the redo history standing',
    file: 'class_p.js',
    handler: 'record',
    find: 'stacks.command_redo = new Stack();',
    replace: ''
  },
  {
    id: 'record-edge-delete-in-wrong-layer',
    bug: 'an erased edge line is recorded from the answer layer',
    file: 'class_p.js',
    handler: 'record',
    find: 'const store = (answer && arr === "deletelineE") ? "pu_q" : pu_mode;',
    replace: 'const store = pu_mode;'
  },
  {
    id: 'record-forgets-the-group',
    bug: 'a grouped step is recorded without its group',
    file: 'class_p.js',
    handler: 'record',
    find: 'const group = (answer || groupcounter !== 0) ? [groupcounter] : [];',
    replace: 'const group = [];'
  }
]

// Solve-UI bugs, each with the UI fuzz's hunt for it: the `focus` it draws more of, the error that names the rule it breaks
// (`caughtBy`) and the step its shrunk list ends on (`last`).
export const UI_PLANTS = [
  {
    id: 'pin-keys-x-and-c-swapped',
    bug: 'pin keys X and C select each other\'s pin, each chip still showing its own key',
    file: 'pins.js',
    find: 'const SHORTCUT_SLOT_BY_CODE = { KeyZ: 0, KeyX: 1, KeyC: 2, KeyV: 3, KeyB: 4, KeyN: 5 }',
    replace: 'const SHORTCUT_SLOT_BY_CODE = { KeyZ: 0, KeyX: 2, KeyC: 1, KeyV: 3, KeyB: 4, KeyN: 5 }',
    focus: ['pinned'],
    caughtBy: /^rules? broken after step \d+ \(.*\): pin-keys-select-their-pin: pressing [XC] left /,
    last: /^press pin key [XC]/
  }
]

function scopeOf (source, plant) {
  if (!plant.handler) return { start: 0, end: source.length }
  const start = source.search(methodStart(plant.handler))
  if (start === -1) throw new Error(`${plant.id}: no method ${plant.handler} in ${plant.file}`)
  const close = source.slice(start).search(/^ {4}\}\r?$/m)
  if (close === -1) throw new Error(`${plant.id}: ${plant.handler} has no closing brace`)
  return { start, end: start + close }
}

// `source`, the text of `plant.file`, with the plant's change made. Throws unless `find` occurs exactly once in its
// scope, or, with `nth` given, at least `nth + 1` times (the plant then changes that one, counted from 0, and is not
// refused when another such line is added before it), so a plant whose line upstream changed is refused rather than run as a plant that changes nothing, and unless
// the planted file still parses, since a file that does not parse fails every replay whatever the plant meant.
export function plantIn (source, plant) {
  const { start, end } = scopeOf(source, plant)
  const scope = source.slice(start, end)
  // `find` and `replace` are written with `\n`; `class_p.js` and `general.js` end their lines with `\r\n`.
  const eol = source.includes('\r\n') ? '\r\n' : '\n'
  const [find, replace] = [plant.find, plant.replace].map((text) => text.replaceAll('\n', eol))
  let at = scope.indexOf(find)
  for (let i = 0; i < (plant.nth ?? 0) && at !== -1; i++) at = scope.indexOf(find, at + 1)
  if (at === -1) throw new Error(`${plant.id}: its line is not in ${plant.handler ?? plant.file}`)
  if (plant.nth === undefined && scope.indexOf(find, at + 1) !== -1) throw new Error(`${plant.id}: its line is in ${plant.handler ?? plant.file} more than once`)
  const planted = source.slice(0, start + at) + replace + source.slice(start + at + find.length)
  try {
    // eslint-disable-next-line no-new -- the constructor throws on a syntax error, which is the check
    new Script(planted, { filename: plant.file })
  } catch (e) {
    throw new Error(`${plant.id}: ${plant.file} does not parse with it in: ${e.message}`)
  }
  return planted
}

// What `act` does on a page opened on `query`, with `plant` in place of its file if one is given.
export async function withPlanted (browser, plant, query, act, options = {}) {
  const { context, page } = await openPenpa(browser, query, { served: true, setup: plant && await plantSetup(plant), ...options })
  try {
    return await act(page)
  } finally {
    await context.close()
  }
}

export async function plantSetup (plant, dir = 'js', request = jsRequest(plant.file)) {
  const body = plantIn(await readFile(new URL(`${dir}/${plant.file}`, DOCS), 'utf8'), plant)
  return (context) => context.route(request, (route) => route.fulfill({ contentType: 'text/javascript', body }))
}

export const uiPlantSetup = (plant) => plantSetup(plant, 'ui', new RegExp(`/ui/${plant.file.replace(/\./g, '\\.')}(\\?|$)`))

export function auditRecordings (plant, ids) {
  return plant.audit ? ids.filter((id) => id.split('/').pop().startsWith(auditPrefix(plant.audit))) : []
}

function huntOrder (plant, ids) {
  const own = auditRecordings(plant, ids)
  return [...own, ...ids.filter((id) => !own.includes(id))]
}

export async function inLanes (items, lanes, work, stop = () => false) {
  let next = 0
  const lane = async () => {
    while (!stop() && next < items.length) await work(items[next++])
  }
  await Promise.all(Array.from({ length: lanes }, lane))
}

// The first line of the error `replay` throws for a step the page threw at, which a plant can cause; any other throw
// (a page that never loaded, a closed browser) is the harness's.
const STEP_THREW = /^.*: step \d+ \(.*\) could not be replayed: /

// Replays the recordings `ids` with `plant` in, in `huntOrder`, `lanes` at once, until one is caught: its replay
// differs from its expected file, fails its round trip or its final board, throws at a step, or raises a page error.
// Returns `caught`, that recording's id (null when none was caught), `why`, the first line of its report, page error
// or throw, `error`, the first line of a harness error that stopped the hunt (null when none did), and `replayed`, how
// many replays ran. A recording with no expected file rejects the hunt, never counts as a catch. `read` swaps the two file
// reads, so a test can make one settle before the other.
export async function hunt (browser, plant, ids, { lanes = 1, read = { recording: readRecording, expected: readExpected } } = {}) {
  const setup = await plantSetup(plant)
  let replayed = 0
  let caught = null
  let why = null
  let error = null
  await inLanes(huntOrder(plant, ids), lanes, async (id) => {
    replayed++
    // In order, not Promise.all: for an id with neither file both reads reject, and the first to settle would be thrown.
    const recording = await read.recording(id)
    const expected = await read.expected(id)
    let failure
    try {
      const { report, errors } = await replay(browser, recording, { id, expected, served: true, setup })
      failure = report ?? errors[0]
    } catch (e) {
      if (!STEP_THREW.test(e.message.split('\n')[0])) {
        error ??= `${id}: ${e.message.split('\n')[0]}`
        return
      }
      failure = e.message
    }
    if (failure && !caught) {
      caught = id
      why = failure.split('\n')[0]
    }
  }, () => caught || error)
  return { caught, why, error, replayed }
}

// Planted bugs in the readers of the Share fields on Puzzle, each caught by the `scenario` of `live/share-fields.live.mjs`
// it names rather than by a recording, so `npm run measure` does not hunt them.
export const SHARE_PLANTS = [
  {
    id: 'file-name-ignores-the-title',
    bug: 'the download file name leaves out the title',
    file: 'general.js',
    find: 'let name = \'penpa-\' + author + \'-\' + title;',
    replace: 'let name = \'penpa-\' + author + \'-\';',
    scenario: 'file name'
  },
  {
    id: 'shortcut-has-no-name',
    bug: 'a Linux shortcut file is named without the title',
    file: 'general.js',
    find: 'var puzTitle = pu.share_info.title;',
    replace: 'var puzTitle = \'\';',
    scenario: 'desktop shortcut'
  },
  {
    id: 'picture-has-no-title',
    bug: 'the picture with text leaves out the title',
    file: 'class_p.js',
    find: '\'Title: \' + this.share_info.title',
    replace: '\'Title: \'',
    scenario: 'picture with text'
  },
  {
    id: 'picture-has-no-author',
    bug: 'the picture with text leaves out the author',
    file: 'class_p.js',
    find: '(\'Author: \' + this.share_info.author)',
    replace: '(\'Author: \')',
    scenario: 'picture with text'
  },
  {
    id: 'picture-has-no-rules',
    bug: 'the picture with text leaves out the rules',
    file: 'class_p.js',
    find: 'let puzzleRules = this.share_info.rules;',
    replace: 'let puzzleRules = \'\';',
    scenario: 'picture with text'
  },
  {
    id: 'new-board-drops-the-fields',
    bug: 'a new board loses the Share fields',
    file: 'class_p.js',
    find: ', ...globalThis.pu?.share_info };',
    replace: ' };',
    scenario: 'a new board keeps them'
  },
  {
    id: 'replay-has-no-solver',
    bug: 'a replay link leaves out the solver\'s name',
    file: 'class_p.js',
    find: '\'sname\': this.share_info.solver,',
    replace: '\'sname\': \'\',',
    scenario: 'replay solver name'
  },
  {
    id: 'genre-ignores-the-title',
    bug: 'an old link gets no genre from its title',
    file: 'general.js',
    find: 'let title = pu.share_info.title;',
    replace: 'let title = \'\';',
    scenario: 'genre from title'
  },
  {
    id: 'solved-shows-default-message',
    bug: 'a solver is told the default message, not the setter\'s',
    file: 'class_p.js',
    find: 'DOMPurify.sanitize(this.share_info.message)',
    replace: 'DOMPurify.sanitize(\'\')',
    scenario: 'solved message'
  }
]

// Planted bugs in the calls that pick a mode's sub-mode and style, each caught by the `scenario` of
// `live/mode-values.live.mjs` or `mode-values-engine.live.mjs` it names rather than by a recording, so `npm run measure` does not hunt them.
export const MODE_PLANTS = [
  {
    id: 'mode-set-forgets-the-sub-mode',
    bug: 'switching modes presses the first sub-mode, not the remembered one',
    file: 'class_p.js',
    handler: 'mode_set',
    find: 'this.submode_check(mode, this.mode[this.mode.qa][mode][0], true);',
    replace: "this.submode_check(mode, '1', true);",
    scenario: 'remembered'
  },
  {
    id: 'mode-set-forgets-the-style',
    bug: 'switching modes presses the first style, not the remembered one',
    file: 'class_p.js',
    handler: 'mode_set',
    find: 'this.stylemode_check(mode, style);',
    replace: 'this.stylemode_check(mode, 1);',
    scenario: 'remembered'
  },
  {
    id: 'sub-mode-button-without-its-mode',
    bug: 'a sub-mode call looks for a button that does not exist',
    file: 'class_p.js',
    handler: 'submode_check',
    find: "const name = 'sub_' + mode + submode;",
    replace: "const name = 'sub_' + submode;",
    scenario: 'values'
  },
  {
    id: 'sub-mode-kept-as-a-number',
    bug: 'a sub-mode given as a number is stored as one',
    file: 'class_p.js',
    handler: 'submode_check',
    find: '= String(submode);',
    replace: '= submode;',
    scenario: 'values'
  },
  {
    id: 'style-button-without-its-set',
    bug: 'a style call looks for a button that does not exist',
    file: 'class_p.js',
    handler: 'stylemode_check',
    find: "const name = 'st_' + styleSet + style;",
    replace: "const name = 'st_' + style;",
    scenario: 'values'
  },
  {
    id: 'style-kept-as-a-string',
    bug: 'a style given as a string is stored as one',
    file: 'class_p.js',
    handler: 'stylemode_check',
    find: '= parseInt(style, 10);',
    replace: '= style;',
    scenario: 'values'
  },
  {
    id: 'composite-line-default-style',
    bug: 'a Composite line tool with no style starts blue, not green',
    file: 'class_p.js',
    handler: 'subcombimode',
    find: "this.stylemode_check('line', 3);",
    replace: "this.stylemode_check('line', 2);",
    scenario: 'composite'
  },
  {
    id: 'composite-edge-default-style',
    bug: 'a Composite edge tool with no style presses no style button',
    file: 'class_p.js',
    handler: 'subcombimode',
    find: "this.stylemode_check('lineE', 3);",
    replace: '',
    scenario: 'composite'
  },
  {
    id: 'quick-shift-lends-centre',
    bug: 'a key typed just after Shift is let go writes a centre mark',
    file: 'main.js',
    find: 'shift_counter = 1;\n            pu.submode_hold("sudoku", "2");',
    replace: 'shift_counter = 1;\n            pu.submode_hold("sudoku", "3");',
    scenario: 'quickShift'
  },
  {
    id: 'held-shift-lends-centre',
    bug: 'a held Shift lends Centre',
    file: 'main.js',
    find: 'if (present_submode !== 2) {\n                        pu.submode_hold("sudoku", "2");',
    replace: 'if (present_submode !== 2) {\n                        pu.submode_hold("sudoku", "3");',
    scenario: 'holds'
  },
  {
    id: 'held-ctrl-lends-corner',
    bug: 'a held Ctrl lends Corner',
    file: 'main.js',
    find: 'if (present_submode !== 3) {\n                        pu.submode_hold("sudoku", "3");',
    replace: 'if (present_submode !== 3) {\n                        pu.submode_hold("sudoku", "2");',
    scenario: 'holds'
  },
  {
    id: 'shift-release-gives-normal',
    bug: 'letting Shift go picks Normal, not the sub-mode from before',
    file: 'main.js',
    find: 'if (isShiftKeyPressed(key)) {\n                if (present_submode) {\n                    pu.submode_hold("sudoku", present_submode);',
    replace: 'if (isShiftKeyPressed(key)) {\n                if (present_submode) {\n                    pu.submode_hold("sudoku", "1");',
    scenario: 'holds'
  },
  {
    id: 'ctrl-release-gives-normal',
    bug: 'letting Ctrl go picks Normal, not the sub-mode from before',
    file: 'main.js',
    find: 'if (isCtrlKeyPressed(key)) {\n                if (present_submode) {\n                    pu.submode_hold("sudoku", present_submode);',
    replace: 'if (isCtrlKeyPressed(key)) {\n                if (present_submode) {\n                    pu.submode_hold("sudoku", "1");',
    scenario: 'holds'
  },
  {
    id: 'multicolor-digit-presses-no-colour',
    bug: 'a digit in Multicolor leaves the colour button as it was',
    file: 'main.js',
    find: "pu.stylemode_check('surface', key);\n                    }",
    replace: "pu.stylemode_check('line', key);\n                    }",
    scenario: 'multicolorKeys'
  },
  {
    id: 'multicolor-alt-digit-presses-no-colour',
    bug: 'Alt and a digit in Multicolor leave the colour button as it was',
    file: 'main.js',
    find: "pu.stylemode_check('surface', key);\n                pu.key_number(key);\n            }\n        }",
    replace: "pu.stylemode_check('line', key);\n                pu.key_number(key);\n            }\n        }",
    scenario: 'multicolorAltKeys'
  },
  {
    id: 'surface-digit-keeps-the-colour',
    bug: 'a digit in Surface does not pick its colour',
    file: 'main.js',
    find: 'pressButton(surfaceCode, "stylemode_check");',
    replace: '',
    scenario: 'surfaceKey'
  },
  {
    id: 'tab-keeps-the-sub-mode',
    bug: 'Tab switches the mode but not the sub-mode',
    file: 'main.js',
    find: 'pressButton(mode_name, "submode_check");',
    replace: '',
    scenario: 'tab'
  },
  {
    id: 'letter-shortcut-keeps-the-sub-mode',
    bug: 'the X shortcut switches the mode but not the sub-mode',
    file: 'main.js',
    find: 'pressButton(sm, "submode_check");',
    replace: '',
    scenario: 'shortcut'
  },
  {
    id: 'sub-mode-click-does-nothing',
    bug: 'a click on a sub-mode button does nothing',
    file: 'main.js',
    find: 'pressButton(eventTarget.id.slice(0, -3), "submode_check");',
    replace: '',
    scenario: 'clicks'
  },
  {
    id: 'style-click-does-nothing',
    bug: 'a click on a style button does nothing',
    file: 'main.js',
    find: 'pressButton(e.target.id.slice(0, -3), "stylemode_check");',
    replace: '',
    scenario: 'clicks'
  },
  {
    id: 'multicolor-click-presses-no-colour',
    bug: 'a click on a Multicolor colour leaves its button as it was',
    file: 'main.js',
    find: "pu.stylemode_check('surface', key);\n            pu.key_number(key);\n            e.preventDefault();",
    replace: "pu.stylemode_check('line', key);\n            pu.key_number(key);\n            e.preventDefault();",
    scenario: 'multicolorClick'
  },
  {
    id: 'gokigen-import-keeps-normal-edges',
    bug: 'an imported Slant opens on Edge Normal',
    file: 'puzzlink.js',
    find: 'pu.submode_check("lineE", "2");',
    replace: 'pu.submode_check("lineE", "1");',
    scenario: 'gokigen'
  },
  {
    id: 'tontti-import-keeps-normal-line',
    bug: 'an imported Tonttiraja opens on Line Normal',
    file: 'puzzlink.js',
    find: 'pu.submode_check("line", "5");',
    replace: 'pu.submode_check("line", "1");',
    scenario: 'tontti'
  },
  {
    id: 'set-tool-picks-the-first-sub-mode',
    bug: "setTool picks a mode's first sub-mode, whatever was asked",
    file: 'engine_bridge.js',
    find: 'pu.submode_check(mode, submode, true)',
    replace: "pu.submode_check(mode, '1', true)",
    scenario: 'everyTool'
  },
  {
    id: 'set-tool-takes-the-mode-as-the-style-set',
    bug: 'setTool picks no style in Multicolor or Composite',
    file: 'engine_bridge.js',
    find: 'pu.stylemode_check(styleBoxOf(mode, submode), style)',
    replace: 'pu.stylemode_check(mode, style)',
    scenario: 'everyTool'
  },
  {
    id: 'swatch-takes-the-first-colour',
    bug: 'a Multicolor swatch paints and keeps the first colour, not the one pressed',
    file: 'engine_bridge.js',
    find: 'pu.key_number(String(style))',
    replace: "pu.key_number('1')",
    scenario: 'swatch'
  },
  {
    id: 'killer-cage-read-as-free',
    bug: 'a press in Cage Killer starts no killer cage',
    file: 'class_p.js',
    handler: 'mouse_cage',
    find: 'if (submode === "1")',
    replace: 'if (submode === "0")',
    scenario: 'cage'
  },
  {
    id: 'free-cage-read-as-nothing',
    bug: 'a press in Cage Free starts no line',
    file: 'class_p.js',
    handler: 'mouse_cage',
    find: 'else if (submode === "2")',
    replace: 'else if (submode === "0")',
    scenario: 'cage'
  },
  {
    id: 'killer-cage-selection-not-drawn',
    bug: 'the cells picked for a killer cage are not highlighted',
    file: 'class_p.js',
    handler: 'draw_selection',
    find: 'this.mode[this.mode.qa].cage[0] === "1"',
    replace: 'false',
    scenario: 'cage'
  }
]

// Planted bugs in the tool list built from the tool table, each caught by the `scenario` of `live/tool-table.live.mjs`
// it names rather than by a recording, so `npm run measure` does not hunt them.
export const TABLE_PLANTS = [
  {
    id: 'grid-keeps-every-shape-group',
    bug: 'a grid type lists the Shape groups it leaves out',
    file: 'engine_bridge.js',
    find: "['ms1', 'ms3', 'ms4'].every((list) => gridOffers(list, group))",
    replace: 'true',
    scenario: 'tri'
  },
  {
    id: 'grid-keeps-every-shape',
    bug: 'a grid type lists the shapes it leaves out',
    file: 'engine_bridge.js',
    find: "rows.filter(([submode]) => gridOffers('ms', submode))",
    replace: 'rows',
    scenario: 'tri'
  },
  {
    id: 'grid-keeps-every-sub-mode',
    bug: 'a grid type lists the sub-modes it leaves out',
    file: 'engine_bridge.js',
    find: '!penpa_modes[pu.gridtype].sub.includes(id) || ',
    replace: '',
    scenario: 'tri'
  },
  {
    id: 'solve-link-keeps-the-setter-tools',
    bug: 'a solve link lists Box and the arrow numbers',
    file: 'engine_bridge.js',
    find: "pu.mmode === 'solve' && TOOL_TABLE.hidden.solve",
    replace: 'false',
    scenario: 'square'
  },
  {
    id: 'competitive-link-keeps-move',
    bug: 'a competitive link lists Move',
    file: 'engine_bridge.js',
    find: 'pu.comp && TOOL_TABLE.hidden.contest',
    replace: 'false',
    scenario: 'square'
  },
  {
    id: 'composite-edge-tool-takes-line-styles',
    bug: 'a Composite edge tool lists the line styles',
    file: 'tool_table.js',
    find: "{ submode: 'edgex', label: 'Edge x', styles: 'lineE' }",
    replace: "{ submode: 'edgex', label: 'Edge x', styles: 'line' }",
    scenario: 'composite'
  },
  {
    id: 'shape-styles-named-backwards',
    bug: 'a Shape style in front of lines is named as behind them',
    file: 'tool_table.js',
    find: "symbol: [[1, 'behind lines'], [2, 'in front of lines']],",
    replace: "symbol: [[1, 'in front of lines'], [2, 'behind lines']],",
    scenario: 'names'
  }
]

// Planted bugs in the readers of the answer check, the background, the orientation and the Tab set on Puzzle, each caught by the
// `scenario` of `live/form-fields.live.mjs` it names rather than by a recording, so `npm run measure` does not hunt them.
export const FIELD_PLANTS = [
  {
    id: 'a-new-board-drops-the-answer-check',
    bug: 'a new board loses the answer check',
    file: 'class_p.js',
    find: 'this.answer_check = new Set(globalThis.pu?.answer_check);',
    replace: 'this.answer_check = new Set();',
    scenario: 'a new board keeps the answer check'
  },
  {
    id: 'a-link-drops-the-answer-check',
    bug: 'a link does not tick its answer check',
    file: 'class_p.js',
    find: 'ticked[id] ? this.answer_check.add(id) : this.answer_check.delete(id)',
    replace: 'this.answer_check.delete(id)',
    scenario: 'one answer check round trip'
  },
  {
    id: 'an-answer-check-is-written-empty',
    bug: 'a link writes no ticked box',
    file: 'class_p.js',
    find: 'map(id => [id, this.answer_check.has(id)])',
    replace: 'map(id => [id, false])',
    scenario: 'one answer check round trip'
  },
  {
    id: 'a-several-check-reads-as-one',
    bug: 'a Several answers check is read as One answer',
    file: 'class_p.js',
    find: 'this.multisolution = none_and && this.answer_check_ticked(true).length > 0;',
    replace: 'this.multisolution = false;',
    scenario: 'several answers check round trip'
  },
  {
    id: 'the-popup-lists-no-layer',
    bug: 'the check popup lists no One answer layer',
    file: 'class_p.js',
    find: 'for (const id of this.answer_check_ticked(false)) {',
    replace: 'for (const id of []) {',
    scenario: 'the check popup lists the ticked layers'
  },
  {
    id: 'a-new-grid-keeps-the-answer-check',
    bug: 'a new grid starts with the last puzzle\'s answer check',
    file: 'engine_bridge.js',
    find: 'pu.answer_check.clear()',
    replace: '',
    scenario: 'a puzzle of its own starts unchecked'
  },
  {
    id: 'a-link-loses-the-background',
    bug: 'a link does not load its image',
    file: 'general.js',
    find: 'pu.update_bg_image_url(pu.bg_image_data.url ?? \'\');',
    replace: 'pu.update_bg_image_url(\'\');',
    scenario: 'background round trip'
  },
  {
    id: 'the-background-form-writes-nothing',
    bug: 'the Edit Background form\'s numbers are lost',
    file: 'main.js',
    find: 'pu.update_bg_image_attrs(bg_image_values())',
    replace: 'pu.update_bg_image_attrs({})',
    scenario: 'the Edit Background form writes the puzzle'
  },
  {
    id: 'the-background-form-loses-the-address',
    bug: 'the Edit Background form\'s address is lost',
    file: 'main.js',
    find: 'pu.update_bg_image_url(bg_image_box("url").value)',
    replace: 'pu.update_bg_image_url(\'\')',
    scenario: 'the Edit Background form writes the puzzle'
  },
  {
    id: 'any-orientation-is-taken',
    bug: 'a direction that does not exist is stored',
    file: 'class_p.js',
    find: 'if (Puzzle.ORIENTATIONS.includes(direction)) {',
    replace: 'if (direction) {',
    scenario: 'an unknown orientation is refused'
  },
  {
    id: 'no-orientation-is-taken',
    bug: 'no direction is stored',
    file: 'class_p.js',
    find: 'if (Puzzle.ORIENTATIONS.includes(direction)) {',
    replace: 'if (false) {',
    scenario: 'orientation round trip'
  },
  {
    id: 'a-new-board-drops-the-tab-set',
    bug: 'a new board loses the Tab set',
    file: 'class_p.js',
    find: 'this.tab_set = globalThis.pu?.tab_set ?? [];',
    replace: 'this.tab_set = [];',
    scenario: 'a new board keeps the tab set'
  },
  {
    id: 'a-link-drops-the-tab-set',
    bug: 'a link does not write its Tab set',
    file: 'class_p.js',
    find: 'text += JSON.stringify(this.tab_set)',
    replace: 'text += JSON.stringify([])',
    scenario: 'tab set round trip'
  },
  {
    id: 'a-link-does-not-load-the-tab-set',
    bug: 'a link does not load its Tab set',
    file: 'general.js',
    find: 'pu.tab_set = JSON.parse(rtext[6]);',
    replace: 'pu.tab_set = [];',
    scenario: 'tab set round trip'
  },
  {
    id: 'a-link-does-not-hide-other-tools',
    bug: 'a link\'s Tab set hides nothing',
    file: 'general.js',
    find: 'var user_choices = pu.tab_set;',
    replace: 'var user_choices = [];',
    scenario: 'a link with a tab set hides the other tools'
  },
  {
    id: 'the-tab-box-writes-nothing',
    bug: 'the Tab settings box does not set the Tab set',
    file: 'main.js',
    find: 'pu.tab_set = getValues(\'mode_choices\');',
    replace: '',
    scenario: 'the Tab settings box and the Tab key use the puzzle\'s set'
  },
  {
    id: 'the-tab-key-has-no-set',
    bug: 'the Tab key goes through no Tab set',
    file: 'main.js',
    find: 'let user_choices = pu.tab_set;',
    replace: 'let user_choices = [];',
    scenario: 'the Tab settings box and the Tab key use the puzzle\'s set'
  },
  {
    id: 'the-surface-box-is-not-read',
    bug: 'ticking the surface box alone checks nothing',
    file: 'class_p.js',
    find: 'asks("surface", "surface_exact")',
    replace: 'asks("surface_exact")',
    scenario: 'each One answer box checks its own layer'
  },
  {
    id: 'the-surface_exact-box-is-not-read',
    bug: 'ticking the surface_exact box alone checks nothing',
    file: 'class_p.js',
    find: 'asks("surface", "surface_exact")',
    replace: 'asks("surface")',
    scenario: 'each One answer box checks its own layer'
  },
  {
    id: 'the-loopline-box-is-not-read',
    bug: 'ticking the loopline box alone checks nothing',
    file: 'class_p.js',
    find: 'asks("loopline", "loopline_exact", "ignoreloopline")',
    replace: 'asks("loopline_exact", "ignoreloopline")',
    scenario: 'each One answer box checks its own layer'
  },
  {
    id: 'the-loopline_exact-box-is-not-read',
    bug: 'ticking the loopline_exact box alone checks nothing',
    file: 'class_p.js',
    find: 'asks("loopline", "loopline_exact", "ignoreloopline")',
    replace: 'asks("loopline", "ignoreloopline")',
    scenario: 'each One answer box checks its own layer'
  },
  {
    id: 'the-ignoreloopline-box-is-not-read',
    bug: 'ticking the ignoreloopline box alone checks nothing',
    file: 'class_p.js',
    find: 'asks("loopline", "loopline_exact", "ignoreloopline")',
    replace: 'asks("loopline", "loopline_exact")',
    scenario: 'each One answer box checks its own layer'
  },
  {
    id: 'the-loopedge-box-is-not-read',
    bug: 'ticking the loopedge box alone checks nothing',
    file: 'class_p.js',
    find: 'asks("loopedge", "loopedge_exact", "ignoreborder")',
    replace: 'asks("loopedge_exact", "ignoreborder")',
    scenario: 'each One answer box checks its own layer'
  },
  {
    id: 'the-loopedge_exact-box-is-not-read',
    bug: 'ticking the loopedge_exact box alone checks nothing',
    file: 'class_p.js',
    find: 'asks("loopedge", "loopedge_exact", "ignoreborder")',
    replace: 'asks("loopedge", "ignoreborder")',
    scenario: 'each One answer box checks its own layer'
  },
  {
    id: 'the-ignoreborder-box-is-not-read',
    bug: 'ticking the ignoreborder box alone checks nothing',
    file: 'class_p.js',
    find: 'asks("loopedge", "loopedge_exact", "ignoreborder")',
    replace: 'asks("loopedge", "loopedge_exact")',
    scenario: 'each One answer box checks its own layer'
  },
  {
    id: 'the-square-box-is-not-read',
    bug: 'ticking the square box alone checks nothing',
    file: 'class_p.js',
    find: 'if (asks("square")) {',
    replace: 'if (false) {',
    scenario: 'each One answer box checks its own layer'
  },
  {
    id: 'the-wall-box-is-not-read',
    bug: 'ticking the wall box alone checks nothing',
    file: 'class_p.js',
    find: 'if (asks("wall")) {',
    replace: 'if (false) {',
    scenario: 'each One answer box checks its own layer'
  },
  {
    id: 'the-number-box-is-not-read',
    bug: 'ticking the number box alone checks nothing',
    file: 'class_p.js',
    find: 'if (asks("number")) {',
    replace: 'if (false) {',
    scenario: 'each One answer box checks its own layer'
  },
  {
    id: 'the-circle-box-is-not-read',
    bug: 'ticking the circle box alone checks nothing',
    file: 'class_p.js',
    find: '["circle", "circle_M",',
    replace: '["none", "circle_M",',
    scenario: 'each One answer box checks its own layer'
  },
  {
    id: 'the-tri-box-is-not-read',
    bug: 'ticking the tri box alone checks nothing',
    file: 'class_p.js',
    find: '["tri", "tri",',
    replace: '["none", "tri",',
    scenario: 'each One answer box checks its own layer'
  },
  {
    id: 'the-arrow-box-is-not-read',
    bug: 'ticking the arrow box alone checks nothing',
    file: 'class_p.js',
    find: '["arrow", "arrow_S",',
    replace: '["none", "arrow_S",',
    scenario: 'each One answer box checks its own layer'
  },
  {
    id: 'the-battleship-box-is-not-read',
    bug: 'ticking the battleship box alone checks nothing',
    file: 'class_p.js',
    find: '["battleship", "battleship_B",',
    replace: '["none", "battleship_B",',
    scenario: 'each One answer box checks its own layer'
  },
  {
    id: 'the-star-box-is-not-read',
    bug: 'ticking the star box alone checks nothing',
    file: 'class_p.js',
    find: '["star", "star",',
    replace: '["none", "star",',
    scenario: 'each One answer box checks its own layer'
  },
  {
    id: 'the-tent-box-is-not-read',
    bug: 'ticking the tent box alone checks nothing',
    file: 'class_p.js',
    find: '["tent", "tents",',
    replace: '["none", "tents",',
    scenario: 'each One answer box checks its own layer'
  },
  {
    id: 'the-math-box-is-not-read',
    bug: 'ticking the math box alone checks nothing',
    file: 'class_p.js',
    find: '["math", "math",',
    replace: '["none", "math",',
    scenario: 'each One answer box checks its own layer'
  },
  {
    id: 'the-akari-box-is-not-read',
    bug: 'ticking the akari box alone checks nothing',
    file: 'class_p.js',
    find: '["akari", "sun_moon",',
    replace: '["none", "sun_moon",',
    scenario: 'each One answer box checks its own layer'
  },
  {
    id: 'the-mine-box-is-not-read',
    bug: 'ticking the mine box alone checks nothing',
    file: 'class_p.js',
    find: '["mine", "sun_moon",',
    replace: '["none", "sun_moon",',
    scenario: 'each One answer box checks its own layer'
  },
  {
    id: 'both-columns-read-as-several',
    bug: 'a One answer box does not win over a Several answers one',
    file: 'class_p.js',
    find: 'const none_and = this.answer_check_ticked(false).length === 0;',
    replace: 'const none_and = true;',
    scenario: 'a One answer box wins over a Several answers one'
  },
  {
    id: 'any-box-is-ticked',
    bug: 'an unknown answer check box is taken',
    file: 'engine_bridge.js',
    find: 'if (unknown.length > 0) {\n        throw new RangeError(`engine.setAnswerCheck',
    replace: 'if (false) {\n        throw new RangeError(`engine.setAnswerCheck',
    scenario: 'an unknown box is refused'
  },
  {
    id: 'a-save-takes-the-links-tab-set',
    bug: 'a save keeps the open link\'s Tab set as the setter\'s own',
    file: 'settings.js',
    find: 'store.settings.tab_settings = this.chosen_tab_set',
    replace: 'store.settings.tab_settings = pu.tab_set',
    scenario: 'a link\'s tab set is not saved as the setter\'s own'
  }
]

// Planted bugs in `make_solution`, each caught by `live/make-solution.live.mjs`.
export const SOLUTION_PLANTS = [
  {
    id: 'several-answers-read-the-given-lines',
    bug: 'Several answers keeps the given lines and edges',
    file: 'class_p.js',
    find: 'collect(id.slice("sol_or_".length), true)',
    replace: 'collect(id.slice("sol_or_".length), false)'
  },
  {
    id: 'several-answers-tag-symbols',
    bug: 'Several answers writes math without its value',
    file: 'class_p.js',
    find: 'box === "math" ? i + "," + value : i',
    replace: 'i'
  },
  {
    id: 'one-answer-keeps-the-star-colour',
    bug: 'One answer keeps a star\'s own value',
    file: 'class_p.js',
    find: '(box === "star" ? 1 : value)',
    replace: 'value'
  },
  {
    id: 'one-answer-repeats-a-shaded-square',
    bug: 'One answer lists a shaded square twice',
    file: 'class_p.js',
    find: '.filter(i => !sol[0].includes(i))',
    replace: ''
  },
  {
    id: 'a-new-link-keeps-the-given-edges',
    bug: 'a current link keeps the given edges',
    file: 'class_p.js',
    find: '(!checkall && this.version_gt(2, 26, 20))',
    replace: 'false'
  },
  {
    id: 'a-candidate-set-counts',
    bug: 'a cell with several candidates counts',
    file: 'class_p.js',
    find: 'if (digits.length === 1) output.push(i + "," + digits[0]);',
    replace: 'if (digits.length >= 1) output.push(i + "," + digits[0]);'
  },
  {
    id: 'the-alphabet-tag-keeps-case',
    bug: 'the alphabet tag keeps capitals',
    file: 'class_p.js',
    find: 'number[0].toLowerCase()',
    replace: 'number[0]'
  },
  {
    id: 'a-tight-fit-digit-is-dropped',
    bug: 'Tight Fit digits are not read',
    file: 'class_p.js',
    find: 'if (tags.includes("tightfit")) {',
    replace: 'if (false) {'
  },
  {
    id: 'a-drawn-layer-counts-an-unread-symbol',
    bug: 'the Setter page counts a symbol no answer reads',
    file: 'engine_bridge.js',
    find: 'const hasSymbol = (layer) => pu.get_symbol_solution((box) => box === layer, (id) => id).length > 0',
    replace: 'const hasSymbol = (layer) => Object.keys(answer.symbol ?? {}).length > 0',
    drawn: true
  }
]

// Planted bugs in the stack handling of the link writers, each caught by the `case` of `live/link-stacks.live.mjs` it names.
export const STACK_PLANTS = [
  {
    id: 'no-stack-is-emptied',
    bug: 'a link holds every history stack',
    file: 'class_p.js',
    find: 'stacks.forEach(name => this[layer][name].__a = []);',
    replace: '',
    case: 'a clone link'
  },
  {
    id: 'a-link-drops-the-open-history',
    bug: 'writing a link empties the open puzzle\'s history',
    file: 'class_p.js',
    find: 'stacks.forEach((name, i) => this[layer][name].__a = kept[i]);',
    replace: '',
    case: 'a solve link'
  },
  {
    id: 'an-edit-link-drops-kept-history',
    bug: 'an edit link that keeps history writes none',
    file: 'class_p.js',
    find: 'const history = document.getElementById("save_undo")?.checked ? [] : Puzzle.HISTORY;',
    replace: 'const history = Puzzle.HISTORY;',
    case: 'an edit link with the undo history'
  },
  {
    id: 'a-solve-clone-drops-the-undo',
    bug: 'a clone on a solve page loses the solver\'s undo',
    file: 'class_p.js',
    find: 'this.mmode === "solve" ? ["command_redo"] :',
    replace: 'false ? ["command_redo"] :',
    case: 'a clone link on a solve page'
  }
]

// Planted bugs in the readers of the New grid state on Puzzle, each caught by the `scenario` of `live/new-grid-state.live.mjs` it names.
export const NEW_GRID_PLANTS = [
  {
    id: 'a-link-loses-the-white-space',
    bug: 'a reopened grid has no white space',
    file: 'general.js',
    find: 'space: [0, 1, 2, 3].map(i => parseInt(parsedSpaces[i], 10)),',
    replace: 'space: [0, 0, 0, 0],',
    scenario: 'a Square grid with white space and dashed lines round trip'
  },
  {
    id: 'a-square-grid-drops-its-white-space',
    bug: 'a new Square grid is made without its white space',
    file: 'general.js',
    find: 'pu.space = [space1, space2, space3, space4];',
    replace: '',
    scenario: 'a Square grid with white space and dashed lines round trip'
  },
  {
    id: 'a-link-loses-the-sudoku-options',
    bug: 'a reopened Sudoku forgets its options',
    file: 'general.js',
    find: 'sudoku: [11, 12, 13, 14].map(i => Number(rtext_para[i] === "1"))',
    replace: 'sudoku: [0, 0, 0, 0]',
    scenario: 'a 6x6 Sudoku with outside clues and both diagonals round trip'
  },
  {
    id: 'a-new-sudoku-forgets-its-options',
    bug: 'a new Sudoku keeps no options',
    file: 'general.js',
    find: 'pu.sudoku = [...form.sudoku];',
    replace: '',
    scenario: 'a 4x4 Sudoku with top and left clues round trip'
  },
  {
    id: 'a-sudoku-has-no-outside-ring',
    bug: 'outside clues make no ring',
    file: 'general.js',
    find: 'var space = [1, 1, 1, 1];',
    replace: 'var space = [0, 0, 0, 0];',
    scenario: 'a 6x6 Sudoku with outside clues and both diagonals round trip'
  },
  {
    id: 'a-kakuro-takes-no-white-space',
    bug: 'a new Kakuro loses the white space',
    file: 'general.js',
    find: 'pu.space = [...form.space];',
    replace: 'pu.space = [1, 1, 1, 1];',
    scenario: 'a Kakuro grid round trip'
  },
  {
    id: 'a-hexagon-loses-its-white-space',
    bug: 'a new Hexagon loses its white space',
    file: 'general.js',
    find: 'pu = new Puzzle_hex(n0, n0, size);\n                pu.space = [space1];',
    replace: 'pu = new Puzzle_hex(n0, n0, size);',
    scenario: 'a Hexagon grid with white space round trip'
  },
  {
    id: 'a-triangle-loses-its-border',
    bug: 'a new Triangle loses its border',
    file: 'general.js',
    find: 'pu.space = [space1, space2];',
    replace: '',
    scenario: 'a Triangle grid with a border and cut corners round trip'
  },
  {
    id: 'a-pyramid-loses-its-border',
    bug: 'a new Pyramid loses its border',
    file: 'general.js',
    find: 'pu = new Puzzle_pyramid(n0, n0, size);\n                pu.space = [space1];',
    replace: 'pu = new Puzzle_pyramid(n0, n0, size);',
    scenario: 'a Pyramid grid with a border round trip'
  },
  {
    id: 'a-penrose-link-loses-the-asymmetry',
    bug: 'a reopened Penrose grid takes the default asymmetry',
    file: 'general.js',
    find: 'form.rotational = parseInt(rtext_para[11], 10);',
    replace: '',
    scenario: 'a Penrose grid round trip'
  },
  {
    id: 'a-penrose-grid-takes-no-seed',
    bug: 'a new Penrose grid ignores the seed',
    file: 'class_uniform.js',
    find: 'this.sudoku = [rotational, variation, 0, 0]; // caneff: (#917)',
    replace: 'this.sudoku = [rotational, 0.1, 0, 0];',
    scenario: 'a Penrose grid round trip'
  },
  {
    id: 'a-reset-drops-the-white-space',
    bug: 'drawing the board again drops the white space',
    file: 'class_square.js',
    find: 'this.centerlist = [] //reset centerlist to match the margins',
    replace: 'this.space = [0, 0, 0, 0];\n        this.centerlist = [] //reset centerlist to match the margins',
    scenario: 'a redrawn board keeps its white space'
  },
  {
    id: 'sudoku-text-ignores-the-white-space',
    bug: 'Sudoku text loads over the outside clues',
    file: 'class_p.js',
    handler: 'load_clues',
    find: 'let r_start = this.space[0]; // over white space\n        let c_start = this.space[2]; // left white space\n\n        // if user',
    replace: 'let r_start = 0;\n        let c_start = 0;\n\n        // if user',
    scenario: 'Sudoku text loads inside the white space'
  },
  {
    id: 'the-export-swaps-the-size',
    bug: 'the Puzzle Sorter export swaps rows and columns',
    file: 'class_p.js',
    find: 'const row_size = this.ny;',
    replace: 'const row_size = this.nx;',
    scenario: 'the Puzzle Sorter export takes the board\'s size'
  },
  {
    id: 'a-grid-choice-is-not-kept',
    bug: 'a grid line choice is not kept',
    file: 'class_p.js',
    find: 'this.mode.grid[at] = value;',
    replace: '',
    scenario: 'a grid line label picks the line'
  },
  {
    id: 'a-label-leaves-its-radio',
    bug: 'a grid line label leaves its radio unticked',
    file: 'main.js',
    find: 'document.getElementById(radio).checked = true;',
    replace: '',
    scenario: 'a grid line label picks the line'
  },
  {
    id: 'a-puzz-link-import-loses-the-ring',
    bug: 'a puzz.link skyscraper import has no white space',
    file: 'puzzlink.js',
    find: 'pu = new Puzzle_square(cols + 2, rows + 2, size);\n            pu.space = [1, 1, 1, 1]; // caneff: the white space is on Puzzle (#917)\n            setupProblem(pu, "sudoku");',
    replace: 'pu = new Puzzle_square(cols + 2, rows + 2, size);\n            setupProblem(pu, "sudoku");',
    scenario: 'a puzz.link import sets its white space'
  },
  {
    id: 'an-8x8-box-is-not-read',
    bug: 'the 8x8 box makes a 9x9 Sudoku',
    file: 'general.js',
    find: 'box("nb_sudoku6").checked ? 8 :',
    replace: 'false ? 8 :',
    scenario: 'an 8x8 Sudoku round trip'
  },
  {
    id: 'a-failed-link-keeps-its-defaults',
    bug: 'a link that fails part way leaves its grid type\'s size in the dialog',
    file: 'general.js',
    find: 'boot_parameters(); // caneff: the failed link left its own grid type',
    replace: '// caneff: the failed link left its own grid type',
    scenario: 'a link that fails part way leaves a Square grid'
  },
  {
    id: 'a-first-format-link-loses-the-white-space',
    bug: 'a first-format link opens with no white space',
    file: 'general.js',
    find: 'space: [3, 4, 5, 6].map(i => parseInt(rtext_para[i], 10))',
    replace: 'space: [0, 0, 0, 0]',
    scenario: 'a first-format link loads its white space and grid lines'
  },
  {
    id: 'a-first-format-link-loses-the-grid-lines',
    bug: 'a first-format link opens with the default grid lines',
    file: 'general.js',
    find: 'pu.mode.grid = [7, 8, 9].map(i => rtext_para[i].slice(-1));',
    replace: '',
    scenario: 'a first-format link loads its white space and grid lines'
  },
  {
    id: 'sudoku-text-is-read-from-the-clue-ring',
    bug: 'Sudoku text is read from the outside clues',
    file: 'class_p.js',
    handler: 'export_clues',
    find: 'let r_start = this.space[0];',
    replace: 'let r_start = 0;',
    scenario: 'Sudoku text is read from inside the white space'
  },
  {
    id: 'cross-the-streams-ignores-the-white-space',
    bug: 'the Cross the Streams export counts the clue space',
    file: 'class_p.js',
    find: 'aboveclues = this.space[0]; // over space\n                leftclues = this.space[2]; // left space\n                text += (parseInt(col_size - leftclues))',
    replace: 'aboveclues = 0;\n                leftclues = 0;\n                text += (parseInt(col_size - leftclues))',
    scenario: 'the Cross the Streams export takes the white space'
  }
]

// The paths only a page built without Penpa+'s controls takes (#923), caught by `built-page.live.mjs`.
export const BUILT_PAGE_PLANTS = [
  {
    id: 'a-replay-link-reads-the-controls',
    bug: 'a replay link does not open',
    file: 'general.js',
    find: 'if (hasPenpaControls()) show_replay_controls(paramArray);',
    replace: 'show_replay_controls(paramArray);',
    scenario: 'replay'
  },
  {
    id: 'a-new-grid-drops-the-tags',
    bug: 'New grid drops the genre tags',
    file: 'general.js',
    find: 'pu.user_tags = tags;',
    replace: '',
    scenario: 'newGrid'
  },
  {
    id: 'a-key-presses-no-button',
    bug: 'a digit in Surface picks no colour',
    file: 'main.js',
    find: 'pu[check](set, String(row[0]));',
    replace: 'void row;',
    scenario: 'digit'
  },
  {
    id: 'a-pause-covers-nothing',
    bug: 'F4 stops the clock and leaves the board showing',
    file: 'main.js',
    find: 'function pauseSolveTimer() {\n    pu.show_pause_layer();',
    replace: 'function pauseSolveTimer() {',
    scenario: 'pause'
  },
  {
    id: 'a-contest-takes-undo',
    bug: 'a competitive link undoes on Ctrl+Z',
    file: 'general.js',
    find: 'function set_contestmode() {\n    pu.undoredo_disable = true;',
    replace: 'function set_contestmode() {',
    scenario: 'contest'
  },
  {
    id: 'a-link-keeps-unlisted-tags',
    bug: 'a link\'s unlisted genre tag stays on the puzzle',
    file: 'general.js',
    find: 'pu.user_tags = listed.filter(tag => user_tags.includes(tag));',
    replace: 'pu.user_tags = user_tags;',
    scenario: 'tags'
  },
  {
    id: 'an-alphabet-puzzle-keeps-the-shortcuts',
    bug: 'an alphabet puzzle leaves the letter shortcuts on',
    file: 'general.js',
    find: 'if (pu.user_tags.includes("alphabet")) {',
    replace: 'if (pu.user_tags.includes("no such tag")) {',
    scenario: 'alphabet'
  },
  {
    id: 'a-blank-board-is-a-column-short',
    bug: 'a Setter page with no link starts 9 columns wide',
    file: 'general.js',
    find: 'return { size1: 10, size2: 10,',
    replace: 'return { size1: 9, size2: 10,',
    scenario: 'blank'
  }
]
// Planted bugs in the reads of the settings handed to Puzzle and in what the page supplies the engine, each caught by the
// `scenario` row of `live/handed-settings.live.mjs` it names, so `npm run measure` does not hunt them. `read` is the plant
// that gives a read of `setting` in `handler` (the `nth` one, where there are several) the value `value` instead.
const read = (handler, setting, value, scenario, { nth } = {}) => ({
  id: `${handler}-misses-${setting}${nth === undefined ? '' : `-${nth}`}`,
  bug: `${handler} does not see the ${setting} setting`,
  file: 'class_p.js',
  handler,
  find: `this.${setting}`,
  replace: value,
  nth,
  scenario
})

export const SETTING_PLANTS = [
  {
    id: 'a-restored-puzzle-keeps-old-settings',
    bug: 'a puzzle put back after a failed import keeps the settings it left with',
    file: 'puzzlink_import.js',
    find: 'Puzzle.host.handSettings(pu)',
    replace: 'void 0',
    scenario: 'a failed import\'s restored puzzle has the current settings'
  },
  {
    id: 'constructor-misses-displaysize',
    bug: 'a new puzzle does not take the cell size setting',
    file: 'class_p.js',
    find: 'Number(this.displaysize)',
    replace: 'Number(38)',
    scenario: 'a new puzzle keeps the cell size it came with'
  },
  read('show_pause_layer', 'color_theme', 'THEME_LIGHT', 'the pause cover takes the theme'),
  read('canvasxy_update', 'displaysize', '38', 'the canvas is sized from the cell size'),
  read('maketext_baseurl', 'shorten_links', 'false', 'a shortened link from a local page names the fork'),
  read('mode_set', 'custom_colors_on', 'false', 'entering a tool takes up its colour'),
  read('set_custom_color', 'custom_colors_on', 'false', 'a stylemode takes up its colour'),
  read('subsymbolmode', 'custom_colors_on', 'false', 'a shape takes up its colour'),
  read('subcombimode', 'custom_colors_on', 'false', 'a composite mode takes up its colour'),
  read('reset_selectedmode', 'custom_colors_on', 'false', 'clearing Surface clears its colours', { nth: 0 }),
  read('reset_selectedmode', 'custom_colors_on', 'false', 'clearing Line clears its colours', { nth: 1 }),
  read('reset_selectedmode', 'custom_colors_on', 'false', 'clearing Line helper clears its colours', { nth: 2 }),
  read('reset_selectedmode', 'custom_colors_on', 'false', 'clearing Edge helper clears its colours', { nth: 3 }),
  read('reset_selectedmode', 'custom_colors_on', 'false', 'clearing Edge erase clears its colours', { nth: 4 }),
  read('reset_selectedmode', 'custom_colors_on', 'false', 'clearing Edge clears its colours', { nth: 5 }),
  read('reset_selectedmode', 'custom_colors_on', 'false', 'clearing Wall clears its colours', { nth: 6 }),
  read('reset_selectedmode', 'custom_colors_on', 'false', 'clearing Shape clears its colours', { nth: 7 }),
  read('reset_selectedmode', 'custom_colors_on', 'false', 'clearing Cage clears its colours', { nth: 8 }),
  read('reset_selectedmode', 'custom_colors_on', 'false', 'clearing Special clears its colours', { nth: 9 }),
  read('__export_text_shared', 'draw_edges', 'false', 'a link says the board draws on edges'),
  read('__export_version_shared', 'custom_colors_on', 'false', 'a link says it has custom colours'),
  read('get_line_solution', 'ignore_line_style', 'false', 'the answer counts a black line when styles are ignored'),
  read('get_edge_solution', 'ignore_line_style', 'false', 'the answer counts a black edge when styles are ignored'),
  read('key_number', 'shortcuts_enabled', 'true', 'Z types a letter only with the ZXCV shortcuts off'),
  read('key_number', 'custom_colors_on', 'false', 'a typed Shape keeps its colour'),
  read('key_number', 'sudoku_centre_size', '0', 'a long Sudoku pencil mark is small on Auto', { nth: 0 }),
  read('key_number', 'sudoku_centre_size', '0', 'a short Sudoku pencil mark is small when set so', { nth: 1 }),
  read('key_space', 'custom_colors_on', 'false', 'Space on a Shape removes its colour'),
  read('handle_rect_mousedown', 'secondcolor', '0', 'an Alt drag from the second colour removes it'),
  read('mouse_surface', 'secondcolor', '3', 'an Alt drag from the second colour fills with it'),
  read('re_surface', 'secondcolor', '3', 'a second tap paints the second colour'),
  read('re_surfaceR', 'secondcolor', '3', 'a right click paints the second colour'),
  read('re_line', 'custom_colors_on', 'false', 'a stroke over a Line erases its colour', { nth: 0 }),
  read('re_line', 'custom_colors_on', 'false', 'a stretch over erased Lines erases their colour', { nth: 1 }),
  read('re_line', 'custom_colors_on', 'false', "a single stroke stores the Line's colour", { nth: 2 }),
  read('re_line', 'custom_colors_on', 'false', "a stretch stores the Line's colour", { nth: 3 }),
  read('re_lineX', 'custom_colors_on', 'false', 'removing a Line cross removes its colour', { nth: 0 }),
  read('re_lineX', 'custom_colors_on', 'false', 'a Line cross takes its colour', { nth: 1 }),
  read('re_lineEX', 'custom_colors_on', 'false', 'removing an Edge cross removes its colour', { nth: 0 }),
  read('re_lineEX', 'custom_colors_on', 'false', 'an Edge cross takes its colour', { nth: 1 }),
  read('mouse_symbol', 'panel_shown', 'false', "a shape click places the panel's choice"),
  read('re_special', 'custom_colors_on', 'false', 'a Special stroke keeps its colour'),
  read('re_specialup', 'custom_colors_on', 'false', 'a Special stroke released where it began drops its colour', { nth: 0 }),
  read('re_specialup', 'custom_colors_on', 'false', "a Special click on a start clears that one's colour", { nth: 1 }),
  read('re_polygonmove', 'custom_colors_on', 'false', 'a dragged polygon keeps its colour'),
  read('mouse_combi', 'starbattle_dots', '1', 'Star Battle dots off, on a touch', { nth: 0 }),
  read('mouse_combi', 'starbattle_dots', '1', 'Star Battle dots low, on a touch', { nth: 1 }),
  read('mouse_combi', 'starbattle_dots', '1', 'Star Battle dots off, on a right click', { nth: 2 }),
  read('mouse_combi', 'starbattle_dots', '1', 'Star Battle dots low, on a right click', { nth: 3 }),
  read('re_combi_edgexoi_up', 'secondcolor', '3', 'a second-colour edge stroke paints it next', { nth: 0 }),
  read('re_combi_edgexoi_up', 'secondcolor', '3', 'a right release paints the second colour first', { nth: 1 }),
  read('draw_polygonsp', 'custom_colors_on', 'false', 'a polygon is drawn in its colour'),
  read('draw_surface', 'custom_colors_on', 'false', 'a shaded cell is drawn in its colour', { nth: 0 }),
  read('draw_surface', 'custom_colors_on', 'false', "an Alt drag is drawn in the tool's colour", { nth: 1 }),
  read('draw_surface', 'secondcolor', '3', 'an Alt drag is drawn in the second colour'),
  read('draw_cursol', 'panel_shown', 'false', 'a Shape cursor is dark blue with the panel shown'),
  read('draw_cursol', 'draw_edges', 'false', 'the cursor is a diamond on edges'),
  read('draw_cage', 'custom_colors_on', 'false', 'a cage in one cell is drawn in its colour', { nth: 0 }),
  read('draw_cage', 'custom_colors_on', 'false', 'a cage across cells is drawn in its colour', { nth: 1 }),
  read('draw_cage', 'custom_colors_on', 'false', 'a triangle cage in one cell is drawn in its colour', { nth: 2 }),
  read('draw_cage', 'custom_colors_on', 'false', 'a triangle cage across cells is drawn in its colour', { nth: 3 }),
  read('process_for_drawing', 'custom_colors_on', 'false', 'a closed cage is split where its colour changes', { nth: 0 }),
  read('process_for_drawing', 'custom_colors_on', 'false', 'an open cage is split where its colour changes', { nth: 1 }),
  read('check_conflict', 'show_conflicts', 'false', 'no conflict is shown with checking off'),
  {
    id: 'the-first-shape-tool-leaves-the-panel',
    bug: 'the first Shape tool does not show the panel',
    file: 'class_p.js',
    handler: 'mode_set',
    find: 'Puzzle.host.showPanel(true)',
    replace: 'void 0',
    nth: 0,
    scenario: 'the first Shape tool shows the panel'
  },
  {
    id: 'a-touch-leaves-the-panel-hidden',
    bug: 'a touch on Number does not show the panel',
    file: 'class_p.js',
    handler: 'mode_set',
    find: 'Puzzle.host.showPanel(true)',
    replace: 'void 0',
    nth: 1,
    scenario: 'a touch on Number shows the panel'
  },
  {
    id: 'a-touch-leaves-the-panel-shown',
    bug: 'a touch on another tool does not hide the panel',
    file: 'class_p.js',
    handler: 'mode_set',
    find: 'Puzzle.host.showPanel(false)',
    replace: 'void 0',
    scenario: 'a touch on another tool hides the panel'
  },
  {
    id: 'the-background-image-is-read-on-the-board',
    bug: "the background image is read through the board's canvas",
    file: 'class_p.js',
    handler: 'extract_bg_image_pixels',
    find: 'Puzzle.host.newCanvas()',
    replace: 'this.canvas',
    scenario: "a background image is read through a canvas of the page's"
  },
  {
    id: 'the-page-drops-copy',
    bug: "the page's copy does not reach the puzzle",
    file: 'settings.js',
    find: 'puzzle.copy_handler(e)',
    replace: 'e',
    scenario: "the page's copy reaches the puzzle"
  },
  {
    id: 'the-page-drops-cut',
    bug: "the page's cut does not reach the puzzle",
    file: 'settings.js',
    find: 'puzzle.cut_handler(e)',
    replace: 'e',
    scenario: "the page's cut reaches the puzzle"
  },
  {
    id: 'the-page-drops-paste',
    bug: "the page's paste does not reach the puzzle",
    file: 'settings.js',
    find: 'puzzle.paste_handler(e)',
    replace: 'e',
    scenario: "the page's paste reaches the puzzle"
  },
  {
    id: 'a-new-puzzle-takes-no-settings',
    bug: 'a new puzzle is not handed the settings',
    file: 'settings.js',
    find: 'puzzle[name] = UserSettings[name]',
    replace: 'void 0',
    scenario: 'a new puzzle keeps the cell size it came with'
  },
  {
    id: 'a-changed-setting-stays-behind',
    bug: 'a changed setting does not reach the open puzzle',
    file: 'settings.js',
    find: 'window.pu[name] = UserSettings[name]',
    replace: 'void 0',
    scenario: 'a setting changed on the open board is on the puzzle at once'
  }
]
