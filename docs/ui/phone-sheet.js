// The phone page's sheets. One opened from another hides it until it closes. A modal `<dialog>` keeps every tap and key off the page
// under it, and Back closes the one on top (phone-back.js).
(function () {
  'use strict'

  const { el, icon16, CROSS_PATH } = window.uiKit
  const { LitElement, html } = window.lit

  const CLOSE_ICON = icon16(CROSS_PATH)

  function isOutside ({ clientX: x, clientY: y }, node) {
    const { left, right, top, bottom } = node.getBoundingClientRect()
    return x < left || x > right || y < top || y > bottom
  }

  const openSheets = () => [...document.querySelectorAll('.ph-sheet[open]')].map((dialog) => dialog.parentElement)

  // Each open sheet's release of its Back.
  const releases = new WeakMap()

  function closeOne (sheet) {
    // Now, not on `close`, which comes a task later: a sheet opened in this one would then move history twice.
    releases.get(sheet)()
    sheet.querySelector('dialog').close()
    sheet.remove()
  }

  const close = () => openSheets().slice(-1).forEach(closeOne)
  const closeAll = () => openSheets().reverse().forEach(closeOne)

  // The `<dialog>` of one sheet, with `content`, the caller's nodes and templates, in its body.
  class PhoneSheet extends LitElement {
    static properties = { heading: {}, content: { attribute: false } }

    createRenderRoot () { return this }

    // A tap on the backdrop is a click on the dialog itself. `closedby="any"` would do this, but Safari lacks it.
    onClick (e) {
      if (e.target === e.currentTarget && isOutside(e, e.currentTarget)) {
        close()
      }
    }

    onClose () {
      releases.get(this)()
      this.remove()
    }

    render () {
      return html`<dialog class="ph-sheet" aria-label=${this.heading} tabindex="-1" @click=${this.onClick} @close=${this.onClose}><div class="ph-sheet-head"><h2 class="ph-sheet-title">${this.heading}</h2><button type="button" class="ph-close" aria-label="Close" .innerHTML=${CLOSE_ICON} @click=${close}></button></div><div class="ph-sheet-body">${this.content}</div></dialog>`
    }
  }
  customElements.define('ph-sheet', PhoneSheet)

  // What every sheet says under its title, once `keepSaying` has given it: a sheet hides the page's own note.
  let standing = null

  function sayOn (sheet) {
    const line = el('p', { class: 'ph-sheet-note', role: 'alert' }, [standing])
    sheet.querySelector('.ph-sheet-head').after(line)
  }

  // For what is said once and stays so, on the open sheets and on each one opened later.
  function keepSaying (text) {
    standing = text
    openSheets().forEach(sayOn)
  }

  function open (title, children) {
    const sheet = el('ph-sheet')
    sheet.heading = title
    sheet.content = children
    releases.set(sheet, window.phoneBack.watchDialog(() => closeOne(sheet)))
    engine.ignoreChangesIn(sheet)
    document.body.append(sheet)
    // Now, not in Lit's own turn: the dialog opens in this one, and the caller's content is on the page when this returns.
    sheet.performUpdate()
    if (standing !== null) {
      sayOn(sheet)
    }
    const dialog = sheet.querySelector('dialog')
    dialog.showModal()
    // The browser focuses Close and draws its ring; the sheet itself takes the focus instead.
    dialog.focus()
  }

  // Takes what ui-kit.js's `confirmDialog` takes.
  function ask ({ label, text, cancel, confirm, onConfirm }) {
    const { button } = window.phoneRows.templates
    open(label, [
      html`<p class="ph-question">${text}</p>`,
      button(confirm, () => {
        close()
        onConfirm()
      }, { isDanger: true }),
      button(cancel, close)
    ])
  }

  window.phoneSheet = { open, keepSaying, close, closeAll, ask, isOpen: () => openSheets().length > 0 }
})()
