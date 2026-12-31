// The engine: the puzzle model, its geometry, drawing on the board canvas, board input, undo and redo, the answer check and
// links. This file holds Point, Stack and Puzzle's constructor, reset, static members and mode methods; each other topic is in a
// `class_p_*.js` beside it. What a page supplies comes through Puzzle.host, and the lint (live/lint.mjs) keeps page code out (#924).
// Upstream's names are the link and save format (pu_q, command_redo, edge_to_vertex), and its loose comparisons and `var`s are
// behaviour, so those four rules are off.
/* eslint-disable camelcase, eqeqeq, no-redeclare, no-var */
/* global Conflicts */

/* eslint-disable no-unused-vars -- the constants and classes here are globals the topic files (class_p_*.js) read */

// caneff: the largest cell size a link or the stored setting states; with no Bridge a larger one is clamped with a max-size message.
// The solve page draws past it, so a small board can fill a large Board card.
const CELL_SIZE_MAX = 90

class Point {
  constructor (x, y, type, adjacent, surround, use, neighbor = [], adjacent_dia = [], type2 = 0, index = null, edge_to_vertex = []) {
    this.x = x
    this.y = y
    this.type = type
    this.type2 = type2
    this.adjacent = adjacent
    this.adjacent_dia = adjacent_dia
    this.surround = surround
    this.neighbor = neighbor
    this.edge_to_vertex = edge_to_vertex
    this.use = use
    this.index = index
  }
}

class Stack {
  constructor () {
    this.__a = []
  }

  set (list) {
    this.__a = list
  }

  push (o) {
    // [SG] Removing the limit condition by commenting this
    // if (this.__a.length > 5000) {
    //     this.__a.shift();
    // }
    this.__a.push(o)
  }

  pop () {
    if (this.__a.length > 0) {
      return this.__a.pop()
    }
    return null
  }

  size () {
    return this.__a.length
  }

  toString () {
    return '[' + this.__a.join(',') + ']'
  }
}

// caneff: the features kept as a list of cell lists, whose history entry names a place in the list and not a cell (#1065)
const LIST_FEATURES = ['thermo', 'nobulbthermo', 'arrows', 'direction', 'squareframe', 'killercages', 'polygon']

const HELPER_CROSS = 98
const GREEN_DOT = { mark: 'dot', at: 'corner or edge', feature: 'symbol', value: [12, 'circle_SS', 2] }
// caneff: `drawing_mode` of a press that may yet be a tap or a click
const UNDRAWN = 100

// Both: the drag says whether it is a line through cells or an edge line.
const DRAG_KINDS = { both: 'both', lines: 'lines', edges: 'edges' }
// caneff: the pen tools (#1277). A mark is one of Penpa+'s symbols or its × on the line layer, and clicks on a place step through
// its kind's list, in order, then to empty. Only Draw arrows (#1278) steps onto an edge's arrowheads; the others step on from one.
const PEN_STYLES = Object.fromEntries(TOOL_TABLE.composites.filter((tool) => tool.penStyles).map((tool) => [tool.submode, tool.penStyles]))
const penSymbol = (mark, ...value) => ({ mark, feature: 'symbol', value })
const PEN_CELL_CIRCLE = penSymbol('circle', 1, 'ox_E', 2)
const PEN_CELL_CROSS = penSymbol('cross', 4, 'ox_E', 2)
const PEN_DOT = penSymbol('dot', ...GREEN_DOT.value)
const PEN_ARROWS = 'penarrow'

/* eslint-enable no-unused-vars */

// eslint-disable-next-line no-unused-vars -- a global of the page
class Puzzle {
  // caneff: the answer check's boxes (`sol_or_*` are Several answers') in the order of Penpa+'s table,
  // which a link's JSON and a Several answers solution follow
  static ANSWER_CHECK_BOXES = [
    'sol_surface_exact', 'sol_or_surface_exact', 'sol_surface', 'sol_or_surface', 'sol_number', 'sol_or_number',
    'sol_loopline_exact', 'sol_loopline', 'sol_ignoreloopline', 'sol_or_loopline_exact', 'sol_or_loopline',
    'sol_loopedge_exact', 'sol_loopedge', 'sol_ignoreborder', 'sol_or_loopedge_exact', 'sol_or_loopedge',
    'sol_wall', 'sol_or_wall', 'sol_square', 'sol_or_square', 'sol_circle', 'sol_or_circle', 'sol_tri',
    'sol_or_tri', 'sol_arrow', 'sol_or_arrow', 'sol_math', 'sol_or_math', 'sol_battleship', 'sol_or_battleship',
    'sol_tent', 'sol_or_tent', 'sol_star', 'sol_or_star', 'sol_akari', 'sol_or_akari', 'sol_mine', 'sol_or_mine'
  ]

  static HISTORY = ['command_redo', 'command_undo']

  // caneff: the symbols an answer reads: box, Penpa+'s name, the values that count, One answer's tag letter
  static ANSWER_SYMBOLS = [
    ['circle', 'circle_M', v => v >= 1 && v <= 2, 'A'],
    ['tri', 'tri', v => v >= 1 && v <= 4, 'B'],
    ['arrow', 'arrow_S', v => v >= 1 && v <= 8, 'C'],
    ['battleship', 'battleship_B', v => v >= 1 && v <= 6, 'D'],
    ['battleship', 'battleship_B+', v => v >= 1 && v <= 4, 'D+'],
    ['star', 'star', v => v >= 1 && v <= 3, 'E'],
    ['tent', 'tents', v => v === 2, 'F'],
    ['math', 'math', v => v === 2 || v === 3, 'G'],
    ['math', 'math_G', v => v === 2 || v === 3, 'G'],
    ['akari', 'sun_moon', v => v === 3, 'H'],
    ['mine', 'sun_moon', v => v === 4 || v === 5, 'I']
  ]

  // caneff: each store of the Solution layer an answer check reads, with the layers a mark of it belongs to. Akari and mines share
  // one symbol, told apart by value.
  static ANSWER_STORES = [
    ['surface', () => ['surface']],
    ['number', () => ['number']],
    ['numberS', () => ['number']],
    ['line', () => ['line']],
    ['lineE', () => ['edge']],
    ['wall', () => ['wall']],
    ['symbol', ([value, name]) => {
      if (name === 'square_LL') return ['square']
      const boxes = Puzzle.ANSWER_SYMBOLS.filter(([, symbol]) => symbol === name)
      const counting = boxes.filter(([, , counts]) => counts(value))
      return (counting.length ? counting : boxes).map(([box]) => box)
    }]
  ]

  // caneff: what a page supplies the engine (#1002, #924): `connect(puzzle)` gives a new puzzle its `canvas`, `ctx` and `obj`, sets
  // the settings' fields on it and listens for its copy, cut and paste; `handSettings(puzzle)` sets the fields again on a puzzle
  // that is put back, and the settings code keeps the open puzzle's up to date; `newCanvas()`; `pickColour(colour)` and
  // `pickedColour()`, the colour a new shape takes.
  static host = null

  constructor (gridtype) {
    this.gridtype = gridtype
    this.resol = 2.5 // window.devicePixelRatio || 1;
    this.canvasx = 0 // predefine
    this.canvasy = 0 // predefine
    this.center_n = 0
    this.center_n0 = 0
    this.margin = 6

    // Background image properties
    this.bg_image = null
    this.bg_image_data = {
      url: null,
      x: 0,
      y: 0,
      width: undefined,
      height: undefined,
      opacity: 100,
      foreground: true,
      mask_white: true
    }
    this.bg_image_canvas = null
    // caneff: the settings the engine reads and the board canvas become fields here, and the page's listeners are added (#1002, #924)
    Puzzle.host.connect(this)
    // caneff: the cell size the puzzle came with, which bg_image_data's x, y, width and height are in
    this.link_size = Number(this.displaysize)
    // caneff: the Draw on Edges a link opened with, which a saved solve keeps over a flip; null writes the board's own
    this.link_draw_edges = null

    // Drawing position
    this.mouse_mode = ''
    this.mouse_click = 0 // 0 for left, 2 for right
    this.mouse_click_last = 0 // 0 for left, 2 for right
    this.selection = []
    this.cageselection = []
    this.finger_lean = null // the kind of DRAG_KINDS a finger's next drag leans to
    this.last = -1
    this.lastx = -1
    this.lasty = -1
    this.first = -1
    this.start_point = {} // for move_redo
    this.drawing = false
    this.drawing_mode = -1
    this.cursol = 0
    this.cursolS = 0
    this.last_press = null // caneff: the point the last press snapped to, for the labels; a resize moves it, as it does the cursor
    this.old_selection = null
    this.rect_select_base = null
    this.rect_surface_draw = false
    this.select_remove = false
    this.taken = null // caneff: where the direction of a finger that draws a line is read from
    this.tapped = null // caneff: the point a finger's tap acts on, while it does
    this.picks_cells = false // caneff: a finger adds cells to the selection or takes them out, and the outline is thicker
    this.surface_remove = false
    this.corner_table = [] // Table for quick lookup for cage drawing. First coordinate is cell, second is vertex
    this.types = [[0], [1], [2, 3, 4], [6], [5]] // In order: cells, vertices, edges, corners, compass
    this.custom_colors = {}
    // Drawing mode
    this.mmode = '' // Problem mode
    this.mode = {
      qa: 'pu_q',
      grid: ['1', '2', '1'], // grid,lattice,out
      pu_q: {
        edit_mode: 'surface',
        surface: ['', 1],
        multicolor: ['', 1],
        line: ['1', 2],
        lineE: ['1', 2],
        wall: ['', 2],
        cage: ['1', 10],
        number: ['1', 1],
        symbol: ['circle_L', 1],
        special: ['thermo', ''],
        board: ['', ''],
        move: ['1', ''],
        combi: ['battleship', 3],
        sudoku: ['1', 1]
      },
      pu_a: {
        edit_mode: 'surface',
        surface: ['', 1],
        multicolor: ['', 1],
        line: ['1', 3],
        lineE: ['1', 3],
        wall: ['', 3],
        cage: ['1', 10],
        number: ['1', 2],
        symbol: ['circle_L', 1],
        special: ['thermo', ''],
        board: ['', ''],
        move: ['1', ''],
        combi: ['battleship', 3],
        sudoku: ['1', 9]
      }
    }
    this.theta = 0
    this.reflect = [1, 1]
    this.centerlist = []
    this.solution = ''
    this.sol_flag = 0
    this.undoredo_counter = 0
    this.loop_counter = false
    this.rules = ''
    // caneff: a new board is the same page, so it keeps the Share fields, the answer check's ticks and the Tab set
    this.share_info = { title: '', author: '', source: '', rules: '', message: '', solver: '', ...globalThis.pu?.share_info }
    this.answer_check = new Set(globalThis.pu?.answer_check)
    // caneff: by Penpa+'s English mode names
    this.tab_set = globalThis.pu?.tab_set ?? []
    this.gridmax = {
      square: 100,
      hex: 20,
      tri: 20,
      pyramid: 20,
      cube: 20,
      kakuro: 100,
      tetrakis: 20,
      truncated: 20,
      snub: 20,
      cairo: 20,
      rhombitrihex: 20,
      deltoidal: 20,
      penrose: 20
    } // also defined in new_board.js
    this.version = [3, 2, 5] // Also defined in HTML Script Loading in header tag to avoid Browser Cache Problems
    this.undoredo_disable = false
    this.comp = false
    this.multisolution = false
    this.borderwarning = true
    this.user_tags = []
    this.conflicts = new Conflicts(this)
    this.previous_sol = []
    this.conflict_cells = []
    this.conflict_cell_values = []
    this.url = []
    this.ignored_line_types = {
      2: 1, // Black color
      5: 1, // Grey Color
      80: 1, // Thin
      12: 1, // Dotted
      13: 1 // Fat dots
    }
    this.replaycutoff = 60 * 60 * 1000 // 60 minutes
    this.surface_2_edge_types = ['pentominous', 'araf', 'spiralgalaxies', 'fillomino', 'compass']
    this.isReplay = false
    this.linedrawing = false // Used for lineox composite mode
  }

  reset_puzzle (p) {
    this[p] = {}
    this[p].command_redo = new Stack()
    this[p].command_undo = new Stack()
    this[p].command_replay = new Stack()
    this[p].surface = {}
    this[p].number = {}
    this[p].numberS = {}
    this[p].symbol = {}
    this[p].thermo = []
    this[p].arrows = []
    this[p].direction = []
    this[p].squareframe = []
    this[p].polygon = []
    this[p].line = {}
    this[p].lineE = {}
    this[p].wall = {}
    this[p].cage = {}
    this[p].deletelineE = {}
    this[p].killercages = []
    this[p].nobulbthermo = []
  }

  reset () {
    // Object and Array initialization for problem/solution mode plus their custom colors
    this.reset_puzzle('pu_q')
    this.reset_puzzle('pu_q_col')
    this.reset_puzzle('pu_a')
    this.reset_puzzle('pu_a_col')

    this.frame = {}
    this.freelinecircle_g = [-1, -1]
    this.point = []
  }

  reset_board () {
    this.end_gesture()
    this.reset_puzzle(this.mode.qa)
    this.reset_puzzle(this.mode.qa + '_col')
  }

  reset_frame_newgrid () {
    this.center_n = this.center_n0
    this.canvasxy_update()
    this.create_point()
    // this.search_center();
    this.canvas_size_setting()
    this.point_move((this.canvasx * 0.5 - this.point[this.center_n].x + 0.5), (this.canvasy * 0.5 - this.point[this.center_n].y + 0.5), this.theta)
    if (this.reflect[0] === -1) {
      this.point_reflect_LR()
    }
    if (this.reflect[1] === -1) {
      this.point_reflect_UD()
    }
    this.make_frameline()
  }

  // caneff: Number's 1/4 sub-mode can leave a selection index that is not a point, which draw_selection cannot draw
  drop_stale_selection () {
    this.selection = this.selection.filter(k => this.point[k])
  }

  mode_set (mode, loadtype = 'new', skipredraw = false) {
    this.drop_stale_selection()
    this.mode[this.mode.qa].edit_mode = mode
    this.submode_check(mode, this.mode[this.mode.qa][mode][0], true) // one redraw, at the end
    const submode = this.mode[this.mode.qa][mode][0]
    const style = this.mode[this.mode.qa][mode][1]
    this.stylemode_check(mode, style)
    if (mode === 'symbol') {
      this.subsymbolmode(submode, true)
    } else if (mode === 'combi') {
      this.subcombimode(submode, true)
    } else if (mode === 'number') {
      const dir = this.mode[this.mode.qa][mode][2] || 'R'
      this.set_orientation(dir)
    }
    if (this.custom_colors_on && penpa_modes[this.gridtype].customcolor.includes(mode)) {
      // caneff: the colour this tool remembers or starts at, never the last tool's. A loaded link carries the
      // one colour last picked, which its tool takes up again.
      if (loadtype === 'url' && this.mode[this.mode.qa][mode][2]) { this.custom_colors[this.tool_colour_key()] = this.mode[this.mode.qa][mode][2] }
      const cc = this.tool_colour() || this.mode[this.mode.qa][mode][2]
      if (cc) {
        Puzzle.host.pickColour(cc)
      }
    }

    if (mode === 'number') {
      // Update cursolS after mode switch, because it is not set in all modes.
      pu.cursolS = pu.smallMarkSlots(pu.cursol)[0]
    }

    if (!skipredraw) { this.redraw() }
  }

  number_multi_enabled () {
    const edit_mode = this.mode[this.mode.qa].edit_mode
    const submode = this.mode[this.mode.qa][edit_mode][0]
    return (edit_mode === 'number' && !['2', '3', '9'].includes(submode)) // ignore arrow submode
  }

  set_custom_color (name) {
    if (this.custom_colors_on) {
      // set the custom color to default
      let cc = this.custom_colors[name]
      if (cc === undefined) { cc = CustomColor.default_stylemode_color(name) || CustomColor.default_specialmode_color(name) }
      if (cc) {
        Puzzle.host.pickColour(cc)
      }
    }
  }

  // Writes to the mode in use; `mode` only names whose list `submode` is from.
  submode_check (mode, submode, skipredraw = false) {
    this.drop_stale_selection()
    const name = 'sub_' + mode + submode
    // caneff: the tool table says whether the choice exists
    if (TOOL_TABLE.modes[mode]?.subs?.some(([value]) => value === String(submode))) {
      this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] = String(submode)
      this.cursolcheck() // override
      if (!skipredraw) { this.redraw() } // Board cursor update
    }
    this.type = this.type_set() // Coordinate type to select
    this.set_custom_color(name)
  }

  submode_hold (mode, submode) {
    const shown = () => [this.cursol, this.cursolS, this.selection.length].join()
    const before = shown()
    this.submode_check(mode, submode, true)
    if (shown() !== before) {
      this.redraw()
    }
  }

  // override
  cursolcheck () {

  }

  // `styleSet`: Multicolor takes Surface's and Composite takes Line's or Edge's (`lineE`).
  stylemode_check (styleSet, style) {
    const name = 'st_' + styleSet + style
    if (TOOL_TABLE.styles[styleSet]?.some(([value]) => value === Number(style))) {
      this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1] = parseInt(style, 10)
    }
    this.set_custom_color(name)
  }

  // caneff: in the order of Penpa+'s Orientation buttons
  static ORIENTATIONS = ['R', 'UR', 'U', 'UL', 'L', 'DL', 'D', 'DR']

  set_orientation (direction) {
    if (Puzzle.ORIENTATIONS.includes(direction)) {
      this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][2] = direction
    }
  }

  subsymbolmode (mode, skipredraw = false) {
    this.mode[this.mode.qa].symbol[0] = mode
    if (this.custom_colors_on) {
      const cc = this.custom_colors[this.colour_key('symbol', mode)] || CustomColor.default_symbol_color(mode)
      Puzzle.host.pickColour(cc)
    }
    if (!skipredraw) { this.redraw() }
  }

  subcombimode (mode, skipredraw = false) {
    // caneff: a press the last tool never saw released must not go on in this one
    this.end_gesture()
    // caneff: each pen keeps a style of its own, so picking one leaves the other Composite tools' style as it was (#1277)
    const combi = this.mode[this.mode.qa].combi
    if (PEN_STYLES[combi[0]] || PEN_STYLES[mode]) {
      this.kept_combi_styles ??= { pu_q: {}, pu_a: {} }
      const kept = this.kept_combi_styles[this.mode.qa]
      kept[PEN_STYLES[combi[0]] ? combi[0] : 'others'] = combi[1]
      combi[1] = kept[PEN_STYLES[mode] ? mode : 'others'] ?? PEN_STYLES[mode]?.[0] ?? ''
    }
    combi[0] = mode

    // Set default style for line/edge for older puzzle data
    const linelike = ['linex', 'lineox', 'linedir', 'yajilin', 'rassisillai', 'tents', 'edgex', 'edgexoi'].includes(mode)
    if (linelike && this.mode[this.mode.qa].combi[1] === '') {
      this.mode[this.mode.qa].combi[1] = 3
    }

    if (this.custom_colors_on) {
      // set the custom color to default
      const cc = CustomColor.default_combimode_color(mode)
      Puzzle.host.pickColour(cc)
    }
    this.type = this.type_set()
    if (!skipredraw) { this.redraw() }
  }

  mode_qa (mode) {
    // caneff: what is in hand on one layer must not go on on the other (#1298, #1310)
    if (mode !== this.mode.qa) {
      this.end_gesture()
    }
    this.mode.qa = mode
    this.mode_set(this.mode[this.mode.qa].edit_mode) // includes redraw
    this.redraw() // cursol
  }

  // The layer being drawn on: the question's or the answer's.
  get layer () {
    return this[this.mode.qa]
  }

  // The Sub-mode and Style of the Mode in use.
  get submode () {
    return this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0]
  }

  get submode_style () {
    return this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1]
  }

  // One mark, as an edit of its own unless `group` names an undo step for it to join.
  putMark (feature, num, value, group = 0) {
    this.editEntry(feature, num, group, () => { this.layer[feature][num] = value })
  }

  clearMark (feature, num, group = 0) {
    this.editEntry(feature, num, group, () => { delete this.layer[feature][num] })
  }

  start_drag (num) {
    this.drawing_mode = 100
    this.first = num
    this.last = num
  }

  reset_drag () {
    this.drawing_mode = -1
    this.first = -1
    this.last = -1
  }

  // caneff: ends a drag or a half-drawn mark that something else is about to interrupt (#1310). What it has already put on the
  // board stays, with its undo step; what waited for the release is dropped. Draws nothing.
  end_gesture ({ for_history: forHistory = false } = {}) {
    if (this.drawing) {
      const { edit_mode } = this.mode[this.mode.qa]
      const kind = this.mode[this.mode.qa][edit_mode]?.[0]
      if (edit_mode === 'special' && kind === 'polygon') {
        // The vertex that trails a mouse is no corner; a finger's polygon has none.
        const open = this.layer.polygon.at(-1)
        if (open && open === this.trailing_polygon) {
          open.pop()
          // One corner alone draws nothing, so it goes with its undo step; an Undo or Redo takes that step itself.
          if (!forHistory) this.drop_special_start(kind)
        }
      } else if (edit_mode === 'special' && this.special_edit) {
        this.re_specialend(kind)
      } else if (edit_mode === 'special') {
        this.drop_special_start(kind)
      } else if (edit_mode === 'move' && Object.values(this.start_point).some((from) => from !== this.last)) {
        this.editEntry('move', [this.start_point, this.last], 0, () => {})
      }
    }
    // What a release would have turned into marks: the cells of a killer cage, or of a rectangle of Surface.
    if (this.rect_surface_draw || (this.drawing && this.cageselection.length)) {
      this.selection = []
    }
    Object.assign(this, {
      drawing: false,
      drawing_mode: -1,
      first: -1,
      last: -1,
      start_point: {},
      freelinecircle_g: [-1, -1],
      pen_sweep: null,
      leaning_press: null,
      cageselection: [],
      special_edit: null,
      rect_select_base: null,
      rect_surface_draw: false,
      rect_surface_secondary: false,
      linedrawing: false,
      loop_counter: false,
      type: this.type_set() // a pen's edge drag narrows it to the corners until its release (#1335)
    })
  }

  // caneff: `part` is the line style (grid), the points (lat) or the frame (out); `value` is Penpa+'s number for the choice
  mode_grid (part, value) {
    const at = ['grid', 'lat', 'out'].indexOf(part)
    if (at !== -1) {
      this.mode.grid[at] = value
    }
  }

  // caneff: what a box compares, whether One answer or Several and exact or not
  static answer_box_kind (id) {
    return id.replace(/^sol_(or_)?/, '').replace(/_exact$/, '')
  }

  // Chosen in place of a mark: repeated taps go through the tool's marks, as Penpa+ does on touch.
  static COMBO = 'combo'

  // Sub-mode -> the mark chosen in it. On the class, so it outlives a new board.
  static fingerMarks = new Map()

  // What a finger's drag draws with Draw and Draw dashed, one of DRAG_KINDS.
  static dragKind = DRAG_KINDS.both

  /// ///////////////////////
  // symbol
  /// ///////////////////////

  // Shape name -> the digit a click places. On the class, so it outlives a new board.
  static chosenVersions = new Map()

  static chosenVersion (shape) {
    return Puzzle.chosenVersions.get(shape) ?? 1
  }
}

// Adds a class body's methods to Puzzle, non-enumerable as a class's own are, as if they stood in it. The topic files
// (`class_p_*.js`), loaded straight after this one, each call it once.
// eslint-disable-next-line no-unused-vars -- a global of the page
function addToPuzzle (part) {
  const { constructor, ...methods } = Object.getOwnPropertyDescriptors(part.prototype)
  Object.defineProperties(Puzzle.prototype, methods)
}
