// The Setter page's Tab set dialog (#733): which of Penpa+'s modes the links carry to solvers, searched and grouped by family, a box
// for each mode and each family, written as it is ticked.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, onDeskReady } = window.uiKit
  const { searchWords, matchesSearch } = window.toolGuide

  // A family: its title, the modes' names it takes, and the family word its rows leave out. The dialog writes only the modes it
  // lists, so the last family takes every name the others leave.
  const FAMILIES = [
    ['Shading', /^(Surface|Multicolor)$/],
    ['Lines', /^Line /, 'Line '],
    ['Edges and walls', /^(Edge |Wall$)/, 'Edge '],
    ['Numbers', /^(Number |Candidates$)/],
    ['Sudoku', /^Sudoku /, 'Sudoku '],
    ['Shapes and objects', /^(Shape|Special|Thermo|Composite)$/],
    ['Other', /./]
  ]

  onDeskReady(({ bar }) => {
    const search = el('input', { type: 'text', class: 'ui-search', 'aria-label': 'Search tools', placeholder: 'Search tools…', spellcheck: 'false', autocomplete: 'off' })
    const list = el('div', { class: 'ui-tab-set-list' })
    const empty = el('div', { class: 'ui-none', hidden: '' }, ['No tool matches.'])
    const none = el('wa-button', { slot: 'footer', appearance: 'filled', variant: 'neutral' }, ['Untick all'])
    const dialog = el('wa-dialog', { label: 'Tab set', class: 'ui-tab-set' }, [
      el('p', { class: 'ui-share-hint' }, ['The tools solvers get with the puzzle: Penpa+ offers them only these, and the solve page pins these first. With none ticked, solvers get every tool.']),
      search,
      list,
      empty,
      el('wa-button', { slot: 'footer', appearance: 'plain', 'data-dialog': 'close' }, ['Close']),
      none
    ])

    const open = new Set()
    let families = []

    const tools = () => families.flatMap((family) => family.tools)
    const write = () => engine.setTabSet(tools().filter(({ box }) => box.checked).map(({ box }) => box.value))

    // Shows what the search and the open families leave on screen, and each family's box and count.
    function refresh () {
      const words = searchWords(search.value)
      const searching = words.length > 0
      const holds = (text) => matchesSearch(text.toLowerCase(), words)
      families.forEach(({ title, tools, box, count, toggle, group, node }) => {
        tools.forEach((tool) => { tool.row.hidden = !(holds(title) || holds(`${title} ${tool.label}`)) })
        const on = tools.filter((tool) => tool.box.checked).length
        box.checked = on === tools.length
        box.indeterminate = on > 0 && on < tools.length
        count.textContent = String(on)
        count.title = `${on} of ${tools.length} on`
        count.hidden = on === 0
        node.hidden = tools.every((tool) => tool.row.hidden)
        const expanded = searching || open.has(title)
        toggle.setAttribute('aria-expanded', String(expanded))
        group.hidden = !expanded
      })
      empty.hidden = families.some(({ node }) => !node.hidden)
    }

    function changed () {
      write()
      refresh()
    }

    function toolRow ({ name, label, chosen }, prefix) {
      const box = el('input', { type: 'checkbox', value: name, 'aria-label': label })
      box.checked = chosen
      box.addEventListener('change', changed)
      const shown = prefix && label.startsWith(prefix) ? label.slice(prefix.length) : label
      return { label, box, row: el('label', { class: 'ui-trow ui-tab-leaf' }, [box, shown]) }
    }

    function familyOf ([title, , prefix], choices, at) {
      const tools = choices.map((choice) => toolRow(choice, prefix))
      const id = `ui-tab-family-${at}`
      const toggle = el('button', { type: 'button', class: 'ui-tchev ui-tab-toggle', 'aria-label': title, 'aria-controls': id }, ['▸'])
      const box = el('input', { type: 'checkbox', 'aria-label': `${title}, all` })
      const count = el('span', { class: 'ui-tab-count' })
      const head = el('div', { class: 'ui-trow ui-tab-head' }, [toggle, box, el('span', {}, [title]), count])
      const group = el('div', { role: 'group', 'aria-label': title, id, class: 'ui-tgroup' }, tools.map((tool) => tool.row))
      // The toggle's click, from the mouse, Enter or Space, reaches the row. A search holds every family open.
      head.addEventListener('click', () => {
        if (searchWords(search.value).length > 0) return
        if (!open.delete(title)) open.add(title)
        refresh()
      })
      box.addEventListener('click', (e) => e.stopPropagation())
      box.addEventListener('change', () => {
        tools.forEach((tool) => { tool.box.checked = box.checked })
        changed()
      })
      return { title, tools, box, count, toggle, group, node: el('div', { class: 'ui-tnode ui-tl1' }, [head, group]) }
    }

    function show () {
      let left = engine.getTabChoices()
      families = FAMILIES.map((family, at) => {
        const [, names] = family
        const choices = left.filter(({ name }) => names.test(name))
        left = left.filter(({ name }) => !names.test(name))
        return familyOf(family, choices, at)
      })
      search.value = ''
      list.replaceChildren(...families.map(({ node }) => node))
      refresh()
    }

    search.addEventListener('input', refresh)
    none.addEventListener('click', () => {
      tools().forEach(({ box }) => { box.checked = false })
      changed()
    })

    window.setterBar.onChoose('Tab set', () => {
      show()
      dialog.open = true
    })
    bar.after(dialog)
  })
})()
