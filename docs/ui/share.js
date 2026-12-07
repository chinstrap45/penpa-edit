// The Setter page's Share dialog (#725): the puzzle's title, author, source, rules, genre and answer message, a button per link that copies it,
// and Test solve, which opens the solve link in a new tab. Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, onDeskReady, textButton } = window.uiKit

  const LINKS = [
    ['edit', 'Edit link', 'Opens the puzzle for editing, to keep working on it.'],
    ['solve', 'Solve link', 'For solvers. Carries the answer check when one is set.'],
    ['clone', 'Clone link', 'Opens a copy to edit, with the answer check as it is.'],
    ['contest', 'Contest link', 'For a contest: solvers get no answer check.'],
    ['replay', 'Replay link', 'Opens the solve page with the solution drawn in as a replay.']
  ]

  onDeskReady(({ bar }) => {
    if (!engine.isSetterPage) {
      return
    }

    const input = (tag, label, key, attrs = {}) => {
      const field = el(tag, { label, autocomplete: 'off', spellcheck: 'false', ...attrs })
      field.addEventListener('change', () => engine.setShareInfo({ [key]: field.value }))
      return field
    }
    const title = input('wa-input', 'Title', 'title')
    const author = input('wa-input', 'Author', 'author')
    const source = input('wa-input', 'Source', 'source')
    const rules = input('wa-textarea', 'Rules', 'rules', { rows: '4' })
    const message = input('wa-textarea', 'Message when solved', 'message', { rows: '2', hint: 'Shown to a solver who finishes, when the solve link has an answer check.' })

    const genre = el('wa-select', { label: 'Genre', multiple: '', clearable: '', 'max-options-visible': '4' },
      engine.listGenres().flatMap(({ group, tags }) => [
        el('small', {}, [group]),
        ...tags.map((tag) => el('wa-option', { value: tag }, [tag]))
      ]))
    genre.addEventListener('change', () => engine.setShareInfo({ genres: genre.value }))

    const status = el('p', { class: 'ui-share-status', role: 'status' })
    const problem = el('p', { class: 'ui-share-problem', role: 'alert', hidden: '' })

    function tell (text, failed) {
      status.textContent = failed ? '' : text
      problem.textContent = failed ? text : ''
      problem.hidden = !failed
    }

    // Reads the links when asked: a click copies the puzzle as it is then.
    async function copy (name) {
      try {
        await navigator.clipboard.writeText(engine.getLinks()[name])
        tell(`Copied the ${name} link.`, false)
      } catch (err) {
        tell(`Could not copy the ${name} link: ${err.message}`, true)
      }
    }

    const rows = LINKS.map(([name, label, hint]) => {
      const button = el('wa-button', { size: 's', 'aria-label': `Copy ${name} link` }, ['Copy'])
      button.addEventListener('click', () => copy(name))
      return el('li', { class: 'ui-share-link' }, [el('span', {}, [el('strong', {}, [label]), el('span', { class: 'ui-share-hint' }, [hint])]), button])
    })

    const testSolve = el('wa-button', { slot: 'footer', variant: 'brand' }, ['Test solve'])
    testSolve.addEventListener('click', () => {
      try {
        window.open(`solve.html${new URL(engine.getLinks().solve).hash}`, '_blank')
      } catch (err) {
        tell(`Could not open the solve link: ${err.message}`, true)
      }
    })

    const dialog = el('wa-dialog', { label: 'Share', class: 'ui-share' }, [
      title, author, source, rules, genre, message,
      el('ul', { class: 'ui-share-links' }, rows),
      status, problem,
      testSolve,
      el('wa-button', { slot: 'footer', appearance: 'plain', 'data-dialog': 'close' }, ['Close'])
    ])

    const openButton = textButton('Share', 'Name the puzzle and copy links to share it or keep working on it', () => {
      const info = engine.getShareInfo()
      title.value = info.title
      author.value = info.author
      source.value = info.source
      rules.value = info.rules
      message.value = info.message
      genre.value = info.genres
      tell('', false)
      dialog.open = true
    })
    bar.append(openButton.node)
    bar.after(dialog)
  })
})()
