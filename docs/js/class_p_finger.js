// The engine's finger input: methods of Puzzle, added by `addToPuzzle` (class_p.js).
/* eslint-disable camelcase, eqeqeq, no-redeclare, no-var */
/* global addToPuzzle, GREEN_DOT, HELPER_CROSS, PEN_ARROWS, PEN_CELL_CIRCLE, PEN_CELL_CROSS, PEN_DOT, PEN_STYLES,
   STAR_DOTS_DISABLED, UNDRAWN */
// caneff: the marks a finger chooses from in each Composite tool with more than one, the first until another is chosen (#1187). `at` is
// where a tap lands: the `cell` under the finger, the nearest `edge`, the nearest `corner or edge`, or (a pen's) `any` of the three. `spares` says which given symbols
// keep a cell from being marked.
const cellSymbol = (mark, ...value) => ({ mark, at: 'cell', feature: 'symbol', value })

const cellShade = (mark, value) => ({ mark, at: 'cell', feature: 'surface', value })

const edgeCross = (feature) => ({ mark: 'edge-cross', at: 'edge', feature, value: HELPER_CROSS })

const CELL_CROSS = cellSymbol('cross', 0, 'star', 2)

// Its version is the way it points, which the finger's place says.
const ARROWHEAD = { mark: 'arrowhead', at: 'edge', feature: 'symbol', value: [null, 'inequality', 2] }

const MINE = { ...cellSymbol('mine', 4, 'sun_moon', 2), clears_dots: true }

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

// These tell from the drag itself whether it runs through cells or along grid lines (class_p_pen.js).
const PEN_PATH = { ...THROUGH_CELLS, or_edges: true }

const LINE_TOOLS = {
  combi: {
    pen: PEN_PATH,
    pendash: PEN_PATH,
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

// In cells: how near a cell's middle a finger is on the cell for `stretched_path`.
const MIDDLE_OF_CELL = 0.42

// In cells: a finger that has moved less has no direction yet.
const DIRECTION_MIN = 0.15

// caneff: how far into a cell's corner, in cells along both axes together, a drag that selects cells passes over the cell,
// and one that draws a slanted line does if it is slanted itself
const DRAG_CORNER_LIMIT = 0.65

addToPuzzle(class {
  // caneff: what take_back_finger puts back. Called as a finger lands, before its press.
  start_finger () {
    const stacks = [this.mode.qa, this.mode.qa + '_col'].map((layer) => {
      const { command_undo, command_redo, command_replay } = this[layer]
      return { layer, undo: command_undo.size(), redo: command_redo, replay: command_replay.size() }
    })
    const { cursol, cursolS, last_press, drawing, picks_cells } = this
    // An open polygon takes a tap's corner with no undo entry.
    const open = drawing ? this[this.mode.qa].polygon.at(-1) : undefined
    const polygon = open?.slice()
    const trails = open !== undefined && open === this.trailing_polygon
    this.before_finger = { stacks, polygon, trails, fields: { selection: this.selection.slice(), cursol, cursolS, last_press, drawing, picks_cells }, at: null }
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
    if (this.line_tool()?.or_edges) {
      return this.path_point(x, y)
    }
    if (this.line_tool()) {
      return this.line_point(mouse_mode, x, y, num)
    }
    return this.finger_mark() ? this.mark_point(x, y) : num
  }

  // The page refuses a finger whose point it hides. A drag along the frame may go over the hidden cells beside it, and start there.
  path_point (x, y) {
    const [cells, corners, edges] = this.types
    const cell = this.nearest_on_grid(x, y, cells)
    return Puzzle.host.hidesPoint(cell) ? this.nearest_on_grid(x, y, [...cells, ...corners, ...edges]) : cell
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

  // caneff: whether a tap of the tool in use puts a mark somewhere. A tool that only draws by a drag lights no place.
  tap_marks () {
    const { edit_mode } = this.mode[this.mode.qa]
    const [submode] = this.mode[this.mode.qa][edit_mode]
    return ['surface', 'multicolor', 'number', 'sudoku', 'symbol', 'combi', 'cage', 'board'].includes(edit_mode) ||
      (['line', 'lineE'].includes(edit_mode) && submode === '4') || (edit_mode === 'special' && submode === 'polygon')
  }

  // caneff: whether a finger that slides takes its tap along instead of drawing: a Shape, and a number or Sudoku digit that may go
  // on an edge.
  slide_aims_tap () {
    const { edit_mode } = this.mode[this.mode.qa]
    return edit_mode === 'symbol' ||
      (['number', 'sudoku'].includes(edit_mode) && this.type.some((type) => this.types[2].includes(type)))
  }

  // caneff: the list of cells `path`, its last end taken on to the cell at x, y a step at a time, across a side or a corner: a step back
  // takes the last cell away. A finger that is not near a cell's middle moves nothing, so a slanted one takes no cell it only passes.
  stretched_path (path, x, y) {
    const target = this.nearest_on_grid(x, y, this.types[0])
    const far = (a, b) => Math.hypot(this.point[a].x - this.point[b].x, this.point[a].y - this.point[b].y)
    if (!this.centerlist.includes(target) || Math.hypot(this.point[target].x - x, this.point[target].y - y) > MIDDLE_OF_CELL * this.size) {
      return path
    }
    let next = [...path]
    while (next.at(-1) !== target) {
      const end = next.at(-1)
      const step = [...this.point[end].adjacent, ...this.point[end].adjacent_dia ?? []]
        .filter((num) => this.centerlist.includes(num) && far(num, target) < far(end, target))
        .sort((a, b) => far(a, target) - far(b, target))[0]
      if (step === undefined) break
      const held = next.indexOf(step)
      next = held === -1 ? [...next, step] : next.slice(0, held + 1)
    }
    return next
  }

  // caneff: point `num` as `{ kind, points }`: a cell's corners, an edge's two ends, or the one point of a corner or other place.
  place_outline (num) {
    const { type, surround, edge_to_vertex, x, y } = this.point[num]
    const [cells, , edges] = this.types
    const at = (ids) => ids.map((id) => ({ x: this.point[id].x, y: this.point[id].y }))
    if (cells.includes(type)) {
      return { kind: 'cell', centre: { x, y }, points: at(surround) }
    }
    return edges.includes(type)
      ? { kind: 'edge', centre: { x, y }, points: at(edge_to_vertex) }
      : { kind: 'corner', centre: { x, y }, points: [] }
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

  // A finger's drag in a tool that draws a line. Its moves are the mouse's, but with Draw and Draw dashed. One that has drawn nothing and
  // ends at the place it began is a tap that shook, unless Draw's or Draw dashed's has gone far enough to draw.
  finger_line (x, y, num) {
    const { or_edges } = this.line_tool()
    if (this.mouse_mode === 'move') {
      if (or_edges) this.pen_drag_to(x, y)
      return Boolean(or_edges)
    }
    const place = this.tap_point(x, y)
    if (this.mouse_mode === 'down_left') {
      if (or_edges) this.pen_start_drag(x, y, num)
      Object.assign(this, { first: place, last: num, drawing_mode: UNDRAWN })
      return true
    }
    if (or_edges) this.pen_end_drag()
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

  // caneff: an entry in a cropped ring's cell would not be seen
  select_all_cells () {
    this.selection = this.centerlist.filter((num) => !Puzzle.host.hidesPoint(num))
    this.redraw()
  }

  // caneff: takes what the finger has drawn off the board and out of the history. False when Undo was pressed in the middle of the
  // drag, which leaves a shorter history: that one stands.
  rewind_finger () {
    const { stacks } = this.before_finger
    const { layer, undo } = stacks[0]
    while (this[layer].command_undo.size() > undo) {
      this.undo()
    }
    if (this[layer].command_undo.size() < undo) {
      return false
    }
    for (const { layer, redo, replay } of stacks) {
      this[layer].command_redo = redo
      this[layer].command_replay.__a.length = replay
    }
    return true
  }

  // caneff: leaves the board, the history and the selection as if the finger had never landed.
  take_back_finger () {
    const { stacks, polygon, trails, fields, at } = this.before_finger
    if (at === null) {
      return
    }
    this.end_gesture() // no release: a drag cut off is no tap, and places nothing
    const [{ layer }] = stacks
    const history_stands = !this.rewind_finger()
    Object.assign(this, fields)
    if (history_stands) {
      this.end_gesture() // caneff: the Undo's history stands, so what it left in hand ends too (#1216)
    } else if (polygon) {
      this[layer].polygon[this[layer].polygon.length - 1] = polygon
      if (trails) this.trailing_polygon = polygon // the copy still ends in the mouse's vertex
    }
    this.redraw()
  }
})
