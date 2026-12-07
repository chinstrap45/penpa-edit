// What `edit-transform.live.mjs` runs in a page: Penpa+'s own objects stay here, since a live file that names `edit.html` may not read them (test/ui-boundary.test.mjs).

// A new Square board of `columns` by `rows` with a given in its first cell, as Penpa+'s New grid makes it; returns its edit link's hash.
export function rectangleLinkInPage ({ columns, rows }) {
  document.getElementById('nb_size1').value = columns
  document.getElementById('nb_size2').value = rows
  create_newboard()
  pu.mode_set('number')
  pu.cursol = pu.centerlist[0]
  pu.selection = [pu.cursol]
  pu.key_number('7')
  const url = pu.maketext()
  return url.slice(url.indexOf('#'))
}

// What a transform does to the page, read the same way on `index.html` and `edit.html`: the turn and the flips, and where the corner cells and the given's cell
// lie from the board's middle, in cell widths (the board's place in its window and its zoom are not the puzzle's).
export function orientationInPage () {
  const cells = pu.centerlist
  const corners = [cells[0], cells[pu.nx - 1], cells[cells.length - pu.nx], cells[cells.length - 1]]
  const cell = Math.hypot(pu.point[cells[1]].x - pu.point[cells[0]].x, pu.point[cells[1]].y - pu.point[cells[0]].y)
  const middle = { x: (pu.point[cells[0]].x + pu.point[cells[cells.length - 1]].x) / 2, y: (pu.point[cells[0]].y + pu.point[cells[cells.length - 1]].y) / 2 }
  const round = (n) => Math.round(n * 100) / 100
  return {
    theta: pu.theta,
    reflect: [...pu.reflect],
    cells: corners.map((id) => [round((pu.point[id].x - middle.x) / cell), round((pu.point[id].y - middle.y) / cell)]),
    givens: JSON.stringify(pu.pu_q.number)
  }
}

// Penpa+'s own Transform control, as a person presses it on `index.html`: the button of that id, which main.js acts on at `mousedown`.
export function penpaTransformInPage (ids) {
  for (const id of ids) {
    document.getElementById(id).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }))
  }
}
