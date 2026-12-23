// The in-page boards of `answer-label.live.mjs`, which read Penpa+'s `pu.`: a live file that opens `solve.html` does not (`test/ui-boundary.test.mjs`).
// On a solve page: shades every cell the link's answer shades but one, and returns that one's index for the last click.
export function shadeAnswerButOneInPage () {
  engine.setTool({ mode: 'surface' })
  const shaded = JSON.parse(pu.solution)[0].map(Number)
  const rest = shaded.pop()
  for (const cell of shaded) pu.pu_a.surface[cell] = 1
  pu.redraw()
  return pu.centerlist.indexOf(rest)
}

// Two OR categories, a shaded cell and a black square on another: either one solves. `filled: false` ticks both
// categories and draws in neither.
export function orAnswerLinkInPage ({ filled }) {
  document.getElementById('nb_size1').value = 4
  document.getElementById('nb_size2').value = 4
  create_newboard()
  const [shaded, boxed] = [5, 10]
  const cells = [pu.centerlist[shaded], pu.centerlist[boxed]]
  if (filled) {
    pu.pu_a.surface[cells[0]] = 1
    pu.pu_a.symbol[cells[1]] = [2, 'square_LL', 1]
  }
  document.getElementById('sol_or_surface').checked = true
  document.getElementById('sol_or_square').checked = true
  const url = pu.maketext_solve_solution()
  return { query: url.slice(url.indexOf('#')), shaded }
}
