// What `edit-new-grid.live.mjs` runs in a page: Penpa+'s own objects stay here, since a live file that names `edit.html` may not read them (test/ui-boundary.test.mjs).

// What Penpa+'s own New grid dialog makes on `index.html` for `{ type, boxes }`: the type picked in its list, which sets that type's boxes, then the
// boxes by element id, as a person fills them in.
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

// Penpa+'s own New grid list on `index.html`, in its order.
export const penpaGridTypesInPage = () => [...document.getElementById('gridtype').options].map((option) => option.value)

// The type of the grid the page holds, and that grid's solve, competitive and edit links.
export const penpaGridTypeInPage = () => pu.gridtype
export function penpaBoardLinksInPage () {
  const hash = (url) => url.slice(url.indexOf('#'))
  return { solve: hash(pu.maketext_solve()), contest: hash(pu.maketext_compsolve()), edit: hash(pu.maketext()) }
}

// What Penpa+'s dialog shows in `boxes` (element ids) once `type` is picked in its list, as numbers.
export function penpaBoxValuesInPage ({ type, boxes }) {
  document.getElementById('gridtype').value = type
  changetype()
  return boxes.map((id) => Number(document.getElementById(id).value))
}

// The grid the page holds, read the same way on `index.html` and `edit.html`: its type, its size in cells and its edit link's text, less what
// follows the page and not the grid: the cell and canvas sizes and the background image's data on the link's first line, the Sudoku's four white
// space boxes (written by the dialog, not read back from a link), and the line of the tool in use. A Triangle link opened again, on either page, reads
// its white space `[border]` back as `[border,null]`, so that null goes too; the cut corners are in the link's list of cells.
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
