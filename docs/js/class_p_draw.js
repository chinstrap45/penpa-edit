// The engine's drawing on the board canvas: methods of Puzzle, added by `addToPuzzle` (class_p.js).
/* eslint-disable camelcase, eqeqeq, no-redeclare, no-var */
/* global addToPuzzle */
// caneff: the selection and cursor outlines are blue over a white hairline, with no glow, since red means a cell that breaks a rule
const SELECTION_COLOUR = 'oklch(0.55 0.13 255)'

const HAIRLINE_COLOUR = 'oklch(1 0 0)'

const HAIRLINE_WIDTH_PER_SELECTION_WIDTH = 1.37

const PICKING_WIDTH_PER_SELECTION_WIDTH = 1.9

// caneff: a selected cell's fill: a hueless grey, so it never reads like the conflict pink; the board is white in both themes
const SELECTION_FILL = 'oklch(0.538 0 0 / 0.05)'

addToPuzzle(class {
  /// //////////////////////////////
  //   draw
  /// //////////////////////////////

  update_bg_image_url (url) {
    this.bg_image_data.url = url

    this.bg_image_canvas = null

    this.bg_image = new Image()
    this.bg_image.crossOrigin = 'anonymous'
    this.bg_image.src = this.bg_image_data.url
    this.bg_image.onload = () => this.extract_bg_image_pixels()
  }

  extract_bg_image_pixels () {
    if (this.bg_image) {
      const data = this.bg_image_data

      // Create a temporary canvas and write the image to it
      const canvas = Puzzle.host.newCanvas()
      const ctx = canvas.getContext('2d')
      canvas.width = this.bg_image.width
      canvas.height = this.bg_image.height
      ctx.drawImage(this.bg_image, 0, 0)

      // Extract the canvas data
      const raw_data = ctx.getImageData(0, 0, canvas.width, canvas.height)

      // Set alpha channel if given an opacity parameter
      if (data.opacity >= 0 && data.opacity < 100) {
        let opacity = 255 * data.opacity / 100
        opacity = Math.max(0, Math.min(opacity, 255))

        for (let i = 0; i < raw_data.data.length; i += 4) { raw_data.data[i + 3] = opacity }
      }

      // Mask out white pixels if requested
      if (data.mask_white) {
        const t = data.threshold
        for (let i = 0; i < raw_data.data.length; i += 4) {
          const [r, g, b] = raw_data.data.slice(i, i + 3)
          if (r > t && g > t && b > t) { raw_data.data[i + 3] = 0 }
        }
      }

      // Write the data back to the canvas for drawing
      ctx.putImageData(raw_data, 0, 0)

      this.bg_image_canvas = canvas

      this.redraw()
    }
  }

  update_bg_image_attrs (values) {
    for (const v of ['x', 'y', 'width', 'height', 'opacity', 'threshold']) {
      const value = parseInt(values[v])

      if (!Number.isNaN(value)) { this.bg_image_data[v] = value } else { delete this.bg_image_data[v] }
    }
    this.bg_image_data.foreground = Boolean(values.foreground)
    this.bg_image_data.mask_white = Boolean(values.mask_white)
    this.extract_bg_image_pixels()
  }

  bg_image_scale (size = this.size) {
    return size / this.link_size
  }

  // caneff: bg_image_data in the cell size a link states
  bg_image_data_at_size (size) {
    const data = Object.assign({}, this.bg_image_data)
    const scale = this.bg_image_scale(size)
    // The image's own size is drawn scaled too, but a link holds no such size: write it, or Penpa+ draws it unscaled
    if (scale !== 1 && !data.width && !data.height && this.bg_image && this.bg_image.width) {
      data.width = this.bg_image.width
      data.height = this.bg_image.height
    }
    for (const v of ['x', 'y', 'width', 'height']) {
      if (data[v] !== undefined) { data[v] = Math.round(data[v] * scale) }
    }
    return data
  }

  draw_bg_image () {
    if (this.bg_image && this.bg_image_canvas) {
      const data = this.bg_image_data
      const scale = this.bg_image_scale()

      // Take the width/height from the given parameters or from the given image if not
      let width = data.width
      let height = data.height
      if (!width) {
        if (!height) {
          width = this.bg_image.width
          height = this.bg_image.height
        } else { width = (this.bg_image.width / this.bg_image.height) * height }
      } else if (!height) { height = (this.bg_image.height / this.bg_image.width) * width }

      this.ctx.drawImage(this.bg_image_canvas, data.x * scale, data.y * scale, width * scale, height * scale)
    }
  }

  redraw (svgcall = false, check_sol = true) {
    try {
      if (check_sol) {
        // caneff: a checker error is logged and must not skip the draw. The check comes first, as the draw shows its conflicts.
        try {
          const verdict = this.check_solution()
          if (verdict.newly_solved) {
            this.solved_notice(verdict)
          }
        } catch (err) {
          console.error(err)
        }
      }
      PatchRedraw.paint(this, svgcall) // caneff: a large board repaints only what changed (#987)
    } catch (err) { // don't crash the UI
      console.error(err)
    }
  }

  flushcanvas (svgcall) {
    if (svgcall) {
      this.ctx.fillStyle = Color.TRANSPARENTWHITE
      this.ctx.fillRect(0, 0, this.canvasx, this.canvasy)
    } else {
      this.ctx.fillStyle = Color.WHITE
      this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height)
    }
  }

  draw () {
    // override
  }

  draw_frame () {
    this.drawing_frame = true // caneff: engine_bridge_ink.js widens the frame's lines less than the rest
    try {
      for (const i in this.frame) {
        if (this.frame[i] && !this.pu_q.deletelineE[i]) {
          set_line_style(this.ctx, this.frame[i])
          const i1 = i.split(',')[0]
          const i2 = i.split(',')[1]
          this.ctx.beginPath()
          this.ctx.moveTo(this.point[i1].x, this.point[i1].y)
          this.ctx.lineTo(this.point[i2].x, this.point[i2].y)
          this.ctx.stroke()
        }
      }
    } finally {
      this.drawing_frame = false
    }
  }

  draw_frameBold () {
    this.drawing_frame = true // caneff: as in draw_frame
    try {
      /* frame-B */
      for (const i in this.frame) {
        if (this.frame[i] === 2 && !this.pu_q.deletelineE[i]) {
          set_line_style(this.ctx, this.frame[i])
          const i1 = i.split(',')[0]
          const i2 = i.split(',')[1]
          this.ctx.beginPath()
          this.ctx.moveTo(this.point[i1].x, this.point[i1].y)
          this.ctx.lineTo(this.point[i2].x, this.point[i2].y)
          this.ctx.stroke()
        }
      }
    } finally {
      this.drawing_frame = false
    }
  }

  draw_polygonsp (pu) {
    for (let i = 0; i < this[pu].polygon.length; i++) {
      if (this[pu].polygon[i][0] != null) {
        this.ctx.setLineDash([])
        this.ctx.lineCap = 'square'
        if (this.custom_colors_on && this[pu + '_col'].polygon[i]) {
          this.ctx.strokeStyle = this[pu + '_col'].polygon[i]
          this.ctx.fillStyle = this[pu + '_col'].polygon[i]
        } else {
          this.ctx.strokeStyle = Color.BLACK
          this.ctx.fillStyle = Color.BLACK
        }
        this.ctx.lineWidth = 1
        this.ctx.beginPath()
        this.ctx.moveTo(this.point[this[pu].polygon[i][0]].x, this.point[this[pu].polygon[i][0]].y)
        for (let j = 1; j < this[pu].polygon[i].length; j++) {
          this.ctx.lineTo(this.point[this[pu].polygon[i][j]].x, this.point[this[pu].polygon[i][j]].y)
        }
        this.ctx.stroke()
        this.ctx.fill()
      }
    }
  }

  draw_surface (pu, num = '') {
    if (num) {
      var keys = []
      let key0 = num + ''
      if (this[pu].surface[key0]) {
        keys.push(key0)
      }
      for (var i = 0; i < this.point[num].adjacent.length; i++) {
        key0 = this.point[num].adjacent[i] + ''
        if (keys.indexOf(key0) === -1 && this[pu].surface[key0]) {
          keys.push(key0)
        }
      }
    } else {
      var keys = Object.keys(this[pu].surface)
    }
    const draw_cell = (i) => {
      // XXX [ZW] Not sure why this was happening (grid resizing...?) but if this gets
      // called with a cell with no surrounding vertices, bail out to continue rendering
      if (this.point[i].surround.length == 0) {
        return
      }

      this.ctx.beginPath()
      this.ctx.moveTo(this.point[this.point[i].surround[0]].x, this.point[this.point[i].surround[0]].y)
      for (let j = 1; j < this.point[i].surround.length; j++) {
        this.ctx.lineTo(this.point[this.point[i].surround[j]].x, this.point[this.point[i].surround[j]].y)
      }
      this.ctx.closePath()
      this.ctx.fill()
      this.ctx.stroke()
    }

    const draw_cell_multi = (i, colors, cc) => {
      // XXX [ZW] Not sure why this was happening (grid resizing...?) but if this gets
      // called with a cell with no surrounding vertices, bail out to continue rendering
      if (this.point[i].surround.length == 0) {
        return
      }
      if (!colors.length) { return }

      // Use an empty array if none was provided. Empty array is like an array with undefined in each slot
      if (!cc) { cc = [] }

      // Kinda weird hack: if there's too few colors, duplicate each of them. This
      // is because the basic drawing technique we use for multi-color where each color
      // gets a triangle. If there's too few colors, the outer edges of the triangles
      // might be inside the cell, leaving some blank area.
      while (colors.length < 3) {
        const new_colors = []
        const new_cc = []
        for (const c in colors) {
          new_colors.push(colors[c])
          new_colors.push(colors[c])
          new_cc.push(cc[c])
          new_cc.push(cc[c])
        }
        colors = new_colors
        cc = new_cc
      }

      // Create a clipping path using the boundaries of this cell
      this.ctx.save()
      this.ctx.beginPath()
      this.ctx.moveTo(this.point[this.point[i].surround[0]].x, this.point[this.point[i].surround[0]].y)
      for (let j = 1; j < this.point[i].surround.length; j++) {
        this.ctx.lineTo(this.point[this.point[i].surround[j]].x, this.point[this.point[i].surround[j]].y)
      }
      this.ctx.clip()

      // Helper to get a point far away at a given angle from the center point of a cell
      const get_ray = (point, n) => {
        const angle = n * 2 * Math.PI / colors.length - 1.2
        const dist = 2 * this.size
        return [point.x + Math.cos(angle) * dist, point.y + Math.sin(angle) * dist]
      }

      // Draw wedges for each color
      let n = 0
      for (const c in colors) {
        set_surface_style(this.ctx, colors[c])
        if (cc) {
          this.ctx.fillStyle = cc[c]
          this.ctx.strokeStyle = cc[c]
        }

        this.ctx.beginPath()
        this.ctx.moveTo(this.point[i].x, this.point[i].y)
        this.ctx.lineTo(...get_ray(this.point[i], n))
        this.ctx.lineTo(...get_ray(this.point[i], n + 1))
        this.ctx.closePath()
        this.ctx.fill()

        this.ctx.stroke()

        n++
      }

      // Take away the clipping path
      this.ctx.restore()
    }

    // Draw normal surface colors
    for (let k = 0; k < keys.length; k++) {
      var i = keys[k]
      if (this.rect_surface_draw && this.surface_remove && this.selection.includes(parseInt(i))) { continue }
      // Draw multi-color cell if there's more than one value
      if (Array.isArray(this[pu].surface[i])) { draw_cell_multi(i, this[pu].surface[i], this[pu + '_col'].surface[i]) } else {
        set_surface_style(this.ctx, this[pu].surface[i])
        if (this.custom_colors_on && this[pu + '_col'].surface[i]) {
          this.ctx.fillStyle = this[pu + '_col'].surface[i]
          this.ctx.strokeStyle = this.ctx.fillStyle
        }
        draw_cell(i)
      }
    }

    // Draw rectangular surface add/remove if currently active
    if (this.rect_surface_draw && !this.surface_remove) {
      let color = this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][1]
      if (this.rect_surface_secondary) { color = this.secondcolor }

      set_surface_style(this.ctx, color)

      if (this.custom_colors_on) {
        const cc = this.get_surface_color(color)
        this.ctx.fillStyle = cc
        this.ctx.strokeStyle = this.ctx.fillStyle
      }

      for (var i of this.selection) { draw_cell(i) }
    }
  }

  draw_freecircle () {
    /* free_circle */
    if (((this.mode[this.mode.qa].edit_mode === 'line' || this.mode[this.mode.qa].edit_mode === 'lineE') && this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === '3') || this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === 'polygon') {
      this.ctx.setLineDash([])
      this.ctx.fillStyle = Color.TRANSPARENTBLACK
      if (this.drawing && this.mode[this.mode.qa][this.mode[this.mode.qa].edit_mode][0] === 'polygon') {
        this.ctx.strokeStyle = Color.RED
      } else {
        this.ctx.strokeStyle = Color.BLUE_LIGHT
      }
      this.ctx.lineWidth = 4
      this.ctx.lineCap = 'round' // caneff: not whatever was drawn last, which a patch may not draw (#987)
      const i1 = this.freelinecircle_g[0]
      const i2 = this.freelinecircle_g[1]
      if (i1 != -1) {
        this.draw_circle(this.ctx, this.point[i1].x, this.point[i1].y, 0.3)
      }
      if (i2 != -1) {
        this.draw_circle(this.ctx, this.point[i2].x, this.point[i2].y, 0.3)
      }
      // Preview the line
      if (i1 != -1 && i2 != -1) {
        this.ctx.beginPath()
        this.ctx.moveTo(this.point[i1].x, this.point[i1].y)
        this.ctx.lineTo(this.point[i2].x, this.point[i2].y)
        this.ctx.stroke()
      }
    }
  }

  draw_cursol () {
    this.outline_strokes(() => this.stroke_cursol())
  }

  stroke_cursol () {
    const edit_mode = this.mode[this.mode.qa].edit_mode
    /* cursol */
    if (((edit_mode === 'number' && !this.number_multi_enabled()) || edit_mode === 'symbol') && this.point[this.cursol]) {
      set_line_style(this.ctx, 99)
      this.ctx.fillStyle = Color.TRANSPARENTBLACK
      const submode = this.mode[this.mode.qa][edit_mode][0]
      if (edit_mode === 'number' && (submode === '3' || submode === '9')) {
        if (this.cursolS && this.point[this.cursolS]) {
          this.draw_polygon(this.ctx, this.point[this.cursolS].x, this.point[this.cursolS].y, 0.2, 4, 45)
        } else {
          this.default_cursol()
        }
      } else if (this.draw_edges) {
        this.draw_polygon(this.ctx, this.point[this.cursol].x, this.point[this.cursol].y, 0.2, 4, 45)
      } else {
        this.default_cursol()
      }
    }
  }

  default_cursol () {
    this.ctx.beginPath()
    this.ctx.moveTo(this.point[this.point[this.cursol].surround[0]].x, this.point[this.point[this.cursol].surround[0]].y)
    for (let j = 1; j < this.point[this.cursol].surround.length; j++) {
      this.ctx.lineTo(this.point[this.point[this.cursol].surround[j]].x, this.point[this.point[this.cursol].surround[j]].y)
    }
    this.ctx.closePath()
    this.ctx.stroke()
    this.ctx.fill()
  }

  draw_conflicts () {
    const keys = this.conflict_cells
    for (let k = 0; k < keys.length; k++) {
      const i = keys[k]
      set_surface_style(this.ctx, 100)
      this.ctx.beginPath()
      this.ctx.moveTo(this.point[this.point[i].surround[0]].x, this.point[this.point[i].surround[0]].y)
      for (let j = 1; j < this.point[i].surround.length; j++) {
        this.ctx.lineTo(this.point[this.point[i].surround[j]].x, this.point[this.point[i].surround[j]].y)
      }
      this.ctx.closePath()
      this.ctx.fill()
      this.ctx.stroke()
    }
  }

  // caneff: every stroke `draw` makes on the board comes out as the selection outline, `times` as thick
  outline_strokes (draw, times = 1) {
    const ctx = this.ctx
    const stroke = ctx.stroke
    ctx.stroke = function (...path) {
      for (const [strokeStyle, lineWidth] of [[HAIRLINE_COLOUR, this.lineWidth * times * HAIRLINE_WIDTH_PER_SELECTION_WIDTH], [SELECTION_COLOUR, this.lineWidth * times]]) {
        const before = { strokeStyle: this.strokeStyle, lineWidth: this.lineWidth }
        Object.assign(this, { strokeStyle, lineWidth })
        try {
          stroke.apply(this, path)
        } finally {
          Object.assign(this, before)
        }
      }
    }
    try {
      draw()
    } finally {
      ctx.stroke = stroke
    }
  }

  draw_selection () {
    this.outline_strokes(() => this.stroke_selection(), this.picks_cells ? PICKING_WIDTH_PER_SELECTION_WIDTH : 1)
  }

  stroke_selection () {
    const edit_mode = this.mode[this.mode.qa].edit_mode
    if (edit_mode === 'sudoku' || this.number_multi_enabled() || edit_mode === 'multicolor' ||
            (edit_mode === 'cage' && this.mode[this.mode.qa].cage[0] === '1')) {
      // [ZW] removing this for now, preventing escape to clear selection, not sure what the purpose is
      // since we dont want single cell highlighed while in killer submode
      // if (this.selection.length === 0 && this.mode[this.mode.qa].edit_mode === "sudoku") {
      //    // check if cursor is in centerlist, to avoid border/edge case
      //    let cursorexist = this.centerlist.indexOf(this.cursol);
      //    if (cursorexist !== -1) {
      //        this.selection.push(this.cursol);
      //    }
      // }
      let irregular = false
      let total_radius, radius
      const offset = 3.7

      const regulars = ['square', 'hex', 'tri', 'pyramid', 'iso', 'cairo_pentagonal', 'sudoku', 'kakuro', 'tetrakis_square', 'deltaoidal_trihexagonal']
      set_line_style(this.ctx, 101)

      if (regulars.indexOf(this.gridtype) !== -1 && !!this.selection[0]) { // If all cells are the same shape, no need to recompute
        let stop = false
        for (var k of this.selection) {
          if (this.point[k].type == 0 && !stop) {
            total_radius = Math.sqrt((this.point[k].x - ((this.point[this.point[k].surround[0]].x) + (this.point[this.point[k].surround[1]].x)) * 0.5) ** 2 +
                            (this.point[k].y - ((this.point[this.point[k].surround[0]].y) + (this.point[this.point[k].surround[1]].y)) * 0.5) ** 2)
            radius = (total_radius - offset) / total_radius
            stop = true
          }
        }
      } else {
        irregular = true
      }

      for (var k of this.selection) {
        if (this.point[k].type !== 0) { // Edge or Vertex
          this.ctx.fillStyle = Color.TRANSPARENTBLACK
          this.ctx.lineWidth = 2

          this.draw_circle(this.ctx, this.point[k].x, this.point[k].y, 0.15)
        } else { // Standard Cell
          const cell = this.point[k]
          if (irregular) {
            total_radius = Math.sqrt((cell.x - ((this.point[cell.surround[0]].x) + (this.point[cell.surround[1]].x)) * 0.5) ** 2 +
                            (cell.y - ((this.point[cell.surround[0]].y) + (this.point[cell.surround[1]].y)) * 0.5) ** 2)
            radius = (total_radius - offset) / total_radius
          }

          this.ctx.beginPath()
          this.ctx.moveTo(cell.x * (1 - radius) + this.point[cell.surround[0]].x * radius,
            cell.y * (1 - radius) + this.point[cell.surround[0]].y * radius)

          for (let j = 0; j < cell.surround.length - 1; j++) {
            this.ctx.lineTo(cell.x * (1 - radius) + this.point[cell.surround[j + 1]].x * radius,
              cell.y * (1 - radius) + this.point[cell.surround[j + 1]].y * radius)
          }
          this.ctx.closePath()
          this.ctx.fillStyle = SELECTION_FILL
          this.ctx.fill()
          this.ctx.stroke()
        }
      }
    }
  }

  draw_cage (pu) {
    const r = 0.17
    // Below are the list of grids that will "smartly" combine corners to draw
    const smarts = ['tri', 'tetrakis_square', 'deltoidal_trihexagonal', 'penrose_P3', 'rhombitrihexagonal']
    if (smarts.indexOf(this.gridtype) === -1) {
      for (const i in this[pu].cage) {
        const i1 = i.split(',')[0]
        const i2 = i.split(',')[1]
        // Corners in same cell, simply connect them with a line
        if (this.point[i1].neighbor[0] == this.point[i2].neighbor[0]) {
          set_line_style(this.ctx, this[pu].cage[i])
          if (this.custom_colors_on && this[pu + '_col'].cage[i]) {
            this.ctx.strokeStyle = this[pu + '_col'].cage[i]
          }
          const p1 = this.get_cage_coordinates(i1, r)
          const p2 = this.get_cage_coordinates(i2, r)
          const intersect = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2]
          this.ctx.beginPath()
          this.ctx.moveTo(intersect[0], intersect[1])
          this.ctx.lineTo(p1[0], p1[1])
          this.ctx.stroke()
          this.ctx.beginPath()
          this.ctx.moveTo(intersect[0], intersect[1])
          this.ctx.lineTo(p2[0], p2[1])
          this.ctx.stroke()
        } else {
          // Corners in adjacent cells, find intersection of the side lines and connect corners to intersection
          if (this.point[i1].surround[0] != this.point[i2].surround[0]) {
            // If this is printed, something has gone wrong
            console.log('Cage corners that should not be connected are connected')
            continue
          }
          const vertex = this.point[i1].surround[0]
          // The corners are next to a pair of edges within their cell. If two corners are connected and are in different cells, the line should pass
          // through one of these edge (same for both corners). Find the other edge of the pair (different for both corners), find the other vertex
          // that is incident to that edge and find the corner that corresponds to that other vertex and face combination
          let k1 = 0
          let k2 = 0
          for (let j = 0; j < this.point[vertex].edge_to_vertex.length; j++) {
            if (this.point[this.point[vertex].edge_to_vertex[j]].neighbor.includes(this.point[i1].neighbor[0]) &&
                            !this.point[this.point[vertex].edge_to_vertex[j]].neighbor.includes(this.point[i2].neighbor[0])) {
              k1 = this.point[this.point[vertex].edge_to_vertex[j]].edge_to_vertex.filter(v => v != vertex)[0]
            }
            if (this.point[this.point[vertex].edge_to_vertex[j]].neighbor.includes(this.point[i2].neighbor[0]) &&
                            !this.point[this.point[vertex].edge_to_vertex[j]].neighbor.includes(this.point[i1].neighbor[0])) {
              k2 = this.point[this.point[vertex].edge_to_vertex[j]].edge_to_vertex.filter(v => v != vertex)[0]
            }
          }
          const j1 = this.corner_table[this.point[i1].neighbor[0]][k1]
          const j2 = this.corner_table[this.point[i2].neighbor[0]][k2]
          // i1-j1 and i2-j2 can define lines. Find the intersection of both lines, and connect the intersection to i1, then the intersection to i2
          const pi1 = this.get_cage_coordinates(i1, r)
          const pi2 = this.get_cage_coordinates(i2, r)
          let pj1, pj2, denom
          let skip = false
          let intersect = []
          if (!this.point[j1] || !this.point[j2]) {
            // Cannot find the other points for some reason
            skip = true
            denom = 0
          }
          if (!skip) {
            pj1 = this.get_cage_coordinates(j1, r)
            pj2 = this.get_cage_coordinates(j2, r)
            denom = ((pj2[1] - pi2[1]) * (pj1[0] - pi1[0])) - ((pj2[0] - pi2[0]) * (pj1[1] - pi1[1]))
          }
          if (Math.abs(denom) < 0.0001) {
            // Undefined intersection, just take midpoint
            intersect = [(pi1[0] + pi2[0]) / 2, (pi1[1] + pi2[1]) / 2]
          } else {
            const deltY = pi1[1] - pi2[1]
            const deltX = pi1[0] - pi2[0]
            const numer = ((pj2[0] - pi2[0]) * deltY) - ((pj2[1] - pi2[1]) * deltX)
            const coeff = numer / denom
            intersect = [pi1[0] + (coeff * (pj1[0] - pi1[0])), pi1[1] + (coeff * (pj1[1] - pi1[1]))]
          }
          set_line_style(this.ctx, this[pu].cage[i] + 100)
          if (this.custom_colors_on && this[pu + '_col'].cage[i]) {
            this.ctx.strokeStyle = this[pu + '_col'].cage[i]
          }
          this.ctx.beginPath()
          this.ctx.moveTo(pi1[0], pi1[1])
          this.ctx.lineTo(intersect[0], intersect[1])
          this.ctx.stroke()
          this.ctx.beginPath()
          this.ctx.moveTo(pi2[0], pi2[1])
          this.ctx.lineTo(intersect[0], intersect[1])
          this.ctx.stroke()
        }
      }
    } else {
      const cages = this.process_for_drawing(this.preprocess_cage(this[pu].cage), pu)
      for (let i = 0; i < cages[0].length; i++) {
        const i1 = cages[0][i][0]
        const i2 = cages[0][i][1]
        const key = (Math.min(i1, i2).toString() + ',' + Math.max(i1, i2).toString())
        set_line_style(this.ctx, this[pu].cage[key])
        if (this.custom_colors_on && this[pu + '_col'].cage[key]) {
          this.ctx.strokeStyle = this[pu + '_col'].cage[key]
        }
        const p1 = this.get_cage_coordinates(i1, r)
        const p2 = this.get_cage_coordinates(i2, r)
        const intersect = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2]
        this.ctx.beginPath()
        this.ctx.moveTo(intersect[0], intersect[1])
        this.ctx.lineTo(p1[0], p1[1])
        this.ctx.stroke()
        this.ctx.beginPath()
        this.ctx.moveTo(intersect[0], intersect[1])
        this.ctx.lineTo(p2[0], p2[1])
        this.ctx.stroke()
      }
      for (let i = 0; i < cages[1].length; i++) {
        const s1 = cages[1][i][0]
        const s2 = cages[1][i][1]
        const points = []
        const key = (Math.min(s1, s2).toString() + ',' + Math.max(s1, s2).toString())
        set_line_style(this.ctx, this[pu].cage[key])
        if (this.custom_colors_on && this[pu + '_col'].cage[key]) {
          this.ctx.strokeStyle = this[pu + '_col'].cage[key]
        }
        for (let j = 0; j < cages[1][i].length - 1; j++) {
          const i1 = cages[1][i][j]
          const i2 = cages[1][i][j + 1]
          if (this.point[i1].surround[0] != this.point[i2].surround[0]) {
            // If this is printed, something has gone wrong
            console.log('Cage corners that should not be connected are connected')
            continue
          }
          const vertex = this.point[i1].surround[0]
          // The corners are next to a pair of edges within their cell. If two corners are connected and are in different cells, the line should pass
          // through one of these edge (same for both corners). Find the other edge of the pair (different for both corners), find the other vertex
          // that is incident to that edge and find the corner that corresponds to that other vertex and face combination
          let k1 = 0
          let k2 = 0
          for (let j = 0; j < this.point[vertex].edge_to_vertex.length; j++) {
            if (this.point[this.point[vertex].edge_to_vertex[j]].neighbor.includes(this.point[i1].neighbor[0]) &&
                            !this.point[this.point[vertex].edge_to_vertex[j]].neighbor.includes(this.point[i2].neighbor[0])) {
              k1 = this.point[this.point[vertex].edge_to_vertex[j]].edge_to_vertex.filter(v => v != vertex)[0]
            }
            if (this.point[this.point[vertex].edge_to_vertex[j]].neighbor.includes(this.point[i2].neighbor[0]) &&
                            !this.point[this.point[vertex].edge_to_vertex[j]].neighbor.includes(this.point[i1].neighbor[0])) {
              k2 = this.point[this.point[vertex].edge_to_vertex[j]].edge_to_vertex.filter(v => v != vertex)[0]
            }
          }
          const j1 = this.corner_table[this.point[i1].neighbor[0]][k1]
          const j2 = this.corner_table[this.point[i2].neighbor[0]][k2]
          // i1-j1 and i2-j2 can define lines. Find the intersection of both lines, and connect the intersection to i1, then the intersection to i2
          const pi1 = this.get_cage_coordinates(i1, r)
          const pi2 = this.get_cage_coordinates(i2, r)
          const pj1 = this.get_cage_coordinates(j1, r)
          const pj2 = this.get_cage_coordinates(j2, r)
          let intersect = []

          const denom = ((pj2[1] - pi2[1]) * (pj1[0] - pi1[0])) - ((pj2[0] - pi2[0]) * (pj1[1] - pi1[1]))
          if (Math.abs(denom) < 0.0001) {
            // Undefined intersection, just take midpoint
            intersect = [(pi1[0] + pi2[0]) / 2, (pi1[1] + pi2[1]) / 2]
          } else {
            const deltY = pi1[1] - pi2[1]
            const deltX = pi1[0] - pi2[0]
            const numer = ((pj2[0] - pi2[0]) * deltY) - ((pj2[1] - pi2[1]) * deltX)
            const coeff = numer / denom
            intersect = [pi1[0] + (coeff * (pj1[0] - pi1[0])), pi1[1] + (coeff * (pj1[1] - pi1[1]))]
          }
          if (j === 0) {
            points.push(pi1)
          }
          points.push(intersect)
          if (j === cages[1][i].length - 2) {
            points.push(pi2)
          }
        }
        if (points.length == 3) {
          this.ctx.beginPath()
          this.ctx.moveTo(points[1][0], points[1][1])
          this.ctx.lineTo(points[0][0], points[0][1])
          this.ctx.stroke()
          this.ctx.beginPath()
          this.ctx.moveTo(points[1][0], points[1][1])
          this.ctx.lineTo(points[2][0], points[2][1])
          this.ctx.stroke()
        } else {
          for (let j = 0; j < points.length - 1; j++) {
            const p1 = points[j]
            const p2 = points[j + 1]
            if (j === 0) {
              this.ctx.beginPath()
              this.ctx.moveTo(p1[0], p1[1])
              this.ctx.lineTo(p2[0], p2[1])
              this.ctx.stroke()
            } else if (j === points.length - 2) {
              this.ctx.beginPath()
              this.ctx.moveTo(p2[0], p2[1])
              this.ctx.lineTo(p1[0], p1[1])
              this.ctx.stroke()
            } else {
              const intersect = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2]
              this.ctx.beginPath()
              this.ctx.moveTo(p1[0], p1[1])
              this.ctx.lineTo(intersect[0], intersect[1])
              this.ctx.stroke()
              this.ctx.beginPath()
              this.ctx.moveTo(p2[0], p2[1])
              this.ctx.lineTo(intersect[0], intersect[1])
              this.ctx.stroke()
            }
          }
        }
      }
    }
  }

  get_cage_coordinates (corner, radius) {
    const regulars = ['square', 'hex', 'tri', 'pyramid', 'iso', 'cairo_pentagonal', 'sudoku', 'kakuro', 'tetrakis_square', 'deltoidal_trihexagonal', 'penrose_P3']
    const cell = this.point[corner].neighbor[0]
    const vertex = this.point[corner].surround[0]
    if (regulars.indexOf(this.gridtype) !== -1) {
      return [radius * this.point[cell].x + (1 - radius) * this.point[vertex].x, radius * this.point[cell].y + (1 - radius) * this.point[vertex].y]
    }
    let inward = [this.point[vertex].x - this.point[cell].x, this.point[vertex].y - this.point[cell].y]
    const length = Math.sqrt(inward[0] ** 2 + inward[1] ** 2)
    inward = [inward[0] / length, inward[1] / length]

    return [this.point[vertex].x - 0.5 * radius * this.size * inward[0], this.point[vertex].y - 0.5 * radius * this.size * inward[1]]
  }

  // Given a cage state, split the state into paths and loops so cages can be drawn "smartly". Unused for now
  preprocess_cage (cage) {
    const output = []
    const neighbors = []
    for (var i in cage) {
      if (!neighbors[i.split(',')[0]]) { neighbors[i.split(',')[0]] = [] }
      if (!neighbors[i.split(',')[1]]) { neighbors[i.split(',')[1]] = [] }
      neighbors[i.split(',')[0]].push(i.split(',')[1])
      neighbors[i.split(',')[1]].push(i.split(',')[0])
    }

    for (var i in neighbors) {
      let children = []
      if (neighbors[i].length > 2) {
        children.push(i)
        while (children.length > 0) {
          const subchildren = []
          while (children.length > 0) {
            const j = children.shift()
            if (neighbors[j]) {
              for (let k = 0; k < neighbors[j].length; k++) {
                const neighbor = neighbors[j][k]
                output.push([Math.min(neighbor, j), Math.max(neighbor, j)])
                this.remove_from_array(neighbors[neighbor], j)
                if (neighbors[neighbor].length > 1) { subchildren.push(neighbor) }
              }
              neighbors[j] = []
            }
          }
          children = subchildren
        }
      }
    }

    for (var i in neighbors) {
      const path = []
      if (neighbors[i].length == 1) {
        let j = i
        while (neighbors[j]) {
          path.push(parseInt(j))
          const k = neighbors[j][0]
          neighbors[j] = []
          this.remove_from_array(neighbors[k], j)
          j = k
        }
        output.push(path)
      }
    }

    for (var i in neighbors) {
      const path = []
      if (neighbors[i].length == 2) {
        let j = i
        while (neighbors[j]) {
          path.push(parseInt(j))
          const k = neighbors[j][0]
          neighbors[j] = []
          this.remove_from_array(neighbors[k], j)
          j = k
        }
        output.push(path)
      }
    }
    return output
  }

  remove_from_array (arr, val) {
    if (arr) {
      if (arr.indexOf(val) !== -1) {
        arr.splice(arr.indexOf(val), 1)
      }
    }
  }

  process_for_drawing (cage, pu) {
    const output = []
    output[0] = [] // Inside the same cell
    output[1] = [] // Not inside the same cell, with same style grouped
    for (let i = 0; i < cage.length; i++) {
      let temp = []
      let style = -1
      if (cage[i][0] == cage[i][cage[i].length - 1]) /* Loop */ {
        let offset = -1
        for (let j = 0; j < cage[i].length - 1; j++) /* Find the first pair of corner in same cell */ {
          if (this.point[cage[i][j]].neighbor[0] == this.point[cage[i][(j + 1)]].neighbor[0]) {
            offset = offset === -1 ? j : offset
          }
        }
        if (offset === -1) /* This must be a loop around a vertex, put everything separately */{
          for (let j = 0; j < cage[i].length - 1; j++) {
            if (this.point[cage[i][j]].neighbor == this.point[cage[i][j + 1]].neighbor) {
              output[0].push([cage[i][j], cage[i][j + 1]])
            } else {
              output[1].push([cage[i][j], cage[i][j + 1]])
            }
          }
        } else {
          for (let j = 0; j < cage[i].length - 1; j++) /* Found a candidate to offset, since it is a loop we can start anywhere */ {
            const k1 = (j + offset) % (cage[i].length - 1)
            const k2 = (j + offset + 1) % (cage[i].length - 1)
            if (this.point[cage[i][k1]].neighbor[0] == this.point[cage[i][k2]].neighbor[0]) /* Same cell */{
              if (temp.length > 0) { output[1].push(temp) }
              temp = []
              style = -1
              output[0].push([cage[i][k1], cage[i][k2]])
            } else {
              const key = (Math.min(cage[i][k1], cage[i][k2]).toString() + ',' + Math.max(cage[i][k1], cage[i][k2]).toString())
              let current_style = this[pu].cage[key] + 100
              if (this.custom_colors_on && this[pu + '_col'].cage[key]) {
                current_style = this[pu + '_col'].cage[key]
              }
              if (style === -1) /* temp must be empty */{
                style = current_style
                temp.push(cage[i][k1])
                temp.push(cage[i][k2])
              } else if (style === current_style) /* Same style, combine */{
                temp.push(cage[i][k2])
              } else {
                style = current_style
                output[1].push(temp)
                temp = []
                temp.push(cage[i][k1])
                temp.push(cage[i][k2])
              }
            }
          }
          if (temp.length > 0) { output[1].push(temp) }
        }
      } else {
        for (let j = 0; j < cage[i].length - 1; j++) {
          if (this.point[cage[i][j]].neighbor[0] == this.point[cage[i][j + 1]].neighbor[0]) {
            if (temp.length > 0) { output[1].push(temp) }
            temp = []
            style = -1
            output[0].push([cage[i][j], cage[i][j + 1]])
          } else {
            const key = (Math.min(cage[i][j], cage[i][j + 1]).toString() + ',' + Math.max(cage[i][j], cage[i][j + 1]).toString())
            let current_style = this[pu].cage[key] + 100
            if (this.custom_colors_on && this[pu + '_col'].cage[key]) {
              current_style = this[pu + '_col'].cage[key]
            }
            if (style === -1) {
              style = current_style
              temp.push(cage[i][j])
              temp.push(cage[i][j + 1])
            } else if (style === current_style) {
              temp.push(cage[i][j + 1])
            } else {
              style = current_style
              output[1].push(temp)
              temp = []
              temp.push(cage[i][j])
              temp.push(cage[i][j + 1])
            }
          }
        }
        if (temp.length > 0) { output[1].push(temp) }
      }
    }
    return output
  }

  get_customcolor () {
    const customcolor = Puzzle.host.pickedColour()
    if (!customcolor) return customcolor
    return 'rgba(' + Math.round(customcolor._r) + ',' + Math.round(customcolor._g) + ',' + Math.round(customcolor._b) + ',' + customcolor._a + ')'
  }

  colour_key (mode, submode, style) {
    if (mode === 'special' || mode === 'symbol') { return 'sub_' + mode + submode }
    if (mode === 'multicolor') { mode = 'surface' }
    return 'st_' + mode + style
  }

  tool_colour_key () {
    const mode = this.mode[this.mode.qa].edit_mode
    const [submode, style] = this.mode[this.mode.qa][mode]
    return this.colour_key(mode, submode, style)
  }

  tool_colour () {
    const mode = this.mode[this.mode.qa].edit_mode
    const [submode, style] = this.mode[this.mode.qa][mode]
    const key = this.colour_key(mode, submode, style)
    if (this.custom_colors[key] !== undefined) { return this.custom_colors[key] }
    if (mode === 'special') { return CustomColor.default_special_style_color(submode) }
    if (mode === 'symbol') { return CustomColor.default_symbol_color(submode) }
    return CustomColor.default_stylemode_color(key)
  }

  update_customcolor (color) {
    const mode = this.mode[this.mode.qa].edit_mode
    this.mode[this.mode.qa][mode][2] = color

    // Save custom color for this submode
    const [submode, style] = this.mode[this.mode.qa][mode]
    const name = this.colour_key(mode, submode, style)
    if (color === null) { delete this.custom_colors[name] } else { this.custom_colors[name] = color }
  }

  get_surface_color (c) {
    const cc = this.custom_colors['st_surface' + c]
    if (cc === undefined) { return null }
    return cc
  }
})
