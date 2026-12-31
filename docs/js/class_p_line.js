// The engine's mouse input for Line, Edge and Wall: methods of Puzzle, added by `addToPuzzle` (class_p.js).
/* eslint-disable camelcase, eqeqeq, no-redeclare, no-var */
/* global addToPuzzle */

addToPuzzle(class {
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
    this.dragLine('line', num)
  }

  // Line and Edge differ only in their `store` and in two of their Sub-modes.
  dragLine (store, num) {
    if (this.mouse_mode === 'down_left') {
      this.drawing = true
      this.drawing_mode = 100
      this.last = num
    } else if (this.mouse_mode === 'move') {
      const inside = this.types[store === 'line' ? 0 : 1]
      if (this.submode != '2' || inside.indexOf(this.point[num].type) !== -1) { // Not diagonal or diagonally inside
        this.dragSegment(store, num)
        this.last = num
      }
    } else if (this.mouse_mode === 'up' || this.mouse_mode === 'out') {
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

  dragSegment (store, num) {
    if (this.drawing && this.last != num) {
      let [submode, line_style] = [this.submode, this.submode_style]
      const point = this.point[num]
      const last = parseInt(this.last)
      let array = store
      let joins = false
      if (submode === '1') {
        joins = point.adjacent.indexOf(last) != -1
      } else if (submode === '2') {
        joins = point.adjacent.indexOf(last) != -1 || point.adjacent_dia.indexOf(last) != -1
      } else if (submode === '5' && store === 'line') { // centerline
        joins = point.neighbor.indexOf(last) != -1
      } else if (submode === '5') { // Edge: erase a frame edge
        joins = point.adjacent.indexOf(last) != -1
        array = 'deletelineE'
        line_style = 1
      } else if (submode === '6' && store === 'lineE') { // half edge
        joins = point.edge_to_vertex.indexOf(last) != -1
      }
      if (joins) {
        this.re_line(array, this.line_key(num, this.last), line_style)
      }
      this.redraw()
    }
  }

  mouse_linefree (x, y, num) {
    this.dragLineFree('line', num)
  }

  dragLineFree (store, num) {
    if (this.mouse_mode === 'down_left') {
      this.drawing = true
      this.drawing_mode = this.submode_style
      this.last = num
      this.freelinecircle_g[0] = num
      this.redraw() // This is needed so that the circle appears for aid
    } else if (this.mouse_mode === 'move') {
      if (this.drawing && this.last != num) {
        this.freelinecircle_g[1] = num
        this.redraw() // This is needed so that the circle appears for aid
      }
    } else if (this.mouse_mode === 'up' || this.mouse_mode === 'out') {
      if (this.mouse_mode === 'up') this.lineUpFree(store, num)
      this.drawing = false
      this.freelinecircle_g = [-1, -1]
      this.last = -1
      this.drawing_mode = -1
      this.redraw()
    }
  }

  lineUpFree (store, num) {
    if (num != this.last && this.last != -1) {
      const lines = this.split_line(store, this.line_key(num, this.last))
      let update = this.line_change(store, lines, this.drawing_mode)
      const style = this.submode_style

      if (!((update.length === 0 && lines.length === 1) || update.length === 1)) {
        this.undoredo_counter = this.undoredo_counter + 1
      }

      if (update.length === 0) {
        this.drawing_mode = 0
        update = lines
      }

      for (let i = 0; i < update.length; i++) {
        this.re_line(store, update[i], style, this.undoredo_counter)
      }
    }
  }

  mouse_lineX (x, y, num) {
    if (this.mouse_mode === 'down_left') {
      this.crossLine('line', num)
    }
  }

  crossLine (store, num) {
    if (this.layer[store][num] === 98) { // Cross mark (x)
      this.editEntry(store, num, 0, () => this.eraseLine(store, num))
    } else {
      this.editEntry(store, num, 0, () => this.drawLine(store, num, 98))
    }
    this.redraw()
  }

  /// ///////////////////////
  // lineE
  /// ///////////////////////

  mouse_lineE (x, y, num) {
    this.dragLine('lineE', num)
  }

  mouse_lineEfree (x, y, num) {
    this.dragLineFree('lineE', num)
  }

  mouse_lineEX (x, y, num) {
    if (this.mouse_mode === 'down_left') {
      this.crossLine('lineE', num)
    }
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
})
