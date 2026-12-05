// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, addTooltip, iconButton, readStored, storeFlag, clamp } = window.uiKit
  const { boardView, rulesCard } = window

  // desk.css's gaps: round the columns and between them (a bar's width), above and below them, and between a column's cards.
  const DESK_MARGIN_PX = 14
  const TOP_MARGIN_PX = 12
  const CARD_GAP_PX = 10
  // A side column's width until it is measured.
  const UNMEASURED_WIDTH_PX = { left: 380, right: 410 }
  // The measured right column's least width at text scale 1, whatever is pinned and with Pinned closed too (Chris, 2026-12-04).
  const RIGHT_COLUMN_MEASURED_MIN_PX = 370
  const MIN_COLUMN_WIDTH_PX = 240
  // The room a measure leaves the Board before the side columns take their widest.
  const MIN_BOARD_WIDTH_PX = 300
  const LEFT_WIDTH_STEP_PX = 8
  const BAR_KEY_STEP_PX = 10
  // Which way each arrow key moves a bar between columns.
  const BAR_KEY_DIRECTIONS = { ArrowLeft: -1, ArrowRight: 1 }
  const SIDE_COLUMN_MAX_PX = 640
  // A wide but short desk has no height for bigger text, so the tighter of width and height sets the scale.
  const TEXT_SCALE_FROM = { w: 1600, h: 900 }
  const TEXT_SCALE_MAX = 1.5
  // One layout for every puzzle: `left` and `right`, each side column's width, once measured or dragged, and `folded`, the
  // folded cards.
  const LAYOUT_KEY = 'chinstrap-solve-docked-v1'
  const HEADING_GAP_PX = 12
  // A cut author needs this much room to show "by" and a few letters of the name; with less it gives its room and the gap to the title.
  const MIN_AUTHOR_PX = 60
  // Each card is kept closed in its own key, apart from the layout: a closed card stays closed through a reload, until the
  // Cards menu or Reset layout opens it.
  const CLOSEABLE_CARDS = ['rules', 'mouse', 'pins', 'mode', 'recent']
  const closedKey = (id) => `chinstrap-solve-${id}-closed-v1`
  const CARD_CLOSED = '1'
  const isCardClosed = (id) => localStorage.getItem(closedKey(id)) === CARD_CLOSED
  // A card is off the desk while the solver has it closed or it has nothing to show.
  const showOrHide = (card, id, emptyCards) => { card.node.hidden = isCardClosed(id) || emptyCards.has(id) }

  // Each side column's cards, top to bottom.
  const COLUMNS = { left: ['rules', 'mouse'], right: ['pins', 'mode', 'recent'] }
  // desk.css's least width of each side column and of the Board.
  const COLUMN_MIN_WIDTH_PX = { left: 260, right: 280 }
  const BOARD_CARD_MIN_WIDTH_PX = 240
  const CARD_TITLES = { board: 'Board', mouse: 'Mouse', rules: 'Rules', pins: 'Pinned', mode: 'Mode', recent: 'Recent' }
  const ARROW_DOWN_ICON = '<path d="M3.5 5.5h9L8 11z" fill="currentColor"/>'
  const ARROW_RIGHT_ICON = '<path d="M5.5 3.5v9L11 8z" fill="currentColor"/>'
  const foldLabel = (id, folded) => `${folded ? 'Unfold' : 'Fold'} ${CARD_TITLES[id]} card`

  function build (info) {
    const bar = el('header', { class: 'ui-bar' }, [
      el('div', { class: 'ui-heading' }, [
        // A page keeps its h1 for screen readers, whether or not the link names the puzzle.
        el('h1', { class: info.title ? 'ui-title' : 'ui-title ui-sr-only' }, [info.title || 'Untitled puzzle']),
        el('span', { class: 'ui-author' }, [info.author ? `by ${info.author}` : ''])
      ]),
      el('span', { class: 'ui-spacer' })
    ])
    const cards = {}
    Object.entries(CARD_TITLES).forEach(([id, title]) => {
      const body = el('div', { class: 'ui-body' })
      const head = el('div', { class: 'ui-head' }, [el('h2', {}, [title])])
      cards[id] = { body, head, node: el('section', { class: `ui-card ui-card-${id}`, 'aria-label': title }, [head, body]) }
    })
    const columns = Object.fromEntries(Object.entries(COLUMNS).map(([side, ids]) =>
      [side, el('div', { class: `ui-column ui-column-${side}` }, ids.map((id) => cards[id].node))]))
    const bars = Object.fromEntries(Object.keys(COLUMNS).map((side) =>
      [side, el('div', { class: 'ui-resize-bar', role: 'separator', tabindex: '0', 'aria-orientation': 'vertical', 'aria-label': `Resize the ${side} column` })]))
    const desk = el('div', { class: 'ui-desk' }, [columns.left, bars.left, cards.board.node, bars.right, columns.right])
    const headButton = (content, label, hoverLabel = label) => {
      const node = el('wa-button', { appearance: 'filled', variant: 'neutral', size: 's' },
        label ? [el('span', { 'aria-hidden': 'true' }, [content]), el('span', { class: 'ui-sr-only' }, [label])] : [content])
      addTooltip(node, hoverLabel)
      return node
    }
    const zoom = {
      out: headButton('\u2212', 'Zoom out'),
      in: headButton('+', 'Zoom in'),
      fit: headButton('Fit', null, 'Fit board')
    }
    cards.board.head.append(el('span', { class: 'ui-zoom' }, [zoom.out, zoom.in, zoom.fit]))
    const rulesText = { smaller: headButton('\u2212', 'Smaller rules text'), bigger: headButton('+', 'Bigger rules text') }
    const closeButtons = Object.fromEntries(CLOSEABLE_CARDS.map((id) => {
      const button = headButton('\u00d7', `Close ${CARD_TITLES[id]} card`)
      button.classList.add('ui-close')
      cards[id].head.append(button)
      return [id, button]
    }))
    // Every card the solver can close can also be folded to its title bar; the Board can do neither. `onFold` is set by the layout.
    CLOSEABLE_CARDS.forEach((id) => {
      const card = cards[id]
      card.fold = iconButton(ARROW_DOWN_ICON, foldLabel(id, false), () => card.onFold())
      card.fold.node.classList.add('ui-fold')
      card.head.querySelector('h2').addEventListener('dblclick', () => card.onFold())
      card.head.prepend(card.fold.node)
    })
    cards.rules.head.append(el('span', { class: 'ui-rules-text' }, [rulesText.smaller, rulesText.bigger]))
    if (rulesCard.hasRules(info.rules)) {
      rulesCard.show(cards.rules.body, info.rules)
    }
    const root = el('div', { class: 'ui-root' }, [bar, desk])
    engine.ignoreChangesIn(root)
    document.body.append(root)
    return { bar, desk, columns, bars, cards, zoom, rulesText, closeButtons }
  }

  function readLayout () {
    // An unreadable layout is cheap to lose: the widths are measured again and every card opens unfolded.
    const saved = readStored(LAYOUT_KEY, (stored) => stored !== null && typeof stored === 'object', {}, 'a desk layout')
    const widths = Object.fromEntries(Object.keys(COLUMNS).filter((side) => Number.isFinite(saved[side]) && saved[side] > 0)
      .map((side) => [side, saved[side]]))
    const folded = new Set(Array.isArray(saved.folded) ? CLOSEABLE_CARDS.filter((id) => saved.folded.includes(id)) : [])
    return { widths, folded }
  }

  const columnWidthFor = (deskWidth, widest) => Math.max(MIN_COLUMN_WIDTH_PX,
    Math.min(widest, Math.floor((deskWidth - 4 * DESK_MARGIN_PX - MIN_BOARD_WIDTH_PX) / 2)))

  // A bar moves by a drag or by the arrow keys. `grab()` takes hold of it where it is and returns the move to a number of
  // pixels from there, rightwards positive.
  function moveBarBy (bar, grab) {
    bar.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) {
        return
      }
      // Keeps focus and text selection where they are: a mouse drag leaves the keyboard on the board.
      e.preventDefault()
      bar.setPointerCapture(e.pointerId)
      const from = e.clientX
      const move = grab()
      const follow = (moved) => move(moved.clientX - from)
      bar.addEventListener('pointermove', follow)
      bar.addEventListener('lostpointercapture', () => bar.removeEventListener('pointermove', follow), { once: true })
    })
    bar.addEventListener('keydown', (e) => {
      const direction = BAR_KEY_DIRECTIONS[e.key]
      if (!direction || e.altKey || e.ctrlKey || e.metaKey) {
        return
      }
      // Or the arrow would scroll a desk wider than the window.
      e.preventDefault()
      grab()(direction * BAR_KEY_STEP_PX)
    })
  }

  // `emptyCards` holds the cards hidden for having nothing to show, which is not the solver closing them.
  function createLayout (desk, columns, bars, cards, emptyCards) {
    let { widths, folded } = readLayout()
    // `pinsCardWidthUncut`: the Pinned card's width that wraps no line of a pin's name, 0 with nothing pinned or the card
    // closed. `mouseCardHeight` and `modeCardHeight`: the Mouse and Mode cards' whole heights that fit every tool they are
    // sized for at a card width. Each set by whoever knows the
    // card's content. Until `mouseCardHeight` is set nothing is measured.
    const fit = { mouseCardHeight: null, modeCardHeight: null, pinsCardWidthUncut: null }

    const isShown = (id) => !cards[id].node.hidden
    const hasShownCard = (side) => COLUMNS[side].some(isShown)
    const textScale = () => clamp(Math.min(desk.clientWidth / TEXT_SCALE_FROM.w, desk.clientHeight / TEXT_SCALE_FROM.h), 1, TEXT_SCALE_MAX)

    const save = () => localStorage.setItem(LAYOUT_KEY, JSON.stringify({ ...widths, folded: [...folded] }))
    const showFolds = (shownFolded) => CLOSEABLE_CARDS.forEach((id) => {
      const isFolded = shownFolded.has(id)
      cards[id].node.classList.toggle('is-folded', isFolded)
      cards[id].fold.show(isFolded ? ARROW_RIGHT_ICON : ARROW_DOWN_ICON, foldLabel(id, isFolded))
    })

    const widthOf = (side) => widths[side] ?? UNMEASURED_WIDTH_PX[side]
    const showWidths = () => Object.entries(columns).forEach(([side, node]) => {
      node.style.width = `${widthOf(side)}px`
    })
    // The widest a column can be drawn now: what it has and what the Board can still give.
    const roomFor = (side) => columns[side].offsetWidth + cards.board.node.offsetWidth - BOARD_CARD_MIN_WIDTH_PX

    const showBars = () => Object.entries(bars).forEach(([side, bar]) => { bar.hidden = !hasShownCard(side) })
    // What assistive tech reads off a focusable separator, from the columns as drawn.
    const describeBars = () => Object.entries(bars).filter(([, bar]) => !bar.hidden).forEach(([side, bar]) => {
      bar.setAttribute('aria-valuemin', COLUMN_MIN_WIDTH_PX[side])
      bar.setAttribute('aria-valuemax', Math.round(roomFor(side)))
      bar.setAttribute('aria-valuenow', columns[side].offsetWidth)
    })

    // A move starts from the column's kept width, which a window too narrow for it draws smaller (desk.css): there the
    // Board has nothing to give, so the column only narrows, and the other column's kept width stays.
    function grabColumnBar (side) {
      const least = COLUMN_MIN_WIDTH_PX[side]
      const from = Math.max(widthOf(side), least)
      const most = Math.max(from, roomFor(side))
      const widens = side === 'left' ? 1 : -1
      return (dx) => {
        const width = Math.round(clamp(from + widens * dx, least, most))
        if (width !== widthOf(side)) {
          widths[side] = width
          save()
          layout()
        }
      }
    }

    // desk.css lays the columns out; these are the heights it cannot read off a card's content.
    function sizeToContent () {
      const { rules, mouse, mode } = cards
      if (isShown('rules') && !folded.has('rules')) {
        rules.node.style.setProperty('--ui-rules-need', `${rulesCard.height(rules, rules.node.offsetWidth)}px`)
      }
      ;[['mouse', mouse, fit.mouseCardHeight], ['mode', mode, fit.modeCardHeight]].forEach(([id, { node }, height]) => {
        if (folded.has(id)) {
          node.style.flexBasis = ''
        } else if (!node.hidden && height) {
          node.style.flexBasis = `${height(node.offsetWidth)}px`
        }
      })
    }

    // Each shown side column's width from its content. The Board is sized beside a right column of its unmeasured width, and
    // width it does not need is shared out to the side columns. The right column then takes what its pins need: what it
    // gives up of its share goes to the left column when Rules shows, and what it needs more comes out of the left column
    // and the spare width, never out of the grid.
    function measureWidths () {
      const width = desk.clientWidth
      const columnHeight = desk.clientHeight - 2 * TOP_MARGIN_PX
      const hasLeft = hasShownCard('left')
      const hasRight = hasShownCard('right')
      const gaps = (2 + Number(hasLeft) + Number(hasRight)) * DESK_MARGIN_PX
      const leftMin = hasLeft ? COLUMN_MIN_WIDTH_PX.left : 0
      let rightWidth = hasRight ? Math.max(columnWidthFor(width, UNMEASURED_WIDTH_PX.right), COLUMN_MIN_WIDTH_PX.right) : 0

      const board = cards.board
      const boardMax = Math.max(MIN_BOARD_WIDTH_PX, width - gaps - leftMin - rightWidth)
      board.node.style.flex = `0 0 ${boardMax}px`
      const zoomedTo = boardView.zoomedCellPx()
      boardView.fitBoard()
      const drawnWidth = board.body.firstElementChild.getBoundingClientRect().width
      const boardWidth = Math.min(boardMax, Math.ceil(drawnWidth) + board.node.offsetWidth - boardView.bodyRoom().w)
      board.node.style.flex = ''
      if (zoomedTo !== null) {
        boardView.zoomBoardTo(zoomedTo)
      }

      const leftMax = hasLeft ? Math.max(leftMin, width - gaps - boardWidth - rightWidth) : 0
      const hasMouse = isShown('mouse')
      const hasRules = isShown('rules')
      const neededHeight = (w) => (hasMouse ? fit.mouseCardHeight(w) : 0) + (hasRules ? rulesCard.height(cards.rules, w) : 0) +
        (hasMouse && hasRules ? CARD_GAP_PX : 0)
      // Both cards only get shorter as they widen, so the narrowest width that fits is found by halving; when none does,
      // the cards take all the width there is.
      let leftWidth = leftMax
      if (hasLeft && neededHeight(leftMax) <= columnHeight) {
        let [low, high] = [leftMin, leftMax]
        while (high - low > LEFT_WIDTH_STEP_PX) {
          const middle = Math.floor((low + high) / 2)
          if (neededHeight(middle) <= columnHeight) {
            high = middle
          } else {
            low = middle
          }
        }
        leftWidth = neededHeight(low) <= columnHeight ? low : high
      }
      // Each side column's share of the spare width: half, up to SIDE_COLUMN_MAX_PX, and what one cannot take goes to the other.
      const sideRoom = width - gaps - boardWidth
      const widened = (has, current, target) => (has ? clamp(target, current, Math.max(current, SIDE_COLUMN_MAX_PX)) : 0)
      const leftShare = widened(hasLeft, leftWidth, Math.floor(sideRoom / 2))
      rightWidth = widened(hasRight, rightWidth, sideRoom - leftShare)
      leftWidth = widened(hasLeft, leftWidth, sideRoom - rightWidth)

      if (hasRight) {
        // The cards' text grows with the desk, so the column's least width does too.
        const least = Math.round(RIGHT_COLUMN_MEASURED_MIN_PX * textScale())
        const wanted = clamp(fit.pinsCardWidthUncut(), least, Math.max(least, columnWidthFor(width, SIDE_COLUMN_MAX_PX)))
        const measured = Math.min(wanted, width - gaps - boardWidth - leftMin)
        const givenUp = rightWidth - measured
        rightWidth = measured
        if (givenUp < 0) {
          leftWidth = Math.min(leftWidth, width - gaps - boardWidth - rightWidth)
        } else if (hasRules) {
          leftWidth += givenUp
        }
      }
      return { left: Math.floor(leftWidth), right: Math.floor(rightWidth) }
    }

    // A column is measured the first time it shows with no width saved for it, and never again until Reset layout.
    function measureUnsaved () {
      const unsaved = Object.keys(COLUMNS).filter((side) => widths[side] === undefined && hasShownCard(side))
      if (!unsaved.length) {
        return
      }
      // A folded card's body measures nothing, so the columns are measured with every card unfolded.
      showFolds(new Set())
      const measured = measureWidths()
      showFolds(folded)
      unsaved.forEach((side) => { widths[side] = measured[side] })
      save()
      showWidths()
    }

    function layout () {
      desk.style.setProperty('--ui-text-scale', textScale())
      showBars()
      showFolds(folded)
      showWidths()
      if (fit.mouseCardHeight) {
        sizeToContent()
        measureUnsaved()
      }
      sizeToContent()
      describeBars()
    }

    function resetLayout () {
      localStorage.removeItem(LAYOUT_KEY)
      widths = {}
      folded = new Set()
      CLOSEABLE_CARDS.forEach((id) => {
        storeFlag(closedKey(id), CARD_CLOSED, false)
        showOrHide(cards[id], id, emptyCards)
      })
      layout()
    }

    CLOSEABLE_CARDS.forEach((id) => {
      cards[id].onFold = () => {
        if (!folded.delete(id)) {
          folded.add(id)
        }
        save()
        layout()
      }
    })

    function setCardClosed (id, closed) {
      storeFlag(closedKey(id), CARD_CLOSED, closed)
      showOrHide(cards[id], id, emptyCards)
      layout()
    }

    function setRecentEmpty (empty) {
      if (empty === emptyCards.has('recent')) {
        return
      }
      if (empty) {
        emptyCards.add('recent')
      } else {
        emptyCards.delete('recent')
      }
      showOrHide(cards.recent, 'recent', emptyCards)
      layout()
    }

    Object.entries(bars).forEach(([side, bar]) => moveBarBy(bar, () => grabColumnBar(side)))
    layout()
    window.addEventListener('resize', layout)

    return { fit, relayout: layout, resetLayout, setCardClosed, setRecentEmpty }
  }

  function outerWidth (node) {
    const { marginLeft, marginRight } = getComputedStyle(node)
    return node.getBoundingClientRect().width + parseFloat(marginLeft) + parseFloat(marginRight)
  }

  // Centred, else at the left end, else without the answer check's words, else beside smaller buttons, and only then cut to
  // the room left of the first control. The words also go where they would leave a two-deep trial box no free room. Both
  // they and the buttons' size are decided as if no trial box were open, so a trial never resizes or moves a button: the
  // heading yields to it.
  function placeHeading (bar, tooltip) {
    const heading = bar.querySelector('.ui-heading')
    const title = heading.querySelector('h1')
    const author = heading.querySelector('.ui-author')
    // Read afresh at each use: a class set here can take a control out of the bar.
    const controls = () => [...bar.children].filter((node) => node !== heading && !node.matches('.ui-spacer') && node.offsetWidth > 0)
    const withoutTrial = () => controls().filter((node) => !node.matches('.ui-trial'))
    const room = (beside = controls()) => Math.min(...beside.map((node) => node.getBoundingClientRect().left)) - HEADING_GAP_PX -
            heading.getBoundingClientRect().left
    const isClear = (beside) => heading.getBoundingClientRect().width <= room(beside)
    bar.classList.remove('is-heading-left', 'is-answer-gone', 'is-compact')
    heading.classList.remove('is-cut', 'is-author-gone')
    heading.style.removeProperty('max-width')
    // Out of the flow while sizing, and drawn at its two-deep width: where the bar has no free room left, a trial box
    // pushes the controls along.
    bar.classList.add('is-sizing')
    const trialBox = bar.querySelector('.ui-trial')
    if (trialBox && bar.querySelector('.ui-spacer').getBoundingClientRect().width < outerWidth(trialBox)) {
      bar.classList.add('is-answer-gone')
    }
    for (const step of ['is-heading-left', 'is-answer-gone', 'is-compact']) {
      if (isClear(withoutTrial())) {
        break
      }
      bar.classList.add(step)
    }
    bar.classList.remove('is-sizing')
    if (!isClear()) {
      bar.classList.add('is-heading-left')
    }
    const cut = !isClear()
    if (cut) {
      heading.style.maxWidth = `${Math.max(0, room())}px`
      heading.classList.add('is-cut')
      heading.classList.toggle('is-author-gone', author.getBoundingClientRect().width < MIN_AUTHOR_PX)
      tooltip.textContent = [title.matches('.ui-sr-only') ? '' : title.textContent, author.textContent].filter(Boolean).join(' ')
    }
  }

  // The spacer takes the room the controls leave, so it changes size with any control, one added later included. The
  // heading's own size is not watched: a cut changes it, and doing that inside this callback is reported as a page error.
  // Both observers run before the frame is painted.
  function watchHeading (bar) {
    const heading = bar.querySelector('.ui-heading')
    const tooltip = addTooltip(heading, '')
    const place = () => placeHeading(bar, tooltip)
    const resized = new ResizeObserver(place);
    [bar, bar.querySelector('.ui-spacer')].forEach((node) => resized.observe(node))
    new MutationObserver(place).observe(heading, { childList: true, characterData: true, subtree: true })
  }

  // Resolves to `{ bar, cards, closeButtons, relayout, resetLayout, fit, closeableCards, isCardClosed, isCardEmpty, setCardClosed, setRecentEmpty }`
  // once the desk is built, and `window.boardView` mounted, for the files that fill the bar and the cards. `closeableCards` is
  // `[id, title]` per card the solver can close, in the Cards menu's order, and `closeButtons` each one's header ×, by id.
  window.deskReady = engine.ready.then(() => {
    // With a script missing the desk would lack a part, and its welcome dialog would make the failure message inert.
    if (window.solvePage.hasFailed()) {
      // Never settles, on purpose: the message has the desk's place, and nothing waiting for a desk may run.
      return new Promise(() => {})
    }
    const info = engine.getInfo()
    const desk = build(info)
    const hasRules = rulesCard.hasRules(info.rules)
    // Recent is empty until its chips say otherwise.
    const emptyCards = new Set(hasRules ? ['recent'] : ['recent', 'rules'])
    CLOSEABLE_CARDS.forEach((id) => {
      showOrHide(desk.cards[id], id, emptyCards)
    })
    boardView.mount(desk.cards.board.body)
    const deskLayout = createLayout(desk.desk, desk.columns, desk.bars, desk.cards, emptyCards)
    watchHeading(desk.bar)
    const resetLayout = () => {
      boardView.forgetZoom()
      rulesCard.forgetTextSize()
      rulesCard.showTextSize(desk.cards.rules, desk.rulesText)
      deskLayout.resetLayout()
    }
    rulesCard.showTextSize(desk.cards.rules, desk.rulesText)
    const stepRulesText = (steps) => {
      rulesCard.stepTextSize(desk.cards.rules, desk.rulesText, steps)
      deskLayout.relayout()
    }
    desk.rulesText.smaller.addEventListener('click', () => stepRulesText(-1))
    desk.rulesText.bigger.addEventListener('click', () => stepRulesText(1))
    boardView.watch(desk.zoom, desk.cards.board.node)
    return {
      bar: desk.bar,
      cards: desk.cards,
      closeButtons: desk.closeButtons,
      relayout: deskLayout.relayout,
      resetLayout,
      fit: deskLayout.fit,
      closeableCards: CLOSEABLE_CARDS.map((id) => [id, CARD_TITLES[id]]),
      isCardClosed,
      isCardEmpty: (id) => emptyCards.has(id),
      setCardClosed: deskLayout.setCardClosed,
      setRecentEmpty: deskLayout.setRecentEmpty
    }
  })
  // A failed load needs no second report: the paste page answers it. Anything else that stopped the desk shows the
  // failure message and is thrown again, so it shows as a page error.
  window.deskReady.catch((error) => engine.ready.then(() => {
    window.solvePage.showFailure()
    throw error
  }, () => {}))
})()
