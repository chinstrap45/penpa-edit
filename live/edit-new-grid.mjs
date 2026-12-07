// What `edit-new-grid.live.mjs` runs in a page: Penpa+'s own objects stay here, since a live file that names `edit.html` may not read them (test/ui-boundary.test.mjs).

// What Penpa+'s own New grid dialog makes on `index.html` for `{ type, boxes }`: the boxes by element id, as a person fills them in.
export function penpaNewGridInPage ({ type, boxes }) {
  UserSettings.gridtype = type
  for (const [id, value] of Object.entries(boxes)) {
    const box = document.getElementById(id)
    if (typeof value === 'boolean') {
      box.checked = value
    } else {
      box.value = value
    }
  }
  create_newboard()
  return gridInPage()
}

// The grid the page holds, read the same way on `index.html` and `edit.html`: its type, size and its edit link's data.
export function gridInPage () {
  const url = pu.maketext()
  return { gridtype: pu.gridtype, nx: pu.nx, ny: pu.ny, data: url.slice(url.indexOf('#')) }
}
