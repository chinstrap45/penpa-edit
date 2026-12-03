// Kept for this visit only, and outside the pins' Tab cycle.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { chipFaces, toolKey, findTool, toolRef, toolCall } = window.toolGuide
  const { el, onDeskReady } = window.uiKit

  const MAX_ENTRIES = 5

  onDeskReady(({ cards, fit, fitToTools, setRecentEmpty }) => {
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
        title: face.title ?? face.label,
        'aria-label': face.fullName
      }, [el('span', { class: 'ui-chip-label' }, [face.text])])
      main.addEventListener('click', () => {
        engine.setTool(toolCall(entry))
        main.blur()
      })
      const pin = window.pinBoard.toggleButton(() => entry).node
      return el('div', { class: `ui-chip${current ? ' is-current' : ''}` }, [main, pin])
    }

    const strip = el('div', { class: 'ui-recent' })
    cards.recent.body.replaceChildren(strip)

    // Measured on a stand-in chip, with the card shown and hidden again in one task, so nothing sees it.
    fit.recentCardHeightAtOneRow = () => {
      const { node } = cards.recent
      const { hidden } = node
      const { height } = node.style
      const probe = el('div', { class: 'ui-chip' })
      strip.append(probe)
      node.hidden = false
      node.style.height = ''
      const needed = node.offsetHeight
      node.style.height = height
      node.hidden = hidden
      probe.remove()
      return needed
    }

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
        // give the desk their sizes, and the desk's first layout fits it. A card that comes or goes is placed by the
        // desk as it does, with no other card fitted again.
        if (!setRecentEmpty(shown.length === 0) && !isFirstDraw) {
          fitToTools()
        }
      }
    }

    render()
    engine.on('change', render)
    window.pinList.list.onChange(render)
  })
})()
