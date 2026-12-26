// The engine (`docs/js/class_p.js` and the grid classes) in Node: the page it is handed is this file's own `Puzzle.host`,
// whose canvas draws nothing. It reaches what needs no page code: a new board (`make_class`, `create_newboard` in
// general.js), the engine's calls and the links it writes. Opening a link is page code, so a check that loads one stays a
// live file.
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { plantIn } from '../live/plants.mjs'

const SCRIPTS = ['libs/zlib.js', 'header_text.js', 'style.js', 'customcolor.js', 'modes.js', 'tool_table.js', 'conflicts.js',
  'class_p.js', 'class_square.js', 'class_hex.js', 'class_tri.js', 'class_pyramid.js', 'class_uniform.js', 'general.js']

const source = (file) => readFileSync(new URL(`../docs/js/${file}`, import.meta.url), 'utf8')
const compiled = new Map()
const script = (file) => compiled.get(file) ?? compiled.set(file, new vm.Script(source(file), { filename: file })).get(file)

// Runs in the engine's context: the host, then the globals the engine takes from the rest of the page.
function setUpHost () {
  const draw = () => new Proxy({ measureText: () => ({ width: 0 }) }, { get: (ctx, name) => ctx[name] ?? (() => {}) })
  const canvas = () => ({ width: 0, height: 0, style: {}, getContext: draw })
  globalThis.UserSettings = { gridtype: 'square', displaysize: 38, conflict_detection: 1, custom_colors_on: false, draw_edges: false, shorten_links: false, show_conflicts: false, panel_shown: false, starbattle_dots: 2, secondcolor: 2, color_theme: 1, shortcuts_enabled: true, sudoku_centre_size: 1, ignore_line_style: false }
  Puzzle.host = {
    handSettings: (puzzle) => Object.assign(puzzle, UserSettings),
    connect (puzzle) {
      puzzle.canvas = canvas()
      puzzle.ctx = puzzle.canvas.getContext('2d')
      puzzle.obj = { style: {} }
      this.handSettings(puzzle)
    },
    newCanvas: canvas,
    showPanel: () => {},
    showModeRows: () => {},
    pickColour: () => {},
    pickedColour: () => null,
    keepsUndoInLink: () => Boolean(globalThis.saveUndo)
  }
}

// A page with no control at all, as `hasPenpaControls` sees one built without them.
const PAGE = `
  var window = globalThis
  var location = { href: 'https://penpa.test/', hash: '' }
  var hasPenpaControls = () => false
  var getSelection = () => ''
  var setControl = () => {}
  var setControlDisplay = () => {}
  var panel_pu = { draw_panel () {} }
  var PenpaUI = new Proxy({}, { get: () => () => {} })
  var PenpaText = { get: (key) => key }
  var puzzleHost = null
  var pauseCover = {}
  var PatchRedraw = { paint () {}, forget () {} }
  var sw_timer = { pause () {}, getTimeValues: () => ({ toString: () => '00:00:00' }), getTotalTimeValues: () => ({ toString: () => '00:00:00' }) }
  var Identity = { solveTitle: '', solveDefaultMessage: 'solved' }
  var DOMPurify = { sanitize: (text) => text }
  var pu
`

// The settings the engine reads, by the names `settings.js` hands them under: a new one must get a value above.
const HANDED = [...source('settings.js').match(/const ENGINE_SETTINGS = Object\.freeze\(\{([^}]*)\}/)[1].matchAll(/'(\w+)'/g)].map((m) => m[1])

// A fresh engine context. `plant`, an entry of `live/plants.mjs`, runs its file with the bug in it.
export function loadEngine ({ plant } = {}) {
  const context = vm.createContext({ console, TextEncoder, TextDecoder, btoa, atob, structuredClone })
  vm.runInContext(PAGE, context)
  for (const file of SCRIPTS) {
    const planted = plant?.file === file ? new vm.Script(plantIn(source(file), plant), { filename: file }) : script(file)
    planted.runInContext(context)
  }
  vm.runInContext(`(${setUpHost})(); var errorMsg = (text) => { throw new Error(text) }`, context)
  const unset = HANDED.filter((name) => vm.runInContext(`UserSettings.${name}`, context) === undefined)
  if (unset.length) throw new Error(`the stub UserSettings has no ${unset.join(', ')}`)
  // Page boot's board, which `create_newboard` takes the mode state from.
  vm.runInContext("pu = make_class('square', { size1: 10, size2: 10, space: [0, 0, 0, 0], sudoku: [0, 0, 0, 0] }); pu.reset_frame()", context)
  return context
}

// What `run`, a function handed to the engine's context as its source, returns there for the JSON value `given`; the
// result comes back as JSON, so it compares with this realm's objects.
export function inEngine (context, run, given) {
  const json = vm.runInContext(`JSON.stringify((${run})(${JSON.stringify(given) ?? ''}))`, context)
  return json === undefined ? undefined : JSON.parse(json)
}
