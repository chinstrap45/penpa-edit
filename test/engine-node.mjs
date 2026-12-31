// The engine (`docs/js/class_p.js`, its topic files and the grid classes) in Node: the page it is handed is this file's own `Puzzle.host`,
// whose canvas draws nothing. It reaches a new board (`make_class`, `create_newboard` in new_board.js), the engine's calls,
// the links it writes and opening one (`openLink`). What a page shows, and what the Bridge (`engine_bridge*.js`) adds, stay live checks.
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const SCRIPTS = ['libs/zlib.js', 'libs/tinycolor.js', 'header_text.js', 'style.js', 'customcolor.js', 'modes.js', 'tool_table.js', 'conflicts.js',
  'class_p.js', ...['geometry', 'links', 'check', 'history', 'keys', 'clipboard', 'finger', 'mouse', 'line', 'cage', 'composite', 'linedir', 'marks', 'pen', 'draw'].map((topic) => `class_p_${topic}.js`),
  'class_square.js', 'class_hex.js', 'class_tri.js', 'class_pyramid.js', 'class_uniform.js', 'genre_tags.js', 'new_board.js', 'load_first_format.js', 'general.js']

const source = (file) => readFileSync(new URL(`../docs/js/${file}`, import.meta.url), 'utf8')
const compiled = new Map()
const script = (file) => compiled.get(file) ?? compiled.set(file, new vm.Script(source(file), { filename: file })).get(file)

// Runs in the engine's context: the host, then the globals the engine takes from the rest of the page.
function setUpHost () {
  const draw = () => new Proxy({ measureText: () => ({ width: 0 }) }, { get: (ctx, name) => ctx[name] ?? (() => {}) })
  const canvas = () => ({ width: 0, height: 0, style: {}, getContext: draw })
  globalThis.UserSettings = { gridtype: 'square', displaysize: 38, conflict_detection: 1, custom_colors_on: false, draw_edges: false, show_conflicts: false, starbattle_dots: 2, secondcolor: 2, color_theme: 1, shortcuts_enabled: true, sudoku_centre_size: 1, ignore_line_style: false, loadFromCookies: () => {} }
  Puzzle.host = {
    handSettings: (puzzle) => Object.assign(puzzle, UserSettings),
    connect (puzzle) {
      puzzle.canvas = canvas()
      puzzle.ctx = puzzle.canvas.getContext('2d')
      puzzle.obj = { style: {} }
      this.handSettings(puzzle)
    },
    newCanvas: canvas,
    hidesPoint: () => false,
    pickColour: () => {},
    pickedColour: () => null
  }
}

// A page with no control at all, as one built without them.
const PAGE = `
  var window = globalThis
  var location = { href: 'https://penpa.test/', hash: '' }
  var getSelection = () => ''
  var Image = class { addEventListener () {} }
  var PenpaProgress = { tryLoad: async () => null, getHash: () => 'a-hash' }
  // What \`load\` writes a link's header to: every element is there and keeps what it is given.
  var element = () => ({ style: {}, classList: { add () {}, remove () {} }, setAttribute () {}, removeAttribute () {} })
  var elements = {}
  var document = { getElementById: (id) => elements[id] || (elements[id] = element()), title: '' }
  var PenpaText = { get: (key) => key }
  var puzzleHost = null
  var pauseCover = {}
  var PatchRedraw = { paint () {}, forget () {} }
  var sw_timer = { start () {}, pause () {}, reset () {}, getTimeValues: () => ({ toString: () => '00:00:00' }), getTotalTimeValues: () => ({ toString: () => '00:00:00' }) }
  var Identity = { solveTitle: '', solveDefaultMessage: 'solved' }
  var DOMPurify = { sanitize: (text) => text }
  var pu
`

// The settings the engine reads, by the names `settings.js` hands them under: a new one must get a value above.
const HANDED = [...source('settings.js').match(/const ENGINE_SETTINGS = Object\.freeze\(\{([^}]*)\}/)[1].matchAll(/'(\w+)'/g)].map((m) => m[1])

// `settings.js`'s centre-mark sizes and star-dot choices, which the engine reads as globals.
const SETTING_CONSTANTS = source('settings.js').match(/^const (?:SUDOKU_CENTRE|STAR_DOTS)_\w+ = \d+$/gm).join('\n')

// A fresh engine context.
export function loadEngine () {
  const context = vm.createContext({ console, TextEncoder, TextDecoder, btoa, atob, structuredClone })
  vm.runInContext(PAGE, context)
  vm.runInContext(SETTING_CONSTANTS, context)
  for (const file of SCRIPTS) script(file).runInContext(context)
  vm.runInContext(`(${setUpHost})(); var errorMsg = (text) => { throw new Error(text) }`, context)
  const unset = HANDED.filter((name) => vm.runInContext(`UserSettings.${name}`, context) === undefined)
  if (unset.length) throw new Error(`the stub UserSettings has no ${unset.join(', ')}`)
  // Page boot's board, which `create_newboard` takes the mode state from.
  vm.runInContext("pu = make_class('square', { size1: 10, size2: 10, space: [0, 0, 0, 0], sudoku: [0, 0, 0, 0] }); pu.reset_frame()", context)
  return context
}

// A fresh engine context holding the puzzle of `link` (its `#` part), loaded by `load` as page boot does.
export async function openLink (link) {
  const context = loadEngine()
  await vm.runInContext(`load(${JSON.stringify(link.slice(1))}, 'url')`, context)
  return context
}

// What `run`, a function handed to the engine's context as its source, returns there for the JSON value `given`; the
// result comes back as JSON, so it compares with this realm's objects.
export function inEngine (context, run, given) {
  const json = vm.runInContext(`JSON.stringify((${run})(${JSON.stringify(given) ?? ''}))`, context)
  return json === undefined ? undefined : JSON.parse(json)
}
