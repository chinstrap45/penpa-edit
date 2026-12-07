// The Setter page's Tab set dialog (#733): which of Penpa+'s modes the links carry to solvers, a box each, written as it is ticked.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, onDeskReady, textButton } = window.uiKit

  onDeskReady(({ bar }) => {
    if (!engine.isSetterPage) {
      return
    }

    const list = el('div', { class: 'ui-tab-set-list' })
    const none = el('wa-button', { slot: 'footer', appearance: 'filled', variant: 'neutral' }, ['Untick all'])
    const dialog = el('wa-dialog', { label: 'Tab set', class: 'ui-tab-set' }, [
      el('p', { class: 'ui-share-hint' }, ['The tools solvers get with the puzzle: Penpa+ offers them only these, and the solve page pins these first. With none ticked, solvers get every tool.']),
      list, none,
      el('wa-button', { slot: 'footer', appearance: 'plain', 'data-dialog': 'close' }, ['Close'])
    ])
    engine.ignoreChangesIn(dialog)

    const boxes = () => [...list.querySelectorAll('input')]
    const write = () => engine.setTabSet(boxes().filter((box) => box.checked).map((box) => box.value))

    function show () {
      list.replaceChildren(...engine.getTabChoices().map(({ name, label, chosen }) => {
        const box = el('input', { type: 'checkbox', value: name })
        box.checked = chosen
        box.addEventListener('change', write)
        return el('label', {}, [box, label])
      }))
    }

    none.addEventListener('click', () => {
      boxes().forEach((box) => { box.checked = false })
      write()
    })

    bar.append(textButton('Tab set', 'Choose the tools solvers get with the puzzle', () => {
      show()
      dialog.open = true
    }).node)
    bar.after(dialog)
  })
})()
