// The engine's keyboard and copy and paste: methods of Puzzle, added by `addToPuzzle` (class_p.js).
/* eslint-disable camelcase, eqeqeq, no-redeclare, no-var */
/* global addToPuzzle, SUDOKU_CENTRE_AUTO, SUDOKU_CENTRE_SMALL */
const COPY_PROPS = ['number', 'symbol', 'surface', 'line', 'lineE']

addToPuzzle(class {
  /// //////////////////////////
  // Cut/copy/paste
  //
  /// //////////////////////////

  // caneff: the order that makes a triangle selection's base its top-left cell (the base ignores orientation); the smallest id is not that cell
  tri_point_order (a, b) {
    a = this.point[a].index
    b = this.point[b].index
    return a[1] - b[1] || a[0] - b[0]
  }

  copy_handler (ev) {
    // Skip handling copy if a target is selected (eg a textbox)
    if (ev.target.id !== '' && ['INPUT', 'TEXTAREA'].includes(ev.target.tagName)) { return false }

    // caneff: selected page text is what a copy means, even with cells selected
    if (getSelection().toString() !== '') { return false }

    if (!this.selection.length) { return false }

    const puzzle = this[this.mode.qa]
    const puzzle_col = this[this.mode.qa + '_col']

    // Sort the selection both to get the minimum element and so the plain-text clipboard
    // values are in a sane order. Also create a specialized function for this grid type
    // to convert an absolute point index into coordinates relative to the minimum.

    let base_x, base_y, rel_coords

    // Triangular grid
    if (this.gridtype === 'tri') {
      this.selection.sort((a, b) => this.tri_point_order(a, b))
      const base_point = this.point[this.selection[0]];
      [base_x, base_y] = base_point.index

      rel_coords = (p) => {
        const [x, y, t] = this.point[p].index
        // Compensate for every other row being offset, also store if this triangle
        // is pointing up or down
        const offset = (y - base_y) & y & 1
        return { x: x - base_x + offset, y: y - base_y, t }
      }
    } else if (this.gridtype === 'hex') {
      // Hexagonal grid
      this.selection.sort((a, b) => a - b)
      const base_point = this.point[this.selection[0]];
      [base_x, base_y] = base_point.index

      rel_coords = (p) => {
        const [x, y] = this.point[p].index
        // Compensate for every other row being offset
        const offset = (y - base_y) & y & 1
        return { x: x - base_x + offset, y: y - base_y }
      }
    } else if (this.grid_is_square()) {
      // Square grid
      this.selection.sort((a, b) => a - b)
      const base_point = this.point[this.selection[0]];
      [base_x, base_y] = base_point.index

      rel_coords = (p) => {
        const [x, y] = this.point[p].index
        return { x: x - base_x, y: y - base_y }
      }
    } else {
      return false // Unsupported grid type
    }

    let plain_clipboard = ''
    let clipboard = []

    const seen_lines = {}
    const seen_edges = {}
    const seen_vertices = {}

    for (const k of this.selection) {
      const data = rel_coords(k)

      // Put the text from number fields into the plain clipboard. For this, we use data
      // from both the problem and solution modes
      const n_a = this.pu_a.number[k]
      const n_q = this.pu_q.number[k]
      if (n_a && n_a[0] !== '') {
        plain_clipboard += n_a[0]
      } else if (n_q && n_q[0] !== '') {
        plain_clipboard += n_q[0]
      } else if ([1, 8, 3, 4].includes(puzzle.surface[k])) {
        // Put an "S" in the clipboard for shaded cells without numbers (commonly
        // used in LMD solution codes)
        plain_clipboard += 'S'
      }

      // Copy all supported properties into the full clipboard
      for (const prop of COPY_PROPS) {
        if (prop === 'line') {
          const lines = []
          // For lines, look at any lines from this cell to adjacent cells
          for (const adj of [...this.point[k].adjacent, ...this.point[k].adjacent_dia]) {
            const key = this.line_key(k, adj)
            if (!seen_lines[key] && puzzle[prop][key]) {
              lines.push([rel_coords(adj), puzzle[prop][key], puzzle_col[prop][key]])
              seen_lines[key] = true
            }
          }
          if (lines.length > 0) { data[prop] = lines }
        } else if (prop === 'lineE') {
          const edges = []
          // For edges, look only at this cell's edges, and number them with the indices
          // of the "surround" array
          for (const i in this.point[k].surround) {
            const adj = this.point[k].surround[i]
            for (const j in this.point[k].surround) {
              if (j <= i) { continue }
              const adj2 = this.point[k].surround[j]
              const key = this.line_key(adj, adj2)
              if (!seen_edges[key] && puzzle[prop][key]) {
                edges.push([
                  [i, j], puzzle[prop][key], puzzle_col[prop][key]
                ])
                seen_edges[key] = true
              }
            }
          }
          if (edges.length > 0) { data[prop] = edges }
        } else if (puzzle[prop][k] !== undefined) {
          data[prop] = puzzle[prop][k]
          if (prop === 'surface' || prop === 'symbol') { data[`${prop}_color`] = puzzle_col[prop][k] } // caneff: a shading and a shape keep their colour (#1065)
        }
      }

      // Also copy corner/side/vertex marks
      if (this.grid_is_square()) {
        const corner_cursor = 4 * (k + this.nx0 * this.ny0)
        const side_cursor = 4 * (k + 2 * this.nx0 * this.ny0)
        for (let i = 0; i < 4; i++) {
          if (puzzle.numberS[corner_cursor + i] !== undefined) { data['corner' + i] = puzzle.numberS[corner_cursor + i] }
          if (puzzle.numberS[side_cursor + i] !== undefined) { data['side' + i] = puzzle.numberS[side_cursor + i] }
          const v = this.point[k].surround[i]
          if (v !== undefined && !seen_vertices[v] && puzzle.number[v]) {
            data['vertex' + i] = puzzle.number[v]
            seen_vertices[v] = true
          }
        }
      }

      clipboard.push(data)
    }

    clipboard = {
      gridtype: this.gridtype,
      items: clipboard
    }

    ev.clipboardData.setData('text/plain', plain_clipboard)
    ev.clipboardData.setData('application/penpa-data', JSON.stringify(clipboard))
    ev.preventDefault()

    return true
  }

  cut_handler (ev) {
    // Run the copy handler and exit if necessary (other input focused, no selection, etc)
    if (!this.copy_handler(ev)) { return false }

    const puzzle = this[this.mode.qa]

    this.undoredo_counter++

    // Delete all copied attributes
    for (const k of this.selection) {
      for (const prop of COPY_PROPS) {
        if (puzzle[prop][k] !== undefined) { this.remove_value(prop, k, prop === 'surface' || prop === 'symbol') } // caneff: the colour is cut with its item (#1065)
      }

      // Delete lines from this cell
      for (const adj of [...this.point[k].adjacent, ...this.point[k].adjacent_dia]) {
        const key = this.line_key(k, adj)
        if (puzzle.line[key] !== undefined) { this.remove_value('line', key) }
      }
      // Delete edges around this cell
      for (const i in this.point[k].surround) {
        const adj = this.point[k].surround[i]
        for (const j in this.point[k].surround) {
          if (j <= i) { continue }
          const adj2 = this.point[k].surround[j]
          const key = this.line_key(adj, adj2)
          if (puzzle.lineE[key] !== undefined) { this.remove_value('lineE', key) }
        }
      }

      // Delete corner/side marks
      if (this.grid_is_square()) {
        const corner_cursor = 4 * (k + this.nx0 * this.ny0)
        const side_cursor = 4 * (k + 2 * this.nx0 * this.ny0)
        for (let i = 0; i < 4; i++) {
          if (puzzle.numberS[corner_cursor + i] !== undefined) { this.remove_value('numberS', corner_cursor + i) }
          if (puzzle.numberS[side_cursor + i] !== undefined) { this.remove_value('numberS', side_cursor + i) }
          const v = this.point[k].surround[i]
          if (puzzle.number[v] !== undefined) { this.remove_value('number', v) }
        }
      }
    }

    this.selection = []

    this.redraw()
  }

  paste_handler (ev) {
    // Skip handling paste if a target is selected (eg a textbox)
    if (ev.target.id !== '') { return false }

    if (this.selection.length === 0) { return false }

    // Pull data from the clipboard
    // TODO: perhaps handle text sanely from other sources?
    let clipboard_data = ev.clipboardData.getData('application/penpa-data')
    if (clipboard_data === '') { return }
    clipboard_data = JSON.parse(clipboard_data)
    // Sanity check that the grid type the data was copied from matches up
    if (clipboard_data.gridtype !== this.gridtype) { return }

    // caneff: the base is the same cell copy used, which on a triangle grid is not the smallest id
    const base_key = this.gridtype === 'tri'
      ? [...this.selection].sort((a, b) => this.tri_point_order(a, b))[0]
      : Math.min(...this.selection)
    const [base_x, base_y] = this.point[base_key].index

    // Create an indexing function for this specific grid type, to convert relative (x, y)
    // coordinates into an absolute point index
    let index = null
    if (this.gridtype === 'tri') {
      // Compensate both for every other row being offset, and for there being two sets of
      // indices, one for each of upward- and downward-pointing triangles
      index = (x, y, data) => ((this.n0 ** 2 * (2 - data.t)) +
                (this.n0 * y + x - ((y - base_y) & y & 1)))
    } else if (this.gridtype === 'hex') {
      // Compensate for every other row being offset
      index = (x, y) => (this.nx * 3 + 1) * y + x - ((y - base_y) & y & 1)
    } else if (this.grid_is_square()) {
      index = (x, y) => this.nx0 * y + x
    }

    this.undoredo_counter++

    // Insert all data items into the grid relative to the base cell
    for (const data of clipboard_data.items) {
      let { x, y } = data

      x += base_x
      y += base_y

      // Check for this cell being out of bounds in this particular grid type
      if (this.gridtype === 'tri') {
        if (x < 2 || x >= this.n0 - 2 || y < 2 || y >= this.n0 - 2) { continue }
      } else if (this.gridtype === 'hex') {
        const n0 = this.nx * 3 + 1
        if (x < 1 || x >= n0 - 1 || y < 1 || y >= n0 - 1) { continue }
      } else if (this.grid_is_square()) {
        if (x < 2 || x >= this.nx0 - 2 || y < 2 || y >= this.ny0 - 2) { continue }
      }

      const k = index(x, y, data)
      if (!this.point[k].use) { continue }

      for (const prop of COPY_PROPS) {
        if (data[prop] === undefined) { continue }

        if (prop === 'line') {
          for (var [adj, line_data, color] of data[prop]) {
            const x2 = adj.x + base_x
            const y2 = adj.y + base_y
            const key = this.line_key(k, index(x2, y2, adj))

            this.set_value(prop, key, line_data, color)
          }
        } else if (prop === 'lineE') {
          for (var [
            [i, j], edge_data, color
          ] of data[prop]) {
            const c1 = this.point[k].surround[i]
            const c2 = this.point[k].surround[j]
            const key = this.line_key(c1, c2)

            this.set_value(prop, key, edge_data, color)
          }
        } else if (prop === 'surface' || prop === 'symbol') {
          this.set_value(prop, k, data[prop], data[`${prop}_color`] ?? null) // caneff: the pasted item's colour, not the cell's (#1065)
        } else { this.set_value(prop, k, data[prop]) }
      }

      // Also copy corner/side marks
      const corner_cursor = 4 * (k + this.nx0 * this.ny0)
      const side_cursor = 4 * (k + 2 * this.nx0 * this.ny0)
      for (var i = 0; i < 4; i++) {
        if (data['corner' + i] !== undefined) { this.set_value('numberS', corner_cursor + i, data['corner' + i]) }
        if (data['side' + i] !== undefined) { this.set_value('numberS', side_cursor + i, data['side' + i]) }
        if (data['vertex' + i] !== undefined) { this.set_value('number', this.point[k].surround[i], data['vertex' + i]) }
      }
    }
    this.redraw()

    ev.preventDefault()
  }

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
            var corner_cursor = 4 * (k + this.nx0 * this.ny0)
            var side_cursor = 4 * (k + 2 * this.nx0 * this.ny0)

            for (var j = 0; j < 4; j++) {
              if (this[this.mode.qa].numberS[corner_cursor + j]) { this.remove_value('numberS', corner_cursor + j) }
            }

            for (var j = 0; j < 4; j++) {
              if (this[this.mode.qa].numberS[side_cursor + j]) { this.remove_value('numberS', side_cursor + j) }
            }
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
          var corner_cursor = 4 * (k + this.nx0 * this.ny0)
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
                var corner_cursor = 4 * (k + this.nx0 * this.ny0)
                var side_cursor = 4 * (k + 2 * this.nx0 * this.ny0)

                for (var j = 0; j < 4; j++) {
                  if (this[this.mode.qa].numberS[corner_cursor + j]) {
                    this.remove_value('numberS', corner_cursor + j)
                  }
                }

                for (var j = 0; j < 4; j++) {
                  if (this[this.mode.qa].numberS[side_cursor + j]) {
                    this.remove_value('numberS', side_cursor + j)
                  }
                }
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
              var corner_cursor = 4 * (k + this.nx0 * this.ny0)
              var side_cursor = 4 * (k + 2 * this.nx0 * this.ny0)

              // Read all the existing digits from the corner and sides
              for (var j = 0; j < 4; j++) {
                if (this[this.mode.qa].numberS[corner_cursor + j]) {
                  con += this[this.mode.qa].numberS[corner_cursor + j][0]
                }
              }
              for (var j = 0; j < 4; j++) {
                if (this[this.mode.qa].numberS[side_cursor + j]) {
                  con += this[this.mode.qa].numberS[side_cursor + j][0]
                }
              }
              // caneff: a gap before a mark means an old save started at slot 1; such a cell is repacked below
              var gapped = false
              let seen_empty = false
              for (var j = 0; j < 8; j++) {
                const slot_mark = this[this.mode.qa].numberS[(j < 4 ? corner_cursor : side_cursor) + (j % 4)]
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

              var corner_cursor = 4 * (k + this.nx0 * this.ny0)
              var side_cursor = 4 * (k + 2 * this.nx0 * this.ny0)
              const slot_of = (j) => (j < 4 ? corner_cursor : side_cursor) + (j % 4)

              // caneff: empty the slots past the last mark, then write: an old save's gapped cell where a slot differs, any other
              // cell every mark after a removal (in the chosen style) and only the new one after an addition.
              for (var j = con.length; j < length_limit; j++) {
                if (this[this.mode.qa].numberS[slot_of(j)]) { this.remove_value('numberS', slot_of(j)) }
              }
              for (var j = 0; j < Math.min(con.length, length_limit); j++) {
                const have = this[this.mode.qa].numberS[slot_of(j)]
                if (gapped ? !have || have[0] !== con[j] : remove || (added && j === con.length - 1)) {
                  this.set_value('numberS', slot_of(j), [con[j], submode[1]])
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
            var corner_cursor = 4 * (k + this.nx0 * this.ny0)
            var side_cursor = 4 * (k + 2 * this.nx0 * this.ny0)

            for (var j = 0; j < 4; j++) {
              if (this[this.mode.qa].numberS[corner_cursor + j]) {
                this.remove_value('numberS', corner_cursor + j) // caneff: one undo step with the digit (#1010)
              }
            }

            for (var j = 0; j < 4; j++) {
              if (this[this.mode.qa].numberS[side_cursor + j]) {
                this.remove_value('numberS', side_cursor + j) // caneff: one undo step with the digit (#1010)
              }
            }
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

              var corner_cursor = 4 * (k + this.nx0 * this.ny0)
              var side_cursor = 4 * (k + 2 * this.nx0 * this.ny0)

              for (var j = 0; j < 4; j++) {
                if (this[this.mode.qa].numberS[corner_cursor + j]) {
                  this.remove_value('numberS', corner_cursor + j)
                }
              }

              for (var j = 0; j < 4; j++) {
                if (this[this.mode.qa].numberS[side_cursor + j]) {
                  this.remove_value('numberS', side_cursor + j)
                }
              }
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
                var corner_cursor = 4 * (k + this.nx0 * this.ny0)
                var side_cursor = 4 * (k + 2 * this.nx0 * this.ny0)

                for (var j = 0; j < 4; j++) {
                  if (this[this.mode.qa].numberS[corner_cursor + j]) {
                    this.remove_value('numberS', corner_cursor + j)
                  }
                }

                for (var j = 0; j < 4; j++) {
                  if (this[this.mode.qa].numberS[side_cursor + j]) {
                    this.remove_value('numberS', side_cursor + j)
                  }
                }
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
              var corner_cursor = 4 * (k + this.nx0 * this.ny0)
              var side_cursor = 4 * (k + 2 * this.nx0 * this.ny0)

              for (var j = 0; j < 4; j++) {
                if (this[this.mode.qa].numberS[corner_cursor + j]) {
                  this.remove_value('numberS', corner_cursor + j)
                }
              }

              for (var j = 0; j < 4; j++) {
                if (this[this.mode.qa].numberS[side_cursor + j]) {
                  this.remove_value('numberS', side_cursor + j)
                }
              }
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
            const corner_cursor = 4 * (k + this.nx0 * this.ny0)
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

  only_alphanumeric (str) {
    return /^[A-Za-z0-9]*$/.test(str)
  }
})
