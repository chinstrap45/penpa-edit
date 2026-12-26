// The Setter page's Share dialog (#725): the puzzle's title, author, source, rules, genre and answer message, a button per link that copies it,
// Copy for Discord, and Test solve, which opens the solve link in a tab kept for it. Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { copyByHand, copyLink, dialog: closeDialog, el, onDeskReady, textButton } = window.uiKit

  const LINKS = [
    ['solve', 'For solvers. Has the answer check when one is set.'],
    ['edit', 'Opens the puzzle for editing, to keep working on it.'],
    ['clone', 'Opens a copy to edit.'],
    ['contest', 'Penpa+\'s contest solve link.'],
    ['replay', 'Penpa+\'s replay link, with the Solution layer as the replay.']
  ]

  // The engine's links, each with this puzzle's Row 1, column 1.
  const linkOf = (name) => window.boardView.withOrigin(engine.getLinks()[name])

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

  onDeskReady(({ bar }) => {
    const wired = (field, key) => {
      field.addEventListener('change', () => engine.setShareInfo({ [key]: field.value }))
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

    const genre = el('wa-select', { label: 'Genre', multiple: '', clearable: '', 'max-options-visible': '4' },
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

    // Reads the links when asked: a click copies the puzzle as it is then.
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
    // Buttons that share a link's row, since they copy that link in another form.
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
        // The message is the dialog's, so it is opened to show it when the bar's button was pressed.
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
    const dialog = closeDialog({
      label: 'Share',
      className: 'ui-share',
      children: [el('ul', { class: 'ui-share-links' }, rows), status, problem, details],
      buttons: [dialogTestSolve]
    })

    function openShare () {
      const info = engine.getShareInfo()
      title.value = info.title
      author.value = info.author
      source.value = info.source
      rules.field.value = info.rules
      message.field.value = info.message
      genre.value = info.genres
      tell('', false)
      // wa-dialog focuses this as it opens, which scrolls a dialog left scrolled down back to the links. Not set as the page is
      // built: the browser would then focus the button as the page loads, and log an error in a cross-origin frame.
      rows[0].querySelector('wa-button').setAttribute('autofocus', '')
      dialog.open = true
    }
    const testButton = textButton('Test solve', 'Open the solve link on the solve page', testSolve)
    const shareButton = textButton('Share', 'Name the puzzle and copy links to share it or keep working on it', openShare)
    shareButton.node.setAttribute('variant', 'brand')
    bar.append(testButton.node, shareButton.node)
    bar.after(dialog)
  })
})()
