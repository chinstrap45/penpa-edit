// The phone page's sheets, one open at a time. A modal `<dialog>` is its own close watcher, so Android's Back closes it, and it keeps
// every tap and key off the page under it.
(function () {
  'use strict'

  const { el } = window.uiKit

  const CLOSE_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/></svg>'

  function isOutside ({ clientX: x, clientY: y }, node) {
    const { left, right, top, bottom } = node.getBoundingClientRect()
    return x < left || x > right || y < top || y > bottom
  }

  function close () {
    const sheet = document.querySelector('.ph-sheet')
    sheet?.close()
    sheet?.remove()
  }

  function open (title, children) {
    close()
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
    sheet.addEventListener('close', () => sheet.remove())
    engine.ignoreChangesIn(sheet)
    document.body.append(sheet)
    sheet.showModal()
    // The browser focuses Close and draws its ring; the sheet itself takes the focus instead.
    sheet.focus()
  }

  window.phoneSheet = { open, close, isOpen: () => document.querySelector('.ph-sheet[open]') !== null }
})()
