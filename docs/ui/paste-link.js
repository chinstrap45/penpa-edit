// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { NOTICE_VISIBLE_MS, el, openAfterReload, setDark } = window.uiKit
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
    const problem = el('p', { class: 'ui-form-problem', role: 'alert', hidden: '' })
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
      // The name is in the button's content: a label on the host does not reach the button inside it.
      const remove = el('wa-button', { appearance: 'plain', variant: 'danger', size: 's' }, ['Delete', el('span', { class: 'ui-sr-only' }, [` ${name}`])])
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
      }, NOTICE_VISIBLE_MS)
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

  const EXAMPLE_LINK = 'https://chinstrap45.github.io/penpa-edit/solve.html?m=solve&p=…'
  const EXAMPLE_EDIT_LINK = 'https://chinstrap45.github.io/penpa-edit/edit.html?m=edit&p=…'
  function show (linkFailed) {
    // Only a broken link brings the Setter page here: with no link it opens a board.
    const setter = engine.isSetterPage
    const input = el('wa-input', { id: 'paste-link-input', label: setter ? 'Edit link' : 'Puzzle link', placeholder: setter ? EXAMPLE_EDIT_LINK : EXAMPLE_LINK, autocomplete: 'off', spellcheck: 'false' })
    const error = el('p', { class: 'ui-form-problem', role: 'alert', hidden: '' }, [engine.notALinkMessage])
    function showUnreadable (message, link) {
      const line = (content) => el('span', { class: 'ui-paste-error-text' }, content)
      const parts = [line([message.replace(/\s*\n\s*/g, ' ')])]
      try {
        const own = new URL(link)
        if (/^https?:$/.test(own.protocol)) {
          parts.push(line([`It may still open on ${own.host}: `, el('a', { href: link, target: '_blank', rel: 'noopener' }, [`open it on ${own.host}`]), '.']))
        }
      } catch (err) {
        // Text around a link, such as <https://…>, is no address: the reason stands alone.
      }
      error.replaceChildren(...parts)
      error.hidden = false
    }
    const openButton = el('wa-button', { type: 'submit', variant: 'brand', class: 'ui-paste-open', disabled: '' }, ['Open'])
    // Web Awesome gives no value until the box is typed in.
    const typed = () => (input.value ?? '').trim()
    input.addEventListener('input', () => openButton.toggleAttribute('disabled', typed() === ''))

    // A fresh Setter page reopens the newest saved puzzle, so New grid asks for its dialog over it.
    function startOver (label, dialog) {
      const button = el('wa-button', { appearance: 'filled', variant: 'neutral' }, [label])
      button.addEventListener('click', () => {
        openAfterReload(dialog)
        location.assign(location.pathname)
      })
      return button
    }
    const otherWays = setter
      ? [el('div', { class: 'ui-paste-others' }, [
          el('span', { class: 'ui-paste-or' }, ['or']), startOver('New grid', 'new-grid'), startOver('Saved puzzles', 'saved-puzzles')])]
      : []
    const note = () => {
      if (!linkFailed) {
        return 'Paste a Penpa+, puzz.link, pzv.jp or pzprxs link to solve its puzzle here.'
      }
      return setter
        ? 'Part of it is missing or damaged. Copy the whole edit link again and paste it here, or start from a new grid or a saved puzzle.'
        : 'Part of it is missing or damaged. Copy the whole link again and paste it here.'
    }
    let heading = `${Identity.appOwner} solve page`
    if (linkFailed) {
      heading = setter ? 'This edit link didn’t open' : 'This link didn’t open'
    }
    const form = el('form', { class: 'ui-paste' }, [
      el('h1', {}, [heading]),
      el('p', { class: 'ui-paste-note' }, [note()]),
      input,
      el('div', { class: 'ui-paste-actions' }, [openButton, ...otherWays]),
      error
    ])
    function showRefusal (message) {
      error.textContent = message
      error.hidden = false
    }
    // The Setter page takes what its Load dialog takes: an edit link or a puzz.link link.
    async function openAsEdit (text) {
      error.hidden = true
      try {
        const result = await engine.loadLink(text)
        if (result.loaded) {
          return
        }
        if (engine.isPuzzlink(text)) {
          showUnreadable(result.message.replace(/\s*The board is unchanged\./, ''), text)
        } else {
          showRefusal(result.message)
        }
      } catch (err) {
        console.warn('paste page: the link could not be opened:', err)
        showRefusal('This link could not be opened.')
      }
    }
    form.addEventListener('submit', (event) => {
      event.preventDefault()
      const text = typed()
      if (text === '') {
        return
      }
      if (setter) {
        openAsEdit(text)
        return
      }
      let data
      if (engine.isPuzzlink(text)) {
        // An import the page cannot read keeps the box, with the reason and the link to open on its own site.
        const imported = engine.importPuzzlink(text)
        data = imported.data
        if (data === undefined) {
          showUnreadable(imported.message, text)
          return
        }
      } else {
        data = window.penpaLink.puzzleDataOfLink(text)
      }
      error.textContent = engine.notALinkMessage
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
