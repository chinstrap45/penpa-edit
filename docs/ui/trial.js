// No DOM and no engine: test/trial.test.mjs loads this file in Node.
(function () {
  'use strict'

  // Each stage is the history's length when its Try was pressed, innermost last. Kept in memory only: a reload keeps the entries and
  // drops the stages.
  function createTrial () {
    const stages = []
    return {
      get depth () {
        return stages.length
      },

      try (historyLength) {
        stages.push(historyLength)
      },

      keep (count) {
        stages.length -= Math.min(count, stages.length)
      },

      discard (count) {
        const ended = Math.min(count, stages.length)
        if (!ended) {
          return null
        }
        const start = stages[stages.length - ended]
        stages.length -= ended
        return start
      },

      // A stage whose start the history is back at is still on.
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

  // What a page's trial buttons do. `undoTo` takes the history back to a length; `onChange` hears each act end.
  function createTrialRun ({ historyLength, undoTo, onChange }) {
    const trial = createTrial()
    function keep (count) {
      trial.keep(count)
      onChange()
    }
    // Undoes through the engine's own undo, so what it takes back goes to the redo stack as a plain undo's would.
    function discard (count) {
      const start = trial.discard(count)
      if (start !== null) {
        undoTo(start)
      }
      onChange()
    }
    return {
      get depth () {
        return trial.depth
      },
      try () {
        trial.try(historyLength())
        onChange()
      },
      keep: () => keep(1),
      discard: () => discard(1),
      keepAll: () => keep(trial.depth),
      discardAll: () => discard(trial.depth),
      sync: () => trial.sync(historyLength()),
      clear: trial.clear
    }
  }

  window.trial = { createTrial, createTrialRun }
})()
