// Fingers on the board: a tap, a drag, and two fingers that zoom and scroll. What a press marks is the engine's to say, so this
// works on any page that mounts the board.
(function () {
  'use strict'

  // A finger that has moved less is still tapping.
  const DRAG_START_PX = 8
  // The browser reports a fast finger every few cells, so the places between are filled in, this many cells apart: a tool that
  // also marks edges takes a finger for the cell's over 0.4 of a cell where it passes far from the centre.
  const DRAG_STEP_CELLS = 0.25

  const placeOf = ({ clientX: x, clientY: y }) => ({ x, y })
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)

  function pinchOf (a, b) {
    // Two fingers reported at one place would divide by zero.
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, spread: Math.max(1, distance(a, b)) }
  }

  // `startPinch({ x, y, spread })` returns what is called with each later place of the two fingers. `shownCells()` is the box, in
  // viewport px, where the board's cells show: a finger that lands outside it marks nothing.
  function mount (board, startPinch, shownCells) {
    // One finger. It presses only once it drags or lifts, so one that a second finger soon follows has marked nothing.
    let finger = null
    let pinch = null

    // The nearest shown part of the board, so a finger that slides off it marks no cell scrolled out of sight.
    function onBoard ({ x, y }) {
      const { left, right, top, bottom } = shownCells()
      return { x: Math.min(right - 1, Math.max(left, x)), y: Math.min(bottom - 1, Math.max(top, y)) }
    }

    function isOnCells ({ x, y }) {
      const { left, right, top, bottom } = shownCells()
      return x >= left && x <= right && y >= top && y <= bottom
    }

    function dragTo (place) {
      const { last } = finger
      const steps = Math.max(1, Math.ceil(distance(last, place) / (engine.getState().cellSize * DRAG_STEP_CELLS)))
      const between = (i) => ({ x: last.x + (place.x - last.x) * i / steps, y: last.y + (place.y - last.y) * i / steps })
      engine.dragBoard(Array.from({ length: steps }, (_, i) => onBoard(between(i + 1))))
      finger.last = place
    }

    function moveFinger (place) {
      if (!finger.isDragging) {
        if (distance(finger.start, place) < DRAG_START_PX) {
          return
        }
        if (!engine.pressBoard(finger.start)) {
          finger = null
          return
        }
        finger.isDragging = true
      }
      dragTo(place)
    }

    function liftFinger () {
      const { isDragging, start, last } = finger
      finger = null
      if (isDragging) {
        engine.releaseBoard(onBoard(last))
      } else if (engine.pressBoard(start)) {
        engine.releaseBoard(start)
      }
    }

    // Ends every touch, taking back what an unfinished drag drew.
    function drop () {
      if (finger?.isDragging) {
        engine.takeBackPress()
      }
      finger = null
      pinch = null
    }

    function onStart (e) {
      // Read off the event each time: the browser may never report the end of a touch.
      const touches = [...e.touches].filter((touch) => board.contains(touch.target))
      if (touches.length > 2) {
        return
      }
      drop()
      if (touches.length === 2) {
        pinch = { ids: touches.map((touch) => touch.identifier), move: startPinch(pinchOf(...touches.map(placeOf))) }
      } else {
        const start = placeOf(touches[0])
        finger = !isOnCells(start) ? null : { id: touches[0].identifier, start, last: start, isDragging: false }
      }
    }

    function onMove (e) {
      if (pinch) {
        const [a, b] = pinch.ids.map((id) => [...e.touches].find((touch) => touch.identifier === id))
        if (a && b) {
          pinch.move(pinchOf(placeOf(a), placeOf(b)))
        }
        return
      }
      const moved = [...e.changedTouches].find((touch) => touch.identifier === finger?.id)
      if (moved) {
        moveFinger(placeOf(moved))
      }
    }

    function onEnd (e) {
      const lifted = [...e.changedTouches].map((touch) => touch.identifier)
      if (pinch?.ids.some((id) => lifted.includes(id))) {
        pinch = null
      } else if (lifted.includes(finger?.id)) {
        liftFinger()
      }
    }

    // Caught before Penpa+'s own touch handlers, and with no mouse events made of them.
    for (const [type, act] of Object.entries({ touchstart: onStart, touchmove: onMove, touchend: onEnd, touchcancel: drop })) {
      board.addEventListener(type, (e) => {
        if (e.cancelable) {
          e.preventDefault()
        }
        e.stopPropagation()
        act(e)
      }, { capture: true, passive: false })
    }
    // Leaving the app may end no touch. On the window and first, so the save made as the page is hidden holds no half-drawn mark.
    window.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        drop()
      }
    }, true)
    window.addEventListener('pagehide', drop, true)
  }

  window.boardTouch = { mount }
})()
