// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, readStored, readSetting, visibleBox, clamp } = window.uiKit
  const { LABEL_SIZES_PX: SIZE_CHOICES, PAGE_TEXT_INK } = settingsStore

  // Below this a card body is a layout in progress, not a box to fit the board to.
  const MIN_FIT_BOX_PX = 40
  const FIT_PASSES = 3
  // The board's container is 1 px wider than its canvas on every side, and it is the container that scrolls the card.
  const BOARD_FRAME_PX = 2
  const ZOOM_STEP_PX = 4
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
  // desk.css multiplies a label's size by the page's text scale.
  const SIZE_HINT = 'Label size at normal page size'
  const QUIET_INK = { light: '#8a8a8a', dark: '#f3f4f6' }
  const TEXT_INK = { light: '#111827', dark: '#f3f4f6' }
  const isColour = (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
  const LOOK = {
    size: { setting: 'coordinatesSize', fallback: 11, isValid: (v) => SIZE_CHOICES.includes(v), what: 'a label size in px' },
    ink: { setting: 'coordinatesInk', fallback: null, isValid: (v) => isColour(v) || v === PAGE_TEXT_INK, what: `a #rrggbb colour or "${PAGE_TEXT_INK}"` },
    band: { setting: 'coordinatesBand', fallback: null, isValid: isColour, what: 'a #rrggbb colour', pickerStart: '#ffffff' },
    highlight: { setting: 'coordinatesHighlight', fallback: null, isValid: isColour, what: 'a #rrggbb colour', pickerStart: '#e5e7eb' }
  }
  // `pickerStart`: as near desk.css's default as a #rrggbb comes, not the colour drawn.
  const UNSET_NAME = 'default'
  // Sent on the window so other controls that show an option (the View menu's coordinates button) follow it.
  const OPTION_EVENT = 'ui-board-option'
  const BRIGHTNESS_CHOICES = [100, 92, 84, 76]
  const DEFAULT_BRIGHTNESS = 92
  const FULL_BRIGHTNESS = 100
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
    body.style.setProperty('--ui-coord-size', `${sizePreview ?? getLook('size')}px`)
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

  function previewSize (px) {
    sizePreview = px
    showLook()
    redrawAndRefit()
  }

  const resetLook = (name) => setLook(name, LOOK[name].fallback)

  let cellPx = null
  let isZoomed = false
  let zoomButtons = null
  // Read when the desk opens, so the starting cell is not a move. Until the cursor has moved it is Penpa+'s starting cell, not a place
  // the solver chose.
  let cursorCell = null
  let hasCursorMoved = false
  let isKeyboardInput = false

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
  let slides = { x: 0, y: 0, endX: 0, endY: 0 }
  // The crop depth the board was last fitted at, so a change that moves it refits.
  let fittedCells = 0

  function isWanted (name) {
    return readSetting(name, (value) => typeof value === 'boolean', OPTIONS[name].byDefault, 'true or false')
  }

  const coordinatesGutter = () => (boardBox.classList.contains('ui-coordinates-on') ? parseFloat(getComputedStyle(boardBox).paddingLeft) : 0)
  const coordinatesRoom = () => coordinatesGutter() * (isWanted('farLabels') ? 2 : 1)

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

  // Labels that number the blank ring the crop keeps (an outside-clue margin) stay at the edge, as do all of them with the crop off, or
  // where the strip would straddle the canvas's edge. Otherwise the layer, and so the labels, move in against what the grid draws.
  function placeLayer (axes) {
    const gutter = coordinatesGutter()
    const frameGap = axes && !shownPick() && isWanted('innerGridOnly') && isWanted('crop') ? engine.getFrameGap() : 0
    const gap = frameGap >= gutter ? frameGap : 0
    coordinatesLayer.style.inset = gap ? `${gap}px` : ''
    coordinatesLayer.classList.toggle('ui-grid-on-canvas', gap > 0)
    return { gutter, box: coordinatesLayer.getBoundingClientRect() }
  }

  // Everything a label, divider or gutter band depends on; the selection is not part of it.
  function stampOf ({ axes, rows, labels, drawn }, { gutter, box }) {
    // Positions are kept from the layer's corner to 1/16 px, so a scrolled board is the same drawing.
    const from = (list, origin) => list.map(({ at, text, band }) => [Math.round((at - origin) * 16), text, band])
    const look = getComputedStyle(coordinatesLayer)
    return JSON.stringify([
      Boolean(axes), Boolean(rows), labels.columns.length, labels.rows.length, from(drawn.columns, box.left), from(drawn.rows, box.top),
      box.width, box.height, gutter, isWanted('farLabels'), isWanted('cornerName'),
      // Size, weight and colours are inline custom properties on the body; the text scale is inherited from the desk's root.
      body.style.cssText, look.getPropertyValue('--ui-text-scale'), look.fontFamily, engine.getShownTheme()
    ])
  }

  function showSelection () {
    stickCoordinates()
    markSelectedLabels()
    showCornerName()
  }

  function drawCoordinates () {
    const wanted = isWanted('coordinates')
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
    const read = () => {
      const pick = shownPick()
      const axes = engine.getGridAxes({ framedOnly: !pick && isWanted('innerGridOnly') })
      const rows = axes ? null : engine.getGridRows()
      const labels = axes ? (pick ? pickedLabels(axes, pick, engine.getState().croppedCells) : numberLabels(axes)) : rows ? rowLabels(rows, engine.getGridArea()) : bandLabels(engine.getGridArea())
      // The range cuts labels, not the gutter, which is laid out from every label.
      // Mid-pick it is still the saved range, so the labels change once.
      return { axes, rows, labels, drawn: axes ? withinRange(labels, savedRangeInGrid()) : labels }
    }
    let grid = read()
    // A pick draws a shade that follows the pointer, so it always draws afresh.
    if (!isPicking && drawnStamp !== null && drawnStamp === stampOf(grid, placeLayer(grid.axes))) {
      showSelection()
      return
    }
    clear()
    widestName = grid.axes && isWanted('cornerName') ? widestCellName(grid.drawn) : null
    // While picking, the gutter keeps its width: a resize would pull the cells from under the pointer.
    // A gutter of another width moves the cells, so the labels are read again.
    if (!isPicking && showCornerRoom(widestName)) {
      grid = read()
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
    // The bands first, so the labels and their selection bands paint over them.
    coordinatesLayer.append(
      ...gutterBands,
      ...sides.flatMap(([side, far]) => drawn.columns.map((c) => label('column', side, c, c.at - box.left, far ? box.height - gutter / 2 : gutter / 2))),
      ...sides.flatMap(([side, far]) => drawn.rows.map((r) => label('row', side, r, far ? box.width - gutter / 2 : gutter / 2, r.at - box.top))))
    if (axes) {
      drawDividers()
    }
    if (isPicking) {
      coordinatesLayer.append(...pickLayer(box))
    }
    showSelection()
    drawnStamp = isPicking ? null : stampOf(grid, placed)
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
    bandPitch = gaps.length ? Math.min(...gaps) : cellPx
    const isMarked = (l) => marked[`${l.axis}s`].some((px) => Math.abs(px - (l.at + (l.axis === 'column' ? box.left : box.top))) <= LABEL_MATCH_PX)
    markedLabels = drawnLabels.filter(isMarked)
    for (const { node } of markedLabels) {
      node.classList.add('ui-grid-coordinate-selected')
    }
    snapSelectionBands()
  }

  const DIVIDER_CROWD = 0.25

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
    hideCorneredLabels(box)
  }

  // A label in a slid edge's corner would lie on the other edge's label or name nothing, so it is hidden.
  function hideCorneredLabels (box) {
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

  let isPicking = false
  let pointed = null
  let isPickingRange = false
  let rangeFirst = null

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

  const shownPick = () => (isPicking && !isPickingRange && pointed) || originInForce()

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

  // Only a point on the card's body counts: a zoomed board's hidden cells lie under the header, the bar and the other cards.
  function cellAtPoint (x, y, target) {
    const axes = engine.getGridAxes()
    if (!axes || !(target instanceof Element) || !body.contains(target) || target.closest('.ui-grid-coordinate, .ui-gutter-band')) {
      return null
    }
    const near = (ats, at) => {
      const gaps = ats.slice(1).map((v, i) => v - ats[i])
      const half = (gaps.length ? Math.min(...gaps) : cellPx) / 2
      return ats.findIndex((v) => Math.abs(v - at) <= half)
    }
    const [column, row] = [near(axes.columns, x), near(axes.rows, y)]
    const cropped = engine.getState().croppedCells
    return column < 0 || row < 0 ? null : { row: cropped + row, col: cropped + column }
  }

  const pickPrompt = () => PICK_PROMPTS[isPickingRange ? (rangeFirst ? 'last' : 'first') : 'origin']

  function showPickLine () {
    pickLine.hidden = !isPicking
    pickLine.textContent = isPicking ? pickPrompt() : ''
  }

  function pickLayer (box) {
    const from = isPickingRange ? (rangeFirst ?? pointed) : pointed
    if (!from) {
      return []
    }
    const axes = engine.getGridAxes()
    const cropped = engine.getState().croppedCells
    const { row1, col1, row2, col2 } = rangeBetween(from, (isPickingRange && rangeFirst && pointed) || from)
    const [x1, y1, x2, y2] = [axes.columns[col1 - cropped], axes.rows[row1 - cropped], axes.columns[col2 - cropped], axes.rows[row2 - cropped]]
    const half = (axes.columns.length > 1 ? axes.columns[1] - axes.columns[0] : cellPx) / 2
    return [el('div', { class: 'ui-pick-shade', style: `left:${x1 - half - box.left}px;top:${y1 - half - box.top}px;width:${x2 - x1 + 2 * half}px;height:${y2 - y1 + 2 * half}px` })]
  }

  const isSamePick = (a, b) => a === b || (a && b && a.row === b.row && a.col === b.col)

  function pointAt (e) {
    const cell = cellAtPoint(e.clientX, e.clientY, e.target)
    if (!isSamePick(cell, pointed)) {
      pointed = cell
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
    if (cell && isPickingRange && !rangeFirst) {
      rangeFirst = cell
      drawCoordinates()
      return
    }
    const first = rangeFirst
    const range = isPickingRange
    endPick()
    if (cell) {
      if (range) {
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

  function beginPick (forRange) {
    if (isPicking || !canPick()) {
      return
    }
    isPicking = true
    isPickingRange = forRange
    rangeFirst = null
    pointed = null
    document.documentElement.classList.add('ui-picking')
    window.addEventListener('pointerdown', onPickPress, true)
    window.addEventListener('pointermove', pointAt, true)
    window.addEventListener('keydown', onPickKey, true)
    drawCoordinates()
  }

  function endPick () {
    if (!isPicking) {
      return
    }
    isPicking = false
    isPickingRange = false
    rangeFirst = null
    pointed = null
    document.documentElement.classList.remove('ui-picking')
    window.removeEventListener('pointerdown', onPickPress, true)
    window.removeEventListener('pointermove', pointAt, true)
    window.removeEventListener('keydown', onPickKey, true)
    drawCoordinates()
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
    if (!isZoomed) {
      fitBoard()
    }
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

  const getBrightness = () => readSetting('boardBrightness', (value) => BRIGHTNESS_CHOICES.includes(value), DEFAULT_BRIGHTNESS, 'a board brightness')

  // On the card's body, whose attributes Penpa+ never writes.
  function showBrightness (percent) {
    body.classList.toggle('ui-board-dimmed', percent !== FULL_BRIGHTNESS)
    body.style.setProperty('--ui-board-brightness', `${percent}%`)
  }

  function setBrightness (percent) {
    settingsStore.set('boardBrightness', percent === DEFAULT_BRIGHTNESS ? undefined : percent)
    showBrightness(percent)
  }

  function bodyRoom () {
    const style = getComputedStyle(body)
    return {
      w: body.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
      h: body.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)
    }
  }

  function showZoomLimits () {
    const { min, max } = engine.CELL_SIZE_RANGE
    zoomButtons.out.disabled = cellPx <= min
    zoomButtons.in.disabled = cellPx >= max
  }

  // Redrawing can change the room (a scrollbar going, the layout settling), so the fit repeats until the room holds still.
  function fitBoard () {
    isZoomed = false
    fittedCells = engine.getState().croppedCells
    drawCoordinates()
    for (let pass = 0; pass < FIT_PASSES; pass++) {
      const room = bodyRoom()
      const w = room.w - BOARD_FRAME_PX - coordinatesRoom()
      const h = room.h - BOARD_FRAME_PX - coordinatesRoom()
      if (w < MIN_FIT_BOX_PX || h < MIN_FIT_BOX_PX) {
        return
      }
      cellPx = engine.fitBoard(w, h)
      // The fit crops the board again, which can change the depth.
      fittedCells = engine.getState().croppedCells
      const after = bodyRoom()
      if (after.w === room.w && after.h === room.h) {
        break
      }
    }
    showZoomLimits()
    drawCoordinates()
  }

  function clearOfBands () {
    const area = visibleBox(body)
    const gutter = coordinatesGutter()
    const inward = { top: gutter, left: gutter, bottom: -gutter, right: -gutter }
    for (const { dataset: { edge } } of gutterBands) {
      area[edge] += inward[edge]
    }
    return area
  }

  function showCursor (centre) {
    const focus = engine.getFocusRect()
    if (!focus) {
      return
    }
    // Only a key's move keeps the cell clear of the bands: a press on a half-covered cell or a drag over a band would jump the board.
    const visible = isKeyboardInput ? clearOfBands() : visibleBox(body)
    const isInside = focus.left >= visible.left && focus.right <= visible.right && focus.top >= visible.top && focus.bottom <= visible.bottom
    if (isInside && !centre) {
      return
    }
    body.scrollLeft += (focus.left + focus.right - visible.left - visible.right) / 2
    body.scrollTop += (focus.top + focus.bottom - visible.top - visible.bottom) / 2
  }

  function followCursor () {
    const focus = engine.getFocusRect()
    const cell = focus ? focus.cell : null
    if (cell === cursorCell) {
      return
    }
    cursorCell = cell
    hasCursorMoved = true
    showCursor(false)
  }

  function zoomBoardTo (px) {
    const { min, max } = engine.CELL_SIZE_RANGE
    cellPx = clamp(px, min, max)
    isZoomed = true
    engine.setCellSize(cellPx)
    showZoomLimits()
    drawCoordinates()
  }

  function zoomBoard (steps) {
    if (cellPx === null) {
      return
    }
    zoomBoardTo(cellPx + steps * ZOOM_STEP_PX)
    if (hasCursorMoved) {
      showCursor(true)
    }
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

  // `promptPlace` is where a pick's prompt shows.
  function mount (boardBody, promptPlace) {
    body = boardBody
    showBrightness(getBrightness())
    showLook()
    engine.mount(body)
    engine.setCropWanted(isWanted('crop'))
    boardBox = body.firstElementChild
    coordinatesLayer = el('div', { class: 'ui-grid-coordinates', 'aria-hidden': 'true' })
    boardBox.append(coordinatesLayer)
    pickLine = el('span', { class: 'ui-pick-line', role: 'status', hidden: '' })
    promptPlace.prepend(pickLine)
    guardGutterBands()
    window.addEventListener('keydown', () => { isKeyboardInput = true }, true)
    window.addEventListener('pointerdown', () => { isKeyboardInput = false }, true)
    boardBox.parentElement.addEventListener('scroll', () => {
      stickCoordinates()
      markSelectedLabels()
    })
  }

  function watch (zoom, card) {
    zoomButtons = zoom
    zoom.out.addEventListener('click', () => zoomBoard(-1))
    zoom.in.addEventListener('click', () => zoomBoard(1))
    zoom.fit.addEventListener('click', fitBoard)
    cursorCell = engine.getFocusRect()?.cell ?? null
    // A change can blank or fill a ring, which changes the crop: refit, unless the solver zoomed.
    engine.on('change', () => {
      followCursor()
      if (engine.getState().croppedCells !== fittedCells && !isZoomed) {
        fitBoard()
      } else {
        drawCoordinates()
      }
    })
    // Observing fires once, which is the first fit. The card is watched, not its body, which a scrollbar appearing narrows.
    new ResizeObserver(() => {
      if (!isZoomed) {
        fitBoard()
      } else {
        drawCoordinates()
      }
    }).observe(card)
  }

  window.boardView = {
    // Exported to be run with no page.
    picks: { originStore, rangeStore, savedPickInGrid, savedRangeInGrid, pickedLabels, withinRange },
    mount,
    watch,
    fitBoard,
    bodyRoom,
    zoomedCellPx: () => (isZoomed ? cellPx : null),
    zoomBoardTo,
    forgetZoom: () => { isZoomed = false },
    isWanted,
    setWanted,
    startPick,
    resetPick,
    startRange,
    resetRange,
    pickRefusal,
    withOrigin,
    SIZE_CHOICES,
    SIZE_HINT,
    getLook,
    setLook,
    previewSize,
    pickerColour,
    lookStateName,
    resetLook,
    OPTION_EVENT,
    BRIGHTNESS_CHOICES,
    getBrightness,
    setBrightness
  }
})()
