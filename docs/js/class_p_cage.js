// The engine's mouse input for Cage: methods of Puzzle, added by `addToPuzzle` (class_p.js).
/* eslint-disable camelcase, eqeqeq, no-redeclare, no-var */
/* global addToPuzzle */

addToPuzzle(class {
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
                  sup_result = new Set(cage_segments[0].concat(cage_segments[1]))
                }
              }
              // Removing a cage keeps the segments of the last supercage and of every subcage, so those stay whole
              const exclude = sub_result.union(sup_result)
              for (let i = 0; i < 2; i++) {
                for (let j = 0; j < segments[i].length; j++) {
                  if (!exclude.has(segments[i][j])) {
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

  // caneff: the cells by rows from the top, each from the left
  in_reading_order (cells) {
    const at = (num) => [Math.round(this.point[num].y), Math.round(this.point[num].x)]
    return [...cells].sort((a, b) => at(a)[0] - at(b)[0] || at(a)[1] - at(b)[1])
  }

  // caneff: Penpa+ keeps a cage only as strokes and a small number, so the cage of `cell` is flooded from it, as a click on it does
  cage_at (cell) {
    if (!this.centerlist.includes(cell) || this.cell_outside(cell)) return null
    const [full, context] = this.get_cage_context(cell, 'cage')
    const [loose, found] = this.flood_cage(cell, context, full, 'cage')
    return loose ? null : this.in_reading_order(found)
  }

  // caneff: a cage's sum is the first corner mark of its first cell; undefined on a grid that has no corner marks
  cage_sum_slot (cells) {
    const slot = this.smallMarkSlots(this.in_reading_order(cells)[0])[0]
    return this.point[slot] ? slot : undefined
  }

  cage_strokes (cells) {
    return [...new Set(this.cage_for_selection(cells).flat())]
  }

  // caneff: why the cage `old` cannot take `cells`, or null
  cage_refusal (old, cells) {
    if (cells.length === 0) return 'A cage needs a cell. Press Delete to remove it.'
    if (cells.some((cell) => !this.centerlist.includes(cell) || this.cell_outside(cell))) return 'A cage stays inside the grid.'
    if (cells.some((cell) => !old.includes(cell) && this.cage_at(cell))) return 'Two cages cannot share a cell.'
    const joined = new Set([cells[0]])
    for (const cell of joined) {
      this.point[cell].adjacent.filter((next) => cells.includes(next)).forEach((next) => joined.add(next))
    }
    return joined.size === cells.length ? null : 'A cage is one piece.'
  }

  // caneff: gives the cage `old` the cells `cells` and the sum `sum`, as one undo step. Returns why not, changing nothing, or null.
  save_cage (old, cells, sum) {
    const refusal = this.cage_refusal(old, cells)
    if (refusal) return refusal
    this.end_gesture()
    const layer = this[this.mode.qa]
    const colours = this[this.mode.qa + '_col']
    const [was, now] = [this.cage_strokes(old), this.cage_strokes(cells)]
    const style = layer.cage[was[0]]
    const colour = colours.cage?.[was[0]]
    const group = ++this.undoredo_counter
    const put = (feature, key, value, value_colour) => this.editEntry(feature, key, group, () => {
      if (value === undefined) delete layer[feature][key]
      else layer[feature][key] = value
      if (value_colour === undefined) delete colours[feature]?.[key]
      else colours[feature][key] = value_colour
    })
    was.filter((key) => !now.includes(key)).forEach((key) => put('cage', key))
    now.filter((key) => !was.includes(key)).forEach((key) => put('cage', key, style, colour))
    const [from, to] = [this.cage_sum_slot(old), this.cage_sum_slot(cells)]
    const entry = layer.numberS[from]
    const entry_colour = colours.numberS?.[from]
    if (entry && (from !== to || sum === '')) put('numberS', from)
    if (to !== undefined && sum !== '' && (from !== to || entry?.[0] !== sum)) {
      // caneff: black on the Problem and blue on the Solution, as the digits are
      put('numberS', to, [sum, entry?.[1] ?? (this.mode.qa === 'pu_q' ? 1 : 9)], entry_colour)
    }
    this.redraw()
    return null
  }

  delete_cage (cells) {
    const slot = this.cage_sum_slot(cells)
    const marks = this.cage_strokes(cells).filter((key) => this[this.mode.qa].cage[key] !== undefined).map((key) => ['cage', key])
    if (this[this.mode.qa].numberS[slot]) marks.push(['numberS', slot])
    return this.erase_marks(marks)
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
})
