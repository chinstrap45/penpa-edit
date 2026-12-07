// What `edit-share.live.mjs` puts into a Setter page and reads back from the pages its links open. Penpa+'s own objects stay here, since the
// live files that open the solve page may not read them (test/ui-boundary.test.mjs).
// A given in the Problem layer, its answer in the Solution layer, and the number answer check ticked.
export function setPuzzleInPage ({ given, answer }) {
  const type = (index, digit) => {
    pu.mode_set('number')
    pu.cursol = pu.centerlist[index]
    pu.selection = [pu.cursol]
    pu.key_number(digit)
  }
  pu.mode_qa('pu_q')
  type(given, '1')
  pu.mode_qa('pu_a')
  type(answer, '2')
  pu.mode_qa('pu_q')
  pu.redraw()
  document.getElementById('sol_number').checked = true
}

// What a page holds of the puzzle, to compare across pages.
export const puzzleInPage = () => ({
  given: pu.pu_q.number,
  answers: Object.keys(pu.pu_a.number).length,
  gridtype: pu.gridtype,
  solveMode: pu.mmode === 'solve',
  // The answer check: the ticked boxes of Penpa+'s table, and whether the page holds an answer to check against.
  checks: [...document.querySelectorAll('#answersetting .solcheck:checked, #answersetting .solcheck_or:checked')].map((box) => box.id),
  hasSolution: Boolean(pu.solution)
})

export const answerCellInPage = (index) => String(pu.centerlist[index])
export const answerKeysInPage = () => Object.keys(pu.pu_a.number)
