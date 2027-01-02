// The Bridge's topic file for what is at a place on the board: the place a finger would mark, the cursor moved along the cells of a solution, and the colour its digits are written in.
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

  addToEngine('objects', {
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
