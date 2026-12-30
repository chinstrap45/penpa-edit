// The phone page's notes over the keys: what is not being saved, and under it error-notice.js's notice. The board gives them their room.
(function () {
  'use strict'

  const { LitElement, html, repeat } = window.lit

  const KEEP_OPEN = 'Keep the page open until you finish.'
  let onRoom = () => {}

  const part = (name) => document.querySelector(`.ph-${name}`)

  // The board gives the note its room, so the keys keep theirs.
  function fitNote () {
    const height = ['note', 'error'].reduce((sum, name) => sum + (part(name)?.offsetHeight ?? 0), 0)
    part('page').style.setProperty('--ph-note', `${height}px`)
    onRoom()
  }

  // The note itself, so that what stands after it follows it.
  class PhoneNote extends LitElement {
    static properties = { texts: { attribute: false } }

    constructor () {
      super()
      this.texts = []
    }

    createRenderRoot () { return this }

    render () {
      // What to do about them stands last.
      const lines = [...this.texts].sort((a, b) => (a === KEEP_OPEN) - (b === KEEP_OPEN))
      return repeat(lines, (text) => text, (text) => html`<span>${`${text} `}</span>`)
    }
  }
  customElements.define('ph-note', PhoneNote)

  // Each once.
  function tell (text) {
    let note = part('note')
    if (note?.texts.includes(text)) {
      return
    }
    const isNew = note === null
    if (isNew) {
      note = document.createElement('ph-note')
      note.className = 'ph-note'
      note.setAttribute('role', 'alert')
      note.setAttribute('aria-atomic', 'false')
      part('keys').prepend(note)
    }
    note.texts = [...note.texts, text]
    // Now, not in Lit's own turn: the note is measured in this one.
    note.performUpdate()
    if (isNew) {
      new ResizeObserver(fitNote).observe(note)
    }
    fitNote()
  }

  function sayNotSaved (what) {
    tell(`${what} being saved in this browser.`)
    tell(KEEP_OPEN)
  }

  window.errorNotice.mount((node) => {
    node.classList.add('ph-error')
    part('keys').prepend(node)
    part('note')?.after(node)
    // In the next frame: a size changed inside a ResizeObserver's own callback is reported as a page error.
    new ResizeObserver(() => requestAnimationFrame(fitNote)).observe(node)
  })

  // `hear()` is called each time the notes take or give back room.
  const watchRoom = (hear) => { onRoom = hear }

  window.phoneNotes = { tell, sayNotSaved, watchRoom }
})()
