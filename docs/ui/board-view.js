// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, readStored, storeFlag, visibleBox, clamp } = window.uiKit

  // Below this a card body is a layout in progress, not a box to fit the board to.
  const MIN_FIT_BOX_PX = 40
  const FIT_PASSES = 3
  // The board's container is 1 px wider than its canvas on every side, and it is the container that scrolls the card.
  const BOARD_FRAME_PX = 2
  const ZOOM_STEP_PX = 4
  // The eight display options, by name. Each keeps the key and value it was first saved as, so a setting made then holds
  // (two keys no longer say what they are). Some save their off state, so an unset key is on.
  const OPTIONS = {
    coordinates: { key: 'chinstrap-solve-grid-numbers-v1', stored: '1', storedIsOn: true, redo: 'refit' },
    crop: { key: 'chinstrap-solve-crop-blank-border-off-v1', stored: '1', storedIsOn: false, redo: 'crop' },
    innerGridOnly: { key: 'chinstrap-solve-number-grid-only-v1', stored: 'all', storedIsOn: false, redo: 'refit' },
    // v2: v1 saved `off` and read absent as on. Now absent is off, so a v1 `off` still reads as off, and the migration below carries an on over.
    farLabels: { key: 'chinstrap-solve-labels-all-sides-v2', stored: '1', storedIsOn: true, redo: 'refit' },
    selectionBand: { key: 'chinstrap-solve-hover-band-v1', stored: 'off', storedIsOn: false, redo: 'bands' },
    coordinatesBold: { key: 'chinstrap-solve-coordinates-bold-v1', stored: '1', storedIsOn: true, redo: 'look' },
    cornerName: { key: 'chinstrap-solve-coordinates-corner-name-v1', stored: '1', storedIsOn: true, redo: 'refit' },
    letters: { key: 'chinstrap-solve-coordinates-letters-v1', stored: '1', storedIsOn: true, redo: 'refit' }
  }
  // The coordinate labels' look, each under its own key and absent at its default.
  const LABELS_V1_KEY = 'chinstrap-solve-labels-all-sides-v1'
  // A label's font size in px at text scale 1; desk.css multiplies it by the page's text scale.
  const SIZE_CHOICES = Array.from({ length: 17 }, (_, i) => 8 + i)
  const SIZE_HINT = 'Label size at normal page size'
  // The size as first saved, in percent of a 19px label.
  const SIZE_PERCENT_KEY = 'chinstrap-solve-coordinates-size-v1'
  const SIZE_PERCENT_BASE_PX = 19
  const SIZE_PERCENT_CHOICES = Array.from({ length: 21 }, (_, i) => 20 + i * 5)
  const SIZE_CONVERTED_KEY = 'chinstrap-solve-coordinates-size-converted-v1'
  // Saved ink: a #rrggbb colour (both themes), this (the colour the labels had before the look was adjustable, which follows the theme), or nothing (the quiet default).
  const PAGE_TEXT_INK = 'page-text'
  const QUIET_INK = { light: '#8a8a8a', dark: '#f3f4f6' }
  const TEXT_INK = { light: '#111827', dark: '#f3f4f6' }
  const isColour = (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
  const LOOK = {
    size: { key: 'chinstrap-solve-coordinates-size-v2', fallback: 11, isValid: (v) => SIZE_CHOICES.includes(v), what: 'a label size in px' },
    ink: { key: 'chinstrap-solve-coordinates-ink-v1', fallback: null, isValid: (v) => isColour(v) || v === PAGE_TEXT_INK, what: `a #rrggbb colour or "${PAGE_TEXT_INK}"` },
    band: { key: 'chinstrap-solve-coordinates-band-v1', fallback: null, isValid: isColour, what: 'a #rrggbb colour', unsetName: 'default', pickerStart: '#ffffff' },
    highlight: { key: 'chinstrap-solve-coordinates-highlight-v1', fallback: null, isValid: isColour, what: 'a #rrggbb colour', unsetName: 'band tint', pickerStart: '#e5e7eb' }
  }
  // A colour control's words for an unset ink; the band's and highlight's are `unsetName` above. Their `pickerStart` is the #rrggbb a colour picker
  // shows while they are unset: desk.css's default (the white board fill, the translucent selection tint) as near as a #rrggbb comes, not what is drawn.
  const INK_UNSET_NAME = 'default'
  // Sent on the window when an option changes, so other controls that show it (the top bar's coordinates button) follow it.
  const OPTION_EVENT = 'ui-board-option'
  // What a browser that turned the coordinates on before the look was adjustable saw: the 19px bold labels on all four sides.
  const MIGRATED_KEY = 'chinstrap-solve-coordinates-look-migrated-v1'
  const LEGACY_LOOK = { size: SIZE_PERCENT_BASE_PX, ink: PAGE_TEXT_INK, band: '#e4e1d8' }
  // How bright the dark theme draws the board, in percent of its own colours (desk.css).
  const BRIGHTNESS_KEY = 'chinstrap-solve-board-brightness-v1'
  const BRIGHTNESS_CHOICES = [100, 92, 84, 76]
  const DEFAULT_BRIGHTNESS = 92
  const FULL_BRIGHTNESS = 100
  // The pick of row 1, column 1, per puzzle: `{ row, col }`, the picked cell's own row and column counted from 0 in the uncropped grid.
  // The index lists the puzzles that have one, the newest last.
  const PICK_KEY_PREFIX = 'chinstrap-solve-coordinates-pick-v1-'
  const PICK_INDEX_KEY = 'chinstrap-solve-coordinates-pick-index-v1'
  const PICK_KEPT = 50
  // The labelled range, per puzzle: `{ row1, col1, row2, col2 }`, the two corner cells' own rows and columns counted as the pick's are, the first no later than the last.
  const RANGE_KEY_PREFIX = 'chinstrap-solve-coordinates-range-v1-'
  const RANGE_INDEX_KEY = 'chinstrap-solve-coordinates-range-index-v1'
  const PICK_PROMPTS = {
    origin: 'Click a cell for row 1, column 1 · Esc',
    first: 'Click the first labelled cell · Esc',
    last: 'Click the last labelled cell · Esc'
  }
  // Read now, since the Setter page takes the link out of its address once it has loaded it.
  const linkOrigin = window.penpaLink.originOf(location.search + location.hash)
  // How far a label's centre may lie from its row or column's, which both come from the same cell centres.
  const LABEL_MATCH_PX = 1

  let body = null
  // The pick mode's instruction, in the Board card's header.
  let pickLine = null

  // Once: a size saved in percent becomes the same size in px. The marker, not the new key, records it, as a size back at its default has no key.
  function convertPercentSize () {
    if (localStorage.getItem(SIZE_CONVERTED_KEY) !== null) {
      return
    }
    const percent = readStored(SIZE_PERCENT_KEY, (v) => SIZE_PERCENT_CHOICES.includes(v), null, 'a label size in percent')
    if (percent !== null) {
      const px = clamp(Math.round(percent * SIZE_PERCENT_BASE_PX / 100), SIZE_CHOICES[0], SIZE_CHOICES.at(-1))
      localStorage.setItem(LOOK.size.key, JSON.stringify(px))
    }
    localStorage.setItem(SIZE_CONVERTED_KEY, '1')
  }
  convertPercentSize()

  // Once, on the first load of this version: a browser that had the coordinates on keeps the look it had, as its own choice.
  function migrateLook () {
    if (localStorage.getItem(MIGRATED_KEY) !== null) {
      return
    }
    if (localStorage.getItem(OPTIONS.coordinates.key) !== null) {
      for (const name of Object.keys(LEGACY_LOOK)) {
        localStorage.setItem(LOOK[name].key, JSON.stringify(LEGACY_LOOK[name]))
      }
      localStorage.setItem(OPTIONS.coordinatesBold.key, OPTIONS.coordinatesBold.stored)
      if (localStorage.getItem(LABELS_V1_KEY) !== 'off') {
        localStorage.setItem(OPTIONS.farLabels.key, OPTIONS.farLabels.stored)
      }
    }
    localStorage.setItem(MIGRATED_KEY, '1')
  }
  migrateLook()

  function getLook (name) {
    const { key, fallback, isValid, what } = LOOK[name]
    return readStored(key, isValid, fallback, what)
  }

  // The label colour in force in `theme`: the saved colour, the theme's page text colour, or the quiet default.
  function inkColour (theme) {
    const ink = getLook('ink')
    return ink === null ? QUIET_INK[theme] : ink === PAGE_TEXT_INK ? TEXT_INK[theme] : ink
  }

  const pageTheme = () => (document.querySelector('.ui-root').classList.contains('ui-dark') ? 'dark' : 'light')

  // The #rrggbb a colour picker shows for the look `name`: the ink in force on the page's theme, else the saved colour or its picker start.
  const pickerColour = (name) => (name === 'ink' ? inkColour(pageTheme()) : getLook(name) ?? LOOK[name].pickerStart)

  // What a colour control calls the state of the look `name`: unset, the page's text colour, or the saved colour.
  function lookStateName (name) {
    const value = getLook(name)
    return value === null ? (name === 'ink' ? INK_UNSET_NAME : LOOK[name].unsetName) : value === PAGE_TEXT_INK ? 'page text colour' : value
  }

  // A size the size slider is dragging through, drawn but not yet saved.
  let sizePreview = null

  // On the card's body, as the brightness is. An unset band or highlight colour leaves desk.css's own.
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

  // A value at its default is not saved. The gutter follows the size, so a size change refits the board.
  function setLook (name, value) {
    const { key, fallback } = LOOK[name]
    if (name === 'size') {
      sizePreview = null
    }
    storeFlag(key, JSON.stringify(value), value !== fallback)
    showLook()
    if (name === 'size') {
      redrawAndRefit()
    }
  }

  // Draws the labels at `px` and refits, without saving it: the slider's step, until its release saves.
  function previewSize (px) {
    sizePreview = px
    showLook()
    redrawAndRefit()
  }

  const resetLook = (name) => setLook(name, LOOK[name].fallback)

  let cellPx = null
  // True from the solver's first - or + until Fit (or a layout reset) refits the board.
  let isZoomed = false
  let zoomButtons = null
  // The cursor's cell as the last change saw it (read when the desk opens, so the starting cell is not a move), and
  // whether it has moved since (until it has, the cursor is Penpa+'s starting cell, not a place the solver chose).
  let cursorCell = null
  let hasCursorMoved = false
  let isKeyboardInput = false

  let boardBox = null
  let coordinatesLayer = null
  let drawnLabels = []
  // The plain grounds behind the labels of the edges that have them, shown while those labels are slid over the board.
  let gutterBands = []
  let hasSquareLabels = false
  let markedLabels = []
  let bandPitch = 0
  let slides = { x: 0, y: 0, endX: 0, endY: 0 }
  // The crop depth the board was last fitted at, so a change that moves it refits.
  let fittedCells = 0

  // Whether the option is on: an option that saves its on state is off until it is saved, the others are on until their off is.
  function isWanted (name) {
    const { key, stored, storedIsOn } = OPTIONS[name]
    return (localStorage.getItem(key) === stored) === storedIsOn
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

  // Every row and column the board shows, counted from the pick: the ones before it read 0, -1 and so on. `cropped` is how many
  // rows and columns the crop hides before the first one shown.
  // With Letters on and a label below 0 on an axis, every label before 1 on it, 0 included, is a letter, the lowest being A (a ring of -1 and 0 reads A, B);
  // a lone 0 stays 0. An axis is decided over every label it has, before the labelled range cuts any.
  function pickedLabels (axes, pick, cropped) {
    const letters = isWanted('letters')
    const count = (ats, from) => {
      const numbers = ats.map((at, i) => cropped + i - from + 1)
      const lowest = Math.min(...numbers)
      return ats.map((at, i) => ({ at, text: letters && lowest < 0 && numbers[i] <= 0 ? bandName(numbers[i] - lowest) : numbers[i], band: false }))
    }
    return { columns: count(axes.columns, pick.col), rows: count(axes.rows, pick.row) }
  }

  // Puts one label per column and row in the gutter outside the board, which is the cropped board when a blank ring has been cropped (a scrolled board slides them over its cells, see stickCoordinates): numbers on a square-cell grid, numbers down and letters across on a grid of horizontal rows, bands on any other.
  function drawCoordinates () {
    const wanted = isWanted('coordinates')
    boardBox.classList.toggle('ui-coordinates-on', wanted)
    boardBox.classList.toggle('ui-coordinates-four-sides', wanted && isWanted('farLabels'))
    showPickLine()
    coordinatesLayer.replaceChildren()
    hasSquareLabels = false
    drawnLabels = []
    gutterBands = []
    if (!wanted) {
      endPick()
      return
    }
    const read = () => {
      const pick = shownPick()
      const axes = engine.getGridAxes({ framedOnly: !pick && isWanted('innerGridOnly') })
      const rows = axes ? null : engine.getGridRows()
      const labels = axes ? (pick ? pickedLabels(axes, pick, engine.getState().croppedCells) : numberLabels(axes)) : rows ? rowLabels(rows, engine.getGridArea()) : bandLabels(engine.getGridArea())
      // The labelled range cuts labels, not the gutter: the bands are laid out from every label the grid has. The range is the saved one through
      // both presses of Pick range too, so the labels change once, when the second press saves.
      return { axes, rows, labels, drawn: axes ? withinRange(labels, savedRangeInGrid()) : labels }
    }
    let { axes, rows, labels, drawn } = read()
    const widest = axes && isWanted('cornerName') ? widestCellName(drawn) : null
    // A pick's preview relabels under the pointer, where a gutter that moved would pull the cells from under it, so the gutter waits for the press.
    // The labels' places are the cells' places on screen, which a gutter of another width moves.
    if (!isPicking && showCornerRoom(widest)) {
      ({ axes, rows, labels, drawn } = read())
    }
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
    stickCoordinates()
    markSelectedLabels()
    showCornerName(widest)
  }

  // The two lines of the corner name of the cells the board marks, in the labels' own numbers: `r3c5` for one cell, the count over `cells` for more, and nothing
  // for none. A cell outside the labelled range has no label and is left out.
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

  // The smallest size a corner name is drawn at, before the text scale. The gutter widens to hold the board's widest one-cell name at it.
  const CORNER_NAME_MIN_PX = 10
  // Room left in the corner square for what text measuring rounds off.
  const CORNER_NAME_SLACK_PX = 1
  const cornerNameMinPx = () => CORNER_NAME_MIN_PX * parseFloat(getComputedStyle(body).getPropertyValue('--ui-text-scale'))

  // Each text's width in the corner name's type, at a size in px.
  function cornerTextWidths (texts, size) {
    const lines = texts.map((text) => el('span', {}, [text]))
    const probe = el('span', { class: 'ui-grid-corner-name', style: `font-size:${size}px` }, lines)
    coordinatesLayer.append(probe)
    const widths = lines.map((line) => line.getBoundingClientRect().width)
    probe.remove()
    return widths
  }

  // The longest name any one cell of this board has, which the size and the gutter are fitted to, so neither changes with the selection.
  function widestCellName (labels) {
    const widest = (texts) => {
      const widths = cornerTextWidths(texts, CORNER_NAME_MIN_PX)
      return texts[widths.indexOf(Math.max(...widths))] ?? ''
    }
    return `r${widest(labels.rows.map((l) => String(l.text)))}c${widest(labels.columns.map((l) => String(l.text)))}`
  }

  // Sets the least width the gutter has for the corner name, none without a name, and says whether the gutter changed.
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

  function showCornerName (widest) {
    const marked = widest === null ? null : engine.getMarkedAxes()
    if (!marked) {
      return
    }
    const gutter = coordinatesGutter()
    const [name, unit] = cornerNameOf(marked.cells, coordinatesLayer.getBoundingClientRect())
    const node = el('span', { class: 'ui-grid-corner-name', style: `width:${gutter}px;height:${gutter}px` }, [el('span', {}, [name]), el('span', { class: 'ui-grid-corner-unit' }, [unit])])
    coordinatesLayer.append(node)
    // desk.css gives 62% of the label size.
    const size = parseFloat(getComputedStyle(node).fontSize)
    const [width] = cornerTextWidths([widest], size)
    node.style.fontSize = `${Math.min(Math.max(cornerNameMinPx(), size), (size * (gutter - CORNER_NAME_SLACK_PX)) / width)}px`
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

  // How near two neighbouring labels' ink may come, as a share of the font size, before a faint divider is drawn between them.
  const DIVIDER_CROWD = 0.25

  // Draws a hairline at every boundary between two neighbouring labels, on both axes and every side drawn, when the labels of either axis crowd: crowding is
  // decided once per board, so a board with one crowded axis is divided on both. Behind the labels, so the selection band paints over them.
  // The boundary is halfway between the two labels' centres, which are the cell centres, so it lies on the grid's own cell boundary.
  // Each axis is judged from its start side's labels, which the far side repeats.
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

  // A corner of a banded edge belongs to neither edge's labels: one left there would lie on the other edge's label, or
  // alone in the band beside nothing it names. So a label whose box reaches into the gutter of an edge across it is hidden
  // when either of the two edges is slid.
  function hideCorneredLabels (box) {
    const gutter = coordinatesGutter()
    // Each labelled edge's gutter along the axis it crosses, in viewport px: slid, or at rest on the layer's own edge.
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

  // --- The pick of row 1, column 1 ---

  let isPicking = false
  // The cell the pointer is over in pick mode, as a pick, or null off the grid.
  let pointed = null
  // Whether pick mode is for the labelled range (two presses) and not for row 1, column 1 (one), and the range's first corner once pressed.
  let isPickingRange = false
  let rangeFirst = null

  const isWholeNumber = (v) => Number.isInteger(v) && v >= 0
  const isPickShape = (v) => v !== null && typeof v === 'object' && isWholeNumber(v.row) && isWholeNumber(v.col)
  const isRangeShape = (v) => v !== null && typeof v === 'object' && [v.row1, v.col1, v.row2, v.col2].every(isWholeNumber) && v.row1 <= v.row2 && v.col1 <= v.col2

  // A setting kept per puzzle in this browser under `prefix` + the puzzle's id, with an index (`indexKey`) of the newest PICK_KEPT puzzles that have one.
  function perPuzzle (prefix, indexKey, isShape, what) {
    let saved = null
    let isRead = false
    const key = () => prefix + engine.getOriginalPuzzleId()
    const index = () => readStored(indexKey, (v) => Array.isArray(v) && v.every((id) => typeof id === 'string'), [], 'a list of puzzle ids')
    // The puzzle's id goes to the newest end of the index, and the oldest puzzles past the kept number lose their value.
    function touch () {
      const id = engine.getOriginalPuzzleId()
      const ids = [...index().filter((other) => other !== id), id]
      for (const old of ids.splice(0, Math.max(0, ids.length - PICK_KEPT))) {
        localStorage.removeItem(prefix + old)
      }
      localStorage.setItem(indexKey, JSON.stringify(ids))
    }
    // The value last warned about, so a value outside the grid warns once.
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

  // How many rows and columns the grid has, the cropped ones included, from the axes of the whole grid.
  function gridSize () {
    const axes = engine.getGridAxes()
    const hidden = 2 * engine.getState().croppedCells
    return axes ? { rows: axes.rows.length + hidden, columns: axes.columns.length + hidden } : null
  }

  // The store's saved value, or none for one outside the grid the puzzle has now (which warns once).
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

  // The link's origin, or none off a square-cell grid or outside the grid. Never saved.
  function linkOriginInGrid () {
    const size = linkOrigin ? gridSize() : null
    return size && linkOrigin.row < size.rows && linkOrigin.col < size.columns ? linkOrigin : null
  }

  // Row 1, column 1 as this puzzle has it: the solver's saved pick, else the open link's.
  const originInForce = () => savedPickInGrid() ?? linkOriginInGrid()

  const withOrigin = (link) => window.penpaLink.withOrigin(link, originInForce())

  // The pick the labels count from: the cell the pointer is over in pick mode, else the one in force. The range's pick mode leaves the count alone.
  const shownPick = () => (isPicking && !isPickingRange && pointed) || originInForce()

  const rangeBetween = (a, b) => ({ row1: Math.min(a.row, b.row), col1: Math.min(a.col, b.col), row2: Math.max(a.row, b.row), col2: Math.max(a.col, b.col) })

  // The labels of the rows and columns inside the range, numbered as they were: a cut label leaves the others where they are.
  function withinRange (labels, range) {
    if (!range) {
      return labels
    }
    const full = engine.getGridAxes()
    const cropped = engine.getState().croppedCells
    // A label's `at` is the viewport px of its row or column, as the whole grid's axes give them (the inner-grid axes are a subset of those).
    const keep = (list, ats, from, to) => list.filter(({ at }) => {
      const i = ats.findIndex((v) => Math.abs(v - at) <= LABEL_MATCH_PX)
      return i >= 0 && cropped + i >= from && cropped + i <= to
    })
    return { columns: keep(labels.columns, full.columns, range.col1, range.col2), rows: keep(labels.rows, full.rows, range.row1, range.row2) }
  }

  // The cell at a viewport point as a pick, or null for a point off the board's visible cells: outside the Board card's body (the header, the
  // top bar, another card, where a zoomed board's hidden cells lie), or on its margin, a label or a band.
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

  // The prompt sits in the Board card's header, between its title and its buttons, so it covers nothing of the board or its labels.
  function showPickLine () {
    pickLine.hidden = !isPicking
    pickLine.textContent = isPicking ? pickPrompt() : ''
  }

  // The fill: the pointed cell, or in the range's pick mode the rectangle from the first press to the pointer.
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

  // The press that picks, and the mouse events and click it would otherwise bring, never reach Penpa+. The click is dropped only
  // until the press's release is handled, so a click a key makes later is left alone.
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
      // The range's first press: its cell stays filled, and the next press ends the mode.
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

  // Forgets this puzzle's pick: label 1 goes back to the open link's origin if any, else to where "Number the inner grid only" puts it.
  function resetPick () {
    originStore.forget()
    redrawAndRefit()
  }

  function setRange (range) {
    rangeStore.set(range)
    redrawAndRefit()
  }

  // Forgets this puzzle's labelled range, and only it: every row and column is labelled again.
  function resetRange () {
    rangeStore.forget()
    redrawAndRefit()
  }

  // Draws the labels again and refits the board to their gutter (its width follows the size and the widest label), unless the solver zoomed.
  function redrawAndRefit () {
    drawCoordinates()
    if (!isZoomed) {
      fitBoard()
    }
  }

  // Why the picks and their Resets are unavailable now, or null when they are available.
  function pickRefusal () {
    if (!isWanted('coordinates')) {
      return 'Turn the board coordinates on to pick.'
    }
    return engine.hasSquareCells() ? null : 'Picking needs a grid of square cells.'
  }

  const canPick = () => pickRefusal() === null

  function storeAndRefit (key, value, on) {
    storeFlag(key, value, on)
    redrawAndRefit()
  }

  function setWanted (name, wanted) {
    const { key, stored, storedIsOn, redo } = OPTIONS[name]
    if (redo === 'crop') {
      // A zoomed board is not refitted (storeAndRefit), but it is cropped or grown back at its size.
      engine.setCropWanted(wanted)
    }
    if (redo === 'bands') {
      storeFlag(key, stored, wanted === storedIsOn)
      markSelectedLabels()
    } else if (redo === 'look') {
      storeFlag(key, stored, wanted === storedIsOn)
      showLook()
    } else {
      storeAndRefit(key, stored, wanted === storedIsOn)
    }
    window.dispatchEvent(new Event(OPTION_EVENT))
  }

  const getBrightness = () => readStored(BRIGHTNESS_KEY, (value) => BRIGHTNESS_CHOICES.includes(value), DEFAULT_BRIGHTNESS, 'a board brightness')

  // On the card's body, whose attributes Penpa+ never writes. At full brightness the class is off, so the board has no filter.
  function showBrightness (percent) {
    body.classList.toggle('ui-board-dimmed', percent !== FULL_BRIGHTNESS)
    body.style.setProperty('--ui-board-brightness', `${percent}%`)
  }

  function setBrightness (percent) {
    localStorage.setItem(BRIGHTNESS_KEY, JSON.stringify(percent))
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

  // Redrawing the board can change the room it has (a scrollbar going, the layout settling), so the fit repeats until
  // the room it was made for is the room that is left, at most FIT_PASSES times.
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

  // The card's visible area less the gutter on each edge a band can cover.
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
    // A pointer is on a cell it can see, so only a key's move keeps the cell out from under a band: a press on the showing part
    // of a cell, or a drag over a band, would else jump the board.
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

  // A gutter band takes the pointer, so a press on it never reaches the cell under it. While a button that went down on the
  // board is held it lets the pointer through, or Penpa+ would end the drag as the pointer left its canvas.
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

  function mount (boardBody) {
    body = boardBody
    showBrightness(getBrightness())
    showLook()
    engine.mount(body)
    engine.setCropWanted(isWanted('crop'))
    boardBox = body.firstElementChild
    coordinatesLayer = el('div', { class: 'ui-grid-coordinates', 'aria-hidden': 'true' })
    boardBox.append(coordinatesLayer)
    pickLine = el('span', { class: 'ui-pick-line', role: 'status', hidden: '' })
    body.previousElementSibling.querySelector('h2').after(pickLine)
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
    // A change can make a ring blank or not (a solver's entry in it, an undo), which crops the board or grows it back: a refit, unless the solver zoomed.
    engine.on('change', () => {
      followCursor()
      if (engine.getState().croppedCells !== fittedCells && !isZoomed) {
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
