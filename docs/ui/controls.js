// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { BOX_SLACK_PX, NOTICE_VISIBLE_MS, PAUSE_KEY, CHANGE_SIZE_TITLE, SAVE_IMAGE_TITLE, SUDOKU_TEXT_TITLE, actionMenu, addTooltip, confirmDialog, copyLink, el, iconButton, onDeskReady, setDark, textButton, copyByHand, floatingNotice, noticeStack, showPressed } = window.uiKit
  const { createTrial } = window.trial

  const UNDO_KEY = 'Ctrl+Z'
  const REDO_KEY = 'Ctrl+Y'
  const SECONDS_PER_MINUTE = 60
  const SECONDS_PER_HOUR = 3600

  const EYE = '<path d="M1.5 8S3.9 3.8 8 3.8 14.5 8 14.5 8 12.1 12.2 8 12.2 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/>'

  const ICONS = {
    undo: '<path d="M3.5 6.5h6.5a3.5 3.5 0 0 1 0 7H7"/><path d="M6.5 3.5l-3 3 3 3"/>',
    redo: '<path d="M12.5 6.5H6a3.5 3.5 0 0 0 0 7h3"/><path d="M9.5 3.5l3 3-3 3"/>',
    restart: '<path d="M2.9 8.6a5.2 5.2 0 1 0 1.5-4.3"/><path d="M2.6 1.9v3.2h3.2"/>',
    pause: '<path d="M5.5 3.5v9M10.5 3.5v9" stroke-width="2.4"/>',
    resume: '<path d="M5 3l8 5-8 5z" fill="currentColor"/>',
    link: '<path d="M6.5 9.5l3-3"/><path d="M7.5 4.5l1-1a2.8 2.8 0 0 1 4 4l-1 1"/><path d="M8.5 11.5l-1 1a2.8 2.8 0 0 1-4-4l1-1"/>',
    openOut: '<path d="M7 3.2H3.9A1.4 1.4 0 0 0 2.5 4.6v7.5a1.4 1.4 0 0 0 1.4 1.4h7.5a1.4 1.4 0 0 0 1.4-1.4V9M9.6 2.5h3.9v3.9M13.2 2.8L7.6 8.4"/>',
    pencil: '<path d="M2.6 13.4l.8-3.2 7.4-7.4a1.3 1.3 0 0 1 1.9 0l.5.5a1.3 1.3 0 0 1 0 1.9l-7.4 7.4zM9.3 4.3l2.4 2.4"/>',
    more: '<path d="M3.5 8h.01M8 8h.01M12.5 8h.01" stroke-width="2.4"/>',
    eye: EYE,
    eyeStruck: `${EYE}<path class="ui-eye-strike" d="M2.5 13.5l11-11"/>`,
    // A grid with a plus beside it, so it does not read as a zoom control.
    size: '<path stroke-width="1.4" d="M1.5 1.5h8v8h-8zM5.5 1.5v8M1.5 5.5h8M12.8 10v5.2M10.2 12.6h5.2"/>',
    image: '<path stroke-width="1.5" d="M2.5 3h11v10h-11zM2.5 11l3.5-3.5 3 3 2-2 2.5 2.5"/><path d="M10.5 5.9h.01" stroke-width="2.2"/>'
  }

  const twoDigits = (n) => String(n).padStart(2, '0')

  function clockText (seconds) {
    const whole = Math.floor(seconds)
    const hours = Math.floor(whole / SECONDS_PER_HOUR)
    const minutes = twoDigits(Math.floor(whole / SECONDS_PER_MINUTE) % SECONDS_PER_MINUTE)
    const rest = twoDigits(whole % SECONDS_PER_MINUTE)
    return hours ? `${hours}:${minutes}:${rest}` : `${minutes}:${rest}`
  }

  const LAYERS = [['problem', 'Problem'], ['solution', 'Solution']]

  // The Grid menu's erase item; what it shows names the layer it erases.
  const ERASE_LAYER_ITEM = 'Erase layer'
  const eraseLayerLabel = (layer) => `Erase ${LAYERS.find(([name]) => name === layer)[1]} layer`

  const divider = () => el('span', { class: 'ui-head-divider', 'aria-hidden': 'true' })

  // Only a grid of square cells can change size. A page changes its grid's type only through New grid, which reloads it.
  const sizeItem = () => (engine.getSizeChanges().unavailable === null ? [CHANGE_SIZE_TITLE] : [])

  const sudokuTextItem = () => (engine.hasSudokuText() ? [SUDOKU_TEXT_TITLE] : [])

  // The Setter page's menus and their items, in order.
  const setterMenuItems = () => [['Puzzle', ['New grid', 'Load', 'Saved puzzles', 'Tab set', ...sudokuTextItem(), SAVE_IMAGE_TITLE]], ['Grid', ['Transform', 'Background', ...sizeItem(), ERASE_LAYER_ITEM]]]

  // A menu item's dialog is its own file's, which says with `window.setterBar.onChoose` what choosing it does.
  function setterMenus () {
    const chosen = new Map([[CHANGE_SIZE_TITLE, () => window.changeSize.open()], [SAVE_IMAGE_TITLE, () => window.saveImage.open()],
      [ERASE_LAYER_ITEM, () => engine.erase('layer')]])
    const menus = setterMenuItems()
    let eraseItem
    window.setterBar = {
      onChoose: (item, open) => {
        if (!menus.some(([, items]) => items.includes(item))) {
          throw new RangeError(`setterBar.onChoose: no menu item "${item}"`)
        }
        chosen.set(item, open)
      }
    }
    const nodes = menus.map(([title, items]) => {
      const trigger = el('wa-button', { appearance: 'filled', variant: 'neutral', size: 's', 'with-caret': '' }, [title])
      const menu = actionMenu(trigger, items.map((label) => ({ label, run: () => chosen.get(label)() })))
      eraseItem ??= menu.items[items.indexOf(ERASE_LAYER_ITEM)]
      return menu.node
    })
    const renderErase = () => {
      eraseItem.textContent = eraseLayerLabel(engine.getLayer())
      eraseItem.disabled = !engine.canErase('layer')
    }
    return { nodes, renderErase }
  }

  // On the Solution layer the answer always shows, so the button is off limits there.
  function showSolutionButton () {
    const name = 'Show Solution'
    const why = 'The Solution layer always shows while you draw it'
    const { node, show, tooltip } = iconButton(ICONS.eye, name, () => {
      engine.setSolutionShown(!engine.getSolutionShown())
    })
    node.classList.add('ui-row-toggle', 'ui-solution-toggle')
    // The View menu shows the name as the row's text.
    node.querySelector('.ui-sr-only').classList.remove('ui-sr-only')
    engine.ignoreChangesIn(node)
    async function showState () {
      const button = await showPressed(node, engine.getSolutionShown())
      if (engine.getLayer() === 'solution') {
        button.setAttribute('aria-description', why)
      } else {
        button.removeAttribute('aria-description')
      }
    }
    function render () {
      const onSolution = engine.getLayer() === 'solution'
      show(engine.getSolutionShown() ? ICONS.eye : ICONS.eyeStruck, name)
      node.toggleAttribute('disabled', onSolution)
      tooltip.replaceChildren(onSolution ? why : name)
      showState()
    }
    return { node, render }
  }

  // Undo and Redo follow the layer shown.
  function fillSetterPage ({ root, corners, boardHead, view }, undo, redo) {
    window.uiKeys.describe('Page', [
      { keys: UNDO_KEY, text: 'Undo' },
      { keys: REDO_KEY, text: 'Redo' },
      { keys: 'F2 / F3', text: 'Draw the Problem / the Solution' }
    ])
    const choices = LAYERS.map(([layer, label]) => {
      const node = el('button', { type: 'button', role: 'radio', class: 'ui-layer' }, [label])
      node.addEventListener('click', () => engine.setLayer(layer))
      return { layer, node }
    })
    const group = el('div', { class: 'ui-layer-switch', role: 'radiogroup', 'aria-label': 'Layer' }, choices.map((c) => c.node))
    group.addEventListener('keydown', (event) => {
      const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key]
      if (step) {
        const at = choices.findIndex((c) => c.layer === engine.getLayer())
        const next = choices[(at + step + choices.length) % choices.length]
        engine.setLayer(next.layer)
        next.node.focus()
        event.preventDefault()
      }
    })
    const render = () => {
      const { canUndo, canRedo } = engine.getState()
      undo.node.toggleAttribute('disabled', !canUndo)
      redo.node.toggleAttribute('disabled', !canRedo)
      setDark(root, engine.getShownTheme() === 'dark')
      const shown = engine.getLayer()
      document.documentElement.classList.toggle('ui-solution-layer', shown === 'solution')
      choices.forEach(({ layer, node }) => {
        node.setAttribute('aria-checked', String(layer === shown))
        node.tabIndex = layer === shown ? 0 : -1
      })
    }
    boardHead.left.append(undo.node, redo.node, divider(), group)
    // Made once every file's own desk callback has run, so it follows the Board coordinates button. Made and added in one go, since
    // its tooltip finds it only on the page.
    onDeskReady(() => {
      const solutionButton = showSolutionButton()
      view.add(solutionButton.node)
      engine.on('change', solutionButton.render)
      solutionButton.render()
    })
    const menus = setterMenus()
    corners.left.append(...menus.nodes)
    engine.on('change', render)
    engine.on('change', menus.renderErase)
    menus.renderErase()
    render()
  }

  // `controls` is the box in the corner the other files add their buttons to. `firstOut` is the order in which actions that do not fit go
  // into "⋯".
  function cornerActions (controls, actions, firstOut) {
    const corner = controls.parentElement
    const buttons = new Map(actions.map((action) => [action, iconButton(action.icon, action.label, action.run).node]))
    const trigger = iconButton(ICONS.more, 'More', () => {}).node
    const more = actionMenu(trigger, actions, { class: 'ui-more', placement: 'bottom-end', distance: 4 })
    const itemOf = (action) => more.items[actions.indexOf(action)]
    const groupEnd = divider()
    const group = el('div', { class: 'ui-corner-actions' }, [...buttons.values(), more.node, groupEnd])
    corner.prepend(group)

    const isCut = () => group.getBoundingClientRect().left < corner.getBoundingClientRect().left + parseFloat(getComputedStyle(corner).paddingLeft) - BOX_SLACK_PX
    function showButtons (outCount) {
      firstOut.forEach((action, i) => { buttons.get(action).hidden = i < outCount })
      more.node.classList.toggle('is-empty', outCount === 0)
      // The least corner is Cards, Help, Settings and "⋯" alone.
      groupEnd.hidden = outCount === actions.length
    }
    let shownOut = null
    function fit () {
      const focused = document.activeElement
      let outCount = 0
      showButtons(outCount)
      while (outCount < actions.length && isCut()) {
        outCount += 1
        showButtons(outCount)
      }
      if (outCount === shownOut) {
        return
      }
      shownOut = outCount
      more.node.open = false
      // Web Awesome's arrow keys stop on a hidden item too, so the menu holds only what is out.
      const isOut = (action) => buttons.get(action).hidden
      more.items.forEach((item) => item.remove())
      more.node.append(...actions.filter(isOut).map(itemOf))
      const moved = actions.find((action) => [buttons.get(action), itemOf(action)].includes(focused))
      if (moved) {
        (isOut(moved) ? trigger : buttons.get(moved)).focus()
      } else if (focused === trigger && outCount === 0) {
        buttons.get(firstOut[0]).focus()
      }
    }
    // Neither observed box changes with what `fit` shows. The controls' box follows the text scale.
    const sizes = new ResizeObserver(fit)
    ;[corner, controls].forEach((node) => sizes.observe(node))

    return (action, disabled) => {
      buttons.get(action).toggleAttribute('disabled', disabled)
      itemOf(action).disabled = disabled
    }
  }

  onDeskReady((desk) => {
    const { root, corners, boardHead, cards } = desk
    // The shortcuts are Penpa+'s own keys (main.js), which the solve page passes on.
    const undo = iconButton(ICONS.undo, 'Undo', () => engine.undo(), UNDO_KEY)
    const redo = iconButton(ICONS.redo, 'Redo', () => engine.redo(), REDO_KEY)
    if (engine.isSetterPage) {
      fillSetterPage(desk, undo, redo)
      return
    }

    const trial = createTrial()
    const tryButton = textButton('Try', 'Enter a guess you can keep or discard', () => {
      trial.try(engine.getState().historyLength)
      renderHistory()
    })
    tryButton.node.classList.add('ui-try')
    const trialDepth = el('span', { class: 'ui-trial-depth' })
    const keep = textButton('Keep', 'End this trial and keep what you entered in it', () => keepStages(1))
    const discard = textButton('Discard', 'Undo everything entered since this trial began, and end it', () => discardStages(1))
    // Each "all" action is a button, and an item of the menu a narrow Board card has instead.
    const all = [['Keep all', 'End every trial and keep everything', () => keepStages(trial.depth)],
      ['Discard all', 'Undo everything entered since the first trial began, and end every trial', () => discardStages(trial.depth)]]
    const [keepAll, discardAll] = all.map(([label, tooltip, run]) => textButton(label, tooltip, run))
    discard.node.classList.add('ui-trial-discard')
    discardAll.node.classList.add('ui-trial-discard')
    const allButtons = el('span', { class: 'ui-trial-all' }, [keepAll.node, discardAll.node])
    // Where the Board card is narrow, desk.css swaps the two "all" buttons for this menu.
    const moreLabel = 'Keep all or discard all'
    const moreButton = el('wa-button', { slot: 'trigger', appearance: 'plain', size: 's' },
      [el('span', { 'aria-hidden': 'true' }, ['\u25be']), el('span', { class: 'ui-sr-only' }, [moreLabel])])
    addTooltip(moreButton, moreLabel)
    const moreItems = [keepAll, discardAll].map((button, i) => {
      const [label, , run] = all[i]
      return { run, node: el('wa-dropdown-item', { class: button.node.className, value: label }, [label]) }
    })
    const moreMenu = el('wa-dropdown', { class: 'ui-trial-more', placement: 'bottom-end' }, [moreButton, ...moreItems.map((item) => item.node)])
    moreMenu.addEventListener('wa-select', (e) => moreItems.find((item) => item.node === e.detail.item).run())
    const trialBox = el('div', { class: 'ui-trial', role: 'group', 'aria-label': 'Trial' }, [trialDepth, keep.node, discard.node, allButtons, moreMenu])
    trialBox.hidden = true
    const trialButtons = [tryButton.node, keep.node, discard.node, keepAll.node, discardAll.node, moreButton, ...moreItems.map((item) => item.node)]

    function keepStages (count) {
      trial.keep(count)
      renderHistory()
    }

    // Undoes through the engine's own undo, so what it takes back goes to the redo stack as a plain undo's would.
    function discardStages (count) {
      const start = trial.discard(count)
      if (start !== null) {
        engine.undoTo(start)
      }
      renderHistory()
    }

    // The strip takes its height from the Board's body and the grid slides down. Only a board that would then have to
    // scroll is fitted again, and once the strip goes it gets its size back. A zoom is the solver's, and stays.
    function showStrip (shown) {
      if (shown !== trialBox.hidden) {
        return
      }
      trialBox.hidden = !shown
      const { body } = cards.board
      if (window.boardView.zoomedCellPx() === null && (!shown || body.scrollHeight > body.clientHeight)) {
        window.boardView.fitBoard()
      }
    }

    window.uiKeys.describe('Page', [
      { keys: UNDO_KEY, text: 'Undo' },
      { keys: REDO_KEY, text: 'Redo' },
      { keys: PAUSE_KEY, text: 'Pause or resume the clock' }
    ])
    const pause = iconButton(ICONS.pause, 'Pause', () => (engine.getTimer().covered ? engine.startTimer() : engine.pauseTimer()), PAUSE_KEY)

    // The link carries the solver's entries, since upstream's site cannot read this one's progress. The save still finishes before the page
    // is left: saving on unload alone loses the race with the navigation. upstreamAddress marks the link so the Redirect script leaves it.
    const goToPenpa = () => { location.href = window.penpaLink.upstreamAddress(engine.getCloneLink()) }
    const openInPenpa = async () => {
      if (await engine.saveProgress()) {
        goToPenpa()
      } else {
        notSavedDialog.open = true
      }
    }

    const copyNotice = el('div', { class: 'ui-copy-notice', hidden: '' })
    let copyNoticeTimer
    // A failure stays until closed; its link, if one was made, is in a selected field.
    function tellCopy (text, failed, link) {
      clearTimeout(copyNoticeTimer)
      copyNotice.setAttribute('role', failed ? 'alert' : 'status')
      copyNotice.replaceChildren(text)
      copyNotice.classList.toggle('ui-copy-failed', failed)
      copyNotice.hidden = false
      if (!failed) {
        copyNoticeTimer = setTimeout(() => { copyNotice.hidden = true }, NOTICE_VISIBLE_MS)
        return
      }
      const close = el('wa-button', { appearance: 'plain', size: 's' }, ['Close'])
      close.addEventListener('click', () => { copyNotice.hidden = true })
      copyNotice.append(link ? copyByHand(link, close) : el('div', { class: 'ui-copy-row' }, [close]))
    }
    const copyReplayLink = () => copyLink('replay', () => window.boardView.withOrigin(engine.getReplayLink()))
    const copyReplay = async () => {
      const { message, failed, text } = await copyReplayLink()
      tellCopy(message, failed, text)
    }

    // Never with the current link: an edit copy of a contest puzzle would show its solution layer.
    const setPuzzle = () => window.open(new URL('edit.html', window.location.href), '_blank', 'noopener')

    const notSavedDialog = confirmDialog({
      label: 'Progress is not being saved',
      text: 'Saving in this browser is off or was cleared, so what you entered is not kept on this page. Open anyway takes it with you to Penpa+.',
      cancel: 'Stay here',
      confirm: 'Open anyway',
      onConfirm: goToPenpa
    })

    const clock = el('span', { class: 'ui-timer', role: 'timer', 'aria-label': 'Time' })

    const restartDialog = confirmDialog({
      label: 'Restart the puzzle?',
      text: 'This clears everything you entered and the undo history, and restarts the clock.',
      cancel: 'Cancel',
      confirm: 'Restart puzzle',
      onConfirm: () => {
        trial.clear()
        engine.restart()
      }
    })

    // The header's Resume is an icon, so the cover that names "Resume" has a button of its own.
    const coverResume = el('wa-button', { variant: 'brand' }, ['Resume'])
    coverResume.addEventListener('click', () => engine.startTimer())
    const cover = el('section', { class: 'ui-paused', 'aria-label': 'Paused', hidden: '' }, [
      el('div', {}, ['Paused']),
      el('div', { class: 'ui-paused-hint' }, [`Press ${PAUSE_KEY} or Resume to continue`]),
      coverResume
    ])
    cards.board.node.insertBefore(trialBox, cards.board.body)
    cards.board.node.append(cover)

    const solvedTitle = el('div', { class: 'ui-solved-title' })
    const solvedTime = el('div', { class: 'ui-solved-time' })
    const solvedMessage = el('div', { class: 'ui-solved-message' })
    const copyReplayInDialog = el('wa-button', { slot: 'footer', appearance: 'plain', variant: 'neutral' }, ['Copy replay link'])
    // The open dialog makes the page's notice inert, so a failure is told inside it.
    const solvedCopyFailure = el('div', { class: 'ui-form-problem ui-solved-copy', role: 'alert', hidden: '' })
    copyReplayInDialog.addEventListener('click', async () => {
      const { message, failed, text } = await copyReplayLink()
      solvedCopyFailure.hidden = !failed
      solvedCopyFailure.replaceChildren()
      if (failed) {
        solvedCopyFailure.append(message, ...(text ? [copyByHand(text)] : []))
      } else {
        tellCopy(message, failed)
      }
      copyReplayInDialog.textContent = failed ? 'Could not copy' : 'Copied'
    })
    const solvedDialog = el('wa-dialog', { label: 'Puzzle solved' }, [
      solvedTitle,
      solvedTime,
      solvedMessage,
      solvedCopyFailure,
      copyReplayInDialog,
      el('wa-button', { slot: 'footer', variant: 'brand', 'data-dialog': 'close' }, ['Close'])
    ])
    engine.on('solved', ({ title, message }) => {
      solvedTitle.textContent = title
      solvedTitle.hidden = !title
      // The clock stopped at the solve, so it reads the time the solve took.
      solvedTime.textContent = `Solved in ${clockText(engine.getTimer().seconds).replace(/^0(?=\d)/, '')}`
      solvedMessage.textContent = message
      copyReplayInDialog.textContent = 'Copy replay link'
      solvedCopyFailure.hidden = true
      solvedDialog.open = true
    })

    const pausedOff = [cards.pins.body, cards.mode.body, cards.recent.body]

    boardHead.left.append(undo.node, redo.node, divider(), tryButton.node, divider(), clock, pause.node)
    const restart = { label: 'Restart', icon: ICONS.restart, run: () => { restartDialog.open = true } }
    const copy = { label: 'Copy replay link', icon: ICONS.link, run: copyReplay }
    const setOwn = { label: 'Set a puzzle', icon: ICONS.pencil, run: setPuzzle }
    const size = sizeItem().map((label) => ({ label, icon: ICONS.size, run: () => window.changeSize.open() }))
    const penpa = { label: 'Penpa+', icon: ICONS.openOut, run: openInPenpa }
    const image = { label: SAVE_IMAGE_TITLE, icon: ICONS.image, run: () => window.saveImage.open() }
    const disableAction = cornerActions(corners.right, [restart, copy, image, setOwn, ...size, penpa], [penpa, setOwn, ...size, image, copy, restart])
    // A failed autosave is told once per kind of failure.
    const saveNotice = floatingNotice()
    root.append(restartDialog, notSavedDialog, solvedDialog)
    noticeStack(root).append(saveNotice.node, copyNotice)
    const toldSaveFailures = new Set()
    // Its own notice, so a failed save's does not take its place.
    if (engine.progressUnread) {
      const readNotice = floatingNotice()
      noticeStack(root).prepend(readNotice.node)
      readNotice.show('The progress saved for this puzzle could not be read, so it opened without it.')
    }
    engine.on('saveFailed', (error) => {
      const kind = error?.name
      if (toldSaveFailures.has(kind)) {
        return
      }
      toldSaveFailures.add(kind)
      saveNotice.show(kind === 'QuotaExceededError'
        ? 'Your progress is not being saved: this browser\'s storage for the page is full. Delete some Unsolved puzzles, or keep the page open until you finish.'
        : 'Your progress is not being saved in this browser. Keep the page open until you finish.')
    })

    function renderTimer () {
      // Only the solver's own pause covers the board: a solve stops the clock and leaves the board usable.
      const { seconds, covered, solved } = engine.getTimer()
      clock.textContent = solved ? `\u2713 ${clockText(seconds)}` : clockText(seconds)
      clock.classList.toggle('is-solved', solved)
      clock.classList.toggle('is-paused', covered)
      if (cover.hidden === covered) {
        cover.hidden = !covered
        // A paused board takes no change, and a picture of it would show what the pause covers.
        ;[restart, image, ...size].forEach((action) => disableAction(action, covered))
        pausedOff.forEach((body) => body.toggleAttribute('inert', covered))
        renderHistory()
      }
      pause.show(covered ? ICONS.resume : ICONS.pause, covered ? 'Resume' : 'Pause')
      pause.node.hidden = solved
    }

    function renderHistory () {
      const { canUndo, canRedo } = engine.getState()
      const { covered } = engine.getTimer()
      undo.node.toggleAttribute('disabled', !canUndo || covered)
      redo.node.toggleAttribute('disabled', !canRedo || covered)
      showStrip(Boolean(trial.depth))
      allButtons.hidden = moreMenu.hidden = trial.depth < 2
      const depthText = `Trial ${trial.depth}`
      if (trialDepth.textContent !== depthText) {
        trialDepth.textContent = depthText
      }
      trialButtons.forEach((node) => node.toggleAttribute('disabled', covered))
      // A focused trial button that has just been hidden would leave the focus on the page.
      if (trialBox.contains(document.activeElement) && document.activeElement.closest('[hidden]')) {
        tryButton.node.focus()
      }
    }

    function renderState () {
      trial.sync(engine.getState().historyLength)
      renderHistory()
      setDark(root, engine.getShownTheme() === 'dark')
    }

    engine.on('timer', renderTimer)
    engine.on('change', renderState)
    renderTimer()
    renderState()
  })
})()
