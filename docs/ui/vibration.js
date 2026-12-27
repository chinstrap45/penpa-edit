// The phone page's vibration, one choice for all of it: Off, Hold, or Every tap, which has the holds too.
(function () {
  'use strict'

  const { readSetting } = window.uiKit

  const CHOICES = [['off', 'Off'], ['hold', 'Hold'], ['all', 'Every tap']]
  const BY_DEFAULT = 'hold'
  const SETTING = 'vibration'
  const LENGTH_MS = { hold: 15, tap: 8 }

  const choice = () => readSetting(SETTING, (value) => CHOICES.some(([name]) => name === value), BY_DEFAULT, 'a vibration choice')
  const choose = (value) => settingsStore.set(SETTING, value === BY_DEFAULT ? undefined : value)
  // Safari has no `vibrate`.
  const isOffered = typeof navigator.vibrate === 'function'

  // `kind` is 'hold' or 'tap'.
  function tick (kind) {
    const isWanted = kind === 'hold' ? choice() !== 'off' : choice() === 'all'
    // Before the page's first tap is done the browser refuses, with an error in the console.
    if (isOffered && isWanted && navigator.userActivation?.hasBeenActive) {
      navigator.vibrate(LENGTH_MS[kind])
    }
  }

  // As a finger goes down on a control or on the board, so a drag has one.
  function watchTaps (board) {
    window.addEventListener('pointerdown', (e) => {
      const control = e.target.closest('button, input')
      if (control ? !control.disabled : e.isPrimary && board.contains(e.target)) {
        tick('tap')
      }
    }, true)
  }

  window.vibration = { CHOICES, isOffered, choice, choose, tick, watchTaps }
})()
