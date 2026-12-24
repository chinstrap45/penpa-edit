// The Setter page's Saved puzzles (#727): a top-bar button opening the list of kept puzzles, newest first, each opened or deleted, and the
// message shown when keeping one failed or the oldest was dropped. Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, onDeskReady, takeOpenAfterReload, textButton } = window.uiKit

  const timeText = (changed) => new Date(changed).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })

  onDeskReady(({ bar }) => {
    const saved = engine.savedPuzzles

    const rows = el('ul', { class: 'ui-saved-list' })
    const empty = el('p', { class: 'ui-saved-empty' }, ['Nothing is saved yet. A puzzle is kept here as you change it.'])
    const dialog = el('wa-dialog', { label: 'Saved puzzles' }, [empty, rows,
      el('wa-button', { slot: 'footer', appearance: 'plain', 'data-dialog': 'close' }, ['Close'])])
    const openButton = textButton('Saved puzzles', 'Go back to a puzzle kept in this browser', () => {
      render()
      dialog.open = true
    })

    const notice = el('div', { class: 'ui-form-problem ui-saved-notice', role: 'alert', hidden: '' })
    const noticeText = el('span')
    const dismiss = el('wa-button', { appearance: 'plain', size: 's' }, ['Dismiss'])
    dismiss.addEventListener('click', () => { notice.hidden = true })
    notice.append(noticeText, dismiss)

    function thumbnail (id) {
      const box = el('span', { class: 'ui-saved-thumb' })
      saved.thumbnail(id).then((src) => {
        if (src) box.append(el('img', { src, alt: '' }))
        else box.title = 'No thumbnail yet'
      }, (err) => {
        console.warn('saved puzzles: a thumbnail could not be read:', err)
        box.title = 'The thumbnail could not be read'
      })
      return box
    }

    function row (puzzle) {
      const open = el('button', { type: 'button', class: 'ui-saved-open' }, [
        thumbnail(puzzle.id),
        el('span', { class: 'ui-saved-title' }, [puzzle.title || 'Untitled']),
        el('span', { class: 'ui-saved-time' }, [timeText(puzzle.changed)])
      ])
      open.addEventListener('click', () => saved.open(puzzle.id))
      const remove = el('wa-button', { appearance: 'plain', variant: 'danger', size: 's', 'aria-label': `Delete ${puzzle.title || 'Untitled'}` }, ['Delete'])
      remove.addEventListener('click', () => saved.remove(puzzle.id))
      return el('li', { class: 'ui-saved-row' }, [open, remove])
    }

    function render () {
      const puzzles = saved.list()
      empty.hidden = puzzles.length > 0
      rows.replaceChildren(...puzzles.map(row))
    }

    // A closed list is not redrawn: the open puzzle is kept after each change, and each redraw reads every thumbnail.
    saved.onChange(() => { if (dialog.open) render() })
    saved.onNotice((text) => {
      noticeText.textContent = text
      notice.hidden = false
    })
    bar.append(openButton.node)
    bar.after(dialog, notice)
    if (takeOpenAfterReload('saved-puzzles')) {
      render()
      dialog.open = true
    }
  })
})()
