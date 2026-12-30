// The Bridge's topic file for the saved picture: the board drawn again as a PNG or SVG.
/* global engineParts, C2S */
(function () {
  'use strict'

  const { engine, addToEngine, boardCanvas, withFields, boardSizedContext, imageNotLoadedMessage } = engineParts

  // ---- The saved picture (#1082): the board drawn again into a canvas or SVG of its own, so the page's board is never touched.
  // All lengths in CSS px.
  const PICTURE_STYLE = Object.freeze({ cropPadding: 4, margin: 12, minTextWidth: 360, titlePx: 20, textPx: 14, lineHeight: 1.35 })
  const PICTURE_FONT_FAMILY = 'sans-serif'
  // A pixel with a channel under this holds ink on the white picture.
  const WHITE_LEVEL = 250
  const SVG_NS = 'http://www.w3.org/2000/svg'
  const SVG_LIBRARY = 'js/libs/canvas2svg.js'
  const BLANK = 'The board is blank, so there is nothing to save.'

  let svgLibrary = null
  function loadSvgLibrary () {
    svgLibrary ??= new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = SVG_LIBRARY
      script.onload = () => resolve()
      script.onerror = () => {
        svgLibrary = null
        script.remove()
        reject(new Error('The part of the page that writes SVG did not load. Check your connection and try again.'))
      }
      document.head.append(script)
    })
    return svgLibrary
  }

  // What the page shows of the solver's place on the board, which no picture holds.
  const NOT_PICTURED = ['draw_selection', 'draw_cursol', 'draw_freecircle']

  // The whole board, drawn into `ctx` in place of the board's own context.
  // Swaps `pu.ctx` and no-ops Penpa+'s selection and cursor draws for one `PatchRedraw.paint`.
  function paintBoard (ctx, svg) {
    for (const name of NOT_PICTURED) {
      pu[name] = () => {}
    }
    try {
      withFields(pu, { ctx }, () => PatchRedraw.paint(pu, svg))
    } finally {
      for (const name of NOT_PICTURED) {
        delete pu[name]
      }
    }
  }

  // The box, in `canvas`'s pixels, round everything on it that is not white, or null when there is nothing.
  function inkBox (canvas) {
    const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height)
    let left = canvas.width
    let top = canvas.height
    let right = -1
    let bottom = -1
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] >= WHITE_LEVEL && data[i + 1] >= WHITE_LEVEL && data[i + 2] >= WHITE_LEVEL) {
        continue
      }
      const x = (i / 4) % canvas.width
      const y = Math.floor(i / 4 / canvas.width)
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
    }
    return right < 0 ? null : { left, top, right: right + 1, bottom: bottom + 1 }
  }

  function rasterBoard () {
    const canvas = document.createElement('canvas')
    paintBoard(boardSizedContext(canvas, { willReadFrequently: true }), false)
    return canvas
  }

  // The lines `text` takes at `width` in `ctx`'s font: its own line breaks kept, a word longer than a line broken.
  function wrapText (ctx, text, width) {
    const fits = (line) => ctx.measureText(line).width <= width
    return text.split('\n').flatMap((paragraph) => {
      const lines = []
      let line = ''
      for (const word of paragraph.split(/\s+/).filter(Boolean)) {
        const longer = line ? `${line} ${word}` : word
        if (fits(longer)) {
          line = longer
          continue
        }
        if (line) {
          lines.push(line)
        }
        line = ''
        for (const char of word) {
          if (line && !fits(line + char)) {
            lines.push(line)
            line = ''
          }
          line += char
        }
      }
      lines.push(line)
      return lines
    })
  }

  // Where each part of the picture goes: `board` is `region` (of the drawn board) placed, `lines` the text round it.
  function pictureLayout (region, { heading, rules }) {
    const { margin, minTextWidth, titlePx, textPx, lineHeight } = PICTURE_STYLE
    const info = engine.getInfo()
    const hasText = (heading && Boolean(info.title || info.author)) || (rules && Boolean(info.rules))
    const width = hasText ? Math.max(region.width, minTextWidth) : region.width
    const measure = document.createElement('canvas').getContext('2d')
    const lines = []
    let height = 0
    const addText = (text, size, { bold = false, centred = false } = {}) => {
      const font = { size, bold, centred }
      measure.font = canvasFont(font)
      for (const line of wrapText(measure, text, width - 2 * margin)) {
        height += size * lineHeight
        // The baseline, with the line's spare space split over and under the text.
        lines.push({ ...font, text: line, x: centred ? width / 2 : margin, y: height - size * (lineHeight - 1) })
      }
    }
    if (heading && (info.title || info.author)) {
      height += margin
      if (info.title) {
        addText(info.title, titlePx, { bold: true, centred: true })
      }
      if (info.author) {
        addText(`by ${info.author}`, textPx, { centred: true })
      }
      height += margin
    }
    const board = { x: (width - region.width) / 2, y: height }
    height += region.height
    if (rules && info.rules) {
      height += margin
      addText(info.rules.trim(), textPx)
      height += margin
    }
    return { width, height, board, lines }
  }

  const canvasFont = ({ size, bold }) => `${bold ? 'bold ' : ''}${size}px ${PICTURE_FONT_FAMILY}`

  function pngPicture (raster, region, layout) {
    const scale = pu.resol
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(layout.width * scale)
    canvas.height = Math.ceil(layout.height * scale)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = Color.WHITE
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    const source = [region.x, region.y, region.width, region.height].map((v) => Math.round(v * scale))
    ctx.drawImage(raster, ...source, Math.round(layout.board.x * scale), Math.round(layout.board.y * scale), source[2], source[3])
    ctx.scale(scale, scale)
    ctx.fillStyle = Color.BLACK
    for (const line of layout.lines) {
      ctx.font = canvasFont(line)
      ctx.textAlign = line.centred ? 'center' : 'left'
      ctx.fillText(line.text, line.x, line.y)
    }
    return new Promise((resolve, reject) => canvas.toBlob(
      (blob) => blob ? resolve(blob) : reject(new Error('This browser could not make a picture this large.')), 'image/png'))
  }

  function svgPicture (region, layout) {
    const context = new C2S(pu.canvasx, pu.canvasy)
    // The two drawing calls Penpa+ adds to a canvas context (libs/CanvasRenderingContext2D.ext.js).
    context.text = CanvasRenderingContext2D.prototype.text
    context.arrow = CanvasRenderingContext2D.prototype.arrow
    paintBoard(context, true)
    const node = (name, attributes) => {
      const made = document.createElementNS(SVG_NS, name)
      Object.entries(attributes).forEach(([key, value]) => made.setAttribute(key, value))
      return made
    }
    const { width, height } = layout
    const svg = node('svg', { width, height, viewBox: `0 0 ${width} ${height}` })
    const board = document.importNode(new DOMParser().parseFromString(context.getSerializedSvg(true), 'image/svg+xml').documentElement, true)
    const placed = { x: layout.board.x, y: layout.board.y, width: region.width, height: region.height, viewBox: `${region.x} ${region.y} ${region.width} ${region.height}` }
    Object.entries(placed).forEach(([key, value]) => board.setAttribute(key, value))
    svg.append(node('rect', { width, height, fill: Color.WHITE }), board)
    for (const line of layout.lines) {
      const text = node('text', {
        x: line.x,
        y: line.y,
        fill: Color.BLACK,
        'font-family': PICTURE_FONT_FAMILY,
        'font-size': line.size,
        'font-weight': line.bold ? 'bold' : 'normal',
        'text-anchor': line.centred ? 'middle' : 'start'
      })
      text.textContent = line.text
      svg.append(text)
    }
    return new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' })
  }

  async function boardPicture ({ format = 'png', crop = true, heading = false, rules = false } = {}) {
    boardCanvas()
    if (format !== 'png' && format !== 'svg') {
      throw new RangeError(`engine.getPicture: the format is 'png' or 'svg', got ${String(format)}`)
    }
    // Penpa+ draws no image it could not load, as when its site refuses the page a copy, so the picture would lack it.
    if (pu.bg_image_data.url && !pu.bg_image_canvas) {
      throw new Error(`${imageNotLoadedMessage(pu.bg_image_data.url)} The picture would lack it: remove the background image and try again.`)
    }
    if (format === 'svg') {
      await loadSvgLibrary()
    }
    // Drawn and read first for either format: it finds the grid, and a blank board is refused here.
    const raster = rasterBoard()
    const ink = inkBox(raster)
    if (!ink) {
      throw new Error(BLANK)
    }
    const scale = pu.resol
    const padding = Math.round(PICTURE_STYLE.cropPadding * scale)
    const box = crop
      ? { left: Math.max(0, ink.left - padding), top: Math.max(0, ink.top - padding), right: Math.min(raster.width, ink.right + padding), bottom: Math.min(raster.height, ink.bottom + padding) }
      : { left: 0, top: 0, right: raster.width, bottom: raster.height }
    const region = { x: box.left / scale, y: box.top / scale, width: (box.right - box.left) / scale, height: (box.bottom - box.top) / scale }
    const layout = pictureLayout(region, { heading, rules })
    return format === 'svg' ? svgPicture(region, layout) : pngPicture(raster, region, layout)
  }

  addToEngine('picture', {
    // The board as a picture, on white: a Blob of the `format`, 'png' or 'svg'. `crop` cuts it to what is drawn, and `heading`
    // (the title and author) and `rules` add that text to it. Rejects, with a message for the page to show, when it cannot.
    getPicture (options) {
      return boardPicture(options)
    },

    hasBackgroundImage () {
      boardCanvas()
      return Boolean(pu.bg_image_data.url)
    }
  })
})()
