// In-page steps and reads of a board made by `create_newboard`, as a New grid of the Setter page does it.

// The grid types New grid offers, in its order.
export const GRID_TYPES = ['square', 'sudoku', 'hex', 'tri', 'pyramid', 'iso', 'kakuro', 'tetrakis_square', 'truncated_square', 'snub_square', 'cairo_pentagonal', 'rhombitrihexagonal', 'deltoidal_trihexagonal', 'penrose_P3']

export function newGridInPage ({ type, form }) {
  UserSettings.gridtype = type
  create_newboard(type, { ...newgrid_form(), ...form })
}

export const gridTypeInPage = () => pu.gridtype
// The grid's whole size and the room round it, in the order over, under, left, right.
export const gridSizeInPage = () => ({ gridtype: pu.gridtype, nx: pu.nx, ny: pu.ny, space: pu.space })
export function boardLinksInPage () {
  const hash = (url) => url.slice(url.indexOf('#'))
  return { solve: hash(pu.maketext_solve()), contest: hash(pu.maketext_compsolve()), edit: hash(pu.maketext()) }
}

// The grid's edit link, less what follows the page and not the grid: the cell and canvas sizes and the background image on the first line, a Sudoku's
// four white space boxes (the dialog writes them; a link never reads them back) and the line of the tool in use. A Triangle link opened again reads
// its white space `[border]` back as `[border,null]`.
export function gridInPage () {
  const url = pu.maketext()
  let text = decrypt_data(url.slice(url.indexOf('p=') + 2))
  for (let i = COMPRESS_SUB.length - 1; i >= 0; i--) {
    text = text.split(COMPRESS_SUB[i][1]).join(COMPRESS_SUB[i][0])
  }
  const [first, ...rest] = text.split('\n')
  const fields = first.split(',')
  const PAGE_FIELDS = [3, 7, 8, fields.length - 1]
  const SUDOKU_SPACE_FIELDS = [11, 12, 13, 14]
  const blank = pu.gridtype === 'sudoku' ? [...PAGE_FIELDS, ...SUDOKU_SPACE_FIELDS] : PAGE_FIELDS
  blank.forEach((at) => { fields[at] = '' })
  if (pu.gridtype === 'tri') {
    rest[0] = rest[0].replace(',null]', ']')
  }
  return { gridtype: pu.gridtype, nx: pu.nx, ny: pu.ny, edit: [fields.join(','), ...rest.filter((line) => !line.startsWith('{"qa"'))] }
}
