// The board of buttons that add and remove rows and columns, one pair on each side of the grid's size.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el } = window.uiKit

  const SIDE_LABELS = {
    top: { add: 'Add a row above', remove: 'Remove the row above' },
    bottom: { add: 'Add a row below', remove: 'Remove the row below' },
    left: { add: 'Add a column on the left', remove: 'Remove the column on the left' },
    right: { add: 'Add a column on the right', remove: 'Remove the column on the right' }
  }

  const kindOf = (change) => (change > 0 ? 'add' : 'remove')
  const refusalOf = (changes, side, change) => changes.sides[side][kindOf(change)]

  // `makeButton(children)` makes one of the page's own buttons. `show()` draws the size as it is now.
  function createSizeBoard (makeButton) {
    const size = el('div', { class: 'ui-size-board' })
    const status = el('p', { class: 'ui-size-note', role: 'status' })
    const buttons = []

    // A refused button stays pressable, so a press can say why. Its screen-reader name ends with the reason, since wa-button
    // keeps `aria-disabled` off the button inside it.
    function sideButton (side, change, content) {
      const name = el('span', { class: 'ui-sr-only' })
      const node = makeButton([el('span', { 'aria-hidden': 'true' }, [content]), name])
      node.addEventListener('click', () => press(side, change))
      buttons.push({ node, name, label: SIDE_LABELS[side][kindOf(change)], side, change })
      return node
    }
    const sideGroup = (side) => el('div', { class: `ui-size-side ui-size-${side}` }, [sideButton(side, -1, '\u2212'), sideButton(side, 1, '+')])
    const grid = el('div', { class: 'ui-size-grid' }, [sideGroup('top'), sideGroup('left'), size, sideGroup('right'), sideGroup('bottom')])

    // It says why nothing can change, for a New grid whose save failed and left the page up.
    function show (message = '') {
      const changes = engine.getSizeChanges()
      size.textContent = changes.unavailable ? '' : `${changes.columns} \u00d7 ${changes.rows}`
      buttons.forEach(({ node, name, label, side, change }) => {
        const refusal = refusalOf(changes, side, change)
        node.toggleAttribute('data-refused', refusal !== null)
        name.textContent = refusal === null ? label : `${label}: ${refusal}`
      })
      status.textContent = changes.unavailable ?? message
    }

    function press (side, change) {
      const refusal = refusalOf(engine.getSizeChanges(), side, change)
      if (refusal !== null) {
        show(refusal)
        return
      }
      engine.changeSize(side, change)
      window.boardView.fitBoard()
      show()
    }

    return { nodes: [grid, status], show: () => show() }
  }

  window.sizeBoard = { createSizeBoard }
})()
