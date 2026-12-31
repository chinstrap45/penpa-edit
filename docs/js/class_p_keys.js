// The engine's keyboard: methods of Puzzle, added by `addToPuzzle` (class_p.js).
/* eslint-disable camelcase, eqeqeq, no-redeclare, no-var */
/* global addToPuzzle, SUDOKU_CENTRE_AUTO, SUDOKU_CENTRE_SMALL */
addToPuzzle(class {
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
            this.clearSmallMarks(k)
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
          var [corner_cursor] = this.smallMarkSlots(k)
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
                this.clearSmallMarks(k)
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
              const slots = this.smallMarkSlots(k)

              // Read all the existing digits from the corner and sides
              for (const slot of slots) {
                if (this[this.mode.qa].numberS[slot]) {
                  con += this[this.mode.qa].numberS[slot][0]
                }
              }
              // caneff: a gap before a mark means an old save started at slot 1; such a cell is repacked below
              var gapped = false
              let seen_empty = false
              for (const slot of slots) {
                const slot_mark = this[this.mode.qa].numberS[slot]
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

              const slots = this.smallMarkSlots(k)

              // caneff: empty the slots past the last mark, then write: an old save's gapped cell where a slot differs, any other
              // cell every mark after a removal (in the chosen style) and only the new one after an addition.
              for (var j = con.length; j < length_limit; j++) {
                if (this[this.mode.qa].numberS[slots[j]]) { this.remove_value('numberS', slots[j]) }
              }
              for (var j = 0; j < Math.min(con.length, length_limit); j++) {
                const have = this[this.mode.qa].numberS[slots[j]]
                if (gapped ? !have || have[0] !== con[j] : remove || (added && j === con.length - 1)) {
                  this.set_value('numberS', slots[j], [con[j], submode[1]])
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
            this.clearSmallMarks(k) // caneff: one undo step with the digit (#1010)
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

              this.clearSmallMarks(k)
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
                this.clearSmallMarks(k)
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
              this.clearSmallMarks(k)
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
            const [corner_cursor] = this.smallMarkSlots(k)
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

  // A square grid cell's small-mark slots in `numberS`: the four Corner slots, then the four Side slots
  smallMarkSlots (k) {
    const corner = 4 * (k + this.nx0 * this.ny0)
    const side = 4 * (k + 2 * this.nx0 * this.ny0)
    return [corner, corner + 1, corner + 2, corner + 3, side, side + 1, side + 2, side + 3]
  }

  clearSmallMarks (k) {
    for (const slot of this.smallMarkSlots(k)) {
      if (this.layer.numberS[slot]) {
        this.remove_value('numberS', slot)
      }
    }
  }

  only_alphanumeric (str) {
    return /^[A-Za-z0-9]*$/.test(str)
  }
})
