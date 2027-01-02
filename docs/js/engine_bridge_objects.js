// The Bridge's topic file for what is at a place on the board: the place a finger would mark, the cage, arrow or thermometer in a cell and
// what changes it, the cursor moved along the cells of a solution, and the colour its digits are written in.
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
