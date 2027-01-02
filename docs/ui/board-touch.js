// Fingers on the board: a tap, a drag, a hold that starts picking cells, and two fingers that zoom and scroll. What a press marks is the engine's to say, so this
// works on any page that mounts the board.
(function () {
  'use strict'

  // A finger that has moved less is still tapping.
  const DRAG_START_PX = 8
  const HOLD_MS = 400
  // The browser reports a fast finger every few cells, so the places between are filled in, this many cells apart: a tool that
  // draws slanted lines takes a finger for the cell's over 0.4 of a cell where it passes far from the centre.
  const DRAG_STEP_CELLS = 0.25

  const placeOf = ({ clientX: x, clientY: y }) => ({ x, y })
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)

  function pinchOf (a, b) {
    // Two fingers reported at one place would divide by zero.
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, spread: Math.max(1, distance(a, b)) }
  }

  // `startPinch({ x, y, spread })` returns what is called with each later place of the two fingers. `shownCells()` is the box, in
  // viewport px, where the board's cells show: a finger that lands outside it marks and picks nothing. `onHold` is called when a
  // hold starts picking. A page that shows what a finger is about to mark gives `places`: `show(place, isDragging)` shows it for a
  // finger at `place` and returns what `engine.placeAt` said, and `hide()` ends that. A page that changes what is on the board gives
  // `changes`: `grab(start)` returns `{ move, lift, cancel }` to take a whole finger, or null; `tap(place)` and `rest(place)`, a hold
  // in a tool that picks no cells, return true to take the tap or the hold; `touched(place)` hears where a drag ended.
  function mount (board, startPinch, shownCells, onHold, places, changes) {
    // One finger. It presses only once it drags, holds or lifts, so one that a second finger soon follows has marked nothing.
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

    // Where cells are picked, a finger that shakes inside its cell is not dragging yet.
    const isStill = ({ start, picksCells }, place) => distance(start, place) < DRAG_START_PX || (picksCells && engine.isSameCell(start, place))

    // A finger whose tap goes where it slides draws nothing until it lifts.
    function aimFinger (place) {
      if (finger.isDragging || distance(finger.start, place) >= DRAG_START_PX) {
        clearTimeout(finger.holdTimer)
        finger.isDragging = true
        finger.last = place
        places.show(onBoard(place), true)
      }
    }

    function moveFinger (place) {
      if (finger.held) {
        finger.held.move(onBoard(place))
        return
      }
      if (finger.isAimed && !finger.isPressed) {
        aimFinger(place)
        return
      }
      if (!finger.isDragging) {
        if (isStill(finger, place)) {
          return
        }
        clearTimeout(finger.holdTimer)
        if (!finger.isPressed && !engine.pressBoard(finger.start)) {
          finger = null
          places?.hide()
          return
        }
        finger.isPressed = finger.isDragging = true
      }
      dragTo(place)
      places?.show(onBoard(place), true)
    }

    function holdFinger () {
      if (!finger.picksCells) {
        if (changes.rest(finger.start)) {
          finger = null
          places?.hide()
        }
      } else if (engine.startPicking(finger.start)) {
        finger.isPressed = true
        onHold()
      }
    }

    function liftFinger () {
      const { isPressed, isAimed, isDragging, start, last, holdTimer, held } = finger
      clearTimeout(holdTimer)
      finger = null
      places?.hide()
      if (held) {
        held.lift()
      } else if (isPressed) {
        engine.releaseBoard(onBoard(last))
        changes?.touched(onBoard(last))
      } else {
        const place = isAimed && isDragging ? onBoard(last) : start
        if (!changes?.tap(place)) {
          engine.tapBoard(place)
        }
      }
    }

    // Ends every touch, taking back what an unfinished drag drew or a hold picked.
    function drop () {
      clearTimeout(finger?.holdTimer)
      if (finger?.isPressed) {
        engine.takeBackPress()
      }
      finger?.held?.cancel()
      finger = null
      pinch = null
      places?.hide()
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
        if (!isOnCells(start)) {
          return
        }
        const held = changes?.grab(start)
        if (held) {
          finger = { id: touches[0].identifier, start, last: start, held }
          return
        }
        const picksCells = engine.canPickCells()
        const lit = places?.show(start, false)
        // While cells are picked a drag picks more. A finger that rests on an edge or a corner is still choosing, and picks nothing.
        const isAimed = Boolean(lit?.isAimed) && !engine.isPicking()
        const holdTimer = (picksCells || changes) && !engine.isPicking() && !(isAimed && lit.kind !== 'cell') ? setTimeout(holdFinger, HOLD_MS) : null
        finger = { id: touches[0].identifier, start, last: start, picksCells, holdTimer, isAimed, isPressed: false, isDragging: false }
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

  window.boardTouch = { mount, HOLD_MS, DRAG_START_PX }
})()
