// New grid's one call, for the Setter page's dialog and the phone's.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  // `engine.newGrid`'s result, with a grid that could not be made said in `message`.
  async function makeGrid (type, values, options) {
    // A grid that could not be kept does not reload the page, so a Pick left going would stay.
    window.boardCoordinates.endPick()
    try {
      return await engine.newGrid(type, values, options)
    } catch (err) {
      return { created: false, message: `Could not make this grid: ${err.message}` }
    }
  }

  window.makeGrid = makeGrid
})()
