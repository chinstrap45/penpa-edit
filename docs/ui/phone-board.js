// What the two phone pages share around their own screens: the board with its fingers, the keys with the pins beside them, and the
// Tools page.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el } = window.uiKit
  const { toolTreeSudokuFirst } = window.toolGuide
  const { createToolsPage } = window.toolsPage
  const { createKeypad } = window.keypad
  const { createModeColumn } = window.modeColumn
  const { boardTouch, boardView, cellPicking, phoneNumbers, phoneScreens, vibration } = window

  const BOARD_MARGIN_PX = 6
  // At a phone's cell size a full-size grid point is as heavy as a mark.
  const POINT_SCALE = 0.65

  const part = (name) => document.querySelector(`.ph-${name}`)
  const place = (name) => document.querySelector(`.ph-bar [data-place="${name}"]`)
  const isOnTools = () => part('page').classList.contains('is-on-tools')

  // Penpa+ cancels what the browser does with these: moves the focus, and presses the control that has it.
  const isForControl = ({ key, target }) => key === 'Tab' || ([' ', 'Enter'].includes(key) && Boolean(target.closest?.('button, input, .ph-pad')))

  function mountTouch (board, shownCells, places, changes) {
    // A bar with a Zoom place shows the whole board from there.
    const fit = place('zoom') ? null : phoneScreens.mountFit(board)
    boardTouch.mount(board, (from) => {
      const moveTo = boardView.pinchFrom(from)
      return (now) => {
        moveTo(now)
        if (fit) {
          window.updateNow(fit)
        }
      }
    }, shownCells, () => vibration.tick('hold'), places, changes)
  }

  // Returns the board. `places` and `changes` are `boardTouch.mount`'s.
  function mountBoard (places, changes) {
    const board = part('board')
    const stage = part('stage')
    const numbers = phoneNumbers.mount(board, stage, BOARD_MARGIN_PX)
    boardView.mount(board, part('keys'), stage, numbers.show)
    engine.setPointScale(POINT_SCALE)
    engine.setMarginKept(BOARD_MARGIN_PX)
    boardView.watch(null, stage)
    mountTouch(board, numbers.shownCells, places, changes)
    return board
  }

  // `onShow(isTools)` hears each turn between the board and the Tools page. Returns what the Bar's Tools place does, and the way to the
  // presets.
  function mountTools (tools, pins, onShow) {
    const page = createToolsPage(toolTreeSudokuFirst(tools), pins, ({ mode, submode }) => {
      engine.setTool({ mode, submode })
      showBoard()
    })
    let releaseBack = null

    function show (isTools) {
      part('page').classList.toggle('is-on-tools', isTools)
      onShow(isTools)
    }

    function showBoard () {
      releaseBack?.()
      releaseBack = null
      page.close()
      show(false)
    }

    function showTools () {
      engine.stopPicking()
      releaseBack = window.phoneBack.watch(showBoard)
      page.open()
      show(true)
    }

    part('bar').before(page)
    return {
      toggle () {
        if (isOnTools()) {
          showBoard()
        } else {
          showTools()
        }
      },
      openPresets () {
        showTools()
        page.showPresets()
      }
    }
  }

  // `onText` is a page's own, called with what a key has entered.
  function mountKeys (tools, pins, onAdd, onText = () => {}) {
    const keypad = createKeypad(tools, () => modes.requestUpdate(), (text) => {
      cellPicking.countDigit(text)
      onText(text)
    })
    const modes = createModeColumn(tools, pins, keypad, onAdd)
    const play = el('div', { class: 'ph-play' }, [keypad, modes])
    part('keys').append(play)
    // On the page in this turn, for what measures and focuses the keys.
    keypad.performUpdate()
    modes.performUpdate()
    cellPicking.mount(play)
  }

  // A held finger opens no menu; a text box keeps its own, to paste with, and so do the rules, to copy from.
  document.addEventListener('contextmenu', (e) => {
    if (e.target.closest?.('.ph-page, .ph-sheet') && !e.target.closest('input, textarea, .ph-rules')) {
      e.preventDefault()
    }
  })

  window.phoneBoard = { part, place, isOnTools, isForControl, mountBoard, mountTools, mountKeys }
})()
