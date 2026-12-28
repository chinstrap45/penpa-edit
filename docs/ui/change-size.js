// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { CHANGE_SIZE_TITLE, el, onDeskReady } = window.uiKit

  onDeskReady(({ root }) => {
    const { nodes, show } = window.sizeBoard.createSizeBoard((children) => el('wa-button', { appearance: 'filled', variant: 'neutral', size: 's' }, children))
    const dialog = el('wa-dialog', { label: CHANGE_SIZE_TITLE }, nodes)
    root.append(dialog)
    window.changeSize = {
      open: () => {
        show()
        dialog.open = true
      }
    }
  })
})()
