// Kept for this visit only, and outside the pins' Tab cycle.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { chipLabel, nameParts, chipTooltip, toolKey, findTool, toolRef, toolCall } = window.toolGuide
  const { el, onDeskReady, fitToolName, chipStrip } = window.uiKit

  const MAX_ENTRIES = 5

  onDeskReady(({ cards, fit, fitToTools, setRecentEmpty }) => {
    const tools = engine.listTools()
    const toolOf = (entry) => findTool(tools, entry)

    // Every tool used is kept, since a pinned one comes back here when unpinned.
    let entries = []
    let drawn = ''
    // Whether Recent has listed a tool to switch to. Until then a list of the current tool alone is nothing to show; from
    // then on the card stays while it lists anything, so it never vanishes under a click.
    let hasOffered = false

    // A tool a hold lends is not one the solver chose.
    function noteCurrentTool () {
      const current = engine.getTool()
      if (engine.getState().held || !toolOf(current)) {
        return
      }
      entries = [toolRef(current), ...entries.filter((entry) => toolKey(entry) !== toolKey(current))]
    }

    function chip (entry, current) {
      const tool = toolOf(entry)
      const text = el('span', { class: 'ui-chip-label' })
      const main = el('button', { type: 'button', class: 'ui-chip-main', 'aria-pressed': String(current), 'aria-label': chipLabel(tool) }, [text])
      const fitName = () => main.setAttribute('title', chipTooltip(tool, fitToolName(text, nameParts(tool))))
      main.addEventListener('click', () => {
        engine.setTool(toolCall(entry))
        main.blur()
      })
      const pin = window.pinBoard.toggleButton(() => entry).node
      return { node: el('div', { class: `ui-chip${current ? ' is-current' : ''}` }, [main, pin]), fitName }
    }

    const strip = el('div', { class: 'ui-recent' })
    cards.recent.body.replaceChildren(strip)
    const drawChips = chipStrip(strip)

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
      // The tool a hold was taken from is not one to switch to: letting go brings it back.
      hasOffered ||= !engine.getState().held && shown.some((entry) => toolKey(entry) !== currentKey)
      const isEmpty = !hasOffered || shown.length === 0
      const signature = JSON.stringify([shown, currentKey, isEmpty])
      if (signature !== drawn) {
        const isFirstDraw = drawn === ''
        drawn = signature
        drawChips(shown.map((entry) => chip(entry, toolKey(entry) === currentKey)))
        // Recent is as tall as its chips, so the desk fits it again; the first draw comes before the tool cards
        // give the desk their sizes, and the desk's first layout fits it. A card that comes or goes is placed by the
        // desk as it does, with no other card fitted again.
        if (!setRecentEmpty(isEmpty) && !isFirstDraw) {
          fitToTools()
        }
      }
    }

    render()
    engine.on('change', render)
    window.pinList.list.onChange(render)
  })
})()
