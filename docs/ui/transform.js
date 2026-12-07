// The Setter page's Transform dialog (#731): turn and flip the grid, move the board to the middle, fit the window to it, and Undo the last turn or flip.
// The actions are read from `engine.listTransforms()`. Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, onDeskReady, textButton } = window.uiKit
  const { fitBoard } = window.boardView

  const NOTHING_TO_UNDO = 'There is nothing to undo.'

  onDeskReady(({ bar }) => {
    if (!engine.isSetterPage) {
      return
    }

    const status = el('p', { class: 'ui-transform-note', role: 'status' })
    const buttons = engine.listTransforms().map(({ action, label }) => {
      const button = el('wa-button', { appearance: 'filled', variant: 'neutral' }, [label])
      button.addEventListener('click', () => {
        engine.transform(action)
        fitBoard()
        status.textContent = ''
      })
      return button
    })
    const undo = el('wa-button', { appearance: 'filled', variant: 'neutral' }, ['Undo'])
    undo.addEventListener('click', () => {
      status.textContent = engine.undoTransform() ? '' : NOTHING_TO_UNDO
      fitBoard()
    })
    const dialog = el('wa-dialog', { label: 'Transform', class: 'ui-transform' }, [
      el('div', { class: 'ui-transform-actions' }, [...buttons, undo]), status,
      el('wa-button', { slot: 'footer', appearance: 'plain', 'data-dialog': 'close' }, ['Close'])])
    engine.ignoreChangesIn(dialog)

    bar.append(textButton('Transform', 'Turn or flip the whole grid, or move the board', () => {
      status.textContent = ''
      dialog.open = true
    }).node)
    bar.after(dialog)
  })
})()
