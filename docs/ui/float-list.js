// Floating the list over the page, not in the card, means opening it never resizes the card.
(function () {
  'use strict'

  const FIELD_GAP = 4
  const EDGE_GAP = 8

  function floatList (field, list) {
    const barBottom = () => document.querySelector('.ui-bar')?.getBoundingClientRect().bottom ?? 0

    const markMore = () => list.classList.toggle('has-more', list.scrollHeight - list.clientHeight - list.scrollTop >= 1)
    list.addEventListener('scroll', markMore)
    function place () {
      if (list.hidden) {
        return
      }
      // The cap is lifted to measure, so a list that shrank can grow back; the clamp that follows would otherwise cut the scroll.
      const scrolled = list.scrollTop
      list.style.maxHeight = ''
      const at = field.getBoundingClientRect()
      const natural = list.scrollHeight + list.offsetHeight - list.clientHeight
      const topLimit = barBottom() + EDGE_GAP
      const bottomLimit = window.innerHeight - EDGE_GAP
      const below = bottomLimit - at.bottom - FIELD_GAP
      const above = at.top - FIELD_GAP - topLimit
      const goesBelow = natural <= below || below >= above
      const height = Math.max(0, Math.min(natural, goesBelow ? below : above, bottomLimit - topLimit))
      const top = goesBelow ? at.bottom + FIELD_GAP : at.top - FIELD_GAP - height
      // A list whose field shares a preset row is as wide as the row.
      const span = field.closest('.ui-preset-row')?.getBoundingClientRect() ?? at
      const width = Math.min(span.width, window.innerWidth - 2 * EDGE_GAP)
      list.style.maxHeight = `${height}px`
      list.style.width = `${width}px`
      list.style.left = `${Math.max(EDGE_GAP, Math.min(window.innerWidth - EDGE_GAP - width, span.left))}px`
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
