// penpaLink: which part of a shared link holds the puzzle, the Penpa+ mark, and the origins a pasted link may come from.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readPenpaLink } from '../live/penpa-link.mjs'

const link = readPenpaLink()

const LINKS = {
  'a query with `p=`': '?m=solve&p=abc',
  'a query with `p=` and `#` data': '?m=solve&p=abc#m=edit',
  'only `#` data': '#m=solve&p=abc',
  'a query without `p=` and solve `#` data': '?fbclid=1#m=solve&p=abc',
  'a query whose parameter only ends in `p`': '?xp=1#m=solve&p=abc'
}

describe('the Penpa+ mark', () => {
  for (const [name, data] of Object.entries(LINKS)) {
    it(`is found where it was put, and taken off again, on ${name}`, () => {
      assert.equal(link.isSolveLink(data), true, 'the link reads as the solve it holds')
      assert.equal(link.isMarked(data), false)
      const withMark = link.withMark(data)
      assert.equal(link.isMarked(withMark), true, withMark)
      assert.equal(link.withoutMark(withMark), data)
    })
  }

  it('goes in the query when the query holds `p=`, and in the `#` data otherwise', () => {
    assert.equal(link.withMark('?m=solve&p=abc#m=edit'), `?m=solve&p=abc&${link.MARK}#m=edit`)
    assert.equal(link.withMark('?fbclid=1#m=solve&p=abc'), `?fbclid=1#m=solve&p=abc&${link.MARK}`)
  })

  it('is read from the query, and not from the `#` data the query shadows', () => {
    assert.equal(link.isMarked(`?p=abc&${link.MARK}#m=edit`), true)
    assert.equal(link.isMarked(`?p=abc#m=edit&${link.MARK}`), false)
    assert.equal(link.isMarked(`?fbclid=1#p=abc&${link.MARK}`), true)
    assert.equal(link.isMarked(`?fbclid=1&${link.MARK}#p=abc`), false)
  })

  it('leaves a link with no parameters unmarked', () => {
    for (const data of ['?fbclid=1', '?fbclid=1#', '']) {
      assert.equal(link.withMark(data), data)
    }
  })
})

describe('reading a parameter', () => {
  it('takes the query when it holds `p=`, else the `#` data, and ignores `?fbclid=`', () => {
    assert.equal(link.param('?fbclid=1#p=abc', 'p'), 'abc')
    assert.equal(link.param('?p=abc#p=def', 'p'), 'abc')
    assert.equal(link.param('?fbclid=1', 'p'), undefined)
    assert.equal(link.param('?xp=1#p=abc', 'p'), 'abc')
  })

  it('keeps a `+` and an `=` in the data as written', () => {
    assert.equal(link.param('#m=solve&p=a+b=c', 'p'), 'a+b=c')
    assert.equal(link.param('?p=a+b&m=solve', 'p'), 'a+b')
  })
})

describe('a pasted link', () => {
  const data = '?m=solve&p=a+b'
  for (const origin of ['https://swaroopg92.github.io', 'https://chinstrap45.github.io', 'https://caneff.github.io', 'https://zwegner.github.io']) {
    it(`from ${origin} gives its puzzle data as \`#\` data`, () => {
      assert.equal(link.puzzleDataOfLink(`${origin}/penpa-edit/solve.html${data}`), '#m=solve&p=a+b')
    })
  }

  it('reads the `#` data when the query has no `p=`, and ignores `?fbclid=`', () => {
    assert.equal(link.puzzleDataOfLink(' https://chinstrap45.github.io/penpa-edit/?fbclid=1#m=solve&p=abc '), '#m=solve&p=abc')
  })

  it('is null for another origin, another path, no `p=` or no link at all', () => {
    assert.equal(link.puzzleDataOfLink('https://example.com/penpa-edit/?p=abc'), null)
    assert.equal(link.puzzleDataOfLink('https://chinstrap45.github.io/other/?p=abc'), null)
    assert.equal(link.puzzleDataOfLink('https://zwegner.github.io/other/?p=abc'), null)
    assert.equal(link.puzzleDataOfLink('https://chinstrap45.github.io/penpa-edit/?fbclid=1'), null)
    assert.equal(link.puzzleDataOfLink('not a link'), null)
  })
})
