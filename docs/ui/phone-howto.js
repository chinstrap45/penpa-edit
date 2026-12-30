// The phone page's How to sheet: what a finger can do that nothing on the screen says.
(function () {
  'use strict'

  const { el } = window.uiKit
  const { LitElement, html } = window.lit

  const LINES = [
    ['Pick many cells', 'Hold a cell, then tap or drag over others to add them or take them out. The check beside the keys ends it, and so does typing.'],
    ['Zoom', 'Spread two fingers on the board, and move both to scroll. Fit shows the whole board again.'],
    ['Colours, sizes and styles', 'Tap the tool you are using once more. The arrow on it says it has some.'],
    ['Unpin a tool', 'Hold it beside the keys. Its name is there too. Tools has every tool, to pin or to use.']
  ]

  class PhoneHowTo extends LitElement {
    createRenderRoot () { return this }

    render () {
      return html`<dl class="ph-howto">${LINES.map(([name, text]) => html`<dt>${name}</dt><dd>${text}</dd>`)}</dl>`
    }
  }
  customElements.define('ph-howto', PhoneHowTo)

  const open = () => window.phoneSheet.open('How to', [el('ph-howto')])

  window.phoneHowTo = { open }
})()
