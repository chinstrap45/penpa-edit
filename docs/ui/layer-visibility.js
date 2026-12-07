// The Setter page's "Show solution" box (#732): Penpa+'s Visibility, which hides the Solution layer while the Problem is drawn. On the Solution
// layer the answer always shows, so the box is off limits there. Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, onDeskReady } = window.uiKit

  onDeskReady(({ bar }) => {
    if (!engine.isSetterPage) {
      return
    }

    const box = el('input', { type: 'checkbox' })
    const label = el('label', { class: 'ui-show-solution' }, [box, 'Show solution'])
    box.addEventListener('change', () => engine.setSolutionShown(box.checked))
    const render = () => {
      const onSolution = engine.getLayer() === 'solution'
      box.checked = engine.getSolutionShown()
      box.disabled = onSolution
      label.title = onSolution ? 'The solution always shows while you draw it' : 'Hide the solution while you draw the problem'
    }
    engine.ignoreChangesIn(label)
    bar.querySelector('.ui-layer-switch').after(label)
    engine.on('change', render)
    render()
  })
})()
