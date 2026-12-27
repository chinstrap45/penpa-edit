// One press, drag and release is one undo step and one redo step, whatever the tool (#1067).
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { inEngine, loadEngine } from './engine-node.mjs'

/* global pu */

// Runs in the engine: drags through `cells` (grid x, y) with `tool`, `drags` times, then undoes and redoes everything.
function dragUndoRedo ({ tool: [mode, submode, style], drags, qa = 'pu_a', button = 1 }) {
  pu.mode.qa = qa
  pu.mode_set(mode)
  pu.ondown_key = 'mousedown'
  if (submode !== null) pu.mode[qa][mode] = [submode, style]
  const at = ([x, y], type) => {
    const cell = pu.conflicts.xy_to_index(x, y)
    return type === 1 ? pu.point[cell].surround[0] : cell
  }
  const event = (mouse, num) => {
    pu.mouse_mode = mouse
    // The right button: its press is `down_right`, and `mouse_click` 2 lasts until the next press.
    pu.mouse_click = button === 2 ? 2 : (mouse === 'up' ? pu.mouse_click : 0)
    if (button === 2) pu.mouse_click_last = 2
    if (button === 2 && mouse === 'down_left') pu.mouse_mode = 'down_right'
    pu.mouseevent(pu.point[num].x, pu.point[num].y, num)
  }
  const board = () => JSON.stringify(['surface', 'line', 'lineE', 'wall', 'symbol'].map((k) => pu[qa][k]))
  const states = [board()]
  for (const { cells, type = 0 } of drags) {
    const points = cells.map((c) => at(c, type))
    event('down_left', points[0])
    for (const num of points.slice(1)) event('move', num)
    event('up', points.at(-1))
    states.push(board())
  }
  const undone = []
  while (pu[qa].command_undo.__a.length) {
    pu.undo()
    undone.push(board())
  }
  const redone = []
  while (pu[qa].command_redo.__a.length) {
    pu.redo()
    redone.push(board())
  }
  const replay = pu.pu_a.command_replay.__a.map((a) => a[4])
  return { drawn: states, undone, redone, replay }
}

const row = (y) => ({ cells: [[2, y], [3, y], [4, y]] })
const corners = (y) => ({ cells: [[2, y], [3, y], [4, y]], type: 1 })

const TOOLS = [
  ['Surface', ['surface', '', 1], row],
  ['Line', ['line', '1', 3], row],
  ['Edge line', ['lineE', '1', 2], corners],
  ['Wall', ['wall', '', 3], row],
  // A left drag of these two places one mark, so only the right button makes a drag of several edits.
  ['Star', ['combi', 'star', ''], row, 2],
  ['Mines', ['combi', 'mines', ''], row, 2],
  ['Loop (cross)', ['combi', 'linex', 3], row],
  ['Black and white', ['combi', 'blwh', ''], row]
]

for (const qa of ['pu_a', 'pu_q']) {
  describe(`a drag on ${qa}`, () => {
    for (const [name, tool, path, button] of TOOLS) {
      it(`${name}: two drags take two undos and two redos`, () => {
        const got = inEngine(loadEngine(), dragUndoRedo, { tool, qa, button, drags: [path(2), path(5)] })
        const [empty, one, two] = got.drawn
        assert.notEqual(one, empty)
        assert.notEqual(two, one)
        assert.deepEqual(got.undone, [one, empty])
        assert.deepEqual(got.redone, [one, two])
      })
    }
  })
}

describe('a drag\'s replay', () => {
  for (const [name, tool, path, expected] of [
    ['Line', ['line', '1', 3], row, (groups) => groups.every((g) => !g)],
    ['Surface', ['surface', '', 1], row, (groups) => new Set(groups).size === groups.length]
  ]) {
    it(`${name} keeps a step per cell`, () => {
      const got = inEngine(loadEngine(), dragUndoRedo, { tool, drags: [path(2)] })
      const drawn = got.replay.slice(0, tool[0] === 'line' ? 2 : 3)
      assert.ok(expected(drawn), JSON.stringify(got.replay))
    })
  }
})

// Runs in the engine: a Line drag over two segments, `change` done with the button still down, then two more segments.
// Returns how many line segments each undo leaves.
function dragAcross (change) {
  pu.mode.qa = 'pu_a'
  pu.mode_set('line')
  pu.mode.pu_a.line = ['1', 3]
  const event = (mouse, x) => {
    const num = pu.conflicts.xy_to_index(x, 2)
    pu.mouse_mode = mouse
    pu.mouseevent(pu.point[num].x, pu.point[num].y, num)
  }
  event('down_left', 2)
  event('move', 3)
  event('move', 4)
  if (change === 'submode') pu.mode.pu_a.line = ['2', 3]
  if (change === 'resize') pu.resize_board('b', 1)
  for (const x of [4, 5, 6]) event('move', x)
  event('up', 6)
  const left = []
  while (pu.pu_a.command_undo.__a.length) {
    pu.undo()
    left.push(Object.keys(pu.pu_a.line).length)
  }
  return left
}

describe('a change in the middle of a drag', () => {
  for (const [change, what, left] of [['none', 'none leaves one step', [0]], ['submode', 'a submode switched ends the step', [2, 0]], ['resize', 'a grid resized ends the step', [2, 0]]]) {
    it(what, () => {
      assert.deepEqual(inEngine(loadEngine(), dragAcross, change), left)
    })
  }
})

// Runs in the engine: a Line drag with something done while the button is down, then every undo on the Solution layer.
function undoAfter (during) {
  pu.mode.qa = 'pu_a'
  pu.mode_set('line')
  pu.mode.pu_a.line = ['1', 3]
  const event = (mouse, x) => {
    const num = pu.conflicts.xy_to_index(x, 2)
    pu.mouse_mode = mouse
    pu.mouseevent(pu.point[num].x, pu.point[num].y, num)
  }
  event('down_left', 2)
  event('move', 3)
  event('move', 4)
  if (during === 'key') {
    pu.mode.pu_a.edit_mode = 'number'
    pu.mode.pu_a.number = ['1', 1]
    pu.selection = [pu.conflicts.xy_to_index(6, 6)]
    pu.key_number('5')
    pu.selection = []
    pu.mode.pu_a.edit_mode = 'line'
  }
  if (during === 'layer') {
    pu.mode.qa = 'pu_q'
    // The same tool as on the Solution layer, so only the layer differs.
    pu.mode.pu_q.edit_mode = 'line'
    pu.mode.pu_q.line = ['1', 3]
    event('move', 4)
    pu.mode.qa = 'pu_a'
  }
  event('move', 5)
  event('up', 5)
  const left = []
  while (pu.pu_a.command_undo.__a.length) {
    pu.undo()
    left.push([Object.keys(pu.pu_a.line).length, Object.keys(pu.pu_a.number).length])
  }
  return left
}

describe('something else in the middle of a drag', () => {
  it('a key typed is a step of its own', () => {
    // The line after the key, then the key, then the two lines before it, which the drag's group holds.
    assert.deepEqual(inEngine(loadEngine(), undoAfter, 'key'), [[2, 1], [2, 0], [0, 0]])
  })

  it('a layer switched ends the step', () => {
    assert.deepEqual(inEngine(loadEngine(), undoAfter, 'layer'), [[2, 0], [0, 0]])
  })
})

describe('a click with no drag', () => {
  it('is one step, and two clicks are two', () => {
    const click = { cells: [[2, 2]] }
    const got = inEngine(loadEngine(), dragUndoRedo, { tool: ['surface', '', 1], drags: [click, click] })
    assert.deepEqual(got.undone, [got.drawn[1], got.drawn[0]])
  })
})

// Runs in the engine: two line segments as the history held them before drags were one step (group 0), then an undo.
function undoSavedBefore () {
  pu.mode.qa = 'pu_a'
  for (const key of ['60,61', '61,62']) {
    pu.pu_a.line[key] = 3
    pu.pu_a.command_undo.push(['line', key, null, 'pu_a', 0, null])
    pu.pu_a_col.command_undo.push(['line', key, null, 'pu_a_col', 0])
  }
  pu.undo()
  return Object.keys(pu.pu_a.line)
}

// Runs in the engine: whether the entry a save could already hold is left as it was once the drag's second entry groups it.
function firstEntryOfADrag () {
  pu.mode.qa = 'pu_a'
  pu.mode_set('line')
  pu.mode.pu_a.line = ['1', 3]
  const event = (mouse, x) => {
    const num = pu.conflicts.xy_to_index(x, 2)
    pu.mouse_mode = mouse
    pu.mouseevent(pu.point[num].x, pu.point[num].y, num)
  }
  event('down_left', 2)
  event('move', 3)
  const saved = pu.pu_a.command_undo.__a[0]
  const group = saved[4]
  event('move', 4)
  const now = pu.pu_a.command_undo.__a[0]
  return { unchanged: saved[4] === group, replaced: now !== saved, grouped: now[4] === pu.pu_a.command_undo.__a[1][4] }
}

describe('a history entry a save may hold', () => {
  it('is replaced, not changed, when its drag takes a second entry, since a save tells a changed entry by identity', () => {
    assert.deepEqual(inEngine(loadEngine(), firstEntryOfADrag), { unchanged: true, replaced: true, grouped: true })
  })
})

describe('history saved before drags were one step', () => {
  it('still undoes as it did', () => {
    assert.deepEqual(inEngine(loadEngine(), undoSavedBefore), ['60,61'])
  })
})
