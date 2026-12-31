// The engine's Composite tools: `mouse_combi`, which picks the tool, and the tools that draw dots, lines, edges and arrows: methods of Puzzle, added by `addToPuzzle` (class_p.js).
/* eslint-disable camelcase, eqeqeq, no-redeclare, no-var */
/* global addToPuzzle, PEN_STYLES, STAR_DOTS_DISABLED, STAR_DOTS_LOW */

addToPuzzle(class {
  // A drag's step joins two cells only when they are neighbours.
  drag_line (num, feature, style) {
    const joins = this.point[num].adjacent.indexOf(parseInt(this.last)) != -1
    if (joins) this.re_line(feature, this.line_key(num, this.last), style)
    this.drag_step(num)
    return joins
  }

  drag_step (num) {
    this.last = num
    this.redraw()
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
    switch (this.submode) {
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
      switch (this.submode) {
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
      switch (this.submode) {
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
          this.re_combi_star_downright(num) // caneff: Mines draws as Star does
          break
        case 'battleship':
          this.re_combi_battleship_downright(num)
          break
      }
    } else if (this.mouse_mode === 'move') {
      switch (this.submode) {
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
        case 'tents':
          this.re_combi_tents_move(num)
          break
        case 'star':
        case 'mines':
        case 'doublemines':
          this.re_combi_star_move(num) // caneff: Mines draws as Star does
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
      switch (this.submode) {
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

  re_combi_blpo (num) {
    this.drawing_mode = -1 // caneff: a press that changes nothing leaves the drag nothing to draw (#1237)
    if (!this.layer.surface[num] && !this.layer.symbol[num]) {
      this.set_surface(num, 1, undefined)
      this.drawing_mode = 1
    } else if (this.layer.surface[num] === 1) {
      this.remove_surface(num)
      this.set_value('symbol', num, [8, 'ox_B', 2])
      this.drawing_mode = 2
    } else if (this.layer.symbol[num]?.[0] === 8) { // caneff: a cell shaded in another colour may have no symbol (#1237)
      this.remove_value('symbol', num)
      this.drawing_mode = 0
    }
    this.redraw()
  }

  re_combi_blpo_downright (num) {
    this.drawing_mode = -1 // caneff: as on the left press (#1237)
    if (!this.layer.surface[num] && !this.layer.symbol[num]) {
      this.set_value('symbol', num, [8, 'ox_B', 2])
      this.drawing_mode = 2
    } else if (this.layer.surface[num] === 1) {
      this.remove_surface(num)
      this.drawing_mode = 0
    } else if (this.layer.symbol[num] && this.layer.symbol[num][0] === 8) {
      this.remove_value('symbol', num)
      this.set_surface(num, 1, undefined)
      this.drawing_mode = 1
    }
    this.redraw()
  }

  re_combi_blpo_move (num) {
    if (num != this.last) {
      if (this.drawing_mode === 1) {
        if (this.layer.symbol[num]) { this.remove_value('symbol', num) }
        this.set_surface(num, 1, undefined)
      } else if (this.drawing_mode === 2) {
        if (this.layer.surface[num]) { this.remove_surface(num) }
        this.set_value('symbol', num, [8, 'ox_B', 2])
      } else if (this.drawing_mode === 0) {
        if (this.layer.surface[num]) { this.remove_surface(num) }
        if (this.layer.symbol[num]) { this.remove_value('symbol', num) }
      }
      this.last = num
    }
    this.redraw()
  }

  re_combi_blwh (num) {
    if ((this.mode.qa === 'pu_q') || (this.mode.qa === 'pu_a' && !this.pu_q.symbol[num])) {
      if (!this.layer.symbol[num]) {
        this.putMark('symbol', num, [1, 'circle_M', 2])
        this.drawing_mode = 1
      } else if (this.layer.symbol[num][0] === 1) {
        this.putMark('symbol', num, [2, 'circle_M', 2])
        this.drawing_mode = 2
      } else if (this.layer.symbol[num][0] === 2) {
        this.clearMark('symbol', num)
        this.drawing_mode = 0
      }
      this.redraw()
    }
  }

  re_combi_blwh_downright (num) {
    if ((this.mode.qa === 'pu_q') || (this.mode.qa === 'pu_a' && !this.pu_q.symbol[num])) {
      if (!this.layer.symbol[num]) {
        this.putMark('symbol', num, [2, 'circle_M', 2])
        this.drawing_mode = 2
      } else if (this.layer.symbol[num][0] === 2) {
        this.putMark('symbol', num, [1, 'circle_M', 2])
        this.drawing_mode = 1
      } else if (this.layer.symbol[num][0] === 1) {
        this.clearMark('symbol', num)
        this.drawing_mode = 0
      }
      this.redraw()
    }
  }

  re_combi_blwh_move (num) {
    if ((this.mode.qa === 'pu_q') || (this.mode.qa === 'pu_a' && !this.pu_q.symbol[num])) {
      if (this.drawing_mode === 1) {
        this.putMark('symbol', num, [1, 'circle_M', 2])
      } else if (this.drawing_mode === 2) {
        this.putMark('symbol', num, [2, 'circle_M', 2])
      } else if (this.drawing_mode === 0) {
        if (this.layer.symbol[num]) {
          this.clearMark('symbol', num)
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
        if (this.layer.symbol[this.last] && this.layer.symbol[this.last][0] === arrowdirection && this.layer.symbol[this.last][1] === 'tri') {
          delete this.layer.symbol[this.last]
        } else {
          this.layer.symbol[this.last] = [arrowdirection, 'tri', 1]
        }
      })
      this.drawing_mode = -1
      this.last = -1
      this.redraw()
    }
  }

  re_combi_shaka_up (num) {
    if (this.types[0].indexOf(this.point[num].type) !== -1 && this.last === num) {
      if (!this.layer.symbol[num] || (this.layer.symbol[num] && this.layer.symbol[num][1] === 'tri')) {
        this.putMark('symbol', num, [8, 'ox_B', 2])
      } else if (this.layer.symbol[num] && this.layer.symbol[num][0] === 8) {
        this.clearMark('symbol', num)
      }
      this.redraw()
    }
    this.drawing_mode = -1
    this.last = -1
  }

  re_combi_linex (num) {
    this.start_drag(num)
    this.redraw()
  }

  re_combi_linex_move (num) {
    if (this.drawing_mode != -1 &&
            this.mouse_click !== 2 &&
            this.types[0].indexOf(this.point[num].type) !== -1) {
      this.drag_line(num, 'line', this.submode_style)
    } else if ((this.types[2].indexOf(this.point[num].type) !== -1) && (this.ondown_key === 'mousedown')) {
      if (this.drawing_mode == 52) {
        if (!this.layer.line[num]) { // Insert cross
          this.putMark('line', num, 98)
        }
      } else if (this.drawing_mode == 50) {
        if (this.layer.line[num] === 98) { // Remove Cross
          this.clearMark('line', num)
        }
      }
      this.redraw()
    }
  }

  re_combi_lineox (num) {
    this.start_drag(num)
  }

  re_combi_lineox_move (num) {
    if (this.drawing_mode != -1 && this.types[0].indexOf(this.point[num].type) !== -1) {
      // To track if user is drawing line or just placing symbols
      if (this.drag_line(num, 'line', this.submode_style)) this.linedrawing = true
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
      if (!this.layer.symbol[num]) {
        this.putMark('symbol', num, firstsymbol)
      } else if (this.layer.symbol[num][0] === firstsymbol[0]) {
        this.putMark('symbol', num, secondsymbol)
      } else {
        this.clearMark('symbol', num)
      }
    }
    this.reset_drag()
    this.linedrawing = false
    this.redraw()
  }

  re_combi_cross_downright (num, symboltype = 'line') {
    if (this.point[num].type === 2 || this.point[num].type === 3 || this.point[num].type === 4) {
      if (symboltype === 'line') {
        if (!this.layer.line[num]) { // Insert cross
          this.putMark(symboltype, num, 98)
          this.drawing_mode = 52
        } else if (this.layer.line[num] === 98) { // Remove Cross
          this.clearMark(symboltype, num)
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

          if (!this.layer.lineE[num] && !this.layer.lineE[edge_num]) { // Insert cross
            this.putMark(symboltype, num, 98)
            this.drawing_mode = 52
          } else if (this.layer.lineE[num] === 98) { // Remove Cross
            this.clearMark(symboltype, num)
            this.drawing_mode = 50
          }
        } else {
          if (!this.layer.lineE[num]) { // Insert cross
            this.putMark(symboltype, num, 98)
            this.drawing_mode = 52
          } else if (this.layer.lineE[num] === 98) { // Remove Cross
            this.clearMark(symboltype, num)
            this.drawing_mode = 50
          }
        }
      }
    } else {
      this.start_drag(num)
    }
    this.redraw()
  }

  re_combi_edgexoi (num) {
    this.start_drag(num)
    this.redraw()
  }

  re_combi_edgexoi_move (num) {
    if (this.drawing_mode != -1 && this.point[num].type === 1) {
      this.drag_line(num, 'lineE', this.submode_style)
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
      if (!this.layer.surface[num]) {
        this.set_surface(num, firstcolor, undefined)
      } else if (this.layer.surface[num] === firstcolor) {
        this.set_surface(num, secondcolor, undefined)
      } else {
        this.remove_surface(num)
      }
    }
    this.reset_drag()
    this.redraw()
  }

  re_combi_edgex (num) {
    this.start_drag(num)
    this.redraw()
  }

  re_combi_edgex_move (num) {
    if (this.drawing_mode != -1 &&
            this.mouse_click != 2 &&
            this.point[num].type === 1) {
      this.drag_line(num, 'lineE', this.submode_style)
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
          if (!this.layer.lineE[num] && !this.layer.lineE[edge_num]) { // Insert cross
            this.putMark('lineE', num, 98)
          }
        } else if (this.drawing_mode == 50) {
          if (this.layer.lineE[num] === 98) { // Remove Cross
            this.clearMark('lineE', num)
          }
        }
      } else {
        if (this.drawing_mode == 52) {
          if (!this.layer.lineE[num]) { // Insert cross
            this.putMark('lineE', num, 98)
          }
        } else if (this.drawing_mode == 50) {
          if (this.layer.lineE[num] === 98) { // Remove Cross
            this.clearMark('lineE', num)
          }
        }
      }
      this.redraw()
    }
  }

  re_combi_edgex_up (num) {
    this.reset_drag()
    this.redraw()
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

  re_combi_arrowS_up (num) {
    if (this.point[num].type === 0 && this.last === num && this.first === num) {
      if (this.layer.symbol[this.last] && this.layer.symbol[this.last][1] === 'arrow_S') {
        this.clearMark('symbol', this.last)
      }
    }
    this.reset_drag()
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
      this.putMark('symbol', this.last, [a[arrowdirection], 'arrow_S', 2])
      this.drawing_mode = -1
      this.last = -1
      this.redraw()
    }
  }

  re_combi_numfl_up (num) {
    if (this.point[num].type === 0 && this.last === num && this.first === num) {
      if (!this.layer.number[this.last] || this.layer.number[this.last][0] != '5') {
        this.putMark('number', this.last, ['5', 2, '1'])
      } else {
        this.clearMark('number', this.last)
      }
    }
    this.reset_drag()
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
      this.putMark('number', this.last, [a[arrowdirection], 2, '1'])
      this.drawing_mode = -1
      this.last = -1
      this.redraw()
    }
  }

  re_combi_alfl_up (num) {
    if (this.point[num].type === 0 && this.last === num && this.first === num) {
      if (!this.layer.number[this.last] || this.layer.number[this.last][0] != 'E') {
        this.putMark('number', this.last, ['E', 2, '1'])
      } else {
        this.clearMark('number', this.last)
      }
    }
    this.reset_drag()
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
      this.putMark('number', this.last, [a[arrowdirection], 2, '1'])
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
