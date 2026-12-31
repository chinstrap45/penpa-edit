// The engine's pen tools, Draw, Draw dashed and Draw arrows: methods of Puzzle, added by `addToPuzzle` (class_p.js).
/* eslint-disable camelcase */
/* global addToPuzzle, DRAG_KINDS, HELPER_CROSS, PEN_ARROWS, PEN_CELL_CIRCLE, PEN_CELL_CROSS, PEN_DOT, PEN_STYLES, penSymbol, UNDRAWN */
const DASHED_LINE_STYLES = PEN_STYLES.pendash

// The bold dash: the thin one can hardly be seen on a black grid line.
const DASHED_EDGE_STYLE = 13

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

// In cells: how far a finger goes from where it landed, and then from the last point of its path, before a segment is drawn: √2 as far
// for a diagonal.
const FINGER_REACH = 0.7

// The slope a finger's way counts as a diagonal from, half way between a straight way and a diagonal.
const DIAGONAL_SLOPE = Math.SQRT2 - 1

// The cosine of how far a drag's first segment may turn from the way the finger went, so that one going out of the frame draws nothing
// along it.
const FIRST_SEGMENT_AHEAD = 0.5

// In cells: how far off its own way a finger may slide back.
const TRAIL_STEP = 0.4

// How a finger's drag is told a line from an edge (`pen_misfit`), in square cells but for the weights. They are chosen with
// test/finger-guess-rates.mjs, whose finger's error is assumed, and are to be set again from a real finger's drags.
// What the start counts, beside how far the finger is now to the side of the path.
const START_WEIGHT = 1.1

// What the place along the path where the finger is now counts: less, as a finger on its way is half the time nearer the other kind's point.
const ALONG_WEIGHT = 0.3

// What each place of the finger's trail counts, times how many there are, so that a long way outweighs where it started.
const TRAIL_WEIGHT = 0.025

// How much worse the kind drawn last may fit and still be the one drawn.
const LEAN = 0.27

// How much better the other kind must fit for a drag to turn into it.
const FLIP_MARGIN = 0.03

// After so many turns the margin is a little more than the finger's place along the path can make up, a quarter of its weight, so that a
// steady drag in a close call keeps its kind. It grows with each turn after that.
const EASY_TURNS = 3
const SETTLED_MARGIN = 0.3 * ALONG_WEIGHT

// How far the finger goes from where the drag last turned before it can turn again, in cells and at least in pixels, so that one that is
// held or trembles there does not flicker.
const FLIP_STEP = 0.2
const FLIP_STEP_PX = 8

addToPuzzle(class {
  // caneff: the pen tools (#1277). `first` is the place pressed, `last` the cell a line has reached or the corner an edge line has
  // (#1335), and `drawing_mode` is UNDRAWN until the first segment makes it 1, drawing, or 0, erasing. `pen_sweep` is the right
  // button's: where it was pressed, where it was last seen, the place pressed, and whether it has gone far enough to be a drag.
  mouse_pen (x, y, num) {
    const [cells, corners] = this.types
    const undo = this.layer.command_undo.__a
    const recorded = undo.length
    if (this.mouse_mode === 'down_left') {
      this.pen_sweep = null
      this.first = this.tapped ?? this.pen_place(x, y)
      const starts_edges = !this.pen_draws_arrows() && this.pen_is_grid_corner(this.first)
      this.last = starts_edges ? this.first : this.nearest_on_grid(x, y, cells)
      // The page asks for the nearest point of these types: one outside the frame would end the drag where an edge line follows the frame.
      if (starts_edges) this.type = corners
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
      } else if (this.drawing_mode !== -1 && num !== this.last && (this.pen_draws_edges() ? corners : cells).includes(this.point[num].type)) {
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
      this.pen_end_drag()
      this.reset_drag()
      this.type = this.type_set()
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

  pen_is_grid_line (key) {
    return key in this.frame
  }

  pen_is_grid_corner (place) {
    const [, corners] = this.types
    const { type, adjacent } = this.point[place]
    return corners.includes(type) && adjacent.some((next) => this.pen_is_grid_line(this.line_key(place, next)))
  }

  // Whether the drag under way draws edge lines: its path has reached a corner, and not a cell.
  pen_draws_edges () {
    const [, corners] = this.types
    return corners.includes(this.point[this.last]?.type)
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

  // The edge an arrow segment's arrowhead is on; undefined for a diagonal and for an edge line, which have none.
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
    const foreign = ['symbol', 'line'].some((feature) => this.layer[feature][place] && !own(feature))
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

  // From the cell or corner the line has reached to `num`.
  pen_segment (num) {
    const feature = this.pen_draws_edges() ? 'lineE' : 'line'
    const key = this.line_key(this.last, num)
    if (feature === 'lineE' && !this.pen_is_grid_line(key)) return // a slant across a cell, or a way out of the frame
    if (this.mode.qa === 'pu_a' && this.pu_q[feature][key]) return // a given
    const picked = this.mode[this.mode.qa].combi[1]
    const style = this.pen_style_on(feature, picked)
    const held = this.layer[feature][key]
    const arrows = this.pen_draws_arrows()
    const edge = this.pen_edge(key)
    const own_kind = arrows ? 'arrows' : this.pen_style_kind(style)
    // A given mark keeps the arrowhead off its edge, so there Draw arrows' own segment is a solid one.
    const bare = arrows && this.pen_is_taken(edge) && this.pen_style_kind(held) === 'solid'
    const is_own = held !== undefined && (bare || this.pen_line_kind(feature, key) === own_kind)
    if (this.drawing_mode === UNDRAWN) {
      this.drawing_mode = is_own ? 0 : 1
    }
    if (this.drawing_mode === 0 && is_own) {
      this.pen_erase_segment(feature, key)
    } else if (this.drawing_mode === 1) {
      if (!is_own) {
        this.editEntry(feature, key, 0, () => {
          this.drawLine(feature, key, style)
          // The page's picker starts at the picked style's own colour, which is no custom one.
          if (this.custom_colors_on && tinycolor.equals(this.get_customcolor(), CustomColor.default_line_style_color(picked))) {
            delete this[this.mode.qa + '_col'][feature][key]
          }
        })
      }
      if (arrows) {
        this.pen_point(edge, num)
      } else {
        this.pen_take_arrowhead(edge)
      }
    }
  }

  // A finger's drag with Draw or Draw dashed: the Drag rule (GLOSSARY.md). A track is the way it would draw as one kind: the cells or
  // corners of its `path`, for each the place the finger had when it was reached, the first being where it landed. `trail` is the finger's
  // own way, each place with the `lengths` the tracks' paths had there. `drawn` is the track on the board, as far as its first `length` points.
  pen_start_drag (x, y, pressed) {
    const [cells, corners] = this.types
    const tracks = [{ kind: DRAG_KINDS.lines, types: cells }, { kind: DRAG_KINDS.edges, types: corners }]
      .filter(({ kind }) => [kind, DRAG_KINDS.both].includes(Puzzle.dragKind))
      .map((track, index) => ({ ...track, index, path: [], places: [{ x, y }] }))
    const trail = [{ x, y, lengths: tracks.map(() => 0) }]
    this.pen_drag = { pressed, press: this.press, tracks, trail, slides_back: false, drawn: null, length: 0, kind: null, turns: 0, turned_at: null }
  }

  pen_drag_to (x, y) {
    if (this.drawing_mode === -1) return // ended under the finger, as by an Undo
    const { tracks, trail: [start] } = this.pen_drag
    this.pen_follow_finger(x, y)
    const has_left = Math.hypot(x - start.x, y - start.y) >= FINGER_REACH * this.size
    const is_back = ({ path }) => !has_left && path.length > 0 && path.length <= 2
    // The kind drawn may still have a segment more than the other when the finger is back; one with more has come round a loop.
    if (tracks.some(is_back) && this.pen_drag.drawn.path.length <= 3) this.pen_begin_again(x, y)
    tracks.filter(is_back).forEach((track) => this.pen_cut(track, 0))
    for (const track of tracks) {
      if (track.path.length) this.pen_go_on(track, x, y)
      else if (has_left) this.pen_start_path(track, x, y)
    }
    const track = this.pen_judge(x, y)
    if (track) this.pen_draw_track(track)
  }

  pen_begin_again (x, y) {
    const drag = this.pen_drag
    drag.tracks.forEach((track) => this.pen_cut(track, 0))
    this.pen_draw_track(drag.drawn)
    Object.assign(drag, { drawn: null, turned_at: { x, y } })
  }

  pen_end_drag () {
    const drag = this.pen_drag
    this.pen_drag = null
    // A drag taken back is still here at the next press's end.
    if (drag?.drawn && drag.press === this.press && this.press_is_newest_step()) {
      Object.assign(this, { finger_lean: drag.kind, leaning_press: this.press })
    }
  }

  // Before an Undo: one of the finger's drag just drawn says its kind was the wrong one.
  pen_heed_undo () {
    if (this.leaning_press && this.leaning_press === this.press && this.press_is_newest_step()) {
      this.finger_lean = this.finger_lean === DRAG_KINDS.lines ? DRAG_KINDS.edges : DRAG_KINDS.lines
    }
  }

  choose_drag_kind (kind) {
    Puzzle.dragKind = kind
    this.leaning_press = null
  }

  // Undefined before either kind has a path.
  pen_judge (x, y) {
    const drag = this.pen_drag
    const begun = drag.tracks.filter(({ path }) => path.length)
    const { turned_at } = drag
    const step = Math.max(FLIP_STEP * this.size, FLIP_STEP_PX)
    const has_just_turned = turned_at !== null && Math.hypot(x - turned_at.x, y - turned_at.y) < step
    // A drag that begins again where it was taken back keeps its kind there too.
    const current = drag.drawn ?? (has_just_turned ? begun.find(({ kind }) => kind === drag.kind) : undefined)
    if (has_just_turned && current) return current
    const [best, other] = begun
      .map((track) => ({ track, misfit: this.pen_misfit(track, x, y) - (track.kind === this.finger_lean ? LEAN : 0) }))
      .sort((a, b) => a.misfit - b.misfit)
    if (!current || !other || best.track === current) return best?.track
    const margin = drag.turns < EASY_TURNS ? FLIP_MARGIN : SETTLED_MARGIN * (drag.turns + 1 - EASY_TURNS)
    if (best.misfit + margin > other.misfit) return current
    Object.assign(drag, { turned_at: { x, y }, turns: drag.turns + 1 })
    return best.track
  }

  // How far the finger's whole way is from the track's path. Its end is measured from the nearest point the path has reached or could go
  // on to.
  pen_misfit ({ index, path, places: [start] }, x, y) {
    const { trail } = this.pen_drag
    const squared_far = (num, at) => (this.point[num].x - at.x) ** 2 + (this.point[num].y - at.y) ** 2
    const [before, last] = path.slice(-2)
    const nearest = this.pen_nearest_from(last, x, y)
    const [across, down] = ['x', 'y'].map((axis) => this.point[last][axis] - this.point[before][axis])
    const along = ((x - this.point[nearest].x) * across + (y - this.point[nearest].y) * down) ** 2 / (across ** 2 + down ** 2)
    const beside = squared_far(nearest, { x, y }) - along
    let off_path = 0
    for (const at of trail) {
      // The segments round the point the path had reached there are the near ones.
      const from = Math.min(Math.max(at.lengths[index] - 2, 0), path.length - 2)
      const off = this.pen_squared_off(path[from], path[from + 1], at.x, at.y)
      const off_next = from + 2 < path.length ? this.pen_squared_off(path[from + 1], path[from + 2], at.x, at.y) : off
      off_path += off_next < off ? off_next : off
    }
    return (START_WEIGHT * squared_far(path[0], start) + TRAIL_WEIGHT * trail.length * off_path + beside + ALONG_WEIGHT * along) / this.size ** 2
  }

  // The square of how far x, y is from the segment between two points. A long drag asks thousands of times a move.
  pen_squared_off (from, to, x, y) {
    const a = this.point[from]
    const [across, down] = [this.point[to].x - a.x, this.point[to].y - a.y]
    const part = ((x - a.x) * across + (y - a.y) * down) / (across ** 2 + down ** 2)
    const along = part < 0 ? 0 : part > 1 ? 1 : part
    return (a.x + along * across - x) ** 2 + (a.y + along * down - y) ** 2
  }

  pen_go_on (track, x, y) {
    const { path, places } = track
    const { slides_back } = this.pen_drag
    const next = this.pen_next_point(track, x, y)
    const left = slides_back ? this.pen_length_left(track, x, y) : path.length
    const length = left === path.length && left > 2 && next === path.at(-2) ? left - 1 : left
    if (length < path.length) {
      this.pen_cut(track, length)
    } else if (next !== null && next !== path.at(-2) && !slides_back) {
      path.push(next)
      places.push({ x, y })
    }
  }

  pen_cut ({ path, places }, length) {
    path.length = length
    places.length = Math.max(1, length)
  }

  // Keeps the finger's trail, and whether it goes back the way it came. The path alone cannot tell: on a slant the way back is nearer other cells.
  pen_follow_finger (x, y) {
    const drag = this.pen_drag
    const { trail, tracks } = drag
    const far = (place) => Math.hypot(x - place.x, y - place.y)
    while (trail.length > 1 && far(trail.at(-2)) < far(trail.at(-1))) {
      trail.pop()
      drag.slides_back = true
    }
    if (far(trail.at(-1)) >= TRAIL_STEP * this.size) {
      trail.push({ x, y, lengths: tracks.map(({ path }) => path.length) })
      drag.slides_back = false
    }
  }

  // How much of the path a finger that slides back leaves: up to the nearest place where it reached a point, of those since the end of its
  // trail, so that a path that crosses itself keeps its loop.
  pen_length_left ({ index, places }, x, y) {
    const far = ({ x: at_x, y: at_y }) => Math.hypot(x - at_x, y - at_y)
    let nearest = Math.max(1, this.pen_drag.trail.at(-1).lengths[index] - 1)
    for (let i = nearest + 1; i < places.length; i++) {
      if (far(places[i]) <= far(places[nearest])) nearest = i
    }
    return nearest + 1
  }

  pen_start_path ({ types, path, places }, x, y) {
    this.first = -1 // a finger that comes back from here is no tap
    const [start] = places
    if (!this.pen_has_reached(start, x, y, Puzzle.dragKind !== DRAG_KINDS.edges)) return
    const from = this.nearest_on_grid(start.x, start.y, types)
    if (Puzzle.host.hidesPoint(from)) return
    const far = (num) => Math.hypot(this.point[num].x - x, this.point[num].y - y)
    const ahead = this.pen_neighbours(from).filter((to) => this.pen_is_ahead(from, to, x - start.x, y - start.y))
    if (!ahead.length) return
    path.push(from, ahead.reduce((a, b) => far(b) < far(a) ? b : a))
    places.push({ x, y })
  }

  pen_is_ahead (from, to, across, down) {
    const [x, y] = ['x', 'y'].map((axis) => this.point[to][axis] - this.point[from][axis])
    return x * across + y * down >= FIRST_SEGMENT_AHEAD * Math.hypot(x, y) * Math.hypot(across, down)
  }

  pen_has_reached (from, x, y, has_diagonals) {
    const [across, down] = [Math.abs(x - from.x), Math.abs(y - from.y)]
    const is_diagonal = has_diagonals && Math.min(across, down) > DIAGONAL_SLOPE * Math.max(across, down)
    return Math.hypot(across, down) >= FINGER_REACH * this.size * (is_diagonal ? Math.SQRT2 : 1)
  }

  // Null while the last point of the path is still the nearest, as when the finger leaves the frame.
  pen_next_point ({ kind, path }, x, y) {
    const last = path.at(-1)
    if (!this.pen_has_reached(this.point[last], x, y, kind === DRAG_KINDS.lines)) return null
    const nearest = this.pen_nearest_from(last, x, y)
    return nearest === last ? null : nearest
  }

  // The nearest to x, y of the place and where a segment from it can go.
  pen_nearest_from (place, x, y) {
    const far = (num) => Math.hypot(this.point[num].x - x, this.point[num].y - y)
    return [place, ...this.pen_neighbours(place)].reduce((a, b) => far(b) < far(a) ? b : a)
  }

  // Where a segment from the place can go: a cell's eight neighbours in the frame that the page shows, or the corners along its grid lines.
  pen_neighbours (place) {
    const [cells] = this.types
    const { type, adjacent, adjacent_dia } = this.point[place]
    return cells.includes(type)
      ? [...adjacent, ...adjacent_dia].filter((next) => !this.cellsoutsideFrame.includes(next) && !Puzzle.host.hidesPoint(next))
      : adjacent.filter((next) => this.pen_is_grid_line(this.line_key(place, next)))
  }

  // Unless the path has only grown, the drag is drawn anew, so what is taken back or flipped away leaves what an earlier segment or
  // mark had there, and no undo step.
  pen_draw_track (track) {
    const drag = this.pen_drag
    const { path } = track
    const length = track === drag.drawn ? drag.length : 0
    if (path.length === length) return
    const goes_on = path.length > length && (length > 0 || drag.length === 0)
    if (!goes_on) {
      this.rewind_finger()
      this.drawing_mode = UNDRAWN
    }
    const reached = goes_on ? Math.max(1, length) : 1
    this.last = path[reached - 1] ?? drag.pressed
    for (const next of path.slice(reached)) {
      this.pen_segment(next)
      this.last = next
    }
    Object.assign(drag, { drawn: track, length: path.length, kind: track.kind })
    this.redraw()
  }

  // The arrowhead on the edge between the cell the line has reached and `num`, pointing at `num`.
  pen_point (edge, num) {
    const [[version]] = this.re_combi_linedir_stroke(this.last, num)
    const mark = this.pen_marks(edge).find((each) => each.mark === 'arrowhead' && each.value[0] === version)
    if (this.pen_mark_at(edge) !== mark && !this.pen_is_taken(edge)) {
      this.pen_set(edge, mark)
    }
  }

  pen_erase_segment (feature, key) {
    this.pen_take_arrowhead(this.pen_edge(key))
    this.remove_value(feature, key, true)
  }

  pen_style_kind (style) {
    return DASHED_LINE_STYLES.includes(style) ? 'dashed' : 'solid'
  }

  pen_style_on (feature, style) {
    return feature === 'lineE' && this.pen_style_kind(style) === 'dashed' ? DASHED_EDGE_STYLE : style
  }

  // A segment with an arrowhead on its edge is Draw arrows', either way round and in any style.
  pen_line_kind (feature, key) {
    return this.pen_has_arrowhead(this.pen_edge(key)) ? 'arrows' : this.pen_style_kind(this.layer[feature][key])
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
        this.pen_erase_line(this.point[place].x, this.point[place].y, ['line'])
      }
      if (this.pen_mark_at(place)) {
        this.pen_set(place)
      }
      this.pen_erase_line(at_x, at_y)
    }
    sweep.at = [x, y]
  }

  // The whole connected line or edge line, of one kind and colour, nearest to x, y and within reach of it. Givens are on their own layer.
  pen_erase_line (x, y, features = this.pen_draws_arrows() ? ['line'] : ['line', 'lineE']) {
    const segments = features.flatMap((feature) => Object.entries(this.layer[feature])
      .filter(([key, style]) => key.includes(',') && style !== HELPER_CROSS)
      .map(([key, style]) => ({ feature, key, style })))
    const distance = ({ key }) => Math.sqrt(this.pen_squared_off(...key.split(','), x, y))
    let hit = null
    let least = PEN_LINE_REACH * this.size
    for (const segment of segments) {
      const far = distance(segment)
      if (far <= least) {
        hit = segment
        least = far
      }
    }
    if (hit === null) return
    // The two dashes' own colours differ, and a thin dashed edge goes with a bold one.
    const look = ({ feature, key, style }) => [feature, this.pen_line_kind(feature, key),
      (this.custom_colors_on && this[this.mode.qa + '_col'][feature][key]) || CustomColor.default_line_style_color(this.pen_style_on(feature, style))].join()
    const wanted = look(hit)
    const alike = segments.filter((segment) => look(segment) === wanted)
    const ends = new Set(hit.key.split(','))
    const joined = new Set()
    // A Set's loop reaches what is added to it on the way.
    for (const end of ends) {
      for (const segment of alike.filter(({ key }) => key.split(',').includes(end))) {
        joined.add(segment)
        segment.key.split(',').forEach((num) => ends.add(num))
      }
    }
    joined.forEach(({ feature, key }) => this.pen_erase_segment(feature, key))
  }
})
