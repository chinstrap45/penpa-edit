// The Sudoku text reader: a line of digits or a block of rows as rows of cells. It needs no page.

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

// `{ rows }`, or `{ message }` for text it refuses.
// eslint-disable-next-line no-unused-vars -- a global engine_bridge_sudoku.js calls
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
