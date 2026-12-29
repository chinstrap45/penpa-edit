// Picking cells on the phone page: the check beside the keys that ends it, with how many are picked, and Back to end it. And the one
// line that says a cell can be held.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el } = window.uiKit

  const CHECK = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 8.5l3.7 3.7 7.3-8"/></svg>'
  const HINT_DONE_SETTING = 'holdHintDone'
  // Who has typed this many knows how the page works.
  const DIGITS_TO_HINT_DONE = 10

  let isHintDone = settingsStore.get(HINT_DONE_SETTING) === true
  let digitsTyped = 0

  function endHint () {
    isHintDone = true
    try {
      settingsStore.set(HINT_DONE_SETTING, true)
    } catch (e) {
      // Best effort: with storage full or refused, the hint is back at the next opening.
      console.warn(`${HINT_DONE_SETTING} was not saved: ${e.message}`)
    }
  }

  // `play` has the keys and the modes. The hint stands over it.
  function mount (play) {
    const count = el('span')
    const check = el('button', { type: 'button', class: 'ph-check', hidden: '' }, [count])
    check.insertAdjacentHTML('afterbegin', CHECK)
    check.addEventListener('click', () => engine.stopPicking())
    play.append(check)
    const hint = el('p', { class: 'ph-hint', role: 'status' })
    // Not on the page once it is done, but for the opening it is done in: the board and the keys would move.
    if (!isHintDone) {
      play.before(hint)
    }
    let hasSelected = false
    let releaseBack = null

    function drawCheck () {
      const isPicking = engine.isPicking()
      if (isPicking === check.hidden) {
        check.hidden = !isPicking
        if (isPicking) {
          releaseBack = window.phoneBack.watch(() => engine.stopPicking())
        } else {
          releaseBack()
        }
      }
      const picked = engine.countSelected()
      if (isPicking && count.textContent !== String(picked)) {
        count.textContent = picked
        check.setAttribute('aria-label', `Done, ${picked} ${picked === 1 ? 'cell' : 'cells'} picked`)
      }
    }

    function drawHint () {
      if (engine.isPicking() && !isHintDone) {
        endHint()
      }
      hasSelected ||= engine.countSelected() > 0
      const text = hasSelected && !isHintDone && engine.canPickCells() && !engine.getTimer().solved ? 'Hold a cell to pick more than one' : ''
      if (hint.textContent !== text) {
        hint.textContent = text
      }
    }

    function draw () {
      drawCheck()
      drawHint()
    }
    engine.on('change', draw)
    engine.on('timer', drawHint)
    draw()
  }

  // Told of each text a key has entered, the page's or a real keyboard's.
  function countDigit (text) {
    if (/^\d$/.test(text) && ++digitsTyped === DIGITS_TO_HINT_DONE && !isHintDone) {
      endHint()
    }
  }

  // A real keyboard's keys type too, and end it. Escape is the browser's Back.
  function onKey (e) {
    if (e.type === 'keydown' && engine.toolTakesText(engine.getTool())) {
      countDigit(e.key)
    }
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

  window.cellPicking = { mount, onKey, countDigit }
})()
