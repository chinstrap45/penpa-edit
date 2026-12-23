// The recorder: with `?record=1` in the page's query, writes the solver's inputs as the steps of a recording
// (GLOSSARY.md) and offers them as a download, with the engine state they reached as its final board. Without the
// flag it does nothing. The format is `live/replay.mjs`'s, and so is the check that a replay reaches that board: a
// recording whose board did not start from its link (saved progress, settings cookies, a second board) or that holds an
// input the recorder does not see (a script's write to `pu`) fails it.
// The engine fields canonical state (`live/canonical-state.mjs`) is written from, as plain JSON data, so a state read
// from a live page and one read back from a recording file are the same. The timer and the progress kept in storage
// under `md5(pu.url)` are never read. Global, so the live tests read the page with the same function.
// A setter's page (any mode but Solve) adds the Problem layer and the cells of the grid, which Box changes.
function readEngineState () {
  const plain = (board) => Object.fromEntries(Object.entries(pu[board]).map(([k, v]) => [k, v instanceof Stack ? v.__a : v]))
  const editMode = pu.mode[pu.mode.qa].edit_mode
  // The third element, the input orientation `set_orientation` stores, exists only once a mode has set one.
  const [submode, style, orientation = null] = pu.mode[pu.mode.qa][editMode]
  const setter = pu.mmode === 'solve' ? {} : { pu_q: plain('pu_q'), pu_q_col: plain('pu_q_col'), centerlist: pu.centerlist }
  return JSON.parse(JSON.stringify({
    ...setter,
    pu_a: plain('pu_a'),
    pu_a_col: plain('pu_a_col'),
    mode: { qa: pu.mode.qa, edit_mode: editMode, submode, style, orientation },
    selection: pu.selection,
    conflict_cells: pu.conflict_cells,
    sol_flag: pu.sol_flag
  }))
}

(function () {
  if (new URLSearchParams(location.search).get('record') !== '1') return

  const RECORDER_VERSION = 2
  const FILE_NAME = 'recording.steps.json'
  // The modes in which Alt starts a rectangle selection on a square grid (`handle_rect_mousedown` in class_p.js).
  const RECT_SELECT_MODES = ['sudoku', 'number', 'surface', 'multicolor']
  // A solver's input arrives by one of these. Capture phase on `window`, so a new `pu` is followed before main.js's own
  // handlers call it.
  const INPUT_EVENTS = ['mousedown', 'mousemove', 'mouseup', 'mouseout', 'dblclick', 'keydown', 'click']

  const otherParams = location.search.slice(1).split('&').filter((p) => p && p !== 'record=1')
  // The Penpa+ button's mark only keeps a link where it was sent, so the link replayed from leaves it out.
  const source = window.penpaLink.withoutMark((otherParams.length ? '?' + otherParams.join('&') : '') + location.hash)
  const steps = []
  let hookedPu = null
  let button = null

  // The engine reads the gesture from `mouse_mode` and `mouse_click`, which main.js sets just before the call.
  function pointerStep (p, [x, y, num, ctrl = false, e = null]) {
    if (e && e.altKey && p.grid_is_square() && RECT_SELECT_MODES.includes(p.mode[p.mode.qa].edit_mode)) {
      return { kind: 'unsupported', what: 'alt-drag rectangle selection' }
    }
    const action = p.mouse_mode.startsWith('down_') ? 'down' : p.mouse_mode
    const right = p.mouse_mode === 'down_right' || (action === 'move' && p.mouse_click === 2)
    const buttonName = p.mouse_mode === 'down_left' ? 'left' : right ? 'right' : null
    return { kind: 'pointer', action, button: buttonName, ctrl, x, y, num }
  }

  // Only Number's third element is an orientation; other modes keep a custom colour there.
  function modeStep (p) {
    const mode = p.mode[p.mode.qa].edit_mode
    const [submode, style, orientation] = p.mode[p.mode.qa][mode]
    // A setter's tool is per layer, and switching the layer (`mode_qa`) ends in a `mode_set`.
    const layer = p.mmode === 'solve' ? {} : { layer: p.mode.qa }
    return mode === 'number' ? { kind: 'mode', ...layer, mode, submode, style, orientation } : { kind: 'mode', ...layer, mode, submode, style }
  }

  // The hook (tool_calls.js) reports an outermost call, so a call the engine makes from inside another is not a step of its own, and
  // Penpa+'s own replay (`undo(true)`) is not reported. Only a call on the `pu` an input event has reached is a step.
  PuzzleCalls.subscribe({
    before (call) {
      if (call.puzzle !== hookedPu) return
      const [x, y, num, ctrl = false] = call.args
      if (call.name === 'mouseevent') {
        record(pointerStep(call.puzzle, call.args))
      } else if (call.name === 'dblmouseevent') {
        record({ kind: 'pointer', action: 'double', button: 'left', ctrl, x, y, num })
      } else if (call.kind === 'press') {
        // Every other press the hook reports is a key call (`key_number`, `key_arrow` and the rest).
        record({ kind: 'key', call: call.name, args: call.args })
      } else if (call.kind === 'undo') {
        record({ kind: call.name })
      }
    },
    after (call) {
      if (call.puzzle === hookedPu && call.kind === 'tool') record(modeStep(call.puzzle))
    }
  })

  // The recorder follows the `pu` the first input event finds, and a new one at the next input after a load.
  function hook () {
    if (typeof pu === 'undefined' || !pu || pu === hookedPu) return
    hookedPu = pu
    showCount()
  }

  function record (step) {
    if (!step) return
    steps.push(step)
    showCount()
  }

  function showCount () {
    if (button) button.textContent = 'Download recording (' + steps.length + ' steps)'
  }

  // One step per line, so a reviewer reads a recording's diff step by step.
  function recordingText () {
    const header = { source, gridtype: pu.gridtype, genre: pu.user_tags, recorder: RECORDER_VERSION }
    return '{"header": ' + JSON.stringify(header) + ',\n"final": ' + JSON.stringify(readEngineState()) +
            ',\n"steps": [\n' + steps.map((s) => JSON.stringify(s)).join(',\n') + '\n]}\n'
  }

  function download () {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([recordingText()], { type: 'application/json' }))
    link.download = FILE_NAME
    link.click()
    URL.revokeObjectURL(link.href)
  }

  function addButton () {
    button = document.createElement('button')
    button.id = 'recorder_download'
    button.style.cssText = 'position: fixed; right: 8px; bottom: 8px; z-index: 10000;'
    button.addEventListener('click', download)
    document.body.appendChild(button)
    showCount()
  }

  // Escape and Ctrl+A change the selection in `main.js` with no engine call, so a key that changed the selection
  // and made no step is recorded as one of them, and refused if the selection it left is neither none nor all.
  // Capture runs before `main.js`'s keydown handler on `document`, and the bubble listener on `window` after it.
  let beforeKey = null
  function noteSelection () {
    beforeKey = hookedPu ? { selection: hookedPu.selection.slice(), steps: steps.length } : null
  }
  function selectStep () {
    const before = beforeKey
    beforeKey = null
    if (!before || pu !== hookedPu || steps.length !== before.steps) return
    const selection = pu.selection
    if (selection.length === before.selection.length && selection.every((n, i) => n === before.selection[i])) return
    if (!selection.length) {
      record({ kind: 'select', cells: 'none' })
    } else if (selection.length === pu.centerlist.length && pu.centerlist.every((n, i) => n === selection[i])) {
      record({ kind: 'select', cells: 'all' })
    } else {
      record({ kind: 'unsupported', what: 'a selection change by key' })
    }
  }

  for (const type of INPUT_EVENTS) window.addEventListener(type, hook, true)
  window.addEventListener('keydown', noteSelection, true)
  window.addEventListener('keydown', selectStep)
  if (document.body) {
    addButton()
  } else {
    document.addEventListener('DOMContentLoaded', addButton)
  }
})()
