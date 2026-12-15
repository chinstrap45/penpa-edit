// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { UNDO_VISIBLE_MS, el, setDark } = window.uiKit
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
    const problem = el('p', { class: 'ui-paste-error', role: 'alert', hidden: '' })
    let undoTimer = null
    section.append(el('h2', { id: 'unsolved-heading' }, ['Unsolved puzzles']), problem, rows, undoRow)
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
          el('span', { class: 'ui-saved-title' }, [name]),
          el('span', { class: 'ui-unsolved-author' }, [puzzle.author])
        ]),
        el('span', { class: 'ui-saved-time' }, [timeText(puzzle.changed)])
      ])
      open.addEventListener('click', () => openData(puzzle.data))
      const remove = el('wa-button', { appearance: 'plain', variant: 'danger', size: 's', 'aria-label': `Delete ${name}` }, ['Delete'])
      remove.addEventListener('click', async () => {
        // A second click would remove what the first already took, and its Undo would put nothing back.
        remove.disabled = true
        try {
          const putBack = await unsolved.remove(puzzle.hash)
          showUndo(name, () => attempt('put the puzzle back', async () => {
            await putBack()
            await render()
          }))
          await render()
        } catch (err) {
          remove.disabled = false
          tell('delete this puzzle', err)
        }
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
      undoTimer = setTimeout(() => {
        undoRow.replaceChildren()
        hideWhenEmpty()
      }, UNDO_VISIBLE_MS)
    }

    // Shown while it lists a puzzle, holds the Undo notice or reports a problem; the paste box stands alone otherwise.
    function hideWhenEmpty () {
      section.hidden = rows.childElementCount === 0 && undoRow.childElementCount === 0 && problem.hidden
    }

    function tell (what, err) {
      console.warn(`unsolved puzzles: could not ${what}:`, err)
      problem.textContent = `Could not ${what}: ${err?.message ?? err}`
      problem.hidden = false
      hideWhenEmpty()
    }

    // Runs `job`, which tells what failed rather than leaving an unhandled rejection.
    async function attempt (what, job) {
      try {
        await job()
      } catch (err) {
        tell(what, err)
      }
    }

    async function render () {
      const puzzles = await unsolved.list()
      problem.hidden = true
      rows.replaceChildren(...puzzles.map(row))
      hideWhenEmpty()
    }

    // `data-listed` says the first read has finished, whatever it found.
    attempt('read the list of unsolved puzzles', render).then(() => { section.dataset.listed = '' })
  }

  const NOT_A_LINK = 'That is not a Penpa+ or puzz.link link. Paste the whole link, from https:// to the end.'
  const EXAMPLE_LINK = 'https://chinstrap45.github.io/penpa-edit/solve.html?m=solve&p=…'
  function show (linkFailed) {
    const input = el('wa-input', { id: 'paste-link-input', label: 'Penpa+ link', placeholder: EXAMPLE_LINK, autocomplete: 'off', spellcheck: 'false' })
    const error = el('p', { class: 'ui-paste-error', role: 'alert', hidden: '' }, [NOT_A_LINK])
    // The reason an import failed, and the link to read the puzzle on its own site.
    function showUnreadable (message, link) {
      const own = new URL(link)
      const parts = [message.replace(/\s*\n\s*/g, ' ')]
      if (/^https?:$/.test(own.protocol)) {
        parts.push(' ', el('a', { href: link, target: '_blank', rel: 'noopener' }, [`Open it on ${own.host}`]))
      }
      error.replaceChildren(...parts)
      error.hidden = false
    }
    const form = el('form', { class: 'ui-paste' }, [
      el('h1', {}, [linkFailed ? 'This link didn’t open' : `${Identity.appOwner} solve page`]),
      el('p', { class: 'ui-paste-note' }, [linkFailed
        ? 'Part of it is missing or damaged. Copy the whole link again and paste it here.'
        : 'Paste a Penpa+, puzz.link, pzv.jp or pzprxs link to solve its puzzle here.']),
      input,
      el('wa-button', { type: 'submit', variant: 'brand', class: 'ui-paste-open' }, ['Open']),
      error
    ])
    form.addEventListener('submit', (event) => {
      event.preventDefault()
      const text = input.value.trim()
      let data
      if (engine.isPuzzlink(text)) {
        // An import the page cannot read keeps the box, with the reason and the link to open on its own site.
        const imported = engine.importPuzzlink(text)
        data = imported.data ?? null
        if (data === null) {
          showUnreadable(imported.message, text)
          return
        }
      } else {
        data = window.penpaLink.puzzleDataOfLink(text)
      }
      error.textContent = NOT_A_LINK
      error.hidden = data !== null
      if (data !== null) {
        // A broken query would be read before the new `#` data, so the query goes.
        openData(data)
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
