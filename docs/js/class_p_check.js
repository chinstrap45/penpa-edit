// The engine's answer check: methods of Puzzle, added by `addToPuzzle` (class_p.js).
/* eslint-disable camelcase, eqeqeq, no-redeclare, no-var */
/* global addToPuzzle */
// caneff: an exact surface answer entry is [cell, colour...]; links and saves hold the colours in the order they were pressed (#1065)
const sortSolutionColours = (text) => typeof text !== 'string' ? text : text.replace(/\[(\d+),(\d+(?:,\d+)+)\]/g, (_, cell, colours) => `[${cell},${colours.split(',').sort((a, b) => a - b)}]`)

addToPuzzle(class {
  answer_check_boxes (or) {
    return Puzzle.ANSWER_CHECK_BOXES.filter(id => id.startsWith('sol_or_') === or)
  }

  answer_check_ticked (or) {
    return this.answer_check_boxes(or).filter(id => this.answer_check.has(id))
  }

  load_answer_check (or, ticked) {
    this.answer_check_boxes(or).forEach(id => ticked[id] ? this.answer_check.add(id) : this.answer_check.delete(id))
  }

  checkall_status () {
    const none_and = this.answer_check_ticked(false).length === 0
    this.multisolution = none_and && this.answer_check_ticked(true).length > 0
    return none_and && !this.multisolution
  }

  // caneff: `account(store, key)` hears of every mark the answer compares, or leaves out because the puzzle gives it (#823)
  get_surface_solution (surface_exact, account) {
    const solution = []
    const pu = this.pu_a
    for (const i in pu.surface) {
      // Exact surface colors
      if (surface_exact) {
        account?.('surface', i)
        // Make the solution slightly smaller by adding multicolor directly into the parent array
        if (Array.isArray(pu.surface[i])) { solution.push([parseInt(i), ...pu.surface[i]]) } else { solution.push([parseInt(i), pu.surface[i]]) }
        continue
      }
      // 1 is DG, 8 is GR, 3 is LG, 4 is BL
      const accepted_shades = [1, 3, 4, 8]

      if (this.pu_q.surface[i] && (accepted_shades.includes(this.pu_q.surface[i]))) {
        // ignore the shading if already in problem mode
        account?.('surface', i)
      } else if (accepted_shades.includes(pu.surface[i])) {
        solution.push(i)
        account?.('surface', i)
      }
    }
    return solution
  }

  get_line_solution (line_ignore, line_exact, account) {
    const pu = this.pu_a
    const solution = []

    // Make a helper function to add an individual line segment based on the options chosen
    const check_line = (i, type) => {
      const l = pu[type][i]

      if (line_exact) {
        if (i.includes(',')) {
          solution.push(i + ',' + l)
          account?.(type, i)
        }
        return
      }

      // Ignore "given" line segments (those which were present in the
      // original puzzle in any of a few specific styles)
      const lq = this.pu_q[type][i]
      if (line_ignore && lq && this.ignored_line_types[lq]) {
        account?.(type, i)
        return
      }

      // Look for green or double lines, or if the user has ignored styles,
      // double or anything-but-double (making sure that this is an actual
      // segment and not an X or something)
      if (l === 3 || (this.ignore_line_style && l !== 30 && i.includes(','))) { solution.push(i + ',1') } else if (l === 30) { solution.push(i + ',2') } else return
      account?.(type, i)
    }

    for (const i in pu.line) {
      // Ignoring the half cells standred line marks
      // [ZW] Not sure about the logic for this either, why is this only
      // done if "ignore given line segments" is *not* checked?
      if (!line_ignore) {
        const cells = i.split(',')
        if (this.cellsoutsideFrame.includes(parseInt(cells[0])) &&
                    this.cellsoutsideFrame.includes(parseInt(cells[1]))) {
          continue
        }
      }
      check_line(i, 'line')
    }

    return solution
  }

  get_edge_solution (edge_ignore, edge_exact, account) {
    const pu = this.pu_a
    const solution = []
    // Make a helper function to add an individual line segment based on the options chosen
    const check_edge = (i, type) => {
      const l = pu[type][i]

      if (edge_exact) {
        if (i.includes(',')) {
          solution.push(i + ',' + l)
          account?.(type, i)
        }
        return
      }

      if (edge_ignore) {
        // ignore the edge if its on the border (suitable for araf, pentominous type of puzzles)
        if ((this.frame[i] && this.frame[i] === 2) ||
                    (this.pu_q[type][i] && this.pu_q[type][i] === 2)) {
          account?.(type, i)
          return
        }
      }

      // Look for green or double edges, or if the user has ignored styles,
      // double or anything-but-double (making sure that this is an actual
      // segment and not an X or something)
      if (l === 3 || (this.ignore_line_style && l !== 30 && i.includes(','))) { solution.push(i + ',1') } else if (l === 30) { solution.push(i + ',2') } else return
      account?.(type, i)
    }

    for (var i in pu.lineE) { check_edge(i, 'lineE') }

    const found = this.user_tags.some(r => this.surface_2_edge_types.includes(r))
    if (found && this.gridtype === 'square') {
      // find out the grid position using the frame data
      // Note this section of code will work only if thick border frame exists
      // caneff: measured every time; cached bounds go stale when the board is resized
      {
        // Find top left corner and bottom right corner
        let topleft = 9999
        let bottomright = 0
        let numbers
        for (var i in this.frame) {
          if (i in this.pu_q.deletelineE) {
            continue
          }
          numbers = i.split(',')
          if (topleft >= parseInt(numbers[0])) {
            topleft = parseInt(numbers[0])
          }
          if (bottomright <= parseInt(numbers[1])) {
            bottomright = parseInt(numbers[1])
          }
        }
        // finding row and column indices
        const pointA = topleft - (this.nx0 * this.ny0)
        this.col_start = (pointA % this.nx0) - 1 // column
        this.row_start = parseInt(pointA / this.nx0) - 1 // row
        const pointB = bottomright - (this.nx0 * this.ny0)
        this.col_end = (pointB % this.nx0) - 1 // column
        this.row_end = parseInt(pointB / this.nx0) - 1 // row
      }

      let present_cell, right_cell, down_cell
      for (let j = 2 + this.row_start; j < this.row_end + 2; j++) {
        for (var i = 2 + this.col_start; i < this.col_end + 2; i++) {
          present_cell = i + j * (this.nx0)
          right_cell = present_cell + 1
          down_cell = Math.max(...this.point[present_cell].adjacent)
          if (i != this.col_end + 1) {
            if (pu.surface[present_cell] &&
                            pu.surface[right_cell] &&
                            (pu.surface[present_cell] !== pu.surface[right_cell])) {
              const imp_edge = this.point[present_cell].surround[1] + ',' + this.point[present_cell].surround[2]
              if (this.pu_q.lineE[imp_edge] && this.pu_q.lineE[imp_edge] === 2) {
                // ignore given edges
              } else {
                solution.push(imp_edge + ',1')
                account?.('surface', present_cell)
                account?.('surface', right_cell)
              }
            }
          }
          if (j != this.row_end + 1) {
            if (pu.surface[present_cell] &&
                            pu.surface[down_cell] &&
                            (pu.surface[present_cell] !== pu.surface[down_cell])) {
              const imp_edge = this.point[present_cell].surround[3] + ',' + this.point[present_cell].surround[2]
              if (this.pu_q.lineE[imp_edge] && this.pu_q.lineE[imp_edge] === 2) {
                // ignore given edges
              } else {
                solution.push(imp_edge + ',1')
                account?.('surface', present_cell)
                account?.('surface', down_cell)
              }
            }
          }
        }
      }
    }
    // Remove duplicates
    return [...new Set(solution)]
  }

  get_number_solution (account) {
    const output = []
    const entered = (number) => number[1] === 2 || number[1] === 8 || number[1] === 9 || number[1] === 10 // Green, light blue, dark blue or red
    const normal = (number) => number[2] === '1' || number[2] === '5' || number[2] === '6' || number[2] === '10' // Normal, M, S or L
    const tags = this.user_tags
    for (const i in this.pu_a.number) {
      const given = this.pu_q.number[i]
      // (Black) and (Normal or L) in Problem mode are ignored
      if (given && given[1] === 1 && (given[2] === '1' || given[2] === '10')) {
        account?.('number', i)
        continue
      }
      const count = output.length
      const number = this.pu_a.number[i]
      // Sudoku only one number and multiple digits in same cell should not be considered, this is for single digit obtained from candidate submode
      if (number[2] === '7') {
        if (entered(number)) {
          const digits = []
          for (let j = 0; j < 10; j++) {
            if (number[0][j] === 1) digits.push(j + 1)
          }
          if (digits.length === 1) output.push(i + ',' + digits[0])
        }
      } else if (!isNaN(number[0]) || !number[0].match(/[^A-Za-z]+/)) {
        if (entered(number) && normal(number)) {
          if (!tags.includes('alphabet')) {
            output.push(i + ',' + number[0])
          } else if (number[0].match(/[a-zA-Z]/g)) {
            output.push(i + ',' + number[0].toLowerCase())
          }
        }
      } else if (tags.includes('non-alphanumeric') && entered(number) && normal(number)) {
        output.push(i + ',' + number[0])
      }
      if (output.length > count) account?.('number', i)
    }

    // Tight Fit Sudoku
    if (tags.includes('tightfit')) {
      for (const i in this.pu_a.numberS) {
        const number = this.pu_a.numberS[i]
        if ((!isNaN(number[0]) || !number[0].match(/[^A-Za-z]+/)) && entered(number)) {
          output.push(i + ',' + number[0])
          account?.('numberS', i)
        }
      }
    }
    return output
  }

  get_wall_solution (account) {
    const walls = Object.keys(this.pu_a.wall).filter(i => this.pu_a.wall[i] === 3)
    walls.forEach(i => account?.('wall', i))
    return walls
  }

  get_square_solution (account) {
    const squares = Object.keys(this.pu_a.symbol).filter(i => this.pu_a.symbol[i][0] === 2 && this.pu_a.symbol[i][1] === 'square_LL')
    squares.forEach(i => account?.('symbol', i))
    return squares
  }

  get_symbol_solution (asks, entry, account) {
    const output = []
    for (const i in this.pu_a.symbol) {
      const [value, name] = this.pu_a.symbol[i]
      for (const [box, symbol, counts, letter] of Puzzle.ANSWER_SYMBOLS) {
        if (name === symbol && asks(box) && counts(value)) {
          output.push(entry(i, value, box, letter))
          account?.('symbol', i)
        }
      }
    }
    return output
  }

  // caneff: One answer returns six lists (shading, line, edge, wall, number, symbol), from every layer when no box is ticked;
  // Several answers returns one list per ticked box. The two count symbols, lines and shading differently.
  make_solution (account) {
    const checkall = this.checkall_status()
    const has = (box) => this.answer_check.has('sol_' + box)
    const collect = (box, ignore) => {
      switch (box) {
        case 'surface':
          return this.get_surface_solution(false, account)
        case 'surface_exact':
          return this.get_surface_solution(true, account)
        case 'number':
          return this.get_number_solution(account)
        case 'loopline':
          return this.get_line_solution(ignore, false, account)
        case 'loopline_exact':
          return this.get_line_solution(ignore, true, account)
        case 'loopedge':
          return this.get_edge_solution(ignore, false, account)
        case 'loopedge_exact':
          return this.get_edge_solution(ignore, true, account)
        case 'wall':
          return this.get_wall_solution(account)
        case 'square':
          return this.get_square_solution(account)
        default:
          return this.get_symbol_solution(other => other === box, (i, value) => box === 'math' ? i + ',' + value : i, account)
      }
    }

    if (this.multisolution) {
      return this.answer_check_ticked(true).map(id => collect(id.slice('sol_or_'.length), true).sort())
    }

    const asks = (...boxes) => checkall || boxes.some(has)
    const sol = [[], [], [], [], [], []]
    if (asks('surface', 'surface_exact')) {
      sol[0] = collect(has('surface_exact') ? 'surface_exact' : 'surface')
    }
    // Why on earth is this put in the same list as the surface information?
    if (asks('square')) {
      sol[0] = sol[0].concat(collect('square').filter(i => !sol[0].includes(i)))
    }
    if (asks('loopline', 'loopline_exact', 'ignoreloopline')) {
      sol[1] = collect(has('loopline_exact') ? 'loopline_exact' : 'loopline', has('ignoreloopline'))
    }
    if (asks('loopedge', 'loopedge_exact', 'ignoreborder')) {
      // for newer links, if loop edge is selected, automatically ignore the given border/edge elements
      const ignore = has('ignoreborder') || (!checkall && this.ignores_borders_unasked())
      sol[2] = collect(has('loopedge_exact') ? 'loopedge_exact' : 'loopedge', ignore)
    }
    if (asks('wall')) {
      sol[3] = collect('wall')
    }
    if (asks('number')) {
      sol[4] = collect('number')
    }
    sol[5] = this.get_symbol_solution(asks, (i, value, box, letter) => i + ',' + (box === 'star' ? 1 : value) + letter, account)
    return sol.map(list => list.sort())
  }

  // caneff: the Solution layer's marks in a ticked layer that no reader takes or leaves to a given, as `[store, key]` (#823)
  unchecked_marks () {
    const accounted = new Set()
    this.make_solution((store, key) => accounted.add(`${store} ${key}`))
    const ticked = new Set(this.answer_check_ticked(this.multisolution).map((id) => {
      const box = Puzzle.answer_box_kind(id)
      return { loopline: 'line', ignoreloopline: 'line', loopedge: 'edge', ignoreborder: 'edge' }[box] ?? box
    }))
    // A cell whose last candidate was taken off keeps an entry that draws nothing.
    const blank = (store, mark) => store === 'number' && mark[2] === '7' && !mark[0].includes(1)
    return Puzzle.ANSWER_STORES.flatMap(([store, layersOf]) => Object.entries(this.pu_a[store] ?? {})
      .filter(([key, mark]) => !blank(store, mark) && layersOf(mark).some((layer) => ticked.has(layer)) && !accounted.has(`${store} ${key}`))
      .map(([key]) => [store, key]))
  }

  // caneff: from this version One answer leaves given edges out with `sol_ignoreborder` unticked too
  ignores_borders_unasked () {
    return this.version_gt(2, 26, 20)
  }

  getregiondata (row_size, col_size, mode = 'pu_q', alphabetical = true) {
    // caneff: "full" mode counts rows and columns from the grid's corner, inside any blank margin, not from the board's
    const [margin_top, , margin_left] = mode === 'full' ? this.space : [0, 0, 0]
    // Regions
    let counter = 0
    const cell_matrix = []
    const up_matrix = []
    const right_matrix = []

    for (var i = 0; i < row_size; i++) {
      cell_matrix[i] = new Array(parseInt(col_size)).fill(0)
    }
    for (var i = 0; i < (parseInt(row_size) + 1); i++) {
      up_matrix[i] = new Array(parseInt(col_size)).fill(0)
    }
    for (var i = 0; i < (row_size); i++) {
      right_matrix[i] = new Array(parseInt(col_size) + 1).fill(0)
    }

    if (mode === 'pu_q') {
      var edge_elements = [this.pu_q.lineE]
      var supportstyles = [2, 21]
    } else if (mode === 'pu_a') {
      var edge_elements = [this.pu_a.lineE]
      var supportstyles = [3]
    } else if (mode === 'full') {
      // Full mode: accept edges of any normal style and from both problem/solution mode
      var edge_elements = [this.pu_q.lineE, this.pu_a.lineE]
      var supportstyles = [2, 3, 4, 5, 8, 9, 21]
    }

    // Setup Edge Matrices
    let pointA, pointA_x, pointA_y, edge, points
    for (const edge_map of edge_elements) {
      for (edge in edge_map) {
        // If black edge or thicker edge in problem, green edge in solution
        if (supportstyles.includes(edge_map[edge])) {
          points = edge.split(',')
          pointA = Number(points[0]) - (this.nx0 * this.ny0)
          pointA_x = (pointA % this.nx0) - margin_left // column
          pointA_y = parseInt(pointA / this.nx0) - margin_top // row
          if (mode === 'full' && !right_matrix[pointA_y - 1]) continue // caneff: no such row to write to; a column outside the grid is never read
          if ((Number(points[1]) - Number(points[0])) === 1) {
            // data for up matrix
            up_matrix[pointA_y - 1][pointA_x - 1] = 1
          } else {
            right_matrix[pointA_y - 1][pointA_x - 1] = 1
          }
        }
      }
    }

    // Check Frame
    for (edge in this.frame) {
      // If black edge
      if (this.frame[edge] === 2) {
        points = edge.split(',')
        pointA = Number(points[0]) - (this.nx0 * this.ny0)
        pointA_x = (pointA % this.nx0) - margin_left // column
        pointA_y = parseInt(pointA / this.nx0) - margin_top // row
        if (mode === 'full' && !right_matrix[pointA_y - 1]) continue
        if ((Number(points[1]) - Number(points[0])) === 1) {
          // data for up matrix
          up_matrix[pointA_y - 1][pointA_x - 1] = 1
        } else {
          right_matrix[pointA_y - 1][pointA_x - 1] = 1
        }
      }
    }

    // Define regions using numbers
    // Loop through each cell
    for (var i = 0; i < row_size; i++) {
      for (var j = 0; j < col_size; j++) {
        // first row doesnt have up
        if (i === 0) {
          // 0,0 is starting reference
          if (j > 0) {
            if (right_matrix[i][j] === 0) {
              cell_matrix[i][j] = cell_matrix[i][j - 1]
            } else {
              counter++
              cell_matrix[i][j] = counter
            }
          }
        } else {
          // UP
          if (up_matrix[i][j] === 0) {
            if (j > 0) {
              // Change all connected cells to this new value
              for (var k = 0; k <= i; k++) {
                for (var m = 0; m < col_size; m++) {
                  if (cell_matrix[k][m] === cell_matrix[i][j]) {
                    cell_matrix[k][m] = cell_matrix[i - 1][j]
                  }
                }
              }
            }
            cell_matrix[i][j] = cell_matrix[i - 1][j]
          } else {
            counter++
            if (j > 0) {
              // Change all connected cells to this new value
              for (var k = 0; k <= i; k++) {
                for (var m = 0; m < col_size; m++) {
                  if (cell_matrix[k][m] === cell_matrix[i][j]) {
                    cell_matrix[k][m] = counter
                  }
                }
              }
            }
            cell_matrix[i][j] = counter
          }
          // RIGHT
          if (j < (col_size) - 1) {
            if (right_matrix[i][j + 1] === 0) {
              cell_matrix[i][j + 1] = cell_matrix[i][j]
            } else {
              counter++
              cell_matrix[i][j + 1] = counter
            }
          }
        }
      }
    }

    // Find unique numbers
    const unique_nums = []
    for (var i = 0; i < row_size; i++) {
      for (var j = 0; j < col_size; j++) {
        if (unique_nums.indexOf(cell_matrix[i][j]) === -1) {
          unique_nums.push(cell_matrix[i][j])
        }
      }
    }
    const size_unique_nums = unique_nums.length
    let cell_char

    for (var k = 0; k < size_unique_nums; k++) {
      if (alphabetical) {
        // Loop through each region to convert to Alphabet
        // Temporary solution, but later find efficient way
        // 26 alphabets and then cycle
        cell_char = String.fromCharCode(65 + (k % 26))
      } else {
        // Just return a numeric matrix with all regions being
        // unique.
        cell_char = k
      }
      for (var i = 0; i < row_size; i++) {
        for (var j = 0; j < col_size; j++) {
          if (cell_matrix[i][j] === unique_nums[k]) {
            cell_matrix[i][j] = cell_char
          }
        }
      }
    }
    return cell_matrix
  }

  // caneff: shows no popup. `newly_solved` is true only for the call that solved the board.
  check_solution () {
    let newly_solved = false
    if (!this.multisolution) {
      if (this.solution) {
        var text = JSON.stringify(this.make_solution())
        const conflict = this.check_conflict(text)
        if (!conflict) {
          const solved = sortSolutionColours(text) === sortSolutionColours(this.solution) // caneff: a cell's colours match in any order (#1065)
          if (solved && this.sol_flag === 0) {
            sw_timer.pause()
            newly_solved = true
            // this.mouse_mode = "out";
            // this.mouseevent(0, 0, 0);
            this.sol_flag = 1
          } else if (!solved && this.sol_flag === 1) { // If the answer changes, check again
            this.sol_flag = 0
          }
        } else if (this.sol_flag === 1) {
          this.sol_flag = 0
        }
        // caneff: no redraw here, so the board is drawn once per redraw
      }
    } else {
      var text = this.make_solution()
      for (let i = 0; i < this.solution.length; i++) {
        const author_sol = sortSolutionColours(JSON.stringify(this.solution[i])) // caneff: a cell's colours match in any order (#1065)
        // caneff: an empty author category equals the solver's empty grid, so it would count as solved
        if (author_sol && this.solution[i].length > 0) {
          for (let j = 0; j < text.length; j++) {
            const user_sol = sortSolutionColours(JSON.stringify(text[j]))
            if (user_sol === author_sol && this.sol_flag === 0) {
              sw_timer.pause()
              newly_solved = true
              this.sol_flag = 1
              i = this.solution.length // to break the outer for loop
              break
            } else if (user_sol === author_sol && this.sol_flag === 1) {
              i = this.solution.length // to break the outer for loop
              break
            }
          }
        }
        if (i === (this.solution.length - 1) && this.sol_flag === 1) {
          // If there was any change in the grid and none of the solution matches then reset the flag
          // last iteration of outer for loop and if sol_flag is still up then it needs to be reset
          this.sol_flag = 0
        }
      }
    }
    let message = ''
    if (newly_solved) {
      message = DOMPurify.sanitize(this.share_info.message)
      if (message == '' || message.includes('http-equiv=')) {
        message = Identity.solveDefaultMessage
      }
    }
    return { solved: this.sol_flag === 1, newly_solved, title: Identity.solveTitle || '', message }
  }

  // caneff: the Bridge listens for a solve by replacing this.
  solved_notice (verdict) {
  }

  check_conflict (current_sol) {
    if (this.show_conflicts) {
      // User has disabled conflict detection.
      this.conflict_cells = []
      this.conflict_cell_values = []
      return
    }
    if (this.user_tags) {
      this.conflicts.reset()
      const tags = new Set(this.user_tags)
      if (tags.has('noconflict')) {
        return false
      }
      if (tags.has('consecutivepairs')) {
        this.conflicts.check_sudoku()
        // check consecutive only if no classic conflict
        if (this.conflict_cells.length === 0) {
          this.conflicts.check_consecutivepairs()
        }
      } else if (tags.has('consecutive') || tags.has('nonconsecutive')) {
        this.conflicts.check_sudoku()
        // check consecutive only if no classic conflict
        if (this.conflict_cells.length === 0) {
          this.conflicts.check_consecutive()
        }
      } else if (tags.has('irregular')) {
        this.conflicts.check_irregular()
      } else if (tags.has('alphabet') && tags.has('classic')) {
        this.conflicts.check_sudoku(true)
      } else if (tags.has('classic')) {
        this.conflicts.check_sudoku()
      } else if (tags.has('starbattle')) {
        this.conflicts.check_star_battle()
      } else if (tags.has('tomtom')) {
        this.conflicts.check_tomtom()
      } else if (tags.has('latin')) {
        this.conflicts.check_latin_square()
      }
      this.previous_sol = current_sol
      if (this.conflict_cells.length !== 0) {
        return true
      } else {
        return false
      }
    }
  }
})
