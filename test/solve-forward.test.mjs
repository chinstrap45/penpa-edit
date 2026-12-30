import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import vm from 'node:vm'
import { readPenpaLink } from '../live/penpa-link.mjs'
import { USER_AGENTS } from '../live/user-agents.mjs'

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

describe('the address a link opens on', () => {
  it('is edit.html for one with m=edit, in either form, or with no `m`, which Penpa+ opens in Edit mode', () => {
    for (const data of ['#m=edit&p=abc', '?m=edit&p=abc', '#p=abc', '?p=abc#m=solve']) {
      assert.equal(link.isEditLink(data), true, data)
      assert.equal(link.addressOfLink(data), `edit.html${data}`, data)
    }
  })

  it('reads no edit link in a solve, a solve\'s Clone, or data with no puzzle', () => {
    for (const data of ['#m=solve&p=abc', '#m=edit&p=abc&l=solvedup', '?fbclid=1', '', '#m=edit']) {
      assert.equal(link.isEditLink(data), false, data)
    }
  })

  it('goes to edit.html, and every other link to solve.html: a solve, a solve\'s Clone, or none (the Paste page)', () => {
    for (const data of ['#m=solve&p=abc', '?m=solve&p=abc', '#m=edit&p=abc&l=solvedup', '?fbclid=1', '']) {
      assert.equal(link.addressOfLink(data), `solve.html${data}`, data)
    }
  })
})

// engine_bridge_links.js tells a puzz.link link from a Penpa+ link with its own copy of the test Penpa+'s Load URL makes (import_url in
// general.js): a change to either alone fails here.
describe('the Setter page\'s puzz.link test', () => {
  const source = (file) => readFileSync(new URL(`../docs/js/${file}`, import.meta.url), 'utf8')

  it('is the one import_url uses', () => {
    const ours = source('engine_bridge_links.js').match(/const PUZZLINK_URL = \/(.+)\/\n/)
    const penpas = source('general.js').match(/} else if \(urlstring\.match\(\/(.+)\/\)\) \{/)
    assert.notEqual(ours, null, 'PUZZLINK_URL is in engine_bridge_links.js')
    assert.notEqual(penpas, null, 'import_url\'s test is in general.js')
    assert.equal(ours[1], penpas[1])
  })
})

describe('the link origin, `o` (#828)', () => {
  // penpaLink runs in a vm context, so its objects are copied into this one's before they are compared.
  const originOf = (data) => ({ ...link.originOf(data) })

  it('is read from the part that holds the parameters', () => {
    assert.deepEqual(originOf('#m=solve&p=abc&o=2,13'), { row: 2, col: 13 })
    assert.deepEqual(originOf('?m=solve&p=abc&o=0,0#m=edit&o=5,5'), { row: 0, col: 0 })
  })

  it('is none for a missing or malformed value', () => {
    for (const value of ['', '&o=garbage', '&o=1', '&o=1,', '&o=-1,0', '&o=1.5,2', '&o=1,2,3', '&o', '&o=1e1,2']) {
      assert.equal(link.originOf(`#m=solve&p=abc${value}`), null, value)
    }
  })

  it('is written where it is read, on a full address, and leaves a link with no origin as it was', () => {
    const origin = { row: 2, col: 3 }
    assert.equal(link.withOrigin('https://x.test/solve.html#m=solve&p=abc', origin), 'https://x.test/solve.html#m=solve&p=abc&o=2,3')
    assert.equal(link.withOrigin('https://x.test/solve.html?p=abc#m=edit', origin), 'https://x.test/solve.html?p=abc&o=2,3#m=edit')
    assert.equal(link.withOrigin('https://x.test/solve.html#m=solve&p=abc', null), 'https://x.test/solve.html#m=solve&p=abc')
    assert.equal(link.withOrigin('https://x.test/solve.html#m=solve&p=abc', undefined), 'https://x.test/solve.html#m=solve&p=abc')
  })

  it('leaves an address with no parameters unchanged', () => {
    const origin = { row: 2, col: 3 }
    for (const address of ['https://x.test/solve.html', 'https://x.test/solve.html?fbclid=1', 'https://x.test/solve.html#']) {
      assert.equal(link.withOrigin(address, origin), address, address)
    }
  })

  it('replaces any `o` already in the parameter part, leaving the other part alone', () => {
    const origin = { row: 2, col: 3 }
    assert.equal(link.withOrigin('https://x.test/solve.html#m=solve&p=abc&o=1,1', origin), 'https://x.test/solve.html#m=solve&p=abc&o=2,3')
    assert.equal(link.withOrigin('https://x.test/solve.html#o=1,1&m=solve&p=abc', origin), 'https://x.test/solve.html#m=solve&p=abc&o=2,3')
    const query = link.withOrigin('https://x.test/solve.html?m=solve&p=abc&o=1,1#m=edit&o=5,5', origin)
    assert.equal(query, 'https://x.test/solve.html?m=solve&p=abc&o=2,3#m=edit&o=5,5')
    assert.deepEqual(originOf(query.slice(query.indexOf('?'))), origin)
    const hash = link.withOrigin('https://x.test/solve.html?fbclid=1&o=9,9#m=solve&p=abc&o=1,1', origin)
    assert.equal(hash, 'https://x.test/solve.html?fbclid=1&o=9,9#m=solve&p=abc&o=2,3')
    assert.deepEqual(originOf(hash.slice(hash.indexOf('?'))), origin)
  })
})

const script = readFileSync(new URL('../docs/js/solve_forward.js', import.meta.url), 'utf8')

describe('where a page sends a touch-first screen', () => {
  const UPSTREAM = 'https://swaroopg92.github.io/penpa-edit/'
  const SOLVE = '#m=solve&p=abc'
  // The address `forwardPhone` leaves for, or undefined where the page stays.
  function leavesFor (data, userAgent, { isTouchFirst = true, page = 'solve.html' } = {}) {
    const { protocol, href, pathname, search, hash } = new URL(`https://x.test/penpa-edit/${page}${data}`)
    let address
    const location = { protocol, href, pathname, search, hash, replace: (to) => { address = to } }
    const window = { location }
    window.self = window.top = window
    vm.runInNewContext(`${script}\nforwardPhone()`, { URL, location, window, navigator: { userAgent }, matchMedia: () => ({ matches: isTouchFirst }) })
    return address
  }

  for (const name of ['androidPhone', 'androidFirefoxPhone']) {
    it(`is the phone page for a solve link on ${name}`, () => {
      for (const data of [SOLVE, '?m=solve&p=a+b', '?fbclid=1#m=solve&p=abc', '#m=edit&p=abc&l=solvedup', `${SOLVE}&r=`, `${SOLVE}&q=1&r=penpaerror-replayisblank`]) {
        assert.equal(leavesFor(data, USER_AGENTS[name]), `phone.html${data}`)
      }
    })
  }

  for (const name of ['androidTablet', 'androidFirefoxTablet', 'androidDesktopSite', 'iPhone', 'iPad']) {
    it(`is upstream's site for a solve link on ${name}`, () => {
      assert.equal(leavesFor(SOLVE, USER_AGENTS[name]), `${UPSTREAM}${SOLVE}&${link.MARK}`)
    })
  }

  const NO_PUZZLE = ['', '?fbclid=1', '#m=solve', '#section']

  it('is upstream\'s site on an Android phone for an edit link, a replay link and a marked link', () => {
    for (const data of ['#m=edit&p=abc', '#p=abc', `${SOLVE}&q=1&r=xyz`, `${SOLVE}&${link.MARK}`, `#${link.MARK}`]) {
      assert.equal(leavesFor(data, USER_AGENTS.androidPhone), UPSTREAM + link.withMark(data), data)
    }
  })

  it('is the phone front page on an Android phone for an address with no puzzle, whose data stays behind', () => {
    for (const data of NO_PUZZLE) {
      assert.equal(leavesFor(data, USER_AGENTS.androidPhone), 'phone.html?home', data)
    }
  })

  it('is upstream\'s site with no puzzle on any other touch-first screen, and from the Setter page', () => {
    for (const data of NO_PUZZLE) {
      for (const name of ['androidTablet', 'iPhone', 'iPad']) {
        assert.equal(leavesFor(data, USER_AGENTS[name]), UPSTREAM + link.withMark(data), `${name}, ${data}`)
      }
      for (const page of ['edit.html', 'edit']) {
        assert.equal(leavesFor(data, USER_AGENTS.androidPhone, { page }), UPSTREAM + link.withMark(data), `${page}, ${data}`)
      }
    }
  })

  it('is nowhere on a phone used with a mouse', () => {
    assert.equal(leavesFor(SOLVE, USER_AGENTS.androidPhone, { isTouchFirst: false }), undefined)
  })
})

describe('the empty query `openHere` leaves (#1205)', () => {
  const PATH = '/penpa-edit/solve.html'
  // The addresses the script replaces its own with, as it loads at `rest` after the path.
  function replacedOnLoad (rest) {
    const url = new URL(`https://x.test${PATH}${rest}`)
    const location = { href: url.href, search: url.search, pathname: url.pathname, hash: url.hash }
    const replaced = []
    vm.runInNewContext(script, { URL, location, window: { location }, history: { replaceState: (state, title, address) => replaced.push(address) } })
    return replaced
  }

  it('is dropped', () => {
    assert.deepEqual(replacedOnLoad('?#m=solve&p=abc'), [`${PATH}#m=solve&p=abc`])
  })

  it('is not a query that ends in `?`, which stays with its puzzle', () => {
    for (const rest of ['?m=solve&p=abc?', '?m=solve&p=abc&utm=x?', '??', '?m=solve&p=abc?#m=edit']) {
      assert.deepEqual(replacedOnLoad(rest), [], rest)
    }
  })
})
