// The phone page's How to sheet: what a finger can do that nothing on the screen says.
(function () {
  'use strict'

  const { el } = window.uiKit

  const LINES = [
    ['Pick many cells', 'Hold a cell, then tap or drag over others to add them or take them out. The check beside the keys ends it, and so does typing.'],
    ['Zoom', 'Spread two fingers on the board, and move both to scroll. Fit shows the whole board again.'],
    ['Colours, sizes and styles', 'Tap the mode you are using once more. The arrow on it says it has some.'],
    ['Unpin a mode', 'Hold it beside the keys. Its name is there too. Tools has every mode, to pin or to use.']
  ]

  const open = () => window.phoneSheet.open('How to', [
    el('dl', { class: 'ph-howto' }, LINES.flatMap(([name, text]) => [el('dt', {}, [name]), el('dd', {}, [text])]))
  ])

  window.phoneHowTo = { open }
})()
