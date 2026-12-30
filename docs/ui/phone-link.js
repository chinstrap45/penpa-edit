// Opens another puzzle on the phone page from a pasted link, which is read before the open puzzle is left.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el } = window.uiKit
  const { NOT_SAVED_QUESTION } = window.puzzleActions
  const { phoneSheet } = window
  const { LitElement, html, nothing } = window.lit

  const TITLE = 'Open a puzzle link'

  // The engine sends an edit link on to the Setter page's address.
  function goTo (data) {
    phoneSheet.closeAll()
    window.phoneBack.leave(() => window.penpaLink.openHere(data))
  }

  // The save finishes before the page is left, since one made on unload alone can lose the race.
  async function isProgressSaved () {
    try {
      return await engine.saveProgress()
    } catch (error) {
      console.warn('the progress could not be saved before another puzzle opens:', error)
      return false
    }
  }

  class PhoneLink extends LitElement {
    static properties = { problem: { state: true }, isBlank: { state: true } }

    constructor () {
      super()
      this.leave = goTo
      this.problem = ''
      this.isBlank = true
      engine.ignoreChangesIn(this)
    }

    createRenderRoot () { return this }

    onInput (e) {
      this.problem = ''
      this.isBlank = e.target.value.trim() === ''
    }

    onSubmit (e) {
      e.preventDefault()
      const text = e.target.querySelector('input').value.trim()
      if (text === '') {
        return
      }
      let read
      try {
        read = engine.readLink(text)
      } catch (error) {
        console.warn('the link could not be read:', error)
        read = { message: 'This link could not be opened.' }
      }
      if (read.data === undefined) {
        this.problem = read.message
        return
      }
      this.leave(read.data)
    }

    render () {
      return html`<form class="ph-link" @submit=${this.onSubmit}><div class="ph-link-line"><input type="text" class="ph-field" aria-label="Puzzle link" placeholder="https://…" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go" @input=${this.onInput}><button type="submit" class="ph-text" ?disabled=${this.isBlank}>Open</button></div><p class="ph-link-problem" role="alert">${this.problem || nothing}</p><p class="ph-link-note">Takes Penpa+, puzz.link, pzv.jp and pzprxs links.</p></form>`
    }
  }
  customElements.define('ph-link', PhoneLink)

  // `leave(data)` opens the puzzle a link that could be read holds.
  function createForm (leave = goTo) {
    const form = el('ph-link')
    form.leave = leave
    return form
  }

  async function leaveOpenPuzzle (data) {
    if (await isProgressSaved()) {
      goTo(data)
      return
    }
    phoneSheet.ask({
      ...NOT_SAVED_QUESTION,
      text: 'Saving in this browser is off or did not work, so what you entered on this puzzle is lost when another one opens.',
      onConfirm: () => {
        engine.agreeToLoseUnsaved()
        goTo(data)
      }
    })
  }

  const open = () => phoneSheet.open(TITLE, [createForm(leaveOpenPuzzle)])

  window.phoneLink = { TITLE, createForm, goTo, leaveOpenPuzzle, open }
})()
