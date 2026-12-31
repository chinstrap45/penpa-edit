// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { dialog: closeDialog, el, onDeskReady } = window.uiKit
  const { fitBoard } = window.boardView

  const NOTHING_TO_UNDO = 'There is nothing to undo.'

  onDeskReady(({ root }) => {
    const status = el('p', { class: 'ui-transform-note', role: 'status' })
    const transforms = engine.listTransforms()
    const buttons = transforms.map(({ action, label }) => {
      const button = el('wa-button', { appearance: 'filled', variant: 'neutral' }, [label])
      button.addEventListener('click', () => {
        engine.transform(action)
        fitBoard()
        status.textContent = ''
        showUseless()
      })
      return button
    })
    const undo = el('wa-button', { appearance: 'filled', variant: 'neutral' }, ['Undo'])
    undo.addEventListener('click', () => {
      status.textContent = engine.undoTransform() ? '' : NOTHING_TO_UNDO
      fitBoard()
      showUseless()
    })
    // Asked only as the dialog opens and after a press: asking redraws the board, and nothing else changes it under a modal dialog.
    const showUseless = () => buttons.forEach((button, i) => { button.disabled = !engine.canTransform(transforms[i].action) })
    const group = (id, title, nodes) => el('div', { role: 'group', 'aria-labelledby': id }, [
      el('h3', { id, class: 'ui-sub' }, [title]), el('div', { class: 'ui-transform-actions' }, nodes)])
    const buttonsThat = (turns) => buttons.filter((button, i) => transforms[i].turns === turns)
    const dialog = closeDialog({
      label: 'Transform',
      className: 'ui-transform',
      children: [
        group('ui-transform-turns', 'Turn and flip the grid', [...buttonsThat(true), undo]),
        group('ui-transform-place', 'Place on the page', buttonsThat(false)), status
      ]
    })

    window.setterBar.onChoose('Transform', () => {
      status.textContent = ''
      showUseless()
      dialog.open = true
    })
    root.append(dialog)
  })
})()
