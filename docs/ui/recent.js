// Kept for this visit only, and outside the pins' Tab cycle.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { chipFaces, toolKey, findTool, toolRef, toolCall } = window.toolGuide
  const { el, onDeskReady } = window.uiKit

  const MAX_ENTRIES = 5

  onDeskReady(({ cards, fitToTools }) => {
    const tools = engine.listTools()
    const toolOf = (entry) => findTool(tools, entry)

    // Every tool used is kept, since a pinned one comes back here when unpinned.
    let entries = []
    let drawn = ''

    // A tool a hold lends is not one the solver chose.
    function noteCurrentTool () {
      const current = engine.getTool()
      if (engine.getState().held || !toolOf(current)) {
        return
      }
      entries = [toolRef(current), ...entries.filter((entry) => toolKey(entry) !== toolKey(current))]
    }

    function chip (entry, face, current) {
      const main = el('button', {
        type: 'button',
        class: 'ui-chip-main',
        'aria-pressed': String(current),
        ...(face.title === undefined ? {} : { title: face.title }),
        ...(face.fullName === undefined ? {} : { 'aria-label': face.fullName })
      }, [face.text])
      main.addEventListener('click', () => {
        engine.setTool(toolCall(entry))
        main.blur()
      })
      const pin = window.pinBoard.toggleButton(() => entry).node
      return el('div', { class: `ui-chip${current ? ' is-current' : ''}` }, [main, pin])
    }

    const strip = el('div', { class: 'ui-recent' })
    cards.recent.body.replaceChildren(strip)

    function render () {
      noteCurrentTool()
      const currentKey = toolKey(engine.getTool())
      const shown = entries.filter((entry) => !window.pinList.list.has(entry)).slice(0, MAX_ENTRIES)
      const signature = JSON.stringify([shown, currentKey])
      if (signature !== drawn) {
        const isFirstDraw = drawn === ''
        drawn = signature
        const faces = chipFaces(shown.map(toolOf))
        strip.replaceChildren(...shown.map((entry, i) => chip(entry, faces[i], toolKey(entry) === currentKey)))
        // Recent is as tall as its chips, so the desk fits it again; the first draw comes before the tool cards
        // give the desk their sizes, and the desk's first layout fits it.
        if (!isFirstDraw) {
          fitToTools()
        }
      }
    }

    render()
    engine.on('change', render)
    window.pinList.list.onChange(render)
  })
})()
