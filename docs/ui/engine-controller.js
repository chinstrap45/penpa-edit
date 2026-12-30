// What asks a Lit element to update on the Engine events it names. `engine.on` has no off, so each event is heard once, however many
// elements come and go.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const watchers = new Map()

  function watchersOf (event) {
    let elements = watchers.get(event)
    if (!elements) {
      elements = new Set()
      engine.on(event, () => elements.forEach((element) => element.requestUpdate()))
      watchers.set(event, elements)
    }
    return elements
  }

  // `element` updates on each of `events` while it is in the document.
  // Now, not in Lit's own turn: for what is measured, pressed or read next.
  window.updateNow = (element) => {
    element.requestUpdate()
    element.performUpdate()
  }

  window.engineController = (element, ...events) => element.addController({
    hostConnected: () => events.forEach((event) => watchersOf(event).add(element)),
    hostDisconnected: () => events.forEach((event) => watchersOf(event).delete(element))
  })
})()
