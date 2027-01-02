// The phone's Setter page (docs/phone-edit.html). Its layout is in the page's own HTML (live/phone-edit-frame.html); this file puts the
// puzzle in it.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el } = window.uiKit
  const { openPins, startOnPin } = window.pinList
  const { cellPicking, phoneBar, phoneBoard, phoneLayers, phoneNewGrid, phoneNotes, phoneObjects, phoneOutside, phonePlaces, phonePuzzle, phoneSheet, vibration } = window
  const { part, isOnTools, isForControl, mountBoard, mountTools, mountKeys } = phoneBoard
  const { sayNotSaved, tell } = phoneNotes

  // A first visit's pins: what a setter draws with.
  const FIRST_PINS = ['number/1', 'cage/1', 'special/arrows', 'special/thermo', 'symbol/circle_S', 'symbol/inequality', 'combi/edgexoi', 'surface/']

  // Their colour is each layer's own, which Penpa+ keeps: a pin's would carry the Problem's black onto the Solution.
  const LAYER_COLOURED = ['number', 'sudoku']

  // Read as the page's scripts start: boot() takes a link out of the address once it has loaded it.
  const hadLink = window.solvePage.hasLink()

  // A puzzle that has never been changed is listed nowhere.
  function isNothingMade () {
    const saved = engine.savedPuzzles
    return !hadLink && !saved.list().some(({ id }) => id === saved.currentId())
  }

  function build () {
    // With a script missing the page's failure message is up.
    if (window.solvePage.hasFailed()) {
      return new Promise(() => {})
    }
    const objects = phoneObjects.create(part('page'), part('board'), part('bar'))
    const outside = phoneOutside.create(part('page'), part('board'), () => objects.forget())
    // Outside takes the whole finger while it is open.
    const fingers = { ...objects.fingers, grab: (start) => outside.grab(start) ?? objects.fingers.grab(start) }
    const board = mountBoard(phonePlaces.light(part('page')), fingers)
    engine.inkSolutionNumbers()
    engine.shapesToFront()
    const tools = engine.listTools()
    const firstPins = FIRST_PINS.map(window.toolGuide.toolOfKey)
    const pins = openPins({ firstPins, onSaveFailed: (error) => sayNotSaved('Your pinned tools are', error), styleless: ({ mode }) => LAYER_COLOURED.includes(mode) })
    startOnPin(pins)
    let bar = null
    const { toggle, openPresets } = mountTools(tools, pins, (isTools) => {
      bar.isOnTools = isTools
      objects.setOnTools(isTools)
      outside.close()
      window.updateNow(bar)
    })
    bar = phoneBar.mount(part('bar'), isOnTools, {
      undo: () => engine.undo(),
      redo: () => engine.redo(),
      edit: objects.toggle,
      zoom: window.boardView.toggleZoom,
      tools: toggle,
      menu: phonePuzzle.open
    })
    const layers = phoneLayers.mount(part('layers'), board)
    outside.mount(part('layers'), part('keys'))
    phonePlaces.mountEdges(part('layers'), tools)
    mountKeys(tools, pins, openPresets, layers.onText)
    objects.mount(part('keys'))
    vibration.watchTaps(board)
    engine.savedPuzzles.onNotice(tell)
    settingsStore.onRefused(() => {
      tell(window.puzzleActions.SETTINGS_NOT_SAVED)
      phoneSheet.keepSaying(window.puzzleActions.SETTINGS_NOT_SAVED)
    })
    // Under a sheet or the Tools page a key is the browser's: Penpa+ would edit the board behind it.
    engine.onKey((e) => phoneSheet.isOpen() || isOnTools() || objects.isOpen() || outside.isOpen() || isForControl(e)
      ? 'browser'
      : cellPicking.onKey(e))
    if (isNothingMade()) {
      phoneNewGrid.open()
    }
  }

  // On the page at once: the page's head looks for the message.
  function showBrokenLink () {
    const message = el('ph-message')
    Object.assign(message, { heading: "This link didn't open", text: engine.damagedLinkMessage, offersLast: true })
    part('board').replaceChildren(message)
    message.performUpdate()
  }

  // On `ready` itself: the page's head looks for the message right after it rejects.
  engine.ready.catch(showBrokenLink)
  window.addEventListener('hashchange', () => location.reload())
  // Resolves once the puzzle is on the page.
  window.phoneReady = engine.ready.then(build)
  // Thrown again, so it shows as a page error; a failed load has its message above.
  window.phoneReady.catch((error) => engine.ready.then(() => {
    window.solvePage.showFailure()
    throw error
  }, () => {}))
})()
