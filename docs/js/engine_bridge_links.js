// The Bridge's topic file for the links: loading and importing a pasted one, and writing this puzzle's.
/* global engineParts */
(function () {
  'use strict'

  const { engine, addToEngine, boardCanvas, linkLines, requireSetterPage, withFields } = engineParts

  function onUpstreamSite (link) {
    return window.penpaLink.upstreamAddress(link.slice(link.search(/[?#]/)))
  }

  // import_url's own test for a puzz.link-style link.
  const PUZZLINK_URL = /\/puzz.link\/p\?|pzprxs\.vercel\.app\/p\?|\/pzv\.jp\/p(\.html)?\?/
  // The cell size an imported puzzle is built at, Penpa+'s default; the page refits it on opening.
  const PUZZLINK_CELL_SIZE = 38
  const NOT_A_LINK = 'That is not a puzzle link. Paste the whole link, from https:// to the end.'
  const DAMAGED_LINK = 'Part of this link is missing or damaged. Copy the whole link again.'
  const SOLVE_LINK = 'This is a solve link, which holds the puzzle for solving, not for editing. Paste an edit link, or a puzz.link link.'

  // Reads the link's data as `load()` begins to, so a link that fails there is refused before the open board is touched. A fault deeper
  // in the data only shows when the page boots on it.
  function linkDamage (data) {
    let header
    try {
      header = linkLines(window.penpaLink.param(data, 'p'))[0].split(',')
    } catch (error) {
      console.warn('engine: the link did not decode', error)
      return DAMAGED_LINK
    }
    // An old link's header starts with its columns (loadver1); a newer one's with its grid type.
    const [columns, rows] = /^\d/.test(header[0]) ? header : header.slice(1)
    return /^[1-9]\d*$/.test(columns) && /^[1-9]\d*$/.test(rows) ? null : DAMAGED_LINK
  }

  // "Nurikabe 10×10".
  function puzzlinkTitle (link) {
    const [genre, columns, rows] = puzzlinkHeader(link)
    return `${genre.charAt(0).toUpperCase()}${genre.slice(1)} ${columns}×${rows}`
  }

  // A failed import's message, for a page with no board to keep.
  const withoutBoardNote = (message) => message.replace(/\s*The board is unchanged\./, '')

  // Imports a puzz.link-style link into the open board: null when it did, else the message Penpa+ would show in its popup. The popup itself is
  // never opened: even closed at once, it takes the focus and gives it back 100 ms later, from the box the next link is being pasted into.
  function puzzlinkImportFailure (link) {
    let message = null
    const errorMsg = (html) => { message = new DOMParser().parseFromString(html, 'text/html').body.textContent }
    // The board is built at the display size, which is part of the link: a fixed one keeps the same link the same.
    const imported = withFields(window, { errorMsg }, () =>
      withFields(UserSettings, { _displaysize: PUZZLINK_CELL_SIZE }, () => import_puzzlink(link)))
    return imported ? null : message || 'Penpa+ could not import this puzz.link link.'
  }

  async function loadLinkOf (text) {
    if (PUZZLINK_URL.test(text)) {
      // The open puzzle's last change is kept first, since the import replaces it on this page.
      await SavedPuzzles.whenWritten()
      const failure = puzzlinkImportFailure(text)
      if (failure !== null) {
        return failure
      }
      return await SavedPuzzles.openAsNew() ? null : 'The puzzle opened, but could not be kept in Saved puzzles.'
    }
    const data = window.penpaLink.puzzleDataOfLink(text)
    if (data === null) {
      return NOT_A_LINK
    }
    const refusal = window.penpaLink.isEditLink(data) ? linkDamage(data) : SOLVE_LINK
    if (refusal !== null) {
      return refusal
    }
    // Saved first, so the puzzle open now is not lost to the reload; the link then boots as a puzzle of its own, with a new id.
    await SavedPuzzles.whenWritten()
    window.penpaLink.openHere(data)
    return null
  }

  addToEngine('links', {
    // Opens the puzzle a Penpa+ edit link or a puzz.link link holds as a new Saved puzzles entry, and reloads the page on it.
    // Resolves `{ loaded: false, message }` and leaves the open puzzle for a link it cannot read.
    // Decodes with Penpa+'s `decrypt_data` and imports puzz.link with its `import_puzzlink`, reading its popup's message.
    async loadLink (text) {
      boardCanvas()
      requireSetterPage('loadLink')
      const refusal = await loadLinkOf(text.trim())
      if (refusal === null) {
        return { loaded: true }
      }
      // The Paste page has no board to keep.
      return { loaded: false, message: document.body.classList.contains('engine-no-puzzle') ? withoutBoardNote(refusal) : refusal }
    },

    notALinkMessage: NOT_A_LINK,
    damagedLinkMessage: DAMAGED_LINK,

    isPuzzlink (text) {
      return PUZZLINK_URL.test(text)
    },

    // The Paste page's import of a trimmed link `isPuzzlink` accepted: `{ data }`, the `#` data of its Penpa+ solve link (titled by
    // genre and size, Source the link, no answer check, the same for the same link), or `{ message }`. The open board stays either way.
    // Imports with Penpa+'s `import_puzzlink`, reading its popup's message, and writes the link with `pu.maketext_solve()`.
    importPuzzlink (link) {
      const putBack = keep_open_board()
      const failure = puzzlinkImportFailure(link)
      if (failure !== null) {
        // The Paste page has no board to keep.
        return { message: withoutBoardNote(failure) }
      }
      try {
        pu.share_info.title = puzzlinkTitle(link)
        const solve = pu.maketext_solve()
        return { data: solve.slice(solve.indexOf('#')) }
      } finally {
        putBack()
      }
    },

    // The `#` data the page opens a pasted link of any kind the Paste page takes on, `{ data }`, or `{ message }` for one it cannot read.
    // The open board stays either way.
    readLink (text) {
      if (engine.isPuzzlink(text)) {
        return engine.importPuzzlink(text)
      }
      const data = window.penpaLink.puzzleDataOfLink(text)
      const message = data === null ? NOT_A_LINK : linkDamage(data)
      return message === null ? { data } : { message }
    },

    // The five links the Setter page writes, in Penpa+'s format, as full addresses. The solve and contest links name `solve.html`;
    // the replay link names upstream's site (see getReplayLink). The solve link carries the answer check when one is set.
    // Calls Penpa+'s `maketext*` on `pu`.
    getLinks () {
      boardCanvas()
      requireSetterPage('getLinks')
      const forSolvePage = (link) => link.replace(/edit\.html(?=#)/, 'solve.html')
      const answerCheckSet = !pu.checkall_status()
      return {
        edit: pu.maketext(),
        solve: forSolvePage(answerCheckSet ? pu.maketext_solve_solution() : pu.maketext_solve()),
        clone: pu.maketext_duplicate(),
        contest: forSolvePage(pu.maketext_compsolve()),
        replay: onUpstreamSite(pu.maketext_replay())
      }
    },

    // Penpa+'s replay link of the solve so far. It names upstream's site, since solve.html hides Penpa+'s replay player and the fork serves
    // no Penpa+ page of its own, with the mark the Redirect script leaves alone.
    // Calls Penpa+'s `pu.maketext_replay()`, which writes its failure into the link instead of throwing.
    getReplayLink () {
      boardCanvas()
      const link = pu.maketext_replay()
      if (link.includes('&r=penpaerror')) {
        throw new Error('engine.getReplayLink: Penpa+ could not encode the replay')
      }
      return onUpstreamSite(link)
    },

    // Penpa+'s link of the solve so far, as its Clone button writes it in solve mode (the puzzle, the solver's entries and the history, `l=solvedup`),
    // from its `#`: the caller names the page.
    getCloneLink () {
      boardCanvas()
      const link = pu.maketext_duplicate() + '&l=solvedup'
      // From the `#`: a stray query kept in the address (`?fbclid=`) would be read by upstream's page as the whole link.
      return link.slice(link.indexOf('#'))
    }
  })
})()
