// The Bridge's topic file for Sudoku text: a grid read from and written to a line of digits or a block of rows.
/* global engineParts */
(function () {
  'use strict'

  const { addToEngine, boardCanvas, requireSetterPage, atPosition, drawnCellIds, drawnLines, penpaSideOf } = engineParts

  // ---- Sudoku text (#1084): a grid as a line of digits, or a block of rows, on the layer being edited.
  const SUDOKU_GRIDS = Object.freeze(['square', 'sudoku'])
  // The largest Sudoku an export writes.
  const SUDOKU_MAX_SIDE = 9
  // Submodes of a `number` entry that draw small marks, not the cell's digit.
  const SMALL_MARK_SUBMODES = new Set(['2', '4', '5', '6', '7', '10'])
  // Penpa+'s number colours for a given and a solver's digit.
  const SUDOKU_TEXT_COLOURS = Object.freeze({ pu_q: 1, pu_a: 9 })
  const EMPTY_CHARACTERS = new Set(['0', '.'])

  // The rows of cells `text` holds, '.' or '0' for an empty one. A line with tabs is a spreadsheet's row, where each field is
  // one cell and an empty one is empty. Lines of one character each are a spreadsheet's column, where an empty line is an empty
  // cell; any other line with nothing on it is left out.
  function textRows (lines) {
    const bare = lines.map((line) => line.replace(/\s/g, ''))
    if (lines.length > 1 && bare.every((line, i) => line.length <= 1 && !lines[i].includes('\t'))) {
      return bare.map((line) => [line || '.'])
    }
    return lines.flatMap((line, i) => {
      if (line.includes('\t')) {
        return [line.split('\t').map((field) => field.replace(/\s/g, '') || '.')]
      }
      return bare[i] ? [[...bare[i]]] : []
    })
  }

  function parseSudokuText (text) {
    const lines = text.split(/\r\n?|\n/)
    // The line break a copy ends with.
    while (lines.length && !lines.at(-1).trim() && !lines.at(-1).includes('\t')) {
      lines.pop()
    }
    const rows = textRows(lines)
    const cells = rows.flat()
    if (!cells.length) {
      return { message: 'There is nothing to import.' }
    }
    const wrong = [...cells.join('')].find((c) => !/^[A-Za-z0-9.]$/.test(c))
    if (wrong !== undefined) {
      return { message: `"${wrong}" is not a digit or a letter.` }
    }
    const long = cells.find((c) => c.length > 1)
    if (long !== undefined) {
      return { message: `A spreadsheet cell holds "${long}", more than one character.` }
    }
    // One tabbed line is a spreadsheet's row, not a grid written on one line.
    if (rows.length > 1 || lines.some((line) => line.includes('\t'))) {
      return { rows }
    }
    const side = Math.sqrt(cells.length)
    if (!Number.isInteger(side)) {
      return { message: `${cells.length} characters do not make a square. A single line needs 16, 36, 81 or another square number.` }
    }
    return { rows: Array.from({ length: side }, (_, i) => cells.slice(i * side, (i + 1) * side)) }
  }

  // The cell ids of the board as drawn, turned and flipped, as rows from the top, each from the left.
  function drawnCells () {
    const { xs, ys } = drawnLines()
    const cells = ys.map(() => Array(xs.length))
    for (const id of drawnCellIds()) {
      cells[ys.indexOf(atPosition(pu.point[id].y))][xs.indexOf(atPosition(pu.point[id].x))] = id
    }
    return cells
  }

  // Reads `pu.space`, the white space of Penpa+'s unturned board.
  const blankBorder = (side) => pu.space[penpaSideOf(side).space]

  // The cells inside the blank border from `row` and `column` (counted from 1, the first inside the border when left out), or
  // `{ message }` when there is no such cell.
  function sudokuArea ({ row = blankBorder('top') + 1, column = blankBorder('left') + 1 } = {}) {
    const cells = drawnCells()
    const inside = cells.slice(0, cells.length - blankBorder('bottom')).map((line) => line.slice(0, line.length - blankBorder('right')))
    if (!Number.isInteger(row) || !Number.isInteger(column) || row < 1 || column < 1 || row > inside.length || column > inside[0].length) {
      return { message: `The first row is a number from 1 to ${inside.length}, the first column from 1 to ${inside[0].length}.` }
    }
    return { row, column, cells: inside.slice(row - 1).map((line) => line.slice(column - 1)) }
  }

  function requireSudokuGrid (call) {
    boardCanvas()
    requireSetterPage(call)
    if (!SUDOKU_GRIDS.includes(pu.gridtype)) {
      throw new Error(`engine.${call}: only a Square or Sudoku grid reads as text`)
    }
  }

  // Returns how many digits were left out because their cell holds a given.
  // Writes `pu.pu_q.number` or `pu.pu_a.number` as `[digit, colour, submode]` entries of one undo group.
  function writeSudoku (rows, cells) {
    const layer = pu.mode.qa
    const group = ++pu.undoredo_counter
    let skipped = 0
    rows.forEach((line, r) => line.forEach((digit, c) => {
      const id = cells[r][c]
      if (EMPTY_CHARACTERS.has(digit)) {
        return
      }
      // A solver's digit never goes over a given; a given's small marks are no digit.
      const given = pu.pu_q.number[id]
      if (layer === 'pu_a' && given && !SMALL_MARK_SUBMODES.has(given[2])) {
        skipped++
        return
      }
      pu.record('number', id, group)
      delete pu[layer + '_col'].number[id]
      pu[layer].number[id] = [digit, SUDOKU_TEXT_COLOURS[layer], '1']
    }))
    return skipped
  }

  addToEngine('sudoku', {
    // Whether the grid reads as Sudoku text: a Square or Sudoku one.
    hasSudokuText () {
      boardCanvas()
      requireSetterPage('hasSudokuText')
      return SUDOKU_GRIDS.includes(pu.gridtype)
    },

    // The first row and column inside the blank border, counted from 1 as the board is drawn.
    getSudokuStart () {
      requireSudokuGrid('getSudokuStart')
      return { row: blankBorder('top') + 1, column: blankBorder('left') + 1 }
    },

    // Puts the digits of `text` on the layer being edited, from `start` (`getSudokuStart`'s when left out), as one undo step.
    // `skipped` counts the cells left for their given. A refused text changes nothing.
    importSudokuText (text, start) {
      requireSudokuGrid('importSudokuText')
      const { rows, message } = parseSudokuText(text)
      if (message) {
        return { imported: false, message }
      }
      const area = sudokuArea(start)
      if (area.message) {
        return { imported: false, message: area.message }
      }
      const width = Math.max(...rows.map((line) => line.length))
      if (rows.length > area.cells.length || width > area.cells[0].length) {
        return { imported: false, message: `The grid is too small: the text needs ${rows.length} rows and ${width} columns from row ${area.row}, column ${area.column}.` }
      }
      const skipped = writeSudoku(rows, area.cells)
      pu.redraw()
      SavedPuzzles.keep()
      return { imported: true, skipped }
    },

    // The digits of the layer being edited as one line, 0 for an empty cell: the largest square, to 9x9, from `start`.
    exportSudokuText (start) {
      requireSudokuGrid('exportSudokuText')
      const area = sudokuArea(start)
      if (area.message) {
        return { message: area.message }
      }
      const side = Math.min(SUDOKU_MAX_SIDE, area.cells.length, area.cells[0].length)
      const layer = pu[pu.mode.qa]
      const digits = area.cells.slice(0, side).flatMap((line) => line.slice(0, side)).map((id) => {
        const entry = layer.number[id]
        const value = !entry || SMALL_MARK_SUBMODES.has(entry[2]) ? '' : String(entry[0])
        // Penpa+ writes 0 for a clue that is no digit or letter, such as "?".
        return /^[A-Za-z0-9]+$/.test(value) ? value : '0'
      })
      if (digits.some((digit) => digit.length > 1)) {
        return { message: 'A cell holds more than one character, so the grid does not fit a line.' }
      }
      return { text: digits.join(''), side, row: area.row, column: area.column }
    }
  })
})()
