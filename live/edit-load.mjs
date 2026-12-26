// In-page reads of the board's own Penpa+ objects.

export const puzzleInPage = () => JSON.stringify({ gridtype: pu.gridtype, nx: pu.nx, ny: pu.ny, number: pu.pu_q.number, numberS: pu.pu_q.numberS, surface: pu.pu_q.surface })

export const solveHashInPage = () => {
  const url = pu.maketext_solve()
  return url.slice(url.indexOf('#'))
}

export const modeInPage = () => pu.mmode
