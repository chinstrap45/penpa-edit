// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, storeFlag, visibleBox, clamp } = window.uiKit

  // Below this a card body is a layout in progress, not a box to fit the board to.
  const MIN_FIT_BOX_PX = 40
  const FIT_PASSES = 3
  // The board's container is 1 px wider than its canvas on every side, and it is the container that scrolls the card.
  const BOARD_FRAME_PX = 2
  const ZOOM_STEP_PX = 4
  // The key keeps its first name, so a setting made then holds.
  const COORDINATES_KEY = 'chinstrap-solve-grid-numbers-v1'
  const COORDINATES_SHOWN = '1'
  // Cropping is on unless this key is set, so a setting made before there was one holds.
  const CROP_OFF_KEY = 'chinstrap-solve-crop-blank-border-off-v1'
  const CROP_OFF = '1'
  const GRID_NUMBERING_KEY = 'chinstrap-solve-number-grid-only-v1'
  const GRID_NUMBERING_ALL = 'all'
  const FAR_LABELS_KEY = 'chinstrap-solve-labels-all-sides-v1'
  const FAR_LABELS_OFF = 'off'
  const HOVER_BAND_KEY = 'chinstrap-solve-hover-band-v1'
  const HOVER_BAND_OFF = 'off'

  // The Board card's body, which holds the board and scrolls it.
  let body = null

  // The cell size the board is drawn at; the - and + buttons step it from here.
  let cellPx = null
  // True from the solver's first - or + until Fit (or a layout reset) refits the board.
  let isZoomed = false
  // The Board card's - and + buttons, which are disabled at the cell-size limits.
  let zoomButtons = null
  // The cursor's cell as the last change saw it (read when the desk opens, so the starting cell is not a move), and
  // whether it has moved since (until it has, the cursor is Penpa+'s starting cell, not a place the solver chose).
  let cursorCell = null
  let hasCursorMoved = false

  // The Board card's box that holds the canvas, and the layer in it that carries the board coordinates (desk.css gives the
  // box the gutter they sit in, while `ui-coordinates-on` is set).
  let boardBox = null
  let coordinatesLayer = null
  // Where the mouse last was over the board (viewport px), or null once it left.
  let hoverPoint = null
  // Whether a mouse button is held on the board: no band shows then, so a drag does not drag a band along.
  let isMouseHeld = false
  // The labels drawn as `{ node, axis, side, at, text }` (`at`: their centre along the axis, px in the layer), and whether they are a square-cell grid's, the only kind that gets a hover band.
  let drawnLabels = []
  let hasSquareLabels = false
  // The labels under the mouse, which carry a hover band, and the cell pitch their band is as wide as.
  let hoveredLabels = []
  let hoverPitch = 0
  // How far stickCoordinates last slid each side's labels, which a hover band rides.
  let slides = { x: 0, y: 0, endX: 0, endY: 0 }
  // How many cells of blank ring the engine has cropped from every side of the board (see `engine.cropBlankRing`).
  let croppedCells = 0

  const areCoordinatesWanted = () => localStorage.getItem(COORDINATES_KEY) === COORDINATES_SHOWN

  const isCropWanted = () => localStorage.getItem(CROP_OFF_KEY) !== CROP_OFF

  const isGridNumberedOnly = () => localStorage.getItem(GRID_NUMBERING_KEY) !== GRID_NUMBERING_ALL

  const areFarLabelsWanted = () => localStorage.getItem(FAR_LABELS_KEY) !== FAR_LABELS_OFF

  const isHoverBandWanted = () => localStorage.getItem(HOVER_BAND_KEY) !== HOVER_BAND_OFF

  // The width of one gutter the coordinates sit in.
  const coordinatesGutter = () => (boardBox.classList.contains('ui-coordinates-on') ? parseFloat(getComputedStyle(boardBox).paddingLeft) : 0)
  // The room the coordinates take on one axis, which the fit leaves out: a gutter on each side when the labels are on all four
  // sides, else one.
  const coordinatesRoom = () => coordinatesGutter() * (areFarLabelsWanted() ? 2 : 1)

  // So a band is one to two cells wide whatever the grid's shape.
  const BAND_CELLS = 1.5
  const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
  // A, B, ... Z, AA, AB, ...: a grid wider than 26 bands runs on as a spreadsheet's columns do.
  const bandName = (i) => (i < LETTERS.length ? '' : bandName(Math.floor(i / LETTERS.length) - 1)) + LETTERS[i % LETTERS.length]

  // 1, 2, 3... at each of `ats` (the labels of a numbered axis), and A, B, C... at each of `ats` (a band axis).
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

  // The labels of a square-cell grid: its own column and row numbers, on the centre lines of the cells.
  function numberLabels (axes) {
    return { columns: numbered(axes.columns), rows: numbered(axes.rows) }
  }

  // Puts one label per column and row in the gutter outside the board, which is the cropped board when a blank ring has been cropped (a scrolled board slides them over its cells, see stickCoordinates): numbers on a square-cell grid, numbers down and letters across on a grid of horizontal rows, bands on any other.
  function drawCoordinates () {
    const wanted = areCoordinatesWanted()
    boardBox.classList.toggle('ui-coordinates-on', wanted)
    boardBox.classList.toggle('ui-coordinates-four-sides', wanted && areFarLabelsWanted())
    coordinatesLayer.replaceChildren()
    hasSquareLabels = false
    drawnLabels = []
    if (!wanted) {
      return
    }
    const axes = engine.getGridAxes({ framedOnly: isGridNumberedOnly() })
    const rows = axes ? null : engine.getGridRows()
    const labels = axes ? numberLabels(axes) : rows ? rowLabels(rows, engine.getGridArea()) : bandLabels(engine.getGridArea())
    const isNumbered = Boolean(axes || rows)
    hasSquareLabels = Boolean(axes)
    // The layer's own box, inside the board box's border, which the labels' offsets are measured from.
    const box = coordinatesLayer.getBoundingClientRect()
    const gutter = coordinatesGutter()
    const label = (axis, side, { text, band }, left, top) => {
      const node = el('span', {
        class: band ? 'ui-grid-coordinate ui-grid-band' : 'ui-grid-coordinate', 'data-axis': axis, 'data-side': side, style: `left:${left}px;top:${top}px`
      }, [String(text)])
      drawnLabels.push({ node, axis, side, at: axis === 'column' ? left : top, text: String(text) })
      return node
    }
    const sides = [['start', 0]]
    // The far sides repeat the labels of a square-cell grid or a grid of rows; the bands of any other grid are not repeated.
    if (isNumbered && areFarLabelsWanted()) {
      sides.push(['end', 1])
    }
    coordinatesLayer.append(
      ...sides.flatMap(([side, far]) => labels.columns.map((c) => label('column', side, c, c.at - box.left, far ? box.height - gutter / 2 : gutter / 2))),
      ...sides.flatMap(([side, far]) => labels.rows.map((r) => label('row', side, r, far ? box.width - gutter / 2 : gutter / 2, r.at - box.top))))
    stickCoordinates()
    markHoveredLabels()
  }

  // Marks the column and row labels, on every side drawn, of the cell the mouse is over (its centre lines lie within half a cell pitch of it) for desk.css to put a hover band behind.
  function markHoveredLabels () {
    for (const { node } of drawnLabels) {
      node.classList.remove('ui-grid-coordinate-hover')
    }
    hoveredLabels = []
    if (!hoverPoint || isMouseHeld || !hasSquareLabels || !isHoverBandWanted()) {
      return
    }
    const box = coordinatesLayer.getBoundingClientRect()
    const starts = (axis) => drawnLabels.filter((l) => l.axis === axis && l.side === 'start')
    const columns = starts('column')
    const rows = starts('row')
    // A one-cell grid has no gap between labels to read the pitch from.
    const gaps = [columns, rows].flatMap((own) => own.slice(1).map((l, i) => l.at - own[i].at))
    const pitch = gaps.length ? Math.min(...gaps) : cellPx
    const under = (own, at) => own.find((l) => Math.abs(l.at - at) <= pitch / 2)
    const column = under(columns, hoverPoint.x - box.left)
    const row = under(rows, hoverPoint.y - box.top)
    if (!column || !row) {
      return
    }
    hoverPitch = pitch
    const hovered = { column: column.text, row: row.text }
    for (const l of drawnLabels) {
      l.node.classList.toggle('ui-grid-coordinate-hover', l.text === hovered[l.axis])
    }
    hoveredLabels = drawnLabels.filter((l) => l.text === hovered[l.axis])
    snapHoverBands()
  }

  // Gives each hover band whole-pixel edges: its cell's span along the axis, and the gutter's depth across it from the layer's edge, slid with the label. The edge on the board's border rounds inward, so the border pixel stays untouched.
  function snapHoverBands () {
    const box = coordinatesLayer.getBoundingClientRect()
    const gutter = coordinatesGutter()
    for (const { node, axis, side, at } of hoveredLabels) {
      const isColumn = axis === 'column'
      const isFar = side === 'end'
      const slide = isColumn ? (isFar ? slides.endY : slides.y) : (isFar ? slides.endX : slides.x)
      const [along, outer] = isColumn ? [box.left, isFar ? box.bottom : box.top] : [box.top, isFar ? box.right : box.left]
      const edge = isFar ? Math.floor(outer + slide) : Math.ceil(outer + slide)
      const deep = Math.round(outer + slide + (isFar ? -gutter : gutter))
      const [start, end] = [Math.round(along + at - hoverPitch / 2), Math.round(along + at + hoverPitch / 2)]
      const [across0, across1] = [Math.min(edge, deep), Math.max(edge, deep)]
      const [left, top, right, bottom] = isColumn ? [start, across0, end, across1] : [across0, start, across1, end]
      const own = node.getBoundingClientRect()
      node.style.setProperty('--ui-band-x', `${left - own.left}px`)
      node.style.setProperty('--ui-band-y', `${top - own.top}px`)
      node.style.setProperty('--ui-band-width', `${right - left}px`)
      node.style.setProperty('--ui-band-height', `${bottom - top}px`)
    }
  }

  // Slides the column labels down and the row labels right by how far the board has scrolled past the card's top and left
  // edges (desk.css reads the two variables), so they stay in view while the cells scroll under them.
  function stickCoordinates () {
    const view = visibleBox(boardBox.parentElement)
    // The layer's box, as the labels are placed from it, which lies inside the board box's border.
    const box = coordinatesLayer.getBoundingClientRect()
    slides = { x: Math.max(0, view.left - box.left), y: Math.max(0, view.top - box.top), endX: Math.min(0, view.right - box.right), endY: Math.min(0, view.bottom - box.bottom) }
    coordinatesLayer.style.setProperty('--ui-stick-x', `${slides.x}px`)
    coordinatesLayer.style.setProperty('--ui-stick-y', `${slides.y}px`)
    // The far labels slide the other way, up and left, when the board's right and bottom edges are past the card's.
    coordinatesLayer.style.setProperty('--ui-stick-end-x', `${slides.endX}px`)
    coordinatesLayer.style.setProperty('--ui-stick-end-y', `${slides.endY}px`)
  }

  function storeAndRefit (key, value, on) {
    storeFlag(key, value, on)
    drawCoordinates()
    if (!isZoomed) {
      fitBoard()
    }
  }

  const setGridNumberedOnly = (only) => storeAndRefit(GRID_NUMBERING_KEY, GRID_NUMBERING_ALL, !only)
  const setFarLabelsWanted = (wanted) => storeAndRefit(FAR_LABELS_KEY, FAR_LABELS_OFF, !wanted)
  const setHoverBandWanted = (wanted) => storeFlag(HOVER_BAND_KEY, HOVER_BAND_OFF, !wanted)
  const setCropWanted = (wanted) => {
    engine.setCropWanted(wanted)
    // A zoomed board is not refitted (storeAndRefit), but it is cropped or grown back at its size.
    if (isZoomed) {
      croppedCells = engine.cropBlankRing()
    }
    storeAndRefit(CROP_OFF_KEY, CROP_OFF, !wanted)
  }
  const setCoordinatesWanted = (shown) => storeAndRefit(COORDINATES_KEY, COORDINATES_SHOWN, shown)

  // The box inside the body's padding (desk.css), which is the room the board has.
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

  // Redrawing the board can change the room it has (a scrollbar going, the layout settling), so the fit repeats until
  // the room it was made for is the room that is left, at most FIT_PASSES times.
  function fitBoard () {
    isZoomed = false
    croppedCells = engine.cropBlankRing()
    drawCoordinates()
    for (let pass = 0; pass < FIT_PASSES; pass++) {
      const room = bodyRoom()
      const w = room.w - BOARD_FRAME_PX - coordinatesRoom()
      const h = room.h - BOARD_FRAME_PX - coordinatesRoom()
      if (w < MIN_FIT_BOX_PX || h < MIN_FIT_BOX_PX) {
        return
      }
      cellPx = engine.fitBoard(w, h)
      const after = bodyRoom()
      if (after.w === room.w && after.h === room.h) {
        break
      }
    }
    showZoomLimits()
    drawCoordinates()
  }

  // Scrolls the body so the cursor's cell is in view: only when it is not, or always (centred) with `centre`.
  function showCursor (centre) {
    const focus = engine.getFocusRect()
    if (!focus) {
      return
    }
    const visible = visibleBox(body)
    const isInside = focus.left >= visible.left && focus.right <= visible.right && focus.top >= visible.top && focus.bottom <= visible.bottom
    if (isInside && !centre) {
      return
    }
    body.scrollLeft += (focus.left + focus.right - visible.left - visible.right) / 2
    body.scrollTop += (focus.top + focus.bottom - visible.top - visible.bottom) / 2
  }

  // Follows the cursor when it moves to a cell the card does not show.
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

  // Puts the board in the Board card's `body` and lays the coordinates layer over it.
  function mount (boardBody) {
    body = boardBody
    engine.mount(body)
    engine.setCropWanted(isCropWanted())
    boardBox = body.firstElementChild
    coordinatesLayer = el('div', { class: 'ui-grid-coordinates', 'aria-hidden': 'true' })
    boardBox.append(coordinatesLayer)
    boardBox.parentElement.addEventListener('scroll', () => {
      stickCoordinates()
      markHoveredLabels()
    })
    boardBox.addEventListener('pointermove', (event) => {
      if (event.pointerType === 'mouse') {
        // A press whose release never reached the board (a context menu that opened on the press) is over once a move reports no button down.
        if (event.buttons === 0) {
          isMouseHeld = false
        }
        hoverPoint = { x: event.clientX, y: event.clientY }
        markHoveredLabels()
      }
    })
    boardBox.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse') {
        isMouseHeld = true
        markHoveredLabels()
      }
    })
    const release = (event) => {
      if (event.pointerType === 'mouse') {
        isMouseHeld = false
        markHoveredLabels()
      }
    }
    boardBox.addEventListener('pointerup', release)
    boardBox.addEventListener('pointercancel', release)
    boardBox.addEventListener('pointerleave', () => {
      isMouseHeld = false
      hoverPoint = null
      markHoveredLabels()
    })
  }

  function watch (zoom, card) {
    zoomButtons = zoom
    zoom.out.addEventListener('click', () => zoomBoard(-1))
    zoom.in.addEventListener('click', () => zoomBoard(1))
    zoom.fit.addEventListener('click', fitBoard)
    cursorCell = engine.getFocusRect()?.cell ?? null
    // A change can make a ring blank or not (a solver's entry in it, an undo), which crops the board or grows it back: a refit, unless the solver zoomed.
    engine.on('change', () => {
      followCursor()
      const depth = engine.cropBlankRing()
      const isChanged = depth !== croppedCells
      croppedCells = depth
      if (isChanged && !isZoomed) {
        fitBoard()
      } else {
        drawCoordinates()
      }
    })
    // Fires once on observe, which is the first fit, and again whenever the card changes size: a refit, unless the solver
    // zoomed, which only Fit or a layout reset drops. The card is watched, not its body, since a scrollbar appearing
    // narrows the body and would undo the zoom at once.
    new ResizeObserver(() => {
      if (!isZoomed) {
        fitBoard()
      } else {
        drawCoordinates()
      }
    }).observe(card)
  }

  window.boardView = {
    mount,
    watch,
    fitBoard,
    bodyRoom,
    // The cell size of a board the solver zoomed, else null.
    zoomedCellPx: () => (isZoomed ? cellPx : null),
    zoomBoardTo,
    forgetZoom: () => { isZoomed = false },
    areCoordinatesWanted,
    setCoordinatesWanted,
    isCropWanted,
    setCropWanted,
    isGridNumberedOnly,
    setGridNumberedOnly,
    areFarLabelsWanted,
    setFarLabelsWanted,
    isHoverBandWanted,
    setHoverBandWanted
  }
})()
