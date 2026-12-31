// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { DIALOG, el, noticeStack, openAfterReload, puzzleRow, setDark, undoBar } = window.uiKit

  function showUnsolved (column) {
    const unsolved = engine.unsolvedPuzzles
    const section = el('section', { class: 'ui-unsolved', 'aria-labelledby': 'unsolved-heading', hidden: '' })
    const rows = el('ul', { class: 'ui-puzzle-list' })
    const undoRow = undoBar(hideWhenEmpty)
    const problem = el('p', { class: 'ui-form-problem', role: 'alert', hidden: '' })
    section.append(el('h2', { id: 'unsolved-heading' }, ['Unsolved puzzles']), problem, rows, undoRow.node)
    column.append(section)

    const row = (puzzle) => puzzleRow({
      title: puzzle.title,
      author: puzzle.author,
      changed: puzzle.changed,
      thumbnail: () => unsolved.thumbnail(puzzle.hash),
      onOpen: () => window.penpaLink.openHere(puzzle.data),
      onDelete: async (name) => {
        try {
          const putBack = await unsolved.remove(puzzle.hash)
          undoRow.show(`Deleted “${name}”.`, `Undo delete of ${name}`, () => attempt('put the puzzle back', async () => {
            await putBack()
            await render()
          }))
          await render()
          return true
        } catch (err) {
          tell('delete this puzzle', err)
          return false
        }
      }
    })

    function hideWhenEmpty () {
      section.hidden = rows.childElementCount === 0 && !undoRow.isShown() && problem.hidden
    }

    function tell (what, err) {
      console.warn(`unsolved puzzles: could not ${what}:`, err)
      problem.textContent = `Could not ${what}: ${err?.message ?? err}`
      problem.hidden = false
      hideWhenEmpty()
    }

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
  // A made-up 6x6 sudoku with an answer check.
  const SAMPLE_PUZZLE = '#m=solve&p=tVRtb+I4EP7Or4gs3ae1bvNCAkTaD0DblaotBwe9XhuhyoRQ0jpxNy+UC2p/+844yRID3dNVOkWxnpmJx/NM/EyaL8VTTh14rC7VqQGP6TjyNdpt+erVMwszHrjalEXPPNCqnf08W4vE1Sgdc+YHmqFlQnM0EQMOYy3YBMk/WiJefjOHmi94HsUai5eayDMexsFSW4jt7/SPiwu6YjwN6OXt4+Dsqf9y3v/7s31nWdej1afHs8n14/LmL2Oih58TfcS78dX4bMA/fS3urtb9TXAeOONU+GsesCUr7m4utzy+6D6sV8bwcj3srlisp9+7s95mMPnypeVVfOYtjxiEEhNeg8zfSMmIvEl3b97aFX+6u+Le9eavtLjew+4eTt0drCN3R0yLuJ4F3cNckLQNpv3TtDAKHa1NjEJzK7NtKtE2RvFHVGZHSWXjxw0TP96fazvKXgc/3kcdjJo/zQ7ubZi2UkYHP673AktDcr2V6wzo08KS65lcdbnacv0mvzmHrhgGsMRemJDFBIzMEVvyapUYrxnSQGwDdirsAMYS5ffAyQIyEkPJ2FCJocBmTgs4SAwdsoCAxMDJgibK/JAHOygx5LGrPDbkadZgV3lsyIM9lRjy2JgHyN1IikO5tuXqSOodvBetlmdiW+sH/9YHMV7SaZ6sQFpwTafyhmojkUSME7ihJBX8Pi3j98GW+RlxSyE1I4ovzqNFkBA3S/LKw4V4RjGeSFCHFGf4EIskOBlCZ7B8eC8Vhk6kWohkiSU1Ai+Mc5XK95wl6mY/THyuurIkVGyWwOhRPBHL1opjwTIYa+k6fFYzBfFBLzOmlsie2MFp0b4dry2yJfIFCZnUxmnSc4s+Lb66ytihxQTGyZVbTx+cKR4h8OcpiXKehTA0BRxc+UBbcrsJ8HwPb2Qc0bB0GjrgUYUB3gIs+3X/rfSMXa+YUYIVDORuhCQSG6BQVoi2L6IFkPRIo03UgkBVbn0CCKD/ER6QquaBsOSB6AQPpPf/8ujNX8sfp/+n4f+x4fivU2Rb6Vskv5D4PnjoroWuen8h9kb0lP8dXTeih/4jEWOxxzoG7wkpg/dQzeA6FjQ4jzQNvndkjVkPlY1VHYobjzrSNx7VlDhcRc7SNPTJvPUD&a=Rc7BCUAxCAPQXXrO5avRYUr3X6M1Hj4UHmqU7n3wv2WGb2EZEU0im4I93AYq4gk2BX+EaxacKrVOH6gZS8fStZ4xFXUlS8mywdWsesn+17k='
  function show (linkFailed) {
    // Only a broken link brings the Setter page here: with no link it opens a board.
    const setter = engine.isSetterPage
    const input = el('wa-input', { id: 'paste-link-input', label: setter ? 'Edit link' : 'Puzzle link', placeholder: setter ? EXAMPLE_EDIT_LINK : EXAMPLE_LINK, autocomplete: 'off', spellcheck: 'false' })
    const error = el('p', { class: 'ui-form-problem', role: 'alert', hidden: '' })
    function showUnreadable (message, link) {
      const line = (content) => el('span', { class: 'ui-paste-error-text' }, content)
      const parts = [line([message])]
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
    const openButton = el('wa-button', { type: 'submit', variant: 'brand', disabled: '' }, ['Open'])
    // Web Awesome gives no value until the box is typed in.
    const typed = () => (input.value ?? '').trim()
    input.addEventListener('input', () => openButton.toggleAttribute('disabled', typed() === ''))

    function otherWay (label, run) {
      const button = el('wa-button', { appearance: 'filled', variant: 'neutral' }, [label])
      button.addEventListener('click', run)
      return button
    }
    // A fresh Setter page reopens the newest saved puzzle, so New grid asks for its dialog over it.
    const startOver = (label, dialog) => otherWay(label, () => {
      openAfterReload(dialog)
      location.assign(location.pathname)
    })
    let ways = []
    if (setter) {
      ways = [startOver('New grid', DIALOG.newGrid), startOver('Saved puzzles', DIALOG.savedPuzzles)]
    } else if (!linkFailed) {
      ways = [
        otherWay('Try a sample puzzle', () => window.penpaLink.openHere(SAMPLE_PUZZLE)),
        otherWay('Set a puzzle', () => location.assign('edit.html'))
      ]
    }
    const otherWays = ways.length > 0 ? [el('div', { class: 'ui-paste-others' }, [el('span', { class: 'ui-paste-or' }, ['or']), ...ways])] : []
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
      heading = setter ? "This edit link didn't open" : "This link didn't open"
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
          showUnreadable(result.message, text)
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
      error.hidden = true
      let read
      try {
        read = engine.readLink(text)
      } catch (err) {
        console.warn('paste page: the link could not be read:', err)
        showRefusal('This link could not be opened.')
        return
      }
      if (read.data !== undefined) {
        window.penpaLink.openHere(read.data)
      } else if (engine.isPuzzlink(text)) {
        showUnreadable(read.message, text)
      } else {
        showRefusal(read.message)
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
    window.errorNotice.mount((node) => noticeStack(page).append(node))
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
