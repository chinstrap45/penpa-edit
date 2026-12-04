// Keeps cards from lying over each other when a card grows, a card opens or the window shrinks: nothing here is refitted, only
// nudged apart, and what moved is kept. `create` takes the desk's own state, so this file needs no page of its own.
(function () {
  'use strict'

  const CARD_GAP_PX = 10
  const DESK_MARGIN_PX = 14
  const EDGE_MARGIN_PX = 8
  const TOP_MARGIN_PX = 12

  const boxOf = (node) => ({ left: node.offsetLeft, top: node.offsetTop, right: node.offsetLeft + node.offsetWidth, bottom: node.offsetTop + node.offsetHeight })
  const boxesMeet = (p, q) => p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom

  function meetingPairs (ids, box) {
    const pairs = new Map()
    ids.forEach((a, i) => ids.slice(i + 1).forEach((b) => {
      if (boxesMeet(box(a), box(b))) {
        pairs.set(`${a}/${b}`, [a, b])
      }
    }))
    return pairs
  }

  // `keepDeskChange(id)` keeps a card's new box where the layout keeps it, and `writeKeptLayout()` writes the layout when one is kept.
  // `deliberateOverlaps()` is the pairs the solver made, which no repair moves apart; a card's growth that `isSizedByHand(id)` is its hand size coming back.
  function create ({ desk, cards, minBoardWidth, shownIds, minHeightOf, setHeight, isDragging, keepDeskChange, writeKeptLayout, deliberateOverlaps, isSizedByHand }) {
    // As far down as a card moved clear of another reaches, so it stays level with the Board and the columns.
    const columnBottom = () => desk.clientHeight - TOP_MARGIN_PX

    const overlappingPairs = () => meetingPairs(shownIds(), (id) => cards[id].node.getBoundingClientRect())

    // Each shown card's height when the cards last changed size, so a card that grows can tell which cards it newly covers.
    const heightsSeen = new Map()

    // Overlaps the solver did not make are nudged apart, never refitted, and what moved is kept; `before` holds the pairs to leave alone.
    function repairOverlaps (before) {
      const isNew = () => [...overlappingPairs()].filter(([key]) => !before.has(key)).map(([, pair]) => pair)
      if (!isNew().length) {
        return
      }
      const nudged = new Set()
      // A card that moved may have been all that kept the Board from narrowing, or another card from moving, so the pairs still
      // left are tried again. It ends: a card is moved below another or squeezed once, and one moved beside the Board lands clear of every card.
      const pushed = new Set()
      let moved
      do {
        if (narrowBoard(isNew())) {
          nudged.add('board')
        }
        moved = isNew().flatMap((pair) => moveApart(pair, pushed))
        moved.forEach((id) => nudged.add(id))
      } while (moved.length)
      nudged.forEach((id) => keepDeskChange(id))
      // A fitted card's place is kept in memory only; with a layout kept, the nudge is written too.
      if (nudged.size) {
        writeKeptLayout()
      }
    }

    function narrowBoard (pairs) {
      const board = cards.board.node
      const was = boxOf(board)
      let { left, right } = was
      pairs.filter((pair) => pair.includes('board')).forEach((pair) => {
        const other = cards[pair.find((id) => id !== 'board')].node
        if (other.offsetLeft + other.offsetWidth / 2 < (left + right) / 2) {
          left = Math.max(left, other.offsetLeft + other.offsetWidth + DESK_MARGIN_PX)
        } else {
          right = Math.min(right, other.offsetLeft - DESK_MARGIN_PX)
        }
      })
      if ((left === was.left && right === was.right) || right - left < minBoardWidth) {
        return false
      }
      Object.assign(board.style, { left: `${left}px`, width: `${right - left}px` })
      return true
    }

    // The Board only narrows; with no room below it a card it could not narrow clear of moves aside, and with no room to move
    // either of two other cards they are squeezed apart, else the overlap stays (the desk is too small).
    function moveApart ([a, b], pushed) {
      if (!boxesMeet(boxOf(cards[a].node), boxOf(cards[b].node))) {
        return []
      }
      const roomBelow = (id, anchor) => columnBottom() - (boxOf(cards[anchor].node).bottom + CARD_GAP_PX) - minHeightOf(id)
      const lowerFirst = cards[a].node.offsetTop > cards[b].node.offsetTop ? [[a, b], [b, a]] : [[b, a], [a, b]]
      const found = lowerFirst.filter(([id]) => id !== 'board' && !pushed.has(id)).find(([id, other]) => roomBelow(id, other) >= 0)
      if (found) {
        pushed.add(found[0])
        moveClear(...found)
        return [found[0]]
      }
      const upperFirst = lowerFirst[1]
      if (upperFirst.includes('board')) {
        const id = upperFirst.find((card) => card !== 'board')
        return moveBeside(id, 'board') ? [id] : []
      }
      if (upperFirst.some((id) => pushed.has(id)) || !squeezeApart(...upperFirst)) {
        return []
      }
      upperFirst.forEach((id) => pushed.add(id))
      return upperFirst
    }

    // False, with nothing changed, when `lower` has no room for its least height either.
    function squeezeApart (upper, lower) {
      const [above, below] = [cards[upper], cards[lower]]
      const lowerBox = boxOf(below.node)
      const room = lowerBox.top - CARD_GAP_PX - above.node.offsetTop
      if (room >= minHeightOf(upper)) {
        setHeight(above.node, room)
        return true
      }
      const top = above.node.offsetTop + minHeightOf(upper) + CARD_GAP_PX
      if (lowerBox.bottom - top < minHeightOf(lower)) {
        return false
      }
      setHeight(above.node, minHeightOf(upper))
      below.node.style.top = `${top}px`
      setHeight(below.node, lowerBox.bottom - top)
      return true
    }

    // False, with nothing changed, when the desk has no room beside the anchor, clear of every shown card, for the card; the left side first.
    function moveBeside (id, anchor) {
      const { node } = cards[id]
      const box = boxOf(cards[anchor].node)
      const fits = (x) => x >= EDGE_MARGIN_PX && x + node.offsetWidth <= desk.clientWidth - EDGE_MARGIN_PX &&
        shownIds().every((other) => {
          const { top, bottom } = boxOf(node)
          return other === id || !boxesMeet({ left: x, right: x + node.offsetWidth, top, bottom }, boxOf(cards[other].node))
        })
      const x = [box.left - CARD_GAP_PX - node.offsetWidth, box.right + CARD_GAP_PX].find(fits)
      if (x === undefined) {
        return false
      }
      node.style.left = `${x}px`
      return true
    }

    function moveClear (id, anchor) {
      const { node } = cards[id]
      const top = boxOf(cards[anchor].node).bottom + CARD_GAP_PX
      node.style.top = `${top}px`
      const room = columnBottom() - top
      if (node.offsetHeight > room) {
        setHeight(node, room)
      }
    }

    // A card the solver moved or sized moves too, its size kept: the growth, not the solver, closed the gap (ruled 2026-11-17).
    function clearBelow (id, was) {
      const grown = cards[id].node
      const deliberate = isSizedByHand(id) ? deliberateOverlaps() : new Map()
      shownIds().filter((other) => other !== id && !deliberate.has(`${id}/${other}`) && !deliberate.has(`${other}/${id}`)).forEach((other) => {
        const { node } = cards[other]
        const box = boxOf(node)
        const now = boxOf(grown)
        if (box.top < was.top || boxesMeet(box, was) || !boxesMeet(box, now)) {
          return
        }
        const top = now.bottom + CARD_GAP_PX
        const room = columnBottom() - top
        if (room < minHeightOf(other)) {
          // Never under its least height, unless it already sat under it (Pinned's natural height can).
          const least = Math.min(minHeightOf(id), was.bottom - was.top)
          setHeight(grown, Math.max(least, box.top - CARD_GAP_PX - now.top))
          heightsSeen.set(id, grown.offsetHeight)
          keepDeskChange(id)
          return
        }
        if (node.offsetHeight > room) {
          setHeight(node, room)
        }
        node.style.top = `${top}px`
        heightsSeen.set(other, node.offsetHeight)
        keepDeskChange(other)
        clearBelow(other, box)
      })
    }

    // The pairs that overlap now, less each pair a grown card's old box did not certainly meet. A card grew down from its
    // top or up from its bottom, so its old box is read both ways, and a pair is old only if every reading of both its cards
    // meets: a card beside a grown one is read at its own old height too when it grew. `grown` is `[id, old height]` per card.
    function pairsBeforeGrowth (grown) {
      const pairs = overlappingPairs()
      const oldHeights = new Map(grown)
      const readings = (id) => {
        const box = boxOf(cards[id].node)
        if (!oldHeights.has(id)) {
          return [box]
        }
        const height = oldHeights.get(id)
        return [{ ...box, bottom: box.top + height }, { ...box, top: box.bottom - height }]
      }
      const certainlyMet = ([first, second]) => readings(first).every((a) => readings(second).every((b) => boxesMeet(a, b)))
      pairs.forEach((pair, key) => {
        if (pair.some((id) => oldHeights.has(id)) && !certainlyMet(pair)) {
          pairs.delete(key)
        }
      })
      return pairs
    }

    // A card that was closed is placed by the layout as it opens, so its first height is no growth.
    function keepGrowthClear () {
      const grown = shownIds().filter((id) => heightsSeen.has(id) && cards[id].node.offsetHeight > heightsSeen.get(id))
        .map((id) => [id, heightsSeen.get(id)])
      heightsSeen.clear()
      shownIds().forEach((id) => heightsSeen.set(id, cards[id].node.offsetHeight))
      if (isDragging()) {
        return
      }
      const before = pairsBeforeGrowth(grown)
      // The growth of a card the solver sized is the hand size coming back, which clears no card it was sized over.
      if (grown.some(([id]) => isSizedByHand(id))) {
        deliberateOverlaps().forEach((pair, key) => before.set(key, pair))
      }
      grown.forEach(([id, height]) => {
        const { node } = cards[id]
        clearBelow(id, { ...boxOf(node), bottom: node.offsetTop + height })
      })
      // A card that grew upward (Recent, kept to its column's bottom) can reach a card beside it, which narrows away.
      if (grown.length) {
        repairOverlaps(before)
      }
    }

    return { columnBottom, overlappingPairs, repairOverlaps, keepGrowthClear, clearBelow }
  }

  window.deskOverlaps = { create, meetingPairs, boxOf, CARD_GAP_PX, DESK_MARGIN_PX, EDGE_MARGIN_PX, TOP_MARGIN_PX }
})()
