// The phone page's Rules, its message with no puzzle, the cover while the solve is paused and Fit.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, SAMPLE_PUZZLE } = window.uiKit
  const { answerCheckText, hasRules, show: showRules } = window.rulesCard
  const { boardView, phoneLink } = window
  const { LitElement, html, nothing } = window.lit

  class PhoneRules extends LitElement {
    createRenderRoot () { return this }

    render () {
      const { author, rules } = engine.getInfo()
      const text = el('div', { class: 'ph-rules' })
      if (hasRules(rules)) {
        showRules(text, rules)
      } else {
        text.append('This puzzle came with no rules.')
      }
      return [author ? html`<p class="ph-author">by ${author}</p>` : nothing, text, html`<p class="ph-answer-check">${answerCheckText(engine.hasAnswerCheck())}</p>`]
    }
  }
  customElements.define('ph-rules', PhoneRules)

  const openRules = () => window.phoneSheet.open(engine.getInfo().title || 'Rules', [el('ph-rules')])

  // What takes the board's place with no puzzle on it, with the box for a link.
  class PhoneMessage extends LitElement {
    // `isFront` is the page with no link: it offers a sample puzzle and Penpa+'s site.
    static properties = { heading: {}, text: {}, recent: { attribute: false }, offersLast: { type: Boolean }, isFront: { type: Boolean } }

    constructor () {
      super()
      this.recent = nothing
      this.form = phoneLink.createForm()
    }

    createRenderRoot () { return this }

    render () {
      const last = this.offersLast
        ? html`<button type="button" class="ph-text" @click=${() => location.assign(location.pathname)}>Open your last puzzle</button>`
        : nothing
      const sample = this.isFront
        ? html`<button type="button" class="ph-text" @click=${() => window.penpaLink.openHere(SAMPLE_PUZZLE)}>Try a sample puzzle</button>`
        : nothing
      // Upstream's address itself: index.html would send a phone back here.
      const penpa = this.isFront
        ? html`<a class="ph-text ph-penpa" href=${window.penpaLink.upstreamAddress('')}>Open Penpa+</a>`
        : nothing
      return [
        html`<div class="ph-message" role="alert"><h1>${this.heading}</h1><p>${this.text}</p></div>`,
        html`<div class="ph-message-link">${this.form}${last}${sample}${penpa}</div>`,
        this.recent
      ]
    }
  }
  customElements.define('ph-message', PhoneMessage)

  // Over the board and the keys while the solver's own pause is on.
  class PhonePaused extends LitElement {
    constructor () {
      super()
      window.engineController(this, 'timer')
    }

    createRenderRoot () { return this }

    render () {
      return html`<section class="ph-paused" aria-label="Paused" ?hidden=${!engine.getTimer().covered}><h2>Paused</h2><button type="button" class="ph-resume" @click=${() => engine.startTimer()}>Resume</button></section>`
    }

    updated () {
      this.parentElement.classList.toggle('is-paused', engine.getTimer().covered)
    }
  }
  customElements.define('ph-paused', PhonePaused)

  class PhoneFit extends LitElement {
    constructor () {
      super()
      // Add or remove rows and columns fits the board again.
      window.engineController(this, 'change')
    }

    createRenderRoot () { return this }

    fit () {
      boardView.fitBoard()
      // Now: the board's scroll room depends on whether Fit shows.
      window.updateNow(this)
    }

    render () {
      return html`<button type="button" class="ph-fit" ?hidden=${boardView.zoomedCellPx() === null} @click=${this.fit}>Fit</button>`
    }
  }
  customElements.define('ph-fit', PhoneFit)

  // On the page before `bar`.
  function mountPause (bar) {
    const cover = el('ph-paused')
    bar.before(cover)
    cover.performUpdate()
  }

  function mountFit (board) {
    const fit = el('ph-fit')
    board.after(fit)
    fit.performUpdate()
    return fit
  }

  window.phoneScreens = { openRules, mountPause, mountFit }
})()
