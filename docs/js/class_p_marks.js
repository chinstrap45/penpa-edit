// The engine's Composite tools that mark cells and their edges for one genre (Yajilin to Magnets): methods of Puzzle, added by `addToPuzzle` (class_p.js).
/* eslint-disable camelcase, eqeqeq, no-redeclare, no-var */
/* global addToPuzzle */

addToPuzzle(class {
  re_combi_yajilin (num) {
    this.start_drag(num)
    this.redraw()
  }

  re_combi_yajilin_move (num) {
    if (this.drawing_mode != -1 && this.point[num].type === 0) {
      let dot
      if (this.drawing_mode === 5 && num != this.last) {
        dot = () => {
          if (!this.layer.surface[num] && !this.layer.symbol[num]) this.putMark('symbol', num, [8, 'ox_B', 1])
        }
      } else if (this.drawing_mode === 6 && num != this.last) {
        dot = () => {
          if (this.layer.symbol[num]) this.clearMark('symbol', num)
        }
      }
      if (dot) {
        dot()
        this.drag_step(num)
      } else if (this.drag_line(num, 'line', this.submode_style)) {
        this.loop_counter = true // to ignore cross feature when loop is drawn on mobile (to avoid accidental crosses)
      }
    }
  }

  re_combi_yajilin_up (num) {
    if (this.point[num].type === 0 && this.last === num && this.first === num) {
      if (!this.layer.surface[num] && !this.layer.symbol[num]) {
        this.set_surface(num, 1, undefined)
      } else if (this.layer.surface[num] === 1) {
        this.remove_surface(num)
        this.set_value('symbol', num, [8, 'ox_B', 1])
      } else {
        this.remove_value('symbol', num)
      }
    } else if (!this.loop_counter &&
            (this.point[num].type === 2 || this.point[num].type === 3 || this.point[num].type === 4)) {
      if (!this.layer.line[num]) { // Insert cross
        this.set_value('line', num, 98)
      } else if (this.layer.line[num] === 98) { // Remove Cross
        this.remove_value('line', num)
      }
    }
    this.reset_drag()
    this.loop_counter = false
    this.redraw()
  }

  re_combi_yajilin_up_reduced (num) {
    if (this.point[num].type === 0 && this.last === num && this.first === num) {
      if (!this.layer.surface[num] && !this.layer.symbol[num]) {
        this.set_surface(num, 1, undefined)
      } else if (this.layer.surface[num] === 1) {
        this.remove_surface(num)
      } else {
        this.remove_value('symbol', num)
        this.set_surface(num, 1, undefined)
      }
    }
    this.reset_drag()
    this.redraw()
  }

  re_combi_yajilin_downright (num) {
    if (this.point[num].type === 0) {
      if (!this.layer.surface[num] && !this.layer.symbol[num]) {
        this.set_value('symbol', num, [8, 'ox_B', 1])
        this.drawing_mode = 5 // placing dots
      } else if (this.layer.surface[num] === 1) {
        this.remove_surface(num)
        this.set_value('symbol', num, [8, 'ox_B', 1])
        this.drawing_mode = 5 // placing dots
      } else {
        this.remove_value('symbol', num)
        this.drawing_mode = 6 // removing dots
      }
    } else if (this.point[num].type === 2 || this.point[num].type === 3 || this.point[num].type === 4) {
      if (!this.layer.line[num]) { // Insert cross
        this.set_value('line', num, 98)
      } else if (this.layer.line[num] === 98) { // Remove Cross
        this.remove_value('line', num)
      }
    }
    this.last = num
  }

  re_combi_rassisillai (num) {
    this.start_drag(num)
    this.redraw()
  }

  re_combi_rassisillai_move (num) {
    if (this.drawing_mode != -1 && this.point[num].type === 0) {
      let shade
      if (this.drawing_mode === 5 && num != this.last) {
        shade = () => {
          if (!this.layer.surface[num]) this.set_surface(num, 7, undefined)
        }
      } else if (this.drawing_mode === 6 && num != this.last) {
        shade = () => {
          if (this.layer.surface[num]) this.remove_surface(num)
        }
      }
      if (shade) {
        shade()
        this.drag_step(num)
      } else {
        this.drag_line(num, 'line', this.submode_style)
      }
    }
  }

  re_combi_rassisillai_up (num) {
    if (this.point[num].type === 0 && this.last === num && this.first === num) {
      if (!this.layer.surface[num] && !this.layer.symbol[num]) {
        this.set_value('symbol', num, [1, 'ox_G', 1])
      } else if (this.layer.symbol[num] && this.layer.symbol[num][0] === 1) {
        this.remove_value('symbol', num)
        this.set_surface(num, 7, undefined)
      } else {
        this.remove_surface(num)
      }
    }
    this.reset_drag()
    this.redraw()
  }

  re_combi_rassisillai_up_reduced (num) {
    if (this.point[num].type === 0 && this.last === num && this.first === num) {
      if (!this.layer.surface[num] && !this.layer.symbol[num]) {
        this.set_value('symbol', num, [1, 'ox_G', 1])
      } else if (this.layer.surface[num] === 7) {
        this.remove_surface(num)
        this.set_value('symbol', num, [1, 'ox_G', 1])
      } else {
        this.remove_value('symbol', num)
      }
    }
    this.reset_drag()
    this.redraw()
  }

  re_combi_rassisillai_downright (num) {
    if (this.point[num].type === 0) {
      if (!this.layer.surface[num] && !this.layer.symbol[num]) {
        this.set_surface(num, 7, undefined)
        this.drawing_mode = 5 // placing shaded yellow
      } else if (this.layer.symbol[num] && this.layer.symbol[num][0] === 1) {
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
    this.start_drag(num)
    this.redraw()
  }

  re_combi_akari_move (num) {
    if (this.drawing_mode != -1 && this.point[num].type === 0) {
      let dot
      if (this.drawing_mode === 5 && num != this.last) {
        dot = () => {
          if (!this.layer.symbol[num]) this.putMark('symbol', num, [8, 'ox_B', 1])
        }
      } else if (this.drawing_mode === 6 && num != this.last) {
        dot = () => {
          if (this.layer.symbol[num]) this.clearMark('symbol', num)
        }
      }
      if (dot) {
        dot()
        this.drag_step(num)
      } else if (this.drag_line(num, 'line', 12)) {
        this.loop_counter = true // to ignore cross feature when loop is drawn on mobile (to avoid accidental crosses)
      }
    }
  }

  re_combi_akari_up (num) {
    if (this.point[num].type === 0 && this.last === num && this.first === num) {
      if (!this.layer.symbol[num]) {
        this.putMark('symbol', num, [3, 'sun_moon', 2])
      } else if (this.layer.symbol[num][0] === 3) { // bulb is present then delete and place a dot
        this.clearMark('symbol', num)
        this.putMark('symbol', num, [8, 'ox_B', 1])
      } else {
        this.clearMark('symbol', num)
      }
    } else if (!this.loop_counter &&
            (this.point[num].type === 2 || this.point[num].type === 3 || this.point[num].type === 4)) {
      if (!this.layer.line[num]) { // Insert cross
        this.putMark('line', num, 98)
      } else if (this.layer.line[num] === 98) { // Remove Cross
        this.clearMark('line', num)
      }
    }
    this.reset_drag()
    this.loop_counter = false
    this.redraw()
  }

  re_combi_akari_up_reduced (num) {
    if (this.point[num].type === 0 && this.last === num && this.first === num) {
      if (!this.layer.symbol[num]) {
        this.putMark('symbol', num, [3, 'sun_moon', 2])
      } else if (this.layer.symbol[num][0] === 3) { // bulb is present then delete and place a dot
        this.clearMark('symbol', num)
      } else {
        this.clearMark('symbol', num)
        this.putMark('symbol', num, [3, 'sun_moon', 2])
      }
    }
    this.reset_drag()
    this.redraw()
  }

  re_combi_akari_downright (num) {
    if (this.point[num].type === 0) {
      if (!this.layer.symbol[num]) {
        this.putMark('symbol', num, [8, 'ox_B', 1])
        this.drawing_mode = 5 // placing dots
      } else if (this.layer.symbol[num][0] === 3) { // bulb is present then delete and place a dot
        this.clearMark('symbol', num)
        this.putMark('symbol', num, [8, 'ox_B', 1])
        this.drawing_mode = 5 // placing dots
      } else {
        this.clearMark('symbol', num)
        this.drawing_mode = 6 // removing dots
      }
    } else if (this.point[num].type === 2 || this.point[num].type === 3 || this.point[num].type === 4) {
      if (!this.layer.line[num]) { // Insert cross
        this.putMark('line', num, 98)
      } else if (this.layer.line[num] === 98) { // Remove Cross
        this.clearMark('line', num)
      }
    }
    this.last = num
  }

  re_combi_hashi (num) {
    this.start_drag(num)
  }

  re_combi_hashi_move (num) {
    if (this.drawing_mode != -1 && this.point[num].type === 0) {
      const held = this.layer.line[this.line_key(num, this.last)]
      this.drag_line(num, 'line', held === 3 || held === 30 ? 30 : 3)
    }
  }

  re_combi_hashi_up (num) {
    if (this.point[num].type === 0 && this.last === num && this.first === num) {
      if (!this.layer.symbol[num]) {
        this.putMark('symbol', num, [4, 'ox_G', 2])
      } else if (this.layer.symbol[num][0] === 4) {
        this.clearMark('symbol', num)
      }
    }
    this.reset_drag()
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
      this.drag_line(num, 'line', 40)
    } else if (this.drawing_mode != -1 && this.drawing_move === 1 && this.point[num].type === 1) {
      this.drag_line(num, 'lineE', 3)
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
        if (this.layer.symbol[num] && this.layer.symbol[num][0] === 8) {
          this.drawing_mode = 3
        } else if (this.layer.symbol[num] && this.layer.symbol[num][0] === 7) {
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
        if (this.layer.symbol[num] && this.layer.symbol[num][0] === 7) {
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
        if (this.layer.symbol[num]) {
          this.clearMark('symbol', num)
          this.redraw()
        }
        this.last = -1
      } else if (this.drawing_mode === 4) {
        if (!this.layer.symbol[num] || this.layer.symbol[num][0] !== 7) {
          this.putMark('symbol', num, [7, 'battleship_B', 2])
          this.redraw()
        }
        this.last = -1
      } else if (this.drawing_mode === 3) {
        if (!this.layer.symbol[num] || this.layer.symbol[num][0] !== 8) {
          this.putMark('symbol', num, [8, 'battleship_B', 2])
          this.redraw()
        }
        this.last = -1
      } else if (this.drawing_mode === 2) {
        if (!this.layer.symbol[num] || this.layer.symbol[num][0] !== 7) {
          this.putMark('symbol', num, [7, 'battleship_B', 2])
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
        if (!this.layer.symbol[this.last] || this.layer.symbol[this.last][0] !== a[battleshipdirection]) {
          this.putMark('symbol', this.last, [a[battleshipdirection], 'battleship_B', 2])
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
        if (!this.layer.symbol[cell]) {
          this.putMark('symbol', cell, [2, 'battleship_B', 2])
        } else if (this.layer.symbol[cell][0] === 2) {
          this.putMark('symbol', cell, [1, 'battleship_B', 2])
        } else if (this.layer.symbol[cell][0] === 1) {
          this.putMark('symbol', cell, [8, 'battleship_B', 2])
        } else {
          this.clearMark('symbol', cell)
        }
      } else if (this.drawing_mode == 5 && (this.last === num)) {
        this.clearMark('symbol', num)
      } else if (this.drawing_mode == 4 && (this.last === num)) {
        this.putMark('symbol', num, [7, 'battleship_B', 2])
      } else if (this.drawing_mode == 3 && (this.last === num)) {
        this.putMark('symbol', num, [7, 'battleship_B', 2])
      } else if (this.drawing_mode == 2 && (this.last === num)) {
        this.clearMark('symbol', num)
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
    const symbol = this.layer.symbol
    const type = this.point[num].type
    if (type === 0) {
      if (!symbol[num]) {
        this.undoredo_counter = this.undoredo_counter + 1 // caneff: never reuses a group id (#1040)
        if (clearsNeighbours) {
          for (const near of this.get_neighbors(num)) {
            if (symbol[near]) this.clearMark('symbol', near, this.undoredo_counter)
          }
        }
        this.putMark('symbol', num, marks[0], this.undoredo_counter)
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
        if (!this.layer.symbol[num]) {
          this.putMark('symbol', num, [0, 'star', 2])
          this.drawing_mode = 1
        } else {
          this.clearMark('symbol', num)
          this.drawing_mode = 2
        }
        this.redraw()
        break
      case 1:
      case 2:
      case 3:
      case 4:
        if (!this.layer.symbol[num]) {
          this.putMark('symbol', num, [12, 'circle_SS', 2])
        } else {
          this.clearMark('symbol', num)
        }
        this.redraw()
        break
    }
  }

  re_combi_star_move (num) {
    if (this.point[num].type === 0) {
      if (this.drawing_mode === 1 &&
                (!this.layer.symbol[num] || this.layer.symbol[num][0] != 0)) {
        this.putMark('symbol', num, [0, 'star', 2])
      } else if (this.drawing_mode === 2 && this.layer.symbol[num]) {
        this.clearMark('symbol', num)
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

  re_combi_tents (num) {
    this.start_drag(num)
    this.redraw()
  }

  re_combi_tents_move (num) {
    if (this.drawing_mode != -1 && this.point[num].type === 0) {
      this.drag_line(num, 'line', this.submode_style)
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
      if (!this.layer.symbol[num]) {
        this.putMark('symbol', num, firstsymbol)
      } else if (this.layer.symbol[num][0] === firstsymbol[0]) {
        this.putMark('symbol', num, secondsymbol)
      } else {
        this.clearMark('symbol', num)
      }
    }
    this.reset_drag()
    this.redraw()
  }

  re_combi_magnets (num) {
    if (!this.layer.symbol[num] && this.layer.surface[num] != 1) {
      this.set_value('symbol', num, [2, 'math_G', 2])
    } else if (this.layer.symbol[num] && this.layer.symbol[num][0] === 2) {
      this.set_value('symbol', num, [3, 'math_G', 2])
    } else if (this.layer.symbol[num] && this.layer.symbol[num][0] === 3) {
      this.remove_value('symbol', num)
      this.set_surface(num, 1, undefined)
    } else if (this.layer.surface[num] && this.layer.surface[num] == 1) {
      this.remove_surface(num)
    }
    this.redraw()
  }

  re_combi_magnets_downright (num) {
    if (!this.layer.symbol[num] && this.layer.surface[num] != 1) {
      this.set_surface(num, 1, undefined)
    } else if (this.layer.symbol[num] && this.layer.symbol[num][0] === 2) {
      this.remove_value('symbol', num)
    } else if (this.layer.symbol[num] && this.layer.symbol[num][0] === 3) {
      this.set_value('symbol', num, [2, 'math_G', 2])
    } else if (this.layer.surface[num] && this.layer.surface[num] == 1) {
      this.remove_surface(num)
      this.set_value('symbol', num, [3, 'math_G', 2])
    }
    this.redraw()
  }
})
