// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { copyByHand, copyLink, dialog: closeDialog, el, onDeskReady, textButton } = window.uiKit

  const LINKS = [
    ['solve', 'For solvers. Has the answer check when one is set.'],
    ['edit', 'Opens the puzzle for editing, to keep working on it.'],
    ['clone', 'For another setter. Opens a copy to edit.'],
    ['contest', 'For contests: solvers get no undo and no Move tool.'],
    ['replay', 'For showing a solve. Plays the Solution layer back on Penpa+.']
  ]

  const linkOf = (name) => window.boardView.withOrigin(engine.getLinks()[name])

  // The links kept in view, the first of `LINKS`; the rest fold under "Other links".
  const SHOWN_LINKS = 2

  // Discord's message limit without Nitro.
  const DISCORD_LIMIT = 2000

  // Discord's masked link: the message shows the name only, and the angle brackets keep the preview card off.
  function discordLink () {
    const { title, author } = engine.getShareInfo()
    // A field of spaces only counts as none, or the link would have no visible text.
    const escaped = (text) => text.trim() && text.replace(/[[\]\\*_~|`]/g, '\\$&')
    const name = escaped(title) || Identity.untitled
    const by = escaped(author)
    return `[${by ? `${name} by ${by}` : name}](<${linkOf('solve')}>)`
  }

  onDeskReady(({ root, corners, cards, showRules }) => {
    const wired = (field, key) => {
      field.addEventListener('change', () => {
        engine.setShareInfo({ [key]: field.value })
        showRules()
      })
      return field
    }
    const title = wired(el('wa-input', { label: 'Title', autocomplete: 'off', spellcheck: 'false' }), 'title')
    const author = wired(el('wa-input', { label: 'Author', autocomplete: 'off', spellcheck: 'false' }), 'author')
    const source = wired(el('wa-input', { label: 'Source', autocomplete: 'off', spellcheck: 'false' }), 'source')
    // The Web Awesome bundle has no textarea (VENDOR.md); a native one, in a label, keeps the bundle as it is.
    const textArea = (label, key, rows, hint) => {
      const field = wired(el('textarea', { rows: String(rows) }), key)
      const node = el('label', { class: 'ui-share-text' }, [el('span', {}, [label]), field, ...(hint ? [el('span', { class: 'ui-share-hint' }, [hint])] : [])])
      return { node, field }
    }
    const rules = textArea('Rules', 'rules', 6)
    const message = textArea('Message when solved', 'message', 2, 'Shown to a solver who finishes, when the solve link has an answer check.')

    const genre = el('wa-select', { label: 'Genre', placeholder: 'None', hint: 'A sudoku genre marks clashing digits for the solver.', multiple: '', clearable: '', 'max-options-visible': '4' },
      engine.listGenres().flatMap(({ group, tags }) => [
        el('small', {}, [group]),
        ...tags.map((tag) => el('wa-option', { value: tag }, [tag]))
      ]))
    genre.addEventListener('change', () => engine.setShareInfo({ genres: genre.value }))

    const status = el('p', { class: 'ui-share-status', role: 'status' })
    const problem = el('div', { class: 'ui-form-problem ui-share-problem', role: 'alert', hidden: '' })

    function tell (text, failed, link) {
      status.textContent = failed ? '' : text
      problem.replaceChildren(failed ? text : '')
      problem.hidden = !failed
      if (failed && link) {
        problem.append(copyByHand(link))
      }
    }

    async function copy (name, read = () => linkOf(name), warn = () => '') {
      const { text, message, failed } = await copyLink(name, read)
      tell(failed ? message : `${message}${warn(text)}`, failed, text)
    }

    // The button's own text is its accessible name, since a label on the host does not reach the button inside it.
    const copyButton = (label, onClick) => {
      const button = el('wa-button', { size: 's' }, [label])
      button.addEventListener('click', onClick)
      return button
    }
    const forDiscord = copyButton('Copy for Discord', () => copy('Discord', discordLink,
      (text) => text.length > DISCORD_LIMIT ? ` It is over Discord's ${DISCORD_LIMIT}-character limit without Nitro.` : ''))
    const beside = { solve: [forDiscord] }
    const rows = LINKS.map(([name, hint]) => {
      const buttons = [copyButton(`Copy ${name} link`, () => copy(name)), ...(beside[name] ?? [])]
      // The solver's link is the one mostly sent, so its row is filled.
      if (name === 'solve') {
        buttons.forEach((button) => button.setAttribute('variant', 'brand'))
      }
      return el('li', { class: 'ui-share-link' }, [...buttons, el('span', { class: 'ui-share-hint' }, [hint])])
    })

    const dialogTestSolve = el('wa-button', { slot: 'footer', variant: 'brand' }, ['Test solve'])
    // A window name of this page's own, so every Setter tab keeps its own test-solve tab. Not randomUUID, which plain http lacks.
    const testTab = `test-solve-${Date.now()}-${Math.random()}`
    let presses = 0
    function testSolve () {
      try {
        // An address that differs only in its `#` does not load again, so each press has a query of its own, whatever the tab holds now.
        const tab = window.open(`solve.html?test=${++presses}${new URL(linkOf('solve')).hash}`, testTab)
        // Asks the browser to bring a reused tab forward.
        tab?.focus()
      } catch (err) {
        // The message is the dialog's, so it is opened to show it when the page's own button was pressed.
        if (!dialog.open) {
          openShare()
        }
        tell(`Could not open the solve link: ${err.message}`, true)
      }
    }
    dialogTestSolve.addEventListener('click', testSolve)

    const details = el('section', { class: 'ui-share-details' }, [
      el('h3', { class: 'ui-sub' }, ['Details']),
      el('div', { class: 'ui-share-pair' }, [title, author]),
      source, rules.node, genre, message.node
    ])
    const otherLinks = el('details', { class: 'ui-share-other' }, [el('summary', {}, ['Other links']), el('ul', { class: 'ui-share-links' }, rows.slice(SHOWN_LINKS))])
    const dialog = closeDialog({
      label: 'Share',
      className: 'ui-share',
      children: [el('ul', { class: 'ui-share-links' }, rows.slice(0, SHOWN_LINKS)), otherLinks, status, problem, details],
      buttons: [dialogTestSolve]
    })

    let isAtDetails = false

    function openShare (atDetails = false) {
      const info = engine.getShareInfo()
      title.value = info.title
      author.value = info.author
      source.value = info.source
      rules.field.value = info.rules
      message.field.value = info.message
      genre.value = info.genres
      tell('', false)
      otherLinks.open = false
      isAtDetails = atDetails
      // wa-dialog focuses this as it opens, which scrolls a dialog left scrolled down back to the links. Not set as the page is
      // built: the browser acts on the attribute at load too, and logs an error in a cross-origin frame.
      const solveButton = rows[0].querySelector('wa-button')
      const first = atDetails ? title : solveButton
      ;[title, solveButton].forEach((node) => node.toggleAttribute('autofocus', node === first))
      dialog.open = true
    }
    // The dialog keeps its scroll while closed, so each opening sets it: to the details, or back to the links.
    dialog.addEventListener('wa-after-show', (e) => {
      if (e.target === dialog) {
        const [to, block] = isAtDetails ? [details, 'start'] : [dialog.querySelector('.ui-share-links'), 'end']
        to.scrollIntoView({ block })
      }
    })

    // The Setter page's Rules card is a way in to the fields it shows. A link in the rules, or a selection being made, is left alone.
    if (engine.isSetterPage) {
      cards.rules.body.addEventListener('click', (e) => {
        if (!e.target.closest('a') && window.getSelection().isCollapsed) {
          openShare(true)
        }
      })
      cards.rules.body.addEventListener('keydown', (e) => {
        if (e.target.classList.contains('ui-rules-edit') && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault()
          e.stopPropagation()
          openShare(true)
        }
      })
    }
    const action = (label, tooltip, run) => ({ label, run, node: textButton(label, tooltip, run).node })
    const test = action('Test solve', 'Open the solve link on the solve page', testSolve)
    const share = action('Share', 'Name the puzzle and copy links to share it or keep working on it', () => openShare())
    share.node.setAttribute('variant', 'brand')
    window.cornerActions(corners.right, [test, share], [test, share], { isKept: true })
    root.append(dialog)
  })
})()
