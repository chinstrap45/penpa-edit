// In-page steps and reads of Penpa+'s own New grid dialog on `index.html`.

// Penpa+'s own New grid dialog: `changetype()` sets the type's boxes, so `boxes` (by element id) are filled after it.
export function penpaNewGridInPage ({ type, boxes }) {
  document.getElementById('gridtype').value = type
  changetype()
  for (const [id, value] of Object.entries(boxes)) {
    const box = document.getElementById(id)
    if (typeof value === 'boolean') {
      box.checked = value
    } else {
      box.value = value
    }
  }
  create_newboard()
}

export const penpaGridTypesInPage = () => [...document.getElementById('gridtype').options].map((option) => option.value)

export const penpaGridTypeInPage = () => pu.gridtype
export function penpaBoardLinksInPage () {
  const hash = (url) => url.slice(url.indexOf('#'))
  return { solve: hash(pu.maketext_solve()), contest: hash(pu.maketext_compsolve()), edit: hash(pu.maketext()) }
}

export function penpaBoxValuesInPage ({ type, boxes }) {
  document.getElementById('gridtype').value = type
  changetype()
  return boxes.map((id) => Number(document.getElementById(id).value))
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
