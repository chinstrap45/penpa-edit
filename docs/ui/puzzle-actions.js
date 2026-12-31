// What the solver does with the puzzle as a whole, for the pages that solve one: the questions asked first are for the page's own dialog.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { copyLink } = window.uiKit

  const RESTART_QUESTION = {
    label: 'Restart the puzzle?',
    text: 'This clears everything you entered and the undo history, and restarts the clock.',
    cancel: 'Cancel',
    confirm: 'Restart puzzle'
  }

  // Each true on every page, whatever else it holds.
  const KEEP_OPEN = 'Keep the page open until you finish.'
  // `subject` is what is lost, with its verb: 'Your progress is'.
  const notSavedText = (subject, error) => (error?.name === 'QuotaExceededError'
    ? `${subject} not being saved: this browser's storage for the page is full.`
    : `${subject} not being saved in this browser.`)
  const SETTINGS_NOT_SAVED = 'Your settings are not being saved in this browser. They hold until you close this page.'

  // `say(text)` with each failed autosave, once for each kind of failure.
  function onSaveFailed (say) {
    const told = new Set()
    engine.on('saveFailed', (error) => {
      if (!told.has(error?.name)) {
        told.add(error?.name)
        say(notSavedText('Your progress is', error))
      }
    })
  }

  // Starts the puzzle again, the Try `trial` holds first: the history is empty then, so one begun with nothing entered would still be on.
  function restart (trial) {
    trial.clear()
    engine.restart()
  }

  const PROGRESS_UNREAD = 'The progress saved for this puzzle could not be read, so it opened without it.'

  // The link carries the solver's entries, since upstream's site cannot read this one's progress. upstreamAddress marks the link so the
  // Redirect script leaves it.
  const goToPenpa = () => { location.href = window.penpaLink.upstreamAddress(engine.getCloneLink()) }

  const NOT_SAVED_QUESTION = {
    label: 'Progress is not being saved',
    text: 'Saving in this browser is off, was cleared or did not work, so what you entered is not kept on this page. Open anyway takes it with you to Penpa+.',
    cancel: 'Stay here',
    confirm: 'Open anyway',
    onConfirm: () => {
      engine.agreeToLoseUnsaved()
      goToPenpa()
    }
  }

  // The save finishes before the page is left, since one made on unload alone can lose the race.
  async function isProgressSaved () {
    try {
      return await engine.saveProgress()
    } catch (error) {
      console.warn('the progress could not be saved before the page is left:', error)
      return false
    }
  }

  // `askNotSaved` puts NOT_SAVED_QUESTION to the solver.
  async function openInPenpa (askNotSaved) {
    if (await isProgressSaved()) {
      goToPenpa()
    } else {
      askNotSaved()
    }
  }

  const copyReplayLink = () => copyLink('replay', () => window.boardView.withOrigin(engine.getReplayLink()))

  window.puzzleActions = { KEEP_OPEN, RESTART_QUESTION, PROGRESS_UNREAD, NOT_SAVED_QUESTION, SETTINGS_NOT_SAVED, notSavedText, onSaveFailed, restart, isProgressSaved, openInPenpa, copyReplayLink }
})()
