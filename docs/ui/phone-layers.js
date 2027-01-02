// The Problem / Solution switch of the phone's Setter page, and what the Solution does that the Problem does not: the page's look, and
// a typed digit moving on to the next cell.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el } = window.uiKit
  const { LitElement, html } = window.lit

  const LAYERS = [['problem', 'Problem'], ['solution', 'Solution']]
  const TICK = html`<svg class="ph-tick" viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 8.5l3.7 3.7 7.3-8"/></svg>`

  class PhoneLayers extends LitElement {
    constructor () {
      super()
      window.engineController(this, 'change')
    }

    createRenderRoot () { return this }

    show (layer) {
      // What was picked on one layer is not what is typed into on the other.
      engine.stopPicking()
      engine.setLayer(layer)
      window.updateNow(this)
    }

    render () {
      const shown = engine.getLayer()
      return LAYERS.map(([layer, name]) => html`<button type="button" class="ph-layer" aria-pressed=${String(layer === shown)} @click=${() => this.show(layer)}>${layer === 'solution' && layer === shown ? TICK : ''}${name}</button>`)
    }

    updated () {
      this.closest('.ph-page').classList.toggle('is-solution', engine.getLayer() === 'solution')
    }
  }
  customElements.define('ph-layers', PhoneLayers)

  const isInside = (cell, box) => cell.left >= box.left && cell.right <= box.right && cell.top >= box.top && cell.bottom <= box.bottom
  const isUnder = (cell, box) => cell.left < box.right && box.left < cell.right && cell.top < box.bottom && box.top < cell.bottom

  // A zoomed board scrolls only when the cell is out of sight, which under Fit it is too.
  function keepInView (board) {
    const cell = engine.getFocusRect()
    const view = board.getBoundingClientRect()
    const fit = board.parentElement.querySelector('.ph-fit:not([hidden])')
    if (cell && (!isInside(cell, view) || (fit && isUnder(cell, fit.getBoundingClientRect())))) {
      board.scrollBy((cell.left + cell.right - view.left - view.right) / 2, (cell.top + cell.bottom - view.top - view.bottom) / 2)
    }
  }

  // `host` is the frame's row over the board.
  function mount (host, board) {
    const layers = el('ph-layers')
    host.append(layers)
    layers.performUpdate()
    return {
      // What a key has typed: a digit moves the Solution's cursor on.
      onText (text) {
        if (/^\d$/.test(text) && engine.moveCursorOn()) {
          keepInView(board)
        }
      }
    }
  }

  window.phoneLayers = { mount }
})()
