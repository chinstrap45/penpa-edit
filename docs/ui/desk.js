// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, addTooltip, iconButton, readSetting, clamp } = window.uiKit
  const { boardView, rulesCard } = window

  // The gaps round the columns and between them (a bar's width), above and below them, and between a column's cards (a card
  // bar's height). These and the least sizes below are desk.css's too, through `DESK_SIZES`.
  const DESK_MARGIN_PX = 14
  const TOP_MARGIN_PX = 12
  const CARD_GAP_PX = 10
  // A side column's width until it is measured.
  const UNMEASURED_WIDTH_PX = { left: 380, right: 410 }
  // A window narrower than this gives the side columns lower least widths, so the Board grows (#946).
  const NARROW_WINDOW_PX = 1200
  const isNarrowWindow = () => window.innerWidth < NARROW_WINDOW_PX
  // The measured right column's least width at text scale 1, whatever is pinned and with Pinned closed too (Chris, 2026-12-04).
  const rightMeasuredMinPx = () => (isNarrowWindow() ? 290 : 370)
  // The room a measure leaves the Board before the side columns take their widest.
  const MEASURED_BOARD_ROOM_PX = 300
  const LEFT_WIDTH_STEP_PX = 8
  const BAR_KEY_STEP_PX = 10
  // Which way each arrow key moves a bar, by its `aria-orientation`: `vertical` between columns, `horizontal` between cards.
  const BAR_KEY_DIRECTIONS = { vertical: { ArrowLeft: -1, ArrowRight: 1 }, horizontal: { ArrowUp: -1, ArrowDown: 1 } }
  // The least height of each reading card, which scrolls inside. A tool card is never cut under its content. `addCard`
  // adds to this table and the three below, so code that reads them sees the cards added so far.
  const READING_MIN_HEIGHT_PX = { rules: 80, mouse: 140 }
  // A card another script adds (`addCard`) is a reading card, since the desk cannot know how tall its content may grow.
  const ADDED_CARD_MIN_HEIGHT_PX = 80
  // An added card's id is kept to these letters, so a saved layout's unknown ids can be told from stray data.
  const ADDED_ID = /^[A-Za-z][\w-]*$/
  // A press on a title bar that moves less than this is a click, not a drag.
  const DRAG_START_PX = 4
  const SIDE_COLUMN_MAX_PX = 640
  // A desk wider or narrower than the saved layout's by more than this share has its layout measured again.
  const REMEASURE_SHARE = 0.2
  // A resize is acted on once it has been still this long.
  const RESIZE_SETTLE_MS = 200
  // A wide but short desk has no height for bigger text, so the tighter of width and height sets the scale.
  const TEXT_SCALE_FROM = { w: 1600, h: 900 }
  const TEXT_SCALE_MAX = 2.25
  // One layout for every puzzle: `left` and `right`, each side column's width, once measured or dragged; `board`, the Board's
  // width beside those two in the window they were set in; `lastBar`, the side whose bar moved last; `cards`, each side
  // column's card ids top to bottom, once a card has moved; `heights`, the height of each card a bar has set; and `folded`,
  // the folded cards; `deskWidth`, the desk's width it was measured or saved at; and `byHand`, the sides whose width a column
  // bar set.
  const HEADING_GAP_PX = 12
  // A cut author needs this much room to show "by" and a few letters of the name; with less it gives its room and the gap to the title.
  const MIN_AUTHOR_PX = 60
  // The closed cards are a setting of their own, apart from the layout: a closed card stays closed through a reload, until
  // the Cards menu or Reset layout opens it.
  const CLOSEABLE_CARDS = ['rules', 'mouse', 'pins', 'mode', 'recent']
  const closedCards = () => readSetting('closedCards', (ids) => Array.isArray(ids), [], 'a list of card ids')
  const isCardClosed = (id) => closedCards().includes(id)
  function storeClosed (id, closed) {
    const ids = [...closedCards().filter((other) => other !== id), ...(closed ? [id] : [])]
    settingsStore.set('closedCards', ids.length ? ids : undefined)
  }
  // A card is off the desk while the solver has it closed or it has nothing to show.
  const showOrHide = (card, id, emptyCards) => { card.node.hidden = isCardClosed(id) || emptyCards.has(id) }

  const SIDES = ['left', 'right']
  // Each side column's cards, top to bottom, until the solver moves one; an added card is last of its column.
  const DEFAULT_COLUMNS = { left: ['rules', 'mouse'], right: ['pins', 'mode', 'recent'] }
  // The least width of each side column.
  const COLUMN_MIN_WIDTH_PX = { wide: { left: 260, right: 280 }, narrow: { left: 200, right: 260 } }
  const columnMinPx = (side) => COLUMN_MIN_WIDTH_PX[isNarrowWindow() ? 'narrow' : 'wide'][side]
  // A column whose shown cards are all folded is this wide at text scale 1, or as wide as its longest title bar needs.
  const FOLDED_COLUMN_WIDTH_PX = 150
  // The least width of the Board.
  const BOARD_CARD_MIN_WIDTH_PX = 240
  // The sizes desk.css lays the desk out with, set on it as custom properties.
  const DESK_SIZES = {
    '--ui-desk-margin': DESK_MARGIN_PX,
    '--ui-desk-top-margin': TOP_MARGIN_PX,
    '--ui-card-gap': CARD_GAP_PX,
    '--ui-board-min-width': BOARD_CARD_MIN_WIDTH_PX,
    '--ui-rules-min-height': READING_MIN_HEIGHT_PX.rules,
    '--ui-mouse-min-height': READING_MIN_HEIGHT_PX.mouse,
    '--ui-added-min-height': ADDED_CARD_MIN_HEIGHT_PX
  }
  const CARD_TITLES = { board: 'Board', mouse: 'Mouse', rules: 'Rules', pins: 'Pinned', mode: 'Mode', recent: 'Recent' }
  // The Setter page's Answer check card is reserved on every page: the pages share one saved layout.
  const BUILT_IN_IDS = [...Object.keys(CARD_TITLES), 'answer']
  // The Setter page's Answer check card (#726): a reading card under Mouse.
  if (engine.isSetterPage) {
    READING_MIN_HEIGHT_PX.answer = DESK_SIZES['--ui-answer-min-height'] = 180
    CLOSEABLE_CARDS.push('answer')
    DEFAULT_COLUMNS.left.push('answer')
    CARD_TITLES.answer = 'Answer check'
  }
  const BUILT_IN_SIDE_CARDS = Object.values(DEFAULT_COLUMNS).flat()
  const isAddableId = (id) => typeof id === 'string' && ADDED_ID.test(id) && !BUILT_IN_IDS.includes(id)
  const ARROW_DOWN_ICON = '<path d="M3.5 5.5h9L8 11z" fill="currentColor"/>'
  const ARROW_RIGHT_ICON = '<path d="M5.5 3.5v9L11 8z" fill="currentColor"/>'
  const foldLabel = (id, folded) => `${folded ? 'Unfold' : 'Fold'} the ${CARD_TITLES[id]} card`

  function headButton (content, label, hoverLabel = label) {
    const node = el('wa-button', { appearance: 'filled', variant: 'neutral', size: 's' },
      label ? [el('span', { 'aria-hidden': 'true' }, [content]), el('span', { class: 'ui-sr-only' }, [label])] : [content])
    addTooltip(node, hoverLabel)
    return node
  }

  const resizeBar = (orientation, label) =>
    el('div', { class: 'ui-resize-bar', role: 'separator', tabindex: '0', 'aria-orientation': orientation, 'aria-label': label })

  // An added card's class is not made from its id, which could name another class of the desk's (`ui-card-bar`).
  function newCard (id, kind = `ui-card-${id}`) {
    const title = CARD_TITLES[id]
    const body = el('div', { class: 'ui-body' })
    // The Board's header shows no title (Chris, 2026-12-23): the section keeps the name.
    const head = el('div', { class: 'ui-head' }, id === 'board' ? [] : [el('h2', {}, [title])])
    return { body, head, node: el('section', { class: `ui-card ${kind}`, 'aria-label': title }, [head, body]) }
  }

  // A side card's bar under it, which goes where the card goes, its × and its fold arrow: every card the solver can close
  // can also be folded to its title bar; the Board can do neither. Returns the ×.
  function addSideParts (card, id) {
    card.bar = resizeBar('horizontal', `Resize the ${CARD_TITLES[id]} card`)
    card.bar.classList.add('ui-card-bar')
    const close = headButton('\u00d7', `Close the ${CARD_TITLES[id]} card`)
    close.classList.add('ui-close')
    card.head.append(close)
    card.fold = iconButton(ARROW_DOWN_ICON, foldLabel(id, false), () => card.onFold())
    card.fold.node.classList.add('ui-fold')
    card.head.querySelector('h2').addEventListener('dblclick', () => card.onFold())
    card.head.prepend(card.fold.node)
    return close
  }

  function build (info) {
    engine.namePublicParts()
    const topBar = el('header', { class: 'ui-bar', 'data-bar': 'top' }, [
      el('div', { class: 'ui-heading' }, [
        // A page keeps its h1 for screen readers, whether or not the link names the puzzle.
        el('h1', { class: info.title ? 'ui-title' : 'ui-title ui-sr-only' }, [info.title || Identity.untitled]),
        el('span', { class: 'ui-author' }, [info.author ? `by ${info.author}` : ''])
      ]),
      el('span', { class: 'ui-spacer' })
    ])
    const cards = Object.fromEntries(Object.keys(CARD_TITLES).map((id) => [id, newCard(id)]))
    const columns = Object.fromEntries(SIDES.map((side) => [side, el('div', { class: `ui-column ui-column-${side}` })]))
    const columnBars = Object.fromEntries(SIDES.map((side) => [side, resizeBar('vertical', `Resize the ${side} column`)]))
    const desk = el('div', { class: 'ui-desk' }, [columns.left, columnBars.left, cards.board.node, columnBars.right, columns.right])
    Object.entries(DESK_SIZES).forEach(([name, px]) => desk.style.setProperty(name, `${px}px`))
    const zoom = {
      out: headButton('\u2212', 'Zoom out'),
      in: headButton('+', 'Zoom in'),
      fit: headButton('Fit', null, 'Fit board')
    }
    cards.board.head.append(el('span', { class: 'ui-zoom' }, [zoom.out, zoom.in, zoom.fit]))
    const rulesText = { smaller: headButton('\u2212', 'Smaller rules text'), bigger: headButton('+', 'Bigger rules text') }
    const closeButtons = Object.fromEntries(CLOSEABLE_CARDS.map((id) => [id, addSideParts(cards[id], id)]))
    cards.rules.head.append(el('span', { class: 'ui-rules-text' }, [rulesText.smaller, rulesText.bigger]))
    if (rulesCard.hasRules(info.rules)) {
      rulesCard.show(cards.rules.body, info.rules)
    }
    const root = el('div', { class: 'ui-root' }, [topBar, desk])
    engine.ignoreChangesIn(root)
    document.body.append(root)
    return { root, topBar, desk, columns, columnBars, cards, zoom, rulesText, closeButtons }
  }

  const copyOrder = (order) => ({ left: [...order.left], right: [...order.right] })

  // Each built-in side card once, over the two columns, and any card another script may add at most once.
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

  function readLayout () {
    // An unreadable layout is cheap to lose: the widths are measured again, and every card opens unfolded in its default place.
    const saved = readSetting('layout', (stored) => stored !== null && typeof stored === 'object' &&
      (stored.cards === undefined || isCardOrder(stored.cards)), {}, 'a desk layout')
    const isSize = (value) => Number.isFinite(value) && value > 0
    const widths = Object.fromEntries(SIDES.filter((side) => isSize(saved[side])).map((side) => [side, saved[side]]))
    // An added card's entries are kept for it from the start: the script adds it after the layout is read, and any save
    // before that would lose them.
    const isSideCard = (id) => CLOSEABLE_CARDS.includes(id) || isAddableId(id)
    const folded = new Set(Array.isArray(saved.folded) ? saved.folded.filter(isSideCard) : [])
    const board = isSize(saved.board) ? saved.board : BOARD_CARD_MIN_WIDTH_PX
    const lastBar = SIDES.find((side) => side === saved.lastBar)
    const heights = Object.fromEntries(Object.entries(saved.heights ?? {}).filter(([id, height]) => isSideCard(id) && isSize(height)))
    const deskWidth = isSize(saved.deskWidth) ? saved.deskWidth : undefined
    // A layout saved before `byHand` was kept knows only the side whose bar moved last as set by hand.
    const byHand = new Set(Array.isArray(saved.byHand) ? SIDES.filter((side) => saved.byHand.includes(side)) : [lastBar].filter(Boolean))
    // `savedOrder` holds the added cards too, each placed as it is claimed; `order` only the cards on the desk.
    const savedOrder = saved.cards && copyOrder(saved.cards)
    const order = copyOrder(saved.cards ?? DEFAULT_COLUMNS)
    SIDES.forEach((side) => { order[side] = order[side].filter((id) => BUILT_IN_SIDE_CARDS.includes(id)) })
    return { widths, board, lastBar, order, savedOrder, heights, folded, deskWidth, byHand, isStored: settingsStore.get('layout') !== undefined }
  }

  // Exported to be read with no page.
  window.deskLayout = { readLayout }

  const columnWidthFor = (deskWidth, widest) => Math.min(widest, Math.floor((deskWidth - 4 * DESK_MARGIN_PX - MEASURED_BOARD_ROOM_PX) / 2))

  // A bar moves by a drag or by the arrow keys, across its own line. `grab()` takes hold of it where it is and returns the
  // move to a number of pixels from there, rightwards or downwards positive.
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
      // Or the arrow would scroll a desk wider than the window, or a column taller than the desk.
      e.preventDefault()
      grab()(direction * BAR_KEY_STEP_PX)
    })
  }

  // `emptyCards` holds the cards hidden for having nothing to show, which is not the solver closing them.
  function createLayout (root, desk, columns, columnBars, cards, emptyCards) {
    let { widths, board, lastBar, order, savedOrder, heights, folded, deskWidth, byHand, isStored } = readLayout()
    // `pinsCardWidthUncut`: the Pinned card's width that wraps no line of a pin's name, 0 with nothing pinned or the card
    // closed. `mouseCardHeight` and `modeCardHeight`: the Mouse and Mode cards' whole heights that fit every tool they are
    // sized for at a card width. Each set by whoever knows the
    // card's content. Until `mouseCardHeight` is set nothing is measured.
    const fit = { mouseCardHeight: null, modeCardHeight: null, pinsCardWidthUncut: null }

    const isShown = (id) => !cards[id].node.hidden
    const hasShownCard = (side) => order[side].some(isShown)
    const isShownIn = (side, id) => order[side].includes(id) && isShown(id)
    const isTallDesk = () => desk.clientHeight > desk.clientWidth
    const isAllFolded = (side) => hasShownCard(side) && !order[side].some(isOpen)
    // Measured under the bar at its unscaled height: the bar grows with this scale, so the desk's own height would feed back into it.
    const textScale = () => {
      const deskHeight = root.clientHeight - parseFloat(getComputedStyle(root).getPropertyValue('--ui-bar-base'))
      return clamp(Math.min(desk.clientWidth / TEXT_SCALE_FROM.w, deskHeight / TEXT_SCALE_FROM.h), 1, TEXT_SCALE_MAX)
    }

    const showFolds = (shownFolded) => CLOSEABLE_CARDS.forEach((id) => {
      const isFolded = shownFolded.has(id)
      cards[id].node.classList.toggle('is-folded', isFolded)
      cards[id].fold.show(isFolded ? ARROW_RIGHT_ICON : ARROW_DOWN_ICON, foldLabel(id, isFolded))
    })

    const widthOf = (side) => widths[side] ?? UNMEASURED_WIDTH_PX[side]
    // The room of a desk's width that its columns and the Board share, beside this many side columns.
    const roomBeside = (count) => desk.clientWidth - (2 + count) * DESK_MARGIN_PX

    // The Board card's width round a grid as wide as the one drawn in it now, a scrollbar of its body's included.
    const cardWidthRoundGrid = () => Math.ceil(cards.board.body.firstElementChild.getBoundingClientRect().width) +
      cards.board.node.offsetWidth - boardView.bodyRoom().w

    // The Board card's width round the board fitted in a card this wide; the card and a zoom are given back.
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

    // The room the kept Board width has beside its grid at the current zoom: a zoomed grid is as drawn, a fitted one as it
    // fits that width at the desk's height. None until the cards are sized, since nothing can fit the board before that.
    function blankBesideGrid () {
      if (!fit.mouseCardHeight) {
        return 0
      }
      const grid = boardView.zoomedCellPx() === null ? fittedAt(board) : cardWidthRoundGrid()
      return Math.max(0, board - Math.max(grid, BOARD_CARD_MIN_WIDTH_PX))
    }

    // The least a narrow window leaves a side column drawn this wide: the one with an open Pinned card keeps the width that
    // wraps no pin's name, or all of its own where it is narrower than that already or the width is not yet known.
    function leastWidth (side, width) {
      const hasPins = isShownIn(side, 'pins') && !folded.has('pins')
      const uncut = !hasPins ? 0 : fit.pinsCardWidthUncut ? fit.pinsCardWidthUncut() : width
      return Math.min(width, Math.max(columnMinPx(side), uncut))
    }

    // Each side column's width as this window draws it. A window too narrow for the kept widths beside the Board's kept
    // width takes the room from the Board's blank beside its grid first, then from the side columns down to their least
    // widths, the one whose bar moved last after the other (Chris, 2026-12-05); what is still short the Board gives
    // (desk.css), and nothing narrowed is saved.
    // What a card's title bar takes: its padding, borders and shown parts, and the gaps between them.
    function titleBarWidth (id) {
      const { head, node } = cards[id]
      const style = getComputedStyle(head)
      const parts = [...head.children].filter((part) => part.offsetWidth > 0)
      return parseFloat(style.paddingLeft) + parseFloat(style.paddingRight) + node.offsetWidth - node.clientWidth +
        parts.reduce((sum, part) => sum + part.offsetWidth, 0) + Math.max(0, parts.length - 1) * parseFloat(style.columnGap)
    }
    const foldedWidth = (side) => Math.ceil(Math.max(FOLDED_COLUMN_WIDTH_PX * textScale(), ...order[side].filter(isShown).map(titleBarWidth)))

    function widthsToDraw () {
      const shown = SIDES.filter(hasShownCard)
      const drawn = Object.fromEntries(SIDES.map((side) => [side, isAllFolded(side) ? foldedWidth(side) : Math.max(widthOf(side), columnMinPx(side))]))
      let short = shown.reduce((sum, side) => sum + drawn[side], board) - roomBeside(shown.length)
      if (short > 0) {
        short -= blankBesideGrid()
      }
      for (const side of shown.filter((key) => !isAllFolded(key)).sort((a, b) => Number(a === lastBar) - Number(b === lastBar))) {
        if (short <= 0) {
          break
        }
        const given = Math.min(short, drawn[side] - leastWidth(side, drawn[side]))
        drawn[side] -= given
        short -= given
      }
      return drawn
    }
    // The Board's width to keep beside two columns, a hidden one counted at the width it keeps.
    const boardBeside = (drawn) => Math.max(BOARD_CARD_MIN_WIDTH_PX, Math.floor(SIDES
      .reduce((room, side) => room - (hasShownCard(side) ? drawn[side] : widthOf(side)), roomBeside(2))))

    // Each side column's width as drawn now, by `showWidths`.
    let drawnWidths = {}
    function showWidths () {
      drawnWidths = widthsToDraw()
      Object.entries(drawnWidths).forEach(([side, width]) => {
        columns[side].style.width = `${width}px`
        columns[side].style.minWidth = `${isAllFolded(side) ? width : columnMinPx(side)}px`
      })
      // Finding the grid's width fits the board in another card, which a card left at its size would not undo.
      if (fit.mouseCardHeight && boardView.zoomedCellPx() === null) {
        boardView.fitBoard()
      }
    }
    // The default order is left out, so a desk no card has moved on follows the default.
    const isDefaultOrder = () => JSON.stringify(order) === JSON.stringify(DEFAULT_COLUMNS)
    // The order to save: the desk's, with each saved card no script has added yet put back where it was.
    function orderToSave () {
      const unclaimed = (side) => (savedOrder?.[side] ?? []).filter((id) => !Object.hasOwn(cards, id))
      if (isDefaultOrder() && !SIDES.some((side) => unclaimed(side).length)) {
        return undefined
      }
      const kept = copyOrder(order)
      SIDES.forEach((side) => unclaimed(side).forEach((id) => insertAsSaved(kept[side], savedOrder[side], id)))
      return kept
    }
    // Every save records the desk's width as it is now, so a later desk is compared with the one the layout was last set in.
    const save = () => {
      deskWidth = desk.clientWidth
      settingsStore.set('layout', { ...widths, board, lastBar, cards: orderToSave(), heights, folded: [...folded], deskWidth, byHand: [...byHand] })
    }
    const showOrder = () => Object.entries(columns).forEach(([side, node]) => node.append(...order[side].flatMap((id) => [cards[id].node, cards[id].bar])))

    showOrder()

    // The widest a column can be drawn now: what it has and what the Board can still give.
    const roomFor = (side) => columns[side].offsetWidth + cards.board.node.offsetWidth - BOARD_CARD_MIN_WIDTH_PX

    // A folded column's width is not the solver's to set: its bar keeps the gap and takes no pointer or key.
    const showBars = () => Object.entries(columnBars).forEach(([side, bar]) => {
      bar.hidden = !hasShownCard(side)
      bar.classList.toggle('is-still', isAllFolded(side))
    })
    // What assistive tech reads off a focusable separator, from the columns as drawn.
    const describeColumnBars = () => Object.entries(columnBars).filter(([, bar]) => !bar.hidden && !bar.matches('.is-still'))
      .forEach(([side, bar]) => describeBar(bar, columnMinPx(side), roomFor(side), columns[side].offsetWidth))

    // A move starts from the column as drawn and trades width with the Board alone. The other column's kept width stays,
    // drawn as it was: it gives room before the column whose bar this now is.
    function grabColumnBar (side) {
      const least = columnMinPx(side)
      // A folded column is drawn narrow, and the Board's width is kept beside the width it unfolds to.
      const drawn = Object.fromEntries(SIDES.map((key) => [key, isAllFolded(key) ? widthOf(key) : drawnWidths[key]]))
      const from = drawn[side]
      const most = Math.max(from, roomFor(side))
      const widens = side === 'left' ? 1 : -1
      return (dx) => {
        const width = Math.round(clamp(from + widens * dx, least, most))
        if (width !== drawnWidths[side]) {
          widths[side] = width
          byHand.add(side)
          lastBar = side
          board = boardBeside({ ...drawn, [side]: width })
          save()
          layout()
        }
      }
    }

    const sideOf = (id) => SIDES.find((side) => order[side].includes(id))
    const isOpen = (id) => isShown(id) && !folded.has(id)
    // The card that takes the rest of its column.
    const bottomOf = (side) => order[side].findLast(isOpen)
    // The height Mode and Mouse are sized to, where it is known.
    const fittedHeight = (id) => {
      const height = id === 'mouse' ? fit.mouseCardHeight : id === 'mode' ? fit.modeCardHeight : null
      return height && isShown(id) ? height(cards[id].node.offsetWidth) : null
    }

    // The least a drag or a short column leaves a card: a folded card its title bar, a reading card its smallest height, a
    // tool card the whole of its content.
    function leastHeight (id) {
      const { node } = cards[id]
      if (folded.has(id)) {
        return node.offsetHeight
      }
      if (READING_MIN_HEIGHT_PX[id]) {
        return READING_MIN_HEIGHT_PX[id]
      }
      const { flexBasis } = node.style
      const sized = node.classList.contains('is-sized')
      const fitted = fittedHeight(id)
      node.classList.remove('is-sized')
      node.style.flex = `0 0 ${fitted === null ? 'auto' : `${fitted}px`}`
      const height = node.offsetHeight
      node.style.flex = ''
      node.style.flexBasis = flexBasis
      node.classList.toggle('is-sized', sized)
      return height
    }

    // Each card's height as desk.css takes it: the one a bar set, else its content's. The bottom card's set height waits
    // until it is the bottom card no longer. In a column with a set height the bottom reading card takes only what is left,
    // so it is the first to give.
    function showHeights () {
      SIDES.forEach((side) => {
        const bottom = bottomOf(side)
        const setHeight = (id) => (isOpen(id) && id !== bottom ? heights[id] : undefined)
        const isSized = order[side].some((id) => setHeight(id) !== undefined)
        columns[side].classList.toggle('is-sized', isSized)
        order[side].forEach((id) => {
          const { node } = cards[id]
          const set = setHeight(id)
          const fitted = fittedHeight(id)
          node.classList.toggle('is-sized', set !== undefined)
          if (id === 'mode' && fitted !== null) {
            node.style.setProperty('--ui-content-height', `${fitted}px`)
          }
          const basis = folded.has(id) ? null : set ?? (isSized && id === bottom && READING_MIN_HEIGHT_PX[id] ? 0 : fitted)
          node.style.flexBasis = basis === null ? '' : `${basis}px`
        })
      })
    }

    // desk.css lays the columns out; these are the heights it cannot read off a card's content.
    function sizeToContent () {
      const { rules } = cards
      if (isOpen('rules')) {
        rules.node.style.setProperty('--ui-rules-need', `${rulesCard.height(rules, rules.node.offsetWidth)}px`)
      }
      showHeights()
      if (isOpen('rules')) {
        // Rules keeps its least height only out of what the other cards of its column can spare, however many moved there.
        const side = sideOf('rules')
        const taken = order[side].filter((id) => id !== 'rules' && isShown(id)).reduce((sum, id) => sum + leastHeight(id) + CARD_GAP_PX, 0)
        rules.node.style.setProperty('--ui-rules-spare', `${columns[side].clientHeight - taken}px`)
      }
    }

    // A bar under an open card sets that card's height while an open card below it can give or take the difference. Under
    // any other card with one below it the bar is only the gap.
    function showCardBars () {
      Object.values(order).forEach((ids) => ids.forEach((id, at) => {
        const below = ids.slice(at + 1)
        cards[id].bar.hidden = !isShown(id) || !below.some(isShown)
        cards[id].bar.classList.toggle('is-still', folded.has(id) || !below.some(isOpen))
      }))
    }

    // The heights a bar can give the card above it: down to its least, and up by what the bottom card can give.
    function cardRange (id) {
      const bottom = bottomOf(sideOf(id))
      const from = cards[id].node.offsetHeight
      const give = Math.max(0, cards[bottom].node.offsetHeight - leastHeight(bottom))
      return { from, least: Math.min(from, leastHeight(id)), most: from + give }
    }

    // A move starts from the card as drawn, and the bottom card alone pays for it. The card under the bar, where it is a
    // reading card drawn short of its text and not the bottom card, keeps that height too, or the room the bottom card
    // gives would go to it. No other card's height is saved.
    function grabCardBar (id) {
      const side = sideOf(id)
      const { from, least, most } = cardRange(id)
      const under = order[side].slice(order[side].indexOf(id) + 1).find(isShown)
      const isHeld = under && under !== bottomOf(side) && READING_MIN_HEIGHT_PX[under] && isOpen(under) &&
        cards[under].body.scrollHeight > cards[under].body.clientHeight
      const held = isHeld ? { [under]: cards[under].node.offsetHeight } : {}
      return (dy) => {
        const height = Math.round(clamp(from + dy, least, most))
        if (height !== cards[id].node.offsetHeight) {
          Object.assign(heights, held, { [id]: height })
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
    const describeCardBars = () => CLOSEABLE_CARDS.filter((id) => !cards[id].bar.hidden && !cards[id].bar.matches('.is-still'))
      .forEach((id) => {
        const { from, least, most } = cardRange(id)
        describeBar(cards[id].bar, least, most, from)
      })

    // Each shown side column's width from its content. The Board is sized beside a right column of its unmeasured width, and
    // width it does not need is shared out to the side columns, each up to SIDE_COLUMN_MAX_PX; what neither takes is the
    // Board card's blank round its grid. The right column then takes what its pins need: what it gives up of its share goes
    // to the left column, up to SIDE_COLUMN_MAX_PX, when Rules shows, and what it needs more comes out of the left column
    // and the spare width, never out of the grid. A desk taller than it is wide shares nothing out and gives up nothing to
    // the left column, so each column keeps its least width (the right one what its pins need) and the Board the rest.
    function measureWidths () {
      const width = desk.clientWidth
      const columnHeight = desk.clientHeight - 2 * TOP_MARGIN_PX
      const hasLeft = hasShownCard('left')
      const hasRight = hasShownCard('right')
      const gaps = (2 + Number(hasLeft) + Number(hasRight)) * DESK_MARGIN_PX
      const leftMin = hasLeft ? columnMinPx('left') : 0
      let rightWidth = hasRight ? Math.max(columnWidthFor(width, UNMEASURED_WIDTH_PX.right), columnMinPx('right')) : 0

      const boardMax = Math.max(MEASURED_BOARD_ROOM_PX, width - gaps - leftMin - rightWidth)
      const boardWidth = Math.min(boardMax, fittedAt(boardMax))

      const leftMax = hasLeft ? Math.max(leftMin, Math.min(SIDE_COLUMN_MAX_PX, width - gaps - boardWidth - rightWidth)) : 0
      const hasMouse = isShownIn('left', 'mouse')
      const hasRules = isShownIn('left', 'rules')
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
      // What neither can take is the Board card's blank round its grid.
      const sideRoom = width - gaps - boardWidth
      const widened = (has, current, target) => (has ? clamp(target, current, Math.max(current, SIDE_COLUMN_MAX_PX)) : 0)
      // A desk taller than it is wide gives the Board the rest instead, so each column stays at its least width.
      const isTall = isTallDesk()
      if (!isTall) {
        const leftShare = widened(hasLeft, leftWidth, Math.floor(sideRoom / 2))
        rightWidth = widened(hasRight, rightWidth, sideRoom - leftShare)
        leftWidth = widened(hasLeft, leftWidth, sideRoom - rightWidth)
      }

      if (hasRight) {
        // The cards' text grows with the desk, so the column's least width does too.
        const least = Math.round(rightMeasuredMinPx() * textScale())
        const wanted = clamp(fit.pinsCardWidthUncut(), least, Math.max(least, columnWidthFor(width, SIDE_COLUMN_MAX_PX)))
        const measured = Math.min(wanted, width - gaps - boardWidth - leftMin)
        const givenUp = rightWidth - measured
        rightWidth = measured
        if (givenUp < 0) {
          leftWidth = Math.min(leftWidth, width - gaps - boardWidth - rightWidth)
        } else if (hasRules && !isTall) {
          // The left column takes it up to SIDE_COLUMN_MAX_PX: the rest is the Board card's blank round its grid.
          leftWidth = widened(hasLeft, leftWidth, leftWidth + givenUp)
        }
      }
      return { left: Math.floor(leftWidth), right: Math.floor(rightWidth) }
    }

    // A column is measured the first time it shows with no width saved for it, and again once Reset layout or a desk more
    // than REMEASURE_SHARE wider or narrower than the layout's (`adaptToDesk`) drops its width.
    function measureUnsaved () {
      const unsaved = SIDES.filter((side) => widths[side] === undefined && hasShownCard(side))
      if (!unsaved.length) {
        return
      }
      // A folded card's body measures nothing, so the columns are measured with every card unfolded.
      showFolds(new Set())
      const measured = measureWidths()
      showFolds(folded)
      unsaved.forEach((side) => { widths[side] = measured[side] })
      board = boardBeside({ left: widthOf('left'), right: widthOf('right') })
      save()
      showWidths()
    }

    function layout () {
      root.style.setProperty('--ui-text-scale', textScale())
      desk.classList.toggle('is-tall', isTallDesk())
      showBars()
      showFolds(folded)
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

    // A desk much wider or narrower than the layout's: the widths no bar set and the heights are measured again, a width a bar
    // set follows the desk's width within its least and SIDE_COLUMN_MAX_PX, and the folds stay. A stored layout with no
    // recorded width is saved again at this desk's, and nothing else about it changes.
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
      widths = {}
      byHand = new Set()
      deskWidth = desk.clientWidth
      board = BOARD_CARD_MIN_WIDTH_PX
      lastBar = undefined
      heights = {}
      savedOrder = undefined
      order = copyOrder(DEFAULT_COLUMNS)
      showOrder()
      folded = new Set()
      settingsStore.set('closedCards', undefined)
      CLOSEABLE_CARDS.forEach((id) => {
        showOrHide(cards[id], id, emptyCards)
      })
      layout()
    }

    function watchSideCard (id) {
      cards[id].onFold = () => {
        if (!folded.delete(id)) {
          folded.add(id)
        }
        save()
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
      } else {
        emptyCards.delete('recent')
      }
      showOrHide(cards.recent, 'recent', emptyCards)
      layout()
    }

    // `above` and `below` are the shown cards the slot lies between, the moved card left out, either one null at an end.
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

    // The side column's part of the desk: its own box while it shows, else the Board's end it would take.
    function columnArea (side) {
      if (hasShownCard(side)) {
        return columns[side].getBoundingClientRect()
      }
      const board = cards.board.node.getBoundingClientRect()
      const width = Math.min(widthOf(side), board.width / 2)
      const left = side === 'left' ? board.left : board.right - width
      return { left, right: left + width, width, top: board.top, bottom: board.bottom }
    }

    // The slot of a side column under a point, as `moveCard` takes it, with `line`, where the drop line goes. Null over
    // the Board and off the desk: a card is never dropped beside the Board.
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
      const room = hasShownCard(side) ? 0 : area.bottom - area.top
      return { side, above, below, line: { left: area.left, top: lineY, width: area.width, room } }
    }

    function placeAddedCard (id, side) {
      DEFAULT_COLUMNS[side].push(id)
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
    CLOSEABLE_CARDS.forEach(watchSideCard)
    adaptToDesk()
    layout()
    // Pins and chips change these tool cards' heights, and with them what is left for Rules. Sized in the next frame: a
    // size changed inside the observer's own callback is reported as a page error.
    const toolHeights = new ResizeObserver(() => requestAnimationFrame(() => {
      sizeToContent()
      describeCardBars()
    }))
    ;['pins', 'recent'].forEach((id) => toolHeights.observe(cards[id].node))
    window.addEventListener('resize', layout)
    window.addEventListener('resize', settleResize)

    return { fit, relayout: layout, resetLayout, setCardClosed, setRecentEmpty, placeAddedCard }
  }

  // A side card is dragged by its title bar to a slot of either side column. The Board cannot be dragged. Returns the
  // function that makes a card draggable.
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

  // At the left end, else without the answer check's words, else beside smaller buttons, and only then cut to
  // the room left of the first control.
  function placeHeading (bar, tooltip) {
    const heading = bar.querySelector('.ui-heading')
    const title = heading.querySelector('h1')
    const author = heading.querySelector('.ui-author')
    // Read afresh at each use: a class set here can take a control out of the bar.
    const controls = () => [...bar.children].filter((node) => node !== heading && !node.matches('.ui-spacer') && node.offsetWidth > 0)
    const room = () => Math.min(...controls().map((node) => node.getBoundingClientRect().left)) - HEADING_GAP_PX -
            heading.getBoundingClientRect().left
    const isClear = () => heading.getBoundingClientRect().width <= room()
    bar.classList.remove('is-answer-gone', 'is-compact')
    heading.classList.remove('is-cut', 'is-author-gone')
    heading.style.removeProperty('max-width')
    for (const step of ['is-answer-gone', 'is-compact']) {
      if (isClear()) {
        break
      }
      bar.classList.add(step)
    }
    if (!isClear()) {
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

  // Resolves to `{ bar, cards, closeButtons, relayout, resetLayout, fit, closeableCards, isCardClosed, isCardEmpty, setCardClosed,
  // setRecentEmpty, addCard, onCardAdded }` once the desk is built, and `window.boardView` mounted, for the files that fill the
  // bar and the cards. `closeableCards` is `[id, title]` per card the solver can close, in the Cards menu's order, and
  // `closeButtons` each one's header ×, by id. `addCard({ id, title, column })` is for another script (#850): it adds a side
  // card at the bottom of `column` (`left` or `right`, `right` by default) and returns its body to fill; it throws for an id
  // not of `ADDED_ID`'s letters, one a built-in card has and one already added. `onCardAdded(([id, title], closeButton) => …)`
  // hears every card added, those added before it included.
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
    const deskLayout = createLayout(desk.root, desk.desk, desk.columns, desk.columnBars, desk.cards, emptyCards)
    watchHeading(desk.topBar)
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
    // A narrow desk gives the side columns what the Board's grid leaves, so they follow the grid's size: a zoom, an option or
    // a change of the puzzle's size. In the next frame, since a layout fits the board. Fit is heard by itself: it can draw the
    // grid at the same size in a card it has room to widen.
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
      CARD_TITLES[id] = title
      CLOSEABLE_CARDS.push(id)
      READING_MIN_HEIGHT_PX[id] = ADDED_CARD_MIN_HEIGHT_PX
      const card = desk.cards[id] = newCard(id, 'ui-card-added')
      const closeButton = addSideParts(card, id)
      deskLayout.placeAddedCard(id, column)
      addedCards.push([[id, title], closeButton])
      addedListeners.forEach((listener) => listener([id, title], closeButton))
      return card.body
    }
    function onCardAdded (listener) {
      addedListeners.push(listener)
      addedCards.forEach((added) => listener(...added))
    }
    return {
      bar: desk.topBar,
      cards: desk.cards,
      closeButtons: desk.closeButtons,
      relayout: deskLayout.relayout,
      resetLayout,
      fit: deskLayout.fit,
      closeableCards: CLOSEABLE_CARDS.map((id) => [id, CARD_TITLES[id]]),
      isCardClosed,
      isCardEmpty: (id) => emptyCards.has(id),
      setCardClosed: deskLayout.setCardClosed,
      setRecentEmpty: deskLayout.setRecentEmpty,
      addCard,
      onCardAdded
    }
  })
  // A failed load needs no second report: the paste page answers it. Anything else that stopped the desk shows the
  // failure message and is thrown again, so it shows as a page error.
  window.deskReady.catch((error) => engine.ready.then(() => {
    window.solvePage.showFailure()
    throw error
  }, () => {}))
})()
