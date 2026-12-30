import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { inEngine, loadEngine, openLink } from './engine-node.mjs'

/* global readParams, guessGenre, create_newboard, pu, startTimer */

const engine = loadEngine()
const readInEngine = (text) => inEngine(engine, (given) => readParams(given), text)
const genreInEngine = (title) => inEngine(engine, (given) => guessGenre(given) ?? null, title)

describe('the link parameter reader', () => {
  it('names each parameter, and the last of a name wins', () => {
    assert.deepEqual(readInEngine('m=solve&p=abc&m=edit'), { m: 'edit', p: 'abc' })
  })

  // A link's `p` is also the key its progress is saved under, so what follows a second `=` stays left out.
  it('ends a value at its next `=`', () => {
    assert.deepEqual(readInEngine('p=abc==&a=d=e'), { p: 'abc', a: 'd' })
  })

  it('gives a parameter with no `=` no value', () => {
    assert.deepEqual(readInEngine('m&p=abc'), { p: 'abc' })
  })
})

describe('the genre a title gives a puzzle with no tags', () => {
  const GENRES = {
    Sudoku: 'classic',
    'Killer Sudoku': 'classic',
    'Thermo Big Sudoku': 'classic',
    'Consecutive Sudoku': 'consecutive',
    'Consecutive Pairs Sudoku': 'consecutivepairs',
    'Consecutive Clone Sudoku': 'classic',
    'Nonconsecutive Sudoku': 'nonconsecutive',
    'Odd Sudoku': null,
    'Big Odd Killer Sudoku': null,
    'Star Battle 2': 'starbattle',
    Star: null,
    'TomTom 4': 'tomtom',
    'A Fillomino': null,
    'Fillomino A': 'fillomino',
    Pentominous: 'pentominous',
    'Spiral Galaxies': 'spiralgalaxies',
    Araf: 'araf',
    '': null,
    '???': null
  }
  for (const [title, genre] of Object.entries(GENRES)) {
    it(`"${title}" gives ${genre}`, () => {
      assert.equal(genreInEngine(title), genre)
    })
  }
})

function linkOf ({ title, tags }) {
  create_newboard('square', { size1: 4, size2: 4, space: [0, 0, 0, 0], sudoku: [0, 0, 0, 0] })
  pu.share_info.title = title
  pu.user_tags = tags
  return pu.maketext_solve()
}

async function tagsOnOpening (given) {
  const link = inEngine(loadEngine(), linkOf, given)
  const opened = await openLink(link.slice(link.indexOf('#')))
  return inEngine(opened, () => pu.user_tags)
}

describe('the genre step of opening a link', () => {
  it('tags an untagged puzzle from its title', async () => {
    assert.deepEqual(await tagsOnOpening({ title: 'Killer Sudoku', tags: [] }), ['classic'])
  })

  it('keeps the setter\'s own tags', async () => {
    assert.deepEqual(await tagsOnOpening({ title: 'Killer Sudoku', tags: ['thermo'] }), ['thermo'])
  })
})

describe('the timer a saved solve carries', () => {
  // The start values `saved` gives the clock, taken from a stand-in for the page's own.
  const startValues = (saved) => inEngine(loadEngine(), (given) => {
    const started = []
    globalThis.sw_timer = { stop () {}, start: (options) => started.push(options.startValues) }
    startTimer(given)
    return started[0]
  }, saved)

  it('reads four parts, which have no days, as hours to tenths', () => {
    assert.deepEqual(startValues('1:2:3:4'), { hours: 1, minutes: 2, seconds: 3, secondTenths: 4 })
  })

  it('reads five parts as days to tenths', () => {
    assert.deepEqual(startValues('1:2:3:4:5'), { days: 1, hours: 2, minutes: 3, seconds: 4, secondTenths: 5 })
  })
})
