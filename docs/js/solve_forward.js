// caneff: the one reader of a Penpa+ link. The solve page's Penpa+ button marks its link with MARK so the Redirect script on upstream's site skips it.
// forwardSolveLink (index.html) and forwardPhone (the built pages) run before anything else loads, so a forwarded page never paints.
// live/build-solve.mjs puts this file inline in solve.html: rebuild it after a change here.
window.penpaLink = (() => {
  const MARK_KEY = 'ui'
  const MARK_VALUE = 'penpa'
  const MARK = `${MARK_KEY}=${MARK_VALUE}`
  // The fork's own parameter: the cell the setter picked as Row 1, column 1, as `<row>,<col>`. Penpa+ reads its parameters by name and ignores it.
  const ORIGIN_KEY = 'o'
  // Upstream's address, Zach Wegner's copy of it, the fork's, and the fork's address before the move, kept so a link shared then still opens.
  const ORIGINS = ['https://swaroopg92.github.io', 'https://zwegner.github.io', 'https://chinstrap45.github.io', 'https://caneff.github.io']
  const PATH = '/penpa-edit/'
  const UPSTREAM_URL = ORIGINS[0] + PATH

  function splitAtHash (data) {
    const hash = data.indexOf('#')
    return hash === -1 ? [data, ''] : [data.slice(0, hash), data.slice(hash)]
  }

  // A query with no `p=` (?fbclid=, ?utm_source=) is no link; boot() in general.js reads the `#` data then, and so does this.
  const queryHoldsPuzzle = (query) => /(^|&)p=/.test(query.slice(1))

  // The text after the `?` or the `#` that holds the parameters. Parameters are split by hand, never by URLSearchParams,
  // which turns a `+` in the puzzle data into a space.
  function parameterText (data) {
    const [query, hashData] = splitAtHash(data)
    return (queryHoldsPuzzle(query) ? query : hashData).slice(1)
  }

  // The value of a parameter exactly as written, or undefined.
  function param (data, name) {
    for (const item of parameterText(data).split('&')) {
      const equals = item.indexOf('=')
      if ((equals === -1 ? item : item.slice(0, equals)) === name) {
        return equals === -1 ? '' : item.slice(equals + 1)
      }
    }
    return undefined
  }

  const isMarked = (data) => param(data, MARK_KEY) === MARK_VALUE
  const isSolveLink = (data) => param(data, 'm') === 'solve'
  // Penpa+ opens a link with no `m` in Edit mode too (loadver1 in general.js). A solve's Clone says m=edit, but Penpa+ opens it as a
  // solve (`l=solvedup`, load() in general.js).
  const isEditLink = (data) => param(data, 'p') !== undefined && [undefined, 'edit'].includes(param(data, 'm')) && param(data, 'l') !== 'solvedup'

  // The address of the page of ours a link opens on: edit.html for an edit link, solve.html for any other, a link with none included
  // (solve.html's Paste page). Each page is named in a template with the data: live/run-live.mjs reads a quoted file name as a file index.html loads.
  const addressOfLink = (data) => isEditLink(data) ? `edit.html${data}` : `solve.html${data}`

  function withMark (data) {
    // A link with no parameters is forwarded nowhere, so there is nothing to keep on this page.
    if (parameterText(data) === '' || isMarked(data)) {
      return data
    }
    // The mark goes where parameterText reads the parameters: the end of the query, or of the `#` data.
    const [query, hashData] = splitAtHash(data)
    if (queryHoldsPuzzle(query)) {
      return `${query}&${MARK}${hashData}`
    }
    return `${query}${hashData}&${MARK}`
  }

  // Upstream's page for the link `data` (a `?` or `#` part), marked so the Redirect script leaves it there.
  const upstreamAddress = (data) => UPSTREAM_URL + withMark(data)

  // `{ row, col }`, or null for no `o` or one that is not two whole numbers.
  function originOf (data) {
    const match = /^(\d+),(\d+)$/.exec(param(data, ORIGIN_KEY) ?? '')
    return match === null ? null : { row: Number(match[1]), col: Number(match[2]) }
  }

  // The full address `link` with `origin` in its parameter part (replacing any `o` already there), or `link` itself when there is none or no parameters.
  function withOrigin (link, origin) {
    if (!origin) {
      return link
    }
    const start = link.search(/[?#]/)
    if (start === -1 || parameterText(link.slice(start)) === '') {
      return link
    }
    const [query, hashData] = splitAtHash(link.slice(start))
    const item = `${ORIGIN_KEY}=${origin.row},${origin.col}`
    const set = (part) => part[0] + [...part.slice(1).split('&').filter((entry) => entry.split('=', 1)[0] !== ORIGIN_KEY), item].join('&')
    return link.slice(0, start) + (queryHoldsPuzzle(query) ? `${set(query)}${hashData}` : `${query}${set(hashData)}`)
  }

  function withoutMark (data) {
    return data.replace(new RegExp(`([?#&])${MARK}(&|(?=#|$))`, 'g'), (whole, before, after) => (before === '&' ? after : before))
  }

  function puzzleDataOfLink (text) {
    let url
    try {
      url = new URL(text.trim())
    } catch (error) {
      return null
    }
    if (!ORIGINS.includes(url.origin) || !url.pathname.startsWith(PATH)) {
      return null
    }
    const data = url.search + url.hash
    return param(data, 'p') === undefined ? null : '#' + parameterText(data)
  }

  return { MARK, param, isMarked, isSolveLink, isEditLink, addressOfLink, withMark, upstreamAddress, withoutMark, originOf, withOrigin, puzzleDataOfLink }
})()

const isPhoneSized = () => matchMedia('(pointer: coarse)').matches || window.innerWidth < 768

// A phone or tablet leaves for upstream's page with the link unchanged and marked, or for its front page when there is no link.
// By location.replace, so Back does not return here. A page opened over file:// stays: the tests open index.html there.
// eslint-disable-next-line no-unused-vars -- a global the page's scripts call
function forwardPhone () {
  if (location.protocol !== 'file:' && isPhoneSized()) {
    location.replace(window.penpaLink.upstreamAddress(location.search + location.hash))
  }
}

// index.html is no page of the fork's: a desktop link carrying the Penpa+ button's mark goes to upstream's page, an edit link to
// edit.html, and any other link or none to solve.html, by location.replace so Back does not return here. A phone goes on from
// solve.html or edit.html to upstream (forwardPhone), with the link unchanged.
// eslint-disable-next-line no-unused-vars -- a global the page's scripts call
function forwardSolveLink () {
  if (location.protocol === 'file:') {
    return
  }
  const data = location.search + location.hash
  if (window.penpaLink.isMarked(data)) {
    location.replace(window.penpaLink.upstreamAddress(data))
    return
  }
  location.replace(window.penpaLink.addressOfLink(data))
}
