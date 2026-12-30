// The Sudoku text reader (docs/js/sudoku_text.js) on odd input. The live test drives it through the page.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import vm from 'node:vm'

const source = readFileSync(new URL('../docs/js/sudoku_text.js', import.meta.url), 'utf8')
const parse = vm.runInThisContext(`${source}; parseSudokuText`)

const rows = (...lines) => ({ rows: lines.map((line) => [...line]) })
const refused = (message) => ({ message })

describe('the Sudoku text reader', () => {
  for (const [what, text] of [['nothing', ''], ['spaces', '   '], ['line breaks', '\n\r\n\n']]) {
    it(`refuses ${what}`, () => {
      assert.deepEqual(parse(text), refused('There is nothing to import.'))
    })
  }

  it('cuts one line into a square', () => {
    assert.deepEqual(parse('1.0.\n'), rows('1.', '0.'))
    assert.deepEqual(parse('12 34 AB cd'.repeat(1) + ' 12345678'), rows('1234', 'ABcd', '1234', '5678'))
  })

  it('refuses one line that makes no square', () => {
    assert.deepEqual(parse('123'), refused('3 characters do not make a square. A single line needs 16, 36, 81 or another square number.'))
  })

  for (const [ending, name] of [['\n', 'LF'], ['\r\n', 'CRLF'], ['\r', 'CR']]) {
    it(`reads rows that end in ${name}, leaving out the blank lines`, () => {
      assert.deepEqual(parse(['12', '', '34', ''].join(ending)), rows('12', '34'))
    })
  }

  it('keeps rows of different lengths as they are', () => {
    assert.deepEqual(parse('123\n4'), rows('123', '4'))
  })

  it('reads lines of one character as a column, an empty line as an empty cell', () => {
    assert.deepEqual(parse('1\n\n3\n'), rows('1', '.', '3'))
  })

  it('reads a tabbed line as a spreadsheet row, however many cells it has', () => {
    assert.deepEqual(parse('1\t\t3'), rows('1.3'))
    assert.deepEqual(parse('\t'), rows('..'))
  })

  it('refuses a character that is no digit or letter', () => {
    assert.deepEqual(parse('12\n3?'), refused('"?" is not a digit or a letter.'))
  })

  it('refuses a spreadsheet cell of two characters', () => {
    assert.deepEqual(parse('1\t23'), refused('A spreadsheet cell holds "23", more than one character.'))
  })
})
