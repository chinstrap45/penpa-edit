// The Puzzle sheet of the phone's Setter page: what is done with the puzzle as a whole.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { phoneNewGrid, phoneSheet } = window
  const { buttonRow } = window.phoneRows

  const open = () => phoneSheet.open('Puzzle', [buttonRow(phoneNewGrid.TITLE, phoneNewGrid.open)])

  window.phonePuzzle = { open }
})()
