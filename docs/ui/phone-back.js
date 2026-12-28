// Back for what lies over the phone page's board: the Tools page, picking, a sheet. Android's is heard by a `CloseWatcher`; where
// a browser has none, as Safari, going back is going back in history, so each thing that opens takes an entry of its own.
(function () {
  'use strict'

  const layers = []
  // The history entries of ours behind the page, as many as `layers` once `settle` has run.
  let entries = 0
  let isGoingBack = false
  // What `leave` was given, until history is back where the page started.
  let afterLeaving = null

  function settle () {
    if (isGoingBack) {
      return
    }
    if (entries > layers.length) {
      isGoingBack = true
      history.go(layers.length - entries)
      entries = layers.length
    }
    while (entries < layers.length) {
      history.pushState(null, '')
      entries++
    }
  }

  window.addEventListener('popstate', () => {
    if (isGoingBack) {
      isGoingBack = false
      settle()
      goOn()
    } else if (entries > 0) {
      entries--
      layers.pop()?.onBack()
    }
  })

  function goOn () {
    if (!isGoingBack && afterLeaving) {
      const go = afterLeaving
      afterLeaving = null
      go()
    }
  }

  // Gives up every entry of ours and then calls `go`, which leaves the page: a navigation started first would be undone by the
  // going back, and entries left behind would be Backs that do nothing.
  function leave (go) {
    layers.length = 0
    afterLeaving = go
    settle()
    goOn()
  }

  // Calls `onBack` when the solver goes back with this on top. Returns what to call once it has closed some other way.
  function watch (onBack) {
    if (window.CloseWatcher) {
      const watcher = new window.CloseWatcher()
      watcher.addEventListener('close', onBack)
      return () => watcher.destroy()
    }
    const layer = { onBack }
    layers.push(layer)
    // Later, so that one thing closing as another opens moves history not at all.
    queueMicrotask(settle)
    return () => {
      const at = layers.indexOf(layer)
      if (at !== -1) {
        layers.splice(at, 1)
        queueMicrotask(settle)
      }
    }
  }

  // A modal `<dialog>` is its own close watcher where there is one.
  const watchDialog = (onBack) => window.CloseWatcher ? () => {} : watch(onBack)

  window.phoneBack = { watch, watchDialog, leave }
})()
