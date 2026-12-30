// The undo steps of the marks a Composite drag lays and clears, and the lines it draws from cell to cell.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { inEngine, loadEngine } from './engine-node.mjs'

/* global pu */

// Runs in the engine: with the Composite tool `tool`, presses `button` on the first of `path`'s cells (by their place in a
// row of three), drags over the rest and releases on the last; then does `gestures - 1` more the same. Returns the board
// after each, and after each undo.
function dragAndUndo ({ tool, button, gestures, undos, path = [0, 1, 2] }) {
  pu.mode.qa = 'pu_a'
  pu.mode_set('combi')
  pu.mode.pu_a.combi = [tool, 3]
  pu.type = pu.type_set()
  pu.ondown_key = 'mousedown'
  pu.undoredo_counter = 1 // as after any grouped edit, whose group a mark of its own must not join
  const cells = [2, 3, 4].map((x) => pu.conflicts.xy_to_index(x, 2))
  const line = [`${cells[0]},${cells[1]}`, `${cells[1]},${cells[2]}`]
  const board = () => ({
    marks: cells.map((k) => pu.pu_a.symbol[k]?.[0] ?? null),
    lines: line.map((k) => pu.pu_a.line[k] ?? null)
  })
  const press = (mode, num) => {
    pu.mouse_mode = mode
    pu.mouse_combi(pu.point[num].x, pu.point[num].y, num)
  }
  const drawn = []
  for (let i = 0; i < gestures; i++) {
    pu.mouse_click = button === 'right' ? 2 : 0
    pu.mouse_click_last = pu.mouse_click
    press(`down_${button}`, cells[path[0]])
    for (const step of path.slice(1)) press('move', cells[step])
    press('up', cells[path.at(-1)])
    drawn.push(board())
  }
  const undone = []
  for (let i = 0; i < undos; i++) {
    pu.undo()
    undone.push(board())
  }
  return { drawn, undone }
}

describe('a Composite drag', () => {
  it('lays and clears each mark as an undo step of its own', () => {
    const got = inEngine(loadEngine(), dragAndUndo, { tool: 'akari', button: 'right', gestures: 2, undos: 4 })
    assert.deepEqual(got.drawn.map((b) => b.marks), [[8, 8, 8], [null, null, null]])
    assert.deepEqual(got.undone.map((b) => b.marks), [[null, null, 8], [null, 8, 8], [8, 8, 8], [8, 8, null]])
  })

  it('draws a line from cell to cell, which a second Hashi drag doubles', () => {
    const got = inEngine(loadEngine(), dragAndUndo, { tool: 'hashi', button: 'left', gestures: 3, undos: 0 })
    assert.deepEqual(got.drawn.map((b) => b.lines), [[3, 3], [30, 30], [null, null]])
  })

  it('that drew a Line OX line and came back puts no symbol at its release', () => {
    const got = inEngine(loadEngine(), dragAndUndo, { tool: 'lineox', button: 'left', gestures: 1, undos: 0, path: [0, 1, 0] })
    assert.deepEqual(got.drawn, [{ marks: [null, null, null], lines: [3, null] }])
  })
})
