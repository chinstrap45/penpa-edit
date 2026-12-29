// The board coordinates as the phone page draws them. At rest they stand in the margin round the grid. Once the board is larger
// than its room they stand on two strips over the screen's top and left edge, and the board scrolls under them.
(function () {
  'use strict'

  const { el, clamp } = window.uiKit

  // Between the grid's outermost cells and the digits: half a thick frame line and some air.
  const TO_GRID_PX = 2
  // From the grid up to the edge of the board's area, where there is height for it: the digits and clear space over them.
  const WANTED_ABOVE_PX = 22
  // The blank margin round the grid gives up this much, which leaves the frame line whole.
  const MARGIN_CUT_PX = 4
  const STRIP_PAD_PX = 4
  const BETWEEN_NUMBERS_PX = 2

  // `board` scrolls its one child, the engine's box, which is blank for `margin` px round the grid. `room` is what the board is fitted to.
  // Returns `show(labels)`, null for none, and `shownCells()`, the part of the screen where cells show.
  function mount (board, room, margin) {
    const strips = Object.fromEntries(['column', 'row'].map((axis) => [axis, el('div', { class: 'ph-number-strip', 'data-axis': axis })]))
    const layer = el('div', { class: 'ph-numbers', 'aria-hidden': 'true', hidden: '' }, Object.values(strips))
    board.after(layer)
    board.style.setProperty('--ph-numbers-cut', `${MARGIN_CUT_PX}px`)
    let numbers = []
    let isOnStrips = false
    // What the numbers were drawn from: Penpa+'s clock alone makes a change every second.
    let drawnFrom = null
    // How deep the strips reach in from the top and the left.
    let depth = { top: 0, left: 0 }

    // phone.css moves the engine's box by these.
    function moveBox (moves) {
      for (const [name, px] of Object.entries(moves)) {
        board.style.setProperty(`--ph-numbers-${name}`, `${px}px`)
      }
    }

    function makeNumbers (axis, labels, origin) {
      const made = labels.map(({ at, text }) => ({ axis, at: at - origin, node: el('span', { class: 'ph-number', 'data-axis': axis }, [String(text)]) }))
      strips[axis].replaceChildren(...made.map(({ node }) => node))
      const size = axis === 'column' ? 'offsetWidth' : 'offsetHeight'
      for (const number of made) {
        number.length = number.node[size]
      }
      // Cells too small for a number each show every second one, or every third.
      const pitch = Math.min(...made.slice(1).map(({ at }, i) => at - made[i].at))
      const every = Math.ceil((Math.max(...made.map(({ length }) => length)) + BETWEEN_NUMBERS_PX) / pitch)
      const kept = made.filter((_, i) => every <= 1 || i % every === 0)
      strips[axis].replaceChildren(...kept.map(({ node }) => node))
      return kept
    }

    // In the frame of a scroll too: the browser sends the event before it paints.
    function place () {
      if (layer.hidden) {
        return
      }
      const view = board.getBoundingClientRect()
      const box = board.firstElementChild.getBoundingClientRect()
      const from = { column: box.left - view.left, row: box.top - view.top }
      const ends = { column: [depth.left, view.width], row: [depth.top, view.height] }
      for (const { axis, at, length, node } of numbers) {
        const middle = from[axis] + at
        const [start, end] = ends[axis]
        node.style.setProperty('--ph-at', `${middle}px`)
        node.hidden = isOnStrips && (middle - length / 2 < start || middle + length / 2 > end)
      }
    }

    function show (labels) {
      layer.hidden = labels === null
      board.classList.toggle('has-numbers', labels !== null)
      if (labels === null) {
        isOnStrips = false
        drawnFrom = null
        depth = { top: 0, left: 0 }
        return
      }
      const box = board.firstElementChild
      const { left, top } = box.getBoundingClientRect()
      isOnStrips = window.boardView.zoomedCellPx() !== null || box.offsetWidth > room.clientWidth || box.offsetHeight > room.clientHeight
      // To 1/16 px, so a scrolled board is the same drawing.
      const from = (list, origin) => list.map(({ at, text }) => [Math.round((at - origin) * 16), text])
      const drawing = JSON.stringify([from(labels.columns, left), from(labels.rows, top), isOnStrips, box.offsetWidth, box.offsetHeight, room.clientWidth, room.clientHeight])
      if (drawing === drawnFrom) {
        place()
        return
      }
      drawnFrom = drawing
      layer.classList.toggle('is-on-strips', isOnStrips)
      board.classList.toggle('is-at-rest', !isOnStrips)
      // Measured at full size.
      strips.row.style.removeProperty('--ph-shrink')
      numbers = [...makeNumbers('column', labels.columns, left), ...makeNumbers('row', labels.rows, top)]
      const high = numbers.find(({ axis }) => axis === 'column')?.node.offsetHeight ?? 0
      let wide = Math.max(0, ...numbers.filter(({ axis }) => axis === 'row').map(({ node }) => node.offsetWidth))
      let shrink = 1
      if (isOnStrips) {
        depth = { top: high + 2 * STRIP_PAD_PX, left: wide + 2 * STRIP_PAD_PX }
        // Scrolled to its start, the board begins where the strips end.
        moveBox({ top: depth.top - MARGIN_CUT_PX, left: depth.left - MARGIN_CUT_PX, right: 0 })
        strips.column.style.height = `${depth.top}px`
        strips.row.style.width = `${depth.left}px`
      } else {
        depth = { top: 0, left: 0 }
        const spare = room.clientHeight - box.offsetHeight
        const down = clamp(spare + MARGIN_CUT_PX, 0, WANTED_ABOVE_PX - margin)
        // The blank edge under the grid is then used up.
        board.classList.toggle('is-tight', down > spare)
        const beside = (room.clientWidth - box.offsetWidth) / 2
        // A board as wide as the screen leaves two digits too little room at their full size.
        shrink = Math.min(1, (2 * beside + margin + MARGIN_CUT_PX - TO_GRID_PX - 1) / wide)
        wide *= shrink
        const right = clamp(wide + 2 * TO_GRID_PX - beside - margin, 0, beside + MARGIN_CUT_PX)
        moveBox({ top: down, left: 0, right })
        // Under a board as high as its room allows there is less, and a pixel over the numbers comes first.
        const toGrid = Math.min(TO_GRID_PX, down + margin - high - 1)
        strips.column.style.height = `${2 * (down + margin - toGrid) - high}px`
        strips.row.style.width = `${2 * (beside + right + margin - TO_GRID_PX) - wide}px`
      }
      strips.row.style.setProperty('--ph-shrink', shrink)
      place()
    }

    board.addEventListener('scroll', place, { passive: true })

    function shownCells () {
      const { left, top, right, bottom } = board.getBoundingClientRect()
      return { left: left + depth.left, top: top + depth.top, right, bottom }
    }

    return { show, shownCells }
  }

  window.phoneNumbers = { TITLE: 'Row and column numbers', mount }
})()
