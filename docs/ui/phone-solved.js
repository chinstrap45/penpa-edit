// What the phone page shows of a solve: the message, and from then on the time in Try's place.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { clockText, el, solvedText } = window.uiKit
  const { LitElement, html } = window.lit

  function openMessage ({ title, message }) {
    window.phoneSheet.open('Puzzle solved', [
      title ? html`<p class="ph-solved-title">${title}</p>` : '',
      // The clock stopped at the solve, so it reads the time the solve took.
      html`<p class="ph-solved-title">${solvedText(engine.getTimer().seconds)}</p>`,
      html`<p class="ph-solved-message">${message}</p>`,
      html`<ph-replay></ph-replay>`
    ])
  }

  class PhoneSolvedTime extends LitElement {
    constructor () {
      super()
      window.engineController(this, 'timer')
      // The bar's Try, whose place the time takes.
      this.button = null
    }

    createRenderRoot () { return this }

    render () {
      const { solved, seconds } = engine.getTimer()
      return html`<div class="ph-time" role="timer" aria-label="Solved in" ?hidden=${!solved}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.5 3.5L13 4.5"/></svg><span>${clockText(seconds)}</span></div>`
    }

    updated () {
      this.button.hidden = engine.getTimer().solved
    }
  }
  customElements.define('ph-solved-time', PhoneSolvedTime)

  function mount (tryButton) {
    const time = el('ph-solved-time')
    time.button = tryButton
    tryButton.after(time)
    time.performUpdate()
    engine.on('solved', openMessage)
  }

  window.phoneSolved = { mount }
})()
