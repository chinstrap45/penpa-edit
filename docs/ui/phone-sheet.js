// The phone page's sheets. One opened from another hides it until it closes. A modal `<dialog>` keeps every tap and key off the page
// under it, and Back closes the one on top (phone-back.js).
(function () {
  'use strict'

  const { el } = window.uiKit

  const CLOSE_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/></svg>'

  function isOutside ({ clientX: x, clientY: y }, node) {
    const { left, right, top, bottom } = node.getBoundingClientRect()
    return x < left || x > right || y < top || y > bottom
  }

  const openSheets = () => [...document.querySelectorAll('.ph-sheet[open]')]

  // Each open sheet's release of its Back.
  const releases = new WeakMap()

  function closeOne (sheet) {
    // Now, not on `close`, which comes a task later: a sheet opened in this one would then move history twice.
    releases.get(sheet)()
    sheet.close()
    sheet.remove()
  }

  const close = () => openSheets().slice(-1).forEach(closeOne)
  const closeAll = () => openSheets().reverse().forEach(closeOne)

  function open (title, children) {
    const button = el('button', { type: 'button', class: 'ph-close', 'aria-label': 'Close' })
    button.innerHTML = CLOSE_ICON
    button.addEventListener('click', close)
    const sheet = el('dialog', { class: 'ph-sheet', 'aria-label': title, tabindex: '-1' }, [
      el('div', { class: 'ph-sheet-head' }, [el('h2', { class: 'ph-sheet-title' }, [title]), button]),
      el('div', { class: 'ph-sheet-body' }, children)
    ])
    // A tap on the backdrop is a click on the dialog itself. `closedby="any"` would do this, but Safari lacks it.
    sheet.addEventListener('click', (e) => {
      if (e.target === sheet && isOutside(e, sheet)) {
        close()
      }
    })
    releases.set(sheet, window.phoneBack.watchDialog(() => closeOne(sheet)))
    sheet.addEventListener('close', () => {
      releases.get(sheet)()
      sheet.remove()
    })
    engine.ignoreChangesIn(sheet)
    document.body.append(sheet)
    sheet.showModal()
    // The browser focuses Close and draws its ring; the sheet itself takes the focus instead.
    sheet.focus()
  }

  // Takes what ui-kit.js's `confirmDialog` takes.
  function ask ({ label, text, cancel, confirm, onConfirm }) {
    const { buttonRow } = window.phoneRows
    open(label, [
      el('p', { class: 'ph-question' }, [text]),
      buttonRow(confirm, () => {
        close()
        onConfirm()
      }, { isDanger: true }),
      buttonRow(cancel, close)
    ])
  }

  window.phoneSheet = { open, close, closeAll, ask, isOpen: () => openSheets().length > 0 }
})()
