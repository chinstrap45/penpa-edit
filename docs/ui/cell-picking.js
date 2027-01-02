// Picking cells on the phone page: the check beside the keys that ends it, with how many are picked, All, which picks every cell, and Back
// to end it. And the one line that says a cell can be held.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el } = window.uiKit
  const { LitElement, html, nothing } = window.lit

  const HINT_DONE_SETTING = 'holdHintDone'
  // Who has typed this many knows how the page works.
  const DIGITS_TO_HINT_DONE = 10
  const DOUBLE_TAP_MS = 400
  const MODIFIERS = ['Shift', 'Control', 'Alt', 'Meta']

  let isHintDone = settingsStore.get(HINT_DONE_SETTING) === true
  let digitsTyped = 0

  function endHint () {
    isHintDone = true
    settingsStore.set(HINT_DONE_SETTING, true)
  }

  // The check and All, over the keys and modes while cells are picked.
  class PhonePickingButtons extends LitElement {
    constructor () {
      super()
      window.engineController(this, 'change')
      this.releaseBack = null
      // As last shown.
      this.picked = null
      this.lastPress = null
    }

    createRenderRoot () { return this }

    // A click where the two are or were, soon after one of them was pressed.
    takesSecondTap (e) {
      const { at, left, top, right, bottom } = this.lastPress ?? {}
      const isThere = e.clientX >= left && e.clientX <= right && e.clientY >= top && e.clientY <= bottom
      // A click from the keyboard has no `detail`.
      return isThere && e.detail > 0 && e.timeStamp - at < DOUBLE_TAP_MS
    }

    keepPress (e) {
      const { left, top, right, bottom } = e.currentTarget.parentElement.getBoundingClientRect()
      this.lastPress = { at: e.timeStamp, left, top, right, bottom }
    }

    selectAll (e) {
      this.keepPress(e)
      engine.selectAllCells()
    }

    end (e) {
      this.keepPress(e)
      // The two go away, and the keys come next.
      this.closest('.ph-play').querySelector('.ph-pad').focus({ preventScroll: true })
      engine.stopPicking()
    }

    willUpdate () {
      const isPicking = engine.isPicking()
      if (isPicking && !this.releaseBack) {
        this.releaseBack = window.phoneBack.watch(() => engine.stopPicking())
      } else if (!isPicking && this.releaseBack) {
        this.releaseBack()
        this.releaseBack = null
      }
      if (isPicking) {
        this.picked = engine.countSelected()
      }
    }

    render () {
      const { picked } = this
      const label = picked === null ? nothing : `Done, ${picked} ${picked === 1 ? 'cell' : 'cells'} picked`
      const check = html`<button type="button" class="ph-check" aria-label=${label} @click=${this.end}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 8.5l3.7 3.7 7.3-8"/></svg><span>${picked}</span></button>`
      const all = html`<button type="button" class="ph-all" aria-label="Select all cells" @click=${this.selectAll}>All</button>`
      return html`<div class="ph-picking" ?hidden=${!engine.isPicking()}>${check}${all}</div>`
    }
  }
  customElements.define('ph-picking-buttons', PhonePickingButtons)

  class PhoneHoldHint extends LitElement {
    constructor () {
      super()
      window.engineController(this, 'change')
      this.hasSelected = false
    }

    createRenderRoot () { return this }

    willUpdate () {
      if (engine.isPicking() && !isHintDone) {
        endHint()
      }
      this.hasSelected ||= engine.countSelected() > 0
    }

    render () {
      const isSaid = this.hasSelected && !isHintDone && engine.canPickCells() && !engine.getTimer().solved
      return html`<p class="ph-hint" role="status">${isSaid ? 'Hold a cell to pick more than one' : ''}</p>`
    }
  }
  customElements.define('ph-hold-hint', PhoneHoldHint)

  // `play` has the keys and the modes. The hint stands over it.
  function mount (play) {
    const buttons = el('ph-picking-buttons')
    // The second tap of a double tap would press what the check has just uncovered, or the check when it strays from All.
    play.addEventListener('click', (e) => {
      if (buttons.takesSecondTap(e)) {
        e.stopPropagation()
      }
    }, true)
    play.append(buttons)
    buttons.performUpdate()
    // Not on the page once it is done, but for the opening it is done in: the board and the keys would move.
    if (!isHintDone) {
      const hint = el('ph-hold-hint')
      play.before(hint)
      hint.performUpdate()
    }
  }

  // Of the page's keys and of a real keyboard's.
  function countDigit (text) {
    if (/^\d$/.test(text) && ++digitsTyped === DIGITS_TO_HINT_DONE && !isHintDone) {
      endHint()
    }
  }

  // Counted once Penpa+ has had the key, and only if it entered something. A digit typed with Shift is another character.
  function countTyped (e) {
    const digit = e.shiftKey ? e.code.replace(/^Digit/, '') : e.key
    const { historyLength } = engine.getState()
    setTimeout(() => {
      if (engine.getState().historyLength !== historyLength) {
        countDigit(digit)
      }
    })
  }

  // A real keyboard's keys type too, and end it. Escape is the browser's Back.
  function onKey (e) {
    if (e.type === 'keydown' && !e.repeat && engine.toolTakesText(engine.getTool())) {
      countTyped(e)
    }
    if (!engine.isPicking()) {
      return undefined
    }
    if (e.key === 'Escape') {
      return 'browser'
    }
    if (e.type === 'keydown' && !MODIFIERS.includes(e.key)) {
      engine.stopPicking()
    }
    return undefined
  }

  window.cellPicking = { mount, onKey, countDigit }
})()
