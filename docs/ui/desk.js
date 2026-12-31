// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, addTooltip, iconButton, readSetting, clamp } = window.uiKit
  const { boardView, rulesCard, viewMenu } = window

  const DESK_MARGIN_PX = 14
  const TOP_MARGIN_PX = 6
  const CARD_GAP_PX = 10
  const FOOTER_GAP_PX = 4
  const UNMEASURED_WIDTH_PX = { left: 380, right: 410 }
  // A window narrower than this gives the side columns lower least widths, so the Board grows (#946).
  const NARROW_WINDOW_PX = 1200
  const isNarrowWindow = () => window.innerWidth < NARROW_WINDOW_PX
  // The right column's measured width at text scale 1 where the square Board leaves room and no pinned name needs more, with Pinned closed
  // too (Chris, 2026-12-04, 2026-12-26).
  const rightWantedPx = () => (isNarrowWindow() ? 290 : 370)
  // Raised when the measure changes: widths measured by an earlier one are measured afresh.
  const MEASURE_VERSION = 2
  const BAR_KEY_STEP_PX = 10
  const BAR_KEY_DIRECTIONS = { vertical: { ArrowLeft: -1, ArrowRight: 1 }, horizontal: { ArrowUp: -1, ArrowDown: 1 } }
  // The least of a card's body: a row of pins, or two lines of rules. It grows with the text only for a height set by hand, so that Rules
  // keeps its share of a column that has none.
  const CARD_BODY_MIN_PX = 52
  // An added card is a reading card: the desk cannot know how tall its content may grow.
  const ADDED_CARD_MIN_HEIGHT_PX = 80
  // An added card's id is kept to these letters, so a saved layout's unknown ids can be told from stray data.
  const ADDED_ID = /^[A-Za-z][\w-]*$/
  const DRAG_START_PX = 4
  const SIDE_COLUMN_MAX_PX = 640
  const REMEASURE_SHARE = 0.2
  const RESIZE_SETTLE_MS = 200
  const RECENT_SHOWING_KEY = 'chinstrap-recent-showing-v1'
  // A wide but short desk has no height for bigger text, so the tighter of width and height sets the scale.
  const TEXT_SCALE_FROM = { w: 1600, h: 960 }
  const TEXT_SCALE_MAX = 2.25
  // Each card, in the order the side cards are built and listed. A card with a `side` docks in that column; one with a `minHeight`
  // is a reading card, which scrolls inside, and a tool card is cut under its content only by a height set by hand. `addCard` adds a row.
  const ALL_CARDS = {
    board: { title: 'Board', closeable: false },
    rules: { title: 'Rules', side: 'left', closeable: false, minHeight: 80 },
    mouse: { title: 'Mouse', side: 'left', closeable: true, minHeight: 140 },
    pins: { title: 'Pinned', side: 'right', closeable: true },
    mode: { title: 'Mode', side: 'right', closeable: true },
    recent: { title: 'Recent', side: 'right', closeable: true },
    answer: { title: 'Answer check', side: 'left', closeable: true, minHeight: 180, setterOnly: true }
  }
  // A Setter-only card's id is reserved on every page: the pages share one saved layout.
  const BUILT_IN_IDS = Object.keys(ALL_CARDS)
  const CARDS = Object.fromEntries(Object.entries(ALL_CARDS).filter(([, card]) => engine.isSetterPage || !card.setterOnly))
  const sideIds = () => Object.keys(CARDS).filter((id) => CARDS[id].side)
  const BUILT_IN_SIDE_CARDS = sideIds()
  // An id the table does not hold is a card another script has yet to add.
  const isCloseable = (id) => CARDS[id]?.closeable !== false
  // Rules could once be closed, so a saved list can still name it.
  const closedCards = () => readSetting('closedCards', (ids) => Array.isArray(ids), [], 'a list of card ids').filter(isCloseable)
  const isCardClosed = (id) => closedCards().includes(id)
  function storeClosed (id, closed) {
    const ids = [...closedCards().filter((other) => other !== id), ...(closed ? [id] : [])]
    settingsStore.set('closedCards', ids.length ? ids : undefined)
  }
  const showOrHide = (card, id, emptyCards) => { card.node.hidden = isCardClosed(id) || emptyCards.has(id) }

  const SIDES = ['left', 'right']
  const defaultColumns = () => Object.fromEntries(SIDES.map((side) => [side, sideIds().filter((id) => CARDS[id].side === side)]))
  const COLUMN_MIN_WIDTH_PX = { wide: { left: 260, right: 280 }, narrow: { left: 200, right: 260 } }
  const columnMinPx = (side) => COLUMN_MIN_WIDTH_PX[isNarrowWindow() ? 'narrow' : 'wide'][side]
  // How far its Resize bar takes the right column under those, at text scale 1 (Chris, 2026-12-30), and the width under which its cards
  // restack (`.is-restacked`), where the pins go to one per row (`.ui-pins`).
  const TIGHT_MIN_PX = 170
  const RESTACK_UNDER_PX = 268
  // A column whose shown cards are all folded is this wide at text scale 1, or as wide as its longest title bar needs.
  const FOLDED_COLUMN_WIDTH_PX = 150
  // The least width of the Board at text scale 1. It grows with the text, or its header's controls would cover each other.
  const BOARD_CARD_MIN_WIDTH_PX = 240
  const DESK_SIZES = {
    '--ui-desk-margin': DESK_MARGIN_PX,
    '--ui-desk-top-margin': TOP_MARGIN_PX,
    '--ui-card-gap': CARD_GAP_PX,
    ...Object.fromEntries(Object.entries(CARDS).filter(([, card]) => card.minHeight)
      .map(([id, card]) => [`--ui-${id}-min-height`, card.minHeight])),
    '--ui-added-min-height': ADDED_CARD_MIN_HEIGHT_PX
  }
  const isAddableId = (id) => typeof id === 'string' && ADDED_ID.test(id) && !BUILT_IN_IDS.includes(id)
  const ARROW_DOWN_ICON = '<path d="M3.5 5.5h9L8 11z" fill="currentColor"/>'
  const ARROW_RIGHT_ICON = '<path d="M5.5 3.5v9L11 8z" fill="currentColor"/>'
  const foldLabel = (id, folded) => `${folded ? 'Unfold' : 'Fold'} the ${CARDS[id].title} card`

  function headButton (content, label, hoverLabel = label) {
    const node = el('wa-button', { appearance: 'filled', variant: 'neutral', size: 's' },
      label ? [el('span', { 'aria-hidden': 'true' }, [content]), el('span', { class: 'ui-sr-only' }, [label])] : [content])
    addTooltip(node, hoverLabel)
    return node
  }

  const resizeBar = (orientation, label) =>
    el('div', { class: 'ui-resize-bar', role: 'separator', tabindex: '0', 'aria-orientation': orientation, 'aria-label': label })

  // An added card's class is not made from its id, which could name another class of the desk's (`ui-card-bar`).
  function newCard (id, heading = el('h2', {}, [CARDS[id].title]), kind = `ui-card-${id}`) {
    const body = el('div', { class: 'ui-body' })
    const head = el('div', { class: 'ui-head' }, [heading])
    return { body, head, heading, node: el('section', { class: `ui-card ${kind}`, 'aria-label': CARDS[id].title }, [head, body]) }
  }

  // The Board's header shows no title (Chris, 2026-12-23): the section keeps the name.
  function newBoardCard (parts) {
    const body = el('div', { class: 'ui-body' })
    const head = el('div', { class: 'ui-head' }, Object.values(parts))
    return { body, head, node: el('section', { class: 'ui-card ui-card-board', 'aria-label': CARDS.board.title }, [head, body]) }
  }

  function addSideParts (card, id) {
    card.bar = resizeBar('horizontal', `Resize the ${CARDS[id].title} card`)
    card.bar.classList.add('ui-card-bar')
    card.fold = iconButton(ARROW_DOWN_ICON, foldLabel(id, false), () => card.onFold())
    card.fold.node.classList.add('ui-fold')
    card.heading.addEventListener('dblclick', (e) => {
      if (!e.target.closest('wa-button')) {
        card.onFold()
      }
    })
    card.head.prepend(card.fold.node)
  }

  function addCloseButton (card, id) {
    const close = headButton('\u00d7', `Close the ${CARDS[id].title} card`)
    close.classList.add('ui-close')
    card.head.append(close)
    return close
  }

  function build (info) {
    engine.namePublicParts()
    const zoom = {
      out: headButton('\u2212', 'Zoom out'),
      in: headButton('+', 'Zoom in'),
      fit: headButton('Fit', null, 'Fit board')
    }
    const view = viewMenu.create(zoom)
    const headPart = (name, children = []) => el('div', { class: `ui-board-${name}` }, children)
    const tool = headPart('tool')
    const boardHead = { left: headPart('left'), right: headPart('right', [tool, view.node]) }
    const rulesText = { smaller: headButton('\u2212', 'Smaller rules text'), bigger: headButton('+', 'Bigger rules text') }
    const cards = Object.fromEntries(['board', ...sideIds()].map((id) => [id, id === 'board'
      ? newBoardCard(boardHead)
      : newCard(id, id === 'rules' ? rulesCard.heading(info, Object.values(rulesText)) : undefined)]))
    sideIds().forEach((id) => addSideParts(cards[id], id))
    const closeButtons = Object.fromEntries(sideIds().filter(isCloseable).map((id) => [id, addCloseButton(cards[id], id)]))
    rulesCard.fill(cards.rules, rulesText, info.rules)

    // The page's own controls sit over the side columns. The solve page has none for the left, whose column starts at the window's top.
    const corners = { right: el('div', { class: 'ui-corner-controls', 'data-bar': 'top' }) }
    if (engine.isSetterPage) {
      corners.left = el('div', { class: 'ui-corner-controls' })
    }
    const columns = Object.fromEntries(SIDES.map((side) => [side, el('div', { class: `ui-column ui-column-${side}` })]))
    const sides = Object.fromEntries(SIDES.map((side) => [side, el('div', { class: 'ui-side' },
      [...(corners[side] ? [el('div', { class: `ui-corner ui-corner-${side}` }, [corners[side]])] : []), columns[side]])]))
    const columnBars = Object.fromEntries(SIDES.map((side) => [side, resizeBar('vertical', `Resize the ${side} column`)]))
    // Under the left column, but last in the desk, so Tab reaches it after the board's controls.
    const footer = newFooter()
    const desk = el('div', { class: 'ui-desk' }, [sides.left, columnBars.left, cards.board.node, columnBars.right, sides.right, footer])
    const root = el('div', { class: 'ui-root' }, [desk])
    Object.entries(DESK_SIZES).forEach(([name, px]) => root.style.setProperty(name, `${px}px`))
    engine.ignoreChangesIn(root)
    document.body.append(root)
    view.watch({ head: cards.board.head, left: boardHead.left, tool })
    if (!engine.isSetterPage) {
      rulesCard.addAnswerCheck(cards.rules.body, engine.hasAnswerCheck())
      cards.rules.node.classList.toggle('is-line-alone', cards.rules.isBare)
    }
    return { root, desk, footer, corners, boardHead: { ...boardHead, tool }, view, sides, columns, columnBars, cards, zoom, rulesText, closeButtons }
  }

  function newFooter () {
    const footer = el('button', { type: 'button', class: 'ui-footer' }, [
      el('span', {}, ['chinstrap45 Penpa']),
      el('span', { class: 'ui-footer-dot' }, [' · ']),
      el('span', {}, ['built on Penpa+ © 2020-2026'])])
    addTooltip(footer, Identity.appOwner)
    footer.addEventListener('click', () => window.uiSettings.open({ section: 'About' }))
    return footer
  }

  const copyOrder = (order) => ({ left: [...order.left], right: [...order.right] })

  function isCardOrder (order) {
    if (![order?.left, order?.right].every(Array.isArray)) {
      return false
    }
    const ids = [...order.left, ...order.right]
    return new Set(ids).size === ids.length && ids.every((id) => BUILT_IN_SIDE_CARDS.includes(id) || isAddableId(id)) &&
      ids.filter((id) => BUILT_IN_SIDE_CARDS.includes(id)).sort().join() === [...BUILT_IN_SIDE_CARDS].sort().join()
  }

  function insertAsSaved (ids, saved, id) {
    const before = saved.slice(0, saved.indexOf(id)).findLast((other) => ids.includes(other))
    ids.splice(before === undefined ? 0 : ids.indexOf(before) + 1, 0, id)
  }

  // The saved layout, one for every puzzle: `left` and `right`, the side columns' widths once measured or dragged; `board`, the Board's
  // width beside them in the window they were set in; `lastBar`, the side whose bar moved last; `cards`, each side column's ids top to
  // bottom once a card has moved; `heights`, each card a bar has set; `squeezed`, each card a bar's drag cut short while it was the bottom
  // one; `folded`; `deskWidth`, the desk's width it was measured or saved
  // at; `byHand`, the sides whose width a column bar set; `tightRight`, the right column's width at text scale 1 where its bar took it
  // under its least automatic width ("tight"): it stands for `right` in any window; `measureVersion`, the MEASURE_VERSION the other widths were measured by.
  function readLayout () {
    const saved = readSetting('layout', (stored) => stored !== null && typeof stored === 'object' &&
      (stored.cards === undefined || isCardOrder(stored.cards)), {}, 'a desk layout')
    const isSize = (value) => Number.isFinite(value) && value > 0
    // An added card's entries are kept for it from the start: the script adds it after the layout is read, and any save
    // before that would lose them.
    const isSideCard = (id) => sideIds().includes(id) || isAddableId(id)
    const folded = new Set(Array.isArray(saved.folded) ? saved.folded.filter(isSideCard) : [])
    const board = isSize(saved.board) ? saved.board : BOARD_CARD_MIN_WIDTH_PX
    const lastBar = SIDES.find((side) => side === saved.lastBar)
    const heights = Object.fromEntries(Object.entries(saved.heights ?? {}).filter(([id, height]) => isSideCard(id) && isSize(height)))
    const squeezed = new Set(Array.isArray(saved.squeezed) ? saved.squeezed.filter(isSideCard) : [])
    const deskWidth = isSize(saved.deskWidth) ? saved.deskWidth : undefined
    // A layout saved before `byHand` was kept knows only the side whose bar moved last as set by hand.
    const byHand = new Set(Array.isArray(saved.byHand) ? SIDES.filter((side) => saved.byHand.includes(side)) : [lastBar].filter(Boolean))
    const tightRight = byHand.has('right') && isSize(saved.tightRight) ? saved.tightRight : undefined
    const isKept = (side) => isSize(saved[side]) && (byHand.has(side) || saved.measureVersion === MEASURE_VERSION)
    const widths = Object.fromEntries(SIDES.filter(isKept).map((side) => [side, saved[side]]))
    // `savedOrder` keeps the added cards too, each placed as it is claimed.
    const savedOrder = saved.cards && copyOrder(saved.cards)
    const order = copyOrder(saved.cards ?? defaultColumns())
    SIDES.forEach((side) => { order[side] = order[side].filter((id) => sideIds().includes(id)) })
    return { widths, board, lastBar, order, savedOrder, heights, squeezed, folded, deskWidth, byHand, tightRight, isStored: settingsStore.get('layout') !== undefined }
  }

  // Exported to be read with no page.
  window.deskLayout = { readLayout }

  function moveBarBy (bar, grab) {
    const orientation = bar.getAttribute('aria-orientation')
    const along = orientation === 'vertical' ? 'clientX' : 'clientY'
    bar.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) {
        return
      }
      // Keeps focus and text selection where they are: a mouse drag leaves the keyboard on the board.
      e.preventDefault()
      bar.setPointerCapture(e.pointerId)
      const from = e[along]
      const move = grab()
      const follow = (moved) => move(moved[along] - from)
      bar.addEventListener('pointermove', follow)
      bar.addEventListener('lostpointercapture', () => bar.removeEventListener('pointermove', follow), { once: true })
    })
    bar.addEventListener('keydown', (e) => {
      const direction = BAR_KEY_DIRECTIONS[orientation][e.key]
      if (!direction || e.altKey || e.ctrlKey || e.metaKey) {
        return
      }
      e.preventDefault()
      grab()(direction * BAR_KEY_STEP_PX)
    })
  }

  function createLayout ({ root, desk, footer, corners, sides, columns, columnBars, cards }, emptyCards) {
    let { widths, board, lastBar, order, savedOrder, heights, squeezed, folded, deskWidth, byHand, tightRight, isStored } = readLayout()
    // Each set by whoever knows the card's content: `pinsCardWidthUncut()` gives the Pinned card's width that wraps no pin's name (0 with
    // nothing pinned or the card closed); `mouseCardHeight(width)` and `modeCardHeight(width)` the card's whole height at that width.
    // Until `mouseCardHeight` is set nothing is measured.
    const fit = { mouseCardHeight: null, modeCardHeight: null, pinsCardWidthUncut: null }

    const isShown = (id) => !cards[id].node.hidden
    // Recent's history lasts the visit, so a reload empties a Recent that was showing: it still holds its column, or the Board would take it.
    const holdsColumn = (id) => isShown(id) || (id === 'recent' && !isCardClosed(id) && sessionStorage.getItem(RECENT_SHOWING_KEY) !== null)
    const holdsAny = (side) => order[side].some(holdsColumn)
    const isShownIn = (side, id) => order[side].includes(id) && isShown(id)
    // Rules with no rules has nothing to fold, whatever the saved fold, which is every puzzle's.
    const isFolded = (id) => (folded.has(id) && !cards[id].cannotFold) || Boolean(cards[id].isBare)
    const isSideShown = (side) => holdsAny(side) || Boolean(corners[side])
    const isNarrowSide = (side) => isSideShown(side) && !order[side].some((id) => holdsColumn(id) && !isFolded(id))
    const textScale = () => clamp(Math.min(desk.clientWidth / TEXT_SCALE_FROM.w, root.clientHeight / TEXT_SCALE_FROM.h), 1, TEXT_SCALE_MAX)
    const boardMinPx = () => Math.round(BOARD_CARD_MIN_WIDTH_PX * textScale())
    // The kept width can be from a smaller text scale.
    const boardWidth = () => Math.max(board, boardMinPx())

    const showFolds = (isShownFolded) => sideIds().forEach((id) => {
      const shownFolded = isShownFolded(id)
      cards[id].node.classList.toggle('is-folded', shownFolded)
      cards[id].fold.show(shownFolded ? ARROW_RIGHT_ICON : ARROW_DOWN_ICON, foldLabel(id, shownFolded))
    })

    const isTight = (side) => side === 'right' && tightRight !== undefined
    const widthOf = (side) => (isTight(side) ? Math.round(tightRight * textScale()) : widths[side] ?? UNMEASURED_WIDTH_PX[side])
    const roomBeside = (count) => desk.clientWidth - (2 + count) * DESK_MARGIN_PX

    const cardWidthRoundGrid = () => Math.ceil(cards.board.body.firstElementChild.getBoundingClientRect().width) +
      cards.board.node.offsetWidth - boardView.bodyRoom().w

    function fittedAt (width) {
      cards.board.node.style.flex = `0 0 ${width}px`
      const zoomedTo = boardView.zoomedCellPx()
      boardView.fitBoard()
      const result = cardWidthRoundGrid()
      cards.board.node.style.flex = ''
      if (zoomedTo !== null) {
        boardView.zoomBoardTo(zoomedTo)
      }
      return result
    }

    // 0 until the cards are sized: nothing can fit the board before that.
    function blankBesideGrid () {
      if (!fit.mouseCardHeight) {
        return 0
      }
      const grid = boardView.zoomedCellPx() === null ? fittedAt(boardWidth()) : cardWidthRoundGrid()
      return Math.max(0, boardWidth() - Math.max(grid, boardMinPx()))
    }

    // What a row of controls or words takes on one line.
    function oneLineWidth (row) {
      row.style.width = 'max-content'
      const width = row.offsetWidth
      row.style.width = ''
      return width
    }
    // With the solve page's actions all in "⋯", and the Setter page's too in a tight column.
    function cornerWidth (side, atTight = isTight(side)) {
      if (!corners[side]) {
        return 0
      }
      const corner = corners[side].parentElement
      corner.classList.add('is-least')
      corner.classList.toggle('is-tight', atTight)
      const width = oneLineWidth(corner)
      corner.classList.remove('is-least', 'is-tight')
      return width
    }
    const autoMinPx = (side) => Math.round(columnMinPx(side) * textScale())
    // The least a side column with an open card is drawn at, but for a tight one: its controls are never cut.
    const sideMinPx = (side) => Math.max(columnMinPx(side), cornerWidth(side))
    const barMinPx = (side) => (side === 'right' ? Math.max(Math.round(TIGHT_MIN_PX * textScale()), cornerWidth(side, true)) : sideMinPx(side))
    const drawnMinPx = (side) => (isTight(side) ? barMinPx(side) : sideMinPx(side))
    // A title wraps, so a long one widens a folded column only up to an open one's least width.
    const titleBarWidth = (id, side) => {
      const { head, node } = cards[id]
      const width = oneLineWidth(head) + node.offsetWidth - node.clientWidth
      return id === 'rules' ? Math.min(width, columnMinPx(side)) : width
    }
    // The width of a side with no open card: its title bars', or its controls' alone.
    function foldedWidth (side) {
      const holding = order[side].filter(holdsColumn)
      return Math.ceil(Math.max(cornerWidth(side), ...(holding.length ? [FOLDED_COLUMN_WIDTH_PX * textScale()] : []), ...holding.map((id) => titleBarWidth(id, side))))
    }

    function leastWidth (side, width) {
      if (isTight(side)) {
        return width
      }
      const hasPins = isShownIn(side, 'pins') && !isFolded('pins')
      const uncut = !hasPins ? 0 : fit.pinsCardWidthUncut ? fit.pinsCardWidthUncut() : width
      return Math.min(width, Math.max(sideMinPx(side), uncut))
    }

    // A window too narrow for the kept widths takes the room from the Board's blank beside its grid first, then from the side columns
    // down to their least widths, the one whose bar moved last after the other (Chris, 2026-12-05), but for a tight one, which gives
    // none; the Board gives what is still short (desk.css), and nothing narrowed is saved.
    function widthsToDraw () {
      const shown = SIDES.filter(isSideShown)
      const drawn = Object.fromEntries(SIDES.map((side) => [side, isNarrowSide(side) ? foldedWidth(side) : Math.max(widthOf(side), drawnMinPx(side))]))
      let short = shown.reduce((sum, side) => sum + drawn[side], boardWidth()) - roomBeside(shown.length)
      if (short > 0) {
        short -= blankBesideGrid()
      }
      for (const side of shown.filter((key) => !isNarrowSide(key)).sort((a, b) => Number(a === lastBar) - Number(b === lastBar))) {
        if (short <= 0) {
          break
        }
        const given = Math.min(short, drawn[side] - leastWidth(side, drawn[side]))
        drawn[side] -= given
        short -= given
      }
      return drawn
    }
    const boardBeside = (drawn) => Math.max(boardMinPx(), Math.floor(SIDES
      .reduce((room, side) => room - (holdsAny(side) ? drawn[side] : widthOf(side)), roomBeside(2))))

    // Its room comes out of the left column alone, so the Board stays as it is.
    function showFooter () {
      const room = sides.left.clientWidth
      footer.hidden = false
      footer.classList.remove('is-two-lines')
      if (footer.offsetWidth > room) {
        footer.classList.add('is-two-lines')
      }
      footer.hidden = footer.offsetWidth > room
      sides.left.style.paddingBottom = footer.hidden ? '' : `${footer.offsetHeight + FOOTER_GAP_PX}px`
    }

    let drawnWidths = {}
    function showWidths () {
      drawnWidths = widthsToDraw()
      Object.entries(drawnWidths).forEach(([side, width]) => {
        sides[side].style.width = `${width}px`
        sides[side].style.minWidth = `${isNarrowSide(side) ? width : drawnMinPx(side)}px`
      })
      sides.right.classList.toggle('is-restacked', tightRight < RESTACK_UNDER_PX)
      showFooter()
      // Finding the grid's width fits the board in another card, which a card left at its size would not undo.
      if (fit.mouseCardHeight && boardView.zoomedCellPx() === null) {
        boardView.fitBoard()
      }
    }
    // The default order is left out, so a desk no card has moved on follows the default.
    const isDefaultOrder = () => JSON.stringify(order) === JSON.stringify(defaultColumns())
    function orderToSave () {
      const unclaimed = (side) => (savedOrder?.[side] ?? []).filter((id) => !Object.hasOwn(cards, id))
      if (isDefaultOrder() && !SIDES.some((side) => unclaimed(side).length)) {
        return undefined
      }
      const kept = copyOrder(order)
      SIDES.forEach((side) => unclaimed(side).forEach((id) => insertAsSaved(kept[side], savedOrder[side], id)))
      return kept
    }
    // The desk's width is recorded so a later desk is compared with the one the layout was last set in.
    // Folds are the part of the layout a tab changes a card at a time, so the stored ones, another tab's too, are taken before each
    // save, and `change` is made to those.
    const save = (change) => {
      if (settingsStore.get('layout') !== undefined) {
        folded = readLayout().folded
      }
      change?.()
      deskWidth = desk.clientWidth
      settingsStore.set('layout', { ...widths, board, lastBar, cards: orderToSave(), heights, squeezed: [...squeezed], folded: [...folded], deskWidth, byHand: [...byHand], tightRight, measureVersion: MEASURE_VERSION })
    }
    const showOrder = () => Object.entries(columns).forEach(([side, node]) => node.append(...order[side].flatMap((id) => [cards[id].node, cards[id].bar])))

    showOrder()

    const roomFor = (side) => columns[side].offsetWidth + cards.board.node.offsetWidth - boardMinPx()

    // A folded column's width is not the solver's to set: its bar keeps the gap and takes no pointer or key.
    const showSides = () => Object.entries(columnBars).forEach(([side, bar]) => {
      sides[side].hidden = bar.hidden = !isSideShown(side)
      bar.classList.toggle('is-still', isNarrowSide(side))
    })
    const describeColumnBars = () => Object.entries(columnBars).filter(([, bar]) => !bar.hidden && !bar.matches('.is-still'))
      .forEach(([side, bar]) => describeBar(bar, barMinPx(side), roomFor(side), columns[side].offsetWidth))

    function grabColumnBar (side) {
      const least = barMinPx(side)
      // A folded column is drawn narrow, and the Board's width is kept beside the width it unfolds to.
      const drawn = Object.fromEntries(SIDES.map((key) => [key, isNarrowSide(key) ? widthOf(key) : drawnWidths[key]]))
      const from = drawn[side]
      const most = Math.max(from, roomFor(side))
      const widens = side === 'left' ? 1 : -1
      return (dx) => {
        const width = Math.round(clamp(from + widens * dx, least, most))
        if (width !== drawnWidths[side]) {
          widths[side] = width
          if (side === 'right') {
            tightRight = width < autoMinPx(side) ? width / textScale() : undefined
          }
          byHand.add(side)
          lastBar = side
          board = boardBeside({ ...drawn, [side]: width })
          save()
          layout()
        }
      }
    }

    const sideOf = (id) => SIDES.find((side) => order[side].includes(id))
    const isOpen = (id) => isShown(id) && !isFolded(id)
    const bottomOf = (side) => order[side].findLast(isOpen)
    const fittedHeight = (id) => {
      const height = id === 'mouse' ? fit.mouseCardHeight : id === 'mode' ? fit.modeCardHeight : null
      return height && isShown(id) ? height(cards[id].node.offsetWidth) : null
    }

    // The least a card is drawn at while neither its own height nor a drag's squeeze is set by hand.
    function leastAutoHeight (id) {
      const { node, head } = cards[id]
      if (isFolded(id)) {
        return node.offsetHeight
      }
      // The Setter page's card with no rules is as tall as its one line.
      if (cards[id].cannotFold) {
        return rulesCard.height(cards[id], node.offsetWidth)
      }
      if (id === 'rules') {
        return Math.max(CARDS.rules.minHeight, head.offsetHeight + CARD_BODY_MIN_PX)
      }
      if (CARDS[id].minHeight) {
        return CARDS[id].minHeight
      }
      const { flexBasis } = node.style
      const fitted = fittedHeight(id)
      node.style.flex = `0 0 ${fitted === null ? 'auto' : `${fitted}px`}`
      const height = node.offsetHeight
      node.style.flex = ''
      node.style.flexBasis = flexBasis
      return height
    }

    // The least a drag leaves of a card, the one above the bar or the bottom one that gives the room.
    const leastSetHeight = (id) => Math.ceil(cards[id].head.offsetHeight + CARD_BODY_MIN_PX * textScale())

    // The bottom card takes the rest of its column, so its set height waits until it is the bottom card no longer. Only a drag cuts it under
    // its automatic least: in a shorter window the set heights give their room first.
    function showHeights () {
      SIDES.forEach((side) => {
        const bottom = bottomOf(side)
        const setHeight = (id) => (isOpen(id) && id !== bottom ? heights[id] : undefined)
        const isSized = order[side].some((id) => setHeight(id) !== undefined)
        columns[side].classList.toggle('is-sized', isSized)
        order[side].forEach((id) => {
          const { node } = cards[id]
          const set = setHeight(id)
          const isCut = isSized && id === bottom && squeezed.has(id)
          const takesRest = isCut || (isSized && id === bottom && CARDS[id].minHeight)
          node.classList.toggle('is-sized', set !== undefined)
          node.style.minHeight = set !== undefined || isCut ? `${leastSetHeight(id)}px` : ''
          const basis = isFolded(id) ? null : set ?? (takesRest ? 0 : fittedHeight(id))
          node.style.flexBasis = basis === null ? '' : `${basis}px`
        })
      })
    }

    function sizeToContent () {
      const { rules } = cards
      if (isOpen('rules')) {
        rules.node.style.setProperty('--ui-rules-min-height', `${leastAutoHeight('rules')}px`)
        rules.node.style.setProperty('--ui-rules-need', `${rulesCard.height(rules, rules.node.offsetWidth)}px`)
      }
      showHeights()
      const side = sideOf('rules')
      if (isOpen('rules') && !columns[side].classList.contains('is-sized')) {
        const taken = order[side].filter((id) => id !== 'rules' && isShown(id)).reduce((sum, id) => sum + leastAutoHeight(id) + CARD_GAP_PX, 0)
        rules.node.style.setProperty('--ui-rules-spare', `${columns[side].clientHeight - taken}px`)
      }
    }

    function showCardBars () {
      Object.values(order).forEach((ids) => ids.forEach((id, at) => {
        const below = ids.slice(at + 1)
        cards[id].bar.hidden = !isShown(id) || !below.some(isShown)
        cards[id].bar.classList.toggle('is-still', isFolded(id) || !below.some(isOpen))
      }))
    }

    // What a column that scrolls holds past its end comes out of the bottom card before the card above the bar can grow.
    function cardRange (id) {
      const side = sideOf(id)
      const bottom = bottomOf(side)
      const from = cards[id].node.offsetHeight
      const bottomRoom = cards[bottom].node.offsetHeight - (columns[side].scrollHeight - columns[side].clientHeight)
      return { from, least: Math.min(from, leastSetHeight(id)), most: from + Math.max(0, bottomRoom - leastSetHeight(bottom)), bottomRoom }
    }

    // Every other card above the bottom one that has a set height or scrolls its text keeps the height it is drawn at, or the room the drag
    // frees would go to it.
    function grabCardBar (id) {
      const side = sideOf(id)
      const bottom = bottomOf(side)
      const { from, least, most, bottomRoom } = cardRange(id)
      const bottomLeast = leastAutoHeight(bottom)
      const scrolls = ({ body }) => body.scrollHeight > body.clientHeight
      const keepsHeight = (other) => heights[other] !== undefined || (CARDS[other].minHeight && scrolls(cards[other]))
      const held = Object.fromEntries(order[side].filter((other) => other !== id && other !== bottom && isOpen(other) && keepsHeight(other))
        .map((other) => [other, cards[other].node.offsetHeight]))
      return (dy) => {
        const height = Math.round(clamp(from + dy, least, most))
        if (height !== cards[id].node.offsetHeight) {
          Object.assign(heights, held, { [id]: height })
          squeezed[bottomRoom - (height - from) < bottomLeast ? 'add' : 'delete'](bottom)
          save()
          layout()
        }
      }
    }

    const describeBar = (bar, least, most, now) => {
      bar.setAttribute('aria-valuemin', Math.round(least))
      bar.setAttribute('aria-valuemax', Math.round(most))
      bar.setAttribute('aria-valuenow', now)
    }
    const describeCardBars = () => sideIds().filter((id) => !cards[id].bar.hidden && !cards[id].bar.matches('.is-still'))
      .forEach((id) => {
        const { from, least, most } = cardRange(id)
        describeBar(cards[id].bar, least, most, from)
      })

    // The Board card's width at which its body is as wide as it is tall. What a notice under the header takes is left in: it comes and goes.
    const squareBoardWidth = () => {
      const { node, head } = cards.board
      return node.offsetWidth - node.clientWidth + node.clientHeight - head.offsetHeight
    }

    const bareSides = () => SIDES.filter((side) => isSideShown(side) && !holdsAny(side))
    // The corners' buttons draw themselves only after the desk's first layout, and take no width until then.
    let cornersDrawn = false

    // The side columns share what a square Board leaves, whatever the open puzzle's shape, since every puzzle shares the widths (Chris,
    // 2026-12-26). The right column takes what its pins need first, then the left the rest, neither under its least width nor
    // over SIDE_COLUMN_MAX_PX, which the right column's wanted width passes at the greatest text scales. The Board has what neither can take.
    function measureWidths () {
      // A side with no card keeps its controls' width.
      const width = bareSides().reduce((left, side) => left - foldedWidth(side) - DESK_MARGIN_PX, desk.clientWidth)
      const shown = SIDES.filter(holdsAny)
      const room = width - (2 + shown.length) * DESK_MARGIN_PX - squareBoardWidth()
      const [leftMin, rightMin] = SIDES.map((side) => (holdsAny(side) ? Math.max(autoMinPx(side), cornerWidth(side)) : 0))
      const rightWanted = Math.round(rightWantedPx() * textScale())
      const uncut = clamp(fit.pinsCardWidthUncut(), rightWanted, Math.max(rightWanted, SIDE_COLUMN_MAX_PX))
      const right = holdsAny('right') ? clamp(room - leftMin, rightMin, Math.max(rightMin, uncut)) : 0
      const left = clamp(room - right, leftMin, Math.max(leftMin, SIDE_COLUMN_MAX_PX))
      return { left: Math.floor(left), right: Math.floor(right) }
    }

    function measureUnsaved () {
      const unsaved = SIDES.filter((side) => widths[side] === undefined && holdsAny(side))
      if (!unsaved.length || (!cornersDrawn && bareSides().length)) {
        return
      }
      // A folded card's body measures nothing, so the columns are measured with every card unfolded.
      showFolds((id) => Boolean(cards[id].isBare))
      const measured = measureWidths()
      showFolds(isFolded)
      unsaved.forEach((side) => { widths[side] = measured[side] })
      board = boardBeside({ left: widthOf('left'), right: widthOf('right') })
      save()
      showWidths()
    }

    function layout () {
      root.style.setProperty('--ui-text-scale', textScale())
      root.style.setProperty('--ui-board-min-width', `${boardMinPx()}px`)
      desk.classList.toggle('is-tall', desk.clientHeight > desk.clientWidth)
      showSides()
      showFolds(isFolded)
      showCardBars()
      showWidths()
      if (fit.mouseCardHeight) {
        sizeToContent()
        measureUnsaved()
      }
      sizeToContent()
      describeColumnBars()
      describeCardBars()
    }

    // A layout stored before `deskWidth` was recorded only gains it; nothing else about it changes.
    function adaptToDesk () {
      if (deskWidth === undefined) {
        if (isStored) {
          save()
        }
        return false
      }
      const ratio = desk.clientWidth / deskWidth
      // Crossing the narrow line changes the columns' least widths, however small the change of width.
      const crossedNarrow = (deskWidth < NARROW_WINDOW_PX) !== isNarrowWindow()
      if (Math.abs(ratio - 1) <= REMEASURE_SHARE && !crossedNarrow) {
        return false
      }
      SIDES.forEach((side) => {
        if (!byHand.has(side)) {
          delete widths[side]
        } else if (widths[side] !== undefined) {
          widths[side] = Math.round(clamp(widths[side] * ratio, columnMinPx(side), SIDE_COLUMN_MAX_PX))
        }
      })
      heights = {}
      squeezed.clear()
      board = boardBeside({ left: widthOf('left'), right: widthOf('right') })
      save()
      return true
    }

    let settling
    function settleResize () {
      clearTimeout(settling)
      settling = setTimeout(() => {
        if (adaptToDesk()) {
          layout()
        }
      }, RESIZE_SETTLE_MS)
    }

    function resetLayout () {
      settingsStore.set('layout', undefined)
      ;({ widths, board, lastBar, order, savedOrder, heights, squeezed, folded, deskWidth, byHand, tightRight, isStored } = readLayout())
      // A reset desk counts as set at this width even where nothing is measured and saved, so a later resize compares with it.
      deskWidth = desk.clientWidth
      showOrder()
      settingsStore.set('closedCards', undefined)
      sideIds().forEach((id) => {
        showOrHide(cards[id], id, emptyCards)
      })
      layout()
    }

    function watchSideCard (id) {
      cards[id].onFold = () => {
        if (cards[id].cannotFold) {
          return
        }
        const folding = !folded.has(id)
        save(() => (folding ? folded.add(id) : folded.delete(id)))
        layout()
      }
      moveBarBy(cards[id].bar, () => grabCardBar(id))
      watchDrag(id)
    }

    function setCardClosed (id, closed) {
      storeClosed(id, closed)
      showOrHide(cards[id], id, emptyCards)
      layout()
    }

    function setRecentEmpty (empty) {
      if (empty === emptyCards.has('recent')) {
        return
      }
      if (empty) {
        emptyCards.add('recent')
        sessionStorage.removeItem(RECENT_SHOWING_KEY)
      } else {
        emptyCards.delete('recent')
        sessionStorage.setItem(RECENT_SHOWING_KEY, '1')
      }
      showOrHide(cards.recent, 'recent', emptyCards)
      layout()
    }

    function moveCard (id, { side, above, below }) {
      const next = copyOrder(order)
      Object.values(next).forEach((ids) => ids.splice(0, ids.length, ...ids.filter((other) => other !== id)))
      const at = above ? next[side].indexOf(above) + 1 : below ? next[side].indexOf(below) : 0
      next[side].splice(at, 0, id)
      const shownOf = (ids) => ids.filter((other) => other === id || isShown(other)).join()
      // Put back where it is among the shown cards, it keeps its place among the hidden ones too.
      if (SIDES.every((key) => shownOf(next[key]) === shownOf(order[key]))) {
        return
      }
      order = next
      showOrder()
      save()
      layout()
    }

    function columnArea (side) {
      if (isSideShown(side)) {
        return columns[side].getBoundingClientRect()
      }
      const board = cards.board.node.getBoundingClientRect()
      const width = Math.min(widthOf(side), board.width / 2)
      const left = side === 'left' ? board.left : board.right - width
      return { left, right: left + width, width, top: board.top, bottom: board.bottom }
    }

    function slotAt (id, x, y) {
      const view = desk.getBoundingClientRect()
      if (y < view.top || y > view.bottom) {
        return null
      }
      const side = SIDES.find((key) => {
        const area = columnArea(key)
        return x >= area.left - DESK_MARGIN_PX / 2 && x <= area.right + DESK_MARGIN_PX / 2
      })
      if (!side) {
        return null
      }
      const area = columnArea(side)
      const others = order[side].filter((other) => other !== id && isShown(other))
      const boxOf = (other) => cards[other].node.getBoundingClientRect()
      const found = others.findIndex((other) => y < boxOf(other).top + boxOf(other).height / 2)
      const index = found === -1 ? others.length : found
      const above = others[index - 1] ?? null
      const below = others[index] ?? null
      const lineY = below ? boxOf(below).top - CARD_GAP_PX / 2 : above ? boxOf(above).bottom + CARD_GAP_PX / 2 : area.top
      // A column that is not on the desk has no cards to put a line between, so the room it would take is shaded under it.
      const room = holdsAny(side) ? 0 : area.bottom - area.top
      return { side, above, below, line: { left: area.left, top: lineY, width: area.width, room } }
    }

    function placeAddedCard (id) {
      const { side } = CARDS[id]
      const savedSide = SIDES.find((key) => savedOrder?.[key].includes(id))
      if (savedSide) {
        insertAsSaved(order[savedSide], savedOrder[savedSide], id)
      } else {
        order[side].push(id)
      }
      watchSideCard(id)
      showOrHide(cards[id], id, emptyCards)
      showOrder()
      layout()
    }

    Object.entries(columnBars).forEach(([side, bar]) => moveBarBy(bar, () => grabColumnBar(side)))
    const watchDrag = watchCardDrags(root, cards, slotAt, moveCard)
    sideIds().forEach(watchSideCard)
    adaptToDesk()
    layout()
    // In the next frame: a size changed inside a ResizeObserver's own callback is reported as a page error.
    const toolHeights = new ResizeObserver(() => requestAnimationFrame(() => {
      sizeToContent()
      describeCardBars()
    }))
    ;['pins', 'recent'].forEach((id) => toolHeights.observe(cards[id].node))
    // The other files fill the corners once the desk is up, and a side is never narrower than its controls.
    const cornerSizes = new ResizeObserver(() => {
      cornersDrawn = true
      requestAnimationFrame(layout)
    })
    Object.values(corners).forEach((controls) => cornerSizes.observe(controls))
    window.addEventListener('resize', layout)
    window.addEventListener('resize', settleResize)

    return { fit, relayout: layout, resetLayout, setCardClosed, setRecentEmpty, placeAddedCard }
  }

  function watchCardDrags (root, cards, slotAt, moveCard) {
    const line = el('div', { class: 'ui-drop-line', 'aria-hidden': 'true' })
    line.hidden = true
    root.append(line)

    function press (id, start) {
      const { head, node } = cards[id]
      let dragging = false
      const showLine = (slot) => {
        line.hidden = !slot
        if (slot) {
          const { left, top, width, room } = slot.line
          Object.assign(line.style, { left: `${left}px`, top: `${top}px`, width: `${width}px` })
          line.style.setProperty('--ui-drop-room', `${room}px`)
        }
      }
      const listening = new AbortController()
      const end = () => {
        listening.abort()
        showLine(null)
        node.classList.remove('is-lifted')
        root.classList.remove('is-moving-card')
        if (head.hasPointerCapture(start.pointerId)) {
          head.releasePointerCapture(start.pointerId)
        }
      }
      const listen = (target, type, handler, options) => target.addEventListener(type, handler, { ...options, signal: listening.signal })
      listen(window, 'pointermove', (e) => {
        if (e.pointerId !== start.pointerId) {
          return
        }
        // The button was let go where no `pointerup` reached the page.
        if (!(e.buttons & 1)) {
          end()
          return
        }
        if (!dragging) {
          if (Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) < DRAG_START_PX) {
            return
          }
          dragging = true
          // Captured only once it is a drag: a capture from the press would take a double-click from what is under it.
          head.setPointerCapture(start.pointerId)
          node.classList.add('is-lifted')
          root.classList.add('is-moving-card')
        }
        showLine(slotAt(id, e.clientX, e.clientY))
      })
      listen(window, 'pointerup', (e) => {
        if (e.pointerId !== start.pointerId) {
          return
        }
        const slot = dragging ? slotAt(id, e.clientX, e.clientY) : null
        end()
        if (slot) {
          moveCard(id, slot)
        }
      })
      listen(window, 'pointercancel', end)
      listen(window, 'blur', end)
      // In the capture phase of the window, so the press cancels the drag and does nothing else: Penpa+ would clear the selection.
      listen(window, 'keydown', (e) => {
        if (dragging && e.key === 'Escape') {
          e.preventDefault()
          e.stopImmediatePropagation()
          end()
        }
      }, { capture: true })
    }

    return (id) => cards[id].head.addEventListener('pointerdown', (e) => {
      if (e.button === 0 && e.isPrimary && !e.target.closest('wa-button, button, input')) {
        press(id, e)
      }
    })
  }

  // Resolves once the desk is built and `window.boardView` mounted. `closeableCards` is `[id, title]` per card the solver can close, in
  // the Cards menu's order; `closeButtons` is each one's header ×, by id. `addCard({ id, title, column })` adds a side card at the bottom
  // of `column` (`right` by default) and returns its body to fill. `onCardAdded(([id, title], closeButton) => …)` hears every card
  // added, those added before it included.
  window.deskReady = engine.ready.then(() => {
    // With a script missing the desk would lack a part, and its welcome dialog would make the failure message inert.
    if (window.solvePage.hasFailed()) {
      // Never settles, on purpose: the message has the desk's place, and nothing waiting for a desk may run.
      return new Promise(() => {})
    }
    const info = engine.getInfo()
    const desk = build(info)
    const emptyCards = new Set(['recent'])
    sideIds().forEach((id) => {
      showOrHide(desk.cards[id], id, emptyCards)
    })
    boardView.mount(desk.cards.board.body, desk.boardHead.tool)
    const deskLayout = createLayout(desk, emptyCards)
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
    // In a window too narrow for the saved widths the side columns take what the grid leaves, so they follow its size. In the next frame, since a layout fits the board.
    // Fit is heard by itself: it can draw the grid at the same size in a card it has room to widen.
    new ResizeObserver(() => requestAnimationFrame(deskLayout.relayout)).observe(desk.cards.board.body.firstElementChild)
    desk.zoom.fit.addEventListener('click', deskLayout.relayout)
    const addedCards = []
    const addedListeners = []
    function addCard ({ id, title, column = 'right' } = {}) {
      if (BUILT_IN_IDS.includes(id)) {
        throw new Error(`addCard: "${id}" is a built-in card's id`)
      }
      if (!isAddableId(id)) {
        throw new Error(`addCard: the id "${id}" is not a letter then letters, digits, underscores or hyphens`)
      }
      if (Object.hasOwn(desk.cards, id)) {
        throw new Error(`addCard: a card "${id}" is already added`)
      }
      if (typeof title !== 'string' || !title) {
        throw new Error('addCard: the title is not a non-empty string')
      }
      if (!SIDES.includes(column)) {
        throw new Error(`addCard: the column "${column}" is not ${SIDES.join(' or ')}`)
      }
      CARDS[id] = { title, side: column, closeable: true, minHeight: ADDED_CARD_MIN_HEIGHT_PX }
      const card = desk.cards[id] = newCard(id, undefined, 'ui-card-added')
      addSideParts(card, id)
      const closeButton = addCloseButton(card, id)
      deskLayout.placeAddedCard(id)
      addedCards.push([[id, title], closeButton])
      addedListeners.forEach((listener) => listener([id, title], closeButton))
      return card.body
    }
    function onCardAdded (listener) {
      addedListeners.push(listener)
      addedCards.forEach((added) => listener(...added))
    }
    return {
      showRules: () => {
        rulesCard.redraw(desk.cards.rules, desk.rulesText, engine.getInfo())
        deskLayout.relayout()
      },
      root: desk.root,
      corners: desk.corners,
      boardHead: desk.boardHead,
      view: desk.view,
      cards: desk.cards,
      closeButtons: desk.closeButtons,
      relayout: deskLayout.relayout,
      resetLayout,
      fit: deskLayout.fit,
      closeableCards: sideIds().filter(isCloseable).map((id) => [id, CARDS[id].title]),
      isCardClosed,
      isCardEmpty: (id) => emptyCards.has(id),
      setCardClosed: deskLayout.setCardClosed,
      setRecentEmpty: deskLayout.setRecentEmpty,
      addCard,
      onCardAdded
    }
  })
  // A failed load needs no second report: the paste page answers it. Anything else is thrown again, so it shows as a page error.
  window.deskReady.catch((error) => engine.ready.then(() => {
    window.solvePage.showFailure()
    throw error
  }, () => {}))
})()
