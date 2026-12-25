// The Setter page's Transform dialog (#731): turn and flip the grid, with Undo for the last turn or flip, and place the board on the page.
// The actions are read from `engine.listTransforms()`. Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, onDeskReady } = window.uiKit
  const { fitBoard } = window.boardView

  const NOTHING_TO_UNDO = 'There is nothing to undo.'

  onDeskReady(({ bar }) => {
    const status = el('p', { class: 'ui-transform-note', role: 'status' })
    const transforms = engine.listTransforms()
    const buttons = transforms.map(({ action, label }) => {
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
    const group = (id, title, nodes) => el('div', { role: 'group', 'aria-labelledby': id }, [
      el('h3', { id, class: 'ui-sub' }, [title]), el('div', { class: 'ui-transform-actions' }, nodes)])
    const buttonsThat = (turns) => buttons.filter((button, i) => transforms[i].turns === turns)
    const dialog = el('wa-dialog', { label: 'Transform', class: 'ui-transform' }, [
      group('ui-transform-turns', 'Turn and flip the grid', [...buttonsThat(true), undo]),
      group('ui-transform-place', 'Place on the page', buttonsThat(false)), status,
      el('wa-button', { slot: 'footer', appearance: 'plain', 'data-dialog': 'close' }, ['Close'])])

    window.setterBar.onChoose('Transform', () => {
      status.textContent = ''
      dialog.open = true
    })
    bar.after(dialog)
  })
})()
