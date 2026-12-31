// The finger test (docs/finger-test.html): shows lines and edges to trace, and says how far the finger was off at both ends. The drags it
// records are what the guess of line or edge is tuned on (research/finger-line-or-edge-2026-12.md).
(function () {
  'use strict'

  const MM_PER_PX = 25.4 / 160
  const STEPS = { R: [1, 0], L: [-1, 0], D: [0, 1], U: [0, -1] }
  // `[grid, kind, column, row, way]`: `way` has a letter for each cell of its length. A line starts at the centre of that cell, counted from 0,
  // and an edge at that crossing of the grid lines. The two kinds and the two grids have as many targets each, of like lengths.
  const TARGETS = [
    [6, 'line', 1, 2, 'RRR'],
    [6, 'edge', 4, 4, 'UU'],
    [6, 'edge', 2, 1, 'RRD'],
    [6, 'line', 4, 1, 'LL'],
    [6, 'line', 3, 4, 'UUUR'],
    [10, 'edge', 3, 7, 'RRRR'],
    [10, 'line', 6, 2, 'D'],
    [10, 'line', 2, 3, 'DDDL'],
    [10, 'edge', 8, 3, 'LLL'],
    [10, 'edge', 5, 8, 'U'],
    [6, 'edge', 5, 2, 'LLLL'],
    [6, 'line', 2, 1, 'DD'],
    [6, 'edge', 1, 4, 'UUR'],
    [6, 'line', 4, 5, 'L'],
    [6, 'edge', 3, 1, 'DDD'],
    [10, 'line', 7, 8, 'UUU'],
    [10, 'edge', 2, 5, 'R'],
    [10, 'line', 1, 1, 'RRD'],
    [10, 'edge', 7, 2, 'DDL'],
    [10, 'line', 8, 6, 'LLLL']
  ].map(([grid, kind, column, row, way]) => ({ grid, target: { kind, at: pointsOf(kind, column, row, way) } }))
  const LEAST_CELLS = 0.5
  // Over six times the spread the research assumed, so that no real miss is left out.
  const MOST_MM = 10
  const CUT_OFF = 'That one was cut off. Trace this line once more, with one finger.'
  const TOO_SHORT = 'That one was too short to count. Trace this line once more.'
  const ANOTHER_WAY = 'That one did not go from the dot to the other end. Trace this line once more.'
  const UNITS = 'grid: cells across; cell: px; target: its points, in cells from the top left corner of the grid; touch: [x, y, ms] in CSS px from that corner; ' +
    'start and end: how far off the target, x to the right and y down, average and standard deviation'

  const $ = (selector) => document.querySelector(selector)
  const board = $('.ft-board')
  const stage = $('.ft-stage')
  const box = $('.ft-results textarea')
  const drags = []
  // The finger that is tracing: `{ id, startedAt, corner, cell, places }`.
  let finger = null

  // The start, each bend and the end.
  function pointsOf (kind, column, row, way) {
    const half = kind === 'line' ? 0.5 : 0
    const points = [[column + half, row + half]]
    ;[...way].forEach((letter, i) => {
      const [x, y] = points.at(-1)
      const next = [x + STEPS[letter][0], y + STEPS[letter][1]]
      if (letter === way[i - 1]) points[points.length - 1] = next
      else points.push(next)
    })
    return points
  }

  const set = (selector, attributes) => Object.entries(attributes).forEach(([name, value]) => $(selector).setAttribute(name, value))
  const tell = (text) => { $('.ft-said').textContent = text }

  function drawTrail () {
    set('.ft-trail', { points: finger ? finger.places.map(([x, y]) => [x / finger.cell, y / finger.cell]).join(' ') : '' })
  }

  function drawTarget ({ grid, target: { at } }) {
    board.style.setProperty('--ft-cells', grid)
    set('.ft-board', { viewBox: `0 0 ${grid} ${grid}` })
    set('.ft-grid', { d: Array.from({ length: grid - 1 }, (_, i) => `M${i + 1} 0V${grid}M0 ${i + 1}H${grid}`).join('') })
    set('.ft-frame', { width: grid, height: grid })
    set('.ft-target', { points: at.join(' ') })
    set('.ft-start', { cx: at[0][0], cy: at[0][1], r: grid / 50 })
  }

  function show () {
    const isDone = drags.length === TARGETS.length
    $('.ft-trace').hidden = isDone
    $('.ft-results').hidden = $('.ft-copy').hidden = !isDone
    $('.ft-again').disabled = drags.length === 0
    if (isDone) {
      showResults()
      return
    }
    $('.ft-count').textContent = `${drags.length + 1} of ${TARGETS.length}`
    drawTarget(TARGETS[drags.length])
    drawTrail()
  }

  const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length
  function spread (values) {
    const middle = mean(values)
    return Math.sqrt(values.reduce((sum, value) => sum + (value - middle) ** 2, 0) / (values.length - 1))
  }
  const rounded = (value, places) => Number(value.toFixed(places))

  const first = (points) => points[0]
  const last = (points) => points.at(-1)
  // How far the drags missed one end of their targets, `endOf` being `first` or `last`. `scaleOf(drag)` is how much of the unit a px is.
  function missed (endOf, scaleOf, places) {
    const [x, y] = [0, 1].map((axis) => drags.map(({ touch, target, cell }) => (endOf(touch)[axis] - endOf(target.at)[axis] * cell) * scaleOf(cell)))
    return Object.fromEntries(Object.entries({ x: mean(x), y: mean(y), spreadX: spread(x), spreadY: spread(y) }).map(([name, value]) => [name, rounded(value, places)]))
  }
  const accuracy = (endOf) => ({ mm: missed(endOf, () => MM_PER_PX, 2), cells: missed(endOf, (cell) => 1 / cell, 3) })

  function showResults () {
    const ends = { start: accuracy(first), end: accuracy(last) }
    const screenNow = { size: [screen.width, screen.height], page: [innerWidth, innerHeight], pixelRatio: devicePixelRatio }
    box.value = JSON.stringify({ units: UNITS, mmPerPx: MM_PER_PX, screen: screenNow, ...ends, drags })
    const rows = [
      ['Average, up or down', 'y', ['high', 'low']],
      ['Average, sideways', 'x', ['left', 'right']],
      ['Spread, up or down', 'spreadY'],
      ['Spread, sideways', 'spreadX']
    ]
    $('.ft-results tbody').replaceChildren(...rows.map(([name, key, ways]) => {
      const row = document.createElement('tr')
      const heading = document.createElement('th')
      heading.scope = 'row'
      heading.textContent = name
      row.append(heading, ...Object.values(ends).map(({ mm, cells }) => {
        const cell = document.createElement('td')
        const inCells = document.createElement('small')
        const size = Math.abs(mm[key]).toFixed(1)
        const way = ways && Number(size) !== 0 ? ` ${ways[mm[key] < 0 ? 0 : 1]}` : ''
        inCells.textContent = `${Math.abs(cells[key]).toFixed(2)} cells`
        cell.append(`${size} mm${way}`, inCells)
        return cell
      }))
      return row
    }))
  }

  function record ({ clientX, clientY }, timeStamp) {
    const { corner, places, startedAt } = finger
    places.push([rounded(clientX - corner.x, 1), rounded(clientY - corner.y, 1), Math.round(timeStamp - startedAt)])
    drawTrail()
  }

  function drop (words) {
    finger = null
    drawTrail()
    tell(words)
  }

  function start (e) {
    if (e.touches.length > 1) {
      drop(CUT_OFF)
      return
    }
    const { grid } = TARGETS[drags.length]
    const { x, y, width } = board.getBoundingClientRect()
    finger = { id: e.changedTouches[0].identifier, startedAt: e.timeStamp, corner: { x, y }, cell: width / grid, places: [] }
    tell('')
    record(e.changedTouches[0], e.timeStamp)
  }

  const distance = ([x, y], [toX, toY]) => Math.hypot(toX - x, toY - y)
  // Traced backwards, left part-way or not on the target at all. That is no error of the finger's, and one such drag would swamp the spread.
  function isAnotherWay (places, points) {
    const forwards = [distance(first(places), first(points)), distance(last(places), last(points))]
    const backwards = [distance(first(places), last(points)), distance(last(places), first(points))]
    return forwards[0] + forwards[1] > backwards[0] + backwards[1] || Math.max(...forwards) * MM_PER_PX > MOST_MM
  }

  function lift () {
    const { places, cell } = finger
    if (distance(first(places), last(places)) < LEAST_CELLS * cell) {
      drop(TOO_SHORT)
      return
    }
    if (isAnotherWay(places, TARGETS[drags.length].target.at.map((point) => point.map((place) => place * cell)))) {
      drop(ANOTHER_WAY)
      return
    }
    finger = null
    drags.push({ ...TARGETS[drags.length], cell: rounded(cell, 2), touch: places })
    show()
  }

  // On the document: a second finger may land on a key.
  document.addEventListener('touchstart', (e) => {
    if (stage.contains(e.target)) {
      // No scroll, zoom or press is made of it.
      e.preventDefault()
      start(e)
    } else if (finger) {
      drop(CUT_OFF)
    }
  }, { passive: false })
  for (const type of ['touchmove', 'touchend']) {
    document.addEventListener(type, (e) => {
      const touch = [...e.changedTouches].find(({ identifier }) => identifier === finger?.id)
      if (!touch) return
      record(touch, e.timeStamp)
      if (type === 'touchend') lift()
    })
  }
  document.addEventListener('touchcancel', () => { if (finger) drop(CUT_OFF) })

  $('.ft-again').addEventListener('click', () => {
    drags.pop()
    tell('')
    show()
  })

  $('.ft-copy').addEventListener('click', async () => {
    tell('')
    try {
      await navigator.clipboard.writeText(box.value)
      tell('Copied.')
    } catch (err) {
      console.warn('copying the results:', err)
      box.select()
      tell('This browser did not let the page copy the text. It is selected above: copy it by hand.')
    }
  })

  show()
})()
