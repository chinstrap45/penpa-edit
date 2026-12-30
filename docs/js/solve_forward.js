// caneff: the one reader of a Penpa+ link. The solve page's Penpa+ button marks its link with MARK so the Redirect script on upstream's site skips it.
// forwardSolveLink (index.html) and forwardPhone (solve.html and edit.html) run before anything else loads, so a forwarded page never paints.
// live/build-solve.mjs puts this file inline in the built pages: rebuild it after a change here.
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
  // Penpa+ opens a link with no `m` in Edit mode too (loadver1 in general.js). A solve's Clone says m=edit, but Penpa+ opens it as a
  // solve (`l=solvedup`, load() in general.js).
  const isEditLink = (data) => param(data, 'p') !== undefined && [undefined, 'edit'].includes(param(data, 'm')) && param(data, 'l') !== 'solvedup'

  // By load()'s own test in general.js. The fork has no replay player, and upstream's site has one.
  const isReplayLink = (data) => Boolean(param(data, 'r')) && !param(data, 'r').includes('penpaerror')
  const isSolveLink = (data) => param(data, 'p') !== undefined && !isEditLink(data) && !isReplayLink(data)

  // The page of ours a link opens on: edit.html for an edit link, solve.html for any other (none: its Paste page). Each page is named in a template with the data: live/run-live.mjs reads a quoted file name as a file the page loads.
  const addressOfLink = (data) => isEditLink(data) ? `edit.html${data}` : `solve.html${data}`

  function withMark (data) {
    // A link with no parameters has no puzzle to mark: it goes to upstream's front page as it is.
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

  // The query that keeps the phone page's box for a link up where it would open the last puzzle.
  const PHONE_HOME = '?home'

  const upstreamAddress = (data) => UPSTREAM_URL + withMark(data)

  function originOf (data) {
    const match = /^(\d+),(\d+)$/.exec(param(data, ORIGIN_KEY) ?? '')
    return match === null ? null : { row: Number(match[1]), col: Number(match[2]) }
  }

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

  // Opens a link's `#` data in this tab by loading a page, never by pushing the address first: where the leave is refused at the browser's
  // prompt, the address still names the open puzzle. The query goes, since a broken one would be read before the data. An address that differs
  // only after the `#` would load nothing, so there the new one takes an empty query, which the loaded page drops. Data with a query of its
  // own needs none.
  function openHere (data) {
    location.assign(location.pathname + (location.search === '' && !data.startsWith('?') ? '?' : '') + data)
  }

  return { openHere, MARK, PHONE_HOME, param, isMarked, isEditLink, isSolveLink, addressOfLink, withMark, upstreamAddress, withoutMark, originOf, withOrigin, puzzleDataOfLink }
})()

// The empty query `openHere` leaves. A real query that ends in `?` is a link's, and stays. live/penpa-link.mjs runs this file with no location.
if (window.location?.search === '' && location.href.split('#')[0].endsWith('?')) {
  history.replaceState(null, '', location.pathname + location.hash)
}

const isTouchFirst = () => matchMedia('(pointer: coarse)').matches

// The phones the phone page is open to: a tablet's user agent has no `Mobile`. For iPhones, make it /Android.*Mobile|iPhone/ on Chris's word (#1143).
const PHONE_PAGE_AGENT = /Android.*Mobile/

// The phone page's address for `data`, or null where it is not the page for it. Data with no puzzle stays behind: the page would read any `#`
// data as a broken link. The phone page makes no puzzles, so edit.html, which Pages serves as `edit` too, has no front page there.
function phonePageAddress (data) {
  const { isMarked, isSolveLink, param, PHONE_HOME } = window.penpaLink
  if (!PHONE_PAGE_AGENT.test(navigator.userAgent) || isMarked(data)) {
    return null
  }
  if (param(data, 'p') === undefined) {
    return /\/edit(\.html)?$/.test(location.pathname) ? null : `phone.html${PHONE_HOME}`
  }
  return isSolveLink(data) ? `phone.html${data}` : null
}

// The desktop pages are not made for a touch-first screen (a phone or tablet, not a narrow desktop window). By location.replace, so Back does
// not return here. The Review page frames solve.html and edit.html, so a framed page stays.
// eslint-disable-next-line no-unused-vars -- a global the page's scripts call
function forwardPhone () {
  if (location.protocol === 'file:' || window.self !== window.top || !isTouchFirst()) {
    return
  }
  const data = location.search + location.hash
  location.replace(phonePageAddress(data) ?? window.penpaLink.upstreamAddress(data))
}

// index.html is no page of the fork's: a link carrying the Penpa+ button's mark goes to upstream's page, any other to edit.html
// or solve.html, by location.replace so Back does not return here. A phone goes on from there (forwardPhone).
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
