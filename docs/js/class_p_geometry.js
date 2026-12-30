// The engine's grid geometry and resizing: methods of Puzzle, added by `addToPuzzle` (class_p.js).
/* eslint-disable camelcase, eqeqeq, no-redeclare, no-var */
/* global addToPuzzle, LIST_FEATURES, Point */
addToPuzzle(class {
  make_frameline () {
    let gr = 1 // Solid line
    let ot = 2 // Thick line
    if (this.mode.grid[0] === '2') {
      gr = 11 // Dotted line
    } else if (this.mode.grid[0] === '3') {
      gr = 0 // No line
    }
    if (this.mode.grid[2] === '2') { // No Frame
      ot = gr // The line frame is the same line as the inside
    }
    let max, min, key, corner
    this.frame = {}
    for (var j = 0; j < this.centerlist.length; j++) {
      corner = this.point[this.centerlist[j]].surround.length
      for (var i = 0; i < corner; i++) {
        max = Math.max(this.point[this.centerlist[j]].surround[i], this.point[this.centerlist[j]].surround[(i + 1) % corner])
        min = Math.min(this.point[this.centerlist[j]].surround[i], this.point[this.centerlist[j]].surround[(i + 1) % corner])
        key = min.toString() + ',' + max.toString()
        if (this.frame[key]) {
          this.frame[key] = gr
        } else {
          this.frame[key] = ot
        }
      }
    }
    this.cellsoutsideFrame = []
    if (this.grid_is_square()) {
      for (var i = 1; i < this.nx0 - 1; i++) {
        // Cell Center
        const cell_firstrow = i + 1 * this.nx0
        const cell_lastrow = i + (this.ny0 - 2) * this.nx0
        this.cellsoutsideFrame.push(cell_firstrow)
        this.cellsoutsideFrame.push(cell_lastrow)

        // Left and Right Edges of first row cell
        const lr_firstrow = this.point[cell_firstrow].neighbor.sort(function (a, b) {
          return b - a // Descending
        }).slice(0, 2)
        this.cellsoutsideFrame.push(lr_firstrow[0], lr_firstrow[1])

        // Left and Right Edges of last row cell
        const lr_lastrow = this.point[cell_lastrow].neighbor.sort(function (a, b) {
          return b - a // Descending
        }).slice(0, 2)
        this.cellsoutsideFrame.push(lr_lastrow[0], lr_lastrow[1])
      }
      for (var j = 1; j < this.ny0 - 1; j++) {
        // Cell Center
        const cell_firstcol = 1 + j * this.nx0
        const cell_lastcol = this.nx0 - 2 + j * this.nx0
        this.cellsoutsideFrame.push(cell_firstcol)
        this.cellsoutsideFrame.push(cell_lastcol)

        // Top and bottom Edges of first column cell
        const lr_firstcol = this.point[cell_firstcol].neighbor.sort(function (a, b) {
          return a - b // Ascending
        }).slice(0, 2)
        this.cellsoutsideFrame.push(lr_firstcol[0], lr_firstcol[1])

        // Top and bottom Edges of last column cell
        const lr_lastcol = this.point[cell_lastcol].neighbor.sort(function (a, b) {
          return a - b // Ascending
        }).slice(0, 2)
        this.cellsoutsideFrame.push(lr_lastcol[0], lr_lastcol[1])
      }
    }

    // Remove duplicates
    this.cellsoutsideFrame = [...new Set(this.cellsoutsideFrame.sort(function (a, b) {
      return a - b // Ascending
    }))]
  }

  // Fill the neighbor array for edges and vertices

  fill_neighbors (point) {
    for (var i in point) {
      if (this.types[0].indexOf(point[i].type) !== -1) {
        for (let j = 0; j < point[i].neighbor.length; j++) {
          point[point[i].neighbor[j]].neighbor.push(parseInt(i))
        }
        for (let j = 0; j < point[i].surround.length; j++) {
          point[point[i].surround[j]].neighbor.push(parseInt(i))
        }
      }
    }
    for (var i in point) {
      if (this.types[1].indexOf(point[i].type) !== -1 || this.types[2].indexOf(point[i].type) !== -1) {
        point[i].neighbor = [...new Set(point[i].neighbor)]
      }
    }
    return point
  }

  // For this function to work correctly, cells need to have their surrond to be exact and their neighbor to contain all correct edges (there may be more edges than the correct ones)
  // This function fills in the rest of the fields, and modify incorrect fields if needed

  fix_points (point) {
    // First pass - reset fields
    for (var i in point) {
      if (this.types[0].indexOf(point[i].type) !== -1) {
        point[i].adjacent = []
      }
      if (this.types[1].indexOf(point[i].type) !== -1) {
        point[i].adjacent = []
        point[i].neighbor = []
        point[i].edge_to_vertex = []
      }
      if (this.types[2].indexOf(point[i].type) !== -1) {
        point[i].adjacent = []
        point[i].neighbor = []
        point[i].edge_to_vertex = []
      }
    }

    // Second pass - correctly link edges with their incident vertices, and vice versa
    for (var i in point) {
      // For all cells
      if (this.types[0].indexOf(point[i].type) !== -1 && point[i].use !== -1) {
        const deltas = []
        let vertices = point[i].surround
        let edge_bank = point[i].neighbor
        vertices = [...new Set(vertices)]
        edge_bank = [...new Set(edge_bank)]
        // Find all possible pairs of vertices
        for (let j = 0; j < vertices.length; j++) {
          point[vertices[j]].neighbor.push(parseInt(i))
          for (let k = j + 1; k < vertices.length; k++) {
            let not_connected = false
            const vertex1 = point[vertices[j]]
            const vertex2 = point[vertices[k]]
            for (let l = 0; l < vertices.length; l++) {
              if (l !== j && l !== k) {
                if ((this.distance_to_line(vertex1, vertex2, point[vertices[l]]) < 0.001) && this.between_points(vertex1, vertex2, point[vertices[l]])) {
                  not_connected = true
                }
              }
            }
            if (!not_connected) {
              for (let l = 0; l < edge_bank.length; l++) {
                const delta = this.distance_to_line(vertex1, vertex2, point[edge_bank[l]])
                if (this.between_points(vertex1, vertex2, point[edge_bank[l]])) {
                  deltas.push({
                    diff: delta,
                    v1: Math.min(vertices[j], vertices[k]),
                    v2: Math.max(vertices[j], vertices[k]),
                    edge: edge_bank[l]
                  })
                }
              }
            }
          }
        }
        // Sort the distance, and find the best matches
        // caneff: an edge on its vertices' line is off it only by rounding, which differs with the cell size; counted as 0,
        // the stable sort keeps the order the edges were found in, so a cage's history keys are the same at every cell size
        const onLine = (delta) => (delta.diff < 0.001 ? 0 : delta.diff)
        deltas.sort((a, b) => onLine(a) - onLine(b))
        const edges = []
        for (let j = 0; j < vertices.length; j++) {
          // Fill in the edge_to_vertex data, and add the cell to the edge's neighbour
          point[deltas[j].edge].edge_to_vertex = [deltas[j].v1, deltas[j].v2]
          point[deltas[j].edge].neighbor.push(parseInt(i))
          edges.push(deltas[j].edge)
        }
        point[i].neighbor = edges
      }
    }
    // Third pass - fix cells and vertices' adjacent fields
    for (var i in point) {
      // For all edges, which now have correct edge_to_vertex and neighbor data
      if (this.types[2].indexOf(point[i].type) !== -1) {
        const edge = point[i]
        for (let j = 0; j < 2; j++) {
          // Fix vertices adjacent
          if (edge.edge_to_vertex) {
            if (edge.edge_to_vertex.length == 2) {
              point[edge.edge_to_vertex[j]].adjacent.push(parseInt(edge.edge_to_vertex[(j + 1) % 2]))
            }
          }
          // Fix cells adjacent
          if (edge.neighbor.length == 2) {
            point[edge.neighbor[j]].adjacent.push(parseInt(edge.neighbor[(j + 1) % 2]))
          }
        }
        // Fix vertices' edge_to_vertex
        if (edge.edge_to_vertex) {
          for (let j = 0; j < edge.edge_to_vertex.length; j++) { point[edge.edge_to_vertex[j]].edge_to_vertex.push(parseInt(i)) }
        }
      }
    }
    return point
  }

  // Create connections for all corners
  point_connect_corners (point) {
    for (const i in point) {
      if (this.types[2].indexOf(point[i].type) !== -1) {
        const edge = point[i]
        const cells = edge.neighbor
        const vertices = edge.edge_to_vertex
        if (vertices.length == 2) {
          for (let j = 0; j < cells.length; j++) {
            if (!!point[this.corner_table[cells[j]][vertices[0]]] && !!point[this.corner_table[cells[j]][vertices[1]]]) {
              point[this.corner_table[cells[j]][vertices[0]]].adjacent.push(parseInt(this.corner_table[cells[j]][vertices[1]]))
              point[this.corner_table[cells[j]][vertices[1]]].adjacent.push(parseInt(this.corner_table[cells[j]][vertices[0]]))
            }
          }
        }
        if (cells.length == 2) {
          for (let j = 0; j < 2; j++) {
            if (!!point[this.corner_table[cells[0]][vertices[j]]] && !!point[this.corner_table[cells[1]][vertices[j]]]) {
              point[this.corner_table[cells[1]][vertices[j]]].adjacent.push(parseInt(this.corner_table[cells[0]][vertices[j]]))
              point[this.corner_table[cells[0]][vertices[j]]].adjacent.push(parseInt(this.corner_table[cells[1]][vertices[j]]))
            }
          }
        }
      }
    }
    return point
  }

  // Add neighbor and surround to each of the corners
  point_fillin_corners (point) {
    const cells = []
    const corners = []
    for (const i in point) {
      if (this.types[0].indexOf(point[i].type) !== -1) {
        cells.push(parseInt(i))
      }
      if (this.types[3].indexOf(point[i].type) !== -1 && point[i].use === 1) {
        corners.push(parseInt(i))
        point[i].adjacent = []
        point[i].neighbor = []
        point[i].surround = []
      }
    }
    for (let i = 0; i < cells.length; i++) {
      this.corner_table[cells[i]] = []
      const cell = point[cells[i]]
      for (let j = 0; j < cell.surround.length; j++) {
        const vertex = point[cell.surround[j]]
        let min = 1
        let corner = 0
        for (let k = 0; k < corners.length; k++) {
          const corner_point = point[corners[k]]
          const diff = this.distance_to_line(cell, vertex, corner_point)
          if ((min > diff) && (Math.min(vertex.use, cell.use) !== -1) && this.between_points(vertex, cell, corner_point)) {
            min = diff
            corner = corners[k]
          }
        }
        if (corner !== 0) {
          point[corner].surround.push(parseInt(cell.surround[j]))
          point[corner].neighbor.push(parseInt(cells[i]))
          this.corner_table[cells[i]][cell.surround[j]] = corner
        }
      }
    }
    return point
  }

  // Helper functions
  distance_to_line (line1, line2, point) {
    if (!line1 || !line2 || !point) {
      return Number.MAX_VALUE
    }
    return Math.abs((line1.y - line2.y) * point.x - (line1.x - line2.x) * point.y + (line1.x * line2.y) - (line1.y * line2.x)) /
            Math.sqrt((line1.y - line2.y) ** 2 + (line1.x - line2.x) ** 2)
  }

  between_points (p1, p2, test) {
    if (!p1 || !p2 || !test) {
      return false
    }
    return (Math.min(p1.x, p2.x) <= (test.x + 0.00001)) && ((test.x - 0.00001) <= Math.max(p1.x, p2.x)) &&
            (Math.min(p1.y, p2.y) <= (test.y + 0.00001)) && ((test.y - 0.00001) <= Math.max(p1.y, p2.y))
  }

  // Create corners to be used by the puzzle
  create_corners (point, radius, k) {
    for (const i in point) {
      if (this.types[0].indexOf(point[i].type) !== -1 && point[i].use !== -1) {
        this.corner_table[i] = []
        const cell = point[i]
        for (let j = 0; j < cell.surround.length; j++) {
          point[k] = new Point(cell.x * radius + point[cell.surround[j]].x * (1 - radius), cell.y * radius + point[cell.surround[j]].y * (1 - radius), 6, [], [parseInt(cell.surround[j])], 1, [parseInt(i)])
          this.corner_table[i][cell.surround[j]] = parseInt(k)
          k = k + 1
        }
      }
    }
    return [point, k]
  }

  point_move (x, y, theta) {
    const x0 = this.canvasx * 0.5 + 0.5 // Rotate the canvas center +0.5, enter x,y +0.5 when moving in parallel
    const y0 = this.canvasy * 0.5 + 0.5
    let x1, y1, x2, y2
    theta = theta / 180 * Math.PI
    for (const i in this.point) {
      x1 = this.point[i].x + x
      y1 = this.point[i].y + y
      x2 = (x1 - x0) * Math.cos(theta) - (y1 - y0) * Math.sin(theta) + x0
      y2 = (x1 - x0) * Math.sin(theta) + (y1 - y0) * Math.cos(theta) + y0
      this.point[i].x = x2
      this.point[i].y = y2
    }
    this.point_usecheck()
  }

  search_center () {
    let xmax = 0
    let xmin = 1e5
    let ymax = 0
    let ymin = 1e5
    for (var i of this.centerlist) {
      if (this.point[i].x > xmax) {
        xmax = this.point[i].x
      }
      if (this.point[i].x < xmin) {
        xmin = this.point[i].x
      }
      if (this.point[i].y > ymax) {
        ymax = this.point[i].y
      }
      if (this.point[i].y < ymin) {
        ymin = this.point[i].y
      }
    }
    const x = (xmax + xmin) / 2
    const y = (ymax + ymin) / 2
    this.width = (xmax - xmin) / this.size + 2
    this.height = (ymax - ymin) / this.size + 2

    let min0; let min = 10e6
    let num = 0
    for (var i in this.point) {
      min0 = (x - this.point[i].x) ** 2 + (y - this.point[i].y) ** 2
      if (min0 < min) {
        min = min0
        num = i
      }
    }
    this.center_n = parseInt(num)
  }

  search_center_pixel () {
    const obj = this.gridspace_calculate()
    const yu = obj.yu
    const yd = obj.yd
    const xl = obj.xl
    const xr = obj.xr
    const x = (xl + xr) / 2
    const y = (yu + yd) / 2
    this.width = (xr - xl) / this.size + 1
    this.height = (yd - yu) / this.size + 1

    let min0; let min = 10e6
    let num = 0
    for (const i in this.point) {
      min0 = (x - this.point[i].x) ** 2 + (y - this.point[i].y) ** 2
      if (min0 < min) {
        min = min0
        num = i
      }
    }
    this.center_n = parseInt(num)

    let out = 1
    if (yu <= 0 || yd >= this.canvasy || xl <= 0 || xr >= this.canvasx) {
      out = 0
    }
    return out
  }

  rotate_UD () {
    this.point_reflect_UD()
    this.reflect[1] *= -1
    this.redraw()
  }

  rotate_LR () {
    this.point_reflect_LR()
    this.reflect[0] *= -1
    this.redraw()
  }

  point_reflect_LR () {
    const x0 = this.canvasx * 0.5 + 0.5
    for (const i in this.point) {
      this.point[i].x = 2 * x0 - this.point[i].x
    }
    this.point_usecheck()
  }

  point_reflect_UD () {
    const y0 = this.canvasy * 0.5 + 0.5
    for (const i in this.point) {
      this.point[i].y = 2 * y0 - this.point[i].y
    }
    this.point_usecheck()
  }

  rotate_center () {
    this.search_center_pixel() // Calculate center coordinates from pixel data
    this.point_move((this.canvasx * 0.5 - this.point[this.center_n].x + 0.5), (this.canvasy * 0.5 - this.point[this.center_n].y + 0.5), 0)
    this.point_usecheck()
    this.redraw()
  }

  rotate_size () {
    let out = 0
    let i = 0
    while (out === 0 && i < 10) { // If the image sticks out, try again 5 times
      out = this.search_center_pixel()
      this.width_c = this.width
      this.height_c = this.height
      this.canvasxy_update()
      this.canvas_size_setting()
      this.point_move((this.canvasx * 0.5 - this.point[this.center_n].x + 0.5), (this.canvasy * 0.5 - this.point[this.center_n].y + 0.5), 0)
      this.point_usecheck()
      this.redraw()
      i++
    }
  }

  rotate_grid (th, canvasupdate = true) {
    this.theta = (this.theta + th * this.reflect[0] * this.reflect[1] + 360) % 360
    if (canvasupdate) {
      this.canvasxy_update()
      this.canvas_size_setting()
    }
    this.point_move(0, 0, th)
    this.redraw()
  }

  rotate_theta (th, sign = 1) {
    th = (th + (sign * this.theta))
    if (this.reflect[0] === -1) {
      th = (180 - th + 360) % 360
    }
    if (this.reflect[1] === -1) {
      th = (360 - th + 360) % 360
    }
    th = th / 180 * Math.PI
    return th
  }

  resize_top (sign, celltype = 'black') {
    sign = parseInt(sign)
    if ((this.ny + 1 * sign) <= this.gridmax.square && (this.ny + 1 * sign) > 0) {
      this.resize_board('t', sign, celltype)
      this.redraw()
    } else {
      if (sign === 1) {
        errorMsg('Max row size reached <h2 class="warn">' + this.gridmax.square + '</h2>')
      } else {
        errorMsg('Min row size reached <h2 class="warn">1</h2>')
      }
    }
  }

  resize_bottom (sign, celltype = 'black') {
    sign = parseInt(sign)
    if ((this.ny + 1 * sign) <= this.gridmax.square && (this.ny + 1 * sign) > 0) {
      this.resize_board('b', sign, celltype)
      this.redraw()
    } else {
      if (sign === 1) {
        errorMsg('Max row size reached <h2 class="warn">' + this.gridmax.square + '</h2>')
      } else {
        errorMsg('Min row size reached <h2 class="warn">1</h2>')
      }
    }
  }

  resize_left (sign, celltype = 'black') {
    sign = parseInt(sign)
    if ((this.nx + 1 * sign) <= this.gridmax.square && (this.nx + 1 * sign) > 0) {
      this.resize_board('l', sign, celltype)
      this.redraw()
    } else {
      if (sign === 1) {
        errorMsg('Max column size reached <h2 class="warn">' + this.gridmax.square + '</h2>')
      } else {
        errorMsg('Min column size reached <h2 class="warn">1</h2>')
      }
    }
  }

  resize_right (sign, celltype = 'black') {
    sign = parseInt(sign)
    if ((this.nx + 1 * sign) <= this.gridmax.square && (this.nx + 1 * sign) > 0) {
      this.resize_board('r', sign, celltype)
      this.redraw()
    } else {
      if (sign === 1) {
        errorMsg('Max column size reached <h2 class="warn">' + this.gridmax.square + '</h2>')
      } else {
        errorMsg('Min column size reached <h2 class="warn">1</h2>')
      }
    }
  }

  make_resize_point_translator (side, sign, originalnx0, originalny0) {
    const stride = originalnx0 * originalny0
    if (side === 't') {
      // Shift point to the next row
      return (k) => {
        if (k >= 0) {
          k = parseInt(k)
          const band = Math.floor(k / stride)
          const offset = [1, 2, 3, 4, 8, 8, 8, 8, 12, 12, 12, 12][band] * originalnx0 || 0
          return k + offset * sign
        } else {
          return k
        }
      }
    }
    if (side === 'b') {
      // Maintain point in the same row
      return (k) => {
        if (k >= 0) {
          k = parseInt(k)
          const band = Math.floor(k / stride)
          const offset = [0, 1, 2, 3, 4, 4, 4, 4, 8, 8, 8, 8][band] * originalnx0 || 0
          return k + offset * sign
        } else {
          return k
        }
      }
    }
    if (side === 'l') {
      // Shift point to next column
      return (k) => {
        if (k >= 0) {
          k = parseInt(k)
          const factor = Math.floor(k / stride)
          const typeOffset = [0, 1, 2, 3, 4, 4, 4, 4, 8, 8, 8, 8][factor] || 0
          const pointsPerType = [1, 1, 1, 1, 4, 4, 4, 4, 4, 4, 4, 4][factor] || 1
          const normal_cursor = parseInt((k - typeOffset * stride) / pointsPerType)
          const offset = (parseInt(normal_cursor / originalnx0) + 1) * pointsPerType + typeOffset * originalny0
          return k + offset * sign
        } else {
          return k
        }
      }
    }
    if (side === 'r') {
      // Maintain point in the same column
      return (k) => {
        if (k >= 0) {
          k = parseInt(k)
          const factor = Math.floor(k / stride)
          const typeOffset = [0, 1, 2, 3, 4, 4, 4, 4, 8, 8, 8, 8][factor] || 0
          const pointsPerType = [1, 1, 1, 1, 4, 4, 4, 4, 4, 4, 4, 4][factor] || 1
          const normal_cursor = parseInt((k - typeOffset * stride) / pointsPerType)
          const offset = (parseInt(normal_cursor / originalnx0)) * pointsPerType + typeOffset * originalny0
          return k + offset * sign
        } else {
          return k
        }
      }
    }
  }

  resize_board (side, sign, celltype = 'black') {
    this.end_gesture() // caneff: before the points move (#1310)
    const originalspace = [...this.space]
    if (celltype === 'white') {
      const spaceSide = ['t', 'b', 'l', 'r'].indexOf(side)
      // Over, under, left, right
      if (sign === 1) {
        this.space[spaceSide] = this.space[spaceSide] + 1
      } else {
        if (this.space[spaceSide] > 0) {
          this.space[spaceSide] = this.space[spaceSide] - 1
        } else {
          return // Protect board content
        }
      }
    }
    const originalnx0 = parseInt(this.nx0)
    const originalny0 = parseInt(this.ny0)

    if (side === 't' || side === 'b') {
      this.ny = this.ny + (1 * sign) // Rows, Adding/Removing 1 row
      this.ny0 = this.ny + 4
      if ((this.get_orientation('t') % 2) === 0) {
        this.height0 = this.ny + 1
        this.height_c = this.height0
        this.height = this.height_c
        this.canvasy = this.height_c * this.size
      } else {
        this.width0 = this.ny + 1
        this.width_c = this.width0
        this.width = this.width_c
        this.canvasx = this.width_c * this.size
      }
    } else {
      this.nx = this.nx + (1 * sign) // Columns, Adding/Removing 1 column
      this.nx0 = this.nx + 4
      if ((this.get_orientation('r') % 2) === 0) {
        this.width0 = this.nx + 1
        this.width_c = this.width0
        this.width = this.width_c
        this.canvasx = this.width_c * this.size
      } else {
        this.height0 = this.nx + 1
        this.height_c = this.height0
        this.height = this.height_c
        this.canvasy = this.height_c * this.size
      }
    }

    // Find the missing and added boxes
    const old_centerlist = this.centerlist
    const old_idealcenterlist = [] // If no box was missing
    for (let j = 2 + originalspace[0]; j < originalny0 - 2 - originalspace[1]; j++) {
      for (let i = 2 + originalspace[2]; i < originalnx0 - 2 - originalspace[3]; i++) { // the top and left edges are unused
        old_idealcenterlist.push(i + j * originalnx0)
      }
    }
    const boxremove = old_idealcenterlist.filter(x => old_centerlist.indexOf(x) === -1)
    const boxadd = old_centerlist.filter(x => old_idealcenterlist.indexOf(x) === -1)

    this.create_point()
    this.centerlist = []
    // Create full centerlist to allow correct board centering
    for (let j = 2; j < this.ny0 - 2; j++) {
      for (let i = 2; i < this.nx0 - 2; i++) {
        this.centerlist.push(i + j * (this.nx0))
      }
    }

    this.search_center()
    this.center_n0 = this.center_n
    this.canvasxy_update()
    this.canvas_size_setting()
    this.point_move((this.canvasx * 0.5 - this.point[this.center_n].x + 0.5), (this.canvasy * 0.5 - this.point[this.center_n].y + 0.5), this.theta)
    if (this.reflect[0] === -1) {
      this.point_reflect_LR()
    }
    if (this.reflect[1] === -1) {
      this.point_reflect_UD()
    }

    // Translate function
    const translate_fn = this.make_resize_point_translator(side, sign, originalnx0, originalny0)

    // Reset centerlist to match the margins
    this.centerlist = []
    for (let j = 2 + this.space[0]; j < this.ny0 - 2 - this.space[1]; j++) {
      for (let i = 2 + this.space[2]; i < this.nx0 - 2 - this.space[3]; i++) { // the top and left edges are unused
        this.centerlist.push(i + j * (this.nx0))
      }
    }

    // Remove Box elements
    for (let n = 0; n < boxremove.length; n++) {
      const num = boxremove[n]
      const m = translate_fn(num)
      const index = this.centerlist.indexOf(m)
      if (index !== -1) {
        this.centerlist.splice(index, 1)
      }
    }

    // Add Box elements
    for (let n = 0; n < boxadd.length; n++) {
      const num = boxadd[n]
      const m = translate_fn(num)
      const index = this.centerlist.indexOf(m)
      if (index === -1) {
        this.centerlist.push(m)
      }
    }

    this.make_frameline()
    this.translate_puzzle_elements(translate_fn)
  }

  // Universal function to translate all elements in a puzzle:
  // - cursor
  // - selection
  // - conflicts
  // - all pu_q and pu_a puzzle elements
  // - embedded solution (single and multiple)
  //
  // Currently used for resizing the board.
  // Or in the future to insert or delete a row/col, given the proper translate function.
  translate_puzzle_elements (translate_fn) {
    this.cursol = translate_fn(this.cursol)
    this.cursolS = translate_fn(this.cursolS)
    if (this.last_press !== null) {
      this.last_press = translate_fn(this.last_press)
    }
    this.freelinecircle_g[0] = translate_fn(this.freelinecircle_g[0])
    this.freelinecircle_g[1] = translate_fn(this.freelinecircle_g[1])
    this.selection = this.selection.map(translate_fn)
    this.conflict_cells = this.conflict_cells.map(translate_fn)

    const pu_qa = ['pu_q', 'pu_a', 'pu_q_col', 'pu_a_col']

    for (const i of pu_qa) {
      // Translate redo/undo/replay buffer
      for (const commandstack of ['command_redo', 'command_undo', 'command_replay']) {
        // caneff: copies, since a save tells a changed entry by identity (#978)
        this[i][commandstack].__a = this[i][commandstack].__a.map(a => a && this.translateEntry([...a], translate_fn))
      }

      // Translate point features
      for (const feature of ['surface', 'number', 'numberS', 'symbol']) {
        if (this[i][feature]) {
          const temp = this[i][feature]
          this[i][feature] = {}
          const keys = Object.keys(temp)
          for (let k = 0; k < keys.length; k++) {
            const m = translate_fn(keys[k])
            this[i][feature][m] = temp[keys[k]]
          }
        }
      }

      // Translate point-pair features
      for (const feature of ['line', 'lineE', 'deletelineE', 'wall', 'cage']) {
        if (this[i][feature]) {
          const temp = this[i][feature]
          this[i][feature] = {}
          for (const k in temp) {
            if (k.includes(',')) {
              const k1 = translate_fn(k.split(',')[0])
              const k2 = translate_fn(k.split(',')[1])
              const key = (k1.toString() + ',' + k2.toString())
              this[i][feature][key] = temp[k]
            } else { // Exception for 'x' mark
              const m = translate_fn(k)
              this[i][feature][m] = temp[k]
            }
          }
        }
      }

      // Translate point array features
      for (const feature of LIST_FEATURES) {
        if (this[i][feature]) {
          const temp = this[i][feature]
          this[i][feature] = new Array(temp.length)
          for (const k in temp) {
            if (Array.isArray(temp[k])) {
              for (let m = 0; m <= (temp[k].length - 1); m++) {
                temp[k][m] = translate_fn(temp[k][m])
              }
            }
            this[i][feature][k] = temp[k]
          }
        }
      }
    }

    // Translate solution
    if (this.solution) {
      // caneff: a solution entry is a cell index, an exact surface array [cell, color...], or a "cell,value" key such as "75,1E"
      const translate_solution_cell = (entry) => {
        if (Array.isArray(entry)) {
          return [translate_fn(entry[0]), ...entry.slice(1)]
        }
        const parts = entry.toString().split(',')
        parts[0] = translate_fn(parts[0])
        return parts.join(',')
      }
      if (!this.multisolution) {
        const sol = JSON.parse(this.solution)
        for (const sol_count in sol) {
          if (sol[sol_count]) {
            switch (parseInt(sol_count)) {
              case 0: // shading
                for (const i in sol[sol_count]) {
                  sol[sol_count][i] = translate_solution_cell(sol[sol_count][i])
                }
                break
              case 1: // Line / FreeLine
              case 2: // Edge / FreeEdge
              case 3: // Wall
                for (const i in sol[sol_count]) {
                  const parts = sol[sol_count][i].split(',')
                  parts[0] = translate_fn(parts[0])
                  parts[1] = translate_fn(parts[1])
                  sol[sol_count][i] = parts.join(',')
                }
                break
              case 4: // Number
                for (const i in sol[sol_count]) {
                  const parts = sol[sol_count][i].split(',')
                  parts[0] = translate_fn(parts[0])
                  sol[sol_count][i] = parts.join(',')
                }
                break
              case 5: // Symbol
                for (const i in sol[sol_count]) {
                  sol[sol_count][i] = translate_solution_cell(sol[sol_count][i])
                }
                break
            }
            sol[sol_count].sort()
          }
        }
        pu.solution = JSON.stringify(sol)
      } else {
        const sol = this.solution
        let sol_count = -1 // as list indexing starts at 0

        // loop through and check which "OR" settings are selected
        for (const id of this.answer_check_ticked(true)) {
          // incrementing solution count by 1
          sol_count++

          // Extracting the checkbox id. First 7 chracters "sol_or_" are sliced.
          const sol_id = id.slice(7)
          switch (sol_id) {
            case 'surface':
            case 'surface_exact':
            case 'number':
            case 'math':
              for (const i in sol[sol_count]) {
                sol[sol_count][i] = translate_solution_cell(sol[sol_count][i])
              }
              break
            case 'loopline':
            case 'loopline_exact':
            case 'loopedge':
            case 'loopedge_exact':
            case 'wall':
              for (const i in sol[sol_count]) {
                const parts = sol[sol_count][i].split(',')
                parts[0] = translate_fn(parts[0])
                parts[1] = translate_fn(parts[1])
                sol[sol_count][i] = parts.join(',')
              }
              break
            case 'square':
            case 'circle':
            case 'tri':
            case 'arrow':
            case 'battleship':
            case 'tent':
            case 'star':
            case 'akari':
            case 'mine':
              for (const i in sol[sol_count]) {
                sol[sol_count][i] = translate_fn(sol[sol_count][i]).toString()
              }
              break
          }
          sol[sol_count].sort()
        }
      }
    }
  }

  rotate_reset () {
    this.end_gesture() // caneff: (#1310)
    this.width_c = this.width0
    this.height_c = this.height0
    this.center_n = this.center_n0 // reset for maketext
    this.canvasxy_update()
    this.canvas_size_setting()
    this.point_move((this.canvasx * 0.5 - this.point[this.center_n].x + 0.5), (this.canvasy * 0.5 - this.point[this.center_n].y + 0.5), 0)
    this.redraw()
  }

  point_usecheck () {
    for (const i in this.point) {
      if (this.point[i].use !== -1) {
        if (this.point[i].x < this.margin || this.point[i].x > this.canvasx - this.margin || this.point[i].y < this.margin || this.point[i].y > this.canvasy - this.margin) {
          this.point[i].use = 0
        } else {
          this.point[i].use = 1
        }
      }
    }
  }

  canvasxy_update () { // space for imagesave
    this.size = this.displaysize
    this.canvasx = (this.width_c) * this.size
    this.canvasy = (this.height_c) * this.size
  }

  canvas_size_setting () {
    this.canvas.width = this.canvasx * this.resol
    this.canvas.height = this.canvasy * this.resol
    PatchRedraw.forget(this.canvas) // caneff: setting a canvas's size blanks it (#987)
    this.ctx.scale(this.resol, this.resol)
    this.canvas.style.width = this.canvasx.toString() + 'px'
    this.canvas.style.height = this.canvasy.toString() + 'px'
    this.obj.style.width = this.canvas.style.width
    this.obj.style.height = this.canvas.style.height
  }

  gridspace_calculate () {
    this.redraw()
    // ピクセルデータから計算
    const pixels = this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height)
    const data = pixels.data

    const iswhite = function (r, g, b) {
      return (r > 250) && (g > 250) && (b > 250)
    }
    for (var i = 0, len = data.length; i < len; i += 4) {
      var r = data[i]
      var g = data[i + 1]
      var b = data[i + 2]
      if (!iswhite(r, g, b)) {
        var yu = (Math.floor((i / 4) / this.canvas.width)) / this.resol
        break
      }
    }
    ;
    for (var i = data.length - 4; i > 0; i -= 4) {
      var r = data[i]
      var g = data[i + 1]
      var b = data[i + 2]
      if (!iswhite(r, g, b)) {
        var yd = (Math.floor((i / 4) / this.canvas.width) + 1) / this.resol
        break
      }
    }
    for (var i = 0, len = data.length; i < len; i += 4) {
      var j = ((i / 4) % this.canvas.height) * this.canvas.width * 4 + Math.floor((i / 4) / this.canvas.height) * 4
      var r = data[j]
      var g = data[j + 1]
      var b = data[j + 2]
      if (!iswhite(r, g, b)) {
        var xl = (((j / 4) % this.canvas.width)) / this.resol
        break
      }
    }
    ;
    for (var i = data.length - 4; i > 0; i -= 4) {
      var j = ((i / 4) % this.canvas.height) * this.canvas.width * 4 + Math.floor((i / 4) / this.canvas.height) * 4
      var r = data[j]
      var g = data[j + 1]
      var b = data[j + 2]
      if (!iswhite(r, g, b)) {
        var xr = (((j / 4) % this.canvas.width) + 1) / this.resol
        break
      }
    }

    const obj = {}
    obj.yu = yu
    obj.yd = yd
    obj.xl = xl
    obj.xr = xr
    return obj
  }

  grid_is_square () {
    return (this.gridtype == 'square' || this.gridtype == 'kakuro' || this.gridtype == 'sudoku')
  }

  get_orientation (direction) {
    // direction 'r' 't' 'l' 'b' right/top/left/bottom
    // vertical reflect does not affect top/bottom orientation and horizontal reflect does not affect left/right orientation
    let b, c
    if (this.theta === 0) {
      b = [0, 1, 2, 3]
    } else if (this.theta === 90) {
      b = [3, 0, 1, 2]
    } else if (this.theta === 180) {
      b = [2, 3, 0, 1]
    } else if (this.theta === 270) {
      b = [1, 2, 3, 0]
    }
    if (this.reflect[0] === -1 && this.reflect[1] === -1) {
      c = b[0]
      b[0] = b[2]
      b[2] = c
    } else if (this.reflect[0] === -1 && (direction === 'l' || direction === 'r')) {
      c = b[0]
      b[0] = b[2]
      b[2] = c
    } else if (this.reflect[1] === -1 && (direction === 't' || direction === 'b')) {
      c = b[0]
      b[0] = b[2]
      b[2] = c
    }
    return b[2]
  }
})
