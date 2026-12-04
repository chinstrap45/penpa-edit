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

describe('a symbol named by its colour or weight alone', () => {
  // Names as `engine.listTools()` gives them.
  const symbol = (submode, submodeName) => tool('symbol', submode, 'Shape', submodeName)

  it('names the shape first, and spells grey one way', () => {
    const tools = [
      symbol('arrow_B_B', 'Fat Black'), symbol('arrow_B_G', 'Fat Grey'), symbol('arrow_B_W', 'Fat White'),
      symbol('arrow_N_B', 'Thin Black'), symbol('arrow_N_G', 'Thin Grey'), symbol('arrow_N_W', 'Thin White'),
      symbol('arrow_tri_B', 'Triangular Black'), symbol('arrow_tri_G', 'Triangular Grey'), symbol('arrow_tri_W', 'Triangular White'),
      symbol('bars_B', 'Bars Black'), symbol('bars_G', 'Bars Gray'), symbol('bars_W', 'Bars White')
    ]
    assert.deepEqual(tools.map(chipLabel), [
      'Arrow, fat black', 'Arrow, fat grey', 'Arrow, fat white',
      'Arrow, thin black', 'Arrow, thin grey', 'Arrow, thin white',
      'Arrow, triangle black', 'Arrow, triangle grey', 'Arrow, triangle white',
      'Bars, black', 'Bars, grey', 'Bars, white'
    ])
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
