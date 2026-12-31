// The engine's Composite tool that draws a line and its arrowheads (`linedir`): methods of Puzzle, added by `addToPuzzle` (class_p.js).
/* eslint-disable camelcase, eqeqeq, no-redeclare, no-var */
/* global addToPuzzle */
const LINEDIR_EDGE_PRESSED = 57 // caneff: drawing_mode while a right press on an edge is neither a click nor a stroke yet

addToPuzzle(class {
  re_combi_linedir (num) {
    this.start_drag(num)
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
      const qa = this.layer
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
      this.drag_line(num, 'line', 3)
    } else if ((horizontal || vertical) && (this.ondown_key === 'mousedown')) {
      // Modes
      // 56 - insert cross
      // 55 - delete cross and Insert updir
      // 54 - delete updir and insert downdir
      // 53 - delete cross and insert leftdir
      // 52 - delete leftdir and insert rightdir
      // 50 - delete last symbol
      if (this.drawing_mode == 56) {
        if (!this.layer.symbol[num] && !this.layer.line[num]) { // Insert cross
          this.putMark('line', num, 98)
        }
      } else if (this.drawing_mode == 50) {
        if (this.layer.line[num] === 98) { // Remove Cross
          this.clearMark('line', num)
        } else if (this.layer.symbol[num]) { // Remove Symbol
          this.clearMark('symbol', num)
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
      if (!this.layer.line[num] && !this.layer.symbol[num]) { // Insert cross
        this.putMark('line', num, 98)
        this.drawing_mode = 56
      } else if (this.layer.line[num] === 98) { // Remove Cross
        this.clearMark('line', num)
        this.putMark('symbol', num, updir)
        this.drawing_mode = 55
      } else if (this.layer.symbol[num][0] === updir[0]) { // symbol in other direction
        this.putMark('symbol', num, downdir)
        this.drawing_mode = 54
      } else { // Remove symbol
        this.clearMark('symbol', num)
        this.drawing_mode = 50
      }
    } else if (vertical) {
      if (!this.layer.line[num] && !this.layer.symbol[num]) { // Insert cross
        this.putMark('line', num, 98)
        this.drawing_mode = 56
      } else if (this.layer.line[num] === 98) { // Remove Cross
        this.clearMark('line', num)
        this.putMark('symbol', num, leftdir)
        this.drawing_mode = 53
      } else if (this.layer.symbol[num][0] === leftdir[0]) { // Symbol in other direction
        this.putMark('symbol', num, rightdir)
        this.drawing_mode = 52
      } else { // Remove symbol
        this.clearMark('symbol', num)
        this.drawing_mode = 50
      }
    } else {
      this.start_drag(num)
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
        if (!this.layer.line[side] && !this.layer.symbol[side]) { // Insert symbol
          this.putMark('symbol', side, arrowdir)
        } else if (this.layer.line[side]) { // If cross, delete cross and insert symbol
          this.clearMark('line', side)
          this.putMark('symbol', side, arrowdir)
        } else if (this.layer.symbol[side]) { // If symbol in wrong direction, update symbol
          if (this.layer.symbol[side][0] !== arrowdir[0]) {
            this.putMark('symbol', side, arrowdir)
          } else {
            this.clearMark('symbol', side)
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
})
