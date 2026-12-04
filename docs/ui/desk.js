// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, addTooltip, readStored, storeFlag, clamp } = window.uiKit
  const { boardView, rulesCard, deskOverlaps } = window
  const { CARD_GAP_PX, DESK_MARGIN_PX, EDGE_MARGIN_PX, TOP_MARGIN_PX, boxOf, meetingPairs } = deskOverlaps

  const LEFT_COLUMN_WIDTH_PX = 380
  // The right column's width before its pins are fitted: it sizes the fitted Board, and holds where no fit chose a width.
  const RIGHT_COLUMN_WIDTH_PX = 410
  // The fitted right column's least width at text scale 1, whatever is pinned and with Pinned closed too (Chris, 2026-12-04).
  const RIGHT_COLUMN_FITTED_MIN_PX = 370
  const MIN_COLUMN_WIDTH_PX = 240
  const MIN_BOARD_WIDTH_PX = 300
  const MIDDLE_ROUNDING_PX = 1
  const LEFT_WIDTH_STEP_PX = 8
  const LAYOUT_KEY = 'chinstrap-solve-layout-v1'
  const DRAG_THRESHOLD_PX = 4
  const REFIT_DELAY_MS = 150
  // The most of the left column Rules keeps when Mouse needs the room (Chris, 2026-11-17).
  const RULES_SHARE = 0.55
  const SIDE_COLUMN_MAX_PX = 640
  // A wide but short desk has no height for bigger text, so the tighter of width and height sets the scale.
  const TEXT_SCALE_FROM = { w: 1600, h: 900 }
  const TEXT_SCALE_MAX = 1.5
  const HEADING_GAP_PX = 12
  // A cut author needs this much room to show "by" and a few letters of the name; with less it gives its room and the gap to the title.
  const MIN_AUTHOR_PX = 60
  const MIN_SIZE = { board: [240, 200], mouse: [260, 140], pins: [240, 110], mode: [280, 170], recent: [240, 56], rules: [200, 80] }
  // Each card is kept closed in its own key, apart from the layout, which is dropped or cut to places for another puzzle: a
  // closed card stays closed on every puzzle, through a reload, until the Cards menu or Reset layout opens it.
  const CLOSEABLE_CARDS = ['rules', 'mouse', 'pins', 'mode', 'recent']
  const closedKey = (id) => `chinstrap-solve-${id}-closed-v1`
  const CARD_CLOSED = '1'
  const isCardClosed = (id) => localStorage.getItem(closedKey(id)) === CARD_CLOSED
  // A card is off the desk while the solver has it closed or it has nothing to show.
  const showOrHide = (card, id, emptyCards) => { card.node.hidden = isCardClosed(id) || emptyCards.has(id) }
  const FIT_TOOLTIP = 'Double-click to fit automatically'
  // desk.css places and styles each handle by the same name.
  const RESIZE_HANDLES = {
    top: ['top'],
    right: ['right'],
    bottom: ['bottom'],
    left: ['left'],
    'top-left': ['top', 'left'],
    'top-right': ['top', 'right'],
    'bottom-right': ['bottom', 'right'],
    'bottom-left': ['bottom', 'left']
  }

  const LEFT_COLUMN = ['rules', 'mouse']
  const RIGHT_COLUMN = ['pins', 'mode', 'recent']
  const CARD_TITLES = { board: 'Board', mouse: 'Mouse', rules: 'Rules', pins: 'Pinned', mode: 'Mode', recent: 'Recent' }

  const keepsHeight = (node) => node.classList.contains('is-sized')

  function build (info) {
    const bar = el('header', { class: 'ui-bar' }, [
      el('div', { class: 'ui-heading' }, [
        // A page keeps its h1 for screen readers, whether or not the link names the puzzle.
        el('h1', { class: info.title ? 'ui-title' : 'ui-title ui-sr-only' }, [info.title || 'Untitled puzzle']),
        el('span', { class: 'ui-author' }, [info.author ? `by ${info.author}` : ''])
      ]),
      el('span', { class: 'ui-spacer' })
    ])
    const desk = el('div', { class: 'ui-desk' })
    const cards = {}
    Object.entries(CARD_TITLES).forEach(([id, title]) => {
      const body = el('div', { class: 'ui-body' })
      const head = el('div', { class: 'ui-head' }, [el('h2', {}, [title])])
      // A native tooltip: a Web Awesome one on each of the 48 handles slowed every tool change, since each is laid out
      // again with the page.
      const handles = Object.keys(RESIZE_HANDLES).map((name) =>
        el('div', { class: `ui-resize ui-resize-${name}`, 'data-testid': `resize-${name}`, title: FIT_TOOLTIP }))
      cards[id] = {
        body,
        head,
        handles,
        node: el('section', { class: `ui-card ui-card-${id}`, 'aria-label': title }, [head, body, ...handles])
      }
      desk.append(cards[id].node)
    })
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
    cards.rules.head.append(el('span', { class: 'ui-rules-text' }, [rulesText.smaller, rulesText.bigger]))
    if (rulesCard.hasRules(info.rules)) {
      rulesCard.show(cards.rules.body, info.rules)
    }
    const root = el('div', { class: 'ui-root' }, [bar, desk])
    engine.ignoreChangesIn(root)
    document.body.append(root)
    return { bar, desk, cards, zoom, rulesText, closeButtons }
  }

  // Per card id: `w`, `h` (set once the card was resized; `h` only when its height was set) and `x`, `y`, `vw`, `vh` (set
  // once it was dragged, or by the fitted layout: where it sat, in a desk of `vw` x `vh`). A card with a place keeps its
  // gap to the nearer edges when the desk changes size, so zooming the browser out and back in returns the same layout.
  // `fitted` marks an entry the fitted layout wrote. Otherwise `hw` and `hh` are 1 for the axes the solver resized and
  // `placed` 1 once the solver dragged the card by its header; readLayout fills them in for an entry from an older version.
  // A smaller desk clamps a card on the screen only: `w` and `h` of a resized axis stay the solver's, so a desk grown back returns them.
  // `puzzle` beside the cards names the puzzle the sizes were set on (`engine.getOriginalPuzzleId()`).
  // An entry from an older version carries no such flag: its size was the solver's, and its place too once it had one.
  function withFlags (entry) {
    if (entry.fitted) {
      return entry
    }
    return { ...entry, hw: entry.hw ?? 1, hh: entry.hh ?? 1, placed: entry.placed ?? Number(entry.x !== undefined) }
  }

  function readLayout () {
    // An unreadable layout is only card places, cheap to redo: the desk opens on the fitted one.
    const saved = readStored(LAYOUT_KEY, (stored) => stored !== null && typeof stored === 'object', {}, 'card places')
    const isNumbers = (entry) => entry && typeof entry === 'object' && Object.values(entry).every(Number.isFinite)
    const layout = {}
    Object.keys(CARD_TITLES).forEach((id) => {
      if (isNumbers(saved[id])) {
        layout[id] = withFlags(saved[id])
      }
    })
    return { layout, puzzle: saved.puzzle }
  }

  // The left edge on a desk `deskWidth` wide of a card `width` wide whose kept entry has a place: the kept left edge, or for
  // a card that sat in the desk's right half, the kept gap to the right edge.
  const anchoredLeft = (entry, deskWidth, width) =>
    (entry.x + entry.w / 2 > entry.vw / 2 ? deskWidth - (entry.vw - entry.x - entry.w) - width : entry.x)

  const isByHand = (entry, flag) => Boolean(entry?.[flag])
  const isAutomatic = (entry) => ['hw', 'hh', 'placed'].every((flag) => !isByHand(entry, flag))

  function setHeight (node, px) {
    node.style.height = `${px}px`
    node.classList.add('is-sized')
  }

  const columnWidthFor = (deskWidth, widest) => Math.max(MIN_COLUMN_WIDTH_PX,
    Math.min(widest, Math.floor((deskWidth - 4 * DESK_MARGIN_PX - MIN_BOARD_WIDTH_PX) / 2)))

  const columnMinWidth = (ids) => Math.max(MIN_COLUMN_WIDTH_PX, ...ids.map((id) => MIN_SIZE[id][0]))

  // A card's height with nothing set on it, read and put back in one task, so no ResizeObserver sees the change.
  function naturalHeight (node) {
    const { height } = node.style
    const wasSized = node.classList.contains('is-sized')
    node.style.height = ''
    node.classList.remove('is-sized')
    const natural = node.offsetHeight
    node.style.height = height
    node.classList.toggle('is-sized', wasSized)
    return natural
  }

  const axesOf = (edges) => [...(edges.some((e) => e === 'left' || e === 'right') ? ['w'] : []), ...(edges.some((e) => e === 'top' || e === 'bottom') ? ['h'] : [])]

  // `emptyCards` holds the cards hidden for having nothing to show, which is not the solver closing them.
  function createLayout (desk, cards, bar, emptyCards) {
    let saved = {}
    let placesKept = null
    // The entries the solver made for empty cards, out of the layout's way and written back with it: whole when set on this
    // puzzle, else only the place.
    let away = {}

    // For Rules at least one line of its text at the size it shows.
    function minHeightOf (id) {
      const { node, body } = cards[id]
      if (id !== 'rules') {
        return MIN_SIZE[id][1]
      }
      const style = getComputedStyle(body)
      // A rules line's own least height (desk.css's .ui-rules-line) can exceed the line height.
      const line = Math.max(parseFloat(style.lineHeight), body.firstElementChild ? parseFloat(getComputedStyle(body.firstElementChild).minHeight) || 0 : 0)
      const oneLine = line + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom)
      return Math.max(MIN_SIZE.rules[1], Math.ceil(node.offsetHeight - body.clientHeight + oneLine))
    }

    // The kept layout as this puzzle opens it: whole when its sizes were set on this puzzle, else only the places the solver
    // gave cards, the sizes left to the fit.
    const solverPlaces = (entries) => Object.fromEntries(Object.entries(entries)
      .filter(([, entry]) => entry.x !== undefined && !entry.fitted).map(([id, { x, y, vw, vh }]) => [id, { x, y, vw, vh }]))

    function openLayout () {
      const { layout, puzzle } = readLayout()
      const isSamePuzzle = puzzle === engine.getOriginalPuzzleId()
      const kept = isSamePuzzle ? layout : solverPlaces(layout)
      emptyCards.forEach((id) => {
        if (kept[id] && !kept[id].fitted) {
          away[id] = kept[id]
          delete kept[id]
        }
      })
      if (isSamePuzzle) {
        saved = kept
      } else {
        placesKept = Object.keys(kept).length ? kept : null
      }
    }

    function writeLayout () {
      localStorage.setItem(LAYOUT_KEY, JSON.stringify({ ...away, ...saved, puzzle: engine.getOriginalPuzzleId() }))
    }

    // The kept layout goes, but the places of the empty cards stay, as places that hold for any puzzle.
    function dropLayout () {
      const places = solverPlaces(away)
      if (Object.keys(places).length) {
        localStorage.setItem(LAYOUT_KEY, JSON.stringify(places))
      } else {
        localStorage.removeItem(LAYOUT_KEY)
      }
    }

    const isMoved = (id) => saved[id]?.x !== undefined

    // `clamp` saves a smaller desk's clamp of a card the solver sized and never placed: the node shows only the room the desk
    // leaves it, so the entry keeps the hand size and the place and desk it was sized in.
    function saveCard (id, { resized = [], placed = false, clamp = false } = {}) {
      const { node } = cards[id]
      isFitted = false
      const before = saved[id]
      const keptSize = (axis, shown) => (clamp && isByHand(before, `h${axis}`) && before[axis] !== undefined ? before[axis] : shown)
      const entry = {
        w: keptSize('w', node.offsetWidth),
        hw: Number(resized.includes('w') || isByHand(before, 'hw')),
        hh: Number(resized.includes('h') || isByHand(before, 'hh')),
        placed: Number(placed || isByHand(before, 'placed'))
      }
      if (keepsHeight(node)) {
        entry.h = keptSize('h', node.offsetHeight)
      }
      if (isMoved(id)) {
        Object.assign(entry, clamp ? { x: before.x, y: before.y, vw: before.vw, vh: before.vh } : { x: node.offsetLeft, y: node.offsetTop, vw: desk.clientWidth, vh: desk.clientHeight })
      }
      saved[id] = entry
      writeLayout()
    }

    function keepPlace (id) {
      const { node } = cards[id]
      saved[id] = { ...saved[id], x: node.offsetLeft, y: node.offsetTop }
    }

    // `pinsCardWidthUncut`: the Pinned card's width that wraps no line of a pin's name, 0 with nothing pinned or the card closed.
    // `recentCardHeightAtOneRow`: the Recent card's height with one row of chips, the room kept for it while it is empty.
    // `mouseCardHeight` and `modeCardHeight`: the Mouse and Mode cards' whole heights that fit every tool they are sized for at
    // a card width. `sizeMouseBody`: sizes the Mouse card's body again, for when it opens. `pinsCardHeightAtThreeRows`: the Pinned
    // card's height with its chips in three rows, or its own height when they already take more. Each set by whoever knows
    // the card's content. Until `mouseCardHeight` is set the desk keeps variant L's fixed layout.
    const fit = { mouseCardHeight: null, modeCardHeight: null, sizeMouseBody: null, pinsCardHeightAtThreeRows: null, pinsCardWidthUncut: null, recentCardHeightAtOneRow: null }
    let fitPending = true

    // Fits the desk afresh: nothing of the kept layout is read, and the cards take the place the fit gives them.
    function refit () {
      saved = {}
      fitPending = true
      layout()
    }
    let isFitted = false

    const position = (id, x, y, w) => {
      const style = cards[id].node.style
      style.left = `${x}px`
      style.top = `${y}px`
      style.width = `${saved[id]?.w ?? Math.max(MIN_SIZE[id][0], w)}px`
    }

    const isShown = (id) => !cards[id].node.hidden
    const shownIds = (ids = Object.keys(cards)) => ids.filter((id) => isShown(id))

    function stack (ids, x, width) {
      let y = TOP_MARGIN_PX
      shownIds(ids).forEach((id) => {
        position(id, x, y, width)
        y += cards[id].node.offsetHeight + CARD_GAP_PX
      })
    }

    const textScale = () => clamp(Math.min(desk.clientWidth / TEXT_SCALE_FROM.w, desk.clientHeight / TEXT_SCALE_FROM.h), 1, TEXT_SCALE_MAX)

    function layout () {
      const width = desk.clientWidth
      const height = desk.clientHeight
      desk.style.setProperty('--ui-text-scale', textScale())
      // Heights first, so a card the solver made taller pushes the ones below it in its column.
      shownIds().forEach((id) => {
        const { node } = cards[id]
        node.style.height = ''
        node.classList.remove('is-sized')
        if (saved[id]?.h) {
          setHeight(node, saved[id].h)
        }
      })
      if (fitPending && fit.mouseCardHeight) {
        fitPending = false
        isFitted = true
        fitCards()
        if (placesKept) {
          const places = placesKept
          placesKept = null
          putBack(places)
        }
        return
      }
      const leftWidth = columnWidthFor(width, LEFT_COLUMN_WIDTH_PX)
      const rightWidth = columnWidthFor(width, RIGHT_COLUMN_WIDTH_PX)
      const rightX = width - DESK_MARGIN_PX - rightWidth
      const boardX = DESK_MARGIN_PX + leftWidth + DESK_MARGIN_PX
      stack(LEFT_COLUMN, DESK_MARGIN_PX, leftWidth)
      stack(RIGHT_COLUMN, rightX, rightWidth)
      position('board', boardX, TOP_MARGIN_PX, rightX - DESK_MARGIN_PX - boardX)
      if (!saved.board?.h) {
        setHeight(cards.board.node, Math.max(MIN_SIZE.board[1], height - 2 * TOP_MARGIN_PX))
      }
      // A Recent that was empty when the layout was kept has no entry: it takes its place, the column's bottom.
      if (!fitPending && isShown('recent') && !saved.recent) {
        placeRecentAlone()
      }
      keepShownInside()
    }

    // With no kept layout the fit places the cards, and nothing is kept for a nudge to change.
    function relayout () {
      layout()
      if (!fitPending) {
        repairOverlaps(deliberateOverlaps())
      }
    }

    function keepShownInside () {
      shownIds().forEach(keepInside)
    }

    const { columnBottom, overlappingPairs, repairOverlaps, keepGrowthClear, clearBelow } = deskOverlaps.create({
      desk,
      cards,
      minBoardWidth: MIN_SIZE.board[0],
      shownIds,
      minHeightOf,
      setHeight,
      isDragging: () => isDragging,
      keepDeskChange,
      deliberateOverlaps,
      isSizedByHand,
      writeKeptLayout: () => {
        if (localStorage.getItem(LAYOUT_KEY) !== null) {
          writeLayout()
        }
      }
    })

    function isSizedByHand (id) {
      return isByHand(saved[id], 'hw') || isByHand(saved[id], 'hh')
    }
    const isOnlySized = (id) => !saved[id].fitted && !isByHand(saved[id], 'placed') && isSizedByHand(id)
    // A card the solver gave a width and nothing else: its height still follows its content, so a card it covers below was
    // covered by that content.
    const isOnlyWidened = (id) => !isByHand(saved[id], 'placed') && isByHand(saved[id], 'hw') && !isByHand(saved[id], 'hh')
    const isSavedInThisDesk = (id) => saved[id].vw === desk.clientWidth && saved[id].vh === desk.clientHeight
    const isSameDesk = (a, b) => saved[a].vw === saved[b].vw && saved[a].vh === saved[b].vh

    // The first of the pair, in either order, that `test(it, the other)` holds for.
    const eitherWay = ([a, b], test) => (test(a, b) ? a : (test(b, a) ? b : undefined))

    // The card of a pair the solver only sized, when the other is fitted: a fitted card follows the desk, so the pair's overlap is
    // deliberate only in the desk the card was sized in.
    const sizedOverFitted = (pair) => (pair.every((id) => saved[id]) ? eitherWay(pair, (sized, other) => isOnlySized(sized) && saved[other].fitted) : undefined)
    const isClampedByDesk = (pair) => {
      const sized = sizedOverFitted(pair)
      return sized !== undefined && !isSavedInThisDesk(sized)
    }

    // A card the solver placed over a sized one overlaps it deliberately in the desk it was placed in too, since the sized
    // card keeps the desk it was sized in.
    function isDeliberate (pair) {
      if (sizedOverFitted(pair)) {
        return !isClampedByDesk(pair)
      }
      const placed = eitherWay(pair, (first, second) => isByHand(saved[first], 'placed') && isOnlySized(second))
      return isSameDesk(...pair) || (placed !== undefined && isSavedInThisDesk(placed))
    }

    // The overlaps the solver made, which a kept layout does not say apart from the ones a smaller window makes: pairs of
    // cards with a kept place whose saved boxes meet there (a card saved with no height has its current one), made in one
    // desk by the rule of `isDeliberate`. A fitted card counts, since the solver may have dragged a card over it.
    function deliberateOverlaps () {
      const boxSaved = (id) => {
        const { x, y, w, h = cards[id].node.offsetHeight } = saved[id]
        return { left: x, top: y, right: x + w, bottom: y + h }
      }
      const ids = shownIds().filter((id) => isMoved(id))
      const pairs = meetingPairs(ids, boxSaved)
      return new Map([...pairs].filter(([, pair]) => isDeliberate(pair)))
    }

    function putBack (places) {
      isFitted = false
      shownIds(Object.keys(places)).forEach((id) => {
        const { fitted, ...size } = saved[id]
        saved[id] = { ...size, ...places[id], hw: 0, hh: 0, placed: 1 }
        keepInside(id)
      })
      repairOverlaps(new Map())
    }

    // Unlike `position`, which gives a card its kept width, this sets every size itself.
    function place (id, x, y, w, h) {
      Object.assign(cards[id].node.style, { left: `${x}px`, top: `${y}px`, width: `${w}px` })
      setHeight(cards[id].node, h)
    }

    // Rules takes all the room Mouse leaves when Mouse shows its rows, so neither card leaves a gap; where that is less than its
    // text, Rules keeps up to RULES_SHARE of the column (Chris, 2026-11-17). With Mouse closed, the whole column.
    function rulesHeightFor (width, columnHeight) {
      if (!isShown('mouse')) {
        return columnHeight
      }
      const room = columnHeight - CARD_GAP_PX
      const kept = Math.min(rulesCard.height(cards.rules, width), Math.floor(RULES_SHARE * columnHeight))
      return clamp(Math.max(room - fit.mouseCardHeight(width), kept), MIN_SIZE.rules[1], room - MIN_SIZE.mouse[1])
    }

    // An empty Recent card keeps its room, so its arrival and departure move no other card.
    const awaitsRecent = () => emptyCards.has('recent') && !isCardClosed('recent')
    const holdsRightColumn = () => shownIds(RIGHT_COLUMN).length > 0 || awaitsRecent()

    // Where the column has room, Mode sits at its middle, never higher than under a three-row Pinned card, so pinning up to six
    // tools moves neither Mode nor Recent (Chris, 2026-11-17; three rows 2026-12-02); with Pinned closed Mode sits at the top
    // (ruled 2026-11-18).
    function placeRightColumn (x, width, columnHeight) {
      const bottom = TOP_MARGIN_PX + columnHeight
      const hasPins = isShown('pins')
      let top = TOP_MARGIN_PX
      if (hasPins) {
        const pins = cards.pins.node
        Object.assign(pins.style, { left: `${x}px`, top: `${TOP_MARGIN_PX}px`, width: `${width}px` })
        top += pins.offsetHeight + CARD_GAP_PX
      }
      const hasRecent = isShown('recent')
      const recentHeightWanted = () => (hasRecent ? naturalHeight(cards.recent.node) : fit.recentCardHeightAtOneRow())
      const recentNeeds = hasRecent || awaitsRecent() ? Math.max(MIN_SIZE.recent[1], recentHeightWanted()) : 0
      const recentRoom = recentNeeds ? recentNeeds + CARD_GAP_PX : 0
      if (isShown('mode')) {
        const modeHeight = Math.max(MIN_SIZE.mode[1], Math.min(fit.modeCardHeight(width), bottom - top - recentRoom))
        const middle = TOP_MARGIN_PX + Math.round((columnHeight - modeHeight) / 2)
        const underThreeRows = TOP_MARGIN_PX + fit.pinsCardHeightAtThreeRows() + CARD_GAP_PX
        const wanted = hasPins ? Math.max(middle, underThreeRows) : TOP_MARGIN_PX
        const modeTop = Math.max(top, Math.min(wanted, bottom - recentRoom - modeHeight))
        place('mode', x, modeTop, width, modeHeight)
        top = modeTop + modeHeight + CARD_GAP_PX
      }
      if (hasRecent) {
        const recentHeight = Math.max(MIN_SIZE.recent[1], Math.min(recentNeeds, bottom - top))
        place('recent', x, bottom - recentHeight, width, recentHeight)
      }
    }

    function placeLeftColumn (x, width, rulesHeight, columnHeight) {
      if (!isShown('rules')) {
        place('mouse', x, TOP_MARGIN_PX, width, columnHeight)
        return
      }
      place('rules', x, TOP_MARGIN_PX, width, rulesHeight)
      if (isShown('mouse')) {
        place('mouse', x, TOP_MARGIN_PX + rulesHeight + CARD_GAP_PX, width, columnHeight - CARD_GAP_PX - rulesHeight)
      }
    }

    const isColumnFitted = (ids) => ids.some((id) => saved[id]) && ids.every((id) => !saved[id] || saved[id].fitted)

    // A card being opened still has the place it had when it closed, so it does not say where the column is.
    function columnPlace (ids, opening) {
      const live = shownIds(ids).find((id) => id !== opening)
      if (live) {
        return { x: cards[live].node.offsetLeft, w: cards[live].node.offsetWidth }
      }
      const entry = saved[ids.find((id) => saved[id])]
      return { x: anchoredLeft(entry, desk.clientWidth, entry.w), w: entry.w }
    }

    const leftColumn = { ids: LEFT_COLUMN, place: (x, w, h) => placeLeftColumn(x, w, isShown('rules') ? rulesHeightFor(w, h) : 0, h) }
    const rightColumn = { ids: RIGHT_COLUMN, place: placeRightColumn }

    function refitColumn ({ ids, place }, opening = null) {
      if (!isColumnFitted(ids) || !shownIds(ids).length) {
        return false
      }
      const { x, w } = columnPlace(ids, opening)
      place(x, w, desk.clientHeight - 2 * TOP_MARGIN_PX)
      keepFitted(shownIds(ids))
      return true
    }

    function automaticHeight (id) {
      const { node } = cards[id]
      const content = { mode: fit.modeCardHeight, mouse: fit.mouseCardHeight, rules: (w) => rulesCard.height(cards.rules, w) }[id]
      // Under a Rules card the solver sized or moved, even a closed one, Mouse takes the column's room, as a load gives it (Chris, 2026-11-25).
      const fillsColumn = id === 'mouse' && !isAutomatic(saved.rules)
      const toBottom = desk.clientHeight - TOP_MARGIN_PX - node.offsetTop
      return Math.max(minHeightOf(id), Math.min(content && !fillsColumn ? content(node.offsetWidth) : toBottom, toBottom))
    }

    function setRecentHeight () {
      const { node } = cards.recent
      const box = boxOf(node)
      const roomTop = Math.max(TOP_MARGIN_PX, ...shownIds(Object.keys(cards).filter((id) => id !== 'recent'))
        .map((id) => boxOf(cards[id].node)).filter((other) => other.bottom <= box.top && other.left < box.right && other.right > box.left)
        .map((other) => other.bottom + CARD_GAP_PX))
      const height = Math.max(MIN_SIZE.recent[1], Math.min(naturalHeight(node), box.bottom - roomTop))
      node.style.top = `${box.bottom - height}px`
      setHeight(node, height)
    }

    function setAutomaticHeight (id) {
      const { node } = cards[id]
      if (id === 'recent') {
        setRecentHeight()
      } else if (id === 'pins') {
        node.style.height = ''
        node.classList.remove('is-sized')
      } else {
        setHeight(node, automaticHeight(id))
      }
    }

    function fitAutomatic () {
      const refitted = [leftColumn, rightColumn].filter((column) => refitColumn(column)).flatMap((column) => column.ids)
      shownIds().filter((id) => !refitted.includes(id) && saved[id] && !isByHand(saved[id], 'hh')).forEach((id) => {
        setAutomaticHeight(id)
        if (saved[id].fitted) {
          keepFitted([id])
        } else {
          saveCard(id)
        }
      })
      // A reload would bring back the kept height, which the tools it is sized for no longer fit. Another puzzle's layout is left
      // as it is, and a desk nobody changed keeps nothing, so it is fitted again on a resize.
      if (readLayout().puzzle === engine.getOriginalPuzzleId()) {
        writeLayout()
      }
    }

    function putByHand (id, kept) {
      const { node } = cards[id]
      if (isByHand(kept, 'hw')) {
        node.style.width = `${kept.w}px`
      }
      if (isByHand(kept, 'hh') && kept.h !== undefined) {
        setHeight(node, kept.h)
      }
      if (isByHand(kept, 'placed')) {
        saved[id] = kept
      } else {
        saved[id] = { ...kept, x: node.offsetLeft, y: node.offsetTop, vw: desk.clientWidth, vh: desk.clientHeight }
      }
      keepInside(id)
      saveCard(id)
    }

    // The desk is fitted afresh and only what the solver still holds by hand is put back over it, so a freed axis takes what a
    // fresh load gives; with nothing held, the kept layout goes, as on Reset layout.
    function fitAxes (id, axes) {
      const entry = saved[id]
      if (!entry || entry.fitted) {
        return
      }
      const hw = isByHand(entry, 'hw') && !axes.includes('w')
      const hh = isByHand(entry, 'hh') && !axes.includes('h')
      saved[id] = { ...entry, hw: Number(hw), hh: Number(hh), placed: Number(isByHand(entry, 'placed') && (hw || hh)) }
      const byHand = Object.entries(saved).filter(([cardId, other]) => isShown(cardId) && !isAutomatic(other))
      refit()
      if (!byHand.length) {
        dropLayout()
        return
      }
      byHand.forEach(([cardId, kept]) => putByHand(cardId, kept))
    }

    // The Board is sized beside a right column of its unfitted width, and width it does not need is shared out to the side
    // columns. The right column then takes what its pins need: what it gives up of its share goes to the left column when Rules
    // shows, else to the Board, and what it needs more comes out of the left column and the spare width, never out of the grid. Kept in memory, written only when a card is moved or resized.
    function fitCards () {
      const width = desk.clientWidth
      const height = desk.clientHeight
      const columnHeight = height - 2 * TOP_MARGIN_PX
      const hasLeft = shownIds(LEFT_COLUMN).length > 0
      const hasRight = holdsRightColumn()
      const gapCount = 2 + Number(hasLeft) + Number(hasRight)
      const leftMin = hasLeft ? columnMinWidth(LEFT_COLUMN) : 0
      let rightWidth = hasRight ? Math.max(columnWidthFor(width, RIGHT_COLUMN_WIDTH_PX), columnMinWidth(RIGHT_COLUMN)) : 0

      const boardMax = Math.max(MIN_SIZE.board[0], width - gapCount * DESK_MARGIN_PX - leftMin - rightWidth)
      const board = cards.board
      board.node.style.width = `${boardMax}px`
      setHeight(board.node, Math.max(MIN_SIZE.board[1], columnHeight))
      const zoomedTo = boardView.zoomedCellPx()
      boardView.fitBoard()
      const drawnWidth = board.body.firstElementChild.getBoundingClientRect().width
      let boardWidth = clamp(Math.ceil(drawnWidth) + board.node.offsetWidth - boardView.bodyRoom().w, MIN_SIZE.board[0], boardMax)
      if (zoomedTo !== null) {
        boardView.zoomBoardTo(zoomedTo)
      }

      const leftMax = hasLeft ? Math.max(leftMin, width - gapCount * DESK_MARGIN_PX - boardWidth - rightWidth) : 0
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
      const sideRoom = width - gapCount * DESK_MARGIN_PX - boardWidth
      const widened = (has, current, target) => (has ? clamp(target, current, Math.max(current, SIDE_COLUMN_MAX_PX)) : 0)
      const leftShare = widened(hasLeft, leftWidth, Math.floor(sideRoom / 2))
      rightWidth = widened(hasRight, rightWidth, sideRoom - leftShare)
      leftWidth = widened(hasLeft, leftWidth, sideRoom - rightWidth)

      if (hasRight) {
        // The cards' text grows with the desk, so the column's least width does too.
        const least = Math.round(RIGHT_COLUMN_FITTED_MIN_PX * textScale())
        const wanted = clamp(fit.pinsCardWidthUncut(), least, Math.max(least, columnWidthFor(width, SIDE_COLUMN_MAX_PX)))
        const fitted = Math.min(wanted, width - gapCount * DESK_MARGIN_PX - boardWidth - leftMin)
        const givenUp = rightWidth - fitted
        rightWidth = fitted
        if (givenUp < 0) {
          leftWidth = Math.min(leftWidth, width - gapCount * DESK_MARGIN_PX - boardWidth - rightWidth)
        } else if (hasRules) {
          leftWidth += givenUp
        } else {
          boardWidth += givenUp
        }
      }

      const spare = width - boardWidth - leftWidth - rightWidth
      const gapsUpTo = (n) => Math.max(n * DESK_MARGIN_PX, Math.round(n * spare / gapCount))
      const boardGaps = 1 + Number(hasLeft)
      place('board', leftWidth + gapsUpTo(boardGaps), TOP_MARGIN_PX, boardWidth, Math.max(MIN_SIZE.board[1], columnHeight))
      if (hasRight) {
        placeRightColumn(leftWidth + boardWidth + gapsUpTo(boardGaps + 1), rightWidth, columnHeight)
      }
      if (hasLeft) {
        placeLeftColumn(gapsUpTo(1), leftWidth, hasRules ? rulesHeightFor(leftWidth, columnHeight) : 0, columnHeight)
      }
      keepShownInside()
      keepFitted(shownIds())
    }

    function keepFitted (ids) {
      ids.forEach((id) => {
        const node = cards[id].node
        saved[id] = { w: node.offsetWidth, x: node.offsetLeft, y: node.offsetTop, vw: desk.clientWidth, vh: desk.clientHeight, fitted: 1 }
        if (keepsHeight(node)) {
          saved[id].h = node.offsetHeight
        }
      })
    }

    // A right-column card that changes height lays the column out again while the solver has changed none of its cards; in a
    // changed column, an untouched card moves down from under the one above. Never while dragging, which would undo the drag's
    // resize; on a first size report, a card the solver dragged over this one does not push it down.
    function restackRight ({ first = false } = {}) {
      if (isDragging) {
        return
      }
      if (refitColumn(rightColumn)) {
        const shown = shownIds(RIGHT_COLUMN)
        shown.forEach(keepInside)
        keepFitted(shown)
      } else if (RIGHT_COLUMN.every((id) => !isMoved(id))) {
        layout()
      } else {
        let above = null
        shownIds(RIGHT_COLUMN).forEach((id) => {
          const { node } = cards[id]
          const pushes = above && (!first || saved[above.id]?.fitted || isOnlyWidened(above.id))
          const clear = pushes && above.node.offsetTop + above.node.offsetHeight + CARD_GAP_PX
          // With less room than its least height it would leave the column, so the card the solver put it under stays over it.
          const room = columnBottom() - clear
          if (saved[id]?.fitted && clear && node.offsetTop < clear && room >= minHeightOf(id)) {
            node.style.top = `${clear}px`
            // Setting `top` alone leaves the card's height running past the column's bottom.
            if (node.offsetHeight > room) {
              setHeight(node, room)
            }
            keepFitted([id])
          }
          above = { id, node }
        })
      }
    }

    // One never saved gets no place of its own, which would read as placed by the solver.
    function keepDeskChange (id) {
      const entry = saved[id]
      if (entry?.fitted) {
        keepFitted([id])
        return
      }
      // A card sized but never moved by the solver has no place of its own in another desk: the fit's place, anchored in the desk
      // it was sized in, gives the same card in every desk, so a smaller desk's nudge shows only.
      if (entry && isOnlySized(id) && !isSavedInThisDesk(id)) {
        saveCard(id, { clamp: true })
        return
      }
      if (entry) {
        keepPlace(id)
      }
      saveCard(id)
    }

    function keepInside (id) {
      const { node } = cards[id]
      const { clientWidth: deskWidth, clientHeight: deskHeight } = desk
      const minWidth = MIN_SIZE[id][0]
      const minHeight = minHeightOf(id)
      const entry = saved[id]
      let x = node.offsetLeft
      let y = node.offsetTop
      if (isMoved(id)) {
        x = anchoredLeft(entry, deskWidth, node.offsetWidth)
        y = entry.y
        const savedHeight = entry.h ?? node.offsetHeight
        // The fit centres Mode, whose middle is then the desk's to a rounding: such a card keeps its top edge, not whichever
        // edge the rounding picks.
        if (entry.y + savedHeight / 2 > entry.vh / 2 + MIDDLE_ROUNDING_PX) {
          y = deskHeight - (entry.vh - entry.y - savedHeight) - node.offsetHeight
        }
      }
      // A card may be as wide and as tall as the desk, not less its edge margins: a resize drag reaches the desk's edges,
      // and a card left there must come back from a reload at the same size.
      if (node.offsetWidth > deskWidth) {
        node.style.width = `${Math.max(minWidth, deskWidth)}px`
      }
      if (!isMoved(id) && y + node.offsetHeight > deskHeight - EDGE_MARGIN_PX) {
        setHeight(node, Math.max(minHeight, deskHeight - EDGE_MARGIN_PX - y))
      }
      if (node.offsetHeight > deskHeight) {
        setHeight(node, Math.max(minHeight, deskHeight))
      }
      node.style.left = `${Math.max(0, Math.min(x, deskWidth - node.offsetWidth))}px`
      node.style.top = `${Math.max(0, Math.min(y, deskHeight - node.offsetHeight))}px`
    }

    let isDragging = false

    function trackPointer (event, target, onMove, onEnd) {
      isDragging = true
      event.preventDefault()
      event.stopPropagation()
      const startX = event.clientX
      const startY = event.clientY
      let didMove = false
      const drag = new AbortController()
      target.setPointerCapture(event.pointerId)
      const move = (e) => {
        const [dx, dy] = [e.clientX - startX, e.clientY - startY]
        didMove ||= Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX
        if (didMove) {
          onMove(dx, dy)
        }
      }
      const end = () => {
        drag.abort()
        isDragging = false
        onEnd(didMove)
      }
      const { signal } = drag
      target.addEventListener('pointermove', move, { signal })
      target.addEventListener('pointerup', end, { signal })
      target.addEventListener('pointercancel', end, { signal })
    }

    // Cards raised by a press (on the body, the header or a resize handle) stack above the others, from the cards' own z-index
    // up to two below the top bar's, one short of a card with an open picker list (desk.css).
    function makeMovable (bar) {
      const firstZ = Number(getComputedStyle(cards.board.node).zIndex)
      const lastZ = Number(getComputedStyle(bar).zIndex) - 2
      let topZ = firstZ
      Object.entries(cards).forEach(([id, { node, head, handles }]) => {
        const minWidth = MIN_SIZE[id][0]
        // In the capture phase, since a drag's own handler stops the press from bubbling.
        node.addEventListener('pointerdown', () => {
          topZ = topZ >= lastZ ? firstZ : topZ + 1
          node.style.zIndex = topZ
        }, { capture: true })
        head.addEventListener('pointerdown', (e) => {
          if (e.button !== 0 || e.target.closest('wa-button, button, input')) {
            return
          }
          const from = { x: node.offsetLeft, y: node.offsetTop }
          trackPointer(e, head, (dx, dy) => {
            node.classList.add('is-dragging')
            const within = (value, room) => Math.max(0, Math.min(Math.max(EDGE_MARGIN_PX, value), room - EDGE_MARGIN_PX))
            node.style.left = `${within(from.x + dx, desk.clientWidth - node.offsetWidth)}px`
            node.style.top = `${within(from.y + dy, desk.clientHeight - node.offsetHeight)}px`
          }, (didMove) => {
            node.classList.remove('is-dragging')
            if (didMove) {
              keepPlace(id)
              saveCard(id, { placed: true })
            }
          })
        })
        handles.forEach((handle, i) => {
          const edges = Object.values(RESIZE_HANDLES)[i]
          handle.addEventListener('pointerdown', (e) => {
            if (e.button !== 0) {
              return
            }
            const from = { x: node.offsetLeft, y: node.offsetTop, w: node.offsetWidth, h: node.offsetHeight }
            const minHeight = minHeightOf(id)
            trackPointer(e, handle, (dx, dy) => {
              if (edges.includes('right')) {
                node.style.width = `${Math.max(minWidth, Math.min(desk.clientWidth - from.x, from.w + dx))}px`
              }
              if (edges.includes('bottom')) {
                setHeight(node, Math.max(minHeight, Math.min(desk.clientHeight - from.y, from.h + dy)))
              }
              if (edges.includes('left')) {
                const width = Math.min(from.x + from.w, Math.max(minWidth, from.w - dx))
                node.style.width = `${width}px`
                node.style.left = `${from.x + from.w - width}px`
              }
              if (edges.includes('top')) {
                const height = Math.min(from.y + from.h, Math.max(minHeight, from.h - dy))
                setHeight(node, height)
                node.style.top = `${from.y + from.h - height}px`
              }
            }, (didMove) => {
              if (didMove) {
                if (edges.includes('left') || edges.includes('top')) {
                  keepPlace(id)
                }
                // A narrower card can grow taller (Pinned going to one column). That growth, not the drag, reaches the card
                // below, which moves. Before the save, which would read the overlap as the solver's.
                if (axesOf(edges).join() === 'w' && node.offsetHeight > from.h) {
                  clearBelow(id, { left: from.x, top: from.y, right: from.x + from.w, bottom: from.y + from.h })
                }
                saveCard(id, { resized: axesOf(edges) })
              }
            })
          })
          handle.addEventListener('dblclick', () => fitAxes(id, axesOf(edges)))
        })
      })
    }

    openLayout()
    fitPending = Object.keys(saved).length === 0
    relayout()
    const nudged = (step) => {
      const before = deliberateOverlaps()
      step()
      repairOverlaps(before)
    }
    // A fitted layout nobody has changed is fitted again, so a window resized and back gets the layout a reload would: at
    // the first resize, and while the window keeps changing only nudged inside it, once more when it stops. A layout the
    // solver made keeps its cards, each by its nearer edges, and is nudged where the smaller window put cards over each other.
    let refitTimer = null
    window.addEventListener('resize', () => {
      if (isFitted) {
        if (refitTimer === null) {
          refit()
        } else {
          nudged(layout)
        }
        clearTimeout(refitTimer)
        refitTimer = setTimeout(() => {
          refitTimer = null
          if (isFitted) {
            refit()
          }
        }, REFIT_DELAY_MS)
        return
      }
      // The automatic cards are fitted again first, so only what the solver placed is left to nudge.
      nudged(() => {
        layout()
        fitAutomatic()
      })
    })
    makeMovable(bar)
    // A card's first report is the size it opened with; restacking on it under a card the solver dragged over this one would move
    // it out from under, and a reload would not open on the saved layout.
    const reported = new Set()
    // Recent coming or going moves no other card, so that report restacks nothing.
    let recentReportedShown = false
    const cameOrWent = ({ target }) => {
      if (target !== cards.recent.node || recentReportedShown === !target.hidden) {
        return false
      }
      recentReportedShown = !target.hidden
      return true
    }
    const restack = new ResizeObserver((entries) => {
      const resized = entries.filter((entry) => !cameOrWent(entry))
      const first = resized.some(({ target }) => !reported.has(target))
      entries.forEach(({ target }) => reported.add(target))
      if (resized.length) {
        restackRight({ first })
      }
    })
    RIGHT_COLUMN.forEach((id) => restack.observe(cards[id].node))
    const growth = new ResizeObserver(() => keepGrowthClear())
    Object.values(cards).forEach(({ node }) => growth.observe(node))

    const resetLayout = () => {
      placesKept = null
      away = {}
      localStorage.removeItem(LAYOUT_KEY)
      CLOSEABLE_CARDS.forEach((id) => {
        storeFlag(closedKey(id), CARD_CLOSED, false)
        showOrHide(cards[id], id, emptyCards)
      })
      refit()
    }
    const setCardClosed = (id, closed) => {
      storeFlag(closedKey(id), CARD_CLOSED, closed)
      if (id === 'recent' && !closed && away.recent && !emptyCards.has(id)) {
        showRecent()
        return
      }
      const before = overlappingPairs()
      showOrHide(cards[id], id, emptyCards)
      if (id === 'mouse' && !closed) {
        fit.sizeMouseBody?.()
      }
      if (isFitted) {
        isFitted = false
        refit()
      } else {
        refitColumn(LEFT_COLUMN.includes(id) ? leftColumn : rightColumn, closed ? null : id)
        layout()
      }
      // A card opened into a column with no fitted place to give it (every card of it closed before the solver changed
      // the layout) comes back at the default place, which can be over the Board: mended as a window resize mends it.
      repairOverlaps(before)
    }
    // Where the right column sits: a card of it the solver has not dragged away, else the default column.
    function rightColumnBox () {
      const anchor = shownIds(['mode', 'pins']).find((id) => !isByHand(saved[id], 'placed'))
      if (anchor) {
        return { x: cards[anchor].node.offsetLeft, w: cards[anchor].node.offsetWidth }
      }
      const w = columnWidthFor(desk.clientWidth, RIGHT_COLUMN_WIDTH_PX)
      return { x: desk.clientWidth - DESK_MARGIN_PX - w, w }
    }

    // Into a column the solver changed, or back to the place the solver gave it: only Recent is placed.
    function placeRecentAlone (kept) {
      const { node } = cards.recent
      const { x, w } = rightColumnBox()
      const h = kept?.hh && kept.h ? kept.h : Math.max(MIN_SIZE.recent[1], naturalHeight(node))
      place('recent', x, desk.clientHeight - TOP_MARGIN_PX - h, kept?.hw ? kept.w : w, h)
      if (!kept) {
        keepFitted(['recent'])
        return
      }
      saved.recent = { w: node.offsetWidth, h, ...kept, hw: kept.hw ?? 0, hh: kept.hh ?? 0, placed: kept.placed ?? 1 }
      keepInside('recent')
    }

    function showRecent () {
      // A closed card keeps its kept entry for when it opens.
      if (isCardClosed('recent')) {
        return
      }
      const kept = away.recent
      delete away.recent
      // Before the tool cards have given their sizes the desk is not laid out yet, and its first layout places the card.
      if (!fit.mouseCardHeight) {
        if (kept && kept.w === undefined) {
          placesKept = { ...placesKept, recent: kept }
        } else if (kept) {
          saved.recent = kept
        }
        cards.recent.node.hidden = false
        return
      }
      const before = new Map([...overlappingPairs(), ...deliberateOverlaps()])
      cards.recent.node.hidden = false
      if (kept || !refitColumn(rightColumn, 'recent')) {
        placeRecentAlone(kept)
      }
      // Where the solver put Recent, it may lie over what it was put over; elsewhere a card sized into its room makes way.
      repairOverlaps(kept ? new Map([...before, ...deliberateOverlaps()]) : before)
    }

    function hideRecent () {
      if (saved.recent && !saved.recent.fitted) {
        away.recent = saved.recent
        delete saved.recent
      }
      cards.recent.node.hidden = true
      refitColumn(rightColumn)
    }

    function setRecentEmpty (empty) {
      if (empty === emptyCards.has('recent')) {
        return false
      }
      if (empty) {
        emptyCards.add('recent')
        hideRecent()
      } else {
        emptyCards.delete('recent')
        showRecent()
      }
      return true
    }

    return {
      setRecentEmpty,
      relayout,
      resetLayout,
      fit,
      // The tools Mode and Mouse are sized for changed. Only the side columns' heights depend on them, so the board is not
      // fitted again: a solver stepping through tools outside the pins would redraw it at every step.
      fitToTools: fitAutomatic,
      setCardClosed
    }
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

  // Resolves to `{ bar, cards, closeButtons, relayout, resetLayout, fit, fitToTools, closeableCards, isCardClosed, isCardEmpty, setCardClosed, setRecentEmpty }`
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
    const deskLayout = createLayout(desk.desk, desk.cards, desk.bar, emptyCards)
    watchHeading(desk.bar)
    const resetLayout = () => {
      boardView.forgetZoom()
      rulesCard.forgetTextSize()
      rulesCard.showTextSize(desk.cards.rules, desk.rulesText)
      deskLayout.resetLayout()
    }
    rulesCard.showTextSize(desk.cards.rules, desk.rulesText)
    desk.rulesText.smaller.addEventListener('click', () => rulesCard.stepTextSize(desk.cards.rules, desk.rulesText, -1))
    desk.rulesText.bigger.addEventListener('click', () => rulesCard.stepTextSize(desk.cards.rules, desk.rulesText, 1))
    boardView.watch(desk.zoom, desk.cards.board.node)
    return {
      bar: desk.bar,
      cards: desk.cards,
      closeButtons: desk.closeButtons,
      relayout: deskLayout.relayout,
      resetLayout,
      fit: deskLayout.fit,
      fitToTools: deskLayout.fitToTools,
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
