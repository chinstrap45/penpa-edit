// Picking cells on the phone page: the face the bar's Tools place then has, and Android's Back to end it. And the one line that
// says a cell can be held, there in every mode with digits until the first hold.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el } = window.uiKit

  const DONE_FACE = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 8.5l3.7 3.7 7.3-8"/></svg>Done'
  const HINT_DONE_SETTING = 'holdHintDone'

  // The hint stands over the top of `keys`.
  function mount (keys) {
    const hint = el('p', { class: 'ph-hint', role: 'status' }, ['Hold a cell to pick more than one'])
    let isShown = false
    let backWatcher = null
    let isHintDone = settingsStore.get(HINT_DONE_SETTING) === true

    function start () {
      // Safari has no Back to watch.
      if (window.CloseWatcher) {
        backWatcher = new window.CloseWatcher()
        backWatcher.onclose = () => engine.stopPicking()
      }
    }

    function end () {
      backWatcher?.destroy()
      backWatcher = null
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
      const isPicking = engine.isPicking()
      if (isPicking !== isShown) {
        isShown = isPicking
        isPicking ? start() : end()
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

    engine.on('change', draw)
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

  window.cellPicking = { mount, onKey, DONE_FACE }
})()
