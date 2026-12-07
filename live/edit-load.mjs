// What `edit-load.live.mjs` runs in a page: Penpa+'s own objects stay here, since a live file that names `solve.html` may not read them (test/ui-boundary.test.mjs).

// What the page holds of the puzzle, read the same way on `index.html` and `edit.html`.
export const puzzleInPage = () => JSON.stringify({ gridtype: pu.gridtype, nx: pu.nx, ny: pu.ny, number: pu.pu_q.number, numberS: pu.pu_q.numberS, surface: pu.pu_q.surface })

export const solveHashInPage = () => {
  const url = pu.maketext_solve()
  return url.slice(url.indexOf('#'))
}

export const modeInPage = () => pu.mmode
