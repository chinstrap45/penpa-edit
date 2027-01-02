// The Bridge's topic file for the board's size: cropping and fitting, rows and columns, presses on it, and the puzzle id a resize moves.
/* global engineParts, CELL_SIZE_MAX, fingerOnBoard, tapOnBoard */
(function () {
  'use strict'

  const {
    engine, addToEngine, withFields, boardCanvas, isSelectingTool, selectsManyCells, queueChange, setterPage, requirePositiveNumber,
    squarePointReach
  } = engineParts

  // UserSettings.displaysize clamps to 12-CELL_SIZE_MAX with a popup (settings.js). The solve page draws up to `max`; a size over
  // CELL_SIZE_MAX is written past the setter.
  const CELL_SIZE_RANGE = Object.freeze({ min: 12, max: 240 })

  // Penpa+'s square-cell grids keep this many unused cells (`pu.point` ids) round the board on each side.
  const PENPA_MARGIN_CELLS = 2
  // The grid types whose cells lie in horizontal rows, one number per row. Chris's list: any other type keeps map-style bands.
  const ROW_NUMBERED_GRIDS = Object.freeze(['hex', 'tri', 'pyramid', 'truncated_square'])
  const ROW_TOLERANCE_PX = 0.5
  // A canvas pixel fainter or lighter than this is the board's paper.
  const INK_ALPHA = 20
  const PAPER_LEVEL = 235

  const FIT_TOLERANCE_PX = 0.5
  // A ring's depth is measured in px; a fraction of a cell this small is rounding.
  const CROP_CELL_SLACK = 0.01
  // A point on the frame line sits exactly half a cell past a ring cell's centre; this keeps it clickable against rounding.
  const FRAME_LINE_SLACK_PX = 1

  // The [column, row] (as `pu.point[...].index`) of every cell point `id` touches: itself for a cell or a mark in it, two for an
  // edge, four for a corner. Each kind of point is placed from its cell's bottom right, as class_square.js's `create_point` does.
  function cellsTouching (id) {
    const point = pu.point[id]
    if (!point || !point.index) {
      return []
    }
    const [column, row] = point.index
    const reach = { 1: [[0, 0], [1, 0], [0, 1], [1, 1]], 2: [[0, 0], [0, 1]], 3: [[0, 0], [1, 0]] }[point.type] || [[0, 0]]
    return reach.map(([across, down]) => [column + across, row + down]).filter(([c, r]) => c < pu.nx0 && r < pu.ny0)
  }

  // The box, in canvas px, round the thick frame edges Penpa+ draws (`pu.frame` value 2, not deleted), or null when there are none.
  function thickFrameBox () {
    const ends = Object.keys(pu.frame).filter((edge) => pu.frame[edge] === 2 && !pu.pu_q.deletelineE[edge]).flatMap((edge) => edge.split(',').map((id) => pu.point[id]))
    if (ends.length === 0) {
      return null
    }
    const xs = ends.map((p) => p.x)
    const ys = ends.map((p) => p.y)
    return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }
  }

  const unionOf = (boxes) => ({
    left: Math.min(...boxes.map((box) => box.left)),
    top: Math.min(...boxes.map((box) => box.top)),
    right: Math.max(...boxes.map((box) => box.right)),
    bottom: Math.max(...boxes.map((box) => box.bottom))
  })

  function cellBox (id) {
    const corners = pu.point[id].surround.map((s) => pu.point[s])
    const xs = corners.map((p) => p.x)
    const ys = corners.map((p) => p.y)
    return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) }
  }

  // Penpa+ hit-tests a click as `e.pageX - canvas.offsetLeft` (main_pointer.js), right only while the canvas's offsetParent is
  // the page, so these give the real page position. Penpa+ also assumes 1 CSS px = 1 canvas px, so the board is never scaled
  // by CSS; setCellSize resizes it.
  function fixPointerOffset (canvas) {
    Object.defineProperty(canvas, 'offsetLeft', {
      configurable: true,
      get: () => canvas.getBoundingClientRect().left + window.scrollX
    })
    Object.defineProperty(canvas, 'offsetTop', {
      configurable: true,
      get: () => canvas.getBoundingClientRect().top + window.scrollY
    })
  }

  const NOT_SQUARE = 'Only a grid of square cells can change size.'

  // A resize moves the puzzle id, so this browser keeps, for each id a resize made, the id the puzzle had before it. Always
  // the first id: a second resize maps its new id to the same original.
  const ORIGINAL_IDS_KEY = 'chinstrap-original-puzzle-ids-v1'

  function readOriginalIds () {
    try {
      return JSON.parse(localStorage.getItem(ORIGINAL_IDS_KEY)) ?? {}
    } catch (e) {
      // Only the link between a resized puzzle and its saved state is lost, and the next resize writes a fresh map.
      console.warn(`${ORIGINAL_IDS_KEY} is unreadable (${e.message}); resized puzzles are kept under their new ids.`)
      return {}
    }
  }

  // The resize has happened whatever this does, so a store that refuses the write is reported, not thrown.
  function rememberOriginalPuzzleId (original) {
    const now = engine.getPuzzleId()
    if (now === original) {
      return
    }
    try {
      localStorage.setItem(ORIGINAL_IDS_KEY, JSON.stringify({ ...readOriginalIds(), [now]: original }))
    } catch (e) {
      console.error(`Add or remove rows and columns: could not remember the original puzzle id (${e.message}); the pins, settings and layout kept for this puzzle are not found for the resized one.`)
    }
  }

  // The sides `changeSize` takes, as the board is drawn. `penpa` is the side of Penpa+'s unturned board at each
  // `get_orientation` value (0 to 3): main.js's table for its Change Size buttons (`rt_addtop` and the rest).
  const SIZE_SIDES = Object.freeze({
    top: { line: 'row', axis: 'y', outward: -1, penpa: ['b', 'l', 't', 'r'] },
    bottom: { line: 'row', axis: 'y', outward: 1, penpa: ['t', 'r', 'b', 'l'] },
    left: { line: 'column', axis: 'x', outward: -1, penpa: ['r', 'b', 'l', 't'] },
    right: { line: 'column', axis: 'x', outward: 1, penpa: ['l', 't', 'r', 'b'] }
  })
  // Penpa+'s unturned sides: the method that resizes each, its index in `pu.space`, and the count of lines across it.
  const PENPA_SIDES = Object.freeze({
    t: { resize: 'resize_top', space: 0, count: 'ny' },
    b: { resize: 'resize_bottom', space: 1, count: 'ny' },
    l: { resize: 'resize_left', space: 2, count: 'nx' },
    r: { resize: 'resize_right', space: 3, count: 'nx' }
  })
  // As a share of the cell: a point nearer than this to the boundary between the outermost two lines of cells is on the
  // boundary, not the outermost line.
  const BOUNDARY_SLACK = 0.1
  // Canvas positions are compared to a hundredth of a pixel: a turned board puts cell centres at half pixels, give or take
  // a float's error.
  const POSITION_STEPS_PER_PX = 100

  const penpaSideOf = (side) => PENPA_SIDES[SIZE_SIDES[side].penpa[pu.get_orientation(side[0])]]

  const atPosition = (px) => Math.round(px * POSITION_STEPS_PER_PX) / POSITION_STEPS_PER_PX

  function * drawnCellIds () {
    for (let j = PENPA_MARGIN_CELLS; j < pu.ny0 - PENPA_MARGIN_CELLS; j++) {
      for (let i = PENPA_MARGIN_CELLS; i < pu.nx0 - PENPA_MARGIN_CELLS; i++) {
        yield i + j * pu.nx0
      }
    }
  }

  // The centres of the drawn cells' columns (`xs`) and rows (`ys`), in canvas px, ascending; blank rows and columns included.
  // Penpa+ draws the cells `i + j * nx0` inside PENPA_MARGIN_CELLS on each side, turned and flipped in place.
  function drawnLines () {
    const xs = new Set()
    const ys = new Set()
    for (const id of drawnCellIds()) {
      xs.add(atPosition(pu.point[id].x))
      ys.add(atPosition(pu.point[id].y))
    }
    const ascending = (set) => [...set].sort((a, b) => a - b)
    return { xs: ascending(xs), ys: ascending(ys) }
  }

  // Penpa+ keys an object feature of `pu.pu_q` or `pu.pu_a` by a point id or an "a,b" pair, and fills an array
  // feature with lists of point ids (a removed one leaves a hole), as its `translate_puzzle_elements` reads them.
  // Anything else throws, so content this cannot place never reads as an empty row.
  function pointsUsed (entries) {
    const ids = []
    Object.entries(entries).forEach(([name, feature]) => {
      if (name.startsWith('command_') || !feature) {
        return
      }
      if (Array.isArray(feature)) {
        feature.forEach((item) => {
          if (Array.isArray(item)) {
            ids.push(...item)
          } else if (item != null) {
            throw new Error(`engine: ${name} holds ${JSON.stringify(item)}, not a list of points`)
          }
        })
      } else {
        Object.keys(feature).forEach((key) => ids.push(...key.split(',')))
      }
    })
    return ids.map((id) => {
      if (!pu.point[Number(id)]) {
        throw new Error(`engine: an entry is on ${JSON.stringify(id)}, which is not a point of the board`)
      }
      return Number(id)
    })
  }

  const pointBox = (id) => ({ left: pu.point[id].x, right: pu.point[id].x, top: pu.point[id].y, bottom: pu.point[id].y })

  // How far in from the cells' outer edge, in canvas px, the blank ring on each side reaches: to the thick frame, or to an
  // entry of `layers` beyond it; 0 on a side with an outside-clue margin (`pu.space`). Hidden grid lines (`deletelineE`) are
  // not content: a setter hides a blank ring's lines.
  function blankRingInset (frame, layers) {
    const [spaceTop, spaceBottom, spaceLeft, spaceRight] = pu.space
    const { depth } = ringAround(frame, layers)
    return {
      left: spaceLeft > 0 ? 0 : Math.max(0, depth.left),
      top: spaceTop > 0 ? 0 : Math.max(0, depth.top),
      right: spaceRight > 0 ? 0 : Math.max(0, depth.right),
      bottom: spaceBottom > 0 ? 0 : Math.max(0, depth.bottom)
    }
  }

  // The first and last drawn cell's boxes, outside-clue margins and blank rings included.
  const cornerCells = () => [
    cellBox(PENPA_MARGIN_CELLS * pu.nx0 + PENPA_MARGIN_CELLS),
    cellBox((pu.ny0 - PENPA_MARGIN_CELLS) * pu.nx0 - PENPA_MARGIN_CELLS - 1)
  ]

  const cellOrPointBox = (id) => (pu.point[id].type === 0 ? cellBox(id) : pointBox(id))

  // A box in canvas px, in viewport px.
  function inViewport ({ left, top, right, bottom }) {
    const origin = boardCanvas().getBoundingClientRect()
    return { left: origin.left + left, top: origin.top + top, right: origin.left + right, bottom: origin.top + bottom }
  }

  // In canvas px: `box` round the thick frame and everything `layers` (`pu_q`, `pu_a`) draw beyond it, and `depth`, how far in from the grid's
  // edge it sits on each side.
  function ringAround (frame, layers) {
    const [first, last] = cornerCells()
    const held = layers.flatMap(({ deletelineE, ...entries }) => pointsUsed(entries)).map(cellOrPointBox)
    const box = unionOf([frame, ...held])
    return { box, depth: { left: box.left - first.left, top: box.top - first.top, right: last.right - box.right, bottom: last.bottom - box.bottom } }
  }

  const CROSS_STYLE = 98
  // How far the white ground of a solver's mark drawn over the page's labels reaches round its ink, and the turns it is stamped at.
  const MARK_GROUND_PX = 3
  const MARK_GROUND_STAMPS = 12
  // One sheet for every draw: a new one of the board's size each time would pile up.
  const markGround = document.createElement('canvas')

  // How far a point lies outside the thick frame, in canvas px; negative inside it.
  const beyondFrame = (frame, { x, y }) => Math.max(frame.left - x, x - frame.right, frame.top - y, y - frame.bottom)
  const isOnOrBeyondFrame = (frame, point) => beyondFrame(frame, point) >= -FRAME_LINE_SLACK_PX

  // The points of the givens' marks on or beyond the thick frame that take room there: a symbol, a number or an X on an edge, corner or
  // small-number point, which Penpa+ draws round it. Not a line, kept as an "a,b" pair, which lies along the frame, nor what is held in a
  // cell, nor an X on the frame itself, which the page shows over its labels (`drawFrameMarks`).
  function givenMarksOnFrame (frame) {
    const points = []
    for (const [name, feature] of Object.entries(pu.pu_q)) {
      if (!feature || name.startsWith('command_') || Array.isArray(feature)) {
        continue
      }
      for (const [key, value] of Object.entries(feature)) {
        if (key.includes(',')) {
          continue
        }
        const point = pu.point[key]
        const isCrossOnFrame = (name === 'line' || name === 'lineE') && value === CROSS_STYLE && beyondFrame(frame, point) <= FRAME_LINE_SLACK_PX
        if (point.type !== 0 && isOnOrBeyondFrame(frame, point) && !isCrossOnFrame) {
          points.push(point)
        }
      }
    }
    return points
  }

  // A canvas of the board's size, drawn on in the board's canvas px.
  function boardSizedContext (canvas, options) {
    canvas.width = pu.canvas.width
    canvas.height = pu.canvas.height
    const ctx = canvas.getContext('2d', options)
    ctx.scale(pu.resol, pu.resol)
    return ctx
  }

  // The thick frame a blank ring is measured round, or null on a grid that is not square or has none.
  const ringFrame = () => (pu.grid_is_square() ? thickFrameBox() : null)

  const cellWidth = () => {
    const cell = cellBox(PENPA_MARGIN_CELLS * pu.nx0 + PENPA_MARGIN_CELLS)
    return cell.right - cell.left
  }

  let isCropWanted = true
  let lastFit = null

  function blankRingDepth (layers) {
    if (!isCropWanted) {
      return 0
    }
    const frame = ringFrame()
    if (!frame) {
      return 0
    }
    const inset = blankRingInset(frame, layers)
    return Math.floor(Math.min(inset.left, inset.top, inset.right, inset.bottom) / cellWidth() + CROP_CELL_SLACK)
  }

  let croppedCells = 0
  let croppedPx = 0

  // How much of the blank half cell Penpa+ draws round a square grid stays in view, null for all of it; `trimmedPx` is what is hidden.
  let keptMarginPx = null
  let trimmedPx = 0
  // Between a grid point on the outer edge and the end of a trimmed margin.
  const POINT_AIR_PX = 8

  // Read off the givens alone, so nothing the solver draws moves the board.
  function hasGivenOnGridEdge (box) {
    const reaches = ({ x, y }) => x <= box.left || x >= box.right || y <= box.top || y >= box.bottom
    return [pu.pu_q.number, pu.pu_q.symbol].some((feature) => Object.keys(feature).some((id) => reaches(pu.point[id])))
  }

  function marginToTrim (canvas) {
    if (keptMarginPx === null || !pu.grid_is_square()) {
      return 0
    }
    const [first, last] = cornerCells()
    const box = {
      left: Math.min(first.left, last.left), top: Math.min(first.top, last.top), right: Math.max(first.right, last.right), bottom: Math.max(first.bottom, last.bottom)
    }
    if (hasGivenOnGridEdge(box)) {
      return 0
    }
    const { width, height } = canvas.getBoundingClientRect()
    const pointReach = squarePointReach()
    const kept = pointReach ? Math.max(keptMarginPx, pointReach + POINT_AIR_PX) : keptMarginPx
    // Whole pixels, so the canvas stays on the pixel grid.
    return Math.max(0, Math.floor(Math.min(box.left, box.top, width - box.right, height - box.bottom) - kept))
  }

  // Hides the blank ring and the trimmed margin: the canvas is moved and clipped inside the board's box and keeps its size and points, so a click still
  // finds its cell. Penpa+ resets the box whenever it resizes the canvas, so this runs again after each resize.
  function cropBlankRing () {
    const canvas = boardCanvas()
    const box = pu.obj
    croppedCells = blankRingDepth([pu.pu_q, pu.pu_a])
    // A grid that is not square has no cell to measure.
    croppedPx = croppedCells ? croppedCells * cellWidth() : 0
    trimmedPx = marginToTrim(canvas)
    const hiddenPx = croppedPx + trimmedPx
    const crop = `${hiddenPx}px`
    canvas.style.margin = hiddenPx ? `-${crop} 0 0 -${crop}` : ''
    canvas.style.clipPath = hiddenPx ? `inset(${crop})` : ''
    box.style.overflow = hiddenPx ? 'hidden' : ''
    const visible = visibleBoardSize(canvas)
    box.style.width = `${visible.width}px`
    box.style.height = `${visible.height}px`
  }

  function visibleBoardSize (canvas) {
    const r = canvas.getBoundingClientRect()
    const hiddenPx = croppedPx + trimmedPx
    return { width: r.width - 2 * hiddenPx, height: r.height - 2 * hiddenPx }
  }

  function isOnOutermostLine (id, side, drawn) {
    const { axis, outward } = SIZE_SIDES[side]
    const lines = axis === 'x' ? drawn.xs : drawn.ys
    const [outer, inner] = outward < 0 ? [lines[0], lines[1]] : [lines.at(-1), lines.at(-2)]
    const boundary = (outer + inner) / 2
    const slack = Math.abs(outer - inner) * BOUNDARY_SLACK
    return (pu.point[id][axis] - boundary) * outward > slack
  }

  function sizeChangeRefusal (side, change) {
    const { line } = SIZE_SIDES[side]
    const penpaSide = penpaSideOf(side)
    if (change > 0) {
      const max = pu.gridmax.square
      return pu[penpaSide.count] + 1 > max ? `The board has ${max} ${line}s, the most Penpa+ allows.` : null
    }
    if (pu.space[penpaSide.space] === 0) {
      return `The ${side} ${line} is part of the grid.`
    }
    const drawn = drawnLines()
    const holds = (entries) => pointsUsed(entries).some((id) => isOnOutermostLine(id, side, drawn))
    if (holds(pu.pu_q)) {
      return `The ${side} ${line} holds a given.`
    }
    if (holds(pu.pu_a)) {
      return `The ${side} ${line} holds an entry.`
    }
    return null
  }

  Object.assign(engineParts, {
    cropBlankRing,
    croppedCells: () => croppedCells,
    inViewport,
    unionOf,
    pointBox,
    cellOrPointBox,
    drawnCellIds,
    PENPA_MARGIN_CELLS,
    drawnLines,
    atPosition,
    penpaSideOf,
    boardSizedContext
  })

  addToEngine('board', {
    mount (container) {
      if (!(container instanceof HTMLElement)) {
        throw new TypeError('engine.mount: container must be an element')
      }
      const canvas = boardCanvas()
      container.appendChild(pu.obj)
      canvas.addEventListener('pointerdown', (event) => {
        // Penpa+ ignores the middle button, so it is no press.
        if (event.button !== 1 && pu.last_press !== null) {
          pu.last_press = null
          queueChange()
        }
      })
      fixPointerOffset(canvas)
      document.body.classList.add('engine-mounted')
    },

    // A finger that drags on the board, at places in the viewport: `pressBoard`, any number of `dragBoard`, then `releaseBoard`, or
    // `takeBackPress`, which leaves the board, the history and the selection as they were before the press. The layer drawn on, and
    // whether the press lands on a cell, an edge or a corner, are the open tool's. Returns false, pressing nothing, while the
    // solver's pause covers the board.
    pressBoard ({ x, y }) {
      boardCanvas()
      if (engine.getTimer().covered) {
        return false
      }
      fingerOnBoard('down_left', x + window.scrollX, y + window.scrollY)
      return true
    },

    // A finger lifted where it landed, by the Tap rule (GLOSSARY.md). Returns false, marking nothing, while the solver's pause covers
    // the board.
    tapBoard ({ x, y }) {
      boardCanvas()
      if (engine.getTimer().covered) {
        return false
      }
      tapOnBoard(x + window.scrollX, y + window.scrollY)
      return true
    },

    // The board is drawn once however many places the finger passed.
    dragBoard (places) {
      boardCanvas()
      let isStale = false
      pu.redraw = () => { isStale = true }
      try {
        places.forEach(({ x, y }) => fingerOnBoard('move', x + window.scrollX, y + window.scrollY))
      } finally {
        delete pu.redraw // Puzzle's own shows again
      }
      if (isStale) {
        pu.redraw()
      }
    },

    releaseBoard ({ x, y }) {
      boardCanvas()
      fingerOnBoard('up', x + window.scrollX, y + window.scrollY)
    },

    takeBackPress () {
      boardCanvas()
      pu.take_back_finger()
    },

    // Picking: each press adds its cell to the selection or takes it out, and a drag does the same to every cell it touches. It
    // starts with a press at a place in the viewport, whose cell joins the selection, and ends with the cells still selected on
    // `stopPicking`, an entry, an erase, another tool, or the release that leaves no cell selected. `takeBackPress` takes back
    // its start too. Returns false, starting nothing, off every cell, while the solver's pause covers the board, and in a tool
    // that `canPickCells` refuses.
    startPicking ({ x, y }) {
      boardCanvas()
      if (engine.getTimer().covered || !selectsManyCells()) {
        return false
      }
      fingerOnBoard('hold', x + window.scrollX, y + window.scrollY)
      return pu.picks_cells
    },

    stopPicking () {
      boardCanvas()
      pu.stop_picking()
    },

    // Picking goes on, and it is no step of the history.
    selectAllCells () {
      boardCanvas()
      pu.select_all_cells()
    },

    isPicking () {
      boardCanvas()
      return pu.picks_cells
    },

    // How many cells are selected, in a tool that selects them (edges and corners too, in a puzzle that has them on).
    countSelected () {
      boardCanvas()
      return isSelectingTool() ? pu.selection.length : 0
    },

    canPickCells () {
      boardCanvas()
      return selectsManyCells()
    },

    // Whether two places in the viewport have the same cell nearest them.
    isSameCell (a, b) {
      const { left, top } = boardCanvas().getBoundingClientRect()
      const cells = pu.point.filter((point) => point?.type === 0)
      const nearest = ({ x, y }) => cells.reduce(([least, at], cell) => {
        const far = (left + cell.x - x) ** 2 + (top + cell.y - y) ** 2
        return far < least ? [far, cell] : [least, at]
      }, [Infinity, null])[1]
      return nearest(a) === nearest(b)
    },

    CELL_SIZE_RANGE,

    setCellSize (px) {
      if (!Number.isInteger(px) || px < CELL_SIZE_RANGE.min || px > CELL_SIZE_RANGE.max) {
        throw new RangeError(`engine.setCellSize: px must be a whole number from ${CELL_SIZE_RANGE.min} to ${CELL_SIZE_RANGE.max}, got ${String(px)}`)
      }
      boardCanvas()
      if (px <= CELL_SIZE_MAX) {
        UserSettings.displaysize = px
      } else {
        // The setter clamps with a message, so a larger size is stored in its `_displaysize` and the grid redrawn as
        // the setter does. The setter's other step, copying the size into the hidden `nb_size3` inputs, is skipped.
        UserSettings._displaysize = px
        redraw_grid()
      }
      cropBlankRing()
    },

    setCropWanted (wanted) {
      boardCanvas()
      isCropWanted = Boolean(wanted) && !setterPage
      cropBlankRing()
    },

    // Trims the blank half cell round a square grid to `px`, or to a grid point's reach and some air if that is more; a grid with a given on its outer edge keeps it all.
    setMarginKept (px) {
      requirePositiveNumber('setMarginKept', 'px', px)
      boardCanvas()
      keptMarginPx = px
      cropBlankRing()
    },

    // Whether a point lies in a cropped ring cell, or in the half-cell the crop leaves visible of one: a click there is the board's
    // white margin, which Penpa+'s nearest-point search would otherwise send to the hidden cell. The canvas is drawn 1 CSS px per canvas px.
    isPointCropped (id) {
      if (!croppedPx) {
        return false
      }
      const reach = croppedPx + cellWidth() / 2 - FRAME_LINE_SLACK_PX
      const { x, y } = pu.point[id]
      const { width, height } = boardCanvas().getBoundingClientRect()
      return x < reach || y < reach || x > width - reach || y > height - reach
    },

    // The whole canvas, a cropped ring and margin included, in viewport px, and how many pixels it holds.
    getCanvasBox () {
      const canvas = boardCanvas()
      const { left, top, width, height } = canvas.getBoundingClientRect()
      return { left, top, width, height, pixels: canvas.width * canvas.height }
    },

    // The cursor's cell and its box in viewport px; null when the cursor is on an edge or a corner, or names no point (a board with
    // no cells).
    // The cursor is `pu.cursol`, a point id, and the canvas is drawn 1 CSS px per canvas px (see fixPointerOffset).
    getFocusRect () {
      boardCanvas()
      const cell = pu.point[pu.cursol]
      if (!cell || cell.type !== 0) {
        return null
      }
      return { cell: pu.cursol, ...inViewport(cellBox(pu.cursol)) }
    },

    // Whether the grid's cells are squares in rows and columns (square, sudoku and kakuro grids): only there does Penpa+
    // draw an Alt-drag rectangle or offer Sudoku's corner marks.
    hasSquareCells () {
      boardCanvas()
      return pu.grid_is_square()
    },

    // The x of each column's centre, left to right, and the y of each row's, top to bottom, in viewport px, for a square-cell grid;
    // null for any other (`getGridArea` serves those). Outside-clue margins are not rows or columns, a cell taken out of the grid
    // leaves its row and column in place, and a blank ring `cropBlankRing` has hidden is left out. With `framedOnly`, only those
    // inside the thick frame; all of them when no thick frame is drawn.
    // The grid's cells are `pu.point` ids `row * pu.nx0 + column`, inside PENPA_MARGIN_CELLS and `pu.space` on each side,
    // as `reset_frame` lays it out. `pu.centerlist` is read only for a cell beyond that range, which Box mode put back into the
    // blank space and the saved list keeps: the range grows to hold it. Box mode reorders and thins the list inside the range,
    // so a cell there is not read.
    getGridAxes ({ framedOnly = false } = {}) {
      const origin = boardCanvas().getBoundingClientRect()
      if (!pu.grid_is_square()) {
        return null
      }
      const [top, bottom, left, right] = pu.space
      const placed = pu.centerlist.map((id) => ({ row: Math.floor(id / pu.nx0), column: id % pu.nx0 }))
      const firstRow = Math.min(PENPA_MARGIN_CELLS + top, ...placed.map((c) => c.row))
      const firstColumn = Math.min(PENPA_MARGIN_CELLS + left, ...placed.map((c) => c.column))
      const span = (count, at) => Array.from({ length: count }, (_, k) => at(k))
      const frame = framedOnly ? thickFrameBox() : null
      const inside = (v, from, to) => !frame || (v > from && v < to)
      const columnCount = Math.max(pu.nx0 - PENPA_MARGIN_CELLS - right, ...placed.map((c) => c.column + 1)) - firstColumn
      const rowCount = Math.max(pu.ny0 - PENPA_MARGIN_CELLS - bottom, ...placed.map((c) => c.row + 1)) - firstRow
      const kept = (list, count) => list.slice(croppedCells, count - croppedCells)
      return {
        columns: kept(span(columnCount, (k) => pu.point[firstRow * pu.nx0 + firstColumn + k].x), columnCount)
          .filter((x) => inside(x, frame?.left, frame?.right)).map((x) => origin.left + x),
        rows: kept(span(rowCount, (k) => pu.point[(firstRow + k) * pu.nx0 + firstColumn].y), rowCount)
          .filter((y) => inside(y, frame?.top, frame?.bottom)).map((y) => origin.top + y)
      }
    },

    // How far in from the shown board's edge the puzzle as given (the thick frame, or a given beyond it) sits, in canvas px, the smallest of
    // the four sides; 0 on a grid with no such frame. It is at least Penpa+'s own margin of half a cell, unless a given reaches into that: a
    // mark on the frame takes half a cell round its point, whatever its drawn size, but for an X, which takes nothing. Nothing the solver
    // draws changes it. An outside-clue margin counts as blank here, though `cropBlankRing` keeps it; a blank ring the crop leaves in
    // view, for a solver's entry in it, does not.
    getFrameGap () {
      const frame = ringFrame()
      if (!frame) {
        return 0
      }
      const { box } = ringAround(frame, [pu.pu_q])
      const { width, height } = boardCanvas().getBoundingClientRect()
      const marks = givenMarksOnFrame(frame)
      const reach = cellWidth() / 2
      const [left, top, right, bottom] = [
        Math.min(box.left, ...marks.map(({ x }) => x - reach)), Math.min(box.top, ...marks.map(({ y }) => y - reach)),
        Math.max(box.right, ...marks.map(({ x }) => x + reach)), Math.max(box.bottom, ...marks.map(({ y }) => y + reach))
      ]
      const uncroppedPx = Math.max(0, blankRingDepth([pu.pu_q]) - croppedCells) * cellWidth()
      return Math.max(0, Math.min(left, top, width - right, height - bottom) - croppedPx - uncroppedPx)
    },

    // Draws again on `canvas`, made the board's size and otherwise clear, what a page's own layer over the canvas would hide: each X on or
    // beyond the thick frame, and each number and symbol of the solver's there, which may be black, on a white ground close round it.
    // Returns whether there is any.
    drawFrameMarks (canvas) {
      boardCanvas()
      const frame = ringFrame()
      if (!frame) {
        return false
      }
      const outside = (feature, isKept = () => true) =>
        Object.fromEntries(Object.entries(feature).filter(([key, value]) => !key.includes(',') && isKept(value) && isOnOrBeyondFrame(frame, pu.point[key])))
      const isCross = (value) => value === CROSS_STYLE
      // As Penpa+'s `draw` chooses them.
      const layers = pu.mode.qa === 'pu_q' && !UserSettings.show_solution ? ['pu_q'] : ['pu_q', 'pu_a']
      const crosses = Object.fromEntries(layers.map((layer) => [layer, { line: outside(pu[layer].line, isCross), lineE: outside(pu[layer].lineE, isCross) }]))
      const { number, numberS, symbol } = pu.pu_a
      const marks = layers.includes('pu_a') ? { number: outside(number), numberS: outside(numberS), symbol: outside(symbol) } : {}
      const holdsAny = (features) => Object.values(features).some((feature) => Object.keys(feature).length > 0)
      if (!holdsAny(marks) && !Object.values(crosses).some(holdsAny)) {
        return false
      }
      const ctx = boardSizedContext(canvas)
      if (holdsAny(marks)) {
        withFields(pu, { ctx, pu_a: marks }, () => {
          pu.draw_symbol('pu_a', 1)
          pu.draw_number_circle('pu_a')
          pu.draw_symbol('pu_a', 2)
          pu.draw_number('pu_a')
        })
        const { width, height } = boardCanvas().getBoundingClientRect()
        const ground = boardSizedContext(markGround)
        ground.drawImage(canvas, 0, 0, width, height)
        ground.globalCompositeOperation = 'source-in'
        ground.fillStyle = Color.WHITE
        ground.fillRect(0, 0, width, height)
        ctx.globalCompositeOperation = 'destination-over'
        for (let i = 0; i < MARK_GROUND_STAMPS; i++) {
          const turn = 2 * Math.PI * i / MARK_GROUND_STAMPS
          ctx.drawImage(markGround, MARK_GROUND_PX * Math.cos(turn), MARK_GROUND_PX * Math.sin(turn), width, height)
        }
        ctx.globalCompositeOperation = 'source-over'
      }
      withFields(pu, { ctx, ...crosses }, () => layers.forEach((layer) => pu.draw_line(layer)))
      return true
    },

    // The rows and columns the board marks, as `getGridAxes` gives them, each once: those the selection touches in a tool that
    // selects cells, else those of the cell (or the cells round the edge or corner) the last press snapped to. `cells` are the
    // marked cells, as the viewport px of each one's column and row. Null for a grid that is not square.
    getMarkedAxes () {
      const canvas = boardCanvas()
      if (!pu.grid_is_square()) {
        return null
      }
      const origin = canvas.getBoundingClientRect()
      const ids = isSelectingTool() ? pu.selection : pu.last_press !== null ? [pu.last_press] : []
      const cells = ids.flatMap(cellsTouching)
      const marked = (at, from) => [...new Set(cells.map(([column, row]) => at(pu.point[row * pu.nx0 + column])))].sort((a, b) => a - b).map((v) => from + v)
      const own = [...new Map(cells.map(([column, row]) => [`${column},${row}`, { column: origin.left + pu.point[row * pu.nx0 + column].x, row: origin.top + pu.point[row * pu.nx0 + column].y }])).values()]
      return { columns: marked((p) => p.x, origin.left), rows: marked((p) => p.y, origin.top), cells: own }
    },

    // The grid's bounding box in viewport px, from the boxes of its cells (no margins), for the reference band grid of a grid that is
    // not square. `cellWidth` is the side of a square of the mean cell's area, since `pu.size` is a cell's width on some grid types only.
    // It reads `pu.centerlist`, so a cell Box mode has taken out of the list at the grid's edge shrinks the box.
    getGridArea () {
      boardCanvas()
      const { left, top, right, bottom } = inViewport(unionOf(pu.centerlist.map(cellBox)))
      const cellArea = (id) => {
        const corners = pu.point[id].surround.map((s) => pu.point[s])
        const twiceArea = corners.reduce((sum, p, i) => { const q = corners[(i + 1) % corners.length]; return sum + p.x * q.y - q.x * p.y }, 0)
        return Math.abs(twiceArea) / 2
      }
      const meanArea = pu.centerlist.reduce((sum, id) => sum + cellArea(id), 0) / pu.centerlist.length
      return { left, top, right, bottom, cellWidth: Math.sqrt(meanArea) }
    },

    // The y, in viewport px, of the first canvas row at or above the grid's top that holds drawn ink, such as the outer half of a
    // thick border line or a clue outside the grid; the grid's top with none. A transparent or near-white pixel is paper.
    getGridInkTop () {
      const area = engine.getGridArea()
      const canvas = boardCanvas()
      const origin = canvas.getBoundingClientRect()
      // Penpa+ draws at the screen's pixel ratio.
      const scale = canvas.width / origin.width
      const left = Math.max(0, Math.round((area.left - origin.left) * scale))
      const width = Math.round((area.right - area.left) * scale)
      const height = Math.round((area.top - origin.top) * scale)
      if (width <= 0 || height <= 0) {
        return area.top
      }
      const { data } = canvas.getContext('2d').getImageData(left, 0, width, height)
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] > INK_ALPHA && Math.min(data[i], data[i + 1], data[i + 2]) < PAPER_LEVEL) {
          return origin.top + Math.floor(i / 4 / width) / scale
        }
      }
      return area.top
    },

    // The y of each row of a ROW_NUMBERED_GRIDS grid, in viewport px, top to bottom; null for any other grid (`getGridArea` and
    // `getGridAxes` serve those). A cell's y is the middle of its box: an up and a down triangle of one row differ in their
    // centroids, not in their boxes.
    // It reads `pu.centerlist`, so a row whose every cell Box mode has taken out of the list is missing.
    getGridRows () {
      const origin = boardCanvas().getBoundingClientRect()
      if (!ROW_NUMBERED_GRIDS.includes(pu.gridtype)) {
        return null
      }
      const ys = pu.centerlist.map((id) => { const box = cellBox(id); return (box.top + box.bottom) / 2 }).sort((a, b) => a - b)
      const rows = []
      ys.forEach((y) => {
        if (rows.length === 0 || y - rows[rows.length - 1] > ROW_TOLERANCE_PX) {
          rows.push(y)
        }
      })
      return rows.map((y) => origin.top + y)
    },

    // `reserved()` is the px the page takes out of the box's width, and out of its height, round a board at the size drawn now;
    // it grows with the size.
    fitBoard (w, h, reserved = () => 0) {
      requirePositiveNumber('fitBoard', 'w', w)
      requirePositiveNumber('fitBoard', 'h', h)
      const canvas = boardCanvas()
      const fits = () => {
        const r = visibleBoardSize(canvas)
        const taken = reserved()
        return r.width + taken <= w + FIT_TOLERANCE_PX && r.height + taken <= h + FIT_TOLERANCE_PX
      }
      cropBlankRing()
      const drawn = visibleBoardSize(canvas)
      if (!drawn.width || !drawn.height) {
        throw new Error('engine.fitBoard: the board is not drawn')
      }
      // Every size tried below is a draw of the board, so a fit of the same board into the same box as the last one tries none.
      const fitOf = (size) => [w, h, reserved(), UserSettings.displaysize, size.width, size.height, pu.gridtype, pu.nx, pu.ny].join()
      if (fitOf(drawn) === lastFit) {
        return UserSettings.displaysize
      }
      // `pu.size` is the cell size the canvas is drawn at, which `UserSettings.displaysize` need not be.
      const taken = reserved()
      let px = Math.floor(Math.min(w / ((drawn.width + taken) / pu.size), h / ((drawn.height + taken) / pu.size)))
      px = Math.min(CELL_SIZE_RANGE.max, Math.max(CELL_SIZE_RANGE.min, px))
      engine.setCellSize(px)
      while (px > CELL_SIZE_RANGE.min && !fits()) {
        engine.setCellSize(--px)
      }
      while (px < CELL_SIZE_RANGE.max) {
        engine.setCellSize(px + 1)
        if (!fits()) {
          engine.setCellSize(px)
          break
        }
        px++
      }
      lastFit = fitOf(visibleBoardSize(canvas))
      return px
    },

    // `columns` and `rows` count blank ones too. `add` and `remove` are null when `changeSize` allows them, else why not;
    // `unavailable` says why no side can change (the grid is not square), and `columns` and `rows` are null then.
    getSizeChanges () {
      boardCanvas()
      const unavailable = pu.grid_is_square() ? null : NOT_SQUARE
      const sides = {}
      Object.keys(SIZE_SIDES).forEach((side) => {
        sides[side] = { add: unavailable ?? sizeChangeRefusal(side, 1), remove: unavailable ?? sizeChangeRefusal(side, -1) }
      })
      const drawn = unavailable ? null : drawnLines()
      return { unavailable, columns: drawn ? drawn.xs.length : null, rows: drawn ? drawn.ys.length : null, sides }
    },

    // The blank rows and columns round the grid on each side of the board as drawn: `{ top, bottom, left, right }`.
    getRoom () {
      boardCanvas()
      return Object.fromEntries(Object.keys(SIZE_SIDES).map((side) => [side, pu.grid_is_square() ? pu.space[penpaSideOf(side).space] : 0]))
    },

    // What the board measures: `{ columns, rows }`, or `{ grid, side }` with the grid type's name where it has no columns and rows.
    getBoardSize () {
      const { columns, rows } = engine.getSizeChanges()
      return columns === null ? { grid: engineParts.GRID_TYPES[pu.gridtype].label, side: pu.nx } : { columns, rows }
    },

    changeSize (side, change) {
      if (!Object.hasOwn(SIZE_SIDES, side)) {
        throw new RangeError(`engine.changeSize: no side ${JSON.stringify(side)}; the sides are ${Object.keys(SIZE_SIDES).join(', ')}`)
      }
      if (change !== 1 && change !== -1) {
        throw new RangeError(`engine.changeSize: change must be 1 or -1, got ${String(change)}`)
      }
      boardCanvas()
      const reason = pu.grid_is_square() ? sizeChangeRefusal(side, change) : NOT_SQUARE
      if (reason) {
        throw new Error(`engine.changeSize: ${reason}`)
      }
      // Penpa+'s Change Size buttons call `resize_top` and its siblings; 'white' makes the row blank board outside
      // the grid (`pu.space`), and a removal takes only such a row.
      const before = engine.getOriginalPuzzleId()
      pu[penpaSideOf(side).resize](change, 'white')
      rememberOriginalPuzzleId(before)
    },

    // A key for the open puzzle that the solver's progress never changes, so a history copy of its link (which carries the
    // progress) has the same key. Two puzzles that differ only in the grid lines the setter erased share one key.
    // Erased grid lines are left out, since Penpa+ keeps the solver's erasures among the givens.
    getPuzzleId () {
      boardCanvas()
      // eslint-disable-next-line camelcase -- Penpa+'s own key names
      const { command_undo, command_redo, command_replay, deletelineE, ...givens } = pu.pu_q
      return md5(JSON.stringify([pu.gridtype, pu.nx, pu.ny, pu.space, givens]))
    },

    // The id the puzzle had before any `changeSize`: this browser keys everything it keeps per puzzle on it. Only this
    // browser knows it, so a link opened elsewhere after a resize has the new id.
    getOriginalPuzzleId () {
      const id = engine.getPuzzleId()
      return readOriginalIds()[id] ?? id
    }
  })
})()
