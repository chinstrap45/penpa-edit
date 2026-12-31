import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import vm from 'node:vm'

const sandbox = { window: { uiKit: {} } }
vm.createContext(sandbox)
vm.runInContext(readFileSync(new URL('../docs/ui/rules-card.js', import.meta.url), 'utf8'), sandbox)
// Objects made inside the vm have another realm's prototype, which deepStrictEqual tells apart.
const plain = (value) => JSON.parse(JSON.stringify(value))
const parse = (rules) => plain(sandbox.window.rulesCard.parseRules(rules))
const links = (rules) => parse(rules).flatMap((line) => line.parts).filter((part) => part.url !== undefined).map((part) => part.url)

describe('the answer check line', () => {
  it('says whether a right answer is announced', () => {
    const { answerCheckText } = sandbox.window.rulesCard
    assert.deepEqual([answerCheckText(true), answerCheckText(false)], ['Answer check on', 'No answer check'])
  })
})

describe('links', () => {
  it('keeps a balanced parenthesis inside a link and drops the one around it', () => {
    assert.deepEqual(links('See https://en.wikipedia.org/wiki/Sudoku_(puzzle) now'), ['https://en.wikipedia.org/wiki/Sudoku_(puzzle)'])
    assert.deepEqual(links('(see https://example.com/a)'), ['https://example.com/a'])
  })

  it('leaves trailing punctuation outside the link, as text', () => {
    assert.deepEqual(parse('Go to https://example.com/x.'), [
      { marker: null, parts: [{ text: 'Go to ' }, { url: 'https://example.com/x' }, { text: '.' }] }
    ])
    assert.deepEqual(links('"https://example.com/x?", https://example.com/y;'), ['https://example.com/x', 'https://example.com/y'])
  })

  it('trims punctuation and parentheses stacked in any order', () => {
    assert.deepEqual(links('https://example.com/a).'), ['https://example.com/a'])
    assert.deepEqual(links('https://example.com/a(b)).'), ['https://example.com/a(b)'])
  })
})

describe('list markers', () => {
  it('splits a dash, bullet, star or number marker, with its spacing, from the text', () => {
    const markers = ['- a', '• a', '* a', '1. a', '12) a', '  - a'].map((line) => parse(line)[0].marker)
    assert.deepEqual(markers, ['- ', '• ', '* ', '1. ', '12) ', '  - '])
  })

  it('leaves a line with no marker plain, and a number too long or unspaced', () => {
    assert.deepEqual(['a - b', '-a', '123. a', '1.a'].map((line) => parse(line)[0].marker), [null, null, null, null])
  })

  it('finds links in the text after a marker', () => {
    assert.deepEqual(parse('- https://example.com/x,')[0], {
      marker: '- ', parts: [{ text: '' }, { url: 'https://example.com/x' }, { text: ',' }]
    })
  })
})

describe('lines', () => {
  it('is one entry per line, blank lines included', () => {
    assert.equal(parse('a\n\nb').length, 3)
  })
})
