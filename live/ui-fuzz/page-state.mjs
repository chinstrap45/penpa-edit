// One snapshot of the solve page, what the UI fuzz's crash signals and rules (`rules.mjs`) read after every action:
// the window, each card's place, rectangle, heading and background, each side column's box and scroll, the Board label and the name of the engine's tool, the Board
// card's scroll, the pins, Recent, Pinned's undo line, the theme, the dialogs, the undo state and the board, and the page's
// errors so far. `rules.mjs` says what each field holds. Not a check itself.

// Runs in the page.
function pageStateInPage () {
  const rect = (node) => {
    const { x, y, width, height } = node.getBoundingClientRect()
    return { x, y, width, height }
  }
  const line = (node) => {
    if (!node) return null
    const range = document.createRange()
    range.selectNodeContents(node)
    // A line is a run of boxes that overlap down the page: a name's smaller mode starts lower than the rest of its line.
    let [lines, bottom] = [0, -Infinity]
    for (const r of [...range.getClientRects()].filter((r) => r.width > 0).sort((a, b) => a.top - b.top)) {
      if (r.top >= bottom - 1) lines++
      bottom = Math.max(bottom, r.bottom)
    }
    return { text: node.textContent.trim(), lines }
  }
  const chips = (strip) => [...document.querySelectorAll(`${strip} .ui-chip-main`)].map((chip) => {
    const shortcut = chip.querySelector('.ui-chip-num')
    return {
      shortcut: shortcut?.textContent.trim() || null,
      // The tool's full label, which every chip carries as its accessible name.
      label: chip.getAttribute('aria-label').slice(shortcut ? shortcut.textContent.trim().length : 0).trim(),
      current: chip.getAttribute('aria-pressed') === 'true'
    }
  })
  const sideOf = (column) => column && (column.classList.contains('ui-column-left') ? 'left' : 'right')
  // A column with no card shown is off the desk, so it has none.
  const columns = Object.fromEntries([...document.querySelectorAll('.ui-column')].filter((column) => column.offsetParent !== null)
    .map((column) => [sideOf(column), { rect: rect(column), scrollTop: column.scrollTop, scrollHeight: column.scrollHeight, clientHeight: column.clientHeight }]))
  const { chipLabel, nameParts, toolKey } = window.toolGuide
  const tool = engine.getTool()
  const listed = engine.listTools().find((t) => toolKey(t) === toolKey(tool))
  const boardBody = document.querySelector('section.ui-card-board .ui-body')
  const { canUndo } = engine.getState()
  // The board as the solver changed it: Penpa+'s answer boards less the undo, redo and replay stacks, which an undo does
  // not take back.
  const { pu_a: answers, pu_a_col: colours } = window.readEngineState()
  const board = JSON.stringify([answers, colours], (key, value) => ['command_undo', 'command_redo', 'command_replay'].includes(key) ? undefined : value)
  return {
    window: { width: innerWidth, height: innerHeight },
    cards: [...document.querySelectorAll('section.ui-card')].map((card) => ({
      name: card.getAttribute('aria-label'),
      column: sideOf(card.closest('.ui-column')),
      folded: card.classList.contains('is-folded'),
      shown: !card.hidden,
      rect: rect(card),
      heading: line(card.querySelector('.ui-head h2')),
      background: getComputedStyle(card).backgroundColor
    })),
    columns,
    boardLabel: line(document.querySelector('[data-testid="board-tool-name"] .ui-tool-text')),
    toolName: listed ? chipLabel(listed) : tool.mode,
    toolWord: listed ? nameParts(listed).name : tool.mode,
    boardScroll: { width: boardBody.scrollWidth, clientWidth: boardBody.clientWidth, height: boardBody.scrollHeight, clientHeight: boardBody.clientHeight },
    pins: chips('.ui-pins'),
    recent: chips('.ui-recent'),
    undoLine: document.querySelector('section.ui-card-pins .ui-undo-bar')?.childElementCount > 0,
    tool,
    shortcutsEnabled: engine.getSettings().shortcuts_enabled,
    theme: engine.getSettings().theme,
    dialogs: [...document.querySelectorAll('wa-dialog')].map((dialog) => ({
      label: dialog.getAttribute('label'),
      background: getComputedStyle(dialog.shadowRoot.querySelector('[part~="dialog"]')).backgroundColor
    })),
    canUndo,
    board
  }
}

export async function readPageState (page, errors) {
  return { ...await page.evaluate(pageStateInPage), errors: [...errors] }
}
