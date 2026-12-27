// A finger's press on the engine (spec #1131): it has the chosen colour alone, repeated taps go through a tool's marks, and a press can be
// taken back whole.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { inEngine, loadEngine } from './engine-node.mjs'

/* global pu */

// Runs in the engine: `fingers`, each a list of grid cells [x, y] one finger passes through, with `tool`. One marked `takenBack` is taken
// back in place of its release. Returns the whole state after each. `device` is what the page took itself to be on.
function useFingers ({ tool: [mode, submode, style], fingers, device }) {
  pu.mode.qa = 'pu_a'
  pu.mode_set(mode)
  pu.mode.pu_a[mode] = [submode, style]
  pu.type = pu.type_set()
  pu.ondown_key = device
  const state = () => {
    const kept = ['pu_a', 'pu_a_col', 'selection', 'cursol', 'last_press', 'drawing']
    return JSON.stringify(Object.fromEntries(kept.map((name) => [name, pu[name]])))
  }
  return fingers.map(({ cells, takenBack, undo }) => {
    if (undo) {
      pu.undo()
      return state()
    }
    const at = cells.map(([x, y]) => pu.conflicts.xy_to_index(x, y))
    const send = (action, num) => pu.fingerevent(action, pu.point[num].x, pu.point[num].y, num)
    pu.start_finger()
    send('down_left', at[0])
    for (const num of at.slice(1)) send('move', num)
    if (takenBack) pu.take_back_finger()
    else send('up', at.at(-1))
    return state()
  })
}

const run = (tool, fingers, device = 'mousedown') => inEngine(loadEngine(), useFingers, { tool, fingers, device }).map((state) => JSON.parse(state))
const tap = { cells: [[2, 2]] }

describe('a finger\'s press', () => {
  for (const device of ['mousedown', 'touchstart']) {
    it(`shades with the chosen colour and clears it on the next tap, on a page that took itself for ${device}`, () => {
      const [first, second, third] = run(['surface', '', 1], [tap, tap, tap], device).map(({ pu_a: answer }) => Object.values(answer.surface))
      assert.deepEqual([first, second, third], [[1], [], [1]])
    })

    it(`goes through both marks of Line + cell ○ × and then clears, on a page that took itself for ${device}`, () => {
      const marks = run(['combi', 'lineox', 3], [tap, tap, tap], device).map(({ pu_a: answer }) => Object.values(answer.symbol))
      assert.deepEqual(marks, [[[1, 'ox_E', 2]], [[4, 'ox_E', 2]], []])
    })
  }

  it('goes through both marks of Star Battle, whose mouse press has one', () => {
    const marks = run(['combi', 'star', ''], [tap, tap, tap]).map(({ pu_a: answer }) => Object.values(answer.symbol))
    assert.deepEqual(marks, [[[2, 'star', 2]], [[0, 'star', 2]], []])
  })
})

// An undo leaves null for the colour of a mark that has none of its own.
const withoutNullColours = ({ pu_a_col: { surface, symbol, thermo, ...colours }, ...rest }) => {
  const real = (marks) => Object.fromEntries(Object.entries(marks).filter(([, colour]) => colour !== null))
  return { ...rest, colours: { ...colours, surface: real(surface), symbol: real(symbol), thermo: thermo.filter((colour) => colour !== null) } }
}

const TOOLS = {
  Surface: ['surface', '', 1],
  Line: ['line', '1', 3],
  'Free line': ['line', '3', 3],
  'Line + cell ○ ×': ['combi', 'lineox', 3],
  'Line + edge ×': ['combi', 'linex', 3],
  'Black and white': ['combi', 'blwh', ''],
  Cage: ['cage', '1', 10],
  Thermometer: ['special', 'thermo', ''],
  Digits: ['sudoku', '1', 1]
}

describe('a finger\'s press taken back', () => {
  const drag = { cells: [[2, 5], [3, 5], [4, 5]] }
  const takenBack = { cells: [[4, 5], [4, 6], [5, 6]], takenBack: true }
  const later = { cells: [[6, 2], [7, 2]] }

  for (const [name, tool] of Object.entries(TOOLS)) {
    it(`${name}: leaves the marks, both histories, the replay and the selection as they were, and the next drag draws as if it never was`, () => {
      const [, , before, after, next] = run(tool, [drag, later, { undo: true }, takenBack, later])
      const [, , , expected] = run(tool, [drag, later, { undo: true }, later])
      assert.deepEqual(withoutNullColours(after), withoutNullColours(before))
      // Groups are numbered on, so the histories are told apart by length alone.
      const board = ({ pu_a: { command_undo: undo, command_redo: redo, command_replay: replay, ...marks }, pu_a_col: colours, ...rest }) =>
        ({ marks, ...rest, history: [undo, redo, replay].map((stack) => stack.__a.length) })
      assert.deepEqual(board(next), board(expected))
    })
  }

  it('leaves a polygon that is still open as it was, with its corners so far', () => {
    const corner = (x, y) => ({ cells: [[x, y]] })
    const [, before, after] = run(['special', 'polygon', ''], [corner(2, 2), corner(5, 2), { cells: [[5, 5], [6, 6]], takenBack: true }])
    assert.deepEqual(after, before)
    const [fresh] = run(['special', 'polygon', ''], [{ cells: [[5, 5], [6, 6]], takenBack: true }])
    assert.deepEqual([fresh.pu_a.polygon, fresh.drawing], [[], false])
  })
})

// Runs in the engine: `steps` with Sudoku's digits, each the cells one finger passes through (`hold` where it was held first, `takenBack`
// in place of its release), a digit to `type`, or `stop`. Returns after each the selected cells, whether it still picks, and how many digits.
function pickCells ({ steps }) {
  pu.mode.qa = 'pu_a'
  pu.mode_set('sudoku')
  pu.mode.pu_a.sudoku = ['1', 1]
  pu.type = pu.type_set()
  const id = ([x, y]) => pu.conflicts.xy_to_index(x, y)
  const send = (action, num) => pu.fingerevent(action, pu.point[num].x, pu.point[num].y, num)
  const names = new Map(Array.from({ length: 81 }, (_, i) => [i % 9, Math.floor(i / 9)]).map((cell) => [id(cell), cell.join('')]))
  return steps.map(({ hold, drag = hold, type, stop, takenBack }) => {
    if (stop) pu.stop_picking()
    else if (type) pu.key_number(type)
    else {
      const [first, ...rest] = drag.map(id)
      pu.start_finger()
      send(hold ? 'hold' : 'down_left', first)
      rest.forEach((num) => send('move', num))
      if (takenBack) pu.take_back_finger()
      else send('up', rest.at(-1) ?? first)
    }
    return JSON.stringify([pu.selection.map((num) => names.get(num)).sort().join(' '), pu.picks_cells, Object.keys(pu.pu_a.number).length])
  })
}
const pickSteps = (steps) => inEngine(loadEngine(), pickCells, { steps }).map((state) => JSON.parse(state))
const through = (...cells) => ({ drag: cells })

describe('picking cells one by one', () => {
  it('starts with a held cell, and then each tap adds a cell or takes it out, until it is stopped', () => {
    const steps = [through([0, 0]), { hold: [[2, 2]] }, through([4, 4]), through([2, 2]), { type: '7' }, { stop: true }, through([5, 5])]
    assert.deepEqual(pickSteps(steps), [
      ['00', false, 0], ['00 22', true, 0], ['00 22 44', true, 0], ['00 44', true, 0], ['00 44', true, 2], ['00 44', false, 2], ['55', false, 2]
    ])
  })

  it('keeps a held cell that was already selected', () => {
    assert.deepEqual(pickSteps([through([2, 2]), { hold: [[2, 2]] }]), [['22', false, 0], ['22', true, 0]])
  })

  it('adds every cell of a drag that began on a cell not selected, or takes every one out, and no rectangle', () => {
    assert.deepEqual(pickSteps([{ hold: [[1, 1], [2, 1], [2, 2]] }, through([4, 2], [3, 2], [2, 2]), through([2, 1], [2, 2], [5, 5], [3, 2])]), [
      ['11 21 22', true, 0], ['11 21 22 32 42', true, 0], ['11 42', true, 0]
    ])
  })

  it('ends when the last cell is taken out, on the release', () => {
    assert.deepEqual(pickSteps([{ hold: [[1, 1], [2, 1]] }, through([1, 1], [2, 1], [3, 1]), through([4, 4])]), [['11 21', true, 0], ['', false, 0], ['44', false, 0]])
  })

  it('is taken back with the touch that started it, or goes on when a later touch is', () => {
    const steps = [through([0, 0]), { hold: [[2, 2], [3, 2]], takenBack: true }, { hold: [[2, 2]] }, { ...through([2, 2], [0, 0]), takenBack: true }]
    assert.deepEqual(pickSteps(steps), [['00', false, 0], ['00', false, 0], ['00 22', true, 0], ['00 22', true, 0]])
  })
})
