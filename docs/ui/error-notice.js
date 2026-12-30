// Says when the page's own code fails after it has opened, with details to copy into a report. Nothing is sent anywhere, and the
// details hold no puzzle: a setter's draft is private.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el } = window.uiKit

  // The page's scripts lie beside it or under it; an extension's or a userscript's do not, but for `INJECTED`.
  const OWN = new URL('./', location.href).href
  const THIS_FILE = '/ui/error-notice.js'
  const ADDRESS = /(?:\b[a-z][a-z0-9+.-]*:\/\/|\b(?:blob|data):)\S+/i
  // A stack's lines that name a place, in Chromium's form or in Firefox's and Safari's; Firefox's place can hold spaces (`> eval`).
  const FRAME = /^\s*at |@\S.*:\d+:\d+$/
  // Firefox names inline script that a script put in the page `<the page's address> line N > injectedScript`. The page puts none in
  // itself; an extension or a userscript does.
  const INJECTED = '> injectedScript'
  // A link's data with no address round it is one unbroken run.
  const LONG_RUN = /[A-Za-z0-9+/=_%-]{40,}/g
  const MESSAGE_MAX = 500
  const SAYS = 'Something went wrong. You may need to reload the page.'

  const seen = new Set()
  let latest = null
  let place = null
  let notice = null

  // Cuts each address or query before `?` and `#`, keeping a stack line's `:line:column`.
  const cutAddresses = (text) => text.replace(/\S+/g, (word) => /:\/\/|=|\.html/.test(word)
    ? word.replace(/[?#].*?(?=(?::\d+){1,2}\)?$|\)?$)/, '')
    : word)

  function puzzleWords () {
    if (!window.engine?.hasPuzzle) {
      return []
    }
    const { title, author, rules } = window.engine.getInfo()
    return [title, author, ...String(rules ?? '').split('\n')].map((word) => String(word ?? '').trim()).filter(Boolean)
  }

  // Whole words only, so that a short title does not eat the letters of the message.
  const cutWord = (text, word) => text.replace(new RegExp(`(?<![\\p{L}\\p{N}])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'gu'), '…')

  // A message can quote what it failed on: a parser its input, our own code the puzzle's words.
  function withoutPuzzle (message) {
    let words
    try {
      words = puzzleWords()
    } catch (err) {
      console.warn('the puzzle could not be read, so the error message is left out of the details:', err)
      return '(message left out: the puzzle could not be read to take its words out of it)'
    }
    return words.reduce(cutWord, cutAddresses(message))
      .replace(/"[\s\S]*"/g, '"…"')
      .replace(LONG_RUN, '…')
      .slice(0, MESSAGE_MAX)
  }

  function toolInUse () {
    try {
      const { mode, submode } = window.engine.getTool()
      return `${mode} ${submode ?? ''}`.trim()
    } catch (err) {
      return `unreadable (${err.message})`
    }
  }

  const report = () => [
    withoutPuzzle(latest.message),
    ...latest.frames.map(cutAddresses),
    `Page: ${location.href.split(/[?#]/)[0]} (${window.devStorage.isDev ? 'dev' : 'prod'})`,
    `Version: ${window.ver}`,
    `Browser: ${navigator.userAgent}`,
    `Tool: ${toolInUse()}`
  ].join('\n')

  function button (text, onClick) {
    const node = el('button', { type: 'button', class: 'ui-error-btn' }, [text])
    node.addEventListener('click', onClick)
    return node
  }

  function build () {
    const copy = button('Copy details', async () => {
      const text = report()
      try {
        await navigator.clipboard.writeText(text)
        copy.textContent = 'Copied'
      } catch (err) {
        console.warn('the error details could not be copied:', err)
        field.value = text
        field.hidden = false
      }
    })
    const field = el('textarea', { class: 'ui-error-details', 'aria-label': 'Error details', readonly: '', rows: '4', hidden: '' })
    const node = el('div', { class: 'ui-error-notice', role: 'alert', hidden: '' }, [
      el('span', {}, [SAYS]), copy, button('Dismiss', () => { node.hidden = true }), field])
    // A press would take the focus from the board, or from a box being typed in; the details are there to be selected.
    node.addEventListener('mousedown', (e) => { if (e.target !== field) e.preventDefault() })
    return {
      node,
      renew () {
        copy.textContent = 'Copy details'
        field.hidden = true
        node.hidden = false
      }
    }
  }

  function show () {
    if (place === null || latest === null) {
      return
    }
    if (notice === null) {
      const built = build()
      place(built.node)
      notice = built
    }
    notice.renew()
  }

  // `file` is the script an `ErrorEvent` names; a rejection names none, so its stack tells.
  function failed (thrown, said, file, isRejection) {
    const stack = typeof thrown?.stack === 'string' ? thrown.stack : ''
    // Chromium's stack opens with the message, whose lines are no frames.
    const frames = (thrown?.message ? stack.replace(thrown.message, '') : stack).split('\n').filter((line) => FRAME.test(line))
    const from = file || frames.find((line) => ADDRESS.test(line))
    const source = from?.match(ADDRESS)?.[0]
    // A rejection with no stack cannot be told apart, and is taken for the page's: an extension's own world is not heard here.
    const isOurs = source ? source.startsWith(OWN) && !source.includes(THIS_FILE) && !from.includes(INJECTED) : isRejection
    let message = said
    if (typeof thrown?.message === 'string') {
      message = `${thrown.name}: ${thrown.message}`
    } else if (isRejection) {
      // An object is named and not written out: it can hold the puzzle.
      message = typeof thrown === 'string' ? thrown : Object.prototype.toString.call(thrown)
    }
    if (!isOurs || message.includes('ResizeObserver loop')) {
      return
    }
    const key = `${message}\n${frames[0] ?? file}`
    if (seen.has(key)) {
      return
    }
    seen.add(key)
    latest = { message, frames }
    show()
  }

  // A throw in here would be one more error to hear, so it is logged and goes no further.
  function guarded (hear) {
    return (event) => {
      try {
        hear(event)
      } catch (err) {
        console.warn('the error notice failed:', err)
      }
    }
  }

  window.addEventListener('error', guarded(({ error, message, filename }) => failed(error, message, filename, false)))
  window.addEventListener('unhandledrejection', guarded(({ reason }) => failed(reason, '', '', true)))

  // Each page says where the notice goes, once it has a place for it; an error from before shows then.
  window.errorNotice = {
    mount (put) {
      place = put
      guarded(show)()
    }
  }
})()
