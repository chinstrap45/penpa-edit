// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, readSetting, visibleBox, clamp } = window.uiKit
  const coordinates = window.boardCoordinates
  const { isWanted } = coordinates.shared

  // Below this a card body is a layout in progress, not a box to fit the board to.
  const MIN_FIT_BOX_PX = 40
  const FIT_PASSES = 3
  // The board's container is 1 px wider than its canvas on every side, and it is the container that scrolls the card.
  const BOARD_FRAME_PX = 2
  const ZOOM_STEP_PX = 4
  // Safari on an iPhone draws nothing on a larger canvas.
  const MAX_CANVAS_PIXELS = 4096 * 4096
  const BRIGHTNESS_CHOICES = [100, 92, 84, 76]
  const DEFAULT_BRIGHTNESS = 92
  const FULL_BRIGHTNESS = 100
  // How far an outline stands off its mark's box, and the least it is wide or high, round a point or along a straight line.
  const OUTLINE_PAD_PX = 4
  const OUTLINE_MIN_PX = 20

  let body = null
  let fitArea = null
  let cellPx = null
  let fittedPx = null
  let isZoomed = false
  let isHeightHeld = false
  let zoomButtons = null
  // Read when the desk opens, so the starting cell is not a move. Until the cursor has moved it is Penpa+'s starting cell, not a place
  // the solver chose.
  let cursorCell = null
  let hasCursorMoved = false
  let isKeyboardInput = false
  let outlineLayer = null
  // Returns the boxes to outline, in viewport px; null while nothing is outlined.
  let readOutlines = null

  // The crop depth the board was last fitted at, so a change that moves it refits.
  let fittedCells = 0

  const getBrightness = () => readSetting('boardBrightness', (value) => BRIGHTNESS_CHOICES.includes(value), DEFAULT_BRIGHTNESS, 'a board brightness')

  // On the card's body, whose attributes Penpa+ never writes.
  function showBrightness (percent) {
    body.classList.toggle('ui-board-dimmed', percent !== FULL_BRIGHTNESS)
    body.style.setProperty('--ui-board-brightness', `${percent}%`)
    body.style.setProperty('--ui-board-dim', String(percent / 100))
  }

  function setBrightness (percent) {
    settingsStore.set('boardBrightness', percent === DEFAULT_BRIGHTNESS ? undefined : percent)
    showBrightness(percent)
  }

  function drawOutlines () {
    const boxes = readOutlines?.() ?? []
    const origin = outlineLayer.getBoundingClientRect()
    outlineLayer.replaceChildren(...boxes.map(({ left, top, right, bottom }) => {
      const width = Math.max(OUTLINE_MIN_PX, right - left + 2 * OUTLINE_PAD_PX)
      const height = Math.max(OUTLINE_MIN_PX, bottom - top + 2 * OUTLINE_PAD_PX)
      const x = (left + right - width) / 2 - origin.left
      const y = (top + bottom - height) / 2 - origin.top
      return el('div', { class: 'ui-mark-outline', style: `left:${x}px;top:${y}px;width:${width}px;height:${height}px` })
    }))
  }

  function showOutlines (read) {
    readOutlines = read
    drawOutlines()
  }

  function bodyRoom () {
    const style = getComputedStyle(fitArea)
    return {
      w: fitArea.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
      h: fitArea.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)
    }
  }

  function showZoomLimits () {
    if (zoomButtons === null) {
      return
    }
    const { min, max } = engine.CELL_SIZE_RANGE
    zoomButtons.out.disabled = cellPx <= min
    zoomButtons.in.disabled = cellPx >= max
  }

  // Redrawing can change the room (a scrollbar going, the layout settling), so the fit repeats until the room holds still.
  function fitBoard () {
    isZoomed = false
    if (isHeightHeld) {
      isHeightHeld = false
      body.style.height = ''
    }
    fittedCells = engine.getState().croppedCells
    coordinates.draw()
    for (let pass = 0; pass < FIT_PASSES; pass++) {
      const room = bodyRoom()
      const w = room.w - BOARD_FRAME_PX
      const h = room.h - BOARD_FRAME_PX
      if (w < MIN_FIT_BOX_PX || h < MIN_FIT_BOX_PX) {
        return
      }
      // The gutters follow the cell, so the engine asks for their room at each size it tries.
      cellPx = fittedPx = engine.fitBoard(w, h, coordinates.room)
      // The fit crops the board again, which can change the depth.
      fittedCells = engine.getState().croppedCells
      const after = bodyRoom()
      if (after.w === room.w && after.h === room.h) {
        break
      }
    }
    showZoomLimits()
    coordinates.draw()
  }

  function showCursor (centre) {
    const focus = engine.getFocusRect()
    if (!focus) {
      return
    }
    // Only a key's move keeps the cell clear of the bands: a press on a half-covered cell or a drag over a band would jump the board.
    const visible = isKeyboardInput ? coordinates.clearOfBands(visibleBox(body)) : visibleBox(body)
    const isInside = focus.left >= visible.left && focus.right <= visible.right && focus.top >= visible.top && focus.bottom <= visible.bottom
    if (isInside && !centre) {
      return
    }
    body.scrollLeft += (focus.left + focus.right - visible.left - visible.right) / 2
    body.scrollTop += (focus.top + focus.bottom - visible.top - visible.bottom) / 2
  }

  function followCursor () {
    const focus = engine.getFocusRect()
    const cell = focus ? focus.cell : null
    if (cell === cursorCell) {
      return
    }
    cursorCell = cell
    hasCursorMoved = true
    // With no zoom buttons the board is zoomed and scrolled by finger, and must not jump under a tap on a half-shown cell.
    if (zoomButtons !== null || isKeyboardInput) {
      showCursor(false)
    }
  }

  function zoomBoardTo (px) {
    const { min, max } = engine.CELL_SIZE_RANGE
    cellPx = clamp(px, min, max)
    isZoomed = true
    engine.setCellSize(cellPx)
    showZoomLimits()
    coordinates.draw()
  }

  function zoomBoard (steps) {
    if (cellPx === null) {
      return
    }
    zoomBoardTo(cellPx + steps * ZOOM_STEP_PX)
    if (hasCursorMoved) {
      showCursor(true)
    }
  }

  // Two fingers on the board, `{ x, y, spread }`: the point between them in viewport px and how far apart they are. Returns what
  // to call with where they are now: the board under that point follows it. The board is never smaller than it fits.
  function pinchFrom ({ x, y, spread }) {
    const box = engine.getCanvasBox()
    const across = (x - box.left) / box.width
    const down = (y - box.top) / box.height
    const startPx = cellPx
    const largestPx = Math.min(engine.CELL_SIZE_RANGE.max, Math.floor(cellPx * Math.sqrt(MAX_CANVAS_PIXELS / box.pixels)))
    return (now) => {
      const px = Math.max(fittedPx, Math.min(largestPx, Math.round(startPx * now.spread / spread)))
      if (px === fittedPx && isZoomed) {
        fitBoard()
      } else if (px !== cellPx) {
        // A body as high as its board would grow with it and push away what is under it.
        if (!isHeightHeld) {
          isHeightHeld = true
          body.style.height = `${body.offsetHeight}px`
        }
        zoomBoardTo(px)
      }
      const moved = engine.getCanvasBox()
      body.scrollLeft += moved.left + across * moved.width - now.x
      body.scrollTop += moved.top + down * moved.height - now.y
    }
  }

  // `promptPlace` is where a pick's prompt shows. The board is fitted to `room`, padding aside: a page whose board body follows the
  // board's size names another box. `showLabels` is a page's own drawing of the board coordinates (board-coordinates.js).
  function mount (boardBody, promptPlace, room = boardBody, showLabels = null) {
    body = boardBody
    fitArea = room
    showBrightness(getBrightness())
    engine.mount(body)
    engine.setCropWanted(isWanted('crop'))
    // Before the coordinates, which paint over it.
    outlineLayer = el('div', { class: 'ui-mark-outlines', 'aria-hidden': 'true' })
    body.firstElementChild.append(outlineLayer)
    // The coordinates' gutter moves the marks with no board change, and resizes the board's box.
    new ResizeObserver(drawOutlines).observe(body.firstElementChild, { box: 'border-box' })
    coordinates.mount(body, promptPlace, {
      cellPx: () => cellPx,
      refit: () => {
        if (!isZoomed) {
          fitBoard()
        }
      },
      showLabels
    })
    window.addEventListener('keydown', () => { isKeyboardInput = true }, true)
    window.addEventListener('pointerdown', () => { isKeyboardInput = false }, true)
  }

  // `zoom` is the page's zoom buttons, null where it has none.
  function watch (zoom, card) {
    zoomButtons = zoom
    if (zoom !== null) {
      zoom.out.addEventListener('click', () => zoomBoard(-1))
      zoom.in.addEventListener('click', () => zoomBoard(1))
      zoom.fit.addEventListener('click', fitBoard)
    }
    cursorCell = engine.getFocusRect()?.cell ?? null
    // A change can blank or fill a ring, which changes the crop: refit, unless the solver zoomed.
    engine.on('change', () => {
      coordinates.endPickOnToolChange()
      followCursor()
      if (engine.getState().croppedCells !== fittedCells && !isZoomed) {
        fitBoard()
      } else {
        coordinates.draw()
      }
      // A drawing or a turn moves the marks and resizes nothing.
      drawOutlines()
    })
    // Observing fires once, which is the first fit. The card is watched, not its body, which a scrollbar appearing narrows.
    new ResizeObserver(() => {
      if (!isZoomed) {
        fitBoard()
      } else {
        coordinates.draw()
      }
    }).observe(card)
  }

  window.boardView = {
    ...coordinates.shared,
    mount,
    watch,
    fitBoard,
    showOutlines,
    bodyRoom,
    zoomedCellPx: () => (isZoomed ? cellPx : null),
    zoomBoardTo,
    pinchFrom,
    forgetZoom: () => { isZoomed = false },
    BRIGHTNESS_CHOICES,
    getBrightness,
    setBrightness
  }
})()
