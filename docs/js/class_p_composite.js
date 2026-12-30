// The engine's Composite tools: methods of Puzzle, added by `addToPuzzle` (class_p.js).
/* eslint-disable camelcase, eqeqeq, no-redeclare, no-var */
/* global addToPuzzle, HELPER_CROSS, PEN_ARROWS, PEN_CELL_CIRCLE, PEN_CELL_CROSS, PEN_DOT, PEN_STYLES, penSymbol,
   STAR_DOTS_DISABLED, STAR_DOTS_LOW, UNDRAWN */
const LINEDIR_EDGE_PRESSED = 57 // caneff: drawing_mode while a right press on an edge is neither a click nor a stroke yet

const DASHED_LINE_STYLES = PEN_STYLES.pendash

const PEN_RING = penSymbol('circle', 1, 'circle_SS', 2)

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

addToPuzzle(class {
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
  // for breaking touch (swaroopg92/penpa-edit#184); main_pointer.js sets mouse_click 2 in a move only for a held right button, so a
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
})
