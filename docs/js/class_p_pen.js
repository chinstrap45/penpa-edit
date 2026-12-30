// The engine's pen tools, Draw, Draw dashed and Draw arrows: methods of Puzzle, added by `addToPuzzle` (class_p.js).
/* eslint-disable camelcase */
/* global addToPuzzle, HELPER_CROSS, PEN_ARROWS, PEN_CELL_CIRCLE, PEN_CELL_CROSS, PEN_DOT, PEN_STYLES, penSymbol, UNDRAWN */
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
})
