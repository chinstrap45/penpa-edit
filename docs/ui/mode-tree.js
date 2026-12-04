// The rows are built once and afterwards only shown, hidden, marked and, as the search text changes, reordered, so no rebuild lands
// between a mouse press and its release.
(function () {
  'use strict'

  const { TOOL_GROUPS, placeTool, looseText, searchWords, looseWords, matchesSearch, toolKey, nameParts } = window.toolGuide
  const { el } = window.uiKit

  const TREE_ID = 'tool-tree'
  const PIN_SHORTCUT = 'Shift+Enter'
  const PIN_SLOT = 'ui-tpin'

  const MODE_ATTRS = (tool) => ({ 'data-mode': tool.mode, 'data-submode': tool.submode ?? '' })

  const depth = (node) => 1 + Math.max(0, ...node.children.map(depth))
  const rootOf = (node) => (node.parent ? rootOf(node.parent) : node)

  // The Penpa+ name loses the mode its branch shows, so the same text is never shown twice.
  function rowNames (tool, label, plainName, parent) {
    const same = (a, b) => a.toLowerCase() === b.toLowerCase()
    const { mode, name } = nameParts(tool)
    const penpaName = mode === parent.label ? name : label
    if (same(plainName, parent.label)) {
      return { shown: penpaName, penpa: '' }
    }
    return { shown: plainName, penpa: same(penpaName, plainName) ? '' : penpaName }
  }
  const rowText = ({ shown, penpa }) => (penpa ? `${shown} (${penpa})` : shown)

  // Modes opens down to the level of the modes: the second, or the third in Symbols and marks, whose subgroups sit above its
  // symbols.
  const OPEN_TO = [
    ['Groups', () => false],
    ['Modes', (node) => node.level < (depth(rootOf(node)) === 4 ? 3 : 2)],
    ['Everything', () => true]
  ]

  function buildNodes (tools) {
    const node = (parent, label, level, tool = null, place = null) => {
      const made = { key: parent ? `${parent.key}/${label}` : label, label, level, parent, children: [], tool, description: place?.description }
      if (tool) {
        const ancestors = []
        for (let at = parent; at; at = at.parent) {
          ancestors.push(at.label)
        }
        made.names = rowNames(tool, label, place.plainName, parent)
        // A radio's sub-mode value is a bare digit nobody saw in Penpa+, so it is no name.
        made.oldNames = [...tool.labels, tool.mode, /^\d*$/.test(tool.submode ?? '') ? null : tool.submode].filter(Boolean)
        // `submodeName` holds Shape header words that `labels` lacks ("Triangular"). It is never hinted as Penpa+'s: the bridge makes some up.
        const fields = [...ancestors, label, place.plainName, place.description, tool.modeName, tool.submodeName ?? '', ...made.oldNames]
        made.text = fields.join(' ').toLowerCase()
        made.looseText = looseText(fields)
        made.shownNames = [label, place.plainName]
        // Penpa+'s menu names the row may not show. The mode's name is left out: every sub-mode shares it.
        made.hiddenNames = made.oldNames.filter((name) => name !== tool.modeName && name !== tool.mode)
        made.subgroupNames = ancestors.slice(0, -1)
        made.groupName = ancestors.at(-1)
      }
      parent?.children.push(made)
      return made
    }
    const roots = TOOL_GROUPS.map(([id, title]) => ({ ...node(null, id, 1), label: title }))
    tools.map((tool) => ({ tool, place: placeTool(tool) })).sort((a, b) => a.place.rank - b.place.rank).forEach(({ tool, place }) => {
      const parent = place.trail.reduce((at, label) => at.children.find((c) => c.label === label && !c.tool) ?? node(at, label, at.level + 1),
        roots.find((root) => root.key === place.group))
      node(parent, place.label, parent.level + 1, tool, place)
    })
    return roots.filter((root) => root.children.length)
  }

  function createModeTree (tools, onPick, onHighlight) {
    const roots = buildNodes(tools)
    const all = []
    const open = new Set()
    let words = []
    let loose = false
    let selectedKey = null
    let focusable = null
    let highlighted = null
    let orderedRoots = roots
    const selectedRow = () => visibleRows().find((n) => n.tool && toolKey(n.tool) === selectedKey)

    const tree = el('div', { role: 'tree', 'aria-label': 'Tools', id: TREE_ID, class: 'ui-tree' })

    // A press on the row's pin toggle pins and neither picks the tool nor reaches the row. The stop sits on the slot, not a test of
    // `e.target`, since the toggle redraws its icon inside the click and the target is gone from the row by then.
    function pinSlot () {
      const slot = el('span', { class: PIN_SLOT })
      slot.addEventListener('click', (e) => e.stopPropagation())
      return slot
    }

    function render (node) {
      const isLeaf = Boolean(node.tool)
      const row = el('div', {
        role: 'treeitem',
        'aria-level': String(node.level),
        tabindex: '-1',
        class: 'ui-trow',
        ...(isLeaf ? { 'aria-selected': 'false', 'aria-keyshortcuts': PIN_SHORTCUT, 'aria-label': rowText(node.names), title: node.description, ...MODE_ATTRS(node.tool) } : { 'aria-expanded': 'false' })
      }, [
        el('span', { class: 'ui-tchev', 'aria-hidden': 'true' }, [isLeaf ? '' : '▸']),
        el('span', { class: 'ui-tname' }, [isLeaf ? node.names.shown : node.label]),
        ...(isLeaf && node.names.penpa ? [el('span', { class: 'ui-tpenpa' }, [`(${node.names.penpa})`])] : []),
        el('span', { class: 'ui-tmatch', 'aria-hidden': 'true', hidden: '' }),
        el('span', { class: 'ui-tcount', 'aria-hidden': 'true' }),
        ...(isLeaf ? [pinSlot()] : [])
      ])
      node.row = row
      node.wrap = el('div', { role: 'none', class: `ui-tnode ui-tl${node.level}` }, [row])
      all.push(node)
      if (!isLeaf) {
        const id = `tool-tree-${all.length}`
        node.ordered = node.children
        node.group = el('div', { role: 'group', id, class: 'ui-tgroup', hidden: '' }, node.children.map(render))
        row.setAttribute('aria-owns', id)
        node.wrap.append(node.group)
      }
      if (isLeaf) {
        row.id = `tool-tree-leaf-${all.length}`
      }
      row.addEventListener('click', () => (isLeaf ? onPick(node.tool) : toggle(node)))
      return node.wrap
    }
    tree.append(...roots.map(render))
    tree.addEventListener('mousedown', (e) => e.preventDefault())
    const nodeOf = (row) => all.find((n) => n.row === row)
    tree.addEventListener('focusin', (e) => {
      const node = nodeOf(e.target)
      if (words.length && node?.tool) {
        highlight(node)
      }
    })

    // The hint shows only when the row's own label does not hold the whole search, so a match on a Penpa+ name is never unexplained.
    function showOldName (node, matched) {
      const hint = node.row.querySelector('.ui-tmatch')
      const holds = (name) => matchesSearch(loose ? looseText([name]) : name.toLowerCase(), words)
      const name = matched && !holds(node.label) ? node.oldNames.find(holds) : undefined
      hint.textContent = name ? `Penpa+: ${name}` : ''
      hint.hidden = !name
    }

    // Lowest first. A name the row shows beats one it hides, so "cage" picks Cage Killer before Frame lines (Penpa+'s "Cage Lines").
    function score (leaf) {
      const text = (names) => (loose ? looseText(names) : names.join(' ').toLowerCase())
      const typed = words.join(loose ? '' : ' ')
      const starts = (names) => names.some((name) => text([name]).startsWith(typed))
      const own = [...leaf.shownNames, ...leaf.hiddenNames]
      const tiers = [
        () => starts(leaf.shownNames),
        () => starts(leaf.hiddenNames),
        () => matchesSearch(text(leaf.shownNames), words),
        () => matchesSearch(text(own), words),
        () => matchesSearch(text([...own, ...leaf.subgroupNames]), words),
        () => matchesSearch(text([...own, ...leaf.subgroupNames, leaf.groupName]), words)
      ]
      const tier = tiers.findIndex((holds) => holds())
      return tier < 0 ? tiers.length : tier
    }

    // Moves rows only when their order changes, so a refresh outside a search leaves every row where it is.
    function arrange (container, nodes) {
      if (nodes.some((node, i) => container.children[i] !== node.wrap)) {
        container.append(...nodes.map((node) => node.wrap))
      }
    }
    // A branch ranks as its best leaf; equal ranks keep the tree's order, which an unsearched tree has throughout.
    const byScore = (nodes) => (words.length ? [...nodes].sort((a, b) => a.score - b.score) : nodes)

    function refresh () {
      const searching = words.length > 0
      const matches = []
      const count = (node) => {
        const matching = node.tool ? [node].filter((leaf) => !searching || matchesSearch(searched(leaf), words)) : node.children.flatMap(count)
        if (node.tool) {
          showOldName(node, matching.length > 0 && searching)
          matches.push(...matching)
          node.score = searching && matching.length ? score(node) : Infinity
        } else {
          node.score = Math.min(...node.children.map((child) => child.score))
          node.ordered = byScore(node.children)
          arrange(node.group, node.ordered)
        }
        const expanded = searching || open.has(node.key)
        node.wrap.hidden = matching.length === 0
        if (!node.tool) {
          node.row.setAttribute('aria-expanded', String(expanded))
          node.group.hidden = !expanded
          node.row.querySelector('.ui-tcount').textContent = String(matching.length)
        }
        return matching
      }
      roots.forEach(count)
      orderedRoots = byScore(roots)
      arrange(tree, orderedRoots)
      levels.hidden = searching
      tree.classList.toggle('ui-searching', searching)
      // The sort puts the best match above every other leaf.
      highlight(searching ? visibleLeaves()[0] ?? null : null)
      if (focusable?.row.closest('[hidden]')) {
        setFocusable(null)
      }
      if (!focusable) {
        setFocusable(visibleRows()[0] ?? null)
      }
      return matches.length
    }

    // The one row that looks lit while searching, which Enter picks; it is also the tree's tab stop.
    function highlight (node) {
      highlighted?.row.classList.remove('ui-tbest')
      highlighted = node
      if (node) {
        node.row.classList.add('ui-tbest')
        setFocusable(node)
      }
      onHighlight(node?.row.id ?? null)
    }

    const searched = (leaf) => (loose ? leaf.looseText : leaf.text)

    const rowsOf = (nodes) => nodes.flatMap((node) => [node, ...rowsOf(node.ordered ?? [])])
    const visibleRows = () => rowsOf(orderedRoots).filter((node) => !node.row.closest('[hidden]'))
    const visibleLeaves = () => visibleRows().filter((node) => node.tool)

    function setFocusable (node) {
      focusable?.row.setAttribute('tabindex', '-1')
      focusable = node
      focusable?.row.setAttribute('tabindex', '0')
    }

    function toggle (node) {
      if (words.length) {
        return
      }
      if (!open.delete(node.key)) {
        open.add(node.key)
      }
      refresh()
    }

    function focusNode (node) {
      if (node) {
        setFocusable(node)
        node.row.focus()
        node.row.scrollIntoView({ block: 'nearest' })
      }
    }

    const pinButtonOf = (node) => node.row.querySelector(`.${PIN_SLOT} button`)

    // True when the key is the pin shortcut on a row with a pin toggle. A held key repeats: only the press pins.
    function pinsOn (node, e) {
      const button = e.key === 'Enter' && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey ? pinButtonOf(node) : null
      if (button && !e.repeat) {
        button.click()
      }
      return Boolean(button)
    }

    function onKey (e) {
      const node = nodeOf(e.target)
      if (!node) {
        return
      }
      // A search holds every branch open and has only its tools to move between.
      const rows = words.length ? visibleLeaves() : visibleRows()
      const at = rows.indexOf(node)
      const isOpen = !node.tool && node.row.getAttribute('aria-expanded') === 'true'
      if (e.key === 'ArrowDown') {
        focusNode(rows[at + 1])
      } else if (e.key === 'ArrowUp') {
        focusNode(rows[at - 1])
      } else if (e.key === 'Home') {
        focusNode(rows[0])
      } else if (e.key === 'End') {
        focusNode(rows[rows.length - 1])
      } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && words.length) {
        // Nothing to fold and no heading to go to.
      } else if (e.key === 'ArrowRight' && !node.tool) {
        if (!isOpen) {
          open.add(node.key)
          refresh()
        } else {
          focusNode(node.ordered.find((child) => !child.wrap.hidden))
        }
      } else if (e.key === 'ArrowLeft') {
        if (isOpen) {
          open.delete(node.key)
          refresh()
        } else {
          focusNode(node.parent)
        }
      } else if (pinsOn(node, e)) {
        // Before the pick below, which Enter alone makes.
      } else if (e.key === 'Enter' || e.key === ' ') {
        node.row.click()
      } else {
        return
      }
      e.preventDefault()
    }
    tree.addEventListener('keydown', onKey)

    const levels = el('div', { class: 'ui-levels' }, [
      el('span', { class: 'ui-levels-label', 'aria-hidden': 'true' }, ['Open to:']),
      el('div', { role: 'group', 'aria-label': 'Open to', class: 'ui-levels-buttons' }, OPEN_TO.map(([name, opens]) => {
        const button = el('button', { type: 'button', class: 'ui-levelbtn' }, [name])
        button.addEventListener('click', () => {
          open.clear()
          all.filter((n) => !n.tool && opens(n)).forEach((n) => open.add(n.key))
          refresh()
        })
        return button
      }))
    ])
    levels.addEventListener('mousedown', (e) => e.preventDefault())

    refresh()

    return {
      tree,
      levels,
      search (text) {
        loose = false
        words = searchWords(text)
        const shown = refresh()
        if (shown > 0 || !words.length) {
          return shown
        }
        loose = true
        words = looseWords(text)
        return refresh()
      },
      openBranchOf (tool) {
        const leaf = all.find((n) => n.tool && toolKey(n.tool) === toolKey(tool))
        for (let at = leaf?.parent; at; at = at.parent) {
          open.add(at.key)
        }
        refresh()
      },
      select (tool) {
        selectedKey = toolKey(tool)
        all.filter((n) => n.tool).forEach((n) => n.row.setAttribute('aria-selected', String(toolKey(n.tool) === selectedKey)))
      },
      highlightedTool () {
        return highlighted?.tool ?? null
      },
      searching () {
        return words.length > 0
      },
      // Stops at either end.
      moveHighlight (by) {
        const leaves = visibleLeaves()
        const node = leaves[leaves.indexOf(highlighted) + by]
        if (node) {
          highlight(node)
          node.row.scrollIntoView({ block: 'nearest' })
        }
      },
      pinsHighlighted (e) {
        return Boolean(highlighted) && pinsOn(highlighted, e)
      },
      focusSelected () {
        focusNode(selectedRow() ?? visibleRows()[0])
      },
      scrollToSelected () {
        selectedRow()?.row.scrollIntoView({ block: 'nearest' })
      }
    }
  }

  window.modeTree = { createModeTree, TREE_ID, PIN_SHORTCUT, PIN_SLOT }
})()
