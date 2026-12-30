// The engine: the puzzle model, its geometry, drawing on the board canvas, board input, undo and redo, the answer check and
// links. What a page supplies comes through Puzzle.host, and the lint (live/lint.mjs) keeps page code out (#924).
// Upstream's names are the link and save format (pu_q, command_redo, edge_to_vertex), and its loose comparisons and `var`s are
// behaviour, so those four rules are off.
/* eslint-disable camelcase, eqeqeq, no-redeclare, no-var */
/* global Conflicts, HEADER_TEXT, STAR_DOTS_DISABLED, STAR_DOTS_LOW, SUDOKU_CENTRE_AUTO, SUDOKU_CENTRE_SMALL,
   infoMsg, isAltKeyHeld, isShiftKeyHeld, penpa_modes_map */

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

const COPY_PROPS = ['number', 'symbol', 'surface', 'line', 'lineE']

// caneff: the features kept as a list of cell lists, whose history entry names a place in the list and not a cell (#1065)
const LIST_FEATURES = ['thermo', 'nobulbthermo', 'arrows', 'direction', 'squareframe', 'killercages', 'polygon']
// caneff: the dictionary features that hold marks. `deletelineE` is apart: both layers keep it in `pu_q` (#1083).
const MARK_FEATURES = ['surface', 'number', 'numberS', 'symbol', 'line', 'lineE', 'wall', 'cage']
// caneff: a point's id is recorded as a number, an edge's "a,b" as the string, as the tools record them
const mark_key = (key) => (key.includes(',') ? key : Number(key))

// caneff: an exact surface answer entry is [cell, colour...]; links and saves hold the colours in the order they were pressed (#1065)
const sortSolutionColours = (text) => typeof text !== 'string' ? text : text.replace(/\[(\d+),(\d+(?:,\d+)+)\]/g, (_, cell, colours) => `[${cell},${colours.split(',').sort((a, b) => a - b)}]`)

// List of substitutions to make in the puzzle JSON data structure to compress/decompress
// it. Strings like "grid" get substituted with a string like zG (no quotes). The
// first entry is to escape every 'z' character in the puzzle data structure, so that
// e.g. a puzzle with zG written in a cell doesn't have that text replaced with "grid",
// which completely breaks the decompression by adding quotes and making the JSON invalid.
// Instead zG gets replaced by zZG when compressing, so any text entered into a puzzle
// can't spuriously trigger one of the other substitutions.
COMPRESS_SUB = [
  ['z', 'zZ'],
  ['"qa"', 'z9'],
  ['"pu_q"', 'zQ'],
  ['"pu_a"', 'zA'],
  ['"grid"', 'zG'],
  ['"edit_mode"', 'zM'],
  ['"surface"', 'zS'],
  ['"line"', 'zL'],
  ['"lineE"', 'zE'],
  ['"wall"', 'zW'],
  ['"cage"', 'zC'],
  ['"number"', 'zN'],
  ['"symbol"', 'zY'],
  ['"special"', 'zP'],
  ['"board"', 'zB'],
  ['"command_redo"', 'zR'],
  ['"command_undo"', 'zU'],
  ['"command_replay"', 'z8'],
  ['"numberS"', 'z1'],
  ['"freeline"', 'zF'],
  ['"freelineE"', 'z2'],
  ['"thermo"', 'zT'],
  ['"arrows"', 'z3'],
  ['"direction"', 'zD'],
  ['"squareframe"', 'z0'],
  ['"polygon"', 'z5'],
  ['"deletelineE"', 'z4'],
  ['"killercages"', 'z6'],
  ['"nobulbthermo"', 'z7'],
  ['"__a"', 'z_'],
  ['null', 'zO']
]

const LINEDIR_EDGE_PRESSED = 57 // caneff: drawing_mode while a right press on an edge is neither a click nor a stroke yet

// caneff: the marks a finger chooses from in each Composite tool with more than one, the first until another is chosen (#1187). `at` is
// where a tap lands: the `cell` under the finger, the nearest `edge`, the nearest `corner or edge`, or (a pen's) `any` of the three. `spares` says which given symbols
// keep a cell from being marked.
const cellSymbol = (mark, ...value) => ({ mark, at: 'cell', feature: 'symbol', value })
const cellShade = (mark, value) => ({ mark, at: 'cell', feature: 'surface', value })
const HELPER_CROSS = 98
const edgeCross = (feature) => ({ mark: 'edge-cross', at: 'edge', feature, value: HELPER_CROSS })
const CELL_CROSS = cellSymbol('cross', 0, 'star', 2)
const GREEN_DOT = { mark: 'dot', at: 'corner or edge', feature: 'symbol', value: [12, 'circle_SS', 2] }
// Its version is the way it points, which the finger's place says.
const ARROWHEAD = { mark: 'arrowhead', at: 'edge', feature: 'symbol', value: [null, 'inequality', 2] }
const MINE = { ...cellSymbol('mine', 4, 'sun_moon', 2), clears_dots: true }
// caneff: `drawing_mode` of a press that may yet be a tap or a click
const UNDRAWN = 100
// caneff: the pen tools (#1277). A mark is one of Penpa+'s symbols or its × on the line layer, and clicks on a place step through
// its kind's list, in order, then to empty. Only Pen arrows (#1278) steps onto an edge's arrowheads; the others step on from one.
const PEN_STYLES = Object.fromEntries(TOOL_TABLE.composites.filter((tool) => tool.penStyles).map((tool) => [tool.submode, tool.penStyles]))
const DASHED_LINE_STYLES = PEN_STYLES.pendash
const penSymbol = (mark, ...value) => ({ mark, feature: 'symbol', value })
const PEN_RING = penSymbol('circle', 1, 'circle_SS', 2)
const PEN_CELL_CIRCLE = penSymbol('circle', 1, 'ox_E', 2)
const PEN_CELL_CROSS = penSymbol('cross', 4, 'ox_E', 2)
const PEN_DOT = penSymbol('dot', ...GREEN_DOT.value)
const PEN_ARROWS = 'penarrow'
const PEN_EDGE_MARKS = [{ mark: 'cross', feature: 'line', value: HELPER_CROSS }, PEN_RING]
const penArrowheads = (...versions) => versions.map((version) => penSymbol('arrowhead', version, 'inequality', 2))
const PEN_MARKS = {
  cell: [PEN_CELL_CIRCLE, PEN_CELL_CROSS, PEN_DOT],
  // Up and down across an edge between cells one above the other, left and right across one between cells side by side.
  rowEdge: [...PEN_EDGE_MARKS, ...penArrowheads(6, 8)],
  columnEdge: [...PEN_EDGE_MARKS, ...penArrowheads(5, 7)],
  corner: [PEN_CELL_CROSS, PEN_RING]
}
// In cells: how near a corner or an edge's middle the mouse marks it, and how near a line it takes the line.
const PEN_CORNER_REACH = 0.2
const PEN_EDGE_REACH = 0.3
const PEN_LINE_REACH = 0.2
// In cells: how far a right drag goes between two places it erases at.
const PEN_SWEEP_STEP = 0.1
// The keypad's marks, a finger's: `any` lands on the nearest cell, edge or corner, each with its own form of the mark.
const PEN_FINGER_TOOL = { marks: [{ ...PEN_CELL_CIRCLE, at: 'any' }, { ...PEN_CELL_CROSS, at: 'any' }, { ...PEN_DOT, at: 'cell' }] }
const FINGER_TOOLS = {
  ...Object.fromEntries(Object.keys(PEN_STYLES).map((submode) => [submode, PEN_FINGER_TOOL])),
  [PEN_ARROWS]: { marks: [...PEN_FINGER_TOOL.marks, ARROWHEAD] },
  star: { marks: [cellSymbol('star', 2, 'star', 2), CELL_CROSS, GREEN_DOT] },
  blwh: { marks: [cellSymbol('white-circle', 1, 'circle_M', 2), cellSymbol('black-circle', 2, 'circle_M', 2)], spares: () => true },
  tents: { marks: [cellSymbol('tent', 2, 'tents', 2), cellSymbol('dot', 8, 'ox_B', 2), edgeCross('line')] },
  mines: { marks: [MINE, CELL_CROSS, GREEN_DOT] },
  doublemines: { marks: [MINE, { ...cellSymbol('two-mines', 5, 'sun_moon', 2), clears_dots: true }, CELL_CROSS, GREEN_DOT] },
  akari: { marks: [cellSymbol('bulb', 3, 'sun_moon', 2), cellSymbol('dot', 8, 'ox_B', 1), edgeCross('line')] },
  battleship: {
    marks: [{ ...cellSymbol('ship-middle', 2, 'battleship_B', 2), drags_end: true }, cellSymbol('ship-circle', 1, 'battleship_B', 2),
      cellSymbol('dot', 8, 'battleship_B', 2), cellSymbol('water', 7, 'battleship_B', 2)],
    spares: ([, name]) => name.includes('battleship')
  },
  magnets: { marks: [cellSymbol('plus', 2, 'math_G', 2), cellSymbol('minus', 3, 'math_G', 2), cellShade('shade', 1)] },
  blpo: { marks: [cellShade('shade', 1), cellSymbol('dot', 8, 'ox_B', 2)] },
  yajilin: { marks: [cellShade('shade', 1), cellSymbol('dot', 8, 'ox_B', 1), edgeCross('line')] },
  lineox: { marks: [cellSymbol('circle', 1, 'ox_E', 2), cellSymbol('cross', 4, 'ox_E', 2)] },
  rassisillai: { marks: [cellSymbol('circle', 1, 'ox_G', 1), cellShade('shade', 7)] },
  linedir: { marks: [edgeCross('line'), ARROWHEAD] },
  // The second colour is the setting's.
  edgexoi: { marks: [cellShade('yellow', 7), cellShade('second-colour', null), edgeCross('lineE')] }
}
// Where a finger's tap marks in the tools whose `type_set` also has places that only a drag uses, or that a tap does nothing on.
const TAP_PLACES = { linex: ['edge'], edgex: ['edge'], linedir: ['edge'], edgexoi: ['cell', 'edge'] }
// In cells: a finger that lays marks in a drag passes over a corner or an edge unless this near it.
const FINGER_PASSES_OVER = 0.3
// caneff: the tools whose line a finger's drag draws from cell to cell or from corner to corner, but for those whose `type_set` has no
// other places. A `slanted` line also goes to a cell or corner across a corner or a cell; a `halved` one stops at the edges' middles too.
// Left out: Edge/Aux line, whose drag draws one of two lines by the place it starts on, and Wall, whose line runs from edge to edge.
const THROUGH_CELLS = { through: 'cell' }
const THROUGH_CORNERS = { through: 'corner' }
const SLANTED_PATH = { ...THROUGH_CELLS, slanted: true }
const LINE_TOOLS = {
  combi: {
    pen: SLANTED_PATH,
    pendash: SLANTED_PATH,
    penarrow: THROUGH_CELLS,
    linex: THROUGH_CELLS,
    linedir: THROUGH_CELLS,
    lineox: THROUGH_CELLS,
    tents: THROUGH_CELLS,
    akari: THROUGH_CELLS,
    yajilin: THROUGH_CELLS,
    rassisillai: THROUGH_CELLS,
    hashi: THROUGH_CELLS,
    edgex: THROUGH_CORNERS,
    edgexoi: THROUGH_CORNERS
  },
  line: { 2: SLANTED_PATH, 5: { ...THROUGH_CELLS, halved: true } },
  lineE: { 2: { ...THROUGH_CORNERS, slanted: true }, 6: { ...THROUGH_CORNERS, halved: true } },
  special: { thermo: SLANTED_PATH, nobulbthermo: SLANTED_PATH, arrows: SLANTED_PATH, direction: SLANTED_PATH, squareframe: SLANTED_PATH }
}
// In cells: a finger that has moved less has no direction yet.
const DIRECTION_MIN = 0.15
// caneff: how far into a cell's corner, in cells along both axes together, a drag that selects cells passes over the cell,
// and one that draws a slanted line does if it is slanted itself
const DRAG_CORNER_LIMIT = 0.65

// caneff: the selection and cursor outlines are blue over a white hairline, with no glow, since red means a cell that breaks a rule
const SELECTION_COLOUR = 'oklch(0.55 0.13 255)'
const HAIRLINE_COLOUR = 'oklch(1 0 0)'
const HAIRLINE_WIDTH_PER_SELECTION_WIDTH = 1.37
const PICKING_WIDTH_PER_SELECTION_WIDTH = 1.9
// caneff: a selected cell's fill: a hueless grey, so it never reads like the conflict pink; the board is white in both themes
const SELECTION_FILL = 'oklch(0.538 0 0 / 0.05)'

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
    } // also defined in general.js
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

  // Make various backwards compatibility patches to puzzle data after loading a puzzle in case
  // it uses outdated formats etc.
  load_compat_fixes () {
    for (const mode of ['pu_q', 'pu_a']) {
      // Add multicolor data
      if (this.mode[mode].multicolor === undefined) { this.mode[mode].multicolor = ['', 1] }
    }

    for (const mode of ['pu_q', 'pu_q_col', 'pu_a', 'pu_a_col']) {
      // Put freeline with the regular array since they are now using the same one
      if (this[mode].freeline !== undefined) {
        if (this[mode].freeline.constructor.length !== 0) {
          for (var line in this[mode].freeline) {
            const split = this.split_line('line', line)
            for (var subline of split) {
              if (this[mode].line[subline] === undefined) {
                this[mode].line[subline] = this[mode].freeline[line]
              }
            }
          }
          this[mode].freeline = {}
        }
      }

      if (this[mode].freelineE !== undefined) {
        if (this[mode].freelineE.constructor.length !== 0) {
          for (var line in this[mode].freelineE) {
            const split = this.split_line('lineE', line)
            for (var subline of split) {
              if (this[mode].lineE[subline] === undefined) {
                this[mode].lineE[subline] = this[mode].freelineE[line]
              }
            }
          }
          this[mode].freelineE = {}
        }
      }
    }

    this.redraw() // We updated the line and lineE arrays, so we need to display them again. Otherwise it starts blank
  }

  make_frameline () {
    let gr = 1 // Solid line
    let ot = 2 // Thick line
    if (this.mode.grid[0] === '2') {
      gr = 11 // Dotted line
    } else if (this.mode.grid[0] === '3') {
      gr = 0 // No line
    }
    if (this.mode.grid[2] === '2') { // No Frame
      ot = gr // The line frame is the same line as the inside
    }
    let max, min, key, corner
    this.frame = {}
    for (var j = 0; j < this.centerlist.length; j++) {
      corner = this.point[this.centerlist[j]].surround.length
      for (var i = 0; i < corner; i++) {
        max = Math.max(this.point[this.centerlist[j]].surround[i], this.point[this.centerlist[j]].surround[(i + 1) % corner])
        min = Math.min(this.point[this.centerlist[j]].surround[i], this.point[this.centerlist[j]].surround[(i + 1) % corner])
        key = min.toString() + ',' + max.toString()
        if (this.frame[key]) {
          this.frame[key] = gr
        } else {
          this.frame[key] = ot
        }
      }
    }
    this.cellsoutsideFrame = []
    if (this.grid_is_square()) {
      for (var i = 1; i < this.nx0 - 1; i++) {
        // Cell Center
        const cell_firstrow = i + 1 * this.nx0
        const cell_lastrow = i + (this.ny0 - 2) * this.nx0
        this.cellsoutsideFrame.push(cell_firstrow)
        this.cellsoutsideFrame.push(cell_lastrow)

        // Left and Right Edges of first row cell
        const lr_firstrow = this.point[cell_firstrow].neighbor.sort(function (a, b) {
          return b - a // Descending
        }).slice(0, 2)
        this.cellsoutsideFrame.push(lr_firstrow[0], lr_firstrow[1])

        // Left and Right Edges of last row cell
        const lr_lastrow = this.point[cell_lastrow].neighbor.sort(function (a, b) {
          return b - a // Descending
        }).slice(0, 2)
        this.cellsoutsideFrame.push(lr_lastrow[0], lr_lastrow[1])
      }
      for (var j = 1; j < this.ny0 - 1; j++) {
        // Cell Center
        const cell_firstcol = 1 + j * this.nx0
        const cell_lastcol = this.nx0 - 2 + j * this.nx0
        this.cellsoutsideFrame.push(cell_firstcol)
        this.cellsoutsideFrame.push(cell_lastcol)

        // Top and bottom Edges of first column cell
        const lr_firstcol = this.point[cell_firstcol].neighbor.sort(function (a, b) {
          return a - b // Ascending
        }).slice(0, 2)
        this.cellsoutsideFrame.push(lr_firstcol[0], lr_firstcol[1])

        // Top and bottom Edges of last column cell
        const lr_lastcol = this.point[cell_lastcol].neighbor.sort(function (a, b) {
          return a - b // Ascending
        }).slice(0, 2)
        this.cellsoutsideFrame.push(lr_lastcol[0], lr_lastcol[1])
      }
    }

    // Remove duplicates
    this.cellsoutsideFrame = [...new Set(this.cellsoutsideFrame.sort(function (a, b) {
      return a - b // Ascending
    }))]
  }

  // Fill the neighbor array for edges and vertices

  fill_neighbors (point) {
    for (var i in point) {
      if (this.types[0].indexOf(point[i].type) !== -1) {
        for (let j = 0; j < point[i].neighbor.length; j++) {
          point[point[i].neighbor[j]].neighbor.push(parseInt(i))
        }
        for (let j = 0; j < point[i].surround.length; j++) {
          point[point[i].surround[j]].neighbor.push(parseInt(i))
        }
      }
    }
    for (var i in point) {
      if (this.types[1].indexOf(point[i].type) !== -1 || this.types[2].indexOf(point[i].type) !== -1) {
        point[i].neighbor = [...new Set(point[i].neighbor)]
      }
    }
    return point
  }

  // For this function to work correctly, cells need to have their surrond to be exact and their neighbor to contain all correct edges (there may be more edges than the correct ones)
  // This function fills in the rest of the fields, and modify incorrect fields if needed

  fix_points (point) {
    // First pass - reset fields
    for (var i in point) {
      if (this.types[0].indexOf(point[i].type) !== -1) {
        point[i].adjacent = []
      }
      if (this.types[1].indexOf(point[i].type) !== -1) {
        point[i].adjacent = []
        point[i].neighbor = []
        point[i].edge_to_vertex = []
      }
      if (this.types[2].indexOf(point[i].type) !== -1) {
        point[i].adjacent = []
        point[i].neighbor = []
        point[i].edge_to_vertex = []
      }
    }

    // Second pass - correctly link edges with their incident vertices, and vice versa
    for (var i in point) {
      // For all cells
      if (this.types[0].indexOf(point[i].type) !== -1 && point[i].use !== -1) {
        const deltas = []
        let vertices = point[i].surround
        let edge_bank = point[i].neighbor
        vertices = [...new Set(vertices)]
        edge_bank = [...new Set(edge_bank)]
        // Find all possible pairs of vertices
        for (let j = 0; j < vertices.length; j++) {
          point[vertices[j]].neighbor.push(parseInt(i))
          for (let k = j + 1; k < vertices.length; k++) {
            let not_connected = false
            const vertex1 = point[vertices[j]]
            const vertex2 = point[vertices[k]]
            for (let l = 0; l < vertices.length; l++) {
              if (l !== j && l !== k) {
                if ((this.distance_to_line(vertex1, vertex2, point[vertices[l]]) < 0.001) && this.between_points(vertex1, vertex2, point[vertices[l]])) {
                  not_connected = true
                }
              }
            }
            if (!not_connected) {
              for (let l = 0; l < edge_bank.length; l++) {
                const delta = this.distance_to_line(vertex1, vertex2, point[edge_bank[l]])
                if (this.between_points(vertex1, vertex2, point[edge_bank[l]])) {
                  deltas.push({
                    diff: delta,
                    v1: Math.min(vertices[j], vertices[k]),
                    v2: Math.max(vertices[j], vertices[k]),
                    edge: edge_bank[l]
                  })
                }
              }
            }
          }
        }
        // Sort the distance, and find the best matches
        // caneff: an edge on its vertices' line is off it only by rounding, which differs with the cell size; counted as 0,
        // the stable sort keeps the order the edges were found in, so a cage's history keys are the same at every cell size
        const onLine = (delta) => (delta.diff < 0.001 ? 0 : delta.diff)
        deltas.sort((a, b) => onLine(a) - onLine(b))
        const edges = []
        for (let j = 0; j < vertices.length; j++) {
          // Fill in the edge_to_vertex data, and add the cell to the edge's neighbour
          point[deltas[j].edge].edge_to_vertex = [deltas[j].v1, deltas[j].v2]
          point[deltas[j].edge].neighbor.push(parseInt(i))
          edges.push(deltas[j].edge)
        }
        point[i].neighbor = edges
      }
    }
    // Third pass - fix cells and vertices' adjacent fields
    for (var i in point) {
      // For all edges, which now have correct edge_to_vertex and neighbor data
      if (this.types[2].indexOf(point[i].type) !== -1) {
        const edge = point[i]
        for (let j = 0; j < 2; j++) {
          // Fix vertices adjacent
          if (edge.edge_to_vertex) {
            if (edge.edge_to_vertex.length == 2) {
              point[edge.edge_to_vertex[j]].adjacent.push(parseInt(edge.edge_to_vertex[(j + 1) % 2]))
            }
          }
          // Fix cells adjacent
          if (edge.neighbor.length == 2) {
            point[edge.neighbor[j]].adjacent.push(parseInt(edge.neighbor[(j + 1) % 2]))
          }
        }
        // Fix vertices' edge_to_vertex
        if (edge.edge_to_vertex) {
          for (let j = 0; j < edge.edge_to_vertex.length; j++) { point[edge.edge_to_vertex[j]].edge_to_vertex.push(parseInt(i)) }
        }
      }
    }
    return point
  }

  // Create connections for all corners
  point_connect_corners (point) {
    for (const i in point) {
      if (this.types[2].indexOf(point[i].type) !== -1) {
        const edge = point[i]
        const cells = edge.neighbor
        const vertices = edge.edge_to_vertex
        if (vertices.length == 2) {
          for (let j = 0; j < cells.length; j++) {
            if (!!point[this.corner_table[cells[j]][vertices[0]]] && !!point[this.corner_table[cells[j]][vertices[1]]]) {
              point[this.corner_table[cells[j]][vertices[0]]].adjacent.push(parseInt(this.corner_table[cells[j]][vertices[1]]))
              point[this.corner_table[cells[j]][vertices[1]]].adjacent.push(parseInt(this.corner_table[cells[j]][vertices[0]]))
            }
          }
        }
        if (cells.length == 2) {
          for (let j = 0; j < 2; j++) {
            if (!!point[this.corner_table[cells[0]][vertices[j]]] && !!point[this.corner_table[cells[1]][vertices[j]]]) {
              point[this.corner_table[cells[1]][vertices[j]]].adjacent.push(parseInt(this.corner_table[cells[0]][vertices[j]]))
              point[this.corner_table[cells[0]][vertices[j]]].adjacent.push(parseInt(this.corner_table[cells[1]][vertices[j]]))
            }
          }
        }
      }
    }
    return point
  }

  // Add neighbor and surround to each of the corners
  point_fillin_corners (point) {
    const cells = []
    const corners = []
    for (const i in point) {
      if (this.types[0].indexOf(point[i].type) !== -1) {
        cells.push(parseInt(i))
      }
      if (this.types[3].indexOf(point[i].type) !== -1 && point[i].use === 1) {
        corners.push(parseInt(i))
        point[i].adjacent = []
        point[i].neighbor = []
        point[i].surround = []
      }
    }
    for (let i = 0; i < cells.length; i++) {
      this.corner_table[cells[i]] = []
      const cell = point[cells[i]]
      for (let j = 0; j < cell.surround.length; j++) {
        const vertex = point[cell.surround[j]]
        let min = 1
        let corner = 0
        for (let k = 0; k < corners.length; k++) {
          const corner_point = point[corners[k]]
          const diff = this.distance_to_line(cell, vertex, corner_point)
          if ((min > diff) && (Math.min(vertex.use, cell.use) !== -1) && this.between_points(vertex, cell, corner_point)) {
            min = diff
            corner = corners[k]
          }
        }
        if (corner !== 0) {
          point[corner].surround.push(parseInt(cell.surround[j]))
          point[corner].neighbor.push(parseInt(cells[i]))
          this.corner_table[cells[i]][cell.surround[j]] = corner
        }
      }
    }
    return point
  }

  // Helper functions
  distance_to_line (line1, line2, point) {
    if (!line1 || !line2 || !point) {
      return Number.MAX_VALUE
    }
    return Math.abs((line1.y - line2.y) * point.x - (line1.x - line2.x) * point.y + (line1.x * line2.y) - (line1.y * line2.x)) /
            Math.sqrt((line1.y - line2.y) ** 2 + (line1.x - line2.x) ** 2)
  }

  between_points (p1, p2, test) {
    if (!p1 || !p2 || !test) {
      return false
    }
    return (Math.min(p1.x, p2.x) <= (test.x + 0.00001)) && ((test.x - 0.00001) <= Math.max(p1.x, p2.x)) &&
            (Math.min(p1.y, p2.y) <= (test.y + 0.00001)) && ((test.y - 0.00001) <= Math.max(p1.y, p2.y))
  }

  // Create corners to be used by the puzzle
  create_corners (point, radius, k) {
    for (const i in point) {
      if (this.types[0].indexOf(point[i].type) !== -1 && point[i].use !== -1) {
        this.corner_table[i] = []
        const cell = point[i]
        for (let j = 0; j < cell.surround.length; j++) {
          point[k] = new Point(cell.x * radius + point[cell.surround[j]].x * (1 - radius), cell.y * radius + point[cell.surround[j]].y * (1 - radius), 6, [], [parseInt(cell.surround[j])], 1, [parseInt(i)])
          this.corner_table[i][cell.surround[j]] = parseInt(k)
          k = k + 1
        }
      }
    }
    return [point, k]
  }

  point_move (x, y, theta) {
    const x0 = this.canvasx * 0.5 + 0.5 // Rotate the canvas center +0.5, enter x,y +0.5 when moving in parallel
    const y0 = this.canvasy * 0.5 + 0.5
    let x1, y1, x2, y2
    theta = theta / 180 * Math.PI
    for (const i in this.point) {
      x1 = this.point[i].x + x
      y1 = this.point[i].y + y
      x2 = (x1 - x0) * Math.cos(theta) - (y1 - y0) * Math.sin(theta) + x0
      y2 = (x1 - x0) * Math.sin(theta) + (y1 - y0) * Math.cos(theta) + y0
      this.point[i].x = x2
      this.point[i].y = y2
    }
    this.point_usecheck()
  }

  search_center () {
    let xmax = 0
    let xmin = 1e5
    let ymax = 0
    let ymin = 1e5
    for (var i of this.centerlist) {
      if (this.point[i].x > xmax) {
        xmax = this.point[i].x
      }
      if (this.point[i].x < xmin) {
        xmin = this.point[i].x
      }
      if (this.point[i].y > ymax) {
        ymax = this.point[i].y
      }
      if (this.point[i].y < ymin) {
        ymin = this.point[i].y
      }
    }
    const x = (xmax + xmin) / 2
    const y = (ymax + ymin) / 2
    this.width = (xmax - xmin) / this.size + 2
    this.height = (ymax - ymin) / this.size + 2

    let min0; let min = 10e6
    let num = 0
    for (var i in this.point) {
      min0 = (x - this.point[i].x) ** 2 + (y - this.point[i].y) ** 2
      if (min0 < min) {
        min = min0
        num = i
      }
    }
    this.center_n = parseInt(num)
  }

  search_center_pixel () {
    const obj = this.gridspace_calculate()
    const yu = obj.yu
    const yd = obj.yd
    const xl = obj.xl
    const xr = obj.xr
    const x = (xl + xr) / 2
    const y = (yu + yd) / 2
    this.width = (xr - xl) / this.size + 1
    this.height = (yd - yu) / this.size + 1

    let min0; let min = 10e6
    let num = 0
    for (const i in this.point) {
      min0 = (x - this.point[i].x) ** 2 + (y - this.point[i].y) ** 2
      if (min0 < min) {
        min = min0
        num = i
      }
    }
    this.center_n = parseInt(num)

    let out = 1
    if (yu <= 0 || yd >= this.canvasy || xl <= 0 || xr >= this.canvasx) {
      out = 0
    }
    return out
  }

  rotate_UD () {
    this.point_reflect_UD()
    this.reflect[1] *= -1
    this.redraw()
  }

  rotate_LR () {
    this.point_reflect_LR()
    this.reflect[0] *= -1
    this.redraw()
  }

  point_reflect_LR () {
    const x0 = this.canvasx * 0.5 + 0.5
    for (const i in this.point) {
      this.point[i].x = 2 * x0 - this.point[i].x
    }
    this.point_usecheck()
  }

  point_reflect_UD () {
    const y0 = this.canvasy * 0.5 + 0.5
    for (const i in this.point) {
      this.point[i].y = 2 * y0 - this.point[i].y
    }
    this.point_usecheck()
  }

  rotate_center () {
    this.search_center_pixel() // Calculate center coordinates from pixel data
    this.point_move((this.canvasx * 0.5 - this.point[this.center_n].x + 0.5), (this.canvasy * 0.5 - this.point[this.center_n].y + 0.5), 0)
    this.point_usecheck()
    this.redraw()
  }

  rotate_size () {
    let out = 0
    let i = 0
    while (out === 0 && i < 10) { // If the image sticks out, try again 5 times
      out = this.search_center_pixel()
      this.width_c = this.width
      this.height_c = this.height
      this.canvasxy_update()
      this.canvas_size_setting()
      this.point_move((this.canvasx * 0.5 - this.point[this.center_n].x + 0.5), (this.canvasy * 0.5 - this.point[this.center_n].y + 0.5), 0)
      this.point_usecheck()
      this.redraw()
      i++
    }
  }

  rotate_grid (th, canvasupdate = true) {
    this.theta = (this.theta + th * this.reflect[0] * this.reflect[1] + 360) % 360
    if (canvasupdate) {
      this.canvasxy_update()
      this.canvas_size_setting()
    }
    this.point_move(0, 0, th)
    this.redraw()
  }

  rotate_theta (th, sign = 1) {
    th = (th + (sign * this.theta))
    if (this.reflect[0] === -1) {
      th = (180 - th + 360) % 360
    }
    if (this.reflect[1] === -1) {
      th = (360 - th + 360) % 360
    }
    th = th / 180 * Math.PI
    return th
  }

  resize_top (sign, celltype = 'black') {
    sign = parseInt(sign)
    if ((this.ny + 1 * sign) <= this.gridmax.square && (this.ny + 1 * sign) > 0) {
      this.resize_board('t', sign, celltype)
      this.redraw()
    } else {
      if (sign === 1) {
        errorMsg('Max row size reached <h2 class="warn">' + this.gridmax.square + '</h2>')
      } else {
        errorMsg('Min row size reached <h2 class="warn">1</h2>')
      }
    }
  }

  resize_bottom (sign, celltype = 'black') {
    sign = parseInt(sign)
    if ((this.ny + 1 * sign) <= this.gridmax.square && (this.ny + 1 * sign) > 0) {
      this.resize_board('b', sign, celltype)
      this.redraw()
    } else {
      if (sign === 1) {
        errorMsg('Max row size reached <h2 class="warn">' + this.gridmax.square + '</h2>')
      } else {
        errorMsg('Min row size reached <h2 class="warn">1</h2>')
      }
    }
  }

  resize_left (sign, celltype = 'black') {
    sign = parseInt(sign)
    if ((this.nx + 1 * sign) <= this.gridmax.square && (this.nx + 1 * sign) > 0) {
      this.resize_board('l', sign, celltype)
      this.redraw()
    } else {
      if (sign === 1) {
        errorMsg('Max column size reached <h2 class="warn">' + this.gridmax.square + '</h2>')
      } else {
        errorMsg('Min column size reached <h2 class="warn">1</h2>')
      }
    }
  }

  resize_right (sign, celltype = 'black') {
    sign = parseInt(sign)
    if ((this.nx + 1 * sign) <= this.gridmax.square && (this.nx + 1 * sign) > 0) {
      this.resize_board('r', sign, celltype)
      this.redraw()
    } else {
      if (sign === 1) {
        errorMsg('Max column size reached <h2 class="warn">' + this.gridmax.square + '</h2>')
      } else {
        errorMsg('Min column size reached <h2 class="warn">1</h2>')
      }
    }
  }

  make_resize_point_translator (side, sign, originalnx0, originalny0) {
    const stride = originalnx0 * originalny0
    if (side === 't') {
      // Shift point to the next row
      return (k) => {
        if (k >= 0) {
          k = parseInt(k)
          const band = Math.floor(k / stride)
          const offset = [1, 2, 3, 4, 8, 8, 8, 8, 12, 12, 12, 12][band] * originalnx0 || 0
          return k + offset * sign
        } else {
          return k
        }
      }
    }
    if (side === 'b') {
      // Maintain point in the same row
      return (k) => {
        if (k >= 0) {
          k = parseInt(k)
          const band = Math.floor(k / stride)
          const offset = [0, 1, 2, 3, 4, 4, 4, 4, 8, 8, 8, 8][band] * originalnx0 || 0
          return k + offset * sign
        } else {
          return k
        }
      }
    }
    if (side === 'l') {
      // Shift point to next column
      return (k) => {
        if (k >= 0) {
          k = parseInt(k)
          const factor = Math.floor(k / stride)
          const typeOffset = [0, 1, 2, 3, 4, 4, 4, 4, 8, 8, 8, 8][factor] || 0
          const pointsPerType = [1, 1, 1, 1, 4, 4, 4, 4, 4, 4, 4, 4][factor] || 1
          const normal_cursor = parseInt((k - typeOffset * stride) / pointsPerType)
          const offset = (parseInt(normal_cursor / originalnx0) + 1) * pointsPerType + typeOffset * originalny0
          return k + offset * sign
        } else {
          return k
        }
      }
    }
    if (side === 'r') {
      // Maintain point in the same column
      return (k) => {
        if (k >= 0) {
          k = parseInt(k)
          const factor = Math.floor(k / stride)
          const typeOffset = [0, 1, 2, 3, 4, 4, 4, 4, 8, 8, 8, 8][factor] || 0
          const pointsPerType = [1, 1, 1, 1, 4, 4, 4, 4, 4, 4, 4, 4][factor] || 1
          const normal_cursor = parseInt((k - typeOffset * stride) / pointsPerType)
          const offset = (parseInt(normal_cursor / originalnx0)) * pointsPerType + typeOffset * originalny0
          return k + offset * sign
        } else {
          return k
        }
      }
    }
  }

  resize_board (side, sign, celltype = 'black') {
    const originalspace = [...this.space]
    if (celltype === 'white') {
      const spaceSide = ['t', 'b', 'l', 'r'].indexOf(side)
      // Over, under, left, right
      if (sign === 1) {
        this.space[spaceSide] = this.space[spaceSide] + 1
      } else {
        if (this.space[spaceSide] > 0) {
          this.space[spaceSide] = this.space[spaceSide] - 1
        } else {
          return // Protect board content
        }
      }
    }
    const originalnx0 = parseInt(this.nx0)
    const originalny0 = parseInt(this.ny0)

    if (side === 't' || side === 'b') {
      this.ny = this.ny + (1 * sign) // Rows, Adding/Removing 1 row
      this.ny0 = this.ny + 4
      if ((this.get_orientation('t') % 2) === 0) {
        this.height0 = this.ny + 1
        this.height_c = this.height0
        this.height = this.height_c
        this.canvasy = this.height_c * this.size
      } else {
        this.width0 = this.ny + 1
        this.width_c = this.width0
        this.width = this.width_c
        this.canvasx = this.width_c * this.size
      }
    } else {
      this.nx = this.nx + (1 * sign) // Columns, Adding/Removing 1 column
      this.nx0 = this.nx + 4
      if ((this.get_orientation('r') % 2) === 0) {
        this.width0 = this.nx + 1
        this.width_c = this.width0
        this.width = this.width_c
        this.canvasx = this.width_c * this.size
      } else {
        this.height0 = this.nx + 1
        this.height_c = this.height0
        this.height = this.height_c
        this.canvasy = this.height_c * this.size
      }
    }

    // Find the missing and added boxes
    const old_centerlist = this.centerlist
    const old_idealcenterlist = [] // If no box was missing
    for (let j = 2 + originalspace[0]; j < originalny0 - 2 - originalspace[1]; j++) {
      for (let i = 2 + originalspace[2]; i < originalnx0 - 2 - originalspace[3]; i++) { // the top and left edges are unused
        old_idealcenterlist.push(i + j * originalnx0)
      }
    }
    const boxremove = old_idealcenterlist.filter(x => old_centerlist.indexOf(x) === -1)
    const boxadd = old_centerlist.filter(x => old_idealcenterlist.indexOf(x) === -1)

    this.create_point()
    this.centerlist = []
    // Create full centerlist to allow correct board centering
    for (let j = 2; j < this.ny0 - 2; j++) {
      for (let i = 2; i < this.nx0 - 2; i++) {
        this.centerlist.push(i + j * (this.nx0))
      }
    }

    this.search_center()
    this.center_n0 = this.center_n
    this.canvasxy_update()
    this.canvas_size_setting()
    this.point_move((this.canvasx * 0.5 - this.point[this.center_n].x + 0.5), (this.canvasy * 0.5 - this.point[this.center_n].y + 0.5), this.theta)
    if (this.reflect[0] === -1) {
      this.point_reflect_LR()
    }
    if (this.reflect[1] === -1) {
      this.point_reflect_UD()
    }

    // Translate function
    const translate_fn = this.make_resize_point_translator(side, sign, originalnx0, originalny0)

    // Reset centerlist to match the margins
    this.centerlist = []
    for (let j = 2 + this.space[0]; j < this.ny0 - 2 - this.space[1]; j++) {
      for (let i = 2 + this.space[2]; i < this.nx0 - 2 - this.space[3]; i++) { // the top and left edges are unused
        this.centerlist.push(i + j * (this.nx0))
      }
    }

    // Remove Box elements
    for (let n = 0; n < boxremove.length; n++) {
      const num = boxremove[n]
      const m = translate_fn(num)
      const index = this.centerlist.indexOf(m)
      if (index !== -1) {
        this.centerlist.splice(index, 1)
      }
    }

    // Add Box elements
    for (let n = 0; n < boxadd.length; n++) {
      const num = boxadd[n]
      const m = translate_fn(num)
      const index = this.centerlist.indexOf(m)
      if (index === -1) {
        this.centerlist.push(m)
      }
    }

    this.make_frameline()
    this.translate_puzzle_elements(translate_fn)
  }

  // Universal function to translate all elements in a puzzle:
  // - cursor
  // - selection
  // - conflicts
  // - all pu_q and pu_a puzzle elements
  // - embedded solution (single and multiple)
  //
  // Currently used for resizing the board.
  // Or in the future to insert or delete a row/col, given the proper translate function.
  translate_puzzle_elements (translate_fn) {
    this.cursol = translate_fn(this.cursol)
    this.cursolS = translate_fn(this.cursolS)
    if (this.last_press !== null) {
      this.last_press = translate_fn(this.last_press)
    }
    this.freelinecircle_g[0] = translate_fn(this.freelinecircle_g[0])
    this.freelinecircle_g[1] = translate_fn(this.freelinecircle_g[1])
    this.selection = this.selection.map(translate_fn)
    this.conflict_cells = this.conflict_cells.map(translate_fn)

    const pu_qa = ['pu_q', 'pu_a', 'pu_q_col', 'pu_a_col']

    for (const i of pu_qa) {
      // Translate redo/undo/replay buffer
      for (const commandstack of ['command_redo', 'command_undo', 'command_replay']) {
        // caneff: copies, since a save tells a changed entry by identity (#978)
        this[i][commandstack].__a = this[i][commandstack].__a.map(a => a && this.translateEntry([...a], translate_fn))
      }

      // Translate point features
      for (const feature of ['surface', 'number', 'numberS', 'symbol']) {
        if (this[i][feature]) {
          const temp = this[i][feature]
          this[i][feature] = {}
          const keys = Object.keys(temp)
          for (let k = 0; k < keys.length; k++) {
            const m = translate_fn(keys[k])
            this[i][feature][m] = temp[keys[k]]
          }
        }
      }

      // Translate point-pair features
      for (const feature of ['line', 'lineE', 'deletelineE', 'wall', 'cage']) {
        if (this[i][feature]) {
          const temp = this[i][feature]
          this[i][feature] = {}
          for (const k in temp) {
            if (k.includes(',')) {
              const k1 = translate_fn(k.split(',')[0])
              const k2 = translate_fn(k.split(',')[1])
              const key = (k1.toString() + ',' + k2.toString())
              this[i][feature][key] = temp[k]
            } else { // Exception for 'x' mark
              const m = translate_fn(k)
              this[i][feature][m] = temp[k]
            }
          }
        }
      }

      // Translate point array features
      for (const feature of LIST_FEATURES) {
        if (this[i][feature]) {
          const temp = this[i][feature]
          this[i][feature] = new Array(temp.length)
          for (const k in temp) {
            if (Array.isArray(temp[k])) {
              for (let m = 0; m <= (temp[k].length - 1); m++) {
                temp[k][m] = translate_fn(temp[k][m])
              }
            }
            this[i][feature][k] = temp[k]
          }
        }
      }
    }

    // Translate solution
    if (this.solution) {
      // caneff: a solution entry is a cell index, an exact surface array [cell, color...], or a "cell,value" key such as "75,1E"
      const translate_solution_cell = (entry) => {
        if (Array.isArray(entry)) {
          return [translate_fn(entry[0]), ...entry.slice(1)]
        }
        const parts = entry.toString().split(',')
        parts[0] = translate_fn(parts[0])
        return parts.join(',')
      }
      if (!this.multisolution) {
        const sol = JSON.parse(this.solution)
        for (const sol_count in sol) {
          if (sol[sol_count]) {
            switch (parseInt(sol_count)) {
              case 0: // shading
                for (const i in sol[sol_count]) {
                  sol[sol_count][i] = translate_solution_cell(sol[sol_count][i])
                }
                break
              case 1: // Line / FreeLine
              case 2: // Edge / FreeEdge
              case 3: // Wall
                for (const i in sol[sol_count]) {
                  const parts = sol[sol_count][i].split(',')
                  parts[0] = translate_fn(parts[0])
                  parts[1] = translate_fn(parts[1])
                  sol[sol_count][i] = parts.join(',')
                }
                break
              case 4: // Number
                for (const i in sol[sol_count]) {
                  const parts = sol[sol_count][i].split(',')
                  parts[0] = translate_fn(parts[0])
                  sol[sol_count][i] = parts.join(',')
                }
                break
              case 5: // Symbol
                for (const i in sol[sol_count]) {
                  sol[sol_count][i] = translate_solution_cell(sol[sol_count][i])
                }
                break
            }
            sol[sol_count].sort()
          }
        }
        pu.solution = JSON.stringify(sol)
      } else {
        const sol = this.solution
        let sol_count = -1 // as list indexing starts at 0

        // loop through and check which "OR" settings are selected
        for (const id of this.answer_check_ticked(true)) {
          // incrementing solution count by 1
          sol_count++

          // Extracting the checkbox id. First 7 chracters "sol_or_" are sliced.
          const sol_id = id.slice(7)
          switch (sol_id) {
            case 'surface':
            case 'surface_exact':
            case 'number':
            case 'math':
              for (const i in sol[sol_count]) {
                sol[sol_count][i] = translate_solution_cell(sol[sol_count][i])
              }
              break
            case 'loopline':
            case 'loopline_exact':
            case 'loopedge':
            case 'loopedge_exact':
            case 'wall':
              for (const i in sol[sol_count]) {
                const parts = sol[sol_count][i].split(',')
                parts[0] = translate_fn(parts[0])
                parts[1] = translate_fn(parts[1])
                sol[sol_count][i] = parts.join(',')
              }
              break
            case 'square':
            case 'circle':
            case 'tri':
            case 'arrow':
            case 'battleship':
            case 'tent':
            case 'star':
            case 'akari':
            case 'mine':
              for (const i in sol[sol_count]) {
                sol[sol_count][i] = translate_fn(sol[sol_count][i]).toString()
              }
              break
          }
          sol[sol_count].sort()
        }
      }
    }
  }

  rotate_reset () {
    this.width_c = this.width0
    this.height_c = this.height0
    this.center_n = this.center_n0 // reset for maketext
    this.canvasxy_update()
    this.canvas_size_setting()
    this.point_move((this.canvasx * 0.5 - this.point[this.center_n].x + 0.5), (this.canvasy * 0.5 - this.point[this.center_n].y + 0.5), 0)
    this.redraw()
  }

  point_usecheck () {
    for (const i in this.point) {
      if (this.point[i].use !== -1) {
        if (this.point[i].x < this.margin || this.point[i].x > this.canvasx - this.margin || this.point[i].y < this.margin || this.point[i].y > this.canvasy - this.margin) {
          this.point[i].use = 0
        } else {
          this.point[i].use = 1
        }
      }
    }
  }

  canvasxy_update () { // space for imagesave
    this.size = this.displaysize
    this.canvasx = (this.width_c) * this.size
    this.canvasy = (this.height_c) * this.size
  }

  canvas_size_setting () {
    this.canvas.width = this.canvasx * this.resol
    this.canvas.height = this.canvasy * this.resol
    PatchRedraw.forget(this.canvas) // caneff: setting a canvas's size blanks it (#987)
    this.ctx.scale(this.resol, this.resol)
    this.canvas.style.width = this.canvasx.toString() + 'px'
    this.canvas.style.height = this.canvasy.toString() + 'px'
    this.obj.style.width = this.canvas.style.width
    this.obj.style.height = this.canvas.style.height
  }

  gridspace_calculate () {
    this.redraw()
    // ピクセルデータから計算
    const pixels = this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height)
    const data = pixels.data

    const iswhite = function (r, g, b) {
      return (r > 250) && (g > 250) && (b > 250)
    }
    for (var i = 0, len = data.length; i < len; i += 4) {
      var r = data[i]
      var g = data[i + 1]
      var b = data[i + 2]
      if (!iswhite(r, g, b)) {
        var yu = (Math.floor((i / 4) / this.canvas.width)) / this.resol
        break
      }
    }
    ;
    for (var i = data.length - 4; i > 0; i -= 4) {
      var r = data[i]
      var g = data[i + 1]
      var b = data[i + 2]
      if (!iswhite(r, g, b)) {
        var yd = (Math.floor((i / 4) / this.canvas.width) + 1) / this.resol
        break
      }
    }
    for (var i = 0, len = data.length; i < len; i += 4) {
      var j = ((i / 4) % this.canvas.height) * this.canvas.width * 4 + Math.floor((i / 4) / this.canvas.height) * 4
      var r = data[j]
      var g = data[j + 1]
      var b = data[j + 2]
      if (!iswhite(r, g, b)) {
        var xl = (((j / 4) % this.canvas.width)) / this.resol
        break
      }
    }
    ;
    for (var i = data.length - 4; i > 0; i -= 4) {
      var j = ((i / 4) % this.canvas.height) * this.canvas.width * 4 + Math.floor((i / 4) / this.canvas.height) * 4
      var r = data[j]
      var g = data[j + 1]
      var b = data[j + 2]
      if (!iswhite(r, g, b)) {
        var xr = (((j / 4) % this.canvas.width) + 1) / this.resol
        break
      }
    }

    const obj = {}
    obj.yu = yu
    obj.yd = yd
    obj.xl = xl
    obj.xr = xr
    return obj
  }

  grid_is_square () {
    return (this.gridtype == 'square' || this.gridtype == 'kakuro' || this.gridtype == 'sudoku')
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
      pu.cursolS = 4 * (pu.cursol + pu.nx0 * pu.ny0)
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
    // caneff: each pen keeps a style of its own, so picking one leaves the other Composite tools' style as it was (#1277)
    const combi = this.mode[this.mode.qa].combi
    if (PEN_STYLES[combi[0]] || PEN_STYLES[mode]) {
      this.kept_combi_styles ??= { pu_q: {}, pu_a: {} }
      const kept = this.kept_combi_styles[this.mode.qa]
      kept[PEN_STYLES[combi[0]] ? combi[0] : 'others'] = combi[1]
      combi[1] = kept[PEN_STYLES[mode] ? mode : 'others'] ?? PEN_STYLES[mode]?.[0] ?? ''
    }
    combi[0] = mode
    // caneff: a press the last tool never saw released must not go on in this one
    this.pen_sweep = null
    if (PEN_STYLES[mode]) {
      this.drawing_mode = -1
    }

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
    // caneff: a polygon stays open between clicks, and the other layer must not go on with it (#1298)
    const { edit_mode, special } = this.mode[this.mode.qa]
    if (mode !== this.mode.qa && this.drawing && edit_mode === 'special' && special[0] === 'polygon') {
      if (this.trailing_polygon) this[this.mode.qa].polygon.at(-1)?.pop()
      this.drawing = false
    }
    this.mode.qa = mode
    this.mode_set(this.mode[this.mode.qa].edit_mode) // includes redraw
    this.redraw() // cursol
  }

  // caneff: `part` is the line style (grid), the points (lat) or the frame (out); `value` is Penpa+'s number for the choice
  mode_grid (part, value) {
    const at = ['grid', 'lat', 'out'].indexOf(part)
    if (at !== -1) {
      this.mode.grid[at] = value
    }
  }

  /// ////SAVE/////////

  __export_text_shared (multisolution, drawEdges = this.draw_edges) {
    // caneff: the size the puzzle came with, never a fitted one
    const size = Math.min(this.writes_drawn_size ? this.size : this.link_size, CELL_SIZE_MAX)
    // Scaled through the cell count, `canvasx / this.size`: Penpa+ reads the canvas size with parseInt, and scaling by
    // `size / this.size` can land a hair under a whole number (629.99... for 1225 px at 175 px a cell).
    const canvasx = this.canvasx / this.size * size
    const canvasy = this.canvasy / this.size * size
    let text = ''
    text = this.gridtype + ',' + this.nx.toString() + ',' + this.ny.toString() + ',' + size.toString() + ',' +
            this.theta.toString() + ',' + this.reflect.toString() + ',' + canvasx + ',' + canvasy + ',' + this.center_n + ',' + this.center_n0 + ',' +
            this.sudoku[0].toString() + ',' + this.sudoku[1].toString() + ',' + this.sudoku[2].toString() + ',' + this.sudoku[3].toString()

    // Puzzle title
    const titleinfo = this.share_info.title
    text += ',' + 'Title: ' + HEADER_TEXT.line.encode(titleinfo)

    // Puzzle author
    const authorinfo = this.share_info.author
    text += ',' + 'Author: ' + HEADER_TEXT.line.encode(authorinfo)

    // Puzzle Source
    text += ',' + HEADER_TEXT.line.encode(this.share_info.source) // caneff: a comma shifts the header, so Source is escaped too

    // Puzzle Rules
    const ruleinfo = this.share_info.rules
    text += ',' + HEADER_TEXT.rules.encode(ruleinfo)

    // Border button status
    const border_status = drawEdges ? 'ON' : 'OFF'
    text += ',' + border_status

    // Multi Solution status, it will be true only when generating solution checking
    text += ',' + multisolution

    // Background image
    text += ',' + encrypt_data(JSON.stringify(this.bg_image_data_at_size(size)))

    return text + '\n'
  }

  __export_list_tab_shared () {
    const list = []
    if (this.centerlist.length > 0) {
      list.push(this.centerlist[0])
      for (let i = 1; i < this.centerlist.length; i++) {
        list.push(this.centerlist[i] - this.centerlist[i - 1])
      }
    }
    let text = JSON.stringify(list) + '\n'

    // Copy the tab selector modes
    text += JSON.stringify(this.tab_set) + '\n'

    return text
  }

  // caneff: Penpa+'s site knows no pen tool, and a drag there throws with a tool it does not know, so what is written for it to
  // open names Line x with the pen's line style (#1277).
  __mode_for_link () {
    const named = (layer) => {
      const { combi } = this.mode[layer]
      return PEN_STYLES[combi[0]] ? { ...this.mode[layer], combi: ['linex', ...combi.slice(1)] } : this.mode[layer]
    }
    return { ...this.mode, pu_q: named('pu_q'), pu_a: named('pu_a') }
  }

  __export_version_shared (options = {}) {
    let text = ''

    text += JSON.stringify(options.comp ? 'comp' : 'x') + '\n'

    // Version
    text += JSON.stringify(this.version) + '\n'

    // Save submode/style/combi settings
    text += JSON.stringify(this.__mode_for_link()) + '\n'

    // Don't save theme setting in solving as solver might want his own theme, but having this placeholder to match the size with other url modes
    text += JSON.stringify('x') + '\n'

    // Custom Colors
    text += (this.custom_colors_on) ? '1\n' : '0\n'

    return text
  }

  __get_answer_settings (type) {
    type = type || '' // blank or "_or"

    // save answer check settings
    return Object.fromEntries(this.answer_check_boxes(type === '_or').map(id => [id, this.answer_check.has(id)]))
  }

  __export_solcheck_shared () {
    return JSON.stringify(this.__get_answer_settings()) + '\n'
  }

  __export_checker_shared () {
    let text = JSON.stringify(this.__get_answer_settings('_or')) + '\n'

    // Save genre tags
    text += JSON.stringify(this.user_tags)

    return text
  }

  maketext_baseurl () {
    // Replace base URL with canonical github url if shortening, so links are still valid externally
    if (this.shorten_links &&
            (location.href.startsWith('http://localhost') || location.href.startsWith('file://'))) {
      return 'https://chinstrap45.github.io/penpa-edit/'
    } else if (location.hash) {
      // This is to account for old links and new links together
      return location.href.split('#')[0]
    } else {
      return location.href.split('?')[0]
    }
  }

  __layer_without (layer, stacks) {
    const kept = stacks.map(name => this[layer][name].__a)
    stacks.forEach(name => { this[layer][name].__a = [] })
    const line = JSON.stringify(this[layer])
    stacks.forEach((name, i) => { this[layer][name].__a = kept[i] })
    return line
  }

  // caneff: the one writer of a link's puzzle data; each line is at the position load() reads it from.
  // `answer` is null for a solve link, else the stacks left out of the answer layers. `timer` is the solver's elapsed time,
  // whose line stands in for one of the dummies. A null `message` is written as false.
  __write_link ({ multi = false, answer = null, timer = null, comp = false, message = null, drawEdges = this.draw_edges }) {
    let text = this.__export_text_shared(multi, drawEdges)

    text += JSON.stringify(this.space) + '\n'
    const mode = this.__mode_for_link()
    if (answer) {
      text += JSON.stringify(mode) + '\n'
    } else {
      const edit_mode = mode.pu_a.edit_mode
      text += [mode.grid, edit_mode, mode.pu_a[edit_mode]].map(part => JSON.stringify(part)).join('~') + '\n'
    }

    // No need to save replay information in the link
    text += this.__layer_without('pu_q', Puzzle.HISTORY) + '\n'
    text += (answer ? this.__layer_without('pu_a', answer) : '') + '\n'

    text += this.__export_list_tab_shared()

    if (timer !== null) {
      text += timer + '\n'
    }
    text += this.__export_solcheck_shared()
    if (timer === null) {
      text += JSON.stringify('x') + '\n' // dummy to compensate the time saver
    }
    text += this.__export_version_shared({ comp })

    text += this.__layer_without('pu_q_col', Puzzle.HISTORY) + '\n'
    text += (answer ? this.__layer_without('pu_a_col', answer) : 'x') + '\n'

    text += this.__export_checker_shared()

    // Custom Answer Message
    text += '\n' + (message === null ? false : HEADER_TEXT.rules.encode(message))

    for (let i = 0; i < COMPRESS_SUB.length; i++) {
      text = text.split(COMPRESS_SUB[i][0]).join(COMPRESS_SUB[i][1])
    }

    return encrypt_data(text)
  }

  maketext () {
    const ba = this.__write_link({
      answer: [...Puzzle.HISTORY, 'command_replay'],
      message: this.mmode === 'solve' ? null : this.share_info.message
    })
    const url = this.maketext_baseurl()

    return url + '#m=edit&p=' + ba
  }

  maketext_duplicate () {
    const solving = this.mmode === 'solve'
    // Retain undo in solve mode
    const answer = solving ? ['command_redo'] : [...Puzzle.HISTORY, 'command_replay']
    const ba = this.__write_link({
      // if solution check exists, then read multisolution variable or else set to false
      multi: this.solution ? this.multisolution : false,
      answer,
      timer: solving ? sw_timer.getTimeValues().toString(['days', 'hours', 'minutes', 'seconds', 'secondTenths']) : null,
      comp: this.comp,
      message: this.share_info.message,
      drawEdges: this.link_draw_edges ?? this.draw_edges
    })
    const url = this.maketext_baseurl()

    let solution_clone
    // if solution exist then copy the solution as well
    if (this.solution) {
      if (this.multisolution) {
        solution_clone = JSON.stringify(this.solution)
      } else {
        solution_clone = this.solution
      }
      const ba_s = encrypt_data(solution_clone)
      return url + '#m=edit&p=' + ba + '&a=' + ba_s
    } else {
      return url + '#m=edit&p=' + ba
    }
  }

  maketext_solve (type = 'none') {
    // if solution check exists, then read multisolution variable or else set to false
    let multi = false
    if (type === 'answercheck') {
      this.checkall_status() // this will update the multisolution status
      multi = this.multisolution
    }

    const ba = this.__write_link({ multi, message: type === 'answercheck' ? this.share_info.message : null })
    const url = this.maketext_baseurl()

    return url + '#m=solve&p=' + ba
  }

  maketext_compsolve () {
    const ba = this.__write_link({ comp: true })
    const url = this.maketext_baseurl()

    return url + '#m=solve&p=' + ba
  }

  maketext_solve_solution () {
    const text_head = this.maketext_solve('answercheck')
    const text = JSON.stringify(this.make_solution())

    const ba = encrypt_data(text)
    return text_head + '&a=' + ba
  }

  maketext_replay () {
    const text_head = pu.maketext_solve()

    // encrypt the data
    let replay
    const replay_arr = [...pu.pu_a.command_replay.__a]
    try {
      replay = encrypt_data(JSON.stringify(replay_arr.reverse()))
    } catch (err) {
      replay = 'penpaerror'
    }
    if (replay == null || replay == '') {
      replay = 'penpaerror-replayisblank'
    }

    // puzzle info
    const puzzle_info = encrypt_data(JSON.stringify({
      sname: this.share_info.solver,
      stime: sw_timer.getTimeValues().toString(['days', 'hours', 'minutes', 'seconds', 'secondTenths'])
    }))

    return text_head + '&q=' + puzzle_info + '&r=' + replay
  }

  answer_check_boxes (or) {
    return Puzzle.ANSWER_CHECK_BOXES.filter(id => id.startsWith('sol_or_') === or)
  }

  // caneff: what a box compares, whether One answer or Several and exact or not
  static answer_box_kind (id) {
    return id.replace(/^sol_(or_)?/, '').replace(/_exact$/, '')
  }

  answer_check_ticked (or) {
    return this.answer_check_boxes(or).filter(id => this.answer_check.has(id))
  }

  load_answer_check (or, ticked) {
    this.answer_check_boxes(or).forEach(id => ticked[id] ? this.answer_check.add(id) : this.answer_check.delete(id))
  }

  checkall_status () {
    const none_and = this.answer_check_ticked(false).length === 0
    this.multisolution = none_and && this.answer_check_ticked(true).length > 0
    return none_and && !this.multisolution
  }

  // caneff: `account(store, key)` hears of every mark the answer compares, or leaves out because the puzzle gives it (#823)
  get_surface_solution (surface_exact, account) {
    const solution = []
    const pu = this.pu_a
    for (const i in pu.surface) {
      // Exact surface colors
      if (surface_exact) {
        account?.('surface', i)
        // Make the solution slightly smaller by adding multicolor directly into the parent array
        if (Array.isArray(pu.surface[i])) { solution.push([parseInt(i), ...pu.surface[i]]) } else { solution.push([parseInt(i), pu.surface[i]]) }
        continue
      }
      // 1 is DG, 8 is GR, 3 is LG, 4 is BL
      const accepted_shades = [1, 3, 4, 8]

      if (this.pu_q.surface[i] && (accepted_shades.includes(this.pu_q.surface[i]))) {
        // ignore the shading if already in problem mode
        account?.('surface', i)
      } else if (accepted_shades.includes(pu.surface[i])) {
        solution.push(i)
        account?.('surface', i)
      }
    }
    return solution
  }

  get_line_solution (line_ignore, line_exact, account) {
    const pu = this.pu_a
    const solution = []

    // Make a helper function to add an individual line segment based on the options chosen
    const check_line = (i, type) => {
      const l = pu[type][i]

      if (line_exact) {
        if (i.includes(',')) {
          solution.push(i + ',' + l)
          account?.(type, i)
        }
        return
      }

      // Ignore "given" line segments (those which were present in the
      // original puzzle in any of a few specific styles)
      const lq = this.pu_q[type][i]
      if (line_ignore && lq && this.ignored_line_types[lq]) {
        account?.(type, i)
        return
      }

      // Look for green or double lines, or if the user has ignored styles,
      // double or anything-but-double (making sure that this is an actual
      // segment and not an X or something)
      if (l === 3 || (this.ignore_line_style && l !== 30 && i.includes(','))) { solution.push(i + ',1') } else if (l === 30) { solution.push(i + ',2') } else return
      account?.(type, i)
    }

    for (const i in pu.line) {
      // Ignoring the half cells standred line marks
      // [ZW] Not sure about the logic for this either, why is this only
      // done if "ignore given line segments" is *not* checked?
      if (!line_ignore) {
        const cells = i.split(',')
        if (this.cellsoutsideFrame.includes(parseInt(cells[0])) &&
                    this.cellsoutsideFrame.includes(parseInt(cells[1]))) {
          continue
        }
      }
      check_line(i, 'line')
    }

    return solution
  }

  get_edge_solution (edge_ignore, edge_exact, account) {
    const pu = this.pu_a
    const solution = []
    // Make a helper function to add an individual line segment based on the options chosen
    const check_edge = (i, type) => {
      const l = pu[type][i]

      if (edge_exact) {
        if (i.includes(',')) {
          solution.push(i + ',' + l)
          account?.(type, i)
        }
        return
      }

      if (edge_ignore) {
        // ignore the edge if its on the border (suitable for araf, pentominous type of puzzles)
        if ((this.frame[i] && this.frame[i] === 2) ||
                    (this.pu_q[type][i] && this.pu_q[type][i] === 2)) {
          account?.(type, i)
          return
        }
      }

      // Look for green or double edges, or if the user has ignored styles,
      // double or anything-but-double (making sure that this is an actual
      // segment and not an X or something)
      if (l === 3 || (this.ignore_line_style && l !== 30 && i.includes(','))) { solution.push(i + ',1') } else if (l === 30) { solution.push(i + ',2') } else return
      account?.(type, i)
    }

    for (var i in pu.lineE) { check_edge(i, 'lineE') }

    const found = this.user_tags.some(r => this.surface_2_edge_types.includes(r))
    if (found && this.gridtype === 'square') {
      // find out the grid position using the frame data
      // Note this section of code will work only if thick border frame exists
      // caneff: measured every time; cached bounds go stale when the board is resized
      {
        // Find top left corner and bottom right corner
        let topleft = 9999
        let bottomright = 0
        let numbers
        for (var i in this.frame) {
          if (i in this.pu_q.deletelineE) {
            continue
          }
          numbers = i.split(',')
          if (topleft >= parseInt(numbers[0])) {
            topleft = parseInt(numbers[0])
          }
          if (bottomright <= parseInt(numbers[1])) {
            bottomright = parseInt(numbers[1])
          }
        }
        // finding row and column indices
        const pointA = topleft - (this.nx0 * this.ny0)
        this.col_start = (pointA % this.nx0) - 1 // column
        this.row_start = parseInt(pointA / this.nx0) - 1 // row
        const pointB = bottomright - (this.nx0 * this.ny0)
        this.col_end = (pointB % this.nx0) - 1 // column
        this.row_end = parseInt(pointB / this.nx0) - 1 // row
      }

      let present_cell, right_cell, down_cell
      for (let j = 2 + this.row_start; j < this.row_end + 2; j++) {
        for (var i = 2 + this.col_start; i < this.col_end + 2; i++) {
          present_cell = i + j * (this.nx0)
          right_cell = present_cell + 1
          down_cell = Math.max(...this.point[present_cell].adjacent)
          if (i != this.col_end + 1) {
            if (pu.surface[present_cell] &&
                            pu.surface[right_cell] &&
                            (pu.surface[present_cell] !== pu.surface[right_cell])) {
              const imp_edge = this.point[present_cell].surround[1] + ',' + this.point[present_cell].surround[2]
              if (this.pu_q.lineE[imp_edge] && this.pu_q.lineE[imp_edge] === 2) {
                // ignore given edges
              } else {
                solution.push(imp_edge + ',1')
                account?.('surface', present_cell)
                account?.('surface', right_cell)
              }
            }
          }
          if (j != this.row_end + 1) {
            if (pu.surface[present_cell] &&
                            pu.surface[down_cell] &&
                            (pu.surface[present_cell] !== pu.surface[down_cell])) {
              const imp_edge = this.point[present_cell].surround[3] + ',' + this.point[present_cell].surround[2]
              if (this.pu_q.lineE[imp_edge] && this.pu_q.lineE[imp_edge] === 2) {
                // ignore given edges
              } else {
                solution.push(imp_edge + ',1')
                account?.('surface', present_cell)
                account?.('surface', down_cell)
              }
            }
          }
        }
      }
    }
    // Remove duplicates
    return [...new Set(solution)]
  }

  get_number_solution (account) {
    const output = []
    const entered = (number) => number[1] === 2 || number[1] === 8 || number[1] === 9 || number[1] === 10 // Green, light blue, dark blue or red
    const normal = (number) => number[2] === '1' || number[2] === '5' || number[2] === '6' || number[2] === '10' // Normal, M, S or L
    const tags = this.user_tags
    for (const i in this.pu_a.number) {
      const given = this.pu_q.number[i]
      // (Black) and (Normal or L) in Problem mode are ignored
      if (given && given[1] === 1 && (given[2] === '1' || given[2] === '10')) {
        account?.('number', i)
        continue
      }
      const count = output.length
      const number = this.pu_a.number[i]
      // Sudoku only one number and multiple digits in same cell should not be considered, this is for single digit obtained from candidate submode
      if (number[2] === '7') {
        if (entered(number)) {
          const digits = []
          for (let j = 0; j < 10; j++) {
            if (number[0][j] === 1) digits.push(j + 1)
          }
          if (digits.length === 1) output.push(i + ',' + digits[0])
        }
      } else if (!isNaN(number[0]) || !number[0].match(/[^A-Za-z]+/)) {
        if (entered(number) && normal(number)) {
          if (!tags.includes('alphabet')) {
            output.push(i + ',' + number[0])
          } else if (number[0].match(/[a-zA-Z]/g)) {
            output.push(i + ',' + number[0].toLowerCase())
          }
        }
      } else if (tags.includes('non-alphanumeric') && entered(number) && normal(number)) {
        output.push(i + ',' + number[0])
      }
      if (output.length > count) account?.('number', i)
    }

    // Tight Fit Sudoku
    if (tags.includes('tightfit')) {
      for (const i in this.pu_a.numberS) {
        const number = this.pu_a.numberS[i]
        if ((!isNaN(number[0]) || !number[0].match(/[^A-Za-z]+/)) && entered(number)) {
          output.push(i + ',' + number[0])
          account?.('numberS', i)
        }
      }
    }
    return output
  }

  get_wall_solution (account) {
    const walls = Object.keys(this.pu_a.wall).filter(i => this.pu_a.wall[i] === 3)
    walls.forEach(i => account?.('wall', i))
    return walls
  }

  get_square_solution (account) {
    const squares = Object.keys(this.pu_a.symbol).filter(i => this.pu_a.symbol[i][0] === 2 && this.pu_a.symbol[i][1] === 'square_LL')
    squares.forEach(i => account?.('symbol', i))
    return squares
  }

  get_symbol_solution (asks, entry, account) {
    const output = []
    for (const i in this.pu_a.symbol) {
      const [value, name] = this.pu_a.symbol[i]
      for (const [box, symbol, counts, letter] of Puzzle.ANSWER_SYMBOLS) {
        if (name === symbol && asks(box) && counts(value)) {
          output.push(entry(i, value, box, letter))
          account?.('symbol', i)
        }
      }
    }
    return output
  }

  // caneff: One answer returns six lists (shading, line, edge, wall, number, symbol), from every layer when no box is ticked;
  // Several answers returns one list per ticked box. The two count symbols, lines and shading differently.
  make_solution (account) {
    const checkall = this.checkall_status()
    const has = (box) => this.answer_check.has('sol_' + box)
    const collect = (box, ignore) => {
      switch (box) {
        case 'surface':
          return this.get_surface_solution(false, account)
        case 'surface_exact':
          return this.get_surface_solution(true, account)
        case 'number':
          return this.get_number_solution(account)
        case 'loopline':
          return this.get_line_solution(ignore, false, account)
        case 'loopline_exact':
          return this.get_line_solution(ignore, true, account)
        case 'loopedge':
          return this.get_edge_solution(ignore, false, account)
        case 'loopedge_exact':
          return this.get_edge_solution(ignore, true, account)
        case 'wall':
          return this.get_wall_solution(account)
        case 'square':
          return this.get_square_solution(account)
        default:
          return this.get_symbol_solution(other => other === box, (i, value) => box === 'math' ? i + ',' + value : i, account)
      }
    }

    if (this.multisolution) {
      return this.answer_check_ticked(true).map(id => collect(id.slice('sol_or_'.length), true).sort())
    }

    const asks = (...boxes) => checkall || boxes.some(has)
    const sol = [[], [], [], [], [], []]
    if (asks('surface', 'surface_exact')) {
      sol[0] = collect(has('surface_exact') ? 'surface_exact' : 'surface')
    }
    // Why on earth is this put in the same list as the surface information?
    if (asks('square')) {
      sol[0] = sol[0].concat(collect('square').filter(i => !sol[0].includes(i)))
    }
    if (asks('loopline', 'loopline_exact', 'ignoreloopline')) {
      sol[1] = collect(has('loopline_exact') ? 'loopline_exact' : 'loopline', has('ignoreloopline'))
    }
    if (asks('loopedge', 'loopedge_exact', 'ignoreborder')) {
      // for newer links, if loop edge is selected, automatically ignore the given border/edge elements
      const ignore = has('ignoreborder') || (!checkall && this.ignores_borders_unasked())
      sol[2] = collect(has('loopedge_exact') ? 'loopedge_exact' : 'loopedge', ignore)
    }
    if (asks('wall')) {
      sol[3] = collect('wall')
    }
    if (asks('number')) {
      sol[4] = collect('number')
    }
    sol[5] = this.get_symbol_solution(asks, (i, value, box, letter) => i + ',' + (box === 'star' ? 1 : value) + letter, account)
    return sol.map(list => list.sort())
  }

  // caneff: the Solution layer's marks in a ticked layer that no reader takes or leaves to a given, as `[store, key]` (#823)
  unchecked_marks () {
    const accounted = new Set()
    this.make_solution((store, key) => accounted.add(`${store} ${key}`))
    const ticked = new Set(this.answer_check_ticked(this.multisolution).map((id) => {
      const box = Puzzle.answer_box_kind(id)
      return { loopline: 'line', ignoreloopline: 'line', loopedge: 'edge', ignoreborder: 'edge' }[box] ?? box
    }))
    // A cell whose last candidate was taken off keeps an entry that draws nothing.
    const blank = (store, mark) => store === 'number' && mark[2] === '7' && !mark[0].includes(1)
    return Puzzle.ANSWER_STORES.flatMap(([store, layersOf]) => Object.entries(this.pu_a[store] ?? {})
      .filter(([key, mark]) => !blank(store, mark) && layersOf(mark).some((layer) => ticked.has(layer)) && !accounted.has(`${store} ${key}`))
      .map(([key]) => [store, key]))
  }

  // caneff: from this version One answer leaves given edges out with `sol_ignoreborder` unticked too
  ignores_borders_unasked () {
    return this.version_gt(2, 26, 20)
  }

  getregiondata (row_size, col_size, mode = 'pu_q', alphabetical = true) {
    // caneff: "full" mode counts rows and columns from the grid's corner, inside any blank margin, not from the board's
    const [margin_top, , margin_left] = mode === 'full' ? this.space : [0, 0, 0]
    // Regions
    let counter = 0
    const cell_matrix = []
    const up_matrix = []
    const right_matrix = []

    for (var i = 0; i < row_size; i++) {
      cell_matrix[i] = new Array(parseInt(col_size)).fill(0)
    }
    for (var i = 0; i < (parseInt(row_size) + 1); i++) {
      up_matrix[i] = new Array(parseInt(col_size)).fill(0)
    }
    for (var i = 0; i < (row_size); i++) {
      right_matrix[i] = new Array(parseInt(col_size) + 1).fill(0)
    }

    if (mode === 'pu_q') {
      var edge_elements = [this.pu_q.lineE]
      var supportstyles = [2, 21]
    } else if (mode === 'pu_a') {
      var edge_elements = [this.pu_a.lineE]
      var supportstyles = [3]
    } else if (mode === 'full') {
      // Full mode: accept edges of any normal style and from both problem/solution mode
      var edge_elements = [this.pu_q.lineE, this.pu_a.lineE]
      var supportstyles = [2, 3, 4, 5, 8, 9, 21]
    }

    // Setup Edge Matrices
    let pointA, pointA_x, pointA_y, edge, points
    for (const edge_map of edge_elements) {
      for (edge in edge_map) {
        // If black edge or thicker edge in problem, green edge in solution
        if (supportstyles.includes(edge_map[edge])) {
          points = edge.split(',')
          pointA = Number(points[0]) - (this.nx0 * this.ny0)
          pointA_x = (pointA % this.nx0) - margin_left // column
          pointA_y = parseInt(pointA / this.nx0) - margin_top // row
          if (mode === 'full' && !right_matrix[pointA_y - 1]) continue // caneff: no such row to write to; a column outside the grid is never read
          if ((Number(points[1]) - Number(points[0])) === 1) {
            // data for up matrix
            up_matrix[pointA_y - 1][pointA_x - 1] = 1
          } else {
            right_matrix[pointA_y - 1][pointA_x - 1] = 1
          }
        }
      }
    }

    // Check Frame
    for (edge in this.frame) {
      // If black edge
      if (this.frame[edge] === 2) {
        points = edge.split(',')
        pointA = Number(points[0]) - (this.nx0 * this.ny0)
        pointA_x = (pointA % this.nx0) - margin_left // column
        pointA_y = parseInt(pointA / this.nx0) - margin_top // row
        if (mode === 'full' && !right_matrix[pointA_y - 1]) continue
        if ((Number(points[1]) - Number(points[0])) === 1) {
          // data for up matrix
          up_matrix[pointA_y - 1][pointA_x - 1] = 1
        } else {
          right_matrix[pointA_y - 1][pointA_x - 1] = 1
        }
      }
    }

    // Define regions using numbers
    // Loop through each cell
    for (var i = 0; i < row_size; i++) {
      for (var j = 0; j < col_size; j++) {
        // first row doesnt have up
        if (i === 0) {
          // 0,0 is starting reference
          if (j > 0) {
            if (right_matrix[i][j] === 0) {
              cell_matrix[i][j] = cell_matrix[i][j - 1]
            } else {
              counter++
              cell_matrix[i][j] = counter
            }
          }
        } else {
          // UP
          if (up_matrix[i][j] === 0) {
            if (j > 0) {
              // Change all connected cells to this new value
              for (var k = 0; k <= i; k++) {
                for (var m = 0; m < col_size; m++) {
                  if (cell_matrix[k][m] === cell_matrix[i][j]) {
                    cell_matrix[k][m] = cell_matrix[i - 1][j]
                  }
                }
              }
            }
            cell_matrix[i][j] = cell_matrix[i - 1][j]
          } else {
            counter++
            if (j > 0) {
              // Change all connected cells to this new value
              for (var k = 0; k <= i; k++) {
                for (var m = 0; m < col_size; m++) {
                  if (cell_matrix[k][m] === cell_matrix[i][j]) {
                    cell_matrix[k][m] = counter
                  }
                }
              }
            }
            cell_matrix[i][j] = counter
          }
          // RIGHT
          if (j < (col_size) - 1) {
            if (right_matrix[i][j + 1] === 0) {
              cell_matrix[i][j + 1] = cell_matrix[i][j]
            } else {
              counter++
              cell_matrix[i][j + 1] = counter
            }
          }
        }
      }
    }

    // Find unique numbers
    const unique_nums = []
    for (var i = 0; i < row_size; i++) {
      for (var j = 0; j < col_size; j++) {
        if (unique_nums.indexOf(cell_matrix[i][j]) === -1) {
          unique_nums.push(cell_matrix[i][j])
        }
      }
    }
    const size_unique_nums = unique_nums.length
    let cell_char

    for (var k = 0; k < size_unique_nums; k++) {
      if (alphabetical) {
        // Loop through each region to convert to Alphabet
        // Temporary solution, but later find efficient way
        // 26 alphabets and then cycle
        cell_char = String.fromCharCode(65 + (k % 26))
      } else {
        // Just return a numeric matrix with all regions being
        // unique.
        cell_char = k
      }
      for (var i = 0; i < row_size; i++) {
        for (var j = 0; j < col_size; j++) {
          if (cell_matrix[i][j] === unique_nums[k]) {
            cell_matrix[i][j] = cell_char
          }
        }
      }
    }
    return cell_matrix
  }

  undo (replay = false) {
    this.stepHistory('undo', replay)
  }

  redo (replay = false) {
    this.stepHistory('redo', replay)
  }

  // Takes one step off the layer's undo or redo stack and puts its inverse on the other. The entries of one group are one step.
  // The undo stack holds a value as JSON text, the redo stack the value itself.
  stepHistory (direction, replay) {
    const undoing = direction === 'undo'
    const qa = this.mode.qa
    const stacks = this[qa]
    const stacks_col = this[qa + '_col']
    const from = undoing ? 'command_undo' : 'command_redo'
    let group
    do {
      const a = stacks[from].pop() /* a[0]:list_name,a[1]:point_number,a[2]:value, a[4]: groupindex (optional) */
      const a_col = stacks_col[from].pop()
      if (group && !(a && a[4] == group)) { // the group is done
        if (a) stacks[from].push(a)
        if (a_col) stacks_col[from].push(a_col)
        break
      }
      group = a && a[4]
      if (a) this.stepEntry(undoing, a, a_col, replay)
    } while (group)
    this.redraw()
  }

  stepEntry (undoing, a, a_col, replay) {
    const qa = this.mode.qa
    const answer = qa !== 'pu_q'
    const [arr, num] = a
    const store = (answer && arr === 'deletelineE') ? 'pu_q' : qa // where the data lives; the history stays the layer's own
    const col = store + '_col'
    const stacks = this[qa]
    const stacks_col = this[qa + '_col']
    const to = undoing ? 'command_redo' : 'command_undo'
    const tail = a[4] === undefined ? [] : a.slice(4, a[5] === undefined ? 5 : 6) // counter and timestamp
    const push = (value, value_col) => {
      stacks[to].push([arr, num, value, store, ...tail])
      if (a_col) stacks_col[to].push([a_col[0], a_col[1], value_col, col, ...tail.slice(0, 1)])
    }
    // What the replay stack gets: the entry that was taken off, with the value it put on the board.
    const done = [...a]
    const done_col = a_col && [...a_col]

    if (num === -1 && LIST_FEATURES.includes(arr)) {
      // caneff: the list's last polygon may now be a closed one, which a press must not add to (#1216). Another tool's drag goes on.
      if (arr === 'polygon' && this.mode[qa].edit_mode === 'special' && this.mode[qa].special[0] === 'polygon') {
        // The vertex that trails a mouse is no corner, so a redo must not bring it back.
        if (undoing && this.drawing && this[store][arr].at(-1) === this.trailing_polygon) this.trailing_polygon.pop()
        this.drawing = false
      }
      if (undoing) {
        if (this[store][arr].length > 0) {
          push(this[store][arr].pop(), a_col && this[col][a_col[0]].pop())
        }
      } else {
        push(null, null)
        this[store][arr].push(a[2])
        if (a_col) this[col][a_col[0]].push(a_col[2])
      }
    } else if (arr === 'move') { // a[1]:point_from by feature, a[2]:point_to
      for (const i in num) {
        if (num[i] != a[2]) {
          // caneff: a replay holds an undone move as the move itself, so in a replay the item goes to the end it is not at (#1062)
          const back = replay ? this[store][i][num[i]] === undefined : undoing
          this.moveValue(this[store][i], ...(back ? [a[2], num[i]] : [num[i], a[2]]))
          if (a_col) {
            this.moveValue(this[col][i], ...(back ? [a_col[2], a_col[1][i]] : [a_col[1][i], a_col[2]]))
          }
        }
      }
      push(a[2], a_col && a_col[2])
    } else {
      const value = this[store][arr][num]
      const value_col = value && a_col ? this[col][a_col[0]][a_col[1]] : null
      if (!value) {
        push(null, null)
      } else if (undoing) {
        push(value, value_col)
      } else {
        push(JSON.stringify(value), a_col && JSON.stringify(value_col))
      }
      if (a[2]) {
        this[store][arr][num] = undoing ? JSON.parse(a[2]) : a[2]
        if (undoing) done[2] = JSON.parse(a[2])
        if (a_col) {
          if (!undoing) {
            this[col][a_col[0]][a_col[1]] = a_col[2]
          } else if (a_col[2]) {
            this[col][a_col[0]][a_col[1]] = JSON.parse(a_col[2])
            done_col[2] = JSON.parse(a_col[2])
          } else {
            this[col][a_col[0]][a_col[1]] = null
          }
        }
      } else {
        delete this[store][arr][num]
        if (a_col) delete this[col][a_col[0]][a_col[1]]
      }
    }

    if (answer && !replay) {
      done[5] = this.replayTimestamp()
      stacks.command_replay.push(done)
      if (a_col) {
        done_col[5] = done[5]
        stacks_col.command_replay.push(done_col)
      }
    }
  }

  moveValue (values, from, to) {
    values[to] = values[from]
    delete values[from]
  }

  // Milliseconds into the solve, for live replay; null past the replay's cutoff.
  replayTimestamp () {
    const timestamp = parseInt(sw_timer.getTotalTimeValues().toString(['secondTenths'])) * 100
    return timestamp > this.replaycutoff ? null : timestamp
  }

  // One edit: its undo entry, the change with its colour, and its replay entry. `group` is the undo step it joins, 0 for a step
  // of its own.
  editEntry (arr, num, group, change) {
    this.record(arr, num, group)
    change()
    this.record_replay(arr, num, group)
  }

  // A history entry `['name', point, value, store, ...]` with its points moved by `translate_fn`, for a resized board.
  translateEntry (a, translate_fn) {
    if (a.length < 4) return a
    // caneff: every value is replaced, never changed in place, since entries share it with each other and the board (#1065)
    if (a[0] === 'move') {
      // ['move', {number: 25}, 39, ...]
      a[1] = Object.fromEntries(Object.entries(a[1]).map(([feature, k]) => [feature, translate_fn(k)]))
      a[2] = translate_fn(a[2])
    } else if (LIST_FEATURES.includes(a[0])) {
      // ['arrows', -1, [216, ... ], ...] or ['thermo', 0, '[216, ...]', ...]; a colour is left alone
      const cells = (v) => Array.isArray(v) ? v.map((k) => translate_fn(k)) : v
      a[2] = typeof a[2] === 'string' && a[2].startsWith('[') ? JSON.stringify(cells(JSON.parse(a[2]))) : cells(a[2])
    } else if (typeof a[1] === 'string') {
      // ['line', '25,39', ... ]
      a[1] = a[1].split(',').map(translate_fn).join(',')
    } else {
      a[1] = translate_fn(a[1])
    }
    return a
  }

  record (arr, num, groupcounter = 0) {
    const pu_mode = this.mode.qa
    const answer = pu_mode !== 'pu_q'
    const stacks = this[pu_mode]
    const stacks_col = this[pu_mode + '_col']
    const group = (answer || groupcounter !== 0) ? [groupcounter] : []
    const timestamp = answer ? [null] : []
    const push = (a1, a2, a2_col, store, group_of_entry = group) => {
      stacks.command_undo.push([arr, a1, a2, store, ...group_of_entry, ...timestamp])
      stacks_col.command_undo.push([arr, a1, a2_col, store + '_col', ...group_of_entry])
    }
    if (num === -1 && LIST_FEATURES.includes(arr)) {
      // killer cages always have groupcounter passed
      push(num, null, null, pu_mode, (answer || arr === 'killercages') ? [groupcounter] : [])
    } else if (arr === 'move') {
      push(num[0], num[1], num[1], pu_mode) // num[0]:start_point num[1]:to_point
    } else {
      const store = (answer && arr === 'deletelineE') ? 'pu_q' : pu_mode // caneff: deletelineE lives in pu_q
      const value = this[store][arr][num]
      if (value) {
        const json = JSON.stringify(value) // Array is also recorded in JSON
        const color_json = (store === pu_mode && penpa_modes[this.gridtype].customcolor.includes(penpa_modes_map[arr])) ? JSON.stringify(this[store + '_col'][arr][num]) : json
        push(num, json, color_json, store)
      } else {
        push(num, null, null, store)
      }
    }
    if (this.pressed) this.joinPress(stacks.command_undo, stacks_col.command_undo)
    stacks.command_redo = new Stack()
    stacks_col.command_redo = new Stack()
  }

  // caneff: the undo entries of one press, drag and release share a group, so they are one undo step (#1067). A press's only
  // entry is left as it was, and the replay entries keep their own groups, so a replay shows a drag cell by cell.
  joinPress (...stacks) {
    const press = this.pressed
    press.entries.push(stacks.map((stack) => ({ stack, entry: stack.__a.at(-1) })))
    if (press.entries.length === 1) return
    press.group ??= ++this.undoredo_counter // here, not at a hover: replay entries carry the counter's ids
    for (const held of press.entries.flat()) {
      if (held.entry[4] === press.group) continue
      // caneff: a new entry, never a change in place, since a save tells a changed entry by identity (#978)
      const at = held.stack.__a.lastIndexOf(held.entry)
      held.entry = Object.assign([...held.entry], { 4: press.group })
      if (at !== -1) held.stack.__a[at] = held.entry
    }
  }

  record_replay (arr, num, groupcounter = 0) {
    if (this.mode.qa === 'pu_a') {
      const timestamp = this.replayTimestamp()
      if (num === -1 && LIST_FEATURES.includes(arr)) {
        this.pu_a.command_replay.push([arr, num, null, this.mode.qa, groupcounter, timestamp])
        this.pu_a_col.command_replay.push([arr, num, null, this.mode.qa + '_col', groupcounter])
      } else if (arr === 'move') {
        this.pu_a.command_replay.push([arr, num[0], num[1], this.mode.qa, groupcounter, timestamp]) // num[0]:start_point num[1]:to_point
        this.pu_a_col.command_replay.push([arr, num[0], num[1], this.mode.qa + '_col', groupcounter]) // num[0]:start_point num[1]:to_point
      } else if (arr === 'deletelineE') {
        if (this.pu_q[arr][num]) {
          this.pu_a.command_replay.push([arr, num, JSON.stringify(this.pu_q[arr][num]), 'pu_q', groupcounter, timestamp]) // Array is also recorded in JSON
          this.pu_a_col.command_replay.push([arr, num, JSON.stringify(this.pu_q[arr][num]), 'pu_q_col', groupcounter]) // Array is also recorded in JSON
        } else {
          this.pu_a.command_replay.push([arr, num, null, 'pu_q', groupcounter, timestamp])
          this.pu_a_col.command_replay.push([arr, num, null, 'pu_q_col', groupcounter])
        }
      } else {
        if (this.pu_a[arr][num]) {
          this.pu_a.command_replay.push([arr, num, structuredClone(this.pu_a[arr][num]), this.mode.qa, groupcounter, timestamp]) // Array is also recorded in JSON
          if (penpa_modes[this.gridtype].customcolor.includes(penpa_modes_map[arr])) {
            this.pu_a_col.command_replay.push([arr, num, structuredClone(this.pu_a_col[arr][num]), this.mode.qa + '_col', groupcounter]) // Array is also recorded in JSON
          } else {
            this.pu_a_col.command_replay.push([arr, num, structuredClone(this.pu_a[arr][num]), this.mode.qa + '_col', groupcounter]) // Array is also recorded in JSON
          }
        } else {
          this.pu_a.command_replay.push([arr, num, null, this.mode.qa, groupcounter, timestamp])
          this.pu_a_col.command_replay.push([arr, num, null, this.mode.qa + '_col', groupcounter])
        }
      }
    }
  }

  set_value (prop, key, value, color_value = undefined) {
    this.editEntry(prop, key, this.undoredo_counter, () => {
      this[this.mode.qa][prop][key] = value
      // Set or delete the color value if given
      if (color_value === null) { delete this[this.mode.qa + '_col'][prop][key] } else if (color_value !== undefined) { this[this.mode.qa + '_col'][prop][key] = color_value }
    })
  }

  remove_value (prop, key, remove_color = false) {
    this.editEntry(prop, key, this.undoredo_counter, () => {
      delete this[this.mode.qa][prop][key]
      if (remove_color) { delete this[this.mode.qa + '_col'][prop][key] }
    })
  }

  set_surface (key, value, cc) {
    // Handle arrays of values for multicolor, treating empty arrays as a removal and
    // single element arrays into a single number for compatibility with the old single-color system
    if (Array.isArray(value)) {
      if (value.length === 1) {
        cc = (cc && cc[0] !== undefined) ? cc[0] : null
        this.set_value('surface', key, value[0], cc)
      } else if (value.length === 0) { this.remove_surface(key) } else {
        // Save space by removing custom color arrays with no entries
        if (cc && cc.every(x => x === null || x === undefined)) { cc = null }
        this.set_value('surface', key, value, cc)
      }
    } else { this.set_value('surface', key, value, cc) }
  }

  remove_surface (key) {
    this.remove_value('surface', key, true)
  }

  // caneff: erasing (#1083). A mark is `[feature, key]`: a dictionary feature's key, or a list feature's index. `givenErasures`
  // are the grid lines the link came with erased, which the Solution layer keeps the solver's own erasures among.
  layer_marks (givenErasures = null) {
    return [...[...MARK_FEATURES, ...LIST_FEATURES].flatMap((feature) => this.feature_marks(feature)), ...this.erased_edge_marks(givenErasures)]
  }

  // caneff: the marks the tool in use draws; none for Composite, Box and Move
  mode_marks (givenErasures = null) {
    const qa = this.mode.qa
    const mode = this.mode[qa].edit_mode
    const sub = this.mode[qa][mode][0]
    switch (mode) {
      case 'surface':
      case 'multicolor':
        return this.feature_marks('surface')
      case 'line':
      case 'lineE':
        if (mode === 'lineE' && sub === '5') return this.erased_edge_marks(givenErasures)
        // 98 is a helper x, which is erased apart from the lines
        return this.feature_marks(mode, (value) => (value === 98) === (sub === '4'))
      case 'wall':
      case 'symbol':
        return this.feature_marks(mode)
      case 'number':
        return this.feature_marks(sub === '3' || sub === '9' ? 'numberS' : 'number')
      case 'sudoku':
        if (sub === '3') return this.feature_marks('number', (value) => value[2] === '5' || value[2] === '6')
        return this.feature_marks(sub === '2' ? 'numberS' : 'number')
      case 'cage':
        return [...this.feature_marks('cage'), ...this.feature_marks('killercages')]
      case 'special':
        return this.feature_marks(sub)
      default:
        return []
    }
  }

  feature_marks (feature, keep = () => true) {
    const values = this[this.mode.qa][feature] ?? {}
    const list = LIST_FEATURES.includes(feature)
    return Object.keys(values)
      .filter((key) => (!list || values[key]?.length > 0) && keep(values[key]))
      .map((key) => [feature, mark_key(key)])
  }

  erased_edge_marks (givenErasures) {
    const erased = Object.keys(this.pu_q.deletelineE)
    if (this.mode.qa === 'pu_q') return erased.map((key) => ['deletelineE', mark_key(key)])
    if (!givenErasures) return []
    return erased.filter((key) => !givenErasures.includes(key)).map((key) => ['deletelineE', mark_key(key)])
  }

  // caneff: one undo step. An erased list item stays as an empty one, as a click leaves a thermometer, so no index moves.
  erase_marks (marks) {
    if (marks.length === 0) return false
    const group = ++this.undoredo_counter
    for (const [feature, key] of marks) {
      const layer = feature === 'deletelineE' ? 'pu_q' : this.mode.qa
      this.editEntry(feature, key, group, () => {
        if (LIST_FEATURES.includes(feature)) this[layer][feature][key] = []
        else delete this[layer][feature][key]
        delete this[layer + '_col'][feature]?.[key]
      })
    }
    this.redraw()
    return true
  }

  /// //////////////////////////
  // Cut/copy/paste
  //
  /// //////////////////////////

  // caneff: the order that makes a triangle selection's base its top-left cell (the base ignores orientation); the smallest id is not that cell
  tri_point_order (a, b) {
    a = this.point[a].index
    b = this.point[b].index
    return a[1] - b[1] || a[0] - b[0]
  }

  copy_handler (ev) {
    // Skip handling copy if a target is selected (eg a textbox)
    if (ev.target.id !== '' && ['INPUT', 'TEXTAREA'].includes(ev.target.tagName)) { return false }

    // caneff: selected page text is what a copy means, even with cells selected
    if (getSelection().toString() !== '') { return false }

    if (!this.selection.length) { return false }

    const puzzle = this[this.mode.qa]
    const puzzle_col = this[this.mode.qa + '_col']

    // Sort the selection both to get the minimum element and so the plain-text clipboard
    // values are in a sane order. Also create a specialized function for this grid type
    // to convert an absolute point index into coordinates relative to the minimum.

    let base_x, base_y, rel_coords

    // Triangular grid
    if (this.gridtype === 'tri') {
      this.selection.sort((a, b) => this.tri_point_order(a, b))
      const base_point = this.point[this.selection[0]];
      [base_x, base_y] = base_point.index

      rel_coords = (p) => {
        const [x, y, t] = this.point[p].index
        // Compensate for every other row being offset, also store if this triangle
        // is pointing up or down
        const offset = (y - base_y) & y & 1
        return { x: x - base_x + offset, y: y - base_y, t }
      }
    } else if (this.gridtype === 'hex') {
      // Hexagonal grid
      this.selection.sort((a, b) => a - b)
      const base_point = this.point[this.selection[0]];
      [base_x, base_y] = base_point.index

      rel_coords = (p) => {
        const [x, y] = this.point[p].index
        // Compensate for every other row being offset
        const offset = (y - base_y) & y & 1
        return { x: x - base_x + offset, y: y - base_y }
      }
    } else if (this.grid_is_square()) {
      // Square grid
      this.selection.sort((a, b) => a - b)
      const base_point = this.point[this.selection[0]];
      [base_x, base_y] = base_point.index

      rel_coords = (p) => {
        const [x, y] = this.point[p].index
        return { x: x - base_x, y: y - base_y }
      }
    } else {
      return false // Unsupported grid type
    }

    let plain_clipboard = ''
    let clipboard = []

    const seen_lines = {}
    const seen_edges = {}
    const seen_vertices = {}

    for (const k of this.selection) {
      const data = rel_coords(k)

      // Put the text from number fields into the plain clipboard. For this, we use data
      // from both the problem and solution modes
      const n_a = this.pu_a.number[k]
      const n_q = this.pu_q.number[k]
      if (n_a && n_a[0] !== '') {
        plain_clipboard += n_a[0]
      } else if (n_q && n_q[0] !== '') {
        plain_clipboard += n_q[0]
      } else if ([1, 8, 3, 4].includes(puzzle.surface[k])) {
        // Put an "S" in the clipboard for shaded cells without numbers (commonly
        // used in LMD solution codes)
        plain_clipboard += 'S'
      }

      // Copy all supported properties into the full clipboard
      for (const prop of COPY_PROPS) {
        if (prop === 'line') {
          const lines = []
          // For lines, look at any lines from this cell to adjacent cells
          for (const adj of [...this.point[k].adjacent, ...this.point[k].adjacent_dia]) {
            const key = this.line_key(k, adj)
            if (!seen_lines[key] && puzzle[prop][key]) {
              lines.push([rel_coords(adj), puzzle[prop][key], puzzle_col[prop][key]])
              seen_lines[key] = true
            }
          }
          if (lines.length > 0) { data[prop] = lines }
        } else if (prop === 'lineE') {
          const edges = []
          // For edges, look only at this cell's edges, and number them with the indices
          // of the "surround" array
          for (const i in this.point[k].surround) {
            const adj = this.point[k].surround[i]
            for (const j in this.point[k].surround) {
              if (j <= i) { continue }
              const adj2 = this.point[k].surround[j]
              const key = this.line_key(adj, adj2)
              if (!seen_edges[key] && puzzle[prop][key]) {
                edges.push([
                  [i, j], puzzle[prop][key], puzzle_col[prop][key]
                ])
                seen_edges[key] = true
              }
            }
          }
          if (edges.length > 0) { data[prop] = edges }
        } else if (puzzle[prop][k] !== undefined) {
          data[prop] = puzzle[prop][k]
          if (prop === 'surface' || prop === 'symbol') { data[`${prop}_color`] = puzzle_col[prop][k] } // caneff: a shading and a shape keep their colour (#1065)
        }
      }

      // Also copy corner/side/vertex marks
      if (this.grid_is_square()) {
        const corner_cursor = 4 * (k + this.nx0 * this.ny0)
        const side_cursor = 4 * (k + 2 * this.nx0 * this.ny0)
        for (let i = 0; i < 4; i++) {
          if (puzzle.numberS[corner_cursor + i] !== undefined) { data['corner' + i] = puzzle.numberS[corner_cursor + i] }
          if (puzzle.numberS[side_cursor + i] !== undefined) { data['side' + i] = puzzle.numberS[side_cursor + i] }
          const v = this.point[k].surround[i]
          if (v !== undefined && !seen_vertices[v] && puzzle.number[v]) {
            data['vertex' + i] = puzzle.number[v]
            seen_vertices[v] = true
          }
        }
      }

      clipboard.push(data)
    }

    clipboard = {
      gridtype: this.gridtype,
      items: clipboard
    }

    ev.clipboardData.setData('text/plain', plain_clipboard)
    ev.clipboardData.setData('application/penpa-data', JSON.stringify(clipboard))
    ev.preventDefault()

    return true
  }

  cut_handler (ev) {
    // Run the copy handler and exit if necessary (other input focused, no selection, etc)
    if (!this.copy_handler(ev)) { return false }

    const puzzle = this[this.mode.qa]

    this.undoredo_counter++

    // Delete all copied attributes
    for (const k of this.selection) {
      for (const prop of COPY_PROPS) {
        if (puzzle[prop][k] !== undefined) { this.remove_value(prop, k, prop === 'surface' || prop === 'symbol') } // caneff: the colour is cut with its item (#1065)
      }

      // Delete lines from this cell
      for (const adj of [...this.point[k].adjacent, ...this.point[k].adjacent_dia]) {
        const key = this.line_key(k, adj)
        if (puzzle.line[key] !== undefined) { this.remove_value('line', key) }
      }
      // Delete edges around this cell
      for (const i in this.point[k].surround) {
        const adj = this.point[k].surround[i]
        for (const j in this.point[k].surround) {
          if (j <= i) { continue }
          const adj2 = this.point[k].surround[j]
          const key = this.line_key(adj, adj2)
          if (puzzle.lineE[key] !== undefined) { this.remove_value('lineE', key) }
        }
      }

      // Delete corner/side marks
      if (this.grid_is_square()) {
        const corner_cursor = 4 * (k + this.nx0 * this.ny0)
        const side_cursor = 4 * (k + 2 * this.nx0 * this.ny0)
        for (let i = 0; i < 4; i++) {
          if (puzzle.numberS[corner_cursor + i] !== undefined) { this.remove_value('numberS', corner_cursor + i) }
          if (puzzle.numberS[side_cursor + i] !== undefined) { this.remove_value('numberS', side_cursor + i) }
          const v = this.point[k].surround[i]
          if (puzzle.number[v] !== undefined) { this.remove_value('number', v) }
        }
      }
    }

    this.selection = []

    this.redraw()
  }

  paste_handler (ev) {
    // Skip handling paste if a target is selected (eg a textbox)
    if (ev.target.id !== '') { return false }

    if (this.selection.length === 0) { return false }

    // Pull data from the clipboard
    // TODO: perhaps handle text sanely from other sources?
    let clipboard_data = ev.clipboardData.getData('application/penpa-data')
    if (clipboard_data === '') { return }
    clipboard_data = JSON.parse(clipboard_data)
    // Sanity check that the grid type the data was copied from matches up
    if (clipboard_data.gridtype !== this.gridtype) { return }

    // caneff: the base is the same cell copy used, which on a triangle grid is not the smallest id
    const base_key = this.gridtype === 'tri'
      ? [...this.selection].sort((a, b) => this.tri_point_order(a, b))[0]
      : Math.min(...this.selection)
    const [base_x, base_y] = this.point[base_key].index

    // Create an indexing function for this specific grid type, to convert relative (x, y)
    // coordinates into an absolute point index
    let index = null
    if (this.gridtype === 'tri') {
      // Compensate both for every other row being offset, and for there being two sets of
      // indices, one for each of upward- and downward-pointing triangles
      index = (x, y, data) => ((this.n0 ** 2 * (2 - data.t)) +
                (this.n0 * y + x - ((y - base_y) & y & 1)))
    } else if (this.gridtype === 'hex') {
      // Compensate for every other row being offset
      index = (x, y) => (this.nx * 3 + 1) * y + x - ((y - base_y) & y & 1)
    } else if (this.grid_is_square()) {
      index = (x, y) => this.nx0 * y + x
    }

    this.undoredo_counter++

    // Insert all data items into the grid relative to the base cell
    for (const data of clipboard_data.items) {
      let { x, y } = data

      x += base_x
      y += base_y

      // Check for this cell being out of bounds in this particular grid type
      if (this.gridtype === 'tri') {
        if (x < 2 || x >= this.n0 - 2 || y < 2 || y >= this.n0 - 2) { continue }
      } else if (this.gridtype === 'hex') {
        const n0 = this.nx * 3 + 1
        if (x < 1 || x >= n0 - 1 || y < 1 || y >= n0 - 1) { continue }
      } else if (this.grid_is_square()) {
        if (x < 2 || x >= this.nx0 - 2 || y < 2 || y >= this.ny0 - 2) { continue }
      }

      const k = index(x, y, data)
      if (!this.point[k].use) { continue }

      for (const prop of COPY_PROPS) {
        if (data[prop] === undefined) { continue }

        if (prop === 'line') {
          for (var [adj, line_data, color] of data[prop]) {
            const x2 = adj.x + base_x
            const y2 = adj.y + base_y
            const key = this.line_key(k, index(x2, y2, adj))

            this.set_value(prop, key, line_data, color)
          }
        } else if (prop === 'lineE') {
          for (var [
            [i, j], edge_data, color
          ] of data[prop]) {
            const c1 = this.point[k].surround[i]
            const c2 = this.point[k].surround[j]
            const key = this.line_key(c1, c2)

            this.set_value(prop, key, edge_data, color)
          }
        } else if (prop === 'surface' || prop === 'symbol') {
          this.set_value(prop, k, data[prop], data[`${prop}_color`] ?? null) // caneff: the pasted item's colour, not the cell's (#1065)
        } else { this.set_value(prop, k, data[prop]) }
      }

      // Also copy corner/side marks
      const corner_cursor = 4 * (k + this.nx0 * this.ny0)
      const side_cursor = 4 * (k + 2 * this.nx0 * this.ny0)
      for (var i = 0; i < 4; i++) {
        if (data['corner' + i] !== undefined) { this.set_value('numberS', corner_cursor + i, data['corner' + i]) }
        if (data['side' + i] !== undefined) { this.set_value('numberS', side_cursor + i, data['side' + i]) }
        if (data['vertex' + i] !== undefined) { this.set_value('number', this.point[k].surround[i], data['vertex' + i]) }
      }
    }
    this.redraw()

    ev.preventDefault()
  }

  /// //////////////////////////
  // Key Event
  //
  /// //////////////////////////

  // caneff: one method per tool's keys (#1068)
  key_number (key, force_no_shortcut = false) {
    switch (this.mode[this.mode.qa].edit_mode) {
      case 'number':
        this.keyNumber(key)
        break
      case 'symbol':
        this.keyShape(key)
        break
      case 'sudoku':
        this.keySudoku(key, force_no_shortcut)
        break
      case 'multicolor':
        this.keyMulticolor(key)
        break
      default:
        this.redraw()
    }
  }

  keyNumber (key) {
    let number
    let con, conA
    let arrow, mode
    const str_num_no0 = '123456789'
    const submode = this.mode[this.mode.qa].number
    const orientation = submode[2] && submode[2] !== 'R' ? [submode[2]] : []

    // caneff: every single-cell edit starts a new undo group, because group 0 lets the next group reuse an id still on the undo stack
    this.undoredo_counter = this.undoredo_counter + 1
    let cells = null
    if (this.number_multi_enabled()) { cells = this.selection } else {
      if (submode[0] === '3' || submode[0] === '9') {
        cells = [this.cursolS]
      } else {
        cells = [this.cursol]
      }
    }
    // caneff: only one typed digit joins the cell's digit; a longer text (engine.enterText) replaces it
    for (var k of cells) {
      switch (submode[0]) {
        case '1':
          // If there are corner or sides present then get rid of them
          // Only in Answer mode
          if (this.mode.qa === 'pu_a') {
            var corner_cursor = 4 * (k + this.nx0 * this.ny0)
            var side_cursor = 4 * (k + 2 * this.nx0 * this.ny0)

            for (var j = 0; j < 4; j++) {
              if (this[this.mode.qa].numberS[corner_cursor + j]) { this.remove_value('numberS', corner_cursor + j) }
            }

            for (var j = 0; j < 4; j++) {
              if (this[this.mode.qa].numberS[side_cursor + j]) { this.remove_value('numberS', side_cursor + j) }
            }
          }

          if (/^\d$/.test(key) && this[this.mode.qa].number[k]) {
            con = parseInt(this[this.mode.qa].number[k][0], 10) // Convert to number
            if (con >= 1 && con <= 9 && this[this.mode.qa].number[k][2] != '7') { // If already 1-9 exist, go to 2nd digit
              number = con.toString() + key
            } else {
              // It enters here when the cell already contains 2 digits.
              number = key
            }
          } else {
            // It enters for first entry in a cell and then for alphabets or special characters i.e. non numbers
            number = key
          }

          this.set_value('number', k, [number, submode[1], submode[0], ...orientation])
          break
        case '2': // Arrow
          if (this[this.mode.qa].number[k] && this[this.mode.qa].number[k][2] != '7') {
            con = this[this.mode.qa].number[k][0]
          } else {
            con = ''
          }
          if (con.slice(-2, -1) === '_') {
            conA = parseInt(con.slice(0, -2), 10)
            arrow = con.slice(-2)
          } else {
            conA = parseInt(con, 10)
            arrow = ''
          }
          if (/^\d$/.test(key)) {
            if (conA >= 1 && conA <= 9) { // If 1 to 9 got to the second digit
              number = conA.toString() + key
            } else {
              number = key
            }
          } else {
            number = key
          }
          this.set_value('number', k, [number + arrow, submode[1], submode[0], ...orientation])
          break
        case '3': // 1/4, corner
        case '9': // Sides
          if (this[this.mode.qa].numberS[k]) {
            con = this[this.mode.qa].numberS[k][0]
          } else {
            con = ''
          }
          number = con + key
          this.set_value('numberS', k, [number, submode[1], ...orientation])
          break
        case '4': { // tapa
          if (key === '.') {
            key = ' '
          }
          if (this[this.mode.qa].number[k]) {
            con = this[this.mode.qa].number[k][0]
            mode = this[this.mode.qa].number[k][2]
          } else {
            con = ''
            mode = ''
          }
          const con_expand = [...con]
          if (mode != 2 && mode != 7) { // If not arrow mode
            if (con_expand.length >= 0 && con_expand.length <= 3) { // Max 4 values
              number = con + key
            } else {
              number = con // Don't update if more than 4 values
            }
          } else { // Overwrite if arrow
            number = key
          }
          this.set_value('number', k, [number, submode[1], submode[0], ...orientation])
          break
        }
        case '5': // Small
        case '6': // Medium
        case '10': // big
        case '8': { // Long
          if (this[this.mode.qa].number[k] && this[this.mode.qa].number[k][2] != '2' && this[this.mode.qa].number[k][2] != '7') {
            con = this[this.mode.qa].number[k][0]
          } else {
            con = ''
          }
          // Length limit of 10 except for Long submode which has 1000
          const limit = (submode[0] === '8') ? 1000 : 10
          if (con.length < limit) {
            number = con + key
            this.set_value('number', k, [number, submode[1], submode[0], ...orientation])
          }
          break
        }
        case '7': // Candidates
          if (str_num_no0.indexOf(key) != -1) {
            const prop = 'number'
            // caneff: not set_value, since onofftext changes the held marks in place and the undo entry is written before it
            this.editEntry(prop, k, this.undoredo_counter, () => {
              if (this[this.mode.qa].number[k] && this[this.mode.qa].number[k][2] === '7') {
                con = this[this.mode.qa].number[k][0]
              } else {
                con = ''
              }
              number = this.onofftext(9, key, con)
              const value = [number, submode[1], submode[0], ...orientation]
              this[this.mode.qa][prop][k] = value
            })
          }
          break
        case '11': // Killer Sum
          var corner_cursor = 4 * (k + this.nx0 * this.ny0)
          if (this[this.mode.qa].numberS[corner_cursor]) {
            con = ' ' + this[this.mode.qa].numberS[corner_cursor][0]
          } else {
            con = ''
          }
          number = con + key
          this.set_value('numberS', corner_cursor, [number, submode[1], ...orientation])
          break
      }
    }
    this.redraw()
  }

  keyShape (key) {
    const str_num = '1234567890'
    const submode = this.mode[this.mode.qa].symbol
    if (str_num.indexOf(key) != -1) {
      let con, number
      const symbolname = this.mode[this.mode.qa].symbol[0]
      if (this[this.mode.qa].symbol[this.cursol]) {
        if (this[this.mode.qa].symbol[this.cursol][0] === parseInt(key, 10) && this[this.mode.qa].symbol[this.cursol][1] === symbolname) {
          this.key_space() // Delete if the contents are the same
          return
        } else {
          con = this[this.mode.qa].symbol[this.cursol][0]
        }
      } else {
        con = ''
      }

      if (this.onoff_symbolmode_list[symbolname]) { // List in ON-OFF mode
        number = this.onofftext(this.onoff_symbolmode_list[symbolname], key, con)
      } else {
        number = parseInt(key, 10)
      }
      this.editEntry('symbol', this.cursol, 0, () => {
        this[this.mode.qa].symbol[this.cursol] = [number, symbolname, submode[1]]
        if (this.custom_colors_on) {
          const cc = this.get_customcolor()
          if (!cc || tinycolor.equals(cc, CustomColor.default_symbol_color(symbolname))) {
            delete this[this.mode.qa + '_col'].symbol[this.cursol]
          } else {
            this[this.mode.qa + '_col'].symbol[this.cursol] = cc
          }
        }
      })
    }
    this.redraw()
  }

  // caneff: the digits switched on in a Candidates entry, as characters
  candidateDigits (entry) {
    const digits = []
    for (let j = 0; j < 10; j++) {
      if (entry[0][j] === 1) { digits.push((j + 1).toString()) }
    }
    return digits
  }

  keySudoku (key, force_no_shortcut = false) {
    let number
    var con
    const submode = this.mode[this.mode.qa].sudoku
    // If ZXCV is disabled
    if (!this.shortcuts_enabled || force_no_shortcut) {
      var str_all = '1234567890qwertyuiopasdfghjklzxcvbnmQWERTYUIOPASDFGHJKLZXCVBNM'
    } else {
      var str_all = '1234567890qwertyuiopasdfghjklbnmQWERTYUIOPASDFGHJKLZXCVBNM'
    }
    switch (submode[0]) {
      case '1': // Normal mode
        if (this.selection.length > 0 && str_all.indexOf(key) != -1) {
          this.undoredo_counter = this.undoredo_counter + 1
          for (var k of this.selection) {
            if (((this.mode.qa === 'pu_a') &&
                              this.pu_q.number[k] &&
                              this.pu_q.number[k][2] === '1' &&
                              pu.only_alphanumeric(parseInt(this.pu_q.number[k][0])))) { // if single digit is present, dont modify that cell
              var single_digit = true
            } else if ((this.mode.qa === 'pu_a') && this.pu_q.number[k] && this.pu_q.number[k][2] === '7') {
              // This is for single digit obtained from candidate submode
              var single_digit = this.candidateDigits(this.pu_q.number[k]).length === 1
            } else {
              var single_digit = false
            }
            if (!single_digit) {
              // If there are corner or sides present then get rid of them
              // Only in Answer mode
              if (this.mode.qa === 'pu_a') {
                var corner_cursor = 4 * (k + this.nx0 * this.ny0)
                var side_cursor = 4 * (k + 2 * this.nx0 * this.ny0)

                for (var j = 0; j < 4; j++) {
                  if (this[this.mode.qa].numberS[corner_cursor + j]) {
                    this.remove_value('numberS', corner_cursor + j)
                  }
                }

                for (var j = 0; j < 4; j++) {
                  if (this[this.mode.qa].numberS[side_cursor + j]) {
                    this.remove_value('numberS', side_cursor + j)
                  }
                }
              }

              this.editEntry('number', k, this.undoredo_counter, () => {
                if (this[this.mode.qa].number[k] && this[this.mode.qa].number[k][2] === 1 && this[this.mode.qa].number[k][0] === key) {
                  delete this[this.mode.qa].number[k]
                } else {
                  this[this.mode.qa].number[k] = [key, submode[1], '1'] // Normal submode is 1
                }
              })
            }
          }
        }
        break
      case '2': // Corner mode
        if (this.grid_is_square()) {
          if (this.selection.length > 0 && str_all.indexOf(key) != -1) {
            this.undoredo_counter = this.undoredo_counter + 1

            // if the selected cell is on the edge then do not proceed
            if (this.selection.length === 1 && parseInt(this.selection[0] / (this.nx0 * this.ny0)) > 0) {
              break
            }
            const length_limit = 8

            // caneff: marks always start top-left and a cell holds 8 (Chris, 2026-11-16); upstream started at slot 1 and held 6 beside
            // a small given number.

            // First step: go through all cells in the selection that don't have a main single digit, and
            // collect the digits that are in the corner of each
            const cells = []
            for (var k of this.selection) {
              if ((this.pu_q.number[k] && this.pu_q.number[k][2] === '1' &&
                                      pu.only_alphanumeric(parseInt(this.pu_q.number[k][0])) &&
                                      this.selection.length > 1) ||
                                  (this.pu_a.number[k] && this.pu_a.number[k][2] === '1')) { // if single digit is present, dont modify that cell
                continue
              } else if (this.pu_q.number[k] && this.pu_q.number[k][2] === '7' && this.selection.length > 1) {
                // This is for single digit obtained from candidate submode in Problem
                if (this.candidateDigits(this.pu_q.number[k]).length === 1) { continue }
              } else if (this.pu_a.number[k] && this.pu_a.number[k][2] === '7') {
                // This is for digits obtained from candidate submode in Solution
                if (this.candidateDigits(this.pu_a.number[k]).length === 1) { continue }
              }

              // Collect all digits on the corners/sides of this cell
              con = ''
              var corner_cursor = 4 * (k + this.nx0 * this.ny0)
              var side_cursor = 4 * (k + 2 * this.nx0 * this.ny0)

              // Read all the existing digits from the corner and sides
              for (var j = 0; j < 4; j++) {
                if (this[this.mode.qa].numberS[corner_cursor + j]) {
                  con += this[this.mode.qa].numberS[corner_cursor + j][0]
                }
              }
              for (var j = 0; j < 4; j++) {
                if (this[this.mode.qa].numberS[side_cursor + j]) {
                  con += this[this.mode.qa].numberS[side_cursor + j][0]
                }
              }
              // caneff: a gap before a mark means an old save started at slot 1; such a cell is repacked below
              var gapped = false
              let seen_empty = false
              for (var j = 0; j < 8; j++) {
                const slot_mark = this[this.mode.qa].numberS[(j < 4 ? corner_cursor : side_cursor) + (j % 4)]
                if (!slot_mark) {
                  seen_empty = true
                } else if (seen_empty) {
                  gapped = true
                }
              }
              cells.push([k, con, gapped])
            }

            // Second step: check if the new digit is present in all the cells. If so, we remove the digit, otherwise
            // we add it to all the cells that don't have it yet
            const remove = cells.every(([k, con]) => con && con.indexOf(key) !== -1)

            // Third step: actually add or remove the new digit
            for (var [k, con, gapped] of cells) {
              let added = false
              if (remove) {
                con = con.replace(key, '')
              } else if (con.indexOf(key) === -1 && con.length < length_limit) { // If digit doesnt exist in the cell
                con += key
                added = true
              }

              var corner_cursor = 4 * (k + this.nx0 * this.ny0)
              var side_cursor = 4 * (k + 2 * this.nx0 * this.ny0)
              const slot_of = (j) => (j < 4 ? corner_cursor : side_cursor) + (j % 4)

              // caneff: empty the slots past the last mark, then write: an old save's gapped cell where a slot differs, any other
              // cell every mark after a removal (in the chosen style) and only the new one after an addition.
              for (var j = con.length; j < length_limit; j++) {
                if (this[this.mode.qa].numberS[slot_of(j)]) { this.remove_value('numberS', slot_of(j)) }
              }
              for (var j = 0; j < Math.min(con.length, length_limit); j++) {
                const have = this[this.mode.qa].numberS[slot_of(j)]
                if (gapped ? !have || have[0] !== con[j] : remove || (added && j === con.length - 1)) {
                  this.set_value('numberS', slot_of(j), [con[j], submode[1]])
                }
              }
            }
          }
        }
        break
      case '3': // Centre mode
        if (this.selection.length > 0 && str_all.indexOf(key) != -1) {
          this.undoredo_counter = this.undoredo_counter + 1
          // First step: go through all cells in the selection that don't have a main single digit, and
          // collect the digits that are in the center of each
          const cells = []
          for (var k of this.selection) {
            con = ''
            // if single digit is present, dont modify that cell
            if (this.pu_q.number[k] && this.pu_q.number[k][2] === '1' &&
                              pu.only_alphanumeric(parseInt(this.pu_q.number[k][0]))) { continue }
            if (this.pu_a.number[k] && this.pu_a.number[k][2] === '1') { continue }

            if (this.pu_q.number[k] && this.pu_q.number[k][2] === '7') {
              // This is for single digit obtained from candidate submode
              const digits = this.candidateDigits(this.pu_q.number[k])
              // Single candidate: skip
              if (digits.length === 1) { continue }
              con = digits.join('')
            } else if (this.pu_a.number[k] && this.pu_a.number[k][2] === '7') {
              // This is for digits obtained from candidate submode
              const digits = this.candidateDigits(this.pu_a.number[k])
              // Single candidate: skip
              if (digits.length === 1) { continue }
              con = digits.join('')
            } else {
              if (this.pu_q.number[k]) { con = this.pu_q.number[k][0] } else if (this.pu_a.number[k]) { con = this.pu_a.number[k][0] }
            }

            cells.push([k, con])
          }

          // Second step: check if the new digit is present in all the cells. If so, we remove the digit, otherwise
          // we add it to all the cells that don't have it yet
          const remove = cells.every(([k, con]) => con && con.indexOf(key) !== -1)

          // Third step: actually add or remove the new digit
          for (var [k, con] of cells) {
            number = ''

            // Check if we're removing, or if not, if the digit isn't already there
            if (remove) { number = con.split('').filter(c => c !== key) } else if (con.indexOf(key) === -1) { number = (con + key).split('') } else { continue }

            number = number.sort().join('')

            // if number empty then delete the entry
            if (number !== '') {
              // S submode is 5, M submode is 6
              // dynamic (i.e. upto 5 digits larger size and then smaller size)
              let size = '6'
              if ((this.sudoku_centre_size === SUDOKU_CENTRE_AUTO && number.length > 5) ||
                                  this.sudoku_centre_size === SUDOKU_CENTRE_SMALL) { // all small
                size = '5'
              }
              this.set_value('number', k, [number, submode[1], size])
            } else {
              this.remove_value('number', k)
            }
          }
        }
        break
    }
    this.redraw()
  }

  keyMulticolor (key) {
    key = parseInt(key)
    if (key === 0) { key = 10 }
    if (isNaN(key) || key < 1 || key > 12) { return }

    this.undoredo_counter++

    this.mode[this.mode.qa].multicolor[1] = key

    const cc = this.get_surface_color(key)

    // Read all current colors for selected cells
    const pu = this[this.mode.qa]
    const pu_col = this[this.mode.qa + '_col']
    const colors = {}
    const ccs = {}
    for (var k of this.selection) {
      if (Array.isArray(pu.surface[k])) {
        colors[k] = pu.surface[k]
        ccs[k] = pu_col.surface[k]
      } else if (pu.surface[k]) {
        colors[k] = [pu.surface[k]]
        ccs[k] = [pu_col.surface[k]]
      } else {
        colors[k] = []
        ccs[k] = []
      }
    }

    // First check if all selected cells have the given color
    let remove = true
    for (var k of this.selection) {
      if (!colors[k].includes(key)) {
        remove = false
        break
      }
    }

    // Add or remove, and write the new value to either surface or multicolor
    for (var k of this.selection) {
      if (!ccs[k]) { ccs[k] = [] }
      // Transform list of surface numbers/custom colors into lists of [number, color]
      // pairs for easier handling
      let c = colors[k].map((a, i) => [a, ccs[k][i]])

      // Add or remove the given color
      c = c.filter(x => x[0] != key)
      if (!remove) { c.push([key, cc]) }
      c.sort((a, b) => a[0] - b[0])

      const a = c.map(ab => ab[0])
      const b = c.map(ab => ab[1])
      this.set_surface(k, a, b)
    }
    this.redraw()
  }

  onofftext (n, key, data) {
    if (data.length != n) {
      data = []
      for (let i = 0; i < n; i++) {
        data[i] = 0
      }
    }
    const q = '1234567890'.slice(0, n)
    if (q.indexOf(key) != -1) {
      const con = parseInt(key, 10)
      if (data[con - 1] === 1) {
        data[con - 1] = 0
      } else {
        data[con - 1] = 1
      }
    }
    return data
  }

  key_space (keypressed = 0, shift_key = false, ctrl_key = false) {
    if (this.mode[this.mode.qa].edit_mode === 'number') {
      const submode = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0]
      if (this.selection.length > 0) {
        this.undoredo_counter = this.undoredo_counter + 1
        let cells = null
        if (this.number_multi_enabled()) { cells = this.selection } else {
          if (submode === '3' || submode === '9') {
            cells = [this.cursolS]
          } else {
            cells = [this.cursol]
          }
        }
        for (var k of cells) {
          if (submode === '3' || submode === '9') {
            this.remove_value('numberS', k)
          } else {
            // Remove the corner and side numbers
            var corner_cursor = 4 * (k + this.nx0 * this.ny0)
            var side_cursor = 4 * (k + 2 * this.nx0 * this.ny0)

            for (var j = 0; j < 4; j++) {
              if (this[this.mode.qa].numberS[corner_cursor + j]) {
                this.remove_value('numberS', corner_cursor + j) // caneff: one undo step with the digit (#1010)
              }
            }

            for (var j = 0; j < 4; j++) {
              if (this[this.mode.qa].numberS[side_cursor + j]) {
                this.remove_value('numberS', side_cursor + j) // caneff: one undo step with the digit (#1010)
              }
            }
            this.remove_value('number', k)
          }
        }
      }
    } else if (this.mode[this.mode.qa].edit_mode === 'multicolor') {
      this.undoredo_counter++
      for (var k of this.selection) {
        if (this[this.mode.qa].surface[k]) { this.remove_value('surface', k) }
      }
    } else if (this.mode[this.mode.qa].edit_mode === 'symbol') {
      this.editEntry('symbol', this.cursol, 0, () => {
        delete this[this.mode.qa].symbol[this.cursol]
        if (this.custom_colors_on) {
          delete this[this.mode.qa + '_col'].symbol[this.cursol]
        }
      })
    } else if (this.mode[this.mode.qa].edit_mode === 'sudoku') {
      this.undoredo_counter = this.undoredo_counter + 1
      if (keypressed === 46 || keypressed === 8 || this.ondown_key === 'touchstart') {
        if (this.selection.length > 0) {
          if (!ctrl_key && !shift_key) {
            for (var k of this.selection) {
              if (this[this.mode.qa].number[k]) {
                this.remove_value('number', k)
              }

              var corner_cursor = 4 * (k + this.nx0 * this.ny0)
              var side_cursor = 4 * (k + 2 * this.nx0 * this.ny0)

              for (var j = 0; j < 4; j++) {
                if (this[this.mode.qa].numberS[corner_cursor + j]) {
                  this.remove_value('numberS', corner_cursor + j)
                }
              }

              for (var j = 0; j < 4; j++) {
                if (this[this.mode.qa].numberS[side_cursor + j]) {
                  this.remove_value('numberS', side_cursor + j)
                }
              }
            }
          } else if (ctrl_key && !shift_key) {
            if (this.selection.length > 0) {
              for (var k of this.selection) {
                if (this[this.mode.qa].number[k] && (this[this.mode.qa].number[k][2] === '5' || this[this.mode.qa].number[k][2] === '6')) {
                  this.remove_value('number', k)
                }
              }
            }
          } else if (shift_key && !ctrl_key) {
            if (this.selection.length > 0) {
              for (var k of this.selection) {
                var corner_cursor = 4 * (k + this.nx0 * this.ny0)
                var side_cursor = 4 * (k + 2 * this.nx0 * this.ny0)

                for (var j = 0; j < 4; j++) {
                  if (this[this.mode.qa].numberS[corner_cursor + j]) {
                    this.remove_value('numberS', corner_cursor + j)
                  }
                }

                for (var j = 0; j < 4; j++) {
                  if (this[this.mode.qa].numberS[side_cursor + j]) {
                    this.remove_value('numberS', side_cursor + j)
                  }
                }
              }
            }
          }
        }
      } else {
        if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === '1') {
          if (this.selection.length > 0) {
            for (var k of this.selection) {
              if (this[this.mode.qa].number[k] && this[this.mode.qa].number[k][2] === '1') {
                this.remove_value('number', k)
              }
            }
          }
        } else if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === '3') {
          if (this.selection.length > 0) {
            for (var k of this.selection) {
              if (this[this.mode.qa].number[k] && (this[this.mode.qa].number[k][2] === '5' || this[this.mode.qa].number[k][2] === '6')) {
                this.remove_value('number', k)
              }
            }
          }
        } else {
          if (this.selection.length > 0) {
            for (var k of this.selection) {
              var corner_cursor = 4 * (k + this.nx0 * this.ny0)
              var side_cursor = 4 * (k + 2 * this.nx0 * this.ny0)

              for (var j = 0; j < 4; j++) {
                if (this[this.mode.qa].numberS[corner_cursor + j]) {
                  this.remove_value('numberS', corner_cursor + j)
                }
              }

              for (var j = 0; j < 4; j++) {
                if (this[this.mode.qa].numberS[side_cursor + j]) {
                  this.remove_value('numberS', side_cursor + j)
                }
              }
            }
          }
        }
      }
    }
    this.redraw()
  }

  key_shiftspace () {
    if (this.mode[this.mode.qa].edit_mode === 'number' || this.mode[this.mode.qa].edit_mode === 'symbol') {
      if (this.mode[this.mode.qa].edit_mode === 'number' && (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === '3' || this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === '9')) {
        this.editEntry('numberS', this.cursolS, 0, () => {
          delete this[this.mode.qa].numberS[this.cursolS]
        })
      } else {
        this.editEntry('number', this.cursol, 0, () => {
          delete this[this.mode.qa].number[this.cursol]
        })
        this.editEntry('symbol', this.cursol, 0, () => {
          delete this[this.mode.qa].symbol[this.cursol]
        })
      }
    }
    this.redraw()
  }

  key_backspace () {
    let number
    if (this.mode[this.mode.qa].edit_mode === 'number') {
      const submode = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0]
      if (this.selection.length > 0) {
        this.undoredo_counter = this.undoredo_counter + 1
        let cells = null
        if (this.number_multi_enabled()) {
          cells = this.selection
        } else {
          if (submode === '3' || submode === '9') {
            cells = [this.cursolS]
          } else {
            cells = [this.cursol]
          }
        }

        for (var k of cells) {
          if (submode === '3' || submode === '9') { // 1/4 and side
            if (this[this.mode.qa].numberS[k]) {
              this.editEntry('numberS', k, this.undoredo_counter, () => {
                number = this[this.mode.qa].numberS[k][0].slice(0, -1)
                if (number) {
                  this[this.mode.qa].numberS[k][0] = number
                } else {
                  delete this[this.mode.qa].numberS[k]
                }
              })
            }
          } else if (submode === '11') {
            const corner_cursor = 4 * (k + this.nx0 * this.ny0)
            if (this[this.mode.qa].numberS[corner_cursor]) {
              this.editEntry('numberS', corner_cursor, this.undoredo_counter, () => {
                number = this[this.mode.qa].numberS[corner_cursor][0].slice(1, -1)
                if (number) {
                  this[this.mode.qa].numberS[corner_cursor][0] = number
                } else {
                  delete this[this.mode.qa].numberS[corner_cursor]
                }
              })
            }
          } else {
            if (this[this.mode.qa].number[k] && this[this.mode.qa].number[k][2] != 7) {
              this.editEntry('number', k, this.undoredo_counter, () => {
                number = this[this.mode.qa].number[k][0]
                if (number) {
                  if (this[this.mode.qa].number[k][2] === '2') {
                    if (number.slice(-2, -1) === '_') {
                      number = number.slice(0, -2).slice(0, -1) + number.slice(-2)
                    } else {
                      number = number.slice(0, -1)
                    }
                  } else {
                    number = number.slice(0, -1)
                  }
                  if (number ||
                                      this[this.mode.qa].number[k][1] === 6 ||
                                      this[this.mode.qa].number[k][1] === 7 ||
                                      this[this.mode.qa].number[k][1] === 11) {
                    this[this.mode.qa].number[k][0] = number
                  } else {
                    delete this[this.mode.qa].number[k]
                  }
                } else {
                  // For modes where going down to an empty number doesn't automatically
                  // delete the circle, you can still delete it by hitting backspace again
                  delete this[this.mode.qa].number[k]
                }
              })
            }
          }
        }
      }
    } else if (this.mode[this.mode.qa].edit_mode === 'multicolor') {
      this.undoredo_counter++
      for (var k of this.selection) {
        if (this[this.mode.qa].surface[k]) { this.remove_value('surface', k) }
      }
    }
    this.redraw()
  }

  /// //////////////////////////
  // Mouse Event
  //
  /// //////////////////////////
  recalculate_num (x, y, num) {
    return num
  }

  handle_rect_mousedown (e, ctrl, num, obj) {
    this.rect_surface_draw = false

    const edit_mode = this.mode[this.mode.qa].edit_mode

    const modes = ['sudoku', 'number', 'surface', 'multicolor']

    // Check if this is the start of an alt-drag rectangular selection event
    if (isAltKeyHeld(e) && this.grid_is_square() && modes.includes(edit_mode)) {
      if (!isShiftKeyHeld(e)) { this.selection = [] }

      // Remember the first cell clicked for rectangular selection, as well as the
      // old selection so we can easily combine them
      this.rect_select_base = obj.index
      this.old_selection = this.selection

      if (edit_mode === 'surface') {
        this.rect_surface_draw = true
        this.rect_surface_secondary = (this.mouse_mode === 'down_right')

        // Check here if the start cell already has the given color (primary or secondary).
        // If so, we remove the selected cells instead.
        let color = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1]
        if (this.rect_surface_secondary) { color = this.secondcolor }
        this.surface_remove = false
        if (this[this.mode.qa].surface[num] && this[this.mode.qa].surface[num] === color) { this.surface_remove = true }
      }
    } else {
      this.rect_select_base = null
      this.old_selection = []
    }
  }

  mouseevent (x, y, num, ctrl_key = false, e = null, obj = null) {
    if (!pu.replay) {
      num = this.recalculate_num(x, y, num) // for uniform tiling
      const edit_mode = this.mode[this.mode.qa].edit_mode
      const submode = this.mode[this.mode.qa][edit_mode][0]

      // Map shift/ctrl-click to right click in certain modes for convenience
      if (ctrl_key && this.mouse_mode === 'down_left' &&
                (edit_mode === 'surface' || edit_mode === 'combi')) {
        this.mouse_mode = 'down_right'
        this.mouse_click = 2
        this.mouse_click_last = 2
      }

      // caneff: one press, drag and release is one undo step (#1067). Its id is the counter set_value() and remove_value() group
      // by. A tool switched or a grid resized mid-drag starts another step.
      const isPress = this.mouse_mode === 'down_left' || this.mouse_mode === 'down_right'
      const tool = [this.mode.qa, edit_mode, submode, this.point.length].join()
      if (isPress) this.press = { tool, group: ++this.undoredo_counter, entries: [] }
      else if (this.press && this.press.tool !== tool) this.press = { tool, entries: [] }

      // Deal with starting a rectangular selection
      if (e !== null && (this.mouse_mode === 'down_left' || this.mouse_mode === 'down_right')) { this.handle_rect_mousedown(e, ctrl_key, num, obj) }

      this.pressed = this.press // only while a mouse handler runs, so a key typed mid-drag stays a step of its own
      switch (edit_mode) {
        case 'surface':
          this.mouse_surface(x, y, num)
          break
        case 'multicolor':
          this.mouse_sudoku(x, y, num, ctrl_key)
          break
        case 'line':
          if (submode === '3') {
            this.mouse_linefree(x, y, num)
          } else if (submode === '4') {
            this.mouse_lineX(x, y, num)
          } else {
            this.mouse_line(x, y, num)
          }
          break
        case 'lineE':
          if (submode === '3') {
            this.mouse_lineEfree(x, y, num)
          } else if (submode === '4') {
            this.mouse_lineEX(x, y, num)
          } else {
            this.mouse_lineE(x, y, num)
          }
          break
        case 'wall':
          this.mouse_wall(x, y, num)
          break
        case 'number':
          // Multi-selection mode: treat this just like sudoku mode if we're in
          // a submode that can work with multiple cells
          if (submode === '3' || submode === '9') {
            this.mouse_numberS(x, y, num, submode)
          } else if (this.number_multi_enabled()) { this.mouse_sudoku(x, y, num, ctrl_key) } else { this.mouse_number(x, y, num) }
          break
        case 'symbol':
          this.mouse_symbol(x, y, num)
          break
        case 'cage':
          this.mouse_cage(x, y, num)
          break
        case 'special':
          this.mouse_special(x, y, num)
          break
        case 'board':
          this.mouse_board(x, y, num)
          break
        case 'move':
          this.mouse_move(x, y, num)
          break
        case 'combi':
          this.mouse_combi(x, y, num)
          break
        case 'sudoku':
          this.mouse_sudoku(x, y, num, ctrl_key)
          break
      }
      delete this.pressed
    }
  }

  // caneff: what take_back_finger puts back. Called as a finger lands, before its press.
  start_finger () {
    const stacks = [this.mode.qa, this.mode.qa + '_col'].map((layer) => {
      const { command_undo, command_redo, command_replay } = this[layer]
      return { layer, undo: command_undo.size(), redo: command_redo, replay: command_replay.size() }
    })
    const { cursol, cursolS, last_press, drawing, picks_cells } = this
    // An open polygon takes a tap's corner with no undo entry.
    const polygon = drawing && this[this.mode.qa].polygon.at(-1)?.slice()
    this.before_finger = { stacks, polygon, fields: { selection: this.selection.slice(), cursol, cursolS, last_press, drawing, picks_cells }, at: null }
  }

  // caneff: a finger's `down_left`, `move` or `up`, whatever device the page took itself to be on. Surface has the chosen
  // colour alone, and a tool in FINGER_TOOLS its chosen mark or Combo. `num` is what `finger_point` gave. A `hold` is a press that turns
  // `picks_cells` on and keeps the cell it is on selected.
  fingerevent (mouse_mode, x, y, num) {
    const is_hold = mouse_mode === 'hold'
    if (is_hold) {
      this.picks_cells = true
      mouse_mode = 'down_left'
    }
    this.ondown_key = 'touchstart'
    if (mouse_mode === 'down_left') { this.select_remove = false }
    this.mouse_mode = mouse_mode
    this.mouse_click = 0
    this.mouse_click_last = 1
    this.before_finger.at = [x, y, num]
    this.from_finger = true
    try {
      this.mouseevent(x, y, num, this.picks_cells)
    } finally {
      this.from_finger = false
    }
    if (this.picks_cells && mouse_mode === 'down_left') {
      if (is_hold && !this.selection.includes(this.cursol)) {
        this.selection.push(this.cursol)
        this.redraw()
      }
      // A drag goes on as its press began: it takes cells out, or adds them.
      this.select_remove = !this.selection.includes(this.cursol)
    } else if (this.picks_cells && mouse_mode === 'up' && !this.selection.length) {
      this.stop_picking()
    }
  }

  // Chosen in place of a mark: repeated taps go through the tool's marks, as Penpa+ does on touch.
  static COMBO = 'combo'

  // Sub-mode -> the mark chosen in it. On the class, so it outlives a new board.
  static fingerMarks = new Map()

  finger_marks (submode) {
    const marks = FINGER_TOOLS[submode]?.marks ?? []
    return marks.map((mark) => mark.mark === 'second-colour' ? { ...mark, value: this.secondcolor } : mark)
  }

  choose_finger_mark (submode, mark) {
    Puzzle.fingerMarks.set(submode, mark)
  }

  // `COMBO` or a mark's name; null in a tool with one mark or none.
  chosen_finger_mark () {
    const { edit_mode, combi } = this.mode[this.mode.qa]
    const marks = edit_mode === 'combi' ? this.finger_marks(combi[0]) : []
    return marks.length ? Puzzle.fingerMarks.get(combi[0]) ?? marks[0].mark : null
  }

  // Undefined with Combo, and in a tool with no marks to choose from.
  finger_mark () {
    const chosen = this.chosen_finger_mark()
    return chosen === null ? undefined : this.finger_marks(this.mode[this.mode.qa].combi[0]).find(({ mark }) => mark === chosen)
  }

  // caneff: the point a finger at x, y acts on: `num`, the nearest the tool in use takes, unless its line or its chosen mark goes elsewhere
  finger_point (mouse_mode, x, y, num) {
    if (this.line_tool()) {
      return this.line_point(mouse_mode, x, y, num)
    }
    return this.finger_mark() ? this.mark_point(x, y) : num
  }

  mark_point (x, y) {
    const [cells, corners, edges] = this.types
    const places = { cell: cells, edge: edges, 'corner or edge': [...corners, ...edges], any: [...cells, ...corners, ...edges] }
    return this.nearest_on_grid(x, y, places[this.finger_mark().at])
  }

  line_tool () {
    const { edit_mode } = this.mode[this.mode.qa]
    return LINE_TOOLS[edit_mode]?.[this.mode[this.mode.qa][edit_mode][0]]
  }

  // The point a finger's line goes to: the Drag rule (GLOSSARY.md). `this.taken` is where the finger's direction is read from.
  line_point (mouse_mode, x, y, num) {
    const { through, slanted, halved } = this.line_tool()
    const [cells, corners] = this.types
    const nearest = this.nearest_on_grid(x, y, through === 'cell' ? cells : corners)
    if (mouse_mode === 'move' && this.last !== -1) {
      if (slanted && this.is_in_corner(x, y, nearest) && (nearest === this.last || !this.is_straight(x, y))) {
        return this.last
      }
      if (halved) {
        return this.half_line_point(x, y, num, nearest)
      }
    }
    this.taken = { x, y }
    return nearest
  }

  // Whether the finger moves along the grid, and not to the cell across a corner.
  is_straight (x, y) {
    const [across, down] = [Math.abs(x - this.taken.x), Math.abs(y - this.taken.y)]
    return Math.hypot(across, down) >= DIRECTION_MIN * this.size && Math.min(across, down) <= Math.max(across, down) / 2
  }

  // On a square grid only the edges ahead and behind count, so a finger beside another edge all the way draws no half to it. The edge a
  // drag starts beside and leaves behind does not count either.
  half_line_point (x, y, num, nearest) {
    const [across, down] = [x - this.taken.x, y - this.taken.y]
    if (Math.hypot(across, down) < DIRECTION_MIN * this.size) {
      return this.last
    }
    const { x: middle_x, y: middle_y } = this.point[nearest]
    const at = Math.abs(across) > Math.abs(down) ? [x, middle_y] : [middle_x, y]
    const next = this.grid_is_square() ? this.nearest_on_grid(...at, this.type) : num
    const is_behind = (this.point[next].x - x) * across + (this.point[next].y - y) * down < 0
    if (next !== nearest && is_behind && this.last === nearest) {
      return nearest
    }
    this.taken = { x, y }
    return next
  }

  is_in_corner (x, y, num) {
    const { x: at_x, y: at_y } = this.point[num]
    return this.grid_is_square() && Math.abs(x - at_x) + Math.abs(y - at_y) > DRAG_CORNER_LIMIT * this.size
  }

  // caneff: the point a finger's tap at x, y marks, of all the tool can mark the nearest: the Tap rule (GLOSSARY.md)
  tap_point (x, y) {
    return this.finger_mark() ? this.mark_point(x, y) : this.nearest_on_grid(x, y, this.tap_types(), true)
  }

  tap_types () {
    const { edit_mode } = this.mode[this.mode.qa]
    const [submode] = this.mode[this.mode.qa][edit_mode]
    const [cells, , edges] = this.types
    if ((edit_mode === 'special' && submode !== 'polygon') ||
      (edit_mode === 'combi' && submode === 'star' && this.starbattle_dots === STAR_DOTS_DISABLED)) {
      return cells
    }
    const places = edit_mode === 'combi' && TAP_PLACES[submode]
    return places ? places.flatMap((place) => ({ cell: cells, edge: edges })[place]) : this.type
  }

  // caneff: a finger put down and lifted at one place; `num` is what `tap_point` gave.
  finger_tap (x, y, num) {
    this.start_finger()
    this.tapped = num
    try {
      this.fingerevent('down_left', x, y, num)
      this.fingerevent('up', x, y, num)
    } finally {
      this.tapped = null
    }
  }

  // Leaves out the ring of cells round a square grid that Penpa+ never draws, which a finger on the frame can be nearest to, unless
  // `with_ring`.
  nearest_on_grid (x, y, types, with_ring = false) {
    let nearest = -1
    let least = Infinity
    this.point.forEach((point, num) => {
      if (!types.includes(point?.type)) {
        return
      }
      const far = (x - point.x) ** 2 + (y - point.y) ** 2
      if (far < least && (with_ring || !this.cellsoutsideFrame.includes(num))) {
        nearest = num
        least = far
      }
    })
    return nearest
  }

  // caneff: a finger in a Composite tool. False where the mouse's code goes on: a drag's line or ship end, and a tap with no chosen mark.
  finger_combi (x, y, num) {
    if (this.line_tool() && this.tapped === null) {
      return this.finger_line(x, y, num)
    }
    const chosen = this.finger_mark()
    if (!chosen) {
      return false
    }
    if (PEN_STYLES[this.mode[this.mode.qa].combi[0]]) {
      // A pen's drag draws its line, so its chosen mark comes by a tap alone.
      if (this.mouse_mode === 'down_left') {
        const version = chosen === ARROWHEAD ? this.arrowhead_toward(x, y, num)[0] : null
        this.pen_toggle(num, (mark) => mark.mark === chosen.mark && (version === null || mark.value[0] === version))
      }
      return true
    }
    const mark = chosen === ARROWHEAD ? { ...chosen, value: this.arrowhead_toward(x, y, num) } : chosen
    // drawing_mode: 1 to lay and 0 to clear, or 1 until a ship end is drawn.
    if (this.mouse_mode === 'down_left') {
      this.first = num
      if (mark.drags_end) {
        this.drawing_mode = this.is_spared_given(num) ? -1 : 1
        Object.assign(this, { last: num, lastx: x, lasty: y })
      } else {
        this.drawing_mode = this.holds_finger_mark(num, mark) ? 0 : 1
        this.put_finger_mark(num, mark, this.drawing_mode === 1)
      }
    } else if (this.mouse_mode === 'move') {
      if (mark.drags_end) {
        return false
      }
      const { x: at_x, y: at_y } = this.point[num]
      if (this.drawing_mode !== -1 && (mark.at === 'cell' || Math.hypot(x - at_x, y - at_y) < FINGER_PASSES_OVER * this.size)) {
        this.put_finger_mark(num, mark, this.drawing_mode === 1)
      }
    } else {
      if (mark.drags_end && this.drawing_mode === 1 && this.first === num) {
        this.put_finger_mark(num, mark, !this.holds_finger_mark(num, mark))
      }
      this.drawing_mode = -1
      this.first = -1
      this.last = -1
      this.redraw()
    }
    return true
  }

  // A finger's drag in a tool that draws a line, whose moves are the mouse's. One that draws nothing and ends at the place it began is a tap
  // that shook.
  finger_line (x, y, num) {
    if (this.mouse_mode === 'move') {
      return false
    }
    const place = this.tap_point(x, y)
    if (this.mouse_mode === 'down_left') {
      Object.assign(this, { first: place, last: num, drawing_mode: UNDRAWN })
      return true
    }
    const is_tap = this.drawing_mode === UNDRAWN && this.first === place
    Object.assign(this, { first: -1, last: -1, drawing_mode: -1, linedrawing: false, loop_counter: false })
    if (is_tap) {
      this.finger_tap(x, y, place)
    } else {
      this.redraw()
    }
    return true
  }

  // An edge lists its two cells, on a square grid the upper or left one first.
  arrowhead_toward (x, y, edge) {
    const [near, far] = this.point[edge].neighbor.map((cell) => Math.hypot(this.point[cell].x - x, this.point[cell].y - y))
    const is_first = near < far
    if (!this.grid_is_square()) {
      return this.re_combi_linedir_edge_arrows(edge)[is_first ? 1 : 0]
    }
    const [toward_first, toward_second] = this.point[edge].type === 2 ? [6, 8] : [5, 7]
    return [is_first ? toward_first : toward_second, 'inequality', 2]
  }

  is_spared_given (num) {
    const { spares } = FINGER_TOOLS[this.mode[this.mode.qa].combi[0]]
    const given = this.mode.qa === 'pu_a' && this.pu_q.symbol[num]
    return Boolean(given && spares?.(given))
  }

  // An arrowhead with no version stands for one either way.
  holds_finger_mark (num, { feature, value }) {
    const held = this[this.mode.qa][feature][num]
    if (!Array.isArray(value)) {
      return held === value
    }
    const [version, name] = value
    return held?.[1] === name && (version === null || held[0] === version)
  }

  put_finger_mark (num, mark, lays) {
    if (this.is_spared_given(num) || this.holds_finger_mark(num, mark) === lays) {
      return
    }
    this.undoredo_counter++ // so a replay shows a drag cell by cell
    if (lays) {
      for (const other of this.finger_marks(this.mode[this.mode.qa].combi[0])) {
        if (other.feature !== mark.feature && this.holds_finger_mark(num, other)) {
          this.remove_value(other.feature, num, true)
        }
      }
    }
    if (mark.value === HELPER_CROSS) {
      this.re_combi_cross_downright(num, mark.feature)
    } else if (lays) {
      if (mark.clears_dots) {
        this.get_neighbors(num).filter((near) => this[this.mode.qa].symbol[near]).forEach((near) => this.remove_value('symbol', near, true))
      }
      this.set_value(mark.feature, num, structuredClone(mark.value), null)
    } else {
      this.remove_value(mark.feature, num, true)
    }
    this.redraw()
  }

  // caneff: the selection stays, and the next press starts a new one
  stop_picking () {
    if (this.picks_cells) {
      this.picks_cells = false
      this.redraw()
    }
  }

  // caneff: leaves the board, the history and the selection as if the finger had never landed.
  take_back_finger () {
    const { stacks, polygon, fields, at } = this.before_finger
    if (at === null) {
      return
    }
    this.first = -1 // a drag cut off is no tap
    this.fingerevent('up', ...at) // every tool leaves its half-drawn state on a release, not all of them on an `out`
    const { layer, undo } = stacks[0]
    while (this[layer].command_undo.size() > undo) {
      this.undo()
    }
    // Shorter when Undo was pressed in the middle of the drag: that history stands.
    const history_stands = this[layer].command_undo.size() < undo
    if (!history_stands) {
      for (const { layer, redo, replay } of stacks) {
        this[layer].command_redo = redo
        this[layer].command_replay.__a.length = replay
      }
    }
    Object.assign(this, fields)
    if (polygon) {
      if (history_stands) {
        this.drawing = false // caneff: that Undo took the open polygon (#1216)
      } else {
        this[layer].polygon[this[layer].polygon.length - 1] = polygon
      }
    }
    this.redraw()
  }

  // Double click: select all cells with the same value as the clicked cell
  // Todo: support other cell types
  dblmouseevent (x, y, num, ctrl_key = false) {
    let edit_mode = this.mode[this.mode.qa].edit_mode
    const priority = ['number', 'multicolor']

    // Treat sudoku mode like number mode here
    if (edit_mode === 'sudoku') { edit_mode = 'number' }

    if (priority.includes(edit_mode)) {
      // Put the current mode as first priority
      priority.sort((a, b) => (b === edit_mode) - (a === edit_mode))

      if (!ctrl_key) { this.selection = [] }

      const remove = this.selection.indexOf(num) !== -1

      let value
      // Go through the available modes in priority order to search for a value
      // we can select other cells by
      for (const mode of priority) {
        if (mode === 'multicolor') {
          value = this.pu_q.surface[num] || this.pu_a.surface[num]
          value = JSON.stringify(value)
        } else if (mode === 'number') {
          value = this.pu_q.number[num] || this.pu_a.number[num]
        }

        if (value) {
          edit_mode = mode
          break
        }
      }

      if (!value) { return }

      // Normal sudoku values
      if (value) {
        for (const qa of ['pu_q', 'pu_a']) {
          const puzzle = this[qa]

          for (const c of this.centerlist) {
            let match
            if (edit_mode === 'multicolor') {
              if (JSON.stringify(puzzle.surface[c]) === value) { match = true }
            } else {
              if (puzzle.number[c] && puzzle.number[c][0] === value[0]) { match = true }
            }

            if (match) {
              if (remove) {
                const index = this.selection.indexOf(c)
                if (index !== -1) { this.selection.splice(index, 1) }
              } else if (this.selection.indexOf(c) === -1) { this.selection.push(c) }
            }
          }
        }
      }
      this.redraw()
    }
  }

  /// ///////////////////////
  // surface
  /// ///////////////////////

  mouse_surface (x, y, num) {
    if (this.mouse_mode === 'down_left') {
      if (!this.rect_surface_draw) {
        this.drawing = true
        if (this.ondown_key === 'touchstart' && !this.from_finger) { // caneff: a finger has no second colour
          this.re_surface(num)
        } else {
          this.re_surface_twobutton(num)
        }
        this.last = num
      }
    } else if (this.mouse_mode === 'down_right') {
      if (!this.rect_surface_draw) {
        this.drawing = true
        this.re_surfaceR(num)
        this.last = num
      }
    } else if (this.mouse_mode === 'move') {
      this.re_surfacemove(num)
      this.last = num
    } else if (this.mouse_mode === 'up') {
      // If rectangular area is being selected, add all the cells now
      if (this.rect_surface_draw) {
        let color = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1]
        if (this.rect_surface_secondary) { color = this.secondcolor }
        const cc = this.get_surface_color(color)

        this.undoredo_counter++
        for (const k of this.selection) {
          if (this.surface_remove) { this.remove_surface(k) } else { this.set_surface(k, color, cc) }
        }

        // Reset all rectangle-drawing attributes
        this.rect_surface_draw = false
        this.rect_surface_secondary = false
        this.selection = []
        this.redraw()
      }

      if (this.last > 0) {
        this.cursol = this.last
      }
      this.drawing = false
      this.drawing_mode = -1
      this.last = -1
    } else if (this.mouse_mode === 'out') {
      this.drawing = false
      this.drawing_mode = -1
      this.last = -1
    }
  }

  re_surface (num) {
    const color = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1]
    const allowed_styles = [1, 8, 3, 4] // Dark Grey, Grey, Light Grey, Black
    const rightclick_color = this.secondcolor
    if (this[this.mode.qa].surface[num] && this[this.mode.qa].surface[num] === color && allowed_styles.includes(color)) {
      const cc = this.get_surface_color(rightclick_color)
      this.set_surface(num, rightclick_color, cc)
      this.drawing_mode = rightclick_color
    } else if (this[this.mode.qa].surface[num] && (this[this.mode.qa].surface[num] === color || (this[this.mode.qa].surface[num] === rightclick_color && allowed_styles.includes(color)))) {
      this.remove_surface(num)
      this.drawing_mode = 0
    } else {
      const cc = this.get_surface_color(color)
      this.set_surface(num, color, cc)
      this.drawing_mode = color
    }
    this.redraw()
  }

  re_surface_twobutton (num) {
    const color = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1]
    if (this[this.mode.qa].surface[num] && (this[this.mode.qa].surface[num] === color)) {
      this.remove_surface(num)
      this.drawing_mode = 0
    } else {
      const cc = this.get_surface_color(color)
      this.set_surface(num, color, cc)
      this.drawing_mode = color
    }
    this.redraw()
  }

  re_surfaceR (num) {
    const rightclick_color = this.secondcolor
    if (this[this.mode.qa].surface[num] && this[this.mode.qa].surface[num] === rightclick_color) {
      this.remove_surface(num)
      this.drawing_mode = 0
    } else {
      const cc = this.get_surface_color(rightclick_color)
      this.set_surface(num, rightclick_color, cc)
      this.drawing_mode = rightclick_color
    }
    this.redraw()
  }

  re_surfacemove (num) {
    if (this.drawing) {
      if (this.drawing_mode === 0) {
        if (this[this.mode.qa].surface[num]) {
          this.undoredo_counter++
          this.remove_surface(num)
          this.redraw()
        }
      } else {
        const cc = this.get_surface_color(this.drawing_mode)
        if (!this[this.mode.qa].surface[num] || this[this.mode.qa].surface[num] !== this.drawing_mode ||
                    (this[this.mode.qa + '_col'].surface[num] && this[this.mode.qa + '_col'].surface[num] !== cc)) {
          this.undoredo_counter++
          this.set_surface(num, this.drawing_mode, cc)
          this.redraw()
        }
      }
    }
  }

  /// ///////////////////////
  // line
  /// ///////////////////////

  line_key (a, b) {
    return (Math.min(a, b)).toString() + ',' + (Math.max(a, b)).toString()
  }

  // For freelines, split into smaller pieces. Intended to be overriden by the specific class
  split_line (array, num) {
    const ret = [num]
    return ret
  }

  // For freelines, check how many sublines will need updated so that lines are completed instead of being inverted
  line_change (array, lines, line_style) {
    const ret = []
    for (let i = 0; i < lines.length; i++) {
      if (this[this.mode.qa][array][lines[i]] === line_style) {
        continue
      }
      ret.push(lines[i])
    }
    return ret
  }

  mouse_line (x, y, num) {
    if (this.mouse_mode === 'down_left') {
      this.drawing = true
      this.drawing_mode = 100
      this.last = num
    } else if (this.mouse_mode === 'move') {
      if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] != '2' || this.types[0].indexOf(this.point[num].type) !== -1) { // Not diagonal or diagonally inside
        this.re_linemove(num)
        this.last = num
      }
    } else if (this.mouse_mode === 'up') {
      this.drawing = false
      this.last = -1
      this.drawing_mode = -1
    } else if (this.mouse_mode === 'out') {
      this.drawing = false
      this.last = -1
      this.drawing_mode = -1
    }
  }

  // line,lineE,cage Drawing
  re_line (array, num, line_style, group_counter = 0) {
    const erase = (this[this.mode.qa][array][num] === line_style) || (this.pu_q.deletelineE[num] === line_style)
    const single = this.drawing_mode === 100 // single line, edge
    const action = erase ? 0 : line_style // a stretch keeps to what its first segment did
    if (!single && this.drawing_mode !== action) return
    this.editEntry(array, num, group_counter, () => {
      if (erase) this.eraseLine(array, num)
      else this.drawLine(array, num, line_style)
    })
    if (single && group_counter === 0) { // group_counter > 0 belongs to automatic killer cage
      this.drawing_mode = action
    }
  }

  eraseLine (array, num) {
    if (array === 'deletelineE') {
      delete this.pu_q[array][num]
    } else {
      delete this[this.mode.qa][array][num]
      if (this.custom_colors_on) {
        delete this[this.mode.qa + '_col'][array][num]
      }
    }
  }

  drawLine (array, num, line_style) {
    if (array === 'deletelineE') {
      this.pu_q[array][num] = line_style
    } else {
      this[this.mode.qa][array][num] = line_style
      if (this.custom_colors_on) {
        const cc = this.get_customcolor()
        if (!cc || tinycolor.equals(cc, CustomColor.default_line_style_color(line_style))) {
          delete this[this.mode.qa + '_col'][array][num]
        } else {
          this[this.mode.qa + '_col'][array][num] = cc
        }
      }
    }
  }

  re_linemove (num) {
    if (this.drawing && this.last != num) {
      const line_style = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1]
      let array
      if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === '1') {
        if (this.point[num].adjacent.indexOf(parseInt(this.last)) != -1) {
          array = 'line'
          var key = (Math.min(num, this.last)).toString() + ',' + (Math.max(num, this.last)).toString()
          this.re_line(array, key, line_style)
        }
      } else if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === '2') {
        if (this.point[num].adjacent.indexOf(parseInt(this.last)) != -1 || this.point[num].adjacent_dia.indexOf(parseInt(this.last)) != -1) {
          array = 'line'
          var key = (Math.min(num, this.last)).toString() + ',' + (Math.max(num, this.last)).toString()
          this.re_line(array, key, line_style)
        }
      } else if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === '5') { // centerline
        if (this.point[num].neighbor.indexOf(parseInt(this.last)) != -1) {
          array = 'line'
          var key = (Math.min(num, this.last)).toString() + ',' + (Math.max(num, this.last)).toString()
          this.re_line(array, key, line_style)
        }
      }
      this.redraw()
    }
  }

  mouse_linefree (x, y, num) {
    if (this.mouse_mode === 'down_left') {
      this.drawing = true
      this.drawing_mode = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1]
      this.last = num
      this.freelinecircle_g[0] = num
      this.redraw() // This is needed so that the circle appears for aid
    } else if (this.mouse_mode === 'move') {
      if (this.drawing && this.last != num) {
        this.freelinecircle_g[1] = num
        this.redraw() // This is needed so that the circle appears for aid
      }
    } else if (this.mouse_mode === 'up') {
      this.re_lineup_free(num)
      this.drawing = false
      this.freelinecircle_g = [-1, -1]
      this.last = -1
      this.drawing_mode = -1
      this.redraw()
    } else if (this.mouse_mode === 'out') {
      this.drawing = false
      this.freelinecircle_g = [-1, -1]
      this.last = -1
      this.drawing_mode = -1
      this.redraw()
    }
  }

  re_lineup_free (num) {
    if (num != this.last && this.last != -1) {
      const key = (Math.min(num, this.last)).toString() + ',' + (Math.max(num, this.last)).toString()
      const lines = this.split_line('line', key)
      let update = this.line_change('line', lines, this.drawing_mode)
      const style = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1]

      if (!((update.length === 0 && lines.length === 1) || update.length === 1)) {
        this.undoredo_counter = this.undoredo_counter + 1
      }

      if (update.length === 0) {
        this.drawing_mode = 0
        update = lines
      }

      for (let i = 0; i < update.length; i++) {
        this.re_line('line', update[i], style, this.undoredo_counter)
      }
    }
  }

  mouse_lineX (x, y, num) {
    if (this.mouse_mode === 'down_left') {
      this.re_lineX(num)
    }
  }

  re_lineX (num) {
    if (this[this.mode.qa].line[num] && this[this.mode.qa].line[num] === 98) { // Cross mark (x)
      this.editEntry('line', num, 0, () => this.eraseLine('line', num))
    } else {
      this.editEntry('line', num, 0, () => this.drawLine('line', num, 98))
    }
    this.redraw()
  }

  /// ///////////////////////
  // lineE
  /// ///////////////////////

  mouse_lineE (x, y, num) {
    if (this.mouse_mode === 'down_left') {
      this.drawing = true
      this.drawing_mode = 100
      this.last = num
    } else if (this.mouse_mode === 'move') {
      if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] != '2' || this.types[1].indexOf(this.point[num].type) !== -1) { // 対角線でないor対角線で内側
        this.re_linemoveE(num)
        this.last = num
      }
    } else if (this.mouse_mode === 'up') {
      this.drawing = false
      this.last = -1
      this.drawing_mode = -1
    } else if (this.mouse_mode === 'out') {
      this.drawing = false
      this.last = -1
      this.drawing_mode = -1
    }
  }

  re_linemoveE (num) {
    if (this.drawing && this.last != num) {
      const line_style = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1]
      let array
      if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === '1') {
        if (this.point[num].adjacent.indexOf(parseInt(this.last)) != -1) {
          array = 'lineE'
          var key = (Math.min(num, this.last)).toString() + ',' + (Math.max(num, this.last)).toString()
          this.re_line(array, key, line_style)
        }
      } else if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === '2') {
        if (this.point[num].adjacent.indexOf(parseInt(this.last)) != -1 || this.point[num].adjacent_dia.indexOf(parseInt(this.last)) != -1) {
          array = 'lineE'
          var key = (Math.min(num, this.last)).toString() + ',' + (Math.max(num, this.last)).toString()
          this.re_line(array, key, line_style)
        }
      } else if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === '5') {
        if (this.point[num].adjacent.indexOf(parseInt(this.last)) != -1) {
          array = 'deletelineE'
          var key = (Math.min(num, this.last)).toString() + ',' + (Math.max(num, this.last)).toString()
          this.re_line(array, key, 1)
        }
      } else if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === '6') { // half edge
        if (this.point[num].edge_to_vertex.indexOf(parseInt(this.last)) != -1) {
          array = 'lineE'
          var key = (Math.min(num, this.last)).toString() + ',' + (Math.max(num, this.last)).toString()
          this.re_line(array, key, line_style)
        }
      }
      this.redraw()
    }
  }

  mouse_lineEfree (x, y, num) {
    if (this.mouse_mode === 'down_left') {
      this.drawing = true
      this.drawing_mode = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1]
      this.last = num
      this.freelinecircle_g[0] = num
      this.redraw()
    } else if (this.mouse_mode === 'move') {
      if (this.drawing && this.last != num) {
        this.freelinecircle_g[1] = num
        this.redraw()
      }
    } else if (this.mouse_mode === 'up') {
      this.re_lineEup_free(num)
      this.drawing = false
      this.freelinecircle_g = [-1, -1]
      this.last = -1
      this.drawing_mode = -1
      this.redraw()
    } else if (this.mouse_mode === 'out') {
      this.drawing = false
      this.freelinecircle_g = [-1, -1]
      this.last = -1
      this.drawing_mode = -1
      this.redraw()
    }
  }

  re_lineEup_free (num) {
    if (num != this.last && this.last != -1) {
      const key = (Math.min(num, this.last)).toString() + ',' + (Math.max(num, this.last)).toString()
      const lines = this.split_line('lineE', key)
      let update = this.line_change('lineE', lines, this.drawing_mode)
      const style = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1]
      if (!((update.length === 0 && lines.length === 1) || update.length === 1)) {
        this.undoredo_counter = this.undoredo_counter + 1
      }

      if (update.length === 0) {
        this.drawing_mode = 0
        update = lines
      }
      for (let i = 0; i < update.length; i++) {
        this.re_line('lineE', update[i], style, this.undoredo_counter)
      }
    }
  }

  mouse_lineEX (x, y, num) {
    if (this.mouse_mode === 'down_left') {
      this.re_lineEX(num)
    }
  }

  re_lineEX (num) {
    if (this[this.mode.qa].lineE[num] && this[this.mode.qa].lineE[num] === 98) { // ×印
      this.editEntry('lineE', num, 0, () => this.eraseLine('lineE', num))
    } else {
      this.editEntry('lineE', num, 0, () => this.drawLine('lineE', num, 98))
    }
    this.redraw()
  }

  /// ///////////////////////
  // wall
  /// ///////////////////////

  mouse_wall (x, y, num) {
    if (this.mouse_mode === 'down_left') {
      this.drawing = true
      this.drawing_mode = 100
      this.last = num
      this.type = this.type_set()
    } else if (this.mouse_mode === 'move') {
      this.re_wallmove(num)
      this.last = num
    } else if (this.mouse_mode === 'up') {
      this.drawing = false
      this.last = -1
      this.type = this.type_set()
    } else if (this.mouse_mode === 'out') {
      this.drawing = false
      this.last = -1
      this.type = this.type_set()
    }
  }

  re_wallmove (num) {
    if (this.drawing && this.last != num) {
      const line_style = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1]
      let array
      if (this.point[num].adjacent.indexOf(parseInt(this.last)) != -1) { // 隣接していたら
        array = 'wall'
        const key = (Math.min(num, this.last)).toString() + ',' + (Math.max(num, this.last)).toString()
        this.re_line(array, key, line_style)
      }
      this.redraw()
    }
  }

  /// ///////////////////////
  // number
  /// ///////////////////////

  mouse_number (x, y, num) {
    if (this.mouse_mode === 'down_left') {
      this.drawing = true
      this.last = num
      this.lastx = x
      this.lasty = y
      this.cursol = num

      // Remember cursolS
      if (this.grid_is_square()) {
        if (!this.cellsoutsideFrame.includes(this.cursol)) {
          this.cursolS = 4 * (this.cursol + this.nx0 * this.ny0)
        }
      }
      this.redraw()
    } else if (this.mouse_mode === 'down_right') {
      this.cursol = num

      // Remember cursolS
      if (this.grid_is_square()) {
        if (!this.cellsoutsideFrame.includes(this.cursol)) {
          this.cursolS = 4 * (this.cursol + this.nx0 * this.ny0)
        }
      }
      this.redraw()
    } else if (this.mouse_mode === 'move') {
      if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === '2' && this.drawing) {
        this.re_numberarrow(x, y)
      }
    } else if (this.mouse_mode === 'up') {
      this.drawing = false
      this.last = -1
    } else if (this.mouse_mode === 'out') {
      this.drawing = false
      this.last = -1
    }
  }

  mouse_numberS (x, y, num, submode) {
    if (this.mouse_mode === 'down_left') {
      this.cursolS = num

      // Remember cursol
      if (this.grid_is_square()) {
        if (submode === '3') {
          this.cursol = parseInt(this.cursolS / 4) - this.nx0 * this.ny0
          this.selection = [this.cursol] // update selection
        } else if (submode === '9') {
          this.cursol = parseInt(this.cursolS / 4) - 2 * this.nx0 * this.ny0
          this.selection = [this.cursol] // update selection
        }
      }
      this.redraw()
    } else if (this.mouse_mode === 'down_right') {
      this.cursolS = num
      this.redraw()
    }
  }

  mouse_sudoku (x, y, num, ctrl_key = false) {
    // if (this.point[num].type === 0) {}  // Add this line, to ignore corners and allow diagonal selection, and set type = [0, 1]
    if (this.mouse_mode === 'down_left') {
      num = this.tapped ?? this.coord_p_edgex(x, y, 0.15) // reducing the bounding box for edge cells to be less aggressive
      this.drawing = true
      if (!ctrl_key) {
        this.selection = []
      }
      // find if num already exist
      const num_index = this.selection.indexOf(num)
      if (num_index === -1) {
        this.selection.push(num)
      } else if (ctrl_key) {
        this.selection.splice(num_index, 1)
      }
      this.cursol = num

      // Remember cursolS
      if (this.grid_is_square()) {
        if (!this.cellsoutsideFrame.includes(this.cursol)) {
          this.cursolS = 4 * (this.cursol + this.nx0 * this.ny0)
        }
      }
      this.redraw()
    } else if (this.mouse_mode === 'move') {
      const selected = this.selection.length // this branch only adds or only takes off
      // if the first selected position is edge then do not consider move
      if (this.cursol && this.cursol >= this.nx0 * this.ny0 &&
                this.gridtype !== 'iso' && this.gridtype !== 'tetrakis_square' && this.gridtype !== 'truncated_square' &&
                this.gridtype !== 'snub_square' && this.gridtype !== 'cairo_pentagonal' &&
                this.gridtype !== 'rhombitrihexagonal' && this.gridtype !== 'deltoidal_trihexagonal' &&
                this.gridtype !== 'penrose_P3') {
        // do nothing
      } else if (this.select_remove && this.drawing) {
        const i = this.selection.indexOf(num)
        if (i !== -1) { this.selection.splice(i, 1) }
      } else if (!this.selection.includes(num) && this.drawing) {
        // Add to selection only if the num is type 0
        if (this.types[0].indexOf(this.point[num].type) !== -1) { this.selection.push(num) }
      }
      if (this.selection.length !== selected) {
        this.redraw()
      }
    } else if (this.mouse_mode === 'up') {
      this.drawing = false
    } else if (this.mouse_mode === 'out') {
      this.drawing = false
    }
  }

  re_numberarrow (x, y, num) {
    let arrowdirection
    if (this.last != -1) {
      // 方向取得
      if ((x - this.lastx) ** 2 + (y - this.lasty) ** 2 > (0.3 * this.size) ** 2) {
        arrowdirection = this.direction_arrow8(x, y, this.lastx, this.lasty)
      } else {
        return
      }
      // 内容取得
      let con
      if (this[this.mode.qa].number[this.cursol]) {
        con = this[this.mode.qa].number[this.cursol][0]
      } else {
        con = ''
      }
      // 上書き
      let number
      if (arrowdirection != undefined) {
        this.editEntry('number', this.cursol, 0, () => {
          if (con.slice(-2) === '_' + arrowdirection) {
            number = con.slice(0, -2)
          } else if (con.slice(-2, -1) === '_') {
            number = con.slice(0, -1) + arrowdirection
          } else {
            number = con + '_' + arrowdirection
          }

          const edit_mode = this.mode[this.mode.qa].edit_mode
          const submode = this.mode[this.mode.qa][edit_mode]
          const orientation = submode[2] && submode[2] !== 'R' ? [submode[2]] : []
          this[this.mode.qa].number[this.cursol] = [number, submode[1], '2', ...orientation]
        })
        this.drawing = false
        this.last = -1
        this.redraw()
      }
    }
  }

  direction_arrow8 (x, y) {
  } // override

  direction_arrow4 (x, y) {
  } // override

  /// ///////////////////////
  // symbol
  /// ///////////////////////

  // Shape name -> the digit a click places. On the class, so it outlives a new board.
  static chosenVersions = new Map()

  static chosenVersion (shape) {
    return Puzzle.chosenVersions.get(shape) ?? 1
  }

  // The shape picker's choice. A call on the puzzle, so the recorder sees it (tool_calls.js).
  choose_version (shape, digit) {
    Puzzle.chosenVersions.set(shape, digit)
  }

  mouse_symbol (x, y, num) {
    if (this.mouse_mode === 'down_left') {
      this.cursol = num
      const shape = this.mode[this.mode.qa].symbol[0]
      if (!this.onoff_symbolmode_list[shape]) {
        this.key_number(String(Puzzle.chosenVersion(shape)))
      }
      this.redraw()
    } else if (this.mouse_mode === 'down_right') {
      this.cursol = num
      this.redraw()
    }
  }

  /// ///////////////////////
  // cage
  /// ///////////////////////

  mouse_cage (x, y, num) {
    const submode = this.mode[this.mode.qa].cage[0]
    if (submode === '1') /* Killer */{
      if (this.mouse_mode === 'down_left') {
        this.drawing = true
        // find if num already exist
        const num_index = this.cageselection.indexOf(num)
        if (num_index === -1) {
          this.cageselection.push(num)
        }
        if (!this.selection.includes(num)) {
          this.selection.push(num)
        }
        this.redraw()
        this.cursol = num
      } else if (this.mouse_mode === 'move') {
        if (this.drawing) {
          if (!this.cageselection.includes(num)) {
            this.cageselection.push(num)
          }
          if (!this.selection.includes(num)) {
            this.selection.push(num)
          }
          this.redraw()
        } else {
          this.cageselection = []
        }
      } else if (this.mouse_mode === 'up') /* Releasing the mouse with a cage selection */ {
        this.drawing = false
        let cageexist_status = false
        let skip_cages = false
        const array = 'cage'

        const line_style = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1]
        // Find if any cell of the new cage has outside half grid cells then skip
        for (let i = 0; i < this.cageselection.length; i++) {
          if (this.cell_outside(this.cageselection[i])) {
            cageexist_status = true
            skip_cages = true
            break
          }
        }

        if (this.cageselection.length > 1) {
          for (let i = 0; i < this.cageselection.length; i++) {
            const context = this.get_cage_context(this.cageselection[i], array)
            if (!this.flood_cage(this.cageselection[i], context[1], context[0], array)[0]) {
              cageexist_status = true
            }
          }

          if (!cageexist_status) {
            // undo redo group counter
            this.undoredo_counter = this.undoredo_counter + 1
            // remember drawing_mode
            const draw_mode = this.drawing_mode
            this.drawing_mode = 100
            const segments = this.cage_for_selection(this.cageselection)
            for (let i = 0; i < 2; i++) {
              for (let j = 0; j < segments[i].length; j++) {
                if (this[this.mode.qa][array][segments[i][j]] !== line_style) {
                  this.re_line(array, segments[i][j], line_style, this.undoredo_counter)
                }
              }
            }
            this.drawing_mode = draw_mode
          }
        } else if (!skip_cages) {
          const context = this.get_cage_context(this.cageselection[0], array)
          const result = this.flood_cage(this.cageselection[0], context[1], context[0], array)
          const not_in_cage = result[0]
          const found_cage = result[1]
          this.undoredo_counter = this.undoredo_counter + 1
          // remember drawing_mode
          const draw_mode = this.drawing_mode
          this.drawing_mode = 100
          if (not_in_cage) /* Draw a 1x1 Cage */ {
            const segments = this.cage_for_selection(this.cageselection)
            for (let i = 0; i < 2; i++) {
              for (let j = 0; j < segments[i].length; j++) {
                if (this[this.mode.qa][array][segments[i][j]] !== line_style) {
                  this.re_line(array, segments[i][j], line_style, this.undoredo_counter)
                }
              }
            }
          } else {
            let need_erase = true
            const segments = this.cage_for_selection(found_cage)
            for (let i = 0; i < segments[0].length; i++) /* Try to restyle the cage */ {
              if (this[this.mode.qa][array][segments[0][i]] !== line_style) {
                this.re_line(array, segments[0][i], line_style, this.undoredo_counter)
                need_erase = false
              }
            }

            if (need_erase) /* Same style */ {
              let perimeter = []
              let outside = []
              for (let i = 0; i < found_cage.length; i++) {
                const cell = found_cage[i]
                for (let j = 0; j < this.point[cell].adjacent.length; j++) {
                  if (found_cage.indexOf(this.point[cell].adjacent[j]) === -1) {
                    perimeter.push(cell)
                    outside.push(this.point[cell].adjacent[j])
                  }
                }
              }
              perimeter = [...new Set(perimeter)]
              outside = [...new Set(outside)]

              const sub_cages = perimeter.map((x) => this.flood_cage(x, [], true, array)).map((x) => x[0] ? [] : x[1])
              const sup_cages = outside.map((x) => this.flood_cage(x, this.get_cage_context(x, array)[1], this.get_cage_context(x, array)[0], array)).map((x) => x[0] ? [] : x[1])

              let sub_result = new Set([])
              const has_been_filled = false
              let sup_result = new Set([])
              for (let i = 0; i < sub_cages.length; i++) {
                const cage = sub_cages[i]
                if (cage.length < found_cage.length) {
                  const cage_segments = this.cage_for_selection(cage)
                  sub_result = sub_result.union(new Set(cage_segments[0].concat(cage_segments[1])))
                }
              }
              for (let i = 0; i < sup_cages.length; i++) {
                const cage = sup_cages[i]
                if (cage.length > 0) {
                  const cage_segments = this.cage_for_selection(cage)
                  const segments_as_set = new Set(cage_segments[0].concat(cage_segments[1]))
                  if (!has_been_filled) {
                    sup_result = segments_as_set
                  } else {
                    sup_result = sup_result.intersection(segments_as_set)
                  }
                }
              }
              // When removing a cage, we want to make sure that other cages do not become invalid as a result. By taking
              // The intersection of all supercages and the union of all subcages, we ensure that this is the case
              const exclude = sub_result.union(sup_result)
              for (let i = 0; i < 2; i++) {
                for (let j = 0; j < segments[i].length; j++) {
                  if (this[this.mode.qa][array][segments[i][j]] !== [] && !exclude.has(segments[i][j])) {
                    this.re_line(array, segments[i][j], this[this.mode.qa][array][segments[i][j]], this.undoredo_counter)
                  }
                }
              }
            } else {
              for (let i = 0; i < segments[1].length; i++) {
                if (this[this.mode.qa][array][segments[1][i]] !== line_style) {
                  this.re_line(array, segments[1][i], line_style, this.undoredo_counter)
                }
              }
            }
            this.drawing_mode = draw_mode
          }
        }
        // reset variables
        this.cageselection = []
        this.selection = []

        // Draw up cages
        this.redraw()
      } else if (this.mouse_mode === 'out') {
        // reset variables
        this.selection = []

        this.drawing = false
      }
    } else if (submode === '2') /* Free */ {
      if (this.mouse_mode === 'down_left') {
        this.drawing = true
        this.drawing_mode = 100
        this.last = num
      } else if (this.mouse_mode === 'move') {
        this.re_linecage(num)
        this.last = num
      } else if (this.mouse_mode === 'up') {
        this.drawing = false
        this.last = -1
      } else if (this.mouse_mode === 'out') {
        this.drawing = false
        this.last = -1
      }
    }
  }

  // Return the cage segments given a selection
  cage_for_selection (selection) {
    let key
    const output = [[], []]
    let cage_vertices = []
    let cage_edges = []
    const inside_vertices = []
    for (let i = 0; i < selection.length; i++) {
      cage_edges = cage_edges.concat(this.point[selection[i]].neighbor)
      cage_vertices = cage_vertices.concat(this.point[selection[i]].surround)
    }
    cage_edges = [...new Set(cage_edges)]
    cage_vertices = [...new Set(cage_vertices)]

    for (let i = 0; i < cage_vertices.length; i++) /* check what are the vertices that are fully contained in the cage */ {
      if (this.point[cage_vertices[i]].neighbor.filter(val => selection.includes(val)).length == this.point[cage_vertices[i]].edge_to_vertex.length) {
        inside_vertices.push(cage_vertices[i])
      }
    }

    for (let i = 0; i < cage_edges.length; i++) {
      const edge = this.point[cage_edges[i]]
      const cell_0_in = selection.includes(edge.neighbor[0])
      const cell_1_in = selection.includes(edge.neighbor[1])
      if (cell_0_in !== cell_1_in) {
        const p0 = this.corner_table[cell_0_in ? edge.neighbor[0] : edge.neighbor[1]][edge.edge_to_vertex[0]]
        const p1 = this.corner_table[cell_0_in ? edge.neighbor[0] : edge.neighbor[1]][edge.edge_to_vertex[1]]
        key = (Math.min(p0, p1).toString() + ',' + Math.max(p0, p1).toString())
        output[0].push(key)
      } else if (cell_0_in && cell_1_in) {
        for (let j = 0; j < 2; j++) {
          if (!inside_vertices.includes(edge.edge_to_vertex[j])) {
            const p0 = this.corner_table[edge.neighbor[0]][edge.edge_to_vertex[j]]
            const p1 = this.corner_table[edge.neighbor[1]][edge.edge_to_vertex[j]]
            key = (Math.min(p0, p1).toString() + ',' + Math.max(p0, p1).toString())
            output[1].push(key)
          }
        }
      }
    }

    return output
  }

  // From a given cell and context, returns [not_in_cage, cage], where not_in_cage is a boolean
  // That is true if the cell is not in a cage, and cage is the array of all cells of the found
  // Cage otherwise
  flood_cage (cell, context, full, array) {
    const found_cage = []
    const cage_queue = [cell]
    let not_in_cage = false
    while (cage_queue.length > 0) {
      const cell = cage_queue.shift()
      found_cage.push(cell)
      if (this.cell_outside(cell) || !this.corner_table[cell]) {
        not_in_cage = true
        break
      }
      if (this.point[cell].neighbor) {
        for (let i = 0; i < this.point[cell].neighbor.length; i++) {
          const edge = this.point[cell].neighbor[i]
          const p0 = this.corner_table[cell][this.point[edge].edge_to_vertex[0]]
          const p1 = this.corner_table[cell][this.point[edge].edge_to_vertex[1]]
          const inner_cage_edge = (Math.min(p0, p1).toString() + ',' + Math.max(p0, p1).toString())
          if (!this[this.mode.qa][array][inner_cage_edge]) {
            if (this.point[edge].neighbor.length === 2) {
              const outer_cell = this.point[edge].neighbor[0] == cell ? this.point[edge].neighbor[1] : this.point[edge].neighbor[0]
              if ((full || context.indexOf(outer_cell) !== -1)) {
                if (cage_queue.indexOf(outer_cell) === -1 && found_cage.indexOf(outer_cell) === -1) {
                  cage_queue.push(outer_cell)
                }
              } else {
                not_in_cage = true
                break
              }
            } else {
              not_in_cage = true
              break
            }
          }
        }
      }
    }
    const output = [not_in_cage, found_cage]
    return output
  }

  get_cage_context (cell, array) {
    // Find the "context" of the cell. That is, the smallest region that is fully defined
    // by cage segments on the outside of it. As an example:
    // AAAA
    // A-xA
    // A-AA
    // AAA-
    // If A is a cage, the context of x is the two - cells fully surrounded by As, plus x
    let full = false
    let context = []
    const flood_queue = []
    const outsides = []
    flood_queue.push(cell)
    while (flood_queue.length > 0) {
      const cell = flood_queue.shift()
      context.push(cell)
      if (this.cell_outside(cell)) {
        full = true
        break
      }
      if (this.point[cell]) {
        for (let i = 0; i < this.point[cell].neighbor.length; i++) {
          const edge = this.point[cell].neighbor[i]
          if (this.point[edge].neighbor.length === 1) /* Reached the outside */{
            full = true
            break
          } else {
            const outer_cell = this.point[edge].neighbor[0] == cell ? this.point[edge].neighbor[1] : this.point[edge].neighbor[0]
            if (flood_queue.indexOf(outer_cell) === -1 && context.indexOf(outer_cell) === -1) {
              if (!this.corner_table[outer_cell]) {
                full = true
                break
              }
              const p0 = this.corner_table[outer_cell][this.point[edge].edge_to_vertex[0]]
              const p1 = this.corner_table[outer_cell][this.point[edge].edge_to_vertex[1]]
              const outer_cage_edge = (Math.min(p0, p1).toString() + ',' + Math.max(p0, p1).toString())
              if (!this[this.mode.qa][array][outer_cage_edge]) {
                this.remove_from_array(outsides, outer_cell)
                flood_queue.push(outer_cell)
              } else {
                outsides.push(outer_cell)
              }
            }
          }
        }
        if (full) {
          break
        }
      }
    }
    if (!full) {
      // The context should not contain any holes. For every cell in outsides, we check if we can reach
      // the outside of the grid. If we cannot, we add the hole defined by that cell to the context
      while (outsides.length > 0) {
        const temp_queue = [outsides.shift()]
        const temp_area = []
        let reached_outside = false
        while (temp_queue.length > 0) {
          const cell = temp_queue.shift()
          temp_area.push(cell)
          if (this.cell_outside(cell) || !this.corner_table[cell]) {
            reached_outside = true
            break
          }
          if (this.point[cell].neighbor) {
            for (let i = 0; i < this.point[cell].neighbor.length; i++) {
              const edge = this.point[cell].neighbor[i]
              if (this.point[edge].neighbor.length === 1) /* Reached the outside */{
                reached_outside = true
                break
              } else {
                const outer_cell = this.point[edge].neighbor[0] == cell ? this.point[edge].neighbor[1] : this.point[edge].neighbor[0]
                if (context.indexOf(outer_cell) === -1) {
                  if (temp_queue.indexOf(outer_cell) === -1 && temp_area.indexOf(outer_cell) === -1) {
                    temp_queue.push(outer_cell)
                  }
                  this.remove_from_array(outsides, outer_cell)
                }
              }
            }
            if (reached_outside) {
              break
            }
          }
        }
        if (!reached_outside) {
          context = context.concat(temp_area)
        }
      }
    }
    const output = [full, context]
    return output
  }

  // Returns true if a cell is partly outside
  cell_outside (cell) {
    if (!cell) {
      return true
    }
    for (let i = 0; i < this.point[cell].surround.length; i++) {
      if (!this.between_points({ x: -1, y: -1 }, {
        x: this.canvasx + 1,
        y: this.canvasy + 1
      }, this.point[this.point[cell].surround[i]])) {
        return true
      }
    }
    return false
  }

  re_linecage (num) {
    if (this.drawing && this.last != num) {
      const line_style = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1]
      let array
      if (this.point[num].adjacent.indexOf(parseInt(this.last)) != -1) { // If they are adjacent
        array = 'cage'
        const key = (Math.min(num, this.last)).toString() + ',' + (Math.max(num, this.last)).toString()
        this.re_line(array, key, line_style)
      }
      this.redraw()
    }
  }

  /// ///////////////////////
  // special
  /// ///////////////////////

  mouse_special (x, y, num) {
    if (this.mouse_mode === 'down_left') {
      if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === 'polygon') {
        this.re_polygondown(num)
      } else if (this.types[0].indexOf(this.point[num].type) !== -1) {
        this.re_specialdown(num, this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0])
      }
    } else if (this.mouse_mode === 'move') {
      if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === 'polygon') {
        this.re_polygonmove(num)
      } else if (this.drawing && this.types[0].indexOf(this.point[num].type) !== -1 && num != this.last) {
        this.re_special(num, this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0])
      }
    } else if (this.mouse_mode === 'up') {
      if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] != 'polygon') {
        if (this.point[num].use === 1) {
          if (this.types[0].indexOf(this.point[num].type) !== -1) {
            this.re_specialup(num, this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0])
          }
        }
        this.re_specialend(this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0])
        this.drawing = false
        this.last = -1
        this.redraw()
      }
    } else if (this.mouse_mode === 'out') {
      this.re_specialup(this.last, this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0])
      this.re_specialend(this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0])
      this.drawing = false
      this.last = -1
      this.redraw()
    }
  }

  // caneff: a press on the tip or bulb of a thermometer of 2+ cells picks it up; the drag edits that one from that end, as one
  // undo step. A bulb press that never moves is a click, which clears it on release. A bulb wins over another thermometer's tip.
  re_specialpickup (num, arr) {
    if (arr !== 'thermo' && arr !== 'nobulbthermo') {
      return null
    }
    const list = this[this.mode.qa][arr]
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i] && list[i].length >= 2 && list[i][0] === num) {
        return { index: i, bulb: true }
      }
    }
    if (list.some((cells) => cells && cells[0] === num)) {
      return null
    }
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i] && list[i].length >= 2 && list[i].slice(-1)[0] === num) {
        return { index: i, bulb: false }
      }
    }
    return null
  }

  re_specialend (arr) {
    const edit = this.special_edit
    this.special_edit = null
    if (!edit || edit.pending) {
      return
    }
    const qa = this.mode.qa
    if (JSON.stringify(this[qa][arr][edit.index]) === edit.before) { // nothing changed: no undo step
      this[qa].command_undo.pop()
      this[qa + '_col'].command_undo.pop()
    } else {
      this.record_replay(arr, edit.index)
    }
  }

  // caneff: records the step, then copies the picked thermometer's list so no history entry shares it. A bulb press waits for
  // its first move: until then it is a click.
  re_specialcopy (arr) {
    const edit = this.special_edit
    this.record(arr, edit.index)
    this[this.mode.qa][arr][edit.index] = this[this.mode.qa][arr][edit.index].slice()
    edit.before = JSON.stringify(this[this.mode.qa][arr][edit.index])
    edit.pending = false
  }

  re_specialdown (num, arr) {
    this.special_edit = null
    const pickup = this.re_specialpickup(num, arr)
    if (pickup) {
      this.special_edit = { index: pickup.index, bulb: pickup.bulb, pending: pickup.bulb }
      if (!pickup.bulb) {
        this.re_specialcopy(arr)
      }
      this.drawing = true
      this.last = num
      return
    }
    this.editEntry(arr, -1, 0, () => {
      this[this.mode.qa][arr].push([num])
    })
    this.drawing = true
    this.last = num
  }

  re_special (num, arr) {
    const picked = this.special_edit // caneff: a picked-up thermometer keeps its colour and at least 2 cells
    const adjacent = this.point[num].adjacent.indexOf(parseInt(this.last)) != -1 || this.point[num].adjacent_dia.indexOf(parseInt(this.last)) != -1
    if (picked && picked.pending && adjacent) {
      this.re_specialcopy(arr)
    }
    const cells = picked ? this[this.mode.qa][arr][picked.index] : this[this.mode.qa][arr].slice(-1)[0]
    if (adjacent) { // If they are adjacent
      if (picked && picked.bulb) {
        if (cells[1] === num) {
          if (cells.length <= 2) {
            return
          }
          cells.shift()
        } else {
          cells.unshift(num)
        }
      } else if (cells.slice(-2)[0] === num) {
        if (picked && cells.length <= 2) {
          return
        }
        cells.pop()
      } else {
        cells.push(num)
      }
      this.last = num
    }
    if (!picked && cells && cells.length > 1) {
      if (this.custom_colors_on) {
        const cc = this.get_customcolor()
        const cc_idx = this[this.mode.qa][arr].length - 1
        if (!cc || tinycolor.equals(cc, CustomColor.default_special_style_color(arr))) {
          delete this[this.mode.qa + '_col'][arr][cc_idx]
        } else {
          this[this.mode.qa + '_col'][arr][cc_idx] = cc
        }
      }
    }
    this.redraw()
  }

  re_specialup (num, arr) {
    if (this.special_edit && this.special_edit.pending) { // caneff: a bulb press that never moved is a click, so the plain press path clears it
      this.special_edit = null
      this.editEntry(arr, -1, 0, () => {
        this[this.mode.qa][arr].push([this.last])
      })
    }
    if (this.special_edit) {
      return
    }
    if (this[this.mode.qa][arr].slice(-1)[0] && this[this.mode.qa][arr].slice(-1)[0].length === 1) {
      //* ********SPECIAL CASE of EMPTY STARTS HERE***************
      // If the mouse was released back on the starting cell, basically no thermo then remove the custom color entry as well.
      // This accounts for the case when user dragged the thermo but came back to starting point.
      if (this.custom_colors_on && this[this.mode.qa + '_col'][arr][this[this.mode.qa][arr].length - 1]) {
        this[this.mode.qa + '_col'][arr].pop()
      }
      if (this.mode.qa === 'pu_q') {
        this.pu_q.command_undo.pop()
        this.pu_q_col.command_undo.pop()
      } else if (this.mode.qa === 'pu_a') {
        this.pu_a.command_undo.pop()
        this.pu_a_col.command_undo.pop()
      }
      //* ********SPECIAL CASE of EMPTY ENDS HERE***************
      this[this.mode.qa][arr].pop()
      if (this.from_finger && num !== this.last) return // caneff: a finger that left its cell and drew nothing clears nothing
      for (let i = this[this.mode.qa][arr].length - 1; i >= 0; i--) {
        if (this[this.mode.qa][arr][i] && this[this.mode.qa][arr][i][0] === num) {
          this.editEntry(arr, i, 0, () => {
            this[this.mode.qa][arr][i] = []
            if (this.custom_colors_on) {
              this[this.mode.qa + '_col'][arr][i] = []
            }
          })
          break
        }
      }
    }
  }

  re_polygonmove (num) {
    const arr = 'polygon'
    this.freelinecircle_g[1] = num
    if (this.drawing) {
      this[this.mode.qa][arr].slice(-1)[0][this[this.mode.qa][arr].slice(-1)[0].length - 1] = num
      if (this.custom_colors_on) {
        const cc = this.get_customcolor()
        const cc_idx = this[this.mode.qa][arr].length - 1
        if (!cc || tinycolor.equals(cc, CustomColor.default_special_style_color(arr))) {
          delete this[this.mode.qa + '_col'][arr][cc_idx]
        } else {
          this[this.mode.qa + '_col'][arr][cc_idx] = cc
        }
      }
    }
    this.redraw()
  }

  re_polygondown (num) {
    const arr = 'polygon'
    if (!this.drawing) {
      this.drawing = true
      this.editEntry(arr, -1, 0, () => {
        this[this.mode.qa][arr].push([num, num])
      })
    } else if (this.drawing) {
      if (num != this[this.mode.qa][arr].slice(-1)[0][0] && num != this[this.mode.qa][arr].slice(-1)[0][this[this.mode.qa][arr].slice(-1)[0].length - 2]) {
        this[this.mode.qa][arr].slice(-1)[0].push(num)
      } else {
        this[this.mode.qa][arr].slice(-1)[0].pop()
        this.drawing = false
      }
    }
    this.trailing_polygon = this.from_finger ? null : this[this.mode.qa][arr].at(-1) // caneff: a finger has no trailing vertex
    this.redraw()
  }

  /// ///////////////////////
  // board
  /// ///////////////////////

  mouse_board (x, y, num) {
    if (this.mouse_mode === 'down_left') {
      this.drawing = true
      this.re_board(num)
    } else if (this.mouse_mode === 'move') {
      this.re_boardmove(num)
      this.last = num
    } else if (this.mouse_mode === 'up') {
      this.drawing = false
      this.last = -1
    } else if (this.mouse_mode === 'out') {
      this.drawing = false
      this.last = -1
    }
  }

  re_board (num) {
    const index = this.centerlist.indexOf(num)
    if (index === -1) {
      this.centerlist.push(num)
      this.drawing_mode = 1
    } else {
      const status = this.check_last_cell()
      if (!status) {
        this.centerlist.splice(index, 1)
        this.drawing_mode = 0
      } else {
        this.drawing = false
        this.last = -1
      }
    }
    this.make_frameline()
    this.redraw()
  }

  check_last_cell () {
    if (this.centerlist.length == 1) {
      infoMsg('Box mode cannot take out the last cell.') // caneff: Penpa+'s message names controls the Setter page has not (#953)
      return true
    } else {
      return false
    }
  }

  re_boardmove (num) {
    if (this.drawing && this.last != num) {
      const index = this.centerlist.indexOf(num)
      if (this.drawing_mode === 1 && index === -1) {
        this.centerlist.push(num)
      } else if (this.drawing_mode === 0 && index != -1) {
        const status = this.check_last_cell()
        if (!status) {
          this.centerlist.splice(index, 1)
        }
      }
      this.make_frameline()
      this.redraw()
    }
  }

  /// ///////////////////////
  // move
  /// ///////////////////////

  mouse_move (x, y, num) {
    if (this.mouse_mode === 'down_left') {
      this.re_movedown(num)
    } else if (this.mouse_mode === 'move') {
      if (this.drawing) {
        this.re_movemove(num) // redraws if the item moved
      }
    } else if (this.mouse_mode === 'up') {
      if (this.last != -1) {
        this.editEntry('move', [this.start_point, this.last], 0, () => {}) // caneff: before start_point is emptied (#1065); not `num`, which may be occupied (#1267)
        this.drawing = false
        this.start_point = {}
        this.last = -1
        this.redraw() // the record changes what Undo and Redo offer
      }
    } else if (this.mouse_mode === 'out') {
      if (this.drawing) {
        this.editEntry('move', [this.start_point, this.last], 0, () => {}) // caneff: the item stayed at the last cell on the board (#1065)
        this.drawing = false
        this.start_point = {}
        this.last = -1
        this.redraw()
      }
    }
  }

  re_movedown (num) {
    let array_list = {}
    if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === '1') {
      array_list = ['number', 'symbol']
    } else if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === '2') {
      array_list = ['number']
    } else if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === '3') {
      array_list = ['symbol']
    }

    for (const array of array_list) {
      if (this[this.mode.qa][array][num]) {
        this.drawing = true
        this.start_point[array] = num
        this.last = num
        this.cursol = num
      }
    }
  }

  re_movemove (num) {
    let array_list
    let flag = 1

    this.cursol = num

    if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === '1') {
      array_list = ['number', 'symbol']
    } else if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === '2') {
      array_list = ['number']
    } else if (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === '3') {
      array_list = ['symbol']
    }
    for (var array in this.start_point) {
      if (this[this.mode.qa][array][num]) {
        flag = 0
      }
    }
    if (flag === 1) {
      for (var array of array_list) {
        if (!this.start_point[array] && this[this.mode.qa][array][this.cursol]) {
          this.start_point[array] = this.cursol
        }
      }
      for (var array in this.start_point) {
        if (this[this.mode.qa][array][this.last]) {
          this[this.mode.qa][array][this.cursol] = this[this.mode.qa][array][this.last]
          delete this[this.mode.qa][array][this.last]
          // caneff: the colour goes with its item (#1065)
          const colours = this[this.mode.qa + '_col'][array]
          if (colours?.[this.last] === undefined) { delete colours?.[this.cursol] } else {
            colours[this.cursol] = colours[this.last]
            delete colours[this.last]
          }
        }
      }
      this.last = this.cursol
      this.redraw()
    }
  }

  /// ///////////////////////
  // combi nation
  /// ///////////////////////

  mouse_combi (x, y, num) {
    if (this.from_finger && this.finger_combi(x, y, num)) return // caneff: the chosen mark, or a line's start and end; with Combo, the tool's next mark
    if (PEN_STYLES[this.mode[this.mode.qa].combi[0]]) {
      this.mouse_pen(x, y, num) // caneff: the pen tools (#1277)
      return
    }
    switch (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0]) {
      case 'linex':
      case 'edgex':
      case 'linedir':
        if (this.mouse_click === 2 || this.ondown_key === 'touchstart') {
          num = this.tapped ?? (this.from_finger ? num : this.coord_p_edgex(x, y, 0.3))
        } else {
          num = this.coord_p_edgex(x, y, 0.01)
        }
        break
      case 'edgexoi':
      case 'tents':
        if (this.mouse_click === 2 || this.ondown_key === 'touchstart') {
          num = this.tapped ?? (this.from_finger ? num : this.coord_p_edgex(x, y, 0.3))
        } else {
          num = this.coord_p_edgex(x, y, 0.01)
        }
        break
    }
    if (this.mouse_mode === 'down_left') {
      switch (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0]) {
        case 'blpo':
          this.re_combi_blpo(num)
          break
        case 'blwh':
          this.re_combi_blwh(num)
          break
        case 'shaka':
          this.re_combi_shaka(x, y, num)
          break
        case 'linex':
          if (this.ondown_key === 'touchstart') {
            this.re_combi_cross_downright(num)
          } else {
            this.re_combi_linex(num)
          }
          break
        case 'linedir':
          if (this.ondown_key === 'touchstart') {
            this.re_combi_linedir_downright(x, y, num)
          } else {
            this.re_combi_linedir(num)
          }
          break
        case 'lineox':
          this.re_combi_lineox(num)
          break
        case 'edgex':
          if (this.ondown_key === 'touchstart') {
            this.re_combi_cross_downright(num, 'lineE')
          } else {
            this.re_combi_edgex(num)
          }
          break
        case 'edgexoi':
          if (this.ondown_key === 'touchstart') {
            this.re_combi_cross_downright(num, 'lineE')
          } else {
            this.re_combi_edgexoi(num)
          }
          break
        case 'yajilin':
          this.re_combi_yajilin(num)
          break
        case 'hashi':
          this.re_combi_hashi(num)
          break
        case 'rassisillai':
          this.re_combi_rassisillai(num)
          break
        case 'edgesub':
          this.re_combi_edgesub(num)
          break
        case 'battleship':
          this.re_combi_battleship(x, y, num)
          break
        case 'star':
          if (this.ondown_key === 'mousedown') { // do only star when on laptop
            this.re_combi_star_reduced(num)
          } else {
            if (this.tapped !== null) {
              num = this.tapped
            } else if (this.starbattle_dots === STAR_DOTS_DISABLED) {
              num = this.coord_p_edgex_star(x, y, 0)
            } else if (this.starbattle_dots === STAR_DOTS_LOW) {
              num = this.coord_p_edgex_star(x, y, 0.2)
            }
            this.re_combi_star(num) // Behave as normal when ipad and phone
          }
          break
        case 'tents':
          if (this.ondown_key === 'touchstart') {
            this.re_combi_cross_downright(num)
          } else {
            this.re_combi_tents(num)
          }
          break
        case 'magnets':
          this.re_combi_magnets(num)
          break
        case 'mines':
          if (this.ondown_key === 'mousedown') { // do only mine when on laptop
            this.re_combi_mines_reduced(num)
          } else {
            this.re_combi_mines(num) // Behave as normal when ipad and phone
          }
          break
        case 'doublemines':
          if (this.ondown_key === 'mousedown') { // do only mine when on laptop
            this.re_combi_doublemines_reduced(num)
          } else {
            this.re_combi_doublemines(num) // Behave as normal when ipad and phone
          }
          break
        case 'akari':
          this.re_combi_akari(num)
          break
        case 'arrowS':
          this.re_combi_arrowS(x, y, num)
          break
        case 'numfl':
          this.re_combi_numfl(x, y, num)
          break
        case 'alfl':
          this.re_combi_alfl(x, y, num)
          break
      }
    } else if (this.mouse_mode === 'down_right') {
      switch (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0]) {
        case 'blpo':
          this.re_combi_blpo_downright(num)
          break
        case 'blwh':
          this.re_combi_blwh_downright(num)
          break
        case 'linex':
          this.re_combi_cross_downright(num)
          break
        case 'linedir':
          this.re_combi_linedir_downright(x, y, num)
          break
        case 'lineox':
          this.re_combi_lineox(num)
          break
        case 'edgex':
        case 'edgexoi':
          this.re_combi_cross_downright(num, 'lineE')
          break
        case 'tents':
          this.re_combi_cross_downright(num)
          break
        case 'yajilin':
          this.re_combi_yajilin_downright(num)
          break
        case 'hashi':
          this.re_combi_hashi(num)
          break
        case 'rassisillai':
          this.re_combi_rassisillai_downright(num)
          break
        case 'akari':
          this.re_combi_akari_downright(num)
          break
        case 'star':
          if (this.starbattle_dots === STAR_DOTS_DISABLED) {
            num = this.coord_p_edgex_star(x, y, 0)
          } else if (this.starbattle_dots === STAR_DOTS_LOW) {
            num = this.coord_p_edgex_star(x, y, 0.2)
          }
          this.re_combi_star_downright(num)
          break
        case 'magnets':
          this.re_combi_magnets_downright(num)
          break
        case 'mines':
        case 'doublemines':
          this.re_combi_mines_downright(num)
          break
        case 'battleship':
          this.re_combi_battleship_downright(num)
          break
      }
    } else if (this.mouse_mode === 'move') {
      switch (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0]) {
        case 'blpo':
          this.re_combi_blpo_move(num)
          break
        case 'blwh':
          this.re_combi_blwh_move(num)
          break
        case 'shaka':
          this.re_combi_shaka_move(x, y, num)
          break
        case 'linex':
          this.re_combi_linex_move(num)
          break
        case 'linedir':
          this.re_combi_linedir_move(x, y, num)
          break
        case 'lineox':
          this.re_combi_lineox_move(num)
          break
        case 'edgex':
          this.re_combi_edgex_move(num)
          break
        case 'edgexoi':
          this.re_combi_edgexoi_move(num)
          break
        case 'yajilin':
          this.re_combi_yajilin_move(num)
          break
        case 'hashi':
          this.re_combi_hashi_move(num)
          break
        case 'rassisillai':
          this.re_combi_rassisillai_move(num)
          break
        case 'edgesub':
          this.re_combi_edgesub_move(num)
          break
        case 'battleship':
          this.re_combi_battleship_move(x, y, num)
          break
        case 'star':
          this.re_combi_star_move(num)
          break
        case 'tents':
          this.re_combi_tents_move(num)
          break
        case 'mines':
        case 'doublemines':
          this.re_combi_mines_move(num)
          break
        case 'akari':
          this.re_combi_akari_move(num)
          break
        case 'arrowS':
          this.re_combi_arrowS_move(x, y, num)
          break
        case 'numfl':
          this.re_combi_numfl_move(x, y, num)
          break
        case 'alfl':
          this.re_combi_alfl_move(x, y, num)
          break
      }
    } else if (this.mouse_mode === 'up') {
      switch (this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0]) {
        case 'blpo':
        case 'blwh':
        case 'linex':
        case 'star':
        case 'mines':
        case 'doublemines':
        case 'magnets':
          this.drawing_mode = -1
          break
        case 'linedir':
          this.re_combi_linedir_up(x, y, num)
          break
        case 'edgesub':
          this.drawing_mode = -1
          this.drawing_move = -1
          this.last = -1
          break
        case 'lineox':
          this.re_combi_lineox_up(num)
          break
        case 'edgex':
          this.re_combi_edgex_up(num)
          break
        case 'edgexoi':
          this.re_combi_edgexoi_up(num)
          break
        case 'yajilin':
          if (this.ondown_key === 'mousedown') {
            this.re_combi_yajilin_up_reduced(num) // moved the dot to right click
          } else {
            this.re_combi_yajilin_up(num) // on ipad/mobile behave as usual
          }
          break
        case 'hashi':
          this.re_combi_hashi_up(num)
          break
        case 'rassisillai':
          if (this.ondown_key === 'mousedown') {
            this.re_combi_rassisillai_up_reduced(num) // moved the dot to right click
          } else {
            this.re_combi_rassisillai_up(num) // on ipad/mobile behave as usual
          }
          break
        case 'tents':
          this.re_combi_tents_up(num)
          break
        case 'akari':
          if (this.ondown_key === 'mousedown') {
            this.re_combi_akari_up_reduced(num) // moved the dot to right click
          } else {
            this.re_combi_akari_up(num) // on ipad/mobile behave as usual
          }
          break
        case 'shaka':
          this.re_combi_shaka_up(num)
          break
        case 'arrowS':
          this.re_combi_arrowS_up(num)
          break
        case 'battleship':
          this.re_combi_battleship_up(x, y, num)
          break
        case 'numfl':
          this.re_combi_numfl_up(num)
          break
        case 'alfl':
          this.re_combi_alfl_up(num)
          break
      }
    } else if (this.mouse_mode === 'out') {
      this.drawing = false
      this.drawing_mode = -1
      this.last = -1
    }
  }

  // caneff: the pen tools (#1277). `first` is the place pressed, `last` the cell a line has reached, and `drawing_mode` is UNDRAWN
  // until the first segment makes it 1, drawing, or 0, erasing. `pen_sweep` is the right button's: where it was pressed, where it was
  // last seen, the place pressed, and whether it has gone far enough to be a drag.
  mouse_pen (x, y, num) {
    const [cells] = this.types
    const undo = this[this.mode.qa].command_undo.__a
    const recorded = undo.length
    if (this.mouse_mode === 'down_left') {
      this.pen_sweep = null
      this.first = this.tapped ?? this.pen_place(x, y)
      this.last = this.nearest_on_grid(x, y, cells)
      this.drawing_mode = UNDRAWN
    } else if (this.mouse_mode === 'down_right') {
      this.drawing_mode = -1
      const place = this.pen_place(x, y)
      this.pen_sweep = { from: [x, y], at: [x, y], place, is_drag: false }
      if (!this.pen_mark_at(place)) {
        this.pen_erase_line(x, y)
      } else if (!this.pen_has_arrowhead(place)) {
        // An arrowhead waits for the release: a drag from it takes its line, which is an arrow line only while it is there.
        this.pen_set(place)
      }
    } else if (this.mouse_mode === 'move') {
      if (this.pen_sweep) {
        this.pen_sweep_to(x, y)
      } else if (this.drawing_mode !== -1 && num !== this.last && cells.includes(this.point[num].type)) {
        const { adjacent, adjacent_dia } = this.point[num]
        // A diagonal arrowhead would sit on a corner, where corner marks go.
        if (adjacent.includes(this.last) || (!this.pen_draws_arrows() && adjacent_dia.includes(this.last))) {
          this.pen_segment(num)
        }
        this.last = num
      }
    } else {
      // A press that drew nothing and ends where it began is a click.
      if (this.mouse_mode === 'up' && this.drawing_mode === UNDRAWN && (this.tapped ?? this.pen_place(x, y)) === this.first) {
        this.pen_click(this.first)
      }
      if (this.mouse_mode === 'up' && this.pen_sweep && !this.pen_sweep.is_drag && this.pen_has_arrowhead(this.pen_sweep.place)) {
        this.pen_set(this.pen_sweep.place)
      }
      this.pen_sweep = null
      this.drawing_mode = -1
      this.first = -1
      this.last = -1
    }
    // A hover, and a move that changes nothing, leave the board drawn as it is.
    if (this.mouse_mode !== 'move' || undo.length !== recorded) {
      this.redraw()
    }
  }

  pen_place (x, y) {
    const [cells, corners, edges] = this.types
    const within = (types, reach) => {
      const num = this.nearest_on_grid(x, y, types)
      return num !== -1 && Math.hypot(this.point[num].x - x, this.point[num].y - y) <= reach * this.size ? num : null
    }
    return within(corners, PEN_CORNER_REACH) ?? within(edges, PEN_EDGE_REACH) ?? this.nearest_on_grid(x, y, cells)
  }

  pen_marks (place) {
    const [cells, corners] = this.types
    const { type } = this.point[place]
    // Type 2 is an edge between cells one above the other.
    return PEN_MARKS[cells.includes(type) ? 'cell' : corners.includes(type) ? 'corner' : type === 2 ? 'rowEdge' : 'columnEdge']
  }

  pen_draws_arrows () {
    return this.mode[this.mode.qa].combi[0] === PEN_ARROWS
  }

  // The edge an arrow segment's arrowhead is on; undefined for a diagonal, which has none.
  pen_edge (key) {
    return this.re_combi_linedir_edge_between(...key.split(',').map(Number))
  }

  // An × may lie on the same edge, put there by another tool.
  pen_has_arrowhead (place) {
    return place !== undefined && this.pen_marks(place).some((mark) => mark.mark === 'arrowhead' && this.holds_finger_mark(place, mark))
  }

  pen_take_arrowhead (edge) {
    if (this.pen_has_arrowhead(edge)) {
      this.remove_value('symbol', edge, true)
    }
  }

  pen_mark_at (place) {
    return this.pen_marks(place).find((mark) => this.holds_finger_mark(place, mark))
  }

  // Whether a given, or a mark another tool made, keeps the pen from marking the place.
  pen_is_taken (place) {
    const given = this.mode.qa === 'pu_a' && (this.pu_q.symbol[place] || this.pu_q.line[place] === HELPER_CROSS)
    const own = (feature) => this.pen_marks(place).some((mark) => mark.feature === feature && this.holds_finger_mark(place, mark))
    const foreign = ['symbol', 'line'].some((feature) => this[this.mode.qa][feature][place] && !own(feature))
    return Boolean(given || foreign)
  }

  pen_set (place, mark) {
    const held = this.pen_mark_at(place)
    this.undoredo_counter++
    if (held) {
      this.remove_value(held.feature, place, true)
    }
    if (mark) {
      this.set_value(mark.feature, place, structuredClone(mark.value), null)
    }
  }

  pen_click (place) {
    if (!this.pen_is_taken(place)) {
      const marks = this.pen_marks(place)
      const held = this.pen_mark_at(place)
      const next = marks[marks.indexOf(held) + 1]
      const steps_onto = this.pen_draws_arrows() || held?.mark === 'arrowhead' || next?.mark !== 'arrowhead'
      this.pen_set(place, steps_onto ? next : undefined)
    }
  }

  // A finger's tap with a mark chosen: the mark on, or off where it already is.
  pen_toggle (place, is_chosen) {
    const mark = this.pen_marks(place).find(is_chosen)
    if (mark && !this.pen_is_taken(place)) {
      this.pen_set(place, this.pen_mark_at(place) === mark ? undefined : mark)
      this.redraw()
    }
  }

  // From the cell the line has reached to `num`.
  pen_segment (num) {
    const key = [this.last, num].sort((a, b) => a - b).join()
    if (this.mode.qa === 'pu_a' && this.pu_q.line[key]) return // a given
    const style = this.mode[this.mode.qa].combi[1]
    const held = this[this.mode.qa].line[key]
    const arrows = this.pen_draws_arrows()
    const edge = this.pen_edge(key)
    const own_kind = arrows ? 'arrows' : this.pen_style_kind(style)
    // A given mark keeps the arrowhead off its edge, so there Pen arrows' own segment is a solid one.
    const bare = arrows && this.pen_is_taken(edge) && this.pen_style_kind(held) === 'solid'
    const is_own = held !== undefined && (bare || this.pen_line_kind(key) === own_kind)
    if (this.drawing_mode === UNDRAWN) {
      this.drawing_mode = is_own ? 0 : 1
    }
    if (this.drawing_mode === 0 && is_own) {
      this.pen_erase_segment(key)
    } else if (this.drawing_mode === 1) {
      if (!is_own) {
        this.editEntry('line', key, 0, () => this.drawLine('line', key, style))
      }
      if (arrows) {
        this.pen_point(edge, num)
      } else {
        this.pen_take_arrowhead(edge)
      }
    }
  }

  // The arrowhead on the edge between the cell the line has reached and `num`, pointing at `num`.
  pen_point (edge, num) {
    const [[version]] = this.re_combi_linedir_stroke(this.last, num)
    const mark = this.pen_marks(edge).find((each) => each.mark === 'arrowhead' && each.value[0] === version)
    if (this.pen_mark_at(edge) !== mark && !this.pen_is_taken(edge)) {
      this.pen_set(edge, mark)
    }
  }

  pen_erase_segment (key) {
    this.pen_take_arrowhead(this.pen_edge(key))
    this.remove_value('line', key, true)
  }

  pen_style_kind (style) {
    return DASHED_LINE_STYLES.includes(style) ? 'dashed' : 'solid'
  }

  // A segment with an arrowhead on its edge is Pen arrows', either way round and in any style.
  pen_line_kind (key) {
    return this.pen_has_arrowhead(this.pen_edge(key)) ? 'arrows' : this.pen_style_kind(this[this.mode.qa].line[key])
  }

  pen_sweep_to (x, y) {
    const sweep = this.pen_sweep
    sweep.is_drag ||= Math.hypot(x - sweep.from[0], y - sweep.from[1]) > PEN_LINE_REACH * this.size
    if (!sweep.is_drag) return
    const [from_x, from_y] = sweep.at
    const steps = Math.max(1, Math.ceil(Math.hypot(x - from_x, y - from_y) / (PEN_SWEEP_STEP * this.size)))
    for (let step = 1; step <= steps; step++) {
      const at_x = from_x + (x - from_x) * step / steps
      const at_y = from_y + (y - from_y) * step / steps
      const place = this.pen_place(at_x, at_y)
      // Its line first, while the arrowhead still says which kind the line is.
      if (this.pen_has_arrowhead(place)) {
        this.pen_erase_line(this.point[place].x, this.point[place].y)
      }
      if (this.pen_mark_at(place)) {
        this.pen_set(place)
      }
      this.pen_erase_line(at_x, at_y)
    }
    sweep.at = [x, y]
  }

  // The whole connected line, of one kind and colour, nearest to x, y and within reach of it. Givens are on their own layer.
  pen_erase_line (x, y) {
    const { line } = this[this.mode.qa]
    const colours = this[this.mode.qa + '_col'].line
    const segments = Object.keys(line).filter((key) => key.includes(',') && line[key] !== HELPER_CROSS)
    const distance = (key) => {
      const [a, b] = key.split(',').map((num) => this.point[num])
      const along = Math.min(1, Math.max(0, ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / ((b.x - a.x) ** 2 + (b.y - a.y) ** 2)))
      return Math.hypot(a.x + along * (b.x - a.x) - x, a.y + along * (b.y - a.y) - y)
    }
    let hit = null
    let least = PEN_LINE_REACH * this.size
    for (const key of segments) {
      const far = distance(key)
      if (far <= least) {
        hit = key
        least = far
      }
    }
    if (hit === null) return
    const look = (key) => [this.pen_line_kind(key),
      (this.custom_colors_on && colours[key]) || CustomColor.default_line_style_color(line[key])].join()
    const wanted = look(hit)
    const alike = segments.filter((key) => look(key) === wanted)
    const ends = new Set(hit.split(','))
    const joined = new Set()
    // A Set's loop reaches what is added to it on the way.
    for (const end of ends) {
      for (const key of alike.filter((each) => each.split(',').includes(end))) {
        joined.add(key)
        key.split(',').forEach((num) => ends.add(num))
      }
    }
    joined.forEach((key) => this.pen_erase_segment(key))
  }

  re_combi_blpo (num) {
    this.drawing_mode = -1 // caneff: a press that changes nothing leaves the drag nothing to draw (#1237)
    if (!this[this.mode.qa].surface[num] && !this[this.mode.qa].symbol[num]) {
      this.set_surface(num, 1, undefined)
      this.drawing_mode = 1
    } else if (this[this.mode.qa].surface[num] === 1) {
      this.remove_surface(num)
      this.set_value('symbol', num, [8, 'ox_B', 2])
      this.drawing_mode = 2
    } else if (this[this.mode.qa].symbol[num]?.[0] === 8) { // caneff: a cell shaded in another colour may have no symbol (#1237)
      this.remove_value('symbol', num)
      this.drawing_mode = 0
    }
    this.redraw()
  }

  re_combi_blpo_downright (num) {
    this.drawing_mode = -1 // caneff: as on the left press (#1237)
    if (!this[this.mode.qa].surface[num] && !this[this.mode.qa].symbol[num]) {
      this.set_value('symbol', num, [8, 'ox_B', 2])
      this.drawing_mode = 2
    } else if (this[this.mode.qa].surface[num] === 1) {
      this.remove_surface(num)
      this.drawing_mode = 0
    } else if (this[this.mode.qa].symbol[num] && this[this.mode.qa].symbol[num][0] === 8) {
      this.remove_value('symbol', num)
      this.set_surface(num, 1, undefined)
      this.drawing_mode = 1
    }
    this.redraw()
  }

  re_combi_blpo_move (num) {
    if (num != this.last) {
      if (this.drawing_mode === 1) {
        if (this[this.mode.qa].symbol[num]) { this.remove_value('symbol', num) }
        this.set_surface(num, 1, undefined)
      } else if (this.drawing_mode === 2) {
        if (this[this.mode.qa].surface[num]) { this.remove_surface(num) }
        this.set_value('symbol', num, [8, 'ox_B', 2])
      } else if (this.drawing_mode === 0) {
        if (this[this.mode.qa].surface[num]) { this.remove_surface(num) }
        if (this[this.mode.qa].symbol[num]) { this.remove_value('symbol', num) }
      }
      this.last = num
    }
    this.redraw()
  }

  re_combi_blwh (num) {
    if ((this.mode.qa === 'pu_q') || (this.mode.qa === 'pu_a' && !this.pu_q.symbol[num])) {
      if (!this[this.mode.qa].symbol[num]) {
        this.editEntry('symbol', num, 0, () => {
          this[this.mode.qa].symbol[num] = [1, 'circle_M', 2]
        })
        this.drawing_mode = 1
      } else if (this[this.mode.qa].symbol[num][0] === 1) {
        this.editEntry('symbol', num, 0, () => {
          this[this.mode.qa].symbol[num] = [2, 'circle_M', 2]
        })
        this.drawing_mode = 2
      } else if (this[this.mode.qa].symbol[num][0] === 2) {
        this.editEntry('symbol', num, 0, () => {
          delete this[this.mode.qa].symbol[num]
        })
        this.drawing_mode = 0
      }
      this.redraw()
    }
  }

  re_combi_blwh_downright (num) {
    if ((this.mode.qa === 'pu_q') || (this.mode.qa === 'pu_a' && !this.pu_q.symbol[num])) {
      if (!this[this.mode.qa].symbol[num]) {
        this.editEntry('symbol', num, 0, () => {
          this[this.mode.qa].symbol[num] = [2, 'circle_M', 2]
        })
        this.drawing_mode = 2
      } else if (this[this.mode.qa].symbol[num][0] === 2) {
        this.editEntry('symbol', num, 0, () => {
          this[this.mode.qa].symbol[num] = [1, 'circle_M', 2]
        })
        this.drawing_mode = 1
      } else if (this[this.mode.qa].symbol[num][0] === 1) {
        this.editEntry('symbol', num, 0, () => {
          delete this[this.mode.qa].symbol[num]
        })
        this.drawing_mode = 0
      }
      this.redraw()
    }
  }

  re_combi_blwh_move (num) {
    if ((this.mode.qa === 'pu_q') || (this.mode.qa === 'pu_a' && !this.pu_q.symbol[num])) {
      if (this.drawing_mode === 1) {
        this.editEntry('symbol', num, 0, () => {
          this[this.mode.qa].symbol[num] = [1, 'circle_M', 2]
        })
      } else if (this.drawing_mode === 2) {
        this.editEntry('symbol', num, 0, () => {
          this[this.mode.qa].symbol[num] = [2, 'circle_M', 2]
        })
      } else if (this.drawing_mode === 0) {
        if (this[this.mode.qa].symbol[num]) {
          this.editEntry('symbol', num, 0, () => {
            delete this[this.mode.qa].symbol[num]
          })
        }
      }
      this.redraw()
    }
  }

  re_combi_shaka (x, y, num) {
    if (this.types[0].indexOf(this.point[num].type) !== -1) {
      this.last = num
      this.lastx = x
      this.lasty = y
      this.drawing_mode = 1
    }
  }

  re_combi_shaka_move (x, y, num) {
    let arrowdirection
    if (this.drawing_mode === 1) {
      if ((x - this.lastx) ** 2 + (y - this.lasty) ** 2 > (0.3 * this.size) ** 2) {
        arrowdirection = this.direction_arrow4(x, y, this.lastx, this.lasty)
      } else {
        return
      }
      this.editEntry('symbol', this.last, 0, () => {
        if (this[this.mode.qa].symbol[this.last] && this[this.mode.qa].symbol[this.last][0] === arrowdirection && this[this.mode.qa].symbol[this.last][1] === 'tri') {
          delete this[this.mode.qa].symbol[this.last]
        } else {
          this[this.mode.qa].symbol[this.last] = [arrowdirection, 'tri', 1]
        }
      })
      this.drawing_mode = -1
      this.last = -1
      this.redraw()
    }
  }

  re_combi_shaka_up (num) {
    if (this.types[0].indexOf(this.point[num].type) !== -1 && this.last === num) {
      if (!this[this.mode.qa].symbol[num] || (this[this.mode.qa].symbol[num] && this[this.mode.qa].symbol[num][1] === 'tri')) {
        this.editEntry('symbol', num, 0, () => {
          this[this.mode.qa].symbol[num] = [8, 'ox_B', 2]
        })
      } else if (this[this.mode.qa].symbol[num] && this[this.mode.qa].symbol[num][0] === 8) {
        this.editEntry('symbol', num, 0, () => {
          delete this[this.mode.qa].symbol[num]
        })
      }
      this.redraw()
    }
    this.drawing_mode = -1
    this.last = -1
  }

  re_combi_linex (num) {
    this.drawing_mode = 100
    this.first = num
    this.last = num
    this.redraw()
  }

  re_combi_linex_move (num) {
    if (this.drawing_mode != -1 &&
            this.mouse_click !== 2 &&
            this.types[0].indexOf(this.point[num].type) !== -1) {
      const line_style = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1]
      let array
      if (this.point[num].adjacent.indexOf(parseInt(this.last)) != -1) {
        array = 'line'
        const key = (Math.min(num, this.last)).toString() + ',' + (Math.max(num, this.last)).toString()
        this.re_line(array, key, line_style)
      }
      this.last = num
      this.redraw()
    } else if ((this.types[2].indexOf(this.point[num].type) !== -1) && (this.ondown_key === 'mousedown')) {
      if (this.drawing_mode == 52) {
        if (!this[this.mode.qa].line[num]) { // Insert cross
          this.editEntry('line', num, 0, () => {
            this[this.mode.qa].line[num] = 98
          })
        }
      } else if (this.drawing_mode == 50) {
        if (this[this.mode.qa].line[num] === 98) { // Remove Cross
          this.editEntry('line', num, 0, () => {
            delete this[this.mode.qa].line[num]
          })
        }
      }
      this.redraw()
    }
  }

  re_combi_lineox (num) {
    this.drawing_mode = 100
    this.first = num
    this.last = num
  }

  re_combi_lineox_move (num) {
    if (this.drawing_mode != -1 && this.types[0].indexOf(this.point[num].type) !== -1) {
      const line_style = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1]
      let array
      if (this.point[num].adjacent.indexOf(parseInt(this.last)) != -1) {
        array = 'line'
        const key = (Math.min(num, this.last)).toString() + ',' + (Math.max(num, this.last)).toString()
        this.re_line(array, key, line_style)

        // To track if user is drawing line or just placing symbols
        this.linedrawing = true
      }
      this.last = num
      this.redraw()
    }
  }

  re_combi_lineox_up (num) {
    let firstsymbol = [1, 'ox_E', 2]
    let secondsymbol = [4, 'ox_E', 2]

    // If its right click up event then reverse the order of symbols
    if (this.mouse_click_last === 2) {
      firstsymbol = [4, 'ox_E', 2]
      secondsymbol = [1, 'ox_E', 2]
    }

    if (this.types[0].indexOf(this.point[num].type) !== -1 && this.last === num && this.first === num && !this.linedrawing) {
      if (!this[this.mode.qa].symbol[num]) {
        this.editEntry('symbol', num, 0, () => {
          this[this.mode.qa].symbol[num] = firstsymbol
        })
      } else if (this[this.mode.qa].symbol[num][0] === firstsymbol[0]) {
        this.editEntry('symbol', num, 0, () => {
          this[this.mode.qa].symbol[num] = secondsymbol
        })
      } else {
        this.editEntry('symbol', num, 0, () => {
          delete this[this.mode.qa].symbol[num]
        })
      }
    }
    this.drawing_mode = -1
    this.linedrawing = false
    this.first = -1
    this.last = -1
    this.redraw()
  }

  re_combi_linedir (num) {
    this.drawing_mode = 100
    this.first = num
    this.last = num
  }

  re_combi_linedir_get_arrow_side (num, dir, to) {
    if (!this.grid_is_square()) return [this.re_combi_linedir_arrow_toward(num, to), this.re_combi_linedir_edge_between(num, to)]
    // up down left right
    const dirs = [
      [6, 'inequality', 2],
      [8, 'inequality', 2],
      [5, 'inequality', 2],
      [7, 'inequality', 2]
    ]

    // neighbor - up down left right
    const side = this.point[num].neighbor[dir]
    const arrowdir = dirs[dir]
    return [arrowdir, side]
  }

  // caneff: the [arrowhead, edge] of a step from a cell to the one beside it. On a square grid pu.point[k].adjacent lists up, left,
  // right, down and get_arrow_side takes up, down, left, right; on a hex or tri grid it ignores the direction.
  re_combi_linedir_stroke (from, to) {
    return this.re_combi_linedir_get_arrow_side(from, [0, 2, 3, 1][this.point[from].adjacent.indexOf(to)], to)
  }

  // caneff: `inequality` 1-6 are arrowheads 60 degrees apart, number n with its tip at (n - 1) * 60 + 180 degrees on a hex
  // grid and + 210 on a triangle one (draw_inequality), turned by rotate_theta when drawn. The points are already turned
  // and mirrored, so the step's angle goes back through rotate_theta's steps in reverse before the nearest one is chosen.
  re_combi_linedir_arrow_toward (from, to) {
    let angle = Math.atan2(this.point[to].y - this.point[from].y, this.point[to].x - this.point[from].x) * 180 / Math.PI
    if (this.reflect[1] === -1) angle = (360 - angle + 360) % 360
    if (this.reflect[0] === -1) angle = (180 - angle + 360) % 360
    angle -= this.theta
    const zero = this.gridtype === 'tri' ? 210 : 180
    return [(((Math.round((angle - zero) / 60) % 6) + 6) % 6) + 1, 'inequality', 2]
  }

  // caneff: point types 2-4 are a hex or triangle cell's edges, which carry the marks
  re_combi_linedir_is_edge (num) {
    return this.point[num].type >= 2 && this.point[num].type <= 4
  }

  re_combi_linedir_edge_between (a, b) {
    return this.point[a].neighbor.find((edge) => this.point[edge].neighbor.includes(b))
  }

  re_combi_linedir_edge_arrows (edge) {
    const [a, b] = this.point[edge].neighbor
    return [this.re_combi_linedir_arrow_toward(a, b), this.re_combi_linedir_arrow_toward(b, a)]
  }

  // caneff: the cell's edge nearest the drag's direction, as [arrowhead, edge]
  re_combi_linedir_toward_drag (cell, dx, dy) {
    const from = this.point[cell]
    // not divided by the drag's length, which is the same for every edge
    const alignment = (edge) => ((this.point[edge].x - from.x) * dx + (this.point[edge].y - from.y) * dy) / Math.hypot(this.point[edge].x - from.x, this.point[edge].y - from.y)
    const edge = this.point[cell].neighbor.reduce((best, e) => (alignment(e) > alignment(best) ? e : best))
    return [this.re_combi_linedir_arrow_toward(cell, this.point[edge].neighbor.find((c) => c !== cell)), edge]
  }

  // caneff: a move after a right press on an edge. Reaching the centre of a cell beside it starts a right drag from the cell
  // on the other side (a frame edge has none, so never does). With no right button down it is a Ctrl + left drag (mouseevent
  // turns its press into a right one), which steps the edge at once, as upstream's press does.
  re_combi_linedir_edge_pressed_move (num) {
    if (this.mouse_click !== 2) {
      this.re_combi_linedir_downright(0, 0, this.last)
      return
    }
    const cells = this.point[this.last].neighbor
    if (cells.includes(num) && cells.every((cell) => this.centerlist.includes(cell))) {
      this.last = cells.find((cell) => cell !== num)
      this.drawing_mode = 100
    }
  }

  // caneff: a right-button drag through cell centres draws the line and its arrowheads in one stroke. Upstream dropped this
  // for breaking touch (swaroopg92/penpa-edit#184); main.js sets mouse_click 2 in a move only for a held right button, so a
  // touch never comes here. It records under the press's undo group, which make_arrow does not, so one undo takes back the
  // stroke. Until a segment is drawn, drawing_mode stays 100 and this.last the pressed cell, so a drag that reaches no
  // neighbouring centre still gets re_combi_linedir_up's one arrowhead.
  re_combi_linedir_right_drag (num) {
    const line_style = 3
    if (this.mouse_click !== 2 || ![100, line_style, 0].includes(this.drawing_mode) || this.point[num].type !== 0) {
      return false
    }
    const step = this.last === -1 ? -1 : this.point[this.last].adjacent.indexOf(num)
    if (step === -1 && this.drawing_mode === 100) {
      return true
    }
    if (step !== -1) {
      const qa = this[this.mode.qa]
      const key = this.line_key(num, this.last)
      const [arrow, side] = this.re_combi_linedir_stroke(this.last, num)
      const has_line = qa.line[key] !== undefined
      if (this.drawing_mode === 100) {
        const same_way = has_line && JSON.stringify(qa.symbol[side]) === JSON.stringify(arrow)
        this.drawing_mode = same_way ? 0 : line_style
      }
      if (this.drawing_mode === 0) {
        if (has_line) this.remove_value('line', key, true)
        if (qa.line[side] !== undefined) this.remove_value('line', side)
        if (qa.symbol[side] !== undefined) this.remove_value('symbol', side)
      } else {
        if (!has_line) this.re_line('line', key, line_style, this.undoredo_counter)
        if (qa.line[side] !== undefined) this.remove_value('line', side) // an × gives way to the arrowhead
        if (JSON.stringify(qa.symbol[side]) !== JSON.stringify(arrow)) this.set_value('symbol', side, arrow)
      }
    }
    this.last = num
    this.redraw()
    return true
  }

  re_combi_linedir_move (x, y, num) {
    if (this.drawing_mode === LINEDIR_EDGE_PRESSED) this.re_combi_linedir_edge_pressed_move(num)
    if (this.re_combi_linedir_right_drag(num)) return
    let horizontal = (this.point[num].type === 2)
    const vertical = (this.point[num].type === 3)
    const center = (this.point[num].type === 0)
    if (!this.grid_is_square()) horizontal = this.re_combi_linedir_is_edge(num) // caneff: on hex and tri, `horizontal` stands for any edge

    if (this.drawing_mode != -1 &&
            this.mouse_click !== 2 &&
            center) {
      // Left click and drag or touchdown and drag
      const line_style = 3
      let array
      if (this.point[num].adjacent.indexOf(parseInt(this.last)) != -1) {
        array = 'line'
        const key = (Math.min(num, this.last)).toString() + ',' + (Math.max(num, this.last)).toString()
        this.re_line(array, key, line_style)
      }
      this.last = num
      this.redraw()
    } else if ((horizontal || vertical) && (this.ondown_key === 'mousedown')) {
      // Modes
      // 56 - insert cross
      // 55 - delete cross and Insert updir
      // 54 - delete updir and insert downdir
      // 53 - delete cross and insert leftdir
      // 52 - delete leftdir and insert rightdir
      // 50 - delete last symbol
      if (this.drawing_mode == 56) {
        if (!this[this.mode.qa].symbol[num] && !this[this.mode.qa].line[num]) { // Insert cross
          this.editEntry('line', num, 0, () => {
            this[this.mode.qa].line[num] = 98
          })
        }
      } else if (this.drawing_mode == 50) {
        if (this[this.mode.qa].line[num] === 98) { // Remove Cross
          this.editEntry('line', num, 0, () => {
            delete this[this.mode.qa].line[num]
          })
        } else if (this[this.mode.qa].symbol[num]) { // Remove Symbol
          this.editEntry('symbol', num, 0, () => {
            delete this[this.mode.qa].symbol[num]
          })
        }
      }
      this.redraw()
    }
  }

  re_combi_linedir_downright (x, y, num) {
    // caneff: a right press on an edge may start a drag, so it does not step the edge; the release, or a Ctrl + left drag's first move, calls this again to step it. A touch arrives as down_left
    if (this.mouse_mode === 'down_right' && this.re_combi_linedir_is_edge(num)) {
      this.drawing_mode = LINEDIR_EDGE_PRESSED
      this.last = num
      return
    }
    const leftdir = [5, 'inequality', 2]
    const rightdir = [7, 'inequality', 2]
    let updir = [6, 'inequality', 2]
    let downdir = [8, 'inequality', 2]
    let horizontal = (this.point[num].type === 2)
    let vertical = (this.point[num].type === 3)
    if (!this.grid_is_square() && this.re_combi_linedir_is_edge(num)) [updir, downdir, horizontal, vertical] = [...this.re_combi_linedir_edge_arrows(num), true, false] // caneff: every edge cycles its two arrowheads across it

    if (horizontal) {
      if (!this[this.mode.qa].line[num] && !this[this.mode.qa].symbol[num]) { // Insert cross
        this.editEntry('line', num, 0, () => {
          this[this.mode.qa].line[num] = 98
        })
        this.drawing_mode = 56
      } else if (this[this.mode.qa].line[num] === 98) { // Remove Cross
        this.editEntry('line', num, 0, () => {
          delete this[this.mode.qa].line[num]
        })
        this.editEntry('symbol', num, 0, () => {
          this[this.mode.qa].symbol[num] = updir
        })
        this.drawing_mode = 55
      } else if (this[this.mode.qa].symbol[num][0] === updir[0]) { // symbol in other direction
        this.editEntry('symbol', num, 0, () => {
          this[this.mode.qa].symbol[num] = downdir
        })
        this.drawing_mode = 54
      } else { // Remove symbol
        this.editEntry('symbol', num, 0, () => {
          delete this[this.mode.qa].symbol[num]
        })
        this.drawing_mode = 50
      }
    } else if (vertical) {
      if (!this[this.mode.qa].line[num] && !this[this.mode.qa].symbol[num]) { // Insert cross
        this.editEntry('line', num, 0, () => {
          this[this.mode.qa].line[num] = 98
        })
        this.drawing_mode = 56
      } else if (this[this.mode.qa].line[num] === 98) { // Remove Cross
        this.editEntry('line', num, 0, () => {
          delete this[this.mode.qa].line[num]
        })
        this.editEntry('symbol', num, 0, () => {
          this[this.mode.qa].symbol[num] = leftdir
        })
        this.drawing_mode = 53
      } else if (this[this.mode.qa].symbol[num][0] === leftdir[0]) { // Symbol in other direction
        this.editEntry('symbol', num, 0, () => {
          this[this.mode.qa].symbol[num] = rightdir
        })
        this.drawing_mode = 52
      } else { // Remove symbol
        this.editEntry('symbol', num, 0, () => {
          delete this[this.mode.qa].symbol[num]
        })
        this.drawing_mode = 50
      }
    } else {
      this.drawing_mode = 100
      this.first = num
      this.last = num
      this.lastx = x
      this.lasty = y
    }
    this.redraw()
  }

  re_combi_linedir_up (x, y, num) {
    if (this.drawing_mode === LINEDIR_EDGE_PRESSED) this.re_combi_linedir_downright(x, y, this.last) // caneff: no stroke, so the click steps the edge; mouse_mode is "up" here
    // This feature is only for laptop
    // Right click drag from center of cell in the direction and will put a directed symbol on the edge
    if (this.drawing_mode == 100 &&
            this.mouse_click_last == 2 &&
            this.lastx != -1 &&
            this.lasty != -1) {
      const leftdir = [5, 'inequality', 2]
      const rightdir = [7, 'inequality', 2]
      const updir = [6, 'inequality', 2]
      const downdir = [8, 'inequality', 2]

      // for mouse right click drag/move
      let arrowdirection = -1

      // get direction of the mouse drag/move
      if ((x - this.lastx) ** 2 + (y - this.lasty) ** 2 > (0.3 * this.size) ** 2) {
        arrowdirection = this.grid_is_square() ? this.direction_loop4(x, y, this.lastx, this.lasty) : 0 // caneff: direction_loop4 is the square grid's; 0 only says the drag was long enough, the hex or tri override below picks the edge
      }

      // 3 - right
      // 2 - left
      // 1 - down
      // 0 - up
      if (arrowdirection !== -1) {
        // neighbor - up down left right
        let side = this.point[this.last].neighbor[arrowdirection]
        let arrowdir
        switch (arrowdirection) {
          case 0:
            arrowdir = updir
            break
          case 1:
            arrowdir = downdir
            break
          case 2:
            arrowdir = leftdir
            break
          case 3:
            arrowdir = rightdir
            break
        }
        if (!this.grid_is_square()) [arrowdir, side] = this.re_combi_linedir_toward_drag(this.last, x - this.lastx, y - this.lasty)
        if (!this[this.mode.qa].line[side] && !this[this.mode.qa].symbol[side]) { // Insert symbol
          this.editEntry('symbol', side, 0, () => {
            this[this.mode.qa].symbol[side] = arrowdir
          })
        } else if (this[this.mode.qa].line[side]) { // If cross, delete cross and insert symbol
          this.editEntry('line', side, 0, () => {
            delete this[this.mode.qa].line[side]
          })
          this.editEntry('symbol', side, 0, () => {
            this[this.mode.qa].symbol[side] = arrowdir
          })
        } else if (this[this.mode.qa].symbol[side]) { // If symbol in wrong direction, update symbol
          if (this[this.mode.qa].symbol[side][0] !== arrowdir[0]) {
            this.editEntry('symbol', side, 0, () => {
              this[this.mode.qa].symbol[side] = arrowdir
            })
          } else {
            this.editEntry('symbol', side, 0, () => {
              delete this[this.mode.qa].symbol[side]
            })
          }
        }
        this.redraw()
      }
    }
    this.drawing_mode = -1
    this.last = -1
    this.lastx = -1
    this.lasty = -1
  }

  re_combi_cross_downright (num, symboltype = 'line') {
    if (this.point[num].type === 2 || this.point[num].type === 3 || this.point[num].type === 4) {
      if (symboltype === 'line') {
        if (!this[this.mode.qa].line[num]) { // Insert cross
          this.editEntry(symboltype, num, 0, () => {
            this[this.mode.qa].line[num] = 98
          })
          this.drawing_mode = 52
        } else if (this[this.mode.qa].line[num] === 98) { // Remove Cross
          this.editEntry(symboltype, num, 0, () => {
            delete this[this.mode.qa].line[num]
          })
          this.drawing_mode = 50
        }
      } else {
        // Ignore if edge already exist
        // Do this only for square grids for now
        if (this.grid_is_square()) {
          const neighbor1 = this.point[num].neighbor[0]
          const neighbor2 = this.point[num].neighbor[1]
          let edge_num
          const corners = this.point[neighbor2].surround

          // If difference is 1 then its left and right else its top and bottom
          if (Math.abs(neighbor1 - neighbor2) === 1) {
            edge_num = corners[0].toString() + ',' + corners[3].toString()
          } else {
            edge_num = corners[0].toString() + ',' + corners[1].toString()
          }

          if (!this[this.mode.qa].lineE[num] && !this[this.mode.qa].lineE[edge_num]) { // Insert cross
            this.editEntry(symboltype, num, 0, () => {
              this[this.mode.qa].lineE[num] = 98
            })
            this.drawing_mode = 52
          } else if (this[this.mode.qa].lineE[num] === 98) { // Remove Cross
            this.editEntry(symboltype, num, 0, () => {
              delete this[this.mode.qa].lineE[num]
            })
            this.drawing_mode = 50
          }
        } else {
          if (!this[this.mode.qa].lineE[num]) { // Insert cross
            this.editEntry(symboltype, num, 0, () => {
              this[this.mode.qa].lineE[num] = 98
            })
            this.drawing_mode = 52
          } else if (this[this.mode.qa].lineE[num] === 98) { // Remove Cross
            this.editEntry(symboltype, num, 0, () => {
              delete this[this.mode.qa].lineE[num]
            })
            this.drawing_mode = 50
          }
        }
      }
    } else {
      this.drawing_mode = 100
      this.first = num
      this.last = num
    }
    this.redraw()
  }

  re_combi_edgexoi (num) {
    this.drawing_mode = 100
    this.first = num
    this.last = num
    this.redraw()
  }

  re_combi_edgexoi_move (num) {
    if (this.drawing_mode != -1 && this.point[num].type === 1) {
      const line_style = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1]
      let array
      if (this.point[num].adjacent.indexOf(parseInt(this.last)) != -1) {
        array = 'lineE'
        const key = (Math.min(num, this.last)).toString() + ',' + (Math.max(num, this.last)).toString()
        this.re_line(array, key, line_style)
      }
      this.last = num
      this.redraw()
    }
  }

  re_combi_edgexoi_up (num) {
    let firstcolor = 7
    let secondcolor = this.secondcolor

    // If its right click up event then reverse the order of colors
    if (this.mouse_click_last === 2) {
      firstcolor = this.secondcolor
      secondcolor = 7
    }

    if (this.point[num].type === 0 && this.last === num && this.first === num) {
      if (!this[this.mode.qa].surface[num]) {
        this.set_surface(num, firstcolor, undefined)
      } else if (this[this.mode.qa].surface[num] === firstcolor) {
        this.set_surface(num, secondcolor, undefined)
      } else {
        this.remove_surface(num)
      }
    }
    this.drawing_mode = -1
    this.first = -1
    this.last = -1
    this.redraw()
  }

  re_combi_edgex (num) {
    this.drawing_mode = 100
    this.first = num
    this.last = num
    this.redraw()
  }

  re_combi_edgex_move (num) {
    if (this.drawing_mode != -1 &&
            this.mouse_click != 2 &&
            this.point[num].type === 1) {
      const line_style = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1]
      let array
      if (this.point[num].adjacent.indexOf(parseInt(this.last)) != -1) {
        array = 'lineE'
        const key = (Math.min(num, this.last)).toString() + ',' + (Math.max(num, this.last)).toString()
        this.re_line(array, key, line_style)
      }
      this.last = num
      this.redraw()
    } else if ((this.point[num].type === 2 || this.point[num].type === 3) && (this.ondown_key === 'mousedown')) {
      if (this.gridtype === 'square') {
        // Ignore if edge already exist
        // Do this only for square grids for now
        const neighbor1 = this.point[num].neighbor[0]
        const neighbor2 = this.point[num].neighbor[1]
        let edge_num
        const corners = this.point[neighbor2].surround

        // If difference is 1 then its left and right else its top and bottom
        if (Math.abs(neighbor1 - neighbor2) === 1) {
          edge_num = corners[0].toString() + ',' + corners[3].toString()
        } else {
          edge_num = corners[0].toString() + ',' + corners[1].toString()
        }

        if (this.drawing_mode == 52) {
          if (!this[this.mode.qa].lineE[num] && !this[this.mode.qa].lineE[edge_num]) { // Insert cross
            this.editEntry('lineE', num, 0, () => {
              this[this.mode.qa].lineE[num] = 98
            })
          }
        } else if (this.drawing_mode == 50) {
          if (this[this.mode.qa].lineE[num] === 98) { // Remove Cross
            this.editEntry('lineE', num, 0, () => {
              delete this[this.mode.qa].lineE[num]
            })
          }
        }
      } else {
        if (this.drawing_mode == 52) {
          if (!this[this.mode.qa].lineE[num]) { // Insert cross
            this.editEntry('lineE', num, 0, () => {
              this[this.mode.qa].lineE[num] = 98
            })
          }
        } else if (this.drawing_mode == 50) {
          if (this[this.mode.qa].lineE[num] === 98) { // Remove Cross
            this.editEntry('lineE', num, 0, () => {
              delete this[this.mode.qa].lineE[num]
            })
          }
        }
      }
      this.redraw()
    }
  }

  re_combi_edgex_up (num) {
    this.drawing_mode = -1
    this.first = -1
    this.last = -1
    this.redraw()
  }

  re_combi_yajilin (num) {
    this.drawing_mode = 100
    this.first = num
    this.last = num
    this.redraw()
  }

  re_combi_yajilin_move (num) {
    if (this.drawing_mode != -1 && this.point[num].type === 0) {
      if (this.drawing_mode === 5 && num != this.last) {
        if (!this[this.mode.qa].surface[num] && !this[this.mode.qa].symbol[num]) {
          this.editEntry('symbol', num, 0, () => {
            this[this.mode.qa].symbol[num] = [8, 'ox_B', 1]
          })
        }
      } else if (this.drawing_mode === 6 && num != this.last) {
        if (this[this.mode.qa].symbol[num]) {
          this.editEntry('symbol', num, 0, () => {
            delete this[this.mode.qa].symbol[num]
          })
        }
      } else {
        const line_style = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1]
        let array
        if (this.point[num].adjacent.indexOf(parseInt(this.last)) != -1) {
          array = 'line'
          const key = (Math.min(num, this.last)).toString() + ',' + (Math.max(num, this.last)).toString()
          this.re_line(array, key, line_style)
          this.loop_counter = true // to ignore cross feature when loop is drawn on mobile (to avoid accidental crosses)
        }
      }
      this.last = num
      this.redraw()
    }
  }

  re_combi_yajilin_up (num) {
    if (this.point[num].type === 0 && this.last === num && this.first === num) {
      if (!this[this.mode.qa].surface[num] && !this[this.mode.qa].symbol[num]) {
        this.set_surface(num, 1, undefined)
      } else if (this[this.mode.qa].surface[num] === 1) {
        this.remove_surface(num)
        this.set_value('symbol', num, [8, 'ox_B', 1])
      } else {
        this.remove_value('symbol', num)
      }
    } else if (!this.loop_counter &&
            (this.point[num].type === 2 || this.point[num].type === 3 || this.point[num].type === 4)) {
      if (!this[this.mode.qa].line[num]) { // Insert cross
        this.set_value('line', num, 98)
      } else if (this[this.mode.qa].line[num] === 98) { // Remove Cross
        this.remove_value('line', num)
      }
    }
    this.drawing_mode = -1
    this.first = -1
    this.last = -1
    this.loop_counter = false
    this.redraw()
  }

  re_combi_yajilin_up_reduced (num) {
    if (this.point[num].type === 0 && this.last === num && this.first === num) {
      if (!this[this.mode.qa].surface[num] && !this[this.mode.qa].symbol[num]) {
        this.set_surface(num, 1, undefined)
      } else if (this[this.mode.qa].surface[num] === 1) {
        this.remove_surface(num)
      } else {
        this.remove_value('symbol', num)
        this.set_surface(num, 1, undefined)
      }
    }
    this.drawing_mode = -1
    this.first = -1
    this.last = -1
    this.redraw()
  }

  re_combi_yajilin_downright (num) {
    if (this.point[num].type === 0) {
      if (!this[this.mode.qa].surface[num] && !this[this.mode.qa].symbol[num]) {
        this.set_value('symbol', num, [8, 'ox_B', 1])
        this.drawing_mode = 5 // placing dots
      } else if (this[this.mode.qa].surface[num] === 1) {
        this.remove_surface(num)
        this.set_value('symbol', num, [8, 'ox_B', 1])
        this.drawing_mode = 5 // placing dots
      } else {
        this.remove_value('symbol', num)
        this.drawing_mode = 6 // removing dots
      }
    } else if (this.point[num].type === 2 || this.point[num].type === 3 || this.point[num].type === 4) {
      if (!this[this.mode.qa].line[num]) { // Insert cross
        this.set_value('line', num, 98)
      } else if (this[this.mode.qa].line[num] === 98) { // Remove Cross
        this.remove_value('line', num)
      }
    }
    this.last = num
  }

  re_combi_rassisillai (num) {
    this.drawing_mode = 100
    this.first = num
    this.last = num
    this.redraw()
  }

  re_combi_rassisillai_move (num) {
    if (this.drawing_mode != -1 && this.point[num].type === 0) {
      if (this.drawing_mode === 5 && num != this.last) {
        if (!this[this.mode.qa].surface[num]) {
          this.set_surface(num, 7, undefined)
        }
      } else if (this.drawing_mode === 6 && num != this.last) {
        if (this[this.mode.qa].surface[num]) {
          this.remove_surface(num)
        }
      } else {
        const line_style = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1]
        let array
        if (this.point[num].adjacent.indexOf(parseInt(this.last)) != -1) {
          array = 'line'
          const key = (Math.min(num, this.last)).toString() + ',' + (Math.max(num, this.last)).toString()
          this.re_line(array, key, line_style)
        }
      }
      this.last = num
      this.redraw()
    }
  }

  re_combi_rassisillai_up (num) {
    if (this.point[num].type === 0 && this.last === num && this.first === num) {
      if (!this[this.mode.qa].surface[num] && !this[this.mode.qa].symbol[num]) {
        this.set_value('symbol', num, [1, 'ox_G', 1])
      } else if (this[this.mode.qa].symbol[num] && this[this.mode.qa].symbol[num][0] === 1) {
        this.remove_value('symbol', num)
        this.set_surface(num, 7, undefined)
      } else {
        this.remove_surface(num)
      }
    }
    this.drawing_mode = -1
    this.first = -1
    this.last = -1
    this.redraw()
  }

  re_combi_rassisillai_up_reduced (num) {
    if (this.point[num].type === 0 && this.last === num && this.first === num) {
      if (!this[this.mode.qa].surface[num] && !this[this.mode.qa].symbol[num]) {
        this.set_value('symbol', num, [1, 'ox_G', 1])
      } else if (this[this.mode.qa].surface[num] === 7) {
        this.remove_surface(num)
        this.set_value('symbol', num, [1, 'ox_G', 1])
      } else {
        this.remove_value('symbol', num)
      }
    }
    this.drawing_mode = -1
    this.first = -1
    this.last = -1
    this.redraw()
  }

  re_combi_rassisillai_downright (num) {
    if (this.point[num].type === 0) {
      if (!this[this.mode.qa].surface[num] && !this[this.mode.qa].symbol[num]) {
        this.set_surface(num, 7, undefined)
        this.drawing_mode = 5 // placing shaded yellow
      } else if (this[this.mode.qa].symbol[num] && this[this.mode.qa].symbol[num][0] === 1) {
        this.remove_value('symbol', num)
        this.set_surface(num, 7, undefined)
        this.drawing_mode = 5 // placing shaded yellow
      } else {
        this.remove_surface(num)
        this.drawing_mode = 6 // removing shaded yellow
      }
    }
    this.last = num
  }

  re_combi_akari (num) {
    this.drawing_mode = 100
    this.first = num
    this.last = num
    this.redraw()
  }

  re_combi_akari_move (num) {
    if (this.drawing_mode != -1 && this.point[num].type === 0) {
      if (this.drawing_mode === 5 && num != this.last) {
        if (!this[this.mode.qa].symbol[num]) {
          this.editEntry('symbol', num, 0, () => {
            this[this.mode.qa].symbol[num] = [8, 'ox_B', 1]
          })
        }
      } else if (this.drawing_mode === 6 && num != this.last) {
        if (this[this.mode.qa].symbol[num]) {
          this.editEntry('symbol', num, 0, () => {
            delete this[this.mode.qa].symbol[num]
          })
        }
      } else {
        const line_style = 12
        let array
        if (this.point[num].adjacent.indexOf(parseInt(this.last)) != -1) {
          array = 'line'
          const key = (Math.min(num, this.last)).toString() + ',' + (Math.max(num, this.last)).toString()
          this.re_line(array, key, line_style)
          this.loop_counter = true // to ignore cross feature when loop is drawn on mobile (to avoid accidental crosses)
        }
      }
      this.last = num
      this.redraw()
    }
  }

  re_combi_akari_up (num) {
    if (this.point[num].type === 0 && this.last === num && this.first === num) {
      if (!this[this.mode.qa].symbol[num]) {
        this.editEntry('symbol', num, 0, () => {
          this[this.mode.qa].symbol[num] = [3, 'sun_moon', 2]
        })
      } else if (this[this.mode.qa].symbol[num][0] === 3) { // bulb is present then delete and place a dot
        this.editEntry('symbol', num, 0, () => {
          delete this[this.mode.qa].symbol[num]
        })
        this.editEntry('symbol', num, 0, () => {
          this[this.mode.qa].symbol[num] = [8, 'ox_B', 1]
        })
      } else {
        this.editEntry('symbol', num, 0, () => {
          delete this[this.mode.qa].symbol[num]
        })
      }
    } else if (!this.loop_counter &&
            (this.point[num].type === 2 || this.point[num].type === 3 || this.point[num].type === 4)) {
      if (!this[this.mode.qa].line[num]) { // Insert cross
        this.editEntry('line', num, 0, () => {
          this[this.mode.qa].line[num] = 98
        })
      } else if (this[this.mode.qa].line[num] === 98) { // Remove Cross
        this.editEntry('line', num, 0, () => {
          delete this[this.mode.qa].line[num]
        })
      }
    }
    this.drawing_mode = -1
    this.first = -1
    this.last = -1
    this.loop_counter = false
    this.redraw()
  }

  re_combi_akari_up_reduced (num) {
    if (this.point[num].type === 0 && this.last === num && this.first === num) {
      if (!this[this.mode.qa].symbol[num]) {
        this.editEntry('symbol', num, 0, () => {
          this[this.mode.qa].symbol[num] = [3, 'sun_moon', 2]
        })
      } else if (this[this.mode.qa].symbol[num][0] === 3) { // bulb is present then delete and place a dot
        this.editEntry('symbol', num, 0, () => {
          delete this[this.mode.qa].symbol[num]
        })
      } else {
        this.editEntry('symbol', num, 0, () => {
          delete this[this.mode.qa].symbol[num]
        })
        this.editEntry('symbol', num, 0, () => {
          this[this.mode.qa].symbol[num] = [3, 'sun_moon', 2]
        })
      }
    }
    this.drawing_mode = -1
    this.first = -1
    this.last = -1
    this.redraw()
  }

  re_combi_akari_downright (num) {
    if (this.point[num].type === 0) {
      if (!this[this.mode.qa].symbol[num]) {
        this.editEntry('symbol', num, 0, () => {
          this[this.mode.qa].symbol[num] = [8, 'ox_B', 1]
        })
        this.drawing_mode = 5 // placing dots
      } else if (this[this.mode.qa].symbol[num][0] === 3) { // bulb is present then delete and place a dot
        this.editEntry('symbol', num, 0, () => {
          delete this[this.mode.qa].symbol[num]
        })
        this.editEntry('symbol', num, 0, () => {
          this[this.mode.qa].symbol[num] = [8, 'ox_B', 1]
        })
        this.drawing_mode = 5 // placing dots
      } else {
        this.editEntry('symbol', num, 0, () => {
          delete this[this.mode.qa].symbol[num]
        })
        this.drawing_mode = 6 // removing dots
      }
    } else if (this.point[num].type === 2 || this.point[num].type === 3 || this.point[num].type === 4) {
      if (!this[this.mode.qa].line[num]) { // Insert cross
        this.editEntry('line', num, 0, () => {
          this[this.mode.qa].line[num] = 98
        })
      } else if (this[this.mode.qa].line[num] === 98) { // Remove Cross
        this.editEntry('line', num, 0, () => {
          delete this[this.mode.qa].line[num]
        })
      }
    }
    this.last = num
  }

  re_combi_hashi (num) {
    this.drawing_mode = 100
    this.first = num
    this.last = num
  }

  re_combi_hashi_move (num) {
    if (this.drawing_mode != -1 && this.point[num].type === 0) {
      let line_style
      let array
      if (this.point[num].adjacent.indexOf(parseInt(this.last)) != -1) {
        array = 'line'
        const key = (Math.min(num, this.last)).toString() + ',' + (Math.max(num, this.last)).toString()
        if (!this[this.mode.qa][array][key]) {
          line_style = 3
        } else if (this[this.mode.qa][array][key] === 3 || this[this.mode.qa][array][key] === 30) {
          line_style = 30
        } else {
          line_style = 3
        }
        this.re_line(array, key, line_style)
      }
      this.last = num
      this.redraw()
    }
  }

  re_combi_hashi_up (num) {
    if (this.point[num].type === 0 && this.last === num && this.first === num) {
      if (!this[this.mode.qa].symbol[num]) {
        this.editEntry('symbol', num, 0, () => {
          this[this.mode.qa].symbol[num] = [4, 'ox_G', 2]
        })
      } else if (this[this.mode.qa].symbol[num][0] === 4) {
        this.editEntry('symbol', num, 0, () => {
          delete this[this.mode.qa].symbol[num]
        })
      }
    }
    this.drawing_mode = -1
    this.first = -1
    this.last = -1
    this.redraw()
  }

  re_combi_edgesub (num) {
    if (this.point[num].type === 0) {
      this.drawing_mode = 100
      this.drawing_move = 0
      this.last = num
    } else if (this.point[num].type === 1) {
      this.drawing_mode = 100
      this.drawing_move = 1
      this.last = num
    }
    this.redraw()
  }

  re_combi_edgesub_move (num) {
    if (this.drawing_mode != -1 && this.drawing_move === 0 && this.point[num].type === 0) {
      var line_style = 40
      var array
      if (this.point[num].adjacent.indexOf(parseInt(this.last)) != -1) {
        array = 'line'
        var key = (Math.min(num, this.last)).toString() + ',' + (Math.max(num, this.last)).toString()
        this.re_line(array, key, line_style)
      }
      this.last = num
      this.redraw()
    } else if (this.drawing_mode != -1 && this.drawing_move === 1 && this.point[num].type === 1) {
      var line_style = 3
      var array
      if (this.point[num].adjacent.indexOf(parseInt(this.last)) != -1) {
        array = 'lineE'
        var key = (Math.min(num, this.last)).toString() + ',' + (Math.max(num, this.last)).toString()
        this.re_line(array, key, line_style)
      }
      this.last = num
      this.redraw()
    }
  }

  re_combi_battleship (x, y, num) {
    if ((this.mode.qa === 'pu_q') ||
            (this.mode.qa === 'pu_a' &&
                (!this.pu_q.symbol[num] ||
                    (this.pu_q.symbol[num] &&
                        !this.pu_q.symbol[num][1].includes('battleship'))))) {
      if (this.point[num].type === 0) {
        this.last = num
        this.lastx = x
        this.lasty = y
        if (this[this.mode.qa].symbol[num] && this[this.mode.qa].symbol[num][0] === 8) {
          this.drawing_mode = 3
        } else if (this[this.mode.qa].symbol[num] && this[this.mode.qa].symbol[num][0] === 7) {
          this.drawing_mode = 2
        } else {
          this.drawing_mode = 1
        }
      }
    }
  }

  re_combi_battleship_downright (num) {
    if ((this.mode.qa === 'pu_q') ||
            (this.mode.qa === 'pu_a' &&
                (!this.pu_q.symbol[num] ||
                    (this.pu_q.symbol[num] &&
                        !this.pu_q.symbol[num][1].includes('battleship'))))) {
      if (this.point[num].type === 0) {
        this.last = num
        if (this[this.mode.qa].symbol[num] && this[this.mode.qa].symbol[num][0] === 7) {
          this.drawing_mode = 5
        } else {
          this.drawing_mode = 4
        }
      }
    }
  }

  re_combi_battleship_move (x, y, num) {
    if ((this.mode.qa === 'pu_q') ||
            (this.mode.qa === 'pu_a' &&
                (!this.pu_q.symbol[num] ||
                    (this.pu_q.symbol[num] &&
                        !this.pu_q.symbol[num][1].includes('battleship'))))) {
      if (this.drawing_mode === 5) {
        if (this[this.mode.qa].symbol[num]) {
          this.editEntry('symbol', num, 0, () => {
            delete this[this.mode.qa].symbol[num]
          })
          this.redraw()
        }
        this.last = -1
      } else if (this.drawing_mode === 4) {
        if (!this[this.mode.qa].symbol[num] || this[this.mode.qa].symbol[num][0] !== 7) {
          this.editEntry('symbol', num, 0, () => {
            this[this.mode.qa].symbol[num] = [7, 'battleship_B', 2]
          })
          this.redraw()
        }
        this.last = -1
      } else if (this.drawing_mode === 3) {
        if (!this[this.mode.qa].symbol[num] || this[this.mode.qa].symbol[num][0] !== 8) {
          this.editEntry('symbol', num, 0, () => {
            this[this.mode.qa].symbol[num] = [8, 'battleship_B', 2]
          })
          this.redraw()
        }
        this.last = -1
      } else if (this.drawing_mode === 2) {
        if (!this[this.mode.qa].symbol[num] || this[this.mode.qa].symbol[num][0] !== 7) {
          this.editEntry('symbol', num, 0, () => {
            this[this.mode.qa].symbol[num] = [7, 'battleship_B', 2]
          })
          this.redraw()
        }
        this.last = -1
      } else if (this.drawing_mode === 1) {
        if ((x - this.lastx) ** 2 + (y - this.lasty) ** 2 < (0.3 * this.size) ** 2) {
          return
        }
        const battleshipdirection = this.direction_battleship4(x, y, this.lastx, this.lasty)
        // battleshipdirection = 1 (left pointing), 0 (up pointing), 3 (right pointing), 2 (down pointing)
        const a = [6, 5, 4, 3]
        if (!this[this.mode.qa].symbol[this.last] || this[this.mode.qa].symbol[this.last][0] !== a[battleshipdirection]) {
          this.editEntry('symbol', this.last, 0, () => {
            this[this.mode.qa].symbol[this.last] = [a[battleshipdirection], 'battleship_B', 2]
          })
          this.redraw()
        }
        this.drawing_mode = -1
        this.last = -1
      }
    }
  }

  re_combi_battleship_up (x, y, num) {
    if ((this.mode.qa === 'pu_q') ||
            (this.mode.qa === 'pu_a' &&
                (!this.pu_q.symbol[num] ||
                    (this.pu_q.symbol[num] &&
                        !this.pu_q.symbol[num][1].includes('battleship'))))) {
      if (this.drawing_mode === 1) {
        const cell = this.last // caneff: the cell pressed; a short drag may end in the next one (#1298)
        if (!this[this.mode.qa].symbol[cell]) {
          this.editEntry('symbol', cell, 0, () => {
            this[this.mode.qa].symbol[cell] = [2, 'battleship_B', 2]
          })
        } else if (this[this.mode.qa].symbol[cell][0] === 2) {
          this.editEntry('symbol', cell, 0, () => {
            this[this.mode.qa].symbol[cell] = [1, 'battleship_B', 2]
          })
        } else if (this[this.mode.qa].symbol[cell][0] === 1) {
          this.editEntry('symbol', cell, 0, () => {
            this[this.mode.qa].symbol[cell] = [8, 'battleship_B', 2]
          })
        } else {
          this.editEntry('symbol', cell, 0, () => {
            delete this[this.mode.qa].symbol[cell]
          })
        }
      } else if (this.drawing_mode == 5 && (this.last === num)) {
        this.editEntry('symbol', num, 0, () => {
          delete this[this.mode.qa].symbol[num]
        })
      } else if (this.drawing_mode == 4 && (this.last === num)) {
        this.editEntry('symbol', num, 0, () => {
          this[this.mode.qa].symbol[this.last] = [7, 'battleship_B', 2]
        })
      } else if (this.drawing_mode == 3 && (this.last === num)) {
        this.editEntry('symbol', num, 0, () => {
          this[this.mode.qa].symbol[this.last] = [7, 'battleship_B', 2]
        })
      } else if (this.drawing_mode == 2 && (this.last === num)) {
        this.editEntry('symbol', num, 0, () => {
          delete this[this.mode.qa].symbol[num]
        })
      }
      this.redraw()
    }
    this.drawing_mode = -1 // always exit drawing mode
    this.last = -1
  }

  get_neighbors (num, options = 'all') {
    let neighbors
    let neighbors2
    const col_num = (num % (this.nx0))
    const row_num = parseInt(num / this.nx0)

    // Improved and simplified version
    if (options === 'edges') {
      neighbors = this.point[num].neighbor
    } else if (options === 'adjacent') {
      neighbors = this.point[num].adjacent
    } else {
      if (this.gridtype === 'cairo_pentagonal') {
        // neighbors = this.point[num].neighbor; // Currently eliminating some other cell markings so ignore for now
        neighbors = []
      } else if (this.gridtype === 'pyramid') {
        let offset
        if (row_num % 2 === 0) { // even row
          offset = 0
        } else { // odd row
          offset = 2
        }
        neighbors2 = [row_num * this.nx0 + 3 * this.nx0 * this.ny0 + col_num - 1, // left middle
          row_num * this.nx0 + 3 * this.nx0 * this.ny0 + col_num, // right middle,
          4 * this.nx0 * this.ny0 + num * 2, // bottom left middle
          4 * this.nx0 * this.ny0 + num * 2 + 1, // bottom right middle
          4 * this.nx0 * this.ny0 + num * 2 - this.nx0 * 2 - 1 + offset, // top left middle
          4 * this.nx0 * this.ny0 + num * 2 + 1 - this.nx0 * 2 - 1 + offset // top right middle
        ]
        neighbors = neighbors2.concat(this.point[num].surround)
      } else if (this.gridtype === 'tetrakis_square') {
        neighbors = this.point[num].surround.concat(this.point[num].neighbor)
      } else {
        neighbors = this.point[num].surround.concat(this.point[num].neighbor)
      }
    }
    return neighbors
  }

  // A Star or Mines press. A cell steps through `marks` and then clears; a dot ([0, ...]) or a clear is what a drag then
  // repeats. `clearsNeighbours`: the first mark takes the dots around the cell away in the same undo step. `onCorners`: any
  // other point toggles the small circle.
  re_combi_marks (num, marks, { clearsNeighbours = true, onCorners = true } = {}) {
    const symbol = this[this.mode.qa].symbol
    const type = this.point[num].type
    if (type === 0) {
      if (!symbol[num]) {
        this.undoredo_counter = this.undoredo_counter + 1 // caneff: never reuses a group id (#1040)
        if (clearsNeighbours) {
          for (const near of this.get_neighbors(num)) {
            if (symbol[near]) this.editEntry('symbol', near, this.undoredo_counter, () => { delete symbol[near] })
          }
        }
        this.editEntry('symbol', num, this.undoredo_counter, () => { symbol[num] = marks[0] })
      } else {
        const at = marks.findIndex((mark) => mark[0] === symbol[num][0])
        const next = at === -1 ? undefined : marks[at + 1]
        this.editEntry('symbol', num, 0, () => {
          if (next) symbol[num] = next
          else delete symbol[num]
        })
        if (!next) this.drawing_mode = 2
        else if (next[0] === 0) this.drawing_mode = 1
      }
    } else if (onCorners && [1, 2, 3, 4].includes(type)) {
      this.editEntry('symbol', num, 0, () => {
        if (symbol[num]) delete symbol[num]
        else symbol[num] = [12, 'circle_SS', 2]
      })
    } else {
      return
    }
    this.redraw()
  }

  re_combi_star_reduced (num) {
    this.re_combi_marks(num, [[2, 'star', 2]], { onCorners: false })
  }

  re_combi_star (num) {
    // Dot clean-up is off for ipad/mobile until a better solution is figured
    this.re_combi_marks(num, [[2, 'star', 2], [0, 'star', 2]], { clearsNeighbours: false })
  }

  re_combi_star_downright (num) {
    switch (this.point[num].type) {
      case 0:
        if (!this[this.mode.qa].symbol[num]) {
          this.editEntry('symbol', num, 0, () => {
            this[this.mode.qa].symbol[num] = [0, 'star', 2]
          })
          this.drawing_mode = 1
        } else {
          this.editEntry('symbol', num, 0, () => {
            delete this[this.mode.qa].symbol[num]
          })
          this.drawing_mode = 2
        }
        this.redraw()
        break
      case 1:
      case 2:
      case 3:
      case 4:
        if (!this[this.mode.qa].symbol[num]) {
          this.editEntry('symbol', num, 0, () => {
            this[this.mode.qa].symbol[num] = [12, 'circle_SS', 2]
          })
        } else {
          this.editEntry('symbol', num, 0, () => {
            delete this[this.mode.qa].symbol[num]
          })
        }
        this.redraw()
        break
    }
  }

  re_combi_star_move (num) {
    if (this.point[num].type === 0) {
      if (this.drawing_mode === 1 &&
                (!this[this.mode.qa].symbol[num] || this[this.mode.qa].symbol[num][0] != 0)) {
        this.editEntry('symbol', num, 0, () => {
          this[this.mode.qa].symbol[num] = [0, 'star', 2]
        })
      } else if (this.drawing_mode === 2 && this[this.mode.qa].symbol[num]) {
        this.editEntry('symbol', num, 0, () => {
          delete this[this.mode.qa].symbol[num]
        })
      }
      this.redraw()
    }
  }

  re_combi_mines_reduced (num) {
    this.re_combi_marks(num, [[4, 'sun_moon', 2]], { onCorners: false })
  }

  re_combi_mines (num) {
    this.re_combi_marks(num, [[4, 'sun_moon', 2], [0, 'star', 2]])
  }

  re_combi_doublemines_reduced (num) {
    this.re_combi_marks(num, [[4, 'sun_moon', 2], [5, 'sun_moon', 2]], { onCorners: false })
  }

  re_combi_doublemines (num) {
    this.re_combi_marks(num, [[4, 'sun_moon', 2], [5, 'sun_moon', 2], [0, 'star', 2]])
  }

  re_combi_mines_downright (num) {
    this.re_combi_star_downright(num) // caneff: Mines draws as Star does
  }

  re_combi_mines_move (num) {
    this.re_combi_star_move(num) // caneff: Mines draws as Star does
  }

  re_combi_tents (num) {
    this.drawing_mode = 100
    this.first = num
    this.last = num
    this.redraw()
  }

  re_combi_tents_move (num) {
    if (this.drawing_mode != -1 && this.point[num].type === 0) {
      const line_style = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1]
      let array
      if (this.point[num].adjacent.indexOf(parseInt(this.last)) != -1) {
        array = 'line'
        const key = (Math.min(num, this.last)).toString() + ',' + (Math.max(num, this.last)).toString()
        this.re_line(array, key, line_style)
      }
      this.last = num
      this.redraw()
    }
  }

  re_combi_tents_up (num) {
    let firstsymbol = [2, 'tents', 2]
    let secondsymbol = [8, 'ox_B', 2]

    // If its right click up event then reverse the order of symbols
    if (this.mouse_click_last === 2) {
      firstsymbol = [8, 'ox_B', 2]
      secondsymbol = [2, 'tents', 2]
    }

    if (this.point[num].type === 0 && this.last === num && this.first === num) {
      if (!this[this.mode.qa].symbol[num]) {
        this.editEntry('symbol', num, 0, () => {
          this[this.mode.qa].symbol[num] = firstsymbol
        })
      } else if (this[this.mode.qa].symbol[num][0] === firstsymbol[0]) {
        this.editEntry('symbol', num, 0, () => {
          this[this.mode.qa].symbol[num] = secondsymbol
        })
      } else {
        this.editEntry('symbol', num, 0, () => {
          delete this[this.mode.qa].symbol[num]
        })
      }
    }
    this.drawing_mode = -1
    this.first = -1
    this.last = -1
    this.redraw()
  }

  re_combi_magnets (num) {
    if (!this[this.mode.qa].symbol[num] && this[this.mode.qa].surface[num] != 1) {
      this.set_value('symbol', num, [2, 'math_G', 2])
    } else if (this[this.mode.qa].symbol[num] && this[this.mode.qa].symbol[num][0] === 2) {
      this.set_value('symbol', num, [3, 'math_G', 2])
    } else if (this[this.mode.qa].symbol[num] && this[this.mode.qa].symbol[num][0] === 3) {
      this.remove_value('symbol', num)
      this.set_surface(num, 1, undefined)
    } else if (this[this.mode.qa].surface[num] && this[this.mode.qa].surface[num] == 1) {
      this.remove_surface(num)
    }
    this.redraw()
  }

  re_combi_magnets_downright (num) {
    if (!this[this.mode.qa].symbol[num] && this[this.mode.qa].surface[num] != 1) {
      this.set_surface(num, 1, undefined)
    } else if (this[this.mode.qa].symbol[num] && this[this.mode.qa].symbol[num][0] === 2) {
      this.remove_value('symbol', num)
    } else if (this[this.mode.qa].symbol[num] && this[this.mode.qa].symbol[num][0] === 3) {
      this.set_value('symbol', num, [2, 'math_G', 2])
    } else if (this[this.mode.qa].surface[num] && this[this.mode.qa].surface[num] == 1) {
      this.remove_surface(num)
      this.set_value('symbol', num, [3, 'math_G', 2])
    }
    this.redraw()
  }

  re_combi_arrowS_up (num) {
    if (this.point[num].type === 0 && this.last === num && this.first === num) {
      if (this[this.mode.qa].symbol[this.last] && this[this.mode.qa].symbol[this.last][1] === 'arrow_S') {
        this.editEntry('symbol', this.last, 0, () => {
          delete this[this.mode.qa].symbol[this.last]
        })
      }
    }
    this.drawing_mode = -1
    this.first = -1
    this.last = -1
    this.redraw()
  }

  re_combi_arrowS (x, y, num) {
    if (this.point[num].type === 0) {
      this.first = num
      this.last = num
      this.lastx = x
      this.lasty = y
      this.drawing_mode = 1
    }
  }

  re_combi_arrowS_move (x, y, num) {
    if (this.drawing_mode === 1) {
      let arrowdirection
      if ((x - this.lastx) ** 2 + (y - this.lasty) ** 2 > (0.3 * this.size) ** 2) {
        arrowdirection = this.direction_arrow8(x, y, this.lastx, this.lasty)
      } else {
        return
      }
      const a = [3, 1, 5, 7, 2, 4, 8, 6]
      this.editEntry('symbol', this.last, 0, () => {
        this[this.mode.qa].symbol[this.last] = [a[arrowdirection], 'arrow_S', 2]
      })
      this.drawing_mode = -1
      this.last = -1
      this.redraw()
    }
  }

  re_combi_numfl_up (num) {
    if (this.point[num].type === 0 && this.last === num && this.first === num) {
      if (!this[this.mode.qa].number[this.last] || this[this.mode.qa].number[this.last][0] != '5') {
        this.editEntry('number', this.last, 0, () => {
          this[this.mode.qa].number[this.last] = ['5', 2, '1']
        })
      } else {
        this.editEntry('number', this.last, 0, () => {
          delete this[this.mode.qa].number[this.last]
        })
      }
    }
    this.drawing_mode = -1
    this.first = -1
    this.last = -1
    this.redraw()
  }

  re_combi_numfl (x, y, num) {
    if (this.point[num].type === 0) {
      this.first = num
      this.last = num
      this.lastx = x
      this.lasty = y
      this.drawing_mode = 1
    }
  }

  re_combi_numfl_move (x, y, num) {
    if (this.drawing_mode === 1) {
      let arrowdirection
      if ((x - this.lastx) ** 2 + (y - this.lasty) ** 2 > (0.3 * this.size) ** 2) {
        arrowdirection = this.direction_num8(x, y, this.lastx, this.lasty)
      } else {
        return
      }
      const a = ['4', '1', '2', '3', '6', '9', '8', '7']
      this.editEntry('number', this.last, 0, () => {
        this[this.mode.qa].number[this.last] = [a[arrowdirection], 2, '1']
      })
      this.drawing_mode = -1
      this.last = -1
      this.redraw()
    }
  }

  re_combi_alfl_up (num) {
    if (this.point[num].type === 0 && this.last === num && this.first === num) {
      if (!this[this.mode.qa].number[this.last] || this[this.mode.qa].number[this.last][0] != 'E') {
        this.editEntry('number', this.last, 0, () => {
          this[this.mode.qa].number[this.last] = ['E', 2, '1']
        })
      } else {
        this.editEntry('number', this.last, 0, () => {
          delete this[this.mode.qa].number[this.last]
        })
      }
    }
    this.drawing_mode = -1
    this.first = -1
    this.last = -1
    this.redraw()
  }

  re_combi_alfl (x, y, num) {
    if (this.point[num].type === 0) {
      this.first = num
      this.last = num
      this.lastx = x
      this.lasty = y
      this.drawing_mode = 1
    }
  }

  re_combi_alfl_move (x, y, num) {
    if (this.drawing_mode === 1) {
      let arrowdirection
      if ((x - this.lastx) ** 2 + (y - this.lasty) ** 2 > (0.3 * this.size) ** 2) {
        arrowdirection = this.direction_num8(x, y, this.lastx, this.lasty)
      } else {
        return
      }
      const a = ['D', 'A', 'B', 'C', 'F', '-', 'H', 'G']
      this.editEntry('number', this.last, 0, () => {
        this[this.mode.qa].number[this.last] = [a[arrowdirection], 2, '1']
      })
      this.drawing_mode = -1
      this.last = -1
      this.redraw()
    }
  }

  direction_num8 (x, y, x0, y0) {
    const angle = Math.atan2(y - y0, x - x0) * 360 / 2 / Math.PI
    let a
    if (angle < -157.5 || angle > 157.5) {
      a = 0
    } else if (angle > -157.5 && angle < -112.5) {
      a = 1
    } else if (angle > -112.5 && angle < -67.5) {
      a = 2
    } else if (angle > -67.5 && angle < -22.5) {
      a = 3
    } else if (angle > -22.5 && angle < 22.5) {
      a = 4
    } else if (angle > 22.5 && angle < 67.5) {
      a = 5
    } else if (angle > 67.5 && angle < 112.5) {
      a = 6
    } else if (angle > 112.5 && angle < 157.5) {
      a = 7
    }
    return a
  }

  /// //////////////////////////////
  //   draw
  /// //////////////////////////////

  update_bg_image_url (url) {
    this.bg_image_data.url = url

    this.bg_image_canvas = null

    this.bg_image = new Image()
    this.bg_image.crossOrigin = 'anonymous'
    this.bg_image.src = this.bg_image_data.url
    this.bg_image.onload = () => this.extract_bg_image_pixels()
  }

  extract_bg_image_pixels () {
    if (this.bg_image) {
      const data = this.bg_image_data

      // Create a temporary canvas and write the image to it
      const canvas = Puzzle.host.newCanvas()
      const ctx = canvas.getContext('2d')
      canvas.width = this.bg_image.width
      canvas.height = this.bg_image.height
      ctx.drawImage(this.bg_image, 0, 0)

      // Extract the canvas data
      const raw_data = ctx.getImageData(0, 0, canvas.width, canvas.height)

      // Set alpha channel if given an opacity parameter
      if (data.opacity >= 0 && data.opacity < 100) {
        let opacity = 255 * data.opacity / 100
        opacity = Math.max(0, Math.min(opacity, 255))

        for (let i = 0; i < raw_data.data.length; i += 4) { raw_data.data[i + 3] = opacity }
      }

      // Mask out white pixels if requested
      if (data.mask_white) {
        const t = data.threshold
        for (let i = 0; i < raw_data.data.length; i += 4) {
          const [r, g, b] = raw_data.data.slice(i, i + 3)
          if (r > t && g > t && b > t) { raw_data.data[i + 3] = 0 }
        }
      }

      // Write the data back to the canvas for drawing
      ctx.putImageData(raw_data, 0, 0)

      this.bg_image_canvas = canvas

      this.redraw()
    }
  }

  update_bg_image_attrs (values) {
    for (const v of ['x', 'y', 'width', 'height', 'opacity', 'threshold']) {
      const value = parseInt(values[v])

      if (!Number.isNaN(value)) { this.bg_image_data[v] = value } else { delete this.bg_image_data[v] }
    }
    this.bg_image_data.foreground = Boolean(values.foreground)
    this.bg_image_data.mask_white = Boolean(values.mask_white)
    this.extract_bg_image_pixels()
  }

  bg_image_scale (size = this.size) {
    return size / this.link_size
  }

  // caneff: bg_image_data in the cell size a link states
  bg_image_data_at_size (size) {
    const data = Object.assign({}, this.bg_image_data)
    const scale = this.bg_image_scale(size)
    // The image's own size is drawn scaled too, but a link holds no such size: write it, or Penpa+ draws it unscaled
    if (scale !== 1 && !data.width && !data.height && this.bg_image && this.bg_image.width) {
      data.width = this.bg_image.width
      data.height = this.bg_image.height
    }
    for (const v of ['x', 'y', 'width', 'height']) {
      if (data[v] !== undefined) { data[v] = Math.round(data[v] * scale) }
    }
    return data
  }

  draw_bg_image () {
    if (this.bg_image && this.bg_image_canvas) {
      const data = this.bg_image_data
      const scale = this.bg_image_scale()

      // Take the width/height from the given parameters or from the given image if not
      let width = data.width
      let height = data.height
      if (!width) {
        if (!height) {
          width = this.bg_image.width
          height = this.bg_image.height
        } else { width = (this.bg_image.width / this.bg_image.height) * height }
      } else if (!height) { height = (this.bg_image.height / this.bg_image.width) * width }

      this.ctx.drawImage(this.bg_image_canvas, data.x * scale, data.y * scale, width * scale, height * scale)
    }
  }

  redraw (svgcall = false, check_sol = true) {
    try {
      if (check_sol) {
        // caneff: a checker error is logged and must not skip the draw. The check comes first, as the draw shows its conflicts.
        try {
          const verdict = this.check_solution()
          if (verdict.newly_solved) {
            this.solved_notice(verdict)
          }
        } catch (err) {
          console.error(err)
        }
      }
      PatchRedraw.paint(this, svgcall) // caneff: a large board repaints only what changed (#987)
    } catch (err) { // don't crash the UI
      console.error(err)
    }
  }

  flushcanvas (svgcall) {
    if (svgcall) {
      this.ctx.fillStyle = Color.TRANSPARENTWHITE
      this.ctx.fillRect(0, 0, this.canvasx, this.canvasy)
    } else {
      this.ctx.fillStyle = Color.WHITE
      this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height)
    }
  }

  draw () {
    // override
  }

  draw_frame () {
    this.drawing_frame = true // caneff: engine_bridge.js widens the frame's lines less than the rest
    try {
      for (const i in this.frame) {
        if (this.frame[i] && !this.pu_q.deletelineE[i]) {
          set_line_style(this.ctx, this.frame[i])
          const i1 = i.split(',')[0]
          const i2 = i.split(',')[1]
          this.ctx.beginPath()
          this.ctx.moveTo(this.point[i1].x, this.point[i1].y)
          this.ctx.lineTo(this.point[i2].x, this.point[i2].y)
          this.ctx.stroke()
        }
      }
    } finally {
      this.drawing_frame = false
    }
  }

  draw_frameBold () {
    this.drawing_frame = true // caneff: as in draw_frame
    try {
      /* frame-B */
      for (const i in this.frame) {
        if (this.frame[i] === 2 && !this.pu_q.deletelineE[i]) {
          set_line_style(this.ctx, this.frame[i])
          const i1 = i.split(',')[0]
          const i2 = i.split(',')[1]
          this.ctx.beginPath()
          this.ctx.moveTo(this.point[i1].x, this.point[i1].y)
          this.ctx.lineTo(this.point[i2].x, this.point[i2].y)
          this.ctx.stroke()
        }
      }
    } finally {
      this.drawing_frame = false
    }
  }

  draw_polygonsp (pu) {
    for (let i = 0; i < this[pu].polygon.length; i++) {
      if (this[pu].polygon[i][0] != null) {
        this.ctx.setLineDash([])
        this.ctx.lineCap = 'square'
        if (this.custom_colors_on && this[pu + '_col'].polygon[i]) {
          this.ctx.strokeStyle = this[pu + '_col'].polygon[i]
          this.ctx.fillStyle = this[pu + '_col'].polygon[i]
        } else {
          this.ctx.strokeStyle = Color.BLACK
          this.ctx.fillStyle = Color.BLACK
        }
        this.ctx.lineWidth = 1
        this.ctx.beginPath()
        this.ctx.moveTo(this.point[this[pu].polygon[i][0]].x, this.point[this[pu].polygon[i][0]].y)
        for (let j = 1; j < this[pu].polygon[i].length; j++) {
          this.ctx.lineTo(this.point[this[pu].polygon[i][j]].x, this.point[this[pu].polygon[i][j]].y)
        }
        this.ctx.stroke()
        this.ctx.fill()
      }
    }
  }

  draw_surface (pu, num = '') {
    if (num) {
      var keys = []
      let key0 = num + ''
      if (this[pu].surface[key0]) {
        keys.push(key0)
      }
      for (var i = 0; i < this.point[num].adjacent.length; i++) {
        key0 = this.point[num].adjacent[i] + ''
        if (keys.indexOf(key0) === -1 && this[pu].surface[key0]) {
          keys.push(key0)
        }
      }
    } else {
      var keys = Object.keys(this[pu].surface)
    }
    const draw_cell = (i) => {
      // XXX [ZW] Not sure why this was happening (grid resizing...?) but if this gets
      // called with a cell with no surrounding vertices, bail out to continue rendering
      if (this.point[i].surround.length == 0) {
        return
      }

      this.ctx.beginPath()
      this.ctx.moveTo(this.point[this.point[i].surround[0]].x, this.point[this.point[i].surround[0]].y)
      for (let j = 1; j < this.point[i].surround.length; j++) {
        this.ctx.lineTo(this.point[this.point[i].surround[j]].x, this.point[this.point[i].surround[j]].y)
      }
      this.ctx.closePath()
      this.ctx.fill()
      this.ctx.stroke()
    }

    const draw_cell_multi = (i, colors, cc) => {
      // XXX [ZW] Not sure why this was happening (grid resizing...?) but if this gets
      // called with a cell with no surrounding vertices, bail out to continue rendering
      if (this.point[i].surround.length == 0) {
        return
      }
      if (!colors.length) { return }

      // Use an empty array if none was provided. Empty array is like an array with undefined in each slot
      if (!cc) { cc = [] }

      // Kinda weird hack: if there's too few colors, duplicate each of them. This
      // is because the basic drawing technique we use for multi-color where each color
      // gets a triangle. If there's too few colors, the outer edges of the triangles
      // might be inside the cell, leaving some blank area.
      while (colors.length < 3) {
        const new_colors = []
        const new_cc = []
        for (const c in colors) {
          new_colors.push(colors[c])
          new_colors.push(colors[c])
          new_cc.push(cc[c])
          new_cc.push(cc[c])
        }
        colors = new_colors
        cc = new_cc
      }

      // Create a clipping path using the boundaries of this cell
      this.ctx.save()
      this.ctx.beginPath()
      this.ctx.moveTo(this.point[this.point[i].surround[0]].x, this.point[this.point[i].surround[0]].y)
      for (let j = 1; j < this.point[i].surround.length; j++) {
        this.ctx.lineTo(this.point[this.point[i].surround[j]].x, this.point[this.point[i].surround[j]].y)
      }
      this.ctx.clip()

      // Helper to get a point far away at a given angle from the center point of a cell
      const get_ray = (point, n) => {
        const angle = n * 2 * Math.PI / colors.length - 1.2
        const dist = 2 * this.size
        return [point.x + Math.cos(angle) * dist, point.y + Math.sin(angle) * dist]
      }

      // Draw wedges for each color
      let n = 0
      for (const c in colors) {
        set_surface_style(this.ctx, colors[c])
        if (cc) {
          this.ctx.fillStyle = cc[c]
          this.ctx.strokeStyle = cc[c]
        }

        this.ctx.beginPath()
        this.ctx.moveTo(this.point[i].x, this.point[i].y)
        this.ctx.lineTo(...get_ray(this.point[i], n))
        this.ctx.lineTo(...get_ray(this.point[i], n + 1))
        this.ctx.closePath()
        this.ctx.fill()

        this.ctx.stroke()

        n++
      }

      // Take away the clipping path
      this.ctx.restore()
    }

    // Draw normal surface colors
    for (let k = 0; k < keys.length; k++) {
      var i = keys[k]
      if (this.rect_surface_draw && this.surface_remove && this.selection.includes(parseInt(i))) { continue }
      // Draw multi-color cell if there's more than one value
      if (Array.isArray(this[pu].surface[i])) { draw_cell_multi(i, this[pu].surface[i], this[pu + '_col'].surface[i]) } else {
        set_surface_style(this.ctx, this[pu].surface[i])
        if (this.custom_colors_on && this[pu + '_col'].surface[i]) {
          this.ctx.fillStyle = this[pu + '_col'].surface[i]
          this.ctx.strokeStyle = this.ctx.fillStyle
        }
        draw_cell(i)
      }
    }

    // Draw rectangular surface add/remove if currently active
    if (this.rect_surface_draw && !this.surface_remove) {
      let color = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1]
      if (this.rect_surface_secondary) { color = this.secondcolor }

      set_surface_style(this.ctx, color)

      if (this.custom_colors_on) {
        const cc = this.get_surface_color(color)
        this.ctx.fillStyle = cc
        this.ctx.strokeStyle = this.ctx.fillStyle
      }

      for (var i of this.selection) { draw_cell(i) }
    }
  }

  draw_freecircle () {
    /* free_circle */
    if (((this.mode[this.mode.qa].edit_mode === 'line' || this.mode[this.mode.qa].edit_mode === 'lineE') && this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === '3') || this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === 'polygon') {
      this.ctx.setLineDash([])
      this.ctx.fillStyle = Color.TRANSPARENTBLACK
      if (this.drawing && this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === 'polygon') {
        this.ctx.strokeStyle = Color.RED
      } else {
        this.ctx.strokeStyle = Color.BLUE_LIGHT
      }
      this.ctx.lineWidth = 4
      this.ctx.lineCap = 'round' // caneff: not whatever was drawn last, which a patch may not draw (#987)
      const i1 = this.freelinecircle_g[0]
      const i2 = this.freelinecircle_g[1]
      if (i1 != -1) {
        this.draw_circle(this.ctx, this.point[i1].x, this.point[i1].y, 0.3)
      }
      if (i2 != -1) {
        this.draw_circle(this.ctx, this.point[i2].x, this.point[i2].y, 0.3)
      }
      // Preview the line
      if (i1 != -1 && i2 != -1) {
        this.ctx.beginPath()
        this.ctx.moveTo(this.point[i1].x, this.point[i1].y)
        this.ctx.lineTo(this.point[i2].x, this.point[i2].y)
        this.ctx.stroke()
      }
    }
  }

  draw_cursol () {
    this.outline_strokes(() => this.stroke_cursol())
  }

  stroke_cursol () {
    const edit_mode = this.mode[this.mode.qa].edit_mode
    /* cursol */
    if (((edit_mode === 'number' && !this.number_multi_enabled()) || edit_mode === 'symbol') && this.point[this.cursol]) {
      set_line_style(this.ctx, 99)
      this.ctx.fillStyle = Color.TRANSPARENTBLACK
      const submode = this.mode[this.mode.qa][edit_mode][0]
      if (edit_mode === 'number' && (submode === '3' || submode === '9')) {
        if (this.cursolS && this.point[this.cursolS]) {
          this.draw_polygon(this.ctx, this.point[this.cursolS].x, this.point[this.cursolS].y, 0.2, 4, 45)
        } else {
          this.default_cursol()
        }
      } else if (this.draw_edges) {
        this.draw_polygon(this.ctx, this.point[this.cursol].x, this.point[this.cursol].y, 0.2, 4, 45)
      } else {
        this.default_cursol()
      }
    }
  }

  default_cursol () {
    this.ctx.beginPath()
    this.ctx.moveTo(this.point[this.point[this.cursol].surround[0]].x, this.point[this.point[this.cursol].surround[0]].y)
    for (let j = 1; j < this.point[this.cursol].surround.length; j++) {
      this.ctx.lineTo(this.point[this.point[this.cursol].surround[j]].x, this.point[this.point[this.cursol].surround[j]].y)
    }
    this.ctx.closePath()
    this.ctx.stroke()
    this.ctx.fill()
  }

  draw_conflicts () {
    const keys = this.conflict_cells
    for (let k = 0; k < keys.length; k++) {
      const i = keys[k]
      set_surface_style(this.ctx, 100)
      this.ctx.beginPath()
      this.ctx.moveTo(this.point[this.point[i].surround[0]].x, this.point[this.point[i].surround[0]].y)
      for (let j = 1; j < this.point[i].surround.length; j++) {
        this.ctx.lineTo(this.point[this.point[i].surround[j]].x, this.point[this.point[i].surround[j]].y)
      }
      this.ctx.closePath()
      this.ctx.fill()
      this.ctx.stroke()
    }
  }

  // caneff: every stroke `draw` makes on the board comes out as the selection outline, `times` as thick
  outline_strokes (draw, times = 1) {
    const ctx = this.ctx
    const stroke = ctx.stroke
    ctx.stroke = function (...path) {
      for (const [strokeStyle, lineWidth] of [[HAIRLINE_COLOUR, this.lineWidth * times * HAIRLINE_WIDTH_PER_SELECTION_WIDTH], [SELECTION_COLOUR, this.lineWidth * times]]) {
        const before = { strokeStyle: this.strokeStyle, lineWidth: this.lineWidth }
        Object.assign(this, { strokeStyle, lineWidth })
        try {
          stroke.apply(this, path)
        } finally {
          Object.assign(this, before)
        }
      }
    }
    try {
      draw()
    } finally {
      ctx.stroke = stroke
    }
  }

  draw_selection () {
    this.outline_strokes(() => this.stroke_selection(), this.picks_cells ? PICKING_WIDTH_PER_SELECTION_WIDTH : 1)
  }

  stroke_selection () {
    const edit_mode = this.mode[this.mode.qa].edit_mode
    if (edit_mode === 'sudoku' || this.number_multi_enabled() || edit_mode === 'multicolor' ||
            (edit_mode === 'cage' && this.mode[this.mode.qa].cage[0] === '1')) {
      // [ZW] removing this for now, preventing escape to clear selection, not sure what the purpose is
      // since we dont want single cell highlighed while in killer submode
      // if (this.selection.length === 0 && this.mode[this.mode.qa].edit_mode === "sudoku") {
      //    // check if cursor is in centerlist, to avoid border/edge case
      //    let cursorexist = this.centerlist.indexOf(this.cursol);
      //    if (cursorexist !== -1) {
      //        this.selection.push(this.cursol);
      //    }
      // }
      let irregular = false
      let total_radius, radius
      const offset = 3.7

      const regulars = ['square', 'hex', 'tri', 'pyramid', 'iso', 'cairo_pentagonal', 'sudoku', 'kakuro', 'tetrakis_square', 'deltaoidal_trihexagonal']
      set_line_style(this.ctx, 101)

      if (regulars.indexOf(this.gridtype) !== -1 && !!this.selection[0]) { // If all cells are the same shape, no need to recompute
        let stop = false
        for (var k of this.selection) {
          if (this.point[k].type == 0 && !stop) {
            total_radius = Math.sqrt((this.point[k].x - ((this.point[this.point[k].surround[0]].x) + (this.point[this.point[k].surround[1]].x)) * 0.5) ** 2 +
                            (this.point[k].y - ((this.point[this.point[k].surround[0]].y) + (this.point[this.point[k].surround[1]].y)) * 0.5) ** 2)
            radius = (total_radius - offset) / total_radius
            stop = true
          }
        }
      } else {
        irregular = true
      }

      for (var k of this.selection) {
        if (this.point[k].type !== 0) { // Edge or Vertex
          this.ctx.fillStyle = Color.TRANSPARENTBLACK
          this.ctx.lineWidth = 2

          this.draw_circle(this.ctx, this.point[k].x, this.point[k].y, 0.15)
        } else { // Standard Cell
          const cell = this.point[k]
          if (irregular) {
            total_radius = Math.sqrt((cell.x - ((this.point[cell.surround[0]].x) + (this.point[cell.surround[1]].x)) * 0.5) ** 2 +
                            (cell.y - ((this.point[cell.surround[0]].y) + (this.point[cell.surround[1]].y)) * 0.5) ** 2)
            radius = (total_radius - offset) / total_radius
          }

          this.ctx.beginPath()
          this.ctx.moveTo(cell.x * (1 - radius) + this.point[cell.surround[0]].x * radius,
            cell.y * (1 - radius) + this.point[cell.surround[0]].y * radius)

          for (let j = 0; j < cell.surround.length - 1; j++) {
            this.ctx.lineTo(cell.x * (1 - radius) + this.point[cell.surround[j + 1]].x * radius,
              cell.y * (1 - radius) + this.point[cell.surround[j + 1]].y * radius)
          }
          this.ctx.closePath()
          this.ctx.fillStyle = SELECTION_FILL
          this.ctx.fill()
          this.ctx.stroke()
        }
      }
    }
  }

  draw_cage (pu) {
    const r = 0.17
    // Below are the list of grids that will "smartly" combine corners to draw
    const smarts = ['tri', 'tetrakis_square', 'deltoidal_trihexagonal', 'penrose_P3', 'rhombitrihexagonal']
    if (smarts.indexOf(this.gridtype) === -1) {
      for (const i in this[pu].cage) {
        const i1 = i.split(',')[0]
        const i2 = i.split(',')[1]
        // Corners in same cell, simply connect them with a line
        if (this.point[i1].neighbor[0] == this.point[i2].neighbor[0]) {
          set_line_style(this.ctx, this[pu].cage[i])
          if (this.custom_colors_on && this[pu + '_col'].cage[i]) {
            this.ctx.strokeStyle = this[pu + '_col'].cage[i]
          }
          const p1 = this.get_cage_coordinates(i1, r)
          const p2 = this.get_cage_coordinates(i2, r)
          const intersect = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2]
          this.ctx.beginPath()
          this.ctx.moveTo(intersect[0], intersect[1])
          this.ctx.lineTo(p1[0], p1[1])
          this.ctx.stroke()
          this.ctx.beginPath()
          this.ctx.moveTo(intersect[0], intersect[1])
          this.ctx.lineTo(p2[0], p2[1])
          this.ctx.stroke()
        } else {
          // Corners in adjacent cells, find intersection of the side lines and connect corners to intersection
          if (this.point[i1].surround[0] != this.point[i2].surround[0]) {
            // If this is printed, something has gone wrong
            console.log('Cage corners that should not be connected are connected')
            continue
          }
          const vertex = this.point[i1].surround[0]
          // The corners are next to a pair of edges within their cell. If two corners are connected and are in different cells, the line should pass
          // through one of these edge (same for both corners). Find the other edge of the pair (different for both corners), find the other vertex
          // that is incident to that edge and find the corner that corresponds to that other vertex and face combination
          let k1 = 0
          let k2 = 0
          for (let j = 0; j < this.point[vertex].edge_to_vertex.length; j++) {
            if (this.point[this.point[vertex].edge_to_vertex[j]].neighbor.includes(this.point[i1].neighbor[0]) &&
                            !this.point[this.point[vertex].edge_to_vertex[j]].neighbor.includes(this.point[i2].neighbor[0])) {
              k1 = this.point[this.point[vertex].edge_to_vertex[j]].edge_to_vertex.filter(v => v != vertex)[0]
            }
            if (this.point[this.point[vertex].edge_to_vertex[j]].neighbor.includes(this.point[i2].neighbor[0]) &&
                            !this.point[this.point[vertex].edge_to_vertex[j]].neighbor.includes(this.point[i1].neighbor[0])) {
              k2 = this.point[this.point[vertex].edge_to_vertex[j]].edge_to_vertex.filter(v => v != vertex)[0]
            }
          }
          const j1 = this.corner_table[this.point[i1].neighbor[0]][k1]
          const j2 = this.corner_table[this.point[i2].neighbor[0]][k2]
          // i1-j1 and i2-j2 can define lines. Find the intersection of both lines, and connect the intersection to i1, then the intersection to i2
          const pi1 = this.get_cage_coordinates(i1, r)
          const pi2 = this.get_cage_coordinates(i2, r)
          let pj1, pj2, denom
          let skip = false
          let intersect = []
          if (!this.point[j1] || !this.point[j2]) {
            // Cannot find the other points for some reason
            skip = true
            denom = 0
          }
          if (!skip) {
            pj1 = this.get_cage_coordinates(j1, r)
            pj2 = this.get_cage_coordinates(j2, r)
            denom = ((pj2[1] - pi2[1]) * (pj1[0] - pi1[0])) - ((pj2[0] - pi2[0]) * (pj1[1] - pi1[1]))
          }
          if (Math.abs(denom) < 0.0001) {
            // Undefined intersection, just take midpoint
            intersect = [(pi1[0] + pi2[0]) / 2, (pi1[1] + pi2[1]) / 2]
          } else {
            const deltY = pi1[1] - pi2[1]
            const deltX = pi1[0] - pi2[0]
            const numer = ((pj2[0] - pi2[0]) * deltY) - ((pj2[1] - pi2[1]) * deltX)
            const coeff = numer / denom
            intersect = [pi1[0] + (coeff * (pj1[0] - pi1[0])), pi1[1] + (coeff * (pj1[1] - pi1[1]))]
          }
          set_line_style(this.ctx, this[pu].cage[i] + 100)
          if (this.custom_colors_on && this[pu + '_col'].cage[i]) {
            this.ctx.strokeStyle = this[pu + '_col'].cage[i]
          }
          this.ctx.beginPath()
          this.ctx.moveTo(pi1[0], pi1[1])
          this.ctx.lineTo(intersect[0], intersect[1])
          this.ctx.stroke()
          this.ctx.beginPath()
          this.ctx.moveTo(pi2[0], pi2[1])
          this.ctx.lineTo(intersect[0], intersect[1])
          this.ctx.stroke()
        }
      }
    } else {
      const cages = this.process_for_drawing(this.preprocess_cage(this[pu].cage), pu)
      for (let i = 0; i < cages[0].length; i++) {
        const i1 = cages[0][i][0]
        const i2 = cages[0][i][1]
        const key = (Math.min(i1, i2).toString() + ',' + Math.max(i1, i2).toString())
        set_line_style(this.ctx, this[pu].cage[key])
        if (this.custom_colors_on && this[pu + '_col'].cage[key]) {
          this.ctx.strokeStyle = this[pu + '_col'].cage[key]
        }
        const p1 = this.get_cage_coordinates(i1, r)
        const p2 = this.get_cage_coordinates(i2, r)
        const intersect = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2]
        this.ctx.beginPath()
        this.ctx.moveTo(intersect[0], intersect[1])
        this.ctx.lineTo(p1[0], p1[1])
        this.ctx.stroke()
        this.ctx.beginPath()
        this.ctx.moveTo(intersect[0], intersect[1])
        this.ctx.lineTo(p2[0], p2[1])
        this.ctx.stroke()
      }
      for (let i = 0; i < cages[1].length; i++) {
        const s1 = cages[1][i][0]
        const s2 = cages[1][i][1]
        const points = []
        const key = (Math.min(s1, s2).toString() + ',' + Math.max(s1, s2).toString())
        set_line_style(this.ctx, this[pu].cage[key])
        if (this.custom_colors_on && this[pu + '_col'].cage[key]) {
          this.ctx.strokeStyle = this[pu + '_col'].cage[key]
        }
        for (let j = 0; j < cages[1][i].length - 1; j++) {
          const i1 = cages[1][i][j]
          const i2 = cages[1][i][j + 1]
          if (this.point[i1].surround[0] != this.point[i2].surround[0]) {
            // If this is printed, something has gone wrong
            console.log('Cage corners that should not be connected are connected')
            continue
          }
          const vertex = this.point[i1].surround[0]
          // The corners are next to a pair of edges within their cell. If two corners are connected and are in different cells, the line should pass
          // through one of these edge (same for both corners). Find the other edge of the pair (different for both corners), find the other vertex
          // that is incident to that edge and find the corner that corresponds to that other vertex and face combination
          let k1 = 0
          let k2 = 0
          for (let j = 0; j < this.point[vertex].edge_to_vertex.length; j++) {
            if (this.point[this.point[vertex].edge_to_vertex[j]].neighbor.includes(this.point[i1].neighbor[0]) &&
                            !this.point[this.point[vertex].edge_to_vertex[j]].neighbor.includes(this.point[i2].neighbor[0])) {
              k1 = this.point[this.point[vertex].edge_to_vertex[j]].edge_to_vertex.filter(v => v != vertex)[0]
            }
            if (this.point[this.point[vertex].edge_to_vertex[j]].neighbor.includes(this.point[i2].neighbor[0]) &&
                            !this.point[this.point[vertex].edge_to_vertex[j]].neighbor.includes(this.point[i1].neighbor[0])) {
              k2 = this.point[this.point[vertex].edge_to_vertex[j]].edge_to_vertex.filter(v => v != vertex)[0]
            }
          }
          const j1 = this.corner_table[this.point[i1].neighbor[0]][k1]
          const j2 = this.corner_table[this.point[i2].neighbor[0]][k2]
          // i1-j1 and i2-j2 can define lines. Find the intersection of both lines, and connect the intersection to i1, then the intersection to i2
          const pi1 = this.get_cage_coordinates(i1, r)
          const pi2 = this.get_cage_coordinates(i2, r)
          const pj1 = this.get_cage_coordinates(j1, r)
          const pj2 = this.get_cage_coordinates(j2, r)
          let intersect = []

          const denom = ((pj2[1] - pi2[1]) * (pj1[0] - pi1[0])) - ((pj2[0] - pi2[0]) * (pj1[1] - pi1[1]))
          if (Math.abs(denom) < 0.0001) {
            // Undefined intersection, just take midpoint
            intersect = [(pi1[0] + pi2[0]) / 2, (pi1[1] + pi2[1]) / 2]
          } else {
            const deltY = pi1[1] - pi2[1]
            const deltX = pi1[0] - pi2[0]
            const numer = ((pj2[0] - pi2[0]) * deltY) - ((pj2[1] - pi2[1]) * deltX)
            const coeff = numer / denom
            intersect = [pi1[0] + (coeff * (pj1[0] - pi1[0])), pi1[1] + (coeff * (pj1[1] - pi1[1]))]
          }
          if (j === 0) {
            points.push(pi1)
          }
          points.push(intersect)
          if (j === cages[1][i].length - 2) {
            points.push(pi2)
          }
        }
        if (points.length == 3) {
          this.ctx.beginPath()
          this.ctx.moveTo(points[1][0], points[1][1])
          this.ctx.lineTo(points[0][0], points[0][1])
          this.ctx.stroke()
          this.ctx.beginPath()
          this.ctx.moveTo(points[1][0], points[1][1])
          this.ctx.lineTo(points[2][0], points[2][1])
          this.ctx.stroke()
        } else {
          for (let j = 0; j < points.length - 1; j++) {
            const p1 = points[j]
            const p2 = points[j + 1]
            if (j === 0) {
              this.ctx.beginPath()
              this.ctx.moveTo(p1[0], p1[1])
              this.ctx.lineTo(p2[0], p2[1])
              this.ctx.stroke()
            } else if (j === points.length - 2) {
              this.ctx.beginPath()
              this.ctx.moveTo(p2[0], p2[1])
              this.ctx.lineTo(p1[0], p1[1])
              this.ctx.stroke()
            } else {
              const intersect = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2]
              this.ctx.beginPath()
              this.ctx.moveTo(p1[0], p1[1])
              this.ctx.lineTo(intersect[0], intersect[1])
              this.ctx.stroke()
              this.ctx.beginPath()
              this.ctx.moveTo(p2[0], p2[1])
              this.ctx.lineTo(intersect[0], intersect[1])
              this.ctx.stroke()
            }
          }
        }
      }
    }
  }

  get_cage_coordinates (corner, radius) {
    const regulars = ['square', 'hex', 'tri', 'pyramid', 'iso', 'cairo_pentagonal', 'sudoku', 'kakuro', 'tetrakis_square', 'deltoidal_trihexagonal', 'penrose_P3']
    const cell = this.point[corner].neighbor[0]
    const vertex = this.point[corner].surround[0]
    if (regulars.indexOf(this.gridtype) !== -1) {
      return [radius * this.point[cell].x + (1 - radius) * this.point[vertex].x, radius * this.point[cell].y + (1 - radius) * this.point[vertex].y]
    }
    let inward = [this.point[vertex].x - this.point[cell].x, this.point[vertex].y - this.point[cell].y]
    const length = Math.sqrt(inward[0] ** 2 + inward[1] ** 2)
    inward = [inward[0] / length, inward[1] / length]

    return [this.point[vertex].x - 0.5 * radius * this.size * inward[0], this.point[vertex].y - 0.5 * radius * this.size * inward[1]]
  }

  // Given a cage state, split the state into paths and loops so cages can be drawn "smartly". Unused for now
  preprocess_cage (cage) {
    const output = []
    const neighbors = []
    for (var i in cage) {
      if (!neighbors[i.split(',')[0]]) { neighbors[i.split(',')[0]] = [] }
      if (!neighbors[i.split(',')[1]]) { neighbors[i.split(',')[1]] = [] }
      neighbors[i.split(',')[0]].push(i.split(',')[1])
      neighbors[i.split(',')[1]].push(i.split(',')[0])
    }

    for (var i in neighbors) {
      let children = []
      if (neighbors[i].length > 2) {
        children.push(i)
        while (children.length > 0) {
          const subchildren = []
          while (children.length > 0) {
            const j = children.shift()
            if (neighbors[j]) {
              for (let k = 0; k < neighbors[j].length; k++) {
                const neighbor = neighbors[j][k]
                output.push([Math.min(neighbor, j), Math.max(neighbor, j)])
                this.remove_from_array(neighbors[neighbor], j)
                if (neighbors[neighbor].length > 1) { subchildren.push(neighbor) }
              }
              neighbors[j] = []
            }
          }
          children = subchildren
        }
      }
    }

    for (var i in neighbors) {
      const path = []
      if (neighbors[i].length == 1) {
        let j = i
        while (neighbors[j]) {
          path.push(parseInt(j))
          const k = neighbors[j][0]
          neighbors[j] = []
          this.remove_from_array(neighbors[k], j)
          j = k
        }
        output.push(path)
      }
    }

    for (var i in neighbors) {
      const path = []
      if (neighbors[i].length == 2) {
        let j = i
        while (neighbors[j]) {
          path.push(parseInt(j))
          const k = neighbors[j][0]
          neighbors[j] = []
          this.remove_from_array(neighbors[k], j)
          j = k
        }
        output.push(path)
      }
    }
    return output
  }

  remove_from_array (arr, val) {
    if (arr) {
      if (arr.indexOf(val) !== -1) {
        arr.splice(arr.indexOf(val), 1)
      }
    }
  }

  process_for_drawing (cage, pu) {
    const output = []
    output[0] = [] // Inside the same cell
    output[1] = [] // Not inside the same cell, with same style grouped
    for (let i = 0; i < cage.length; i++) {
      let temp = []
      let style = -1
      if (cage[i][0] == cage[i][cage[i].length - 1]) /* Loop */ {
        let offset = -1
        for (let j = 0; j < cage[i].length - 1; j++) /* Find the first pair of corner in same cell */ {
          if (this.point[cage[i][j]].neighbor[0] == this.point[cage[i][(j + 1)]].neighbor[0]) {
            offset = offset === -1 ? j : offset
          }
        }
        if (offset === -1) /* This must be a loop around a vertex, put everything separately */{
          for (let j = 0; j < cage[i].length - 1; j++) {
            if (this.point[cage[i][j]].neighbor == this.point[cage[i][j + 1]].neighbor) {
              output[0].push([cage[i][j], cage[i][j + 1]])
            } else {
              output[1].push([cage[i][j], cage[i][j + 1]])
            }
          }
        } else {
          for (let j = 0; j < cage[i].length - 1; j++) /* Found a candidate to offset, since it is a loop we can start anywhere */ {
            const k1 = (j + offset) % (cage[i].length - 1)
            const k2 = (j + offset + 1) % (cage[i].length - 1)
            if (this.point[cage[i][k1]].neighbor[0] == this.point[cage[i][k2]].neighbor[0]) /* Same cell */{
              if (temp.length > 0) { output[1].push(temp) }
              temp = []
              style = -1
              output[0].push([cage[i][k1], cage[i][k2]])
            } else {
              const key = (Math.min(cage[i][k1], cage[i][k2]).toString() + ',' + Math.max(cage[i][k1], cage[i][k2]).toString())
              let current_style = this[pu].cage[key] + 100
              if (this.custom_colors_on && this[pu + '_col'].cage[key]) {
                current_style = this[pu + '_col'].cage[key]
              }
              if (style === -1) /* temp must be empty */{
                style = current_style
                temp.push(cage[i][k1])
                temp.push(cage[i][k2])
              } else if (style === current_style) /* Same style, combine */{
                temp.push(cage[i][k2])
              } else {
                style = current_style
                output[1].push(temp)
                temp = []
                temp.push(cage[i][k1])
                temp.push(cage[i][k2])
              }
            }
          }
          if (temp.length > 0) { output[1].push(temp) }
        }
      } else {
        for (let j = 0; j < cage[i].length - 1; j++) {
          if (this.point[cage[i][j]].neighbor[0] == this.point[cage[i][j + 1]].neighbor[0]) {
            if (temp.length > 0) { output[1].push(temp) }
            temp = []
            style = -1
            output[0].push([cage[i][j], cage[i][j + 1]])
          } else {
            const key = (Math.min(cage[i][j], cage[i][j + 1]).toString() + ',' + Math.max(cage[i][j], cage[i][j + 1]).toString())
            let current_style = this[pu].cage[key] + 100
            if (this.custom_colors_on && this[pu + '_col'].cage[key]) {
              current_style = this[pu + '_col'].cage[key]
            }
            if (style === -1) {
              style = current_style
              temp.push(cage[i][j])
              temp.push(cage[i][j + 1])
            } else if (style === current_style) {
              temp.push(cage[i][j + 1])
            } else {
              style = current_style
              output[1].push(temp)
              temp = []
              temp.push(cage[i][j])
              temp.push(cage[i][j + 1])
            }
          }
        }
        if (temp.length > 0) { output[1].push(temp) }
      }
    }
    return output
  }

  // caneff: shows no popup. `newly_solved` is true only for the call that solved the board.
  check_solution () {
    let newly_solved = false
    if (!this.multisolution) {
      if (this.solution) {
        var text = JSON.stringify(this.make_solution())
        const conflict = this.check_conflict(text)
        if (!conflict) {
          const solved = sortSolutionColours(text) === sortSolutionColours(this.solution) // caneff: a cell's colours match in any order (#1065)
          if (solved && this.sol_flag === 0) {
            sw_timer.pause()
            newly_solved = true
            // this.mouse_mode = "out";
            // this.mouseevent(0, 0, 0);
            this.sol_flag = 1
          } else if (!solved && this.sol_flag === 1) { // If the answer changes, check again
            this.sol_flag = 0
          }
        } else if (this.sol_flag === 1) {
          this.sol_flag = 0
        }
        // caneff: no redraw here, so the board is drawn once per redraw
      }
    } else {
      var text = this.make_solution()
      for (let i = 0; i < this.solution.length; i++) {
        const author_sol = sortSolutionColours(JSON.stringify(this.solution[i])) // caneff: a cell's colours match in any order (#1065)
        // caneff: an empty author category equals the solver's empty grid, so it would count as solved
        if (author_sol && this.solution[i].length > 0) {
          for (let j = 0; j < text.length; j++) {
            const user_sol = sortSolutionColours(JSON.stringify(text[j]))
            if (user_sol === author_sol && this.sol_flag === 0) {
              sw_timer.pause()
              newly_solved = true
              this.sol_flag = 1
              i = this.solution.length // to break the outer for loop
              break
            } else if (user_sol === author_sol && this.sol_flag === 1) {
              i = this.solution.length // to break the outer for loop
              break
            }
          }
        }
        if (i === (this.solution.length - 1) && this.sol_flag === 1) {
          // If there was any change in the grid and none of the solution matches then reset the flag
          // last iteration of outer for loop and if sol_flag is still up then it needs to be reset
          this.sol_flag = 0
        }
      }
    }
    let message = ''
    if (newly_solved) {
      message = DOMPurify.sanitize(this.share_info.message)
      if (message == '' || message.includes('http-equiv=')) {
        message = Identity.solveDefaultMessage
      }
    }
    return { solved: this.sol_flag === 1, newly_solved, title: Identity.solveTitle || '', message }
  }

  // caneff: the Bridge listens for a solve by replacing this.
  solved_notice (verdict) {
  }

  only_alphanumeric (str) {
    return /^[A-Za-z0-9]*$/.test(str)
  }

  get_orientation (direction) {
    // direction 'r' 't' 'l' 'b' right/top/left/bottom
    // vertical reflect does not affect top/bottom orientation and horizontal reflect does not affect left/right orientation
    let b, c
    if (this.theta === 0) {
      b = [0, 1, 2, 3]
    } else if (this.theta === 90) {
      b = [3, 0, 1, 2]
    } else if (this.theta === 180) {
      b = [2, 3, 0, 1]
    } else if (this.theta === 270) {
      b = [1, 2, 3, 0]
    }
    if (this.reflect[0] === -1 && this.reflect[1] === -1) {
      c = b[0]
      b[0] = b[2]
      b[2] = c
    } else if (this.reflect[0] === -1 && (direction === 'l' || direction === 'r')) {
      c = b[0]
      b[0] = b[2]
      b[2] = c
    } else if (this.reflect[1] === -1 && (direction === 't' || direction === 'b')) {
      c = b[0]
      b[0] = b[2]
      b[2] = c
    }
    return b[2]
  }

  get_customcolor () {
    const customcolor = Puzzle.host.pickedColour()
    if (!customcolor) return customcolor
    return 'rgba(' + Math.round(customcolor._r) + ',' + Math.round(customcolor._g) + ',' + Math.round(customcolor._b) + ',' + customcolor._a + ')'
  }

  check_conflict (current_sol) {
    if (this.show_conflicts) {
      // User has disabled conflict detection.
      this.conflict_cells = []
      this.conflict_cell_values = []
      return
    }
    if (this.user_tags) {
      this.conflicts.reset()
      const tags = new Set(this.user_tags)
      if (tags.has('noconflict')) {
        return false
      }
      if (tags.has('consecutivepairs')) {
        this.conflicts.check_sudoku()
        // check consecutive only if no classic conflict
        if (this.conflict_cells.length === 0) {
          this.conflicts.check_consecutivepairs()
        }
      } else if (tags.has('consecutive') || tags.has('nonconsecutive')) {
        this.conflicts.check_sudoku()
        // check consecutive only if no classic conflict
        if (this.conflict_cells.length === 0) {
          this.conflicts.check_consecutive()
        }
      } else if (tags.has('irregular')) {
        this.conflicts.check_irregular()
      } else if (tags.has('alphabet') && tags.has('classic')) {
        this.conflicts.check_sudoku(true)
      } else if (tags.has('classic')) {
        this.conflicts.check_sudoku()
      } else if (tags.has('starbattle')) {
        this.conflicts.check_star_battle()
      } else if (tags.has('tomtom')) {
        this.conflicts.check_tomtom()
      } else if (tags.has('latin')) {
        this.conflicts.check_latin_square()
      }
      this.previous_sol = current_sol
      if (this.conflict_cells.length !== 0) {
        return true
      } else {
        return false
      }
    }
  }

  colour_key (mode, submode, style) {
    if (mode === 'special' || mode === 'symbol') { return 'sub_' + mode + submode }
    if (mode === 'multicolor') { mode = 'surface' }
    return 'st_' + mode + style
  }

  tool_colour_key () {
    const mode = this.mode[this.mode.qa].edit_mode
    const [submode, style] = this.mode[this.mode.qa][mode]
    return this.colour_key(mode, submode, style)
  }

  tool_colour () {
    const mode = this.mode[this.mode.qa].edit_mode
    const [submode, style] = this.mode[this.mode.qa][mode]
    const key = this.colour_key(mode, submode, style)
    if (this.custom_colors[key] !== undefined) { return this.custom_colors[key] }
    if (mode === 'special') { return CustomColor.default_special_style_color(submode) }
    if (mode === 'symbol') { return CustomColor.default_symbol_color(submode) }
    return CustomColor.default_stylemode_color(key)
  }

  update_customcolor (color) {
    const mode = this.mode[this.mode.qa].edit_mode
    this.mode[this.mode.qa][mode][2] = color

    // Save custom color for this submode
    const [submode, style] = this.mode[this.mode.qa][mode]
    const name = this.colour_key(mode, submode, style)
    if (color === null) { delete this.custom_colors[name] } else { this.custom_colors[name] = color }
  }

  get_surface_color (c) {
    const cc = this.custom_colors['st_surface' + c]
    if (cc === undefined) { return null }
    return cc
  }

  version_lt (major, minor, revision) {
    if (this.version[0] < major) return true
    if (this.version[0] > major) return false
    if (this.version[1] < minor) return true
    if (this.version[1] > minor) return false
    return this.version[2] < revision
  }

  version_ge (major, minor, revision) {
    return !this.version_lt(major, minor, revision)
  }

  version_gt (major, minor, revision) {
    if (this.version[0] > major) return true
    if (this.version[0] < major) return false
    if (this.version[1] > minor) return true
    if (this.version[1] < minor) return false
    return this.version[2] > revision
  }
}
