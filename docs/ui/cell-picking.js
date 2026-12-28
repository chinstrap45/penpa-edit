// Picking cells on the phone page: the check over the grid that ends it, with how many are picked, and Back to end it. And the one line that
// says a cell can be held, there in every mode with digits until the first hold.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el } = window.uiKit

  const CHECK = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 8.5l3.7 3.7 7.3-8"/></svg>'
  const TO_EDGE_PX = 6
  // The check nearer than this to a cell is right beside it.
  const BESIDE_PX = 24
  const HINT_DONE_SETTING = 'holdHintDone'

  // How far apart two boxes are, 0 where they overlap.
  const gap = (a, b) => Math.hypot(Math.max(0, a.left - b.right, b.left - a.right), Math.max(0, a.top - b.bottom, b.top - a.bottom))

  // The check stands over `board`, whose cells show in the box `shownCells()`, and the hint over the top of `keys`. Mounted after
  // board-touch.js, so a lift has done its picking when it is heard here.
  function mount (board, keys, shownCells) {
    const count = el('span')
    const check = el('button', { type: 'button', class: 'ph-check', hidden: '' }, [count])
    check.insertAdjacentHTML('afterbegin', CHECK)
    check.addEventListener('click', () => engine.stopPicking())
    board.after(check)
    const hint = el('p', { class: 'ph-hint', role: 'status' }, ['Hold a cell to pick more than one'])
    let isShown = false
    let releaseBack = null
    let isTouched = false
    let isHintDone = settingsStore.get(HINT_DONE_SETTING) === true

    // Clear of the cell last picked.
    function placeCheck () {
      const picked = engine.getPicked()
      if (check.hidden || picked === null) {
        return
      }
      const [shown, grid] = [shownCells(), engine.getGridArea()]
      const [width, height] = [check.offsetWidth, check.offsetHeight]
      const middle = (Math.max(shown.left, grid.left) + Math.min(shown.right, grid.right) - width) / 2
      const high = Math.max(shown.top, grid.top) + TO_EDGE_PX
      const low = Math.max(high, Math.min(shown.bottom, grid.bottom) - TO_EDGE_PX - height)
      // The two at the sides are for a board so low that a cell can be under both of the others.
      const spots = [[middle, low], [middle, high], [shown.left + TO_EDGE_PX, high], [shown.right - TO_EDGE_PX - width, high]]
        .map(([left, top]) => ({ left, top, clear: gap({ left, top, right: left + width, bottom: top + height }, picked.last) }))
      const spot = spots.find(({ clear }) => clear >= BESIDE_PX) ?? spots.reduce((best, one) => one.clear > best.clear ? one : best)
      const origin = board.getBoundingClientRect()
      check.style.left = `${spot.left + width / 2 - origin.left}px`
      check.style.top = `${spot.top - origin.top}px`
    }

    function drawCount () {
      const picked = engine.getPicked()
      if (picked !== null && count.textContent !== String(picked.count)) {
        count.textContent = picked.count
        check.setAttribute('aria-label', `Done, ${picked.count} ${picked.count === 1 ? 'cell' : 'cells'} picked`)
      }
    }

    // It stays where it is until every finger has lifted.
    function settleCheck () {
      if (!isTouched) {
        placeCheck()
      }
    }

    function start () {
      releaseBack = window.phoneBack.watch(() => engine.stopPicking())
    }

    function end () {
      releaseBack?.()
      releaseBack = null
    }

    function endHint () {
      isHintDone = true
      try {
        settingsStore.set(HINT_DONE_SETTING, true)
      } catch (e) {
        // Best effort: with storage full or refused, the hint is back at the next opening.
        console.warn(`${HINT_DONE_SETTING} was not saved: ${e.message}`)
      }
    }

    function draw () {
      drawCount()
      const isPicking = engine.isPicking()
      if (isPicking !== isShown) {
        isShown = isPicking
        check.hidden = !isPicking
        isPicking ? start() : end()
        // Now, though the finger whose hold began the picking is still down.
        placeCheck()
      } else {
        settleCheck()
      }
      if (isPicking && !isHintDone) {
        endHint()
      }
      if (!isHintDone && engine.canPickCells() && engine.toolTakesText(engine.getTool())) {
        if (!hint.isConnected) keys.after(hint)
      } else {
        hint.remove()
      }
    }

    // Penpa+'s clock makes a change every second, so a zoomed board whose box alone has changed is caught up with too.
    engine.on('change', draw)
    for (const type of ['touchstart', 'touchend', 'touchcancel']) {
      board.addEventListener(type, (e) => {
        isTouched = [...e.touches].some((touch) => board.contains(touch.target))
        settleCheck()
      }, true)
    }
    draw()
  }

  // A real keyboard's keys type too, and end it. Escape is the browser's Back.
  function onKey (e) {
    if (!engine.isPicking()) {
      return undefined
    }
    if (e.key === 'Escape') {
      return 'browser'
    }
    if (e.type === 'keydown') {
      engine.stopPicking()
    }
    return undefined
  }

  window.cellPicking = { mount, onKey }
})()
