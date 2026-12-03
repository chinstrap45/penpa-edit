// A tool's name and what its chip says beside it (docs/ui/tool-guide.js), run in Node with no page.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import vm from 'node:vm'

const sandbox = { window: {} }
vm.createContext(sandbox)
vm.runInContext(readFileSync(new URL('../docs/ui/tool-guide.js', import.meta.url), 'utf8'), sandbox)
const { chipLabel, nameParts, chipTooltip } = sandbox.window.toolGuide

// Names as `engine.listTools()` gives them.
const tool = (mode, submode, modeName, submodeName) => ({ mode, submode, modeName, submodeName })
const SUDOKU_NORMAL = tool('sudoku', '1', 'Sudoku', 'normal')
const SUDOKU_CORNER = tool('sudoku', '2', 'Sudoku', 'corner')
const CANDIDATES = tool('number', '7', 'Number', 'candidates')
const LINE_DIAGONAL = tool('line', '2', 'Line', 'Diagonal')
const SURFACE = tool('surface', null, 'Surface', null)
const COMPOSITE = tool('combi', 'blpo', 'Composite', 'Black / dot')

// Objects made inside the vm have another realm's prototype, which deepStrictEqual tells apart.
const parts = (t) => ({ ...nameParts(t) })

describe('a tool\'s name', () => {
  it('joins a two-part name by a space', () => {
    assert.deepEqual([SUDOKU_NORMAL, SUDOKU_CORNER, CANDIDATES, LINE_DIAGONAL].map(chipLabel), ['Sudoku Normal', 'Sudoku Corner', 'Number Candidates', 'Line Diagonal'])
  })

  it('splits a two-part name into the mode and the sub-mode, and gives a one-part name no mode', () => {
    assert.deepEqual(parts(SUDOKU_CORNER), { mode: 'Sudoku', name: 'Corner', short: undefined })
    assert.deepEqual(parts(SURFACE), { mode: null, name: 'Surface', short: undefined })
    assert.deepEqual(parts(COMPOSITE), { mode: null, name: 'Black / dot', short: undefined })
  })

  it('shortens Number Candidates alone', () => {
    assert.deepEqual(parts(CANDIDATES), { mode: 'Number', name: 'Candidates', short: 'Candidates' })
    assert.deepEqual([SUDOKU_NORMAL, SUDOKU_CORNER, LINE_DIAGONAL, SURFACE].map((t) => nameParts(t).short), [undefined, undefined, undefined, undefined])
  })
})

describe('a chip\'s tooltip', () => {
  it('is the plain name while the chip shows the full name, or the full name for a tool with no plain name', () => {
    assert.equal(chipTooltip(SUDOKU_NORMAL, false), 'Digits')
    assert.equal(chipTooltip(tool('x', '1', 'New', 'thing'), false), 'New Thing')
  })

  it('always holds the full name of a tool with a short one', () => {
    assert.equal(chipTooltip(CANDIDATES, false), 'Candidates: Number Candidates')
  })

  it('adds the full name once the chip is shortened or cut', () => {
    assert.equal(chipTooltip(CANDIDATES, true), 'Candidates: Number Candidates')
    assert.equal(chipTooltip(tool('x', '1', 'New', 'thing'), true), 'New Thing')
    assert.equal(chipTooltip(SURFACE, true), 'Shade cells: Surface')
  })
})
