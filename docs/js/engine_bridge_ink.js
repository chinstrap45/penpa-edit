// The Bridge's topic file for Penpa+'s drawing as the pages show it: the outline on text, line widths, grid points, and a style's colour and sample.
/* global engineParts */
(function () {
  'use strict'

  const { addToEngine, withFields, boardCanvas, requirePositiveNumber } = engineParts

  // ---- Outline on text: Penpa+ strokes every board text before filling it, and its Outline on text setting only makes the
  // stroke white, at whatever width the last style left (often 1 px, whatever the font size). So the bridge scales the
  // width to the font while a text is drawn; small text (corner and centre marks, candidates) needs the wider outline.
  const FULL_SIZE_OUTLINE_WIDTH_PER_FONT_PX = 0.06
  const SMALL_TEXT_OUTLINE_WIDTH_PER_FONT_PX = 0.1
  const FULL_SIZE_FONT_PER_CELL = 0.55
  // Penpa+'s style 0 is hollow text: a black stroke round a transparent fill, which a white stroke would hide.
  const HOLLOW_TEXT_STYLE = 0
  // The width the next text() strokes at, set by the style it follows; null for a text that keeps Penpa+'s own.
  let outlineWidth = null
  const penpaSetFontStyle = window.set_font_style
  window.set_font_style = function (ctx, size, type) {
    penpaSetFontStyle.apply(this, arguments)
    outlineWidth = null
    if (!UserSettings.outline_text) {
      return
    }
    if (type === HOLLOW_TEXT_STYLE) {
      ctx.strokeStyle = Color.BLACK
    } else {
      const fontPx = parseFloat(size)
      const fullSize = fontPx >= pu.size * FULL_SIZE_FONT_PER_CELL
      outlineWidth = fontPx * (fullSize ? FULL_SIZE_OUTLINE_WIDTH_PER_FONT_PX : SMALL_TEXT_OUTLINE_WIDTH_PER_FONT_PX)
    }
  }

  // Round joins keep a thick stroke from growing spikes at a glyph's corners. Both are put back after text(): Penpa+'s other
  // drawing (arrows, lines) relies on the width and join it set last.
  const penpaText = CanvasRenderingContext2D.prototype.text
  CanvasRenderingContext2D.prototype.text = function () {
    if (!UserSettings.outline_text || outlineWidth === null) {
      return penpaText.apply(this, arguments)
    }
    return withFields(this, { lineWidth: outlineWidth, lineJoin: 'round' }, () => penpaText.apply(this, arguments))
  }

  // ---- Line widths: Penpa+'s `set_line_style` gives most styles a fixed pixel width, right at its normal 38 px a cell and
  // hair-thin on a zoomed board, so on the board's own context the width grows with the cell past that size (the bridge's
  // swatch reads draw at sizes of their own). The grid and the outer frame grow half as much, so a zoomed
  // board's solving marks stand out from them (Chris, 2026-11-18).
  const PENPA_NORMAL_CELL_SIZE = 38
  // The styles whose width set_line_style already takes from `pu.size`: 13 (bold dash) and 17 (a wall's bold dash).
  const CELL_SIZED_LINE_STYLES = new Set([13, 17])
  const FRAME_GROWTH_SHARE = 0.5
  const lineGrowth = () => Math.max(1, pu.size / PENPA_NORMAL_CELL_SIZE)
  const penpaSetLineStyle = window.set_line_style
  window.set_line_style = function (ctx, type) {
    penpaSetLineStyle.apply(this, arguments)
    if (ctx === pu.ctx && !CELL_SIZED_LINE_STYLES.has(type)) {
      ctx.lineWidth *= 1 + (lineGrowth() - 1) * (pu.drawing_frame ? FRAME_GROWTH_SHARE : 1)
    }
  }

  let pointScale = 1
  const pointGrowth = () => lineGrowth() * pointScale

  // Every `draw_lattice` draws its grid points at a fixed radius, so the radius grows here as a solving mark's width does.
  for (const Grid of [Puzzle_square, Puzzle_hex, Puzzle_tri, Puzzle_pyramid, Puzzle_truncated_square, Puzzle_penrose_P3]) {
    const penpaDrawLattice = Grid.prototype.draw_lattice
    Grid.prototype.draw_lattice = function () {
      const { ctx } = this
      const penpaArc = ctx.arc
      const arc = (x, y, radius, ...rest) => penpaArc.call(ctx, x, y, radius * pointGrowth(), ...rest)
      return withFields(ctx, { arc }, () => penpaDrawLattice.apply(this, arguments))
    }
  }

  // How far a square grid's point reaches from its corner; 2.1 is the radius class_square.js draws it at.
  const squarePointReach = () => pu.mode.grid[1] === '1' && pu.grid_is_square() ? 2.1 * pointGrowth() : 0

  // The modes whose colour styles are pen strokes, so their swatch is the stroke colour of Penpa+'s `set_line_style`.
  const PEN_BOXES = new Set(['line', 'lineE', 'wall'])

  const SAMPLE_FONT_PX = 10

  // Reads the colour Penpa+'s own paint setter gives a style, on a scratch canvas.
  function colourOf (box, style) {
    const scratch = document.createElement('canvas').getContext('2d')
    if (PEN_BOXES.has(box)) {
      set_line_style(scratch, style)
      return scratch.strokeStyle
    }
    if (box === 'surface') {
      set_surface_style(scratch, style)
    } else {
      set_font_style(scratch, SAMPLE_FONT_PX, style)
    }
    return scratch.fillStyle
  }

  // The disc Penpa+ draws behind a digit of each text style that has one: the `set_circle_style` number class_square.js draws it
  // with, or null for a style that is only listed here to get a sample.
  const TEXT_STYLE_DISC = { 0: null, 6: 1, 7: 2, 11: 11 }

  // Reads from a scratch canvas how Penpa+ paints a digit of a text style and the disc behind it, so the Mode card's
  // sample is the board's own drawing. The sample is a full-size digit, so its outline is read at that font size and scaled
  // down; `text()` strokes at `outlineWidth` when the outline is on, which `set_font_style` leaves in the module, not on the context.
  function textSampleOf (style) {
    const scratch = document.createElement('canvas').getContext('2d')
    const paint = () => ({ fill: scratch.fillStyle, stroke: scratch.strokeStyle, lineWidth: scratch.lineWidth })
    const fullSizePx = pu.size * FULL_SIZE_FONT_PER_CELL
    set_font_style(scratch, fullSizePx, style)
    const lineWidth = outlineWidth === null ? scratch.lineWidth : outlineWidth * SAMPLE_FONT_PX / fullSizePx
    const text = { ...paint(), lineWidth }
    const discStyle = TEXT_STYLE_DISC[style]
    if (discStyle === null) {
      return { fontSize: SAMPLE_FONT_PX, text, disc: null }
    }
    set_circle_style(scratch, discStyle)
    return { fontSize: SAMPLE_FONT_PX, text, disc: paint() }
  }

  Object.assign(engineParts, {
    colourOf, textSampleOf, squarePointReach, TEXT_STYLE_DISC, PENPA_NORMAL_CELL_SIZE
  })

  addToEngine('ink', {
    // How large the grid points are drawn, against the size that grows with the cell.
    setPointScale (scale) {
      requirePositiveNumber('setPointScale', 'scale', scale)
      boardCanvas()
      pointScale = scale
      pu.redraw()
      engineParts.cropBlankRing()
    },

    // In canvas px, 0 with no points drawn.
    getPointReach () {
      boardCanvas()
      return squarePointReach()
    }
  })
})()
