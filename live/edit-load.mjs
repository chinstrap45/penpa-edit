// What `edit-load.live.mjs` runs in a page: Penpa+'s own objects stay here, since a live file that names `solve.html` may not read them (test/ui-boundary.test.mjs).
export function editLinkWithGivenInPage (size) {
  document.getElementById('nb_size1').value = size
  document.getElementById('nb_size2').value = size
  create_newboard()
  pu.mode_set('number')
  pu.cursol = pu.centerlist[0]
  pu.selection = [pu.cursol]
  pu.key_number('7')
  const url = pu.maketext()
  return url.slice(url.indexOf('#'))
}

// What the page holds of the puzzle, read the same way on `index.html` and `edit.html`.
export const puzzleInPage = () => JSON.stringify({ gridtype: pu.gridtype, nx: pu.nx, ny: pu.ny, number: pu.pu_q.number, numberS: pu.pu_q.numberS, surface: pu.pu_q.surface })

export const solveHashInPage = () => {
  const url = pu.maketext_solve()
  return url.slice(url.indexOf('#'))
}

export const modeInPage = () => pu.mmode
