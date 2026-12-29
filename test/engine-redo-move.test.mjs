import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { inEngine, loadEngine } from './engine-node.mjs'

/* global pu */

const FROM = 20
const TO = 22

// The Move tool's history entry holds the start point of each array, then the cell moved to.
function undoRedoMoveInEngine ({ layer, from, to }) {
  pu.mode.qa = layer
  const start = pu.centerlist[from]
  const end = pu.centerlist[to]
  pu[layer].number[start] = ['5', 1, '1']
  pu.record('move', [{ number: start }, end])
  pu[layer].number[end] = pu[layer].number[start]
  delete pu[layer].number[start]
  pu.undo()
  const undone = { atStart: Boolean(pu[layer].number[start]), atEnd: Boolean(pu[layer].number[end]) }
  pu.redo()
  const redone = { atStart: Boolean(pu[layer].number[start]), atEnd: Boolean(pu[layer].number[end]) }
  return { undone, redone }
}

describe('redo of a Move', () => {
  for (const layer of ['pu_q', 'pu_a']) {
    it(`puts the number back at the cell it was moved to: ${layer}`, () => {
      const { undone, redone } = inEngine(loadEngine(), undoRedoMoveInEngine, { layer, from: FROM, to: TO })
      assert.deepEqual(undone, { atStart: true, atEnd: false })
      assert.deepEqual(redone, { atStart: false, atEnd: true })
    })
  }
})

// A Move "All" dragged from the first cell over the second onto the third, which is occupied, then let go there.
function moveOntoOccupiedInEngine ({ layer, held, cells: [first, second, third] }) {
  pu.mode.qa = layer
  pu.mode[layer].edit_mode = 'move'
  pu.mode[layer].move = ['1', '']
  const [a, b, c] = [first, second, third].map((i) => pu.centerlist[i])
  const items = { number: (digit) => [digit, 1, '1'], symbol: (digit) => [Number(digit), 'circle_M', 2] }
  for (const array of held) {
    pu[layer][array][a] = items[array]('1')
    pu[layer][array][c] = items[array]('3')
  }
  for (const [mode, cell] of [['down_left', a], ['move', b], ['move', c], ['up', c]]) {
    pu.mouse_mode = mode
    pu.mouse_move(0, 0, cell)
  }
  // Each array's item in each of the three cells, by its digit.
  const board = () => Object.fromEntries(held.map((array) => [array, [a, b, c].map((cell) => pu[layer][array][cell] ? String(pu[layer][array][cell][0]) : null)]))
  const moved = board()
  const replay = pu[layer].command_replay.__a.map((entry) => entry[2] === b ? 'second' : entry[2])
  pu.undo()
  const undone = board()
  pu.redo()
  return { moved, undone, redone: board(), replay }
}

describe('a Move let go over an occupied cell', () => {
  for (const layer of ['pu_q', 'pu_a']) {
    for (const held of [['number'], ['symbol'], ['number', 'symbol']]) {
      it(`records the cell the item stopped in: ${held.join(' and ')}, ${layer}`, () => {
        const each = (cells) => Object.fromEntries(held.map((array) => [array, cells]))
        const { moved, undone, redone, replay } = inEngine(loadEngine(), moveOntoOccupiedInEngine, { layer, held, cells: [20, 21, 22] })
        assert.deepEqual(moved, each([null, '1', '3']))
        assert.deepEqual(undone, each(['1', null, '3']))
        assert.deepEqual(redone, each([null, '1', '3']))
        // Only the solution layer keeps a replay.
        assert.deepEqual(replay, layer === 'pu_a' ? ['second'] : [])
      })
    }
  }
})
