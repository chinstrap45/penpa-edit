// The phone page's Try. Keep and Discard are in a strip under the board where the keys leave it room; elsewhere the bar takes the Try's
// colour, and Try opens them in a sheet.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el } = window.uiKit
  const { createTrialRun } = window.trial
  const { LitElement, html } = window.lit
  const TRIAL_RULE = 'Keep or discard all you do next'

  const ruleLine = () => html`<span class="ph-trial-what">${TRIAL_RULE}</span>`
  const actButton = (name, act, look, isDisabled = false) =>
    html`<button type="button" class=${name.startsWith('Discard') ? `${look} is-discard` : look} ?disabled=${isDisabled} @click=${act}>${name}</button>`

  class PhoneTrial extends LitElement {
    constructor () {
      super()
      window.engineController(this, 'change', 'timer')
      // `page` holds the sizes phone.css sets, `keys` is the room the strip and the keys share, and `button` is the bar's
      // Try. While `isBoardHidden()` every button is off.
      this.page = null
      this.keys = null
      this.button = null
      this.isBoardHidden = null
      this.run = createTrialRun({ historyLength: () => engine.getState().historyLength, undoTo: engine.undoTo, onChange: () => this.requestUpdate() })
      this.isStrip = false
      this.hadFocus = false
    }

    createRenderRoot () { return this }

    px (name) { return parseFloat(getComputedStyle(this.page).getPropertyValue(name)) }

    hasRoom () { return this.keys.clientHeight - this.px('--ph-note') - this.px('--ph-hint') >= this.px('--ph-keys-min') + this.px('--ph-trial-strip') }

    isInBar () { return this.page.classList.contains('is-trial-in-bar') }

    title () { return `Trial ${this.run.depth}` }

    press () {
      if (this.isInBar()) {
        this.openPanel()
      } else {
        this.run.try()
      }
    }

    openPanel () {
      const { keep, discard, keepAll, discardAll, depth } = this.run
      const rows = [['Keep', keep], ['Discard', discard], ...(depth > 1 ? [['Keep all', keepAll], ['Discard all', discardAll]] : []), ['Another Try', this.run.try]]
      window.phoneSheet.open(this.title(), [ruleLine(), ...rows.map(([name, act]) => actButton(name, () => {
        window.phoneSheet.close()
        act()
      }, 'ph-row'))])
    }

    willUpdate () {
      // The time then has Try's place, and with it the way to Keep and Discard.
      if (engine.getTimer().solved && this.run.depth) {
        this.run.keepAll()
      }
      this.isStrip = this.run.depth > 0 && this.hasRoom()
      this.hadFocus = this.contains(document.activeElement)
    }

    render () {
      const isHidden = this.isBoardHidden()
      const { keep, discard } = this.run
      return html`<div class="ph-trial" role="group" aria-label="Trial" ?hidden=${!this.isStrip}><span class="ph-trial-label"><span class="ph-trial-depth">${this.title()}</span>${ruleLine()}</span>${actButton('Keep', keep, 'ph-trial-act', isHidden)}${actButton('Discard', discard, 'ph-trial-act', isHidden)}</div>`
    }

    updated () {
      const isOn = this.run.depth > 0
      this.page.classList.toggle('has-trial-strip', this.isStrip)
      this.page.classList.toggle('is-trial-in-bar', isOn && !this.isStrip)
      this.button.disabled = this.isBoardHidden()
      if (this.isInBar()) {
        this.button.setAttribute('aria-haspopup', 'dialog')
        this.button.setAttribute('aria-description', `${this.title()} is on`)
      } else {
        this.button.removeAttribute('aria-haspopup')
        this.button.removeAttribute('aria-description')
      }
      // A focused button that has just been hidden would leave the focus on the page.
      if (this.hadFocus && document.activeElement.closest('[hidden]')) {
        this.button.focus()
      }
    }

    // Now, not in Lit's own turn: for a change of the page that the strip is measured against.
    refresh () {
      this.requestUpdate()
      this.performUpdate()
    }

    clear () {
      this.run.clear()
      this.refresh()
    }
  }
  customElements.define('ph-trial', PhoneTrial)

  // The arguments are those the element's constructor names.
  function mount (page, keys, button, isBoardHidden) {
    const trial = el('ph-trial')
    Object.assign(trial, { page, keys, button, isBoardHidden })
    engine.on('change', () => trial.run.sync())
    button.addEventListener('click', () => trial.press())
    new ResizeObserver(() => trial.requestUpdate()).observe(keys)
    keys.append(trial)
    trial.performUpdate()
    return trial
  }

  window.phoneTry = { mount }
})()
