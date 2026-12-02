// The text of the Pinned and Recent chips (docs/ui/tool-guide.js), run in Node with no page.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import vm from 'node:vm'

const sandbox = { window: {} }
vm.createContext(sandbox)
vm.runInContext(readFileSync(new URL('../docs/ui/tool-guide.js', import.meta.url), 'utf8'), sandbox)
const { chipFaces } = sandbox.window.toolGuide

// Names as `engine.listTools()` gives them.
const tool = (mode, submode, modeName, submodeName) => ({ mode, submode, modeName, submodeName })
const SUDOKU_NORMAL = tool('sudoku', '1', 'Sudoku', 'normal')
const SUDOKU_CORNER = tool('sudoku', '2', 'Sudoku', 'corner')
const SUDOKU_CENTRE = tool('sudoku', '3', 'Sudoku', 'centre')
const NUMBER_NORMAL = tool('number', '1', 'Number', 'normal')
const CANDIDATES = tool('number', '7', 'Number', 'candidates')
const LINE_NORMAL = tool('line', '1', 'Line', 'Normal')
const LINE_DIAGONAL = tool('line', '2', 'Line', 'Diagonal')
const EDGE_NORMAL = tool('lineE', '1', 'Edge', 'Normal')
const EDGE_DIAGONAL = tool('lineE', '2', 'Edge', 'Diagonal')
const WALL = tool('wall', null, 'Wall', null)
const SUDOKU_SYMBOL = tool('symbol', 'sudokuetc', 'Shape', 'Sudoku')

// Objects made inside the vm have another realm's prototype, which deepStrictEqual tells apart.
const texts = (...tools) => [...chipFaces(tools).map((face) => face.text)]

describe('chip text', () => {
  it('drops "> Normal" from Sudoku, Number, Line and Edge', () => {
    assert.deepEqual(texts(SUDOKU_NORMAL, NUMBER_NORMAL, LINE_NORMAL, EDGE_NORMAL), ['Sudoku', 'Number', 'Line', 'Edge'])
  })

  it('drops the mode of Corner, Centre and Candidates', () => {
    assert.deepEqual(texts(SUDOKU_CORNER, SUDOKU_CENTRE, CANDIDATES), ['Corner', 'Centre', 'Candidates'])
  })

  it('keeps the mode of every other sub-mode, and a mode with none', () => {
    assert.deepEqual(texts(LINE_DIAGONAL, EDGE_DIAGONAL, WALL), ['Line > Diagonal', 'Edge > Diagonal', 'Wall'])
  })

  it('shows both full labels when two chips of a card would read the same, and leaves the others short', () => {
    assert.deepEqual(texts(SUDOKU_SYMBOL, SUDOKU_NORMAL, SUDOKU_CORNER), ['Sudoku', 'Sudoku > Normal', 'Corner'])
  })
})

describe('what a chip says beside its text', () => {
  const face = (...tools) => ({ ...chipFaces(tools)[0] })

  it('gives a shortened chip its full label as its name, and after the plain name in its tooltip', () => {
    assert.deepEqual(face(SUDOKU_NORMAL), { text: 'Sudoku', label: 'Sudoku > Normal', fullName: 'Sudoku > Normal', title: 'Digits: Sudoku > Normal' })
  })

  it('gives a chip that reads in full no name of its own, and its plain name as its tooltip', () => {
    assert.deepEqual(face(LINE_DIAGONAL), { text: 'Line > Diagonal', label: 'Line > Diagonal', fullName: undefined, title: 'Diagonal line' })
    assert.deepEqual(face(SUDOKU_NORMAL, SUDOKU_SYMBOL), { text: 'Sudoku > Normal', label: 'Sudoku > Normal', fullName: undefined, title: 'Digits' })
  })
})
