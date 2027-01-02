// The Bridge's topic file for what is at a place on the board: the place a finger would mark, the cage, arrow or thermometer in a cell and
// what changes it, the clues outside the grid, the cursor moved along the cells of a solution, and the colour its digits are written in.
/* global engineParts, placeOnBoard */
(function () {
  'use strict'

  const { engine, addToEngine, boardCanvas, requireSetterPage, atPosition } = engineParts

  // The `number` and `sudoku` sub-modes that write one digit a cell, as the answer check reads it (`get_number_solution`).
  const DIGIT_SUBMODES = Object.freeze({ number: ['1', '10', '6', '5'], sudoku: ['1'] })
  // The sub-modes of a given the answer check takes no entry over, and Penpa+'s numbers for its green and its blue.
  const GIVEN_SUBMODES = Object.freeze(['1', '10'])
  const GREEN = 2
  const BLUE = 9
  // A Shape's third value: 1 is drawn under the lines, 2 over them.
  const IN_FRONT = 2

  const isGiven = (id) => GIVEN_SUBMODES.includes(pu.pu_q.number[id]?.[2])

  // The cells of the grid in the order they are drawn: rows from the top, each from the left.
  const cellsInReadingOrder = () => [...pu.centerlist].sort((a, b) =>
    atPosition(pu.point[a].y) - atPosition(pu.point[b].y) || atPosition(pu.point[a].x) - atPosition(pu.point[b].x))

  // The list features that are arrows and thermometers, as Penpa+ names them.
  const PATHS = Object.freeze(['arrows', 'thermo', 'nobulbthermo'])

  // The directions of an arrow beside a number, by what Penpa+ writes after it (`_0` to `_7`) and the angle it draws each at on a
  // board that is not turned, in degrees anticlockwise from the right.
  const ARROW_ANGLES = Object.freeze([90, 180, 0, 270, 135, 45, 225, 315])
  const DIRECTIONS = Object.freeze({ 90: 'up', 45: 'up-right', 0: 'right', 315: 'down-right', 270: 'down', 225: 'down-left', 180: 'left', 135: 'up-left' })
  // As `draw_number` turns an arrow with the board.
  const angleShown = (code) => {
    let angle = (ARROW_ANGLES[code] - pu.theta + 360) % 360
    if (pu.reflect[0] === -1) {
      angle = (540 - angle) % 360
    }
    return pu.reflect[1] === -1 ? (360 - angle) % 360 : angle
  }
  const codeShown = (direction) => ARROW_ANGLES.findIndex((_, code) => DIRECTIONS[angleShown(code)] === direction)
  // Penpa+'s sub-mode of a number, and of one with an arrow beside it.
  const PLAIN_NUMBER = '1'
  const ARROW_NUMBER = '2'

  // The drawn cells in the room round the grid (`pu.space`: rows over and under it, columns left and right of it).
  const outsideCells = () => {
    const [top, bottom, left, right] = pu.space
    const inGrid = new Set(pu.centerlist)
    return [...engineParts.drawnCellIds()].filter((id) => {
      const row = Math.floor(id / pu.nx0) - engineParts.PENPA_MARGIN_CELLS
      const column = id % pu.nx0 - engineParts.PENPA_MARGIN_CELLS
      return (row < top || row >= pu.ny - bottom || column < left || column >= pu.nx - right) && !inGrid.has(id)
    })
  }

  const viewportOf = () => {
    const { left, top } = boardCanvas().getBoundingClientRect()
    return { toScreen: ({ x, y }) => ({ x: left + x, y: top + y }), toBoard: ({ x, y }) => [x - left, y - top] }
  }

  addToEngine('objects', {
    // The grid's cell at a place in the viewport: `{ cell, isMiddle }`, `isMiddle` where the place is near its middle. Null off the grid.
    cellAt (place) {
      const [x, y] = viewportOf().toBoard(place)
      const cell = pu.nearest_on_grid(x, y, pu.types[0])
      const far = cell === -1 ? Infinity : Math.hypot(pu.point[cell].x - x, pu.point[cell].y - y) / pu.size
      return pu.centerlist.includes(cell) && far < 0.75 ? { cell, isMiddle: far < 0.42 } : null
    },

    // The cell outside the grid nearest a place in the viewport; null on a board with no room round the grid.
    outsidePlaceAt (place) {
      const [x, y] = viewportOf().toBoard(place)
      if (!pu.grid_is_square()) {
        return null
      }
      const far = (id) => Math.hypot(pu.point[id].x - x, pu.point[id].y - y)
      return outsideCells().reduce((best, id) => best === null || far(id) < far(best) ? id : best, null)
    },

    listArrowDirections () {
      return Object.values(DIRECTIONS)
    },

    // The clue in a cell of the layer drawn on: `{ text, direction }`, `direction` one of `listArrowDirections`, or null with no arrow.
    getOutsideClue (cell) {
      boardCanvas()
      const [value = '', , kind] = pu[pu.mode.qa].number[cell] ?? []
      const arrow = kind === ARROW_NUMBER ? /_([0-7])$/.exec(value) : null
      return arrow ? { text: value.slice(0, -2), direction: DIRECTIONS[angleShown(Number(arrow[1]))] } : { text: String(value), direction: null }
    },

    // Writes the clue of a cell outside the grid, in the layer's number colour; with no text and no arrow the cell is emptied.
    // `step` is what an earlier call returned, to join its undo step, or null for one of its own. Returns the step.
    // Writes `pu.undoredo_counter`.
    setOutsideClue (cell, { text, direction = null }, step = null) {
      boardCanvas()
      requireSetterPage('setOutsideClue')
      if (!outsideCells().includes(cell)) {
        throw new RangeError(`engine.setOutsideClue: ${String(cell)} is not a cell outside the grid`)
      }
      if (direction !== null && codeShown(direction) < 0) {
        throw new RangeError(`engine.setOutsideClue: no direction ${JSON.stringify(direction)}`)
      }
      const group = step ?? ++pu.undoredo_counter
      const value = direction === null ? text : `${text}_${codeShown(direction)}`
      const layer = pu[pu.mode.qa]
      if (value === '' && layer.number[cell] === undefined) {
        return group
      }
      pu.editEntry('number', cell, group, () => {
        if (value === '') {
          delete layer.number[cell]
          delete pu[pu.mode.qa + '_col'].number[cell]
        } else {
          layer.number[cell] = [value, pu.mode[pu.mode.qa].number[1], direction === null ? PLAIN_NUMBER : ARROW_NUMBER]
        }
      })
      pu.redraw()
      return group
    },

    // The cages, arrows and thermometers of the layer drawn on that hold `cell`: arrows and thermometers first, the newest first, then
    // the cage. Each is `{ kind, cells }`: `kind` 'cage' with its `sum`, a string, or null on a grid whose cages have none, or one of PATHS
    // with its `index` and its cells in order.
    listObjects (cell) {
      boardCanvas()
      const paths = PATHS.flatMap((kind) => (pu[pu.mode.qa][kind] ?? [])
        .flatMap((cells, index) => cells?.includes(cell) ? [{ kind, index, cells: [...cells] }] : []))
      const cells = pu.cage_at(cell)
      const slot = cells && pu.cage_sum_slot(cells)
      const sum = slot === undefined ? null : pu[pu.mode.qa].numberS[slot]?.[0] ?? ''
      return [...paths.reverse(), ...(cells ? [{ kind: 'cage', cells, sum }] : [])]
    },

    // Gives a cage of `listObjects` other cells or another sum, as one undo step. Returns why not, changing nothing, or null.
    changeCage (cage, { cells = cage.cells, sum = cage.sum }) {
      boardCanvas()
      requireSetterPage('changeCage')
      return pu.save_cage(cage.cells, cells, sum)
    },

    // The cells of an arrow or thermometer with the end `end`, 'first' or 'last', taken on to a place in the viewport (`stretched_path`).
    stretchPath (cells, end, place) {
      const from = end === 'last' ? cells : [...cells].reverse()
      const to = pu.stretched_path(from, ...viewportOf().toBoard(place))
      return end === 'last' ? to : [...to].reverse()
    },

    // Gives an arrow or thermometer of `listObjects` the cells `cells`, as one undo step. Returns why not, changing nothing, or null.
    changePath ({ kind, index }, cells) {
      boardCanvas()
      requireSetterPage('changePath')
      if (cells.length < 2) {
        return 'It needs two cells.'
      }
      if (JSON.stringify(pu[pu.mode.qa][kind][index]) !== JSON.stringify(cells)) {
        pu.set_list_item(kind, index, [...cells])
      }
      return null
    },

    deleteObject ({ kind, index, cells }) {
      boardCanvas()
      requireSetterPage('deleteObject')
      return kind === 'cage' ? pu.delete_cage(cells) : pu.erase_marks([[kind, index]])
    },

    // Each cell's middle and corners, in viewport px.
    getCellShapes (cells) {
      const { toScreen } = viewportOf()
      return cells.map((cell) => {
        const { centre, points } = pu.place_outline(cell)
        return { centre: toScreen(centre), points: points.map(toScreen) }
      })
    },

    // What a finger at a place in the viewport is about to mark: `{ kind, centre, points, isAimed }` in viewport px, `kind` 'cell',
    // 'edge' or 'corner' (Puzzle's `place_outline`). `isAimed`: a finger that slides moves the mark, which `tapBoard` then places.
    // Null where a tap marks nothing, under the solver's pause, and, for `isDragging`, with a tool whose drag draws a line.
    placeAt ({ x, y }, { isDragging = false } = {}) {
      boardCanvas()
      if (engine.getTimer().covered || !pu.tap_marks()) {
        return null
      }
      const isAimed = pu.slide_aims_tap()
      if (isDragging && !isAimed && pu.line_tool()) {
        return null
      }
      const place = placeOnBoard(x + window.scrollX, y + window.scrollY)
      if (!place) {
        return null
      }
      const { left, top } = boardCanvas().getBoundingClientRect()
      const shifted = (point) => ({ x: left + point.x, y: top + point.y })
      const { kind, centre, points } = pu.place_outline(place.num)
      return { kind, centre: shifted(centre), points: points.map(shifted), isAimed }
    },

    // Penpa+ starts a Shape behind the lines, where the grid shows through a white one on an edge. With none drawn yet on a layer,
    // its Shapes are to go in front.
    // Writes `pu.mode.pu_q.symbol` and `pu.mode.pu_a.symbol`, which Penpa+'s links carry.
    shapesToFront () {
      boardCanvas()
      requireSetterPage('shapesToFront')
      for (const layer of ['pu_q', 'pu_a']) {
        if (Object.keys(pu[layer].symbol).length === 0) {
          pu.mode[layer].symbol[1] = IN_FRONT
        }
      }
    },

    // After a digit: puts the cursor on the next cell that is no given. Returns false, moving nothing, off the Solution, with a
    // tool that writes no one digit a cell, with any but one cell picked, or on the last such cell.
    // Writes `pu.cursol` and `pu.selection`.
    moveCursorOn () {
      boardCanvas()
      requireSetterPage('moveCursorOn')
      const { edit_mode: mode } = pu.mode[pu.mode.qa]
      if (pu.mode.qa !== 'pu_a' || !DIGIT_SUBMODES[mode]?.includes(pu.mode.pu_a[mode][0]) || pu.selection.length !== 1) {
        return false
      }
      const cells = cellsInReadingOrder()
      const at = cells.indexOf(pu.selection[0])
      const next = at < 0 ? undefined : cells.slice(at + 1).find((id) => !isGiven(id))
      if (next === undefined) {
        return false
      }
      pu.cursol = next
      pu.selection = [next]
      pu.redraw()
      return true
    },

    // Penpa+ starts the Solution's numbers in green. With none written yet, they are to be blue; another colour is the setter's own.
    // Writes `pu.mode.pu_a.number`, which Penpa+'s links carry.
    inkSolutionNumbers () {
      boardCanvas()
      requireSetterPage('inkSolutionNumbers')
      const style = pu.mode.pu_a.number
      if (style[1] === GREEN && Object.keys(pu.pu_a.number).length === 0) {
        style[1] = BLUE
        if (pu.mode.qa === 'pu_a' && pu.mode.pu_a.edit_mode === 'number') {
          pu.redraw()
        }
      }
    }
  })
})()
