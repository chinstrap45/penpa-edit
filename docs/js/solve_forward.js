// caneff: the one reader of a Penpa+ link. The solve page's Penpa+ button marks its link with MARK so the forward skips it.
// forwardSolveLink runs before anything else loads, so a forwarded page never paints.
window.penpaLink = (() => {
  const MARK_KEY = 'ui'
  const MARK_VALUE = 'penpa'
  const MARK = `${MARK_KEY}=${MARK_VALUE}`
  // The last two are the fork's earlier addresses, kept so a link shared then still opens.
  const ORIGINS = ['https://swaroopg92.github.io', 'https://chinstrap45.github.io', 'https://caneff.github.io']
  const PATH = '/penpa-edit/'

  // A link's data split at its first `#`: the query with its `?`, and the `#` data with its `#` (empty when there is none).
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

  function withMark (data) {
    // A link with no parameters is no solve link, so there is nothing to keep on this page.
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

  function withoutMark (data) {
    return data.replace(new RegExp(`([?#&])${MARK}(&|(?=#|$))`, 'g'), (whole, before, after) => (before === '&' ? after : before))
  }

  // The `#` data of a pasted Penpa+ link, or null when the text is no link to Penpa+ or holds no `p=`.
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

  return { MARK, param, isMarked, isSolveLink, withMark, withoutMark, puzzleDataOfLink }
})()

// location.replace, so Back does not return here.
// eslint-disable-next-line no-unused-vars -- a global the page's scripts call
function forwardSolveLink () {
  const data = location.search + location.hash
  if (!window.penpaLink.isSolveLink(data) || window.penpaLink.isMarked(data)) {
    return
  }
  if (matchMedia('(pointer: coarse)').matches || window.innerWidth < 768) {
    return
  }
  location.replace(`solve.html${data}`)
}
