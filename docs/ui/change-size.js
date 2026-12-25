// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, iconButton, onDeskReady } = window.uiKit
  const { fitBoard } = window.boardView

  const TITLE = 'Add or remove rows and columns'
  // A grid with a plus beside it, so it does not read as a zoom control.
  const ICON = '<path stroke-width="1.4" d="M1.5 1.5h8v8h-8zM5.5 1.5v8M1.5 5.5h8M12.8 10v5.2M10.2 12.6h5.2"/>'

  const SIDE_LABELS = {
    top: { add: 'Add a row above', remove: 'Remove the row above' },
    bottom: { add: 'Add a row below', remove: 'Remove the row below' },
    left: { add: 'Add a column on the left', remove: 'Remove the column on the left' },
    right: { add: 'Add a column on the right', remove: 'Remove the column on the right' }
  }

  const kindOf = (change) => (change > 0 ? 'add' : 'remove')
  const refusalOf = (changes, side, change) => changes.sides[side][kindOf(change)]

  onDeskReady(({ cards }) => {
    // Only a grid of square cells can change size. A page changes its grid's type only through New grid, which reloads it;
    // `show` still says why nothing can change, for a New grid whose save failed and left the page up.
    if (engine.getSizeChanges().unavailable !== null) {
      return
    }
    const size = el('div', { class: 'ui-size-board' })
    const status = el('p', { class: 'ui-size-note', role: 'status' })
    const buttons = []

    // A refused button stays pressable, so pressing it can say why; it is dimmed (`data-refused`) and its name to screen
    // readers ends with the reason, since wa-button keeps `aria-disabled` off the button inside it.
    function sideButton (side, change, content) {
      const name = el('span', { class: 'ui-sr-only' })
      const node = el('wa-button', { appearance: 'filled', variant: 'neutral', size: 's' }, [el('span', { 'aria-hidden': 'true' }, [content]), name])
      node.addEventListener('click', () => press(side, change))
      buttons.push({ node, name, label: SIDE_LABELS[side][kindOf(change)], side, change })
      return node
    }
    const sideGroup = (side) => el('div', { class: `ui-size-side ui-size-${side}` }, [sideButton(side, -1, '\u2212'), sideButton(side, 1, '+')])

    const dialog = el('wa-dialog', { label: TITLE }, [
      el('div', { class: 'ui-size-grid' }, [sideGroup('top'), sideGroup('left'), size, sideGroup('right'), sideGroup('bottom')]),
      status
    ])
    document.querySelector('.ui-root').append(dialog)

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
      fitBoard()
      show()
    }

    // An icon, so the Board card's header keeps room for its tool name.
    const open = iconButton(ICON, TITLE, () => {
      show()
      dialog.open = true
    })
    open.node.classList.add('ui-change-size')
    cards.board.head.prepend(open.node)
  })
})()
