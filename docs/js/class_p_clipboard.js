// The engine's cut, copy and paste: methods of Puzzle, added by `addToPuzzle` (class_p.js).
/* eslint-disable camelcase, eqeqeq, no-redeclare, no-var */
/* global addToPuzzle */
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
        const slots = this.smallMarkSlots(k)
        for (let i = 0; i < 4; i++) {
          if (puzzle.numberS[slots[i]] !== undefined) { data['corner' + i] = puzzle.numberS[slots[i]] }
          if (puzzle.numberS[slots[4 + i]] !== undefined) { data['side' + i] = puzzle.numberS[slots[4 + i]] }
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
        this.clearSmallMarks(k)
        for (let i = 0; i < 4; i++) {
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
      const slots = this.smallMarkSlots(k)
      for (var i = 0; i < 4; i++) {
        if (data['corner' + i] !== undefined) { this.set_value('numberS', slots[i], data['corner' + i]) }
        if (data['side' + i] !== undefined) { this.set_value('numberS', slots[4 + i], data['side' + i]) }
        if (data['vertex' + i] !== undefined) { this.set_value('number', this.point[k].surround[i], data['vertex' + i]) }
      }
    }
    this.redraw()

    ev.preventDefault()
  }
})
