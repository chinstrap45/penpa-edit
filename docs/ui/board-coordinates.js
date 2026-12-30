// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, readStored, readSetting, visibleBox } = window.uiKit
  const { LABEL_SIZE_RANGE, PAGE_TEXT_INK } = settingsStore

  const OPTIONS = {
    coordinates: { byDefault: false, redo: 'refit' },
    crop: { byDefault: true, redo: 'crop' },
    innerGridOnly: { byDefault: true, redo: 'refit' },
    farLabels: { byDefault: false, redo: 'refit' },
    selectionBand: { byDefault: true, redo: 'bands' },
    coordinatesBold: { byDefault: false, redo: 'look' },
    cornerName: { byDefault: false, redo: 'refit' },
    letters: { byDefault: false, redo: 'refit' }
  }
  const LABEL_MAX_PX = 64
  // 30 px of gutter for a 19 px label.
  const GUTTER_PER_LABEL = 30 / 19
  const SIZE_HINT = `Label size: 100% is half a cell, and at most ${LABEL_MAX_PX} px`
  const isLabelSize = (v) => {
    const { min, max, step } = LABEL_SIZE_RANGE
    return Number.isInteger(v) && v >= min && v <= max && (v - min) % step === 0
  }
  const QUIET_INK = { light: '#8a8a8a', dark: '#f3f4f6' }
  const TEXT_INK = { light: '#111827', dark: '#f3f4f6' }
  const isColour = (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
  const LOOK = {
    size: { setting: 'coordinatesLabelPercent', fallback: 60, isValid: isLabelSize, what: 'a label size in percent' },
    ink: { setting: 'coordinatesInk', fallback: null, isValid: (v) => isColour(v) || v === PAGE_TEXT_INK, what: `a #rrggbb colour or "${PAGE_TEXT_INK}"` },
    band: { setting: 'coordinatesBand', fallback: null, isValid: isColour, what: 'a #rrggbb colour', pickerStart: '#ffffff' },
    highlight: { setting: 'coordinatesHighlight', fallback: null, isValid: isColour, what: 'a #rrggbb colour', pickerStart: '#e5e7eb' }
  }
  // `pickerStart`: as near board.css's default as a #rrggbb comes, not the colour drawn.
  const UNSET_NAME = 'default'
  // Sent on the window so other controls that show an option (the Board coordinates button) follow it.
  const OPTION_EVENT = 'ui-board-option'
  // Per puzzle: `{ row, col }`, counted from 0 in the uncropped grid. The index lists the puzzles that have one, newest last.
  const PICK_KEY_PREFIX = 'chinstrap-solve-coordinates-pick-v1-'
  const PICK_INDEX_KEY = 'chinstrap-solve-coordinates-pick-index-v1'
  const PICK_KEPT = 50
  // Per puzzle: `{ row1, col1, row2, col2 }`, counted as the pick's are, the first corner no later than the last.
  const RANGE_KEY_PREFIX = 'chinstrap-solve-coordinates-range-v1-'
  const RANGE_INDEX_KEY = 'chinstrap-solve-coordinates-range-index-v1'
  const PICK_PROMPTS = {
    origin: 'Click a cell for row 1, column 1 · Escape',
    first: 'Click the first labelled cell · Escape',
    last: 'Click the last labelled cell · Escape'
  }
  // Read now, since the Setter page takes the link out of its address once it has loaded it.
  const linkOrigin = window.penpaLink.originOf(location.search + location.hash)
  const LABEL_MATCH_PX = 1
  // Left of the board outside the middle of its thick frame's line: the rest of the line, and a light rim that shows it in dark.
  const FRAME_RIM_PX = 4

  let body = null
  let pickLine = null

  function getLook (name) {
    const { setting, fallback, isValid, what } = LOOK[name]
    return readSetting(setting, isValid, fallback, what)
  }

  function inkColour (theme) {
    const ink = getLook('ink')
    return ink === null ? QUIET_INK[theme] : ink === PAGE_TEXT_INK ? TEXT_INK[theme] : ink
  }

  const pickerColour = (name) => (name === 'ink' ? inkColour(engine.getShownTheme()) : getLook(name) ?? LOOK[name].pickerStart)

  function lookStateName (name) {
    const value = getLook(name)
    return value === null ? UNSET_NAME : value === PAGE_TEXT_INK ? 'page text colour' : value
  }

  let sizePreview = null

  function showLook () {
    for (const theme of ['light', 'dark']) {
      body.style.setProperty(`--ui-coord-ink-${theme}`, inkColour(theme))
    }
    body.style.setProperty('--ui-coord-weight', isWanted('coordinatesBold') ? '700' : '400')
    for (const [name, property] of [['band', '--ui-coord-band'], ['highlight', '--ui-coord-highlight']]) {
      const colour = getLook(name)
      if (colour === null) {
        body.style.removeProperty(property)
      } else {
        body.style.setProperty(property, colour)
      }
    }
  }

  // The labels' size follows the cell drawn now, and so does how much of Penpa+'s own margin the gutter lies over.
  function sizeLabels () {
    const percent = sizePreview ?? getLook('size')
    const px = Math.min(LABEL_MAX_PX, engine.getGridArea().cellWidth * percent / 200)
    body.style.setProperty('--ui-coord-size', `${px}px`)
    // Whole, so the bands and the board stay on whole pixels.
    body.style.setProperty('--ui-coord-gutter', `${Math.round(px * GUTTER_PER_LABEL)}px`)
    marginTaken = marginToTake()
    body.style.setProperty('--ui-margin-taken', `${marginTaken}px`)
  }

  // The gutter follows the size, so a size change refits the board.
  function setLook (name, value) {
    const { setting, fallback } = LOOK[name]
    if (name === 'size') {
      sizePreview = null
    }
    settingsStore.set(setting, value === fallback ? undefined : value)
    showLook()
    if (name === 'size') {
      redrawAndRefit()
    }
  }

  function previewSize (percent) {
    sizePreview = percent
    showLook()
    redrawAndRefit()
  }

  const resetLook = (name) => setLook(name, LOOK[name].fallback)

  // A slider for the label size, with its percent beside it: previewed while dragged, saved on release.
  function sizeControl (label) {
    const slider = el('input', { type: 'range', class: 'ui-coordinates-slider', 'aria-label': label, title: SIZE_HINT, ...LABEL_SIZE_RANGE })
    const readout = el('span', { class: 'ui-coordinates-readout', 'aria-hidden': 'true' })
    const say = () => {
      readout.textContent = `${slider.value}%`
      slider.setAttribute('aria-valuetext', readout.textContent)
    }
    slider.addEventListener('input', () => {
      say()
      previewSize(Number(slider.value))
    })
    slider.addEventListener('change', () => setLook('size', Number(slider.value)))
    const show = () => {
      slider.value = String(getLook('size'))
      say()
    }
    return { slider, readout, show }
  }

  // `cellPx()` is the drawn cell size; `refit()` fits the board again unless the solver zoomed it. `showLabels`, where the page has
  // one, draws the labels in place of this file: called with `{ columns, rows }`, each a list of `{ at, text }` in viewport px, or null.
  let board = null
  let boardBox = null
  let coordinatesLayer = null
  let drawnLabels = []
  // What the labels were drawn from, and the corner name's node and widest text among them.
  let drawnStamp = null
  let widestName = null
  let cornerNode = null
  let gutterBands = []
  let hasSquareLabels = false
  let markedLabels = []
  let bandPitch = 0
  let marginTaken = 0
  // The marks on the grid's frame, drawn again over the labels.
  let frameMarks = null
  let slides = { x: 0, y: 0, endX: 0, endY: 0 }

  function isWanted (name) {
    return readSetting(name, (value) => typeof value === 'boolean', OPTIONS[name].byDefault, 'true or false')
  }

  const coordinatesGutter = () => (boardBox.classList.contains('ui-coordinates-on') ? parseFloat(getComputedStyle(boardBox).paddingLeft) + marginTaken : 0)
  // What the gutters add to the board's box at the cell size drawn now.
  function coordinatesRoom () {
    if (!boardBox.classList.contains('ui-coordinates-on')) {
      return 0
    }
    sizeLabels()
    return (coordinatesGutter() - marginTaken) * (isWanted('farLabels') ? 2 : 1)
  }

  // So a band is one to two cells wide whatever the grid's shape.
  const BAND_CELLS = 1.5
  const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
  const bandName = (i) => (i < LETTERS.length ? '' : bandName(Math.floor(i / LETTERS.length) - 1)) + LETTERS[i % LETTERS.length]

  const numbered = (ats) => ats.map((at, i) => ({ at, text: i + 1, band: false }))
  const lettered = (ats) => ats.map((at, i) => ({ at, text: bandName(i), band: true }))

  function bandMiddles (from, to, area) {
    const count = Math.round((to - from) / (BAND_CELLS * area.cellWidth))
    return Array.from({ length: count }, (_, i) => from + ((i + 0.5) * (to - from)) / count)
  }

  function bandLabels (area) {
    return {
      columns: lettered(bandMiddles(area.left, area.right, area)),
      rows: bandMiddles(area.top, area.bottom, area).map((at, j) => ({ at, text: j + 1, band: true }))
    }
  }

  function rowLabels (rows, area) {
    return { columns: lettered(bandMiddles(area.left, area.right, area)), rows: numbered(rows) }
  }

  function numberLabels (axes) {
    return { columns: numbered(axes.columns), rows: numbered(axes.rows) }
  }

  // With Letters on, labels before 1 become letters from A only when one is below 0: a lone 0 stays 0.
  // Decided over every label the axis has, before the labelled range cuts any.
  function pickedLabels (axes, pick, cropped) {
    const letters = isWanted('letters')
    const count = (ats, from) => {
      const numbers = ats.map((at, i) => cropped + i - from + 1)
      const lowest = Math.min(...numbers)
      return ats.map((at, i) => ({ at, text: letters && lowest < 0 && numbers[i] <= 0 ? bandName(numbers[i] - lowest) : numbers[i], band: false }))
    }
    return { columns: count(axes.columns, pick.col), rows: count(axes.rows, pick.row) }
  }

  // 0 where the labels stay at the board's edge.
  const frameGap = () => (isWanted('innerGridOnly') && isWanted('crop') ? engine.getFrameGap() : 0)
  // Past Penpa+'s own margin of half a cell: blank cells, which can be pressed.
  const isOverCells = (gap) => gap > engine.getGridArea().cellWidth / 2 + 1

  // The gutter lies over Penpa+'s own margin, but for a rim at the frame, so the labels stand against the grid and no blank strip is left
  // outside them. The canvas under it still takes a press, and holds what the solver draws on the frame (`showFrameMarks`).
  function marginToTake () {
    const gap = frameGap()
    return isOverCells(gap) ? 0 : Math.max(0, Math.floor(gap - Math.max(FRAME_RIM_PX, engine.getPointReach())))
  }

  // Labels that number the blank ring the crop keeps (an outside-clue margin) stay at the edge, as do all of them with the crop off.
  // Otherwise the layer, and so the labels, move in over blank cells against what the grid draws, onto the canvas, unless the strip would
  // straddle its edge.
  function placeLayer (axes) {
    const gutter = coordinatesGutter()
    const blank = axes && !shownPick() ? frameGap() : 0
    const gap = isOverCells(blank) && blank >= gutter ? blank : 0
    coordinatesLayer.style.inset = gap ? `${gap}px` : ''
    coordinatesLayer.classList.toggle('ui-grid-on-canvas', gap > 0)
    return { gutter, isOnCanvas: gap > 0 || marginTaken > 0, box: coordinatesLayer.getBoundingClientRect() }
  }

  // How deep the gutter is on the sides with no label.
  const farGutter = (gutter) => (isWanted('farLabels') ? gutter : marginTaken)

  // Drawn at every change, since an X or a digit moves no label. Only the part over the gutter shows, as the canvas's own do inside it: 1 px
  // past the cover, whose edge can fall within a pixel, or short of the frame's line, which a mark's white ground would cut into.
  function showFrameMarks ({ gutter, isOnCanvas, box }) {
    const [canvas] = frameMarks.children
    frameMarks.hidden = !isOnCanvas || !engine.drawFrameMarks(canvas)
    if (frameMarks.hidden) {
      return
    }
    const { left, top, width, height } = engine.getCanvasBox()
    const [x, y] = [left - box.left, top - box.top]
    const past = marginTaken ? 1 : -FRAME_RIM_PX
    const [near, far] = [gutter + past, farGutter(gutter) + past]
    canvas.style.cssText = `left:${x}px;top:${y}px;width:${width}px;height:${height}px;clip-path:path(evenodd, "M0 0H${width}V${height}H0Z` +
      `M${near - x} ${near - y}H${box.width - far - x}V${box.height - far - y}H${near - x}Z")`
    // Kept in place while it is on the layer, so a redraw adds no element.
    if (!frameMarks.isConnected) {
      coordinatesLayer.append(frameMarks)
    }
  }

  // Everything a label, divider or gutter band depends on; the selection is not part of it.
  function stampOf ({ axes, rows, labels, drawn }, { gutter, box }) {
    // Positions are kept from the layer's corner to 1/16 px, so a scrolled board is the same drawing.
    const from = (list, origin) => list.map(({ at, text, band }) => [Math.round((at - origin) * 16), text, band])
    const look = getComputedStyle(coordinatesLayer)
    return JSON.stringify([
      Boolean(axes), Boolean(rows), labels.columns.length, labels.rows.length, from(drawn.columns, box.left), from(drawn.rows, box.top),
      box.width, box.height, gutter, marginTaken, isWanted('farLabels'), isWanted('cornerName'),
      // Size, weight and colours are inline custom properties on the body; the text scale is inherited from the desk's root.
      body.style.cssText, look.getPropertyValue('--ui-text-scale'), look.fontFamily, engine.getShownTheme()
    ])
  }

  function showSelection () {
    stickCoordinates()
    markSelectedLabels()
    showCornerName()
  }

  function readLabels () {
    const pick = shownPick()
    const axes = engine.getGridAxes({ framedOnly: !pick && isWanted('innerGridOnly') })
    const rows = axes ? null : engine.getGridRows()
    const labels = axes ? (pick ? pickedLabels(axes, pick, engine.getState().croppedCells) : numberLabels(axes)) : rows ? rowLabels(rows, engine.getGridArea()) : bandLabels(engine.getGridArea())
    // The range cuts labels, not the gutter, which is laid out from every label.
    // Mid-pick it is still the saved range, so the labels change once.
    return { axes, rows, labels, drawn: axes ? withinRange(labels, savedRangeInGrid()) : labels }
  }

  function drawCoordinates () {
    const wanted = isWanted('coordinates')
    if (board.showLabels) {
      board.showLabels(wanted ? readLabels().drawn : null)
      return
    }
    boardBox.classList.toggle('ui-coordinates-on', wanted)
    boardBox.classList.toggle('ui-coordinates-four-sides', wanted && isWanted('farLabels'))
    showPickLine()
    const clear = () => {
      coordinatesLayer.replaceChildren()
      drawnStamp = null
      cornerNode = null
      hasSquareLabels = false
      drawnLabels = []
      gutterBands = []
    }
    if (!wanted) {
      clear()
      endPick()
      return
    }
    sizeLabels()
    let grid = readLabels()
    // A pick draws a shade that follows the pointer, so it always draws afresh.
    if (!picking && drawnStamp !== null) {
      const placed = placeLayer(grid.axes)
      if (drawnStamp === stampOf(grid, placed)) {
        showFrameMarks(placed)
        showSelection()
        return
      }
    }
    clear()
    widestName = grid.axes && isWanted('cornerName') ? widestCellName(grid.drawn) : null
    // While picking, the gutter keeps its width: a resize would pull the cells from under the pointer.
    // A gutter of another width moves the cells, so the labels are read again.
    if (!picking && showCornerRoom(widestName)) {
      grid = readLabels()
    }
    const { axes, rows, labels, drawn } = grid
    const isNumbered = Boolean(axes || rows)
    hasSquareLabels = Boolean(axes)
    const placed = placeLayer(axes)
    const { gutter, box } = placed
    const label = (axis, side, { text, band }, left, top) => {
      const node = el('span', {
        class: band ? 'ui-grid-coordinate ui-grid-band' : 'ui-grid-coordinate', 'data-axis': axis, 'data-side': side, style: `left:${left}px;top:${top}px`
      }, [String(text)])
      drawnLabels.push({ node, axis, side, at: axis === 'column' ? left : top, text: String(text) })
      return node
    }
    const sides = [['start', 0]]
    if (isNumbered && isWanted('farLabels')) {
      sides.push(['end', 1])
    }
    const edges = [...(labels.columns.length ? ['top'] : []), ...(labels.rows.length ? ['left'] : [])]
    if (sides.length > 1) {
      edges.push(...(labels.columns.length ? ['bottom'] : []), ...(labels.rows.length ? ['right'] : []))
    }
    gutterBands = edges.map((edge) => el('div', { class: 'ui-gutter-band', 'data-edge': edge }))
    if (marginTaken) {
      const far = farGutter(gutter)
      coordinatesLayer.append(el('div', { class: 'ui-margin-cover', style: `border-width:${gutter}px ${far}px ${far}px ${gutter}px` }))
    }
    // The bands first, so the labels and their selection bands paint over them.
    coordinatesLayer.append(
      ...gutterBands,
      ...sides.flatMap(([side, far]) => drawn.columns.map((c) => label('column', side, c, c.at - box.left, far ? box.height - gutter / 2 : gutter / 2))),
      ...sides.flatMap(([side, far]) => drawn.rows.map((r) => label('row', side, r, far ? box.width - gutter / 2 : gutter / 2, r.at - box.top))))
    if (axes) {
      drawDividers()
    }
    if (picking) {
      coordinatesLayer.append(...pickLayer(box))
    }
    showFrameMarks(placed)
    showSelection()
    drawnStamp = picking ? null : stampOf(grid, placed)
  }

  function cornerNameOf (cells, box) {
    const own = (axis) => drawnLabels.filter((l) => l.axis === axis && l.side === 'start')
    const labelAt = (axis, px) => own(axis).find((l) => Math.abs(l.at + (axis === 'column' ? box.left : box.top) - px) <= LABEL_MATCH_PX)
    const named = cells.map((c) => ({ column: labelAt('column', c.column), row: labelAt('row', c.row) })).filter((c) => c.column && c.row)
    if (named.length > 1) {
      // The space is not drawn at the start of its line; it keeps the two lines apart in the text.
      return [String(named.length), ' cells']
    }
    return [named.length ? `r${named[0].row.text}c${named[0].column.text}` : '', '']
  }

  const CORNER_NAME_MIN_PX = 10
  // Room left in the corner square for what text measuring rounds off.
  const CORNER_NAME_SLACK_PX = 1
  const cornerNameMinPx = () => CORNER_NAME_MIN_PX * parseFloat(getComputedStyle(body).getPropertyValue('--ui-text-scale'))

  function cornerTextWidths (texts, size) {
    const lines = texts.map((text) => el('span', {}, [text]))
    const probe = el('span', { class: 'ui-grid-corner-name', style: `font-size:${size}px` }, lines)
    coordinatesLayer.append(probe)
    const widths = lines.map((line) => line.getBoundingClientRect().width)
    probe.remove()
    return widths
  }

  // Fitted to the board's widest one-cell name, so size and gutter do not change with the selection.
  function widestCellName (labels) {
    const widest = (texts) => {
      const widths = cornerTextWidths(texts, CORNER_NAME_MIN_PX)
      return texts[widths.indexOf(Math.max(...widths))] ?? ''
    }
    return `r${widest(labels.rows.map((l) => String(l.text)))}c${widest(labels.columns.map((l) => String(l.text)))}`
  }

  function showCornerRoom (widest) {
    const before = coordinatesGutter()
    if (widest === null) {
      body.style.removeProperty('--ui-corner-name-room')
    } else {
      const [width] = cornerTextWidths([widest], cornerNameMinPx())
      body.style.setProperty('--ui-corner-name-room', `${Math.ceil(width + CORNER_NAME_SLACK_PX)}px`)
    }
    return coordinatesGutter() !== before
  }

  function showCornerName () {
    const marked = widestName === null ? null : engine.getMarkedAxes()
    if (!marked) {
      cornerNode?.remove()
      cornerNode = null
      return
    }
    const [name, unit] = cornerNameOf(marked.cells, coordinatesLayer.getBoundingClientRect())
    if (!cornerNode) {
      const gutter = coordinatesGutter()
      cornerNode = el('span', { class: 'ui-grid-corner-name', style: `width:${gutter}px;height:${gutter}px` }, [el('span'), el('span', { class: 'ui-grid-corner-unit' })])
      coordinatesLayer.append(cornerNode)
      const size = parseFloat(getComputedStyle(cornerNode).fontSize)
      const [width] = cornerTextWidths([widestName], size)
      cornerNode.style.fontSize = `${Math.min(Math.max(cornerNameMinPx(), size), (size * (gutter - CORNER_NAME_SLACK_PX)) / width)}px`
    }
    const [nameLine, unitLine] = cornerNode.children
    nameLine.textContent = name
    unitLine.textContent = unit
  }

  function markSelectedLabels () {
    for (const { node } of drawnLabels) {
      node.classList.remove('ui-grid-coordinate-selected')
    }
    markedLabels = []
    const marked = hasSquareLabels && isWanted('selectionBand') ? engine.getMarkedAxes() : null
    if (!marked) {
      return
    }
    const box = coordinatesLayer.getBoundingClientRect()
    // A one-cell grid has no gap between labels to read the pitch from.
    const gaps = ['column', 'row'].flatMap((axis) => {
      const own = drawnLabels.filter((l) => l.axis === axis && l.side === 'start')
      return own.slice(1).map((l, i) => l.at - own[i].at)
    })
    bandPitch = gaps.length ? Math.min(...gaps) : board.cellPx()
    const isMarked = (l) => marked[`${l.axis}s`].some((px) => Math.abs(px - (l.at + (l.axis === 'column' ? box.left : box.top))) <= LABEL_MATCH_PX)
    markedLabels = drawnLabels.filter(isMarked)
    for (const { node } of markedLabels) {
      node.classList.add('ui-grid-coordinate-selected')
    }
    snapSelectionBands()
  }

  const DIVIDER_CROWD = 0.4

  // Before the labels, so the selection band paints over the lines.
  function drawDividers () {
    const ownOf = (axis) => drawnLabels.filter((l) => l.axis === axis && l.side === 'start').sort((a, b) => a.at - b.at)
    const isCrowded = (axis) => {
      const own = ownOf(axis)
      const length = (l) => (axis === 'column' ? l.node.offsetWidth : l.node.offsetHeight)
      return own.some((l, i) => i > 0 && l.at - own[i - 1].at - (length(l) + length(own[i - 1])) / 2 < parseFloat(getComputedStyle(l.node).fontSize) * DIVIDER_CROWD)
    }
    if (!['column', 'row'].some(isCrowded)) {
      return
    }
    const lines = ['column', 'row'].flatMap((axis) => {
      const own = ownOf(axis)
      return [...new Set(drawnLabels.filter((l) => l.axis === axis).map((l) => l.side))].flatMap((side) => own.slice(1).map((l, i) =>
        el('span', { class: 'ui-gutter-divider', 'data-axis': axis, 'data-side': side, style: `${axis === 'column' ? 'left' : 'top'}:${(l.at + own[i].at) / 2}px` })))
    })
    drawnLabels[0].node.before(...lines)
  }

  // The edge on the board's border rounds inward, so the border pixel stays untouched.
  function snapSelectionBands () {
    const box = coordinatesLayer.getBoundingClientRect()
    const gutter = coordinatesGutter()
    for (const { node, axis, side, at } of markedLabels) {
      const isColumn = axis === 'column'
      const isFar = side === 'end'
      const slide = isColumn ? (isFar ? slides.endY : slides.y) : (isFar ? slides.endX : slides.x)
      const [along, outer] = isColumn ? [box.left, isFar ? box.bottom : box.top] : [box.top, isFar ? box.right : box.left]
      const edge = isFar ? Math.floor(outer + slide) : Math.ceil(outer + slide)
      const deep = Math.round(outer + slide + (isFar ? -gutter : gutter))
      const [start, end] = [Math.round(along + at - bandPitch / 2), Math.round(along + at + bandPitch / 2)]
      const [across0, across1] = [Math.min(edge, deep), Math.max(edge, deep)]
      const [left, top, right, bottom] = isColumn ? [start, across0, end, across1] : [across0, start, across1, end]
      const own = node.getBoundingClientRect()
      node.style.setProperty('--ui-band-x', `${left - own.left}px`)
      node.style.setProperty('--ui-band-y', `${top - own.top}px`)
      node.style.setProperty('--ui-band-width', `${right - left}px`)
      node.style.setProperty('--ui-band-height', `${bottom - top}px`)
    }
  }

  function stickCoordinates () {
    const view = visibleBox(boardBox.parentElement)
    const box = coordinatesLayer.getBoundingClientRect()
    slides = { x: Math.max(0, view.left - box.left), y: Math.max(0, view.top - box.top), endX: Math.min(0, view.right - box.right), endY: Math.min(0, view.bottom - box.bottom) }
    coordinatesLayer.style.setProperty('--ui-stick-x', `${slides.x}px`)
    coordinatesLayer.style.setProperty('--ui-stick-y', `${slides.y}px`)
    coordinatesLayer.style.setProperty('--ui-stick-end-x', `${slides.endX}px`)
    coordinatesLayer.style.setProperty('--ui-stick-end-y', `${slides.endY}px`)
    const slideOf = { top: slides.y, left: slides.x, bottom: slides.endY, right: slides.endX }
    for (const band of gutterBands) {
      band.hidden = slideOf[band.dataset.edge] === 0
    }
    // A slid gutter lies over the marks too; a side with no labels has none.
    const gutter = coordinatesGutter()
    const slid = new Set(gutterBands.filter((band) => !band.hidden).map((band) => band.dataset.edge))
    frameMarks.style.clipPath = `inset(${['top', 'right', 'bottom', 'left'].map((edge) => `${slid.has(edge) ? Math.abs(slideOf[edge]) + gutter : 0}px`).join(' ')})`
    fitLabelsToSlide(box)
  }

  // A label in a slid edge's corner would lie on the other edge's label or name nothing, so it is hidden.
  function fitLabelsToSlide (box) {
    const gutter = coordinatesGutter()
    const gutters = {
      top: [box.top + slides.y, box.top + slides.y + gutter],
      left: [box.left + slides.x, box.left + slides.x + gutter],
      bottom: [box.bottom + slides.endY - gutter, box.bottom + slides.endY],
      right: [box.right + slides.endX - gutter, box.right + slides.endX]
    }
    const banded = new Map(gutterBands.map((band) => [band.dataset.edge, !band.hidden]))
    for (const { node, axis, side, at } of drawnLabels) {
      const isColumn = axis === 'column'
      const own = isColumn ? (side === 'start' ? 'top' : 'bottom') : (side === 'start' ? 'left' : 'right')
      const [centre, length] = isColumn ? [box.left + at, node.offsetWidth] : [box.top + at, node.offsetHeight]
      const isCornered = (isColumn ? ['left', 'right'] : ['top', 'bottom']).some((edge) =>
        banded.has(edge) && (banded.get(own) || banded.get(edge)) && centre - length / 2 < gutters[edge][1] && centre + length / 2 > gutters[edge][0])
      node.classList.toggle('ui-grid-coordinate-cornered', isCornered)
    }
  }

  // null when no pick is on, else `{ isRange, first, pointed, tool }`: `first` is a range's first corner.
  let picking = null

  const isWholeNumber = (v) => Number.isInteger(v) && v >= 0
  const isPickShape = (v) => v !== null && typeof v === 'object' && isWholeNumber(v.row) && isWholeNumber(v.col)
  const isRangeShape = (v) => v !== null && typeof v === 'object' && [v.row1, v.col1, v.row2, v.col2].every(isWholeNumber) && v.row1 <= v.row2 && v.col1 <= v.col2

  function perPuzzle (prefix, indexKey, isShape, what) {
    let saved = null
    let isRead = false
    const key = () => prefix + engine.getOriginalPuzzleId()
    const index = () => readStored(indexKey, (v) => Array.isArray(v) && v.every((id) => typeof id === 'string'), [], 'a list of puzzle ids')
    function touch () {
      const id = engine.getOriginalPuzzleId()
      const ids = [...index().filter((other) => other !== id), id]
      for (const old of ids.splice(0, Math.max(0, ids.length - PICK_KEPT))) {
        localStorage.removeItem(prefix + old)
      }
      localStorage.setItem(indexKey, JSON.stringify(ids))
    }
    let warned = null
    return {
      key,
      warnOnce (value, message) {
        if (warned !== value) {
          warned = value
          console.warn(message)
        }
      },
      read () {
        if (!isRead) {
          isRead = true
          saved = readStored(key(), isShape, null, what)
          if (saved) {
            touch()
          }
        }
        return saved
      },
      set (value) {
        saved = value
        isRead = true
        localStorage.setItem(key(), JSON.stringify(value))
        touch()
      },
      forget () {
        saved = null
        isRead = true
        localStorage.removeItem(key())
        localStorage.setItem(indexKey, JSON.stringify(index().filter((id) => id !== engine.getOriginalPuzzleId())))
      }
    }
  }

  const originStore = perPuzzle(PICK_KEY_PREFIX, PICK_INDEX_KEY, isPickShape, 'a row and column of whole numbers')
  const rangeStore = perPuzzle(RANGE_KEY_PREFIX, RANGE_INDEX_KEY, isRangeShape, 'two corner cells, rows and columns of whole numbers')

  function gridSize () {
    const axes = engine.getGridAxes()
    const hidden = 2 * engine.getState().croppedCells
    return axes ? { rows: axes.rows.length + hidden, columns: axes.columns.length + hidden } : null
  }

  function savedInGrid (store, fits, says, none) {
    const value = store.read()
    const size = value ? gridSize() : null
    if (!size) {
      return null
    }
    if (fits(value, size)) {
      return value
    }
    store.warnOnce(value, `${store.key()} holds ${says(value)}, which is outside the puzzle's ${size.rows} x ${size.columns} grid. It is read as ${none}.`)
    return null
  }

  const savedPickInGrid = () => savedInGrid(originStore, (p, size) => p.row < size.rows && p.col < size.columns, (p) => `row ${p.row}, column ${p.col}`, 'no pick')
  const savedRangeInGrid = () => savedInGrid(rangeStore, (r, size) => r.row2 < size.rows && r.col2 < size.columns, (r) => `rows ${r.row1} to ${r.row2}, columns ${r.col1} to ${r.col2}`, 'no range')

  function linkOriginInGrid () {
    const size = linkOrigin ? gridSize() : null
    return size && linkOrigin.row < size.rows && linkOrigin.col < size.columns ? linkOrigin : null
  }

  const originInForce = () => savedPickInGrid() ?? linkOriginInGrid()

  const withOrigin = (link) => window.penpaLink.withOrigin(link, originInForce())

  const shownPick = () => (picking && !picking.isRange && picking.pointed) || originInForce()

  const rangeBetween = (a, b) => ({ row1: Math.min(a.row, b.row), col1: Math.min(a.col, b.col), row2: Math.max(a.row, b.row), col2: Math.max(a.col, b.col) })

  function withinRange (labels, range) {
    if (!range) {
      return labels
    }
    const full = engine.getGridAxes()
    const cropped = engine.getState().croppedCells
    // A label's `at` is viewport px, matched against the whole grid's axes (the inner-grid axes are a subset).
    const keep = (list, ats, from, to) => list.filter(({ at }) => {
      const i = ats.findIndex((v) => Math.abs(v - at) <= LABEL_MATCH_PX)
      return i >= 0 && cropped + i >= from && cropped + i <= to
    })
    return { columns: keep(labels.columns, full.columns, range.col1, range.col2), rows: keep(labels.rows, full.rows, range.row1, range.row2) }
  }

  // Only a point on the card's body counts: a zoomed board's hidden cells lie under the header and the other cards.
  function cellAtPoint (x, y, target) {
    const axes = engine.getGridAxes()
    if (!axes || !(target instanceof Element) || !body.contains(target) || target.closest('.ui-grid-coordinate, .ui-gutter-band')) {
      return null
    }
    const near = (ats, at) => {
      const gaps = ats.slice(1).map((v, i) => v - ats[i])
      const half = (gaps.length ? Math.min(...gaps) : board.cellPx()) / 2
      return ats.findIndex((v) => Math.abs(v - at) <= half)
    }
    const [column, row] = [near(axes.columns, x), near(axes.rows, y)]
    const cropped = engine.getState().croppedCells
    return column < 0 || row < 0 ? null : { row: cropped + row, col: cropped + column }
  }

  const pickPrompt = () => PICK_PROMPTS[picking.isRange ? (picking.first ? 'last' : 'first') : 'origin']

  function showPickLine () {
    pickLine.hidden = !picking
    pickLine.textContent = picking ? pickPrompt() : ''
  }

  function pickLayer (box) {
    const { isRange, first, pointed } = picking
    const from = isRange ? (first ?? pointed) : pointed
    if (!from) {
      return []
    }
    const axes = engine.getGridAxes()
    const cropped = engine.getState().croppedCells
    const { row1, col1, row2, col2 } = rangeBetween(from, (isRange && first && pointed) || from)
    const [x1, y1, x2, y2] = [axes.columns[col1 - cropped], axes.rows[row1 - cropped], axes.columns[col2 - cropped], axes.rows[row2 - cropped]]
    const half = (axes.columns.length > 1 ? axes.columns[1] - axes.columns[0] : board.cellPx()) / 2
    return [el('div', { class: 'ui-pick-shade', style: `left:${x1 - half - box.left}px;top:${y1 - half - box.top}px;width:${x2 - x1 + 2 * half}px;height:${y2 - y1 + 2 * half}px` })]
  }

  const isSamePick = (a, b) => a === b || (a && b && a.row === b.row && a.col === b.col)

  function pointAt (e) {
    const cell = cellAtPoint(e.clientX, e.clientY, e.target)
    if (!isSamePick(cell, picking.pointed)) {
      picking.pointed = cell
      drawCoordinates()
    }
  }

  // Keeps the picking press's mouse events and click from Penpa+. The click is dropped only until the release, so a later key-made click passes.
  function swallowPress () {
    const swallow = (e) => e.stopImmediatePropagation()
    const types = ['mousedown', 'mouseup', 'click']
    const stop = () => {
      window.removeEventListener('pointerup', release, true)
      window.removeEventListener('pointercancel', release, true)
      for (const type of types) {
        window.removeEventListener(type, swallow, true)
      }
    }
    const release = () => setTimeout(stop, 0)
    for (const type of types) {
      window.addEventListener(type, swallow, true)
    }
    window.addEventListener('pointerup', release, true)
    window.addEventListener('pointercancel', release, true)
  }

  function onPickPress (e) {
    e.stopImmediatePropagation()
    e.preventDefault()
    swallowPress()
    const cell = e.button === 0 ? cellAtPoint(e.clientX, e.clientY, e.target) : null
    const { isRange, first } = picking
    if (cell && isRange && !first) {
      picking.first = cell
      drawCoordinates()
      return
    }
    endPick()
    if (cell) {
      if (isRange) {
        setRange(rangeBetween(first, cell))
      } else {
        setPick(cell)
      }
    }
  }

  function onPickKey (e) {
    if (e.key === 'Escape') {
      e.stopImmediatePropagation()
      e.preventDefault()
      endPick()
    }
  }

  function beginPick (isRange) {
    if (picking || !canPick()) {
      return
    }
    picking = { isRange, first: null, pointed: null, tool: toolName() }
    document.documentElement.classList.add('ui-picking')
    window.addEventListener('pointerdown', onPickPress, true)
    window.addEventListener('pointermove', pointAt, true)
    window.addEventListener('keydown', onPickKey, true)
    drawCoordinates()
  }

  function endPick () {
    if (!picking) {
      return
    }
    picking = null
    document.documentElement.classList.remove('ui-picking')
    window.removeEventListener('pointerdown', onPickPress, true)
    window.removeEventListener('pointermove', pointAt, true)
    window.removeEventListener('keydown', onPickKey, true)
    drawCoordinates()
  }

  function toolName () {
    const { mode, submode } = engine.getTool()
    return `${mode} ${submode}`
  }

  // A tool a held key lends is not a change of tool. New grid ends a pick itself (new-grid.js).
  function endPickOnToolChange () {
    if (picking && !engine.getState().held && toolName() !== picking.tool) {
      endPick()
    }
  }

  const startPick = () => beginPick(false)
  const startRange = () => beginPick(true)

  function setPick (pick) {
    originStore.set(pick)
    redrawAndRefit()
  }

  function resetPick () {
    originStore.forget()
    redrawAndRefit()
  }

  function setRange (range) {
    rangeStore.set(range)
    redrawAndRefit()
  }

  function resetRange () {
    rangeStore.forget()
    redrawAndRefit()
  }

  function redrawAndRefit () {
    drawCoordinates()
    board.refit()
  }

  function pickRefusal () {
    if (!isWanted('coordinates')) {
      return 'Turn the board coordinates on to pick.'
    }
    return engine.hasSquareCells() ? null : 'Picking needs a grid of square cells.'
  }

  const canPick = () => pickRefusal() === null

  function setWanted (name, wanted) {
    const { byDefault, redo } = OPTIONS[name]
    settingsStore.set(name, wanted === byDefault ? undefined : wanted)
    if (redo === 'crop') {
      // A zoomed board is not refitted, but it is cropped or grown back at its size.
      engine.setCropWanted(wanted)
    }
    if (redo === 'bands') {
      markSelectedLabels()
    } else if (redo === 'look') {
      showLook()
    } else {
      redrawAndRefit()
    }
    window.dispatchEvent(new Event(OPTION_EVENT))
  }

  function clearOfBands (area) {
    const gutter = coordinatesGutter()
    const inward = { top: gutter, left: gutter, bottom: -gutter, right: -gutter }
    for (const { dataset: { edge } } of gutterBands) {
      area[edge] += inward[edge]
    }
    return area
  }

  // A band takes the pointer, so a press on it never reaches the cell beneath. During a drag begun on the board it lets the
  // pointer through, or Penpa+ would end the drag as the pointer left its canvas.
  function guardGutterBands () {
    const hold = (held) => boardBox.classList.toggle('ui-board-held', held)
    boardBox.addEventListener('pointerdown', (e) => hold(e.target instanceof HTMLCanvasElement), true)
    const letGo = (e) => {
      if (e.buttons === 0) {
        hold(false)
      }
    }
    // A move with no button down also ends a hold whose release the page never saw.
    for (const type of ['pointerup', 'pointercancel', 'pointermove']) {
      window.addEventListener(type, letGo, true)
    }
    // As Penpa+ does for a press on its canvas: no text selection, autoscroll or browser menu.
    for (const type of ['mousedown', 'contextmenu']) {
      coordinatesLayer.addEventListener(type, (e) => e.preventDefault())
    }
  }

  // `promptPlace` is where a pick's prompt shows. The board is already in `boardBody`.
  function mount (boardBody, promptPlace, host) {
    body = boardBody
    board = host
    showLook()
    boardBox = body.firstElementChild
    coordinatesLayer = el('div', { class: 'ui-grid-coordinates', 'aria-hidden': 'true' })
    boardBox.append(coordinatesLayer)
    frameMarks = el('div', { class: 'ui-frame-marks', hidden: '' }, [document.createElement('canvas')])
    pickLine = el('span', { class: 'ui-pick-line', role: 'status', hidden: '' })
    promptPlace.prepend(pickLine)
    guardGutterBands()
    boardBox.parentElement.addEventListener('scroll', () => {
      stickCoordinates()
      markSelectedLabels()
    })
  }

  window.boardCoordinates = {
    // Exported to be run with no page.
    picks: { originStore, rangeStore, savedPickInGrid, savedRangeInGrid, pickedLabels, withinRange },
    mount,
    draw: drawCoordinates,
    room: coordinatesRoom,
    clearOfBands,
    endPickOnToolChange,
    endPick,
    // What `window.boardView` also offers.
    shared: {
      isWanted,
      setWanted,
      startPick,
      resetPick,
      startRange,
      resetRange,
      pickRefusal,
      withOrigin,
      sizeControl,
      setLook,
      pickerColour,
      lookStateName,
      resetLook,
      OPTION_EVENT
    }
  }
})()
