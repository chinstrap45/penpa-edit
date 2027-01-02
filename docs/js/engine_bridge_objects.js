// The Bridge's topic file for what is at a place on the board: the cursor moved along the cells of a solution, and the colour its digits are written in.
/* global engineParts */
(function () {
  'use strict'

  const { addToEngine, boardCanvas, requireSetterPage, atPosition } = engineParts

  // The `number` and `sudoku` sub-modes that write one digit a cell, as the answer check reads it (`get_number_solution`).
  const DIGIT_SUBMODES = Object.freeze({ number: ['1', '10', '6', '5'], sudoku: ['1'] })
  // The sub-modes of a given the answer check takes no entry over, and Penpa+'s numbers for its green and its blue.
  const GIVEN_SUBMODES = Object.freeze(['1', '10'])
  const GREEN = 2
  const BLUE = 9

  const isGiven = (id) => GIVEN_SUBMODES.includes(pu.pu_q.number[id]?.[2])

  // The cells of the grid in the order they are drawn: rows from the top, each from the left.
  const cellsInReadingOrder = () => [...pu.centerlist].sort((a, b) =>
    atPosition(pu.point[a].y) - atPosition(pu.point[b].y) || atPosition(pu.point[a].x) - atPosition(pu.point[b].x))

  addToEngine('objects', {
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
