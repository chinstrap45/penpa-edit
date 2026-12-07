import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { canonicalState } from '../live/canonical-state.mjs'

function engineState ({ pu_a: puA = {}, pu_a_col: puAcol = {} } = {}) {
  const board = (props) => ({ command_undo: [], command_redo: [], command_replay: [], ...props })
  return {
    pu_a: board(puA),
    pu_a_col: board(puAcol),
    mode: { qa: 'pu_a', edit_mode: 'number', submode: '1', style: 2, orientation: 'R' },
    selection: [],
    conflict_cells: [],
    sol_flag: 0
  }
}

describe('canonicalState', () => {
  it('writes a setter\'s Problem layer and grid cells, which a solve\'s state does not have', () => {
    const solve = engineState()
    const setter = { ...solve, pu_q: { number: { 5: [3, 1, '1'] } }, pu_q_col: { number: {} }, centerlist: [5, 6] }
    const added = canonicalState(setter).split('\n').filter((l) => !canonicalState(solve).split('\n').includes(l))
    assert.deepEqual(added, ['pu_q.number.5 = [3,1,"1"]', 'pu_q_col.number = {}', 'centerlist = [5,6]'])
  })

  it('writes one entry per line, keys sorted, whatever order they were added in', () => {
    const forward = engineState({ pu_a: { line: { '12,13': 3, '5,6': 3 }, number: { 5: [3, 2, '1'] } } })
    const backward = engineState({ pu_a: { number: { 5: [3, 2, '1'] }, line: { '5,6': 3, '12,13': 3 } } })
    assert.equal(canonicalState(backward), canonicalState(forward))
    assert.deepEqual(canonicalState(forward).split('\n').filter((l) => /^pu_a\.(line|number)\./.test(l)), [
      'pu_a.line.12,13 = 3',
      'pu_a.line.5,6 = 3',
      'pu_a.number.5 = [3,2,"1"]'
    ])
  })

  it('writes the undo and redo stacks as their depth', () => {
    const state = engineState({
      pu_a: { command_undo: [['surface', 12, 1, 'pu_a', 1], ['surface', 13, 1, 'pu_a', 2]], command_redo: [['surface', 14, 1, 'pu_a', 3]] }
    })
    assert.deepEqual(canonicalState(state).split('\n').filter((l) => /^pu_a\.command_(undo|redo)/.test(l)), [
      'pu_a.command_redo.length = 1',
      'pu_a.command_undo.length = 2'
    ])
  })

  it('scrubs the replay timestamps, keeping the rest of each replay entry', () => {
    const at = (ms) => engineState({ pu_a: { command_replay: [['surface', 12, null, 'pu_a', 1, ms]] } })
    assert.equal(canonicalState(at(4300)), canonicalState(at(91200)))
    assert.match(canonicalState(at(4300)), /^pu_a\.command_replay\.0 = \["surface",12,null,"pu_a",1,"\[timestamp\]"\]$/m)
  })

  it('keeps an array\'s entries in index order', () => {
    const thermo = Array.from({ length: 11 }, (_, i) => [i])
    const lines = canonicalState(engineState({ pu_a: { thermo } })).split('\n').filter((l) => l.startsWith('pu_a.thermo.'))
    assert.deepEqual(lines.map((l) => l.split(' = ')[0]), thermo.map((_, i) => `pu_a.thermo.${i}`))
  })

  it('writes the mode, sub-mode, style, orientation, selection, conflicts and answer-check verdict', () => {
    const state = { ...engineState(), selection: [40, 41], conflict_cells: [12, 30], sol_flag: 1 }
    assert.deepEqual(canonicalState(state).split('\n').filter((l) => !l.startsWith('pu_a')), [
      'mode.qa = "pu_a"',
      'mode.edit_mode = "number"',
      'mode.submode = "1"',
      'mode.style = 2',
      'mode.orientation = "R"',
      'selection = [40,41]',
      'conflict_cells = [12,30]',
      'sol_flag = 1',
      ''
    ])
  })

  it('sorts the keys of an object inside an entry', () => {
    const state = engineState({ pu_a: { symbol: { 7: { shape: 'circle', color: 2 } } } })
    assert.match(canonicalState(state), /^pu_a\.symbol\.7 = \{"color":2,"shape":"circle"\}$/m)
  })

  it('writes an empty object or array as one line, so it reads apart from a missing one', () => {
    const lines = canonicalState(engineState({ pu_a: { surface: {}, thermo: [] } })).split('\n')
    assert.deepEqual(lines.filter((l) => /^pu_a\.(surface|thermo)/.test(l)), ['pu_a.surface = {}', 'pu_a.thermo = []'])
  })
})
