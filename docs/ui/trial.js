// The Trial model, with no DOM and no engine: test/trial.test.mjs loads this file in Node. top-bar.js renders it and makes the engine calls.
(function () {
  'use strict'

  // A Trial's stages, each the history's length when its Try was pressed, innermost last. They are kept in memory only, so a
  // reload keeps the entries and drops the stages.
  function createTrial () {
    const stages = []
    return {
      get depth () {
        return stages.length
      },

      try (historyLength) {
        stages.push(historyLength)
      },

      // Ends the `count` innermost stages and keeps what was entered in them.
      keep (count) {
        stages.length -= Math.min(count, stages.length)
      },

      // Ends the `count` innermost stages and returns the history length the outermost of them began at, for the caller to undo
      // to; null when there is no stage to end.
      discard (count) {
        const ended = Math.min(count, stages.length)
        if (!ended) {
          return null
        }
        const start = stages[stages.length - ended]
        stages.length -= ended
        return start
      },

      // Ends every stage whose start the history has been undone past: a stage whose start the history is back at is still on.
      sync (historyLength) {
        while (stages.length && stages.at(-1) > historyLength) {
          stages.pop()
        }
      },

      clear () {
        stages.length = 0
      }
    }
  }

  window.trial = { createTrial }
})()
