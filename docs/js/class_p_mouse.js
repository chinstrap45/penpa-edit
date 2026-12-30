// The engine's mouse input: methods of Puzzle, added by `addToPuzzle` (class_p.js).
/* eslint-disable camelcase, eqeqeq, no-redeclare, no-var */
/* global addToPuzzle, infoMsg, isAltKeyHeld, isShiftKeyHeld */
addToPuzzle(class {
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
})
