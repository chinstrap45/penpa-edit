// Floating the list over the page, not in the card, means opening it never resizes the card.
(function () {
  'use strict'

  const FIELD_GAP = 4
  const EDGE_GAP = 8
  // A list that opens only below keeps this much height, moving up over its field when the window leaves less.
  const LEAST_ROOM = 150

  // `onlyBelow`: the list never goes above the field, so its place does not turn on how much it holds. Its CSS caps it at `--ui-list-room`
  // and scrolls a part of it.
  function floatList (field, list, spanOf = () => field, { onlyBelow = false } = {}) {
    // The page's controls over the field's column stay in reach.
    const cornerBottom = () => field.closest('.ui-side')?.querySelector('.ui-corner')?.getBoundingClientRect().bottom ?? 0

    const markMore = () => list.classList.toggle('has-more', list.scrollHeight - list.clientHeight - list.scrollTop >= 1)
    list.addEventListener('scroll', markMore)
    function placeAcross () {
      const span = spanOf().getBoundingClientRect()
      const width = Math.min(span.width, window.innerWidth - 2 * EDGE_GAP)
      list.style.width = `${width}px`
      list.style.left = `${Math.max(EDGE_GAP, Math.min(window.innerWidth - EDGE_GAP - width, span.left))}px`
    }

    function placeBelow () {
      const fieldBottom = field.getBoundingClientRect().bottom + FIELD_GAP
      const bottomLimit = window.innerHeight - EDGE_GAP
      const room = Math.max(LEAST_ROOM, bottomLimit - fieldBottom)
      list.style.setProperty('--ui-list-room', `${room}px`)
      placeAcross()
      list.style.top = `${Math.min(fieldBottom, bottomLimit - room)}px`
    }

    function place () {
      if (list.hidden) {
        return
      }
      if (onlyBelow) {
        placeBelow()
        return
      }
      // The cap is lifted to measure, so a list that shrank can grow back; the clamp that follows would otherwise cut the scroll.
      const scrolled = list.scrollTop
      list.style.maxHeight = ''
      const at = field.getBoundingClientRect()
      const natural = list.scrollHeight + list.offsetHeight - list.clientHeight
      const topLimit = cornerBottom() + EDGE_GAP
      const bottomLimit = window.innerHeight - EDGE_GAP
      const below = bottomLimit - at.bottom - FIELD_GAP
      const above = at.top - FIELD_GAP - topLimit
      const goesBelow = natural <= below || below >= above
      const height = Math.max(0, Math.min(natural, goesBelow ? below : above, bottomLimit - topLimit))
      const top = goesBelow ? at.bottom + FIELD_GAP : at.top - FIELD_GAP - height
      list.style.maxHeight = `${height}px`
      placeAcross()
      list.style.top = `${Math.max(topLimit, Math.min(bottomLimit - height, top))}px`
      list.scrollTop = scrolled
      markMore()
    }

    new MutationObserver(place).observe(list, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] })
    window.addEventListener('resize', place)
    // Capturing, since a scroll inside a card does not bubble; the list's own scroll moves nothing.
    window.addEventListener('scroll', (e) => { if (!list.contains(e.target)) { place() } }, true)
  }

  window.floatList = floatList
})()
