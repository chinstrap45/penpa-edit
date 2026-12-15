// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, setDark } = window.uiKit
  const UNDO_VISIBLE_MS = 8000
  const timeText = (changed) => new Date(changed).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })

  // Opens a puzzle as pasting its link does: the address data it was opened on, then a reload.
  function openData (data) {
    history.pushState(null, '', location.pathname + data)
    location.reload()
  }

  // The Unsolved puzzles (#611) under the paste box, newest first; nothing is shown while there are none.
  function showUnsolved (column) {
    const unsolved = engine.unsolvedPuzzles
    const section = el('section', { class: 'ui-unsolved', 'aria-labelledby': 'unsolved-heading', hidden: '' })
    const rows = el('ul', { class: 'ui-saved-list' })
    const undoRow = el('div', { class: 'ui-unsolved-undo', role: 'status' })
    let undoTimer = null
    section.append(el('h2', { id: 'unsolved-heading' }, ['Unsolved puzzles']), rows, undoRow)
    column.append(section)

    function thumbnail (puzzle) {
      const box = el('span', { class: 'ui-saved-thumb' })
      unsolved.thumbnail(puzzle.hash).then((src) => {
        if (src) box.append(el('img', { src, alt: '' }))
      }, (err) => {
        console.warn('unsolved puzzles: a thumbnail could not be read:', err)
        box.title = 'The thumbnail could not be read'
      })
      return box
    }

    function row (puzzle) {
      const name = puzzle.title || 'Untitled'
      const open = el('button', { type: 'button', class: 'ui-saved-open' }, [
        thumbnail(puzzle),
        el('span', { class: 'ui-unsolved-text' }, [
          el('span', { class: 'ui-saved-title ui-unsolved-title' }, [name]),
          el('span', { class: 'ui-unsolved-author' }, [puzzle.author])
        ]),
        el('span', { class: 'ui-saved-time ui-unsolved-time' }, [timeText(puzzle.changed)])
      ])
      open.addEventListener('click', () => openData(puzzle.data))
      const remove = el('wa-button', { appearance: 'plain', variant: 'danger', size: 's', 'aria-label': `Delete ${name}` }, ['Delete'])
      remove.addEventListener('click', async () => {
        const putBack = await unsolved.remove(puzzle.hash)
        showUndo(name, async () => {
          await putBack()
          await render()
        })
        await render()
      })
      return el('li', { class: 'ui-saved-row ui-unsolved-row' }, [open, remove])
    }

    function showUndo (name, action) {
      clearTimeout(undoTimer)
      const undo = el('button', { type: 'button', class: 'ui-preset-undo-btn', 'aria-label': `Undo delete of ${name}` }, ['Undo'])
      undo.addEventListener('click', () => {
        clearTimeout(undoTimer)
        undoRow.replaceChildren()
        action()
      })
      undoRow.replaceChildren(el('span', {}, [`Deleted “${name}”.`]), undo)
      undoTimer = setTimeout(() => undoRow.replaceChildren(), UNDO_VISIBLE_MS)
    }

    async function render () {
      const puzzles = await unsolved.list()
      rows.replaceChildren(...puzzles.map(row))
      section.hidden = puzzles.length === 0 && undoRow.childElementCount === 0
    }

    render().catch((err) => console.warn('unsolved puzzles: the list could not be read:', err))
  }

  const EXAMPLE_LINK = 'https://chinstrap45.github.io/penpa-edit/solve.html?m=solve&p=…'
  function show (linkFailed) {
    const input = el('wa-input', { id: 'paste-link-input', label: 'Penpa+ link', placeholder: EXAMPLE_LINK, autocomplete: 'off', spellcheck: 'false' })
    const error = el('p', { class: 'ui-paste-error', role: 'alert', hidden: '' }, [
      'That is not a Penpa+ link. Paste the whole link, from https:// to the end.'
    ])
    const form = el('form', { class: 'ui-paste' }, [
      el('h1', {}, [linkFailed ? 'This link didn’t open' : `${Identity.appOwner} solve page`]),
      el('p', { class: 'ui-paste-note' }, [linkFailed
        ? 'Part of it is missing or damaged. Copy the whole link again and paste it here.'
        : 'Paste a Penpa+ link to solve its puzzle here.']),
      input,
      el('wa-button', { type: 'submit', variant: 'brand', class: 'ui-paste-open' }, ['Open']),
      error
    ])
    form.addEventListener('submit', (event) => {
      event.preventDefault()
      const data = window.penpaLink.puzzleDataOfLink(input.value)
      error.hidden = data !== null
      if (data !== null) {
        // A broken query would be read before the new `#` data, so the query goes.
        history.pushState(null, '', location.pathname + data)
        location.reload()
      }
    })
    const column = el('div', { class: 'ui-paste-column' }, [form])
    const page = el('div', { class: 'ui-paste-page' }, [column])
    if (!linkFailed && engine.unsolvedPuzzles) {
      showUnsolved(column)
    }
    const paint = () => setDark(page, engine.getShownTheme() === 'dark')
    paint()
    engine.on('systemTheme', paint)
    engine.ignoreChangesIn(page)
    document.body.append(page)
    // Web Awesome upgrades the box after this script runs; the focus waits for it.
    customElements.whenDefined('wa-input').then(() => input.focus())
  }

  if (!engine.hasPuzzle) {
    show(false)
  } else {
    // engine_bridge.js has already logged the error.
    engine.ready.catch(() => show(true))
  }
})()
