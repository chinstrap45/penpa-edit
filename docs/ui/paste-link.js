// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, setDark } = window.uiKit
  const EXAMPLE_LINK = 'https://chinstrap45.github.io/penpa-edit/solve.html?m=solve&p=…'
  function show (linkFailed) {
    const input = el('wa-input', { id: 'paste-link-input', label: 'Penpa+ link', placeholder: EXAMPLE_LINK, autocomplete: 'off', spellcheck: 'false' })
    const error = el('p', { class: 'ui-paste-error', role: 'alert', hidden: '' }, [
      'That is not a Penpa+ link with its puzzle after the ? or the #. Paste the whole link, such as one ending in ?m=solve&p=… or #m=solve&p=…'
    ])
    const form = el('form', { class: 'ui-paste' }, [
      el('h1', {}, [linkFailed ? 'This link didn’t open' : 'Penpa (chinstrap45 fork) solve page']),
      el('p', { class: 'ui-paste-note' }, [linkFailed
        ? 'Part of it is missing or damaged. Copy the whole link again and paste it here.'
        : 'Paste a Penpa+ link to solve its puzzle here.']),
      input,
      el('wa-button', { type: 'submit', variant: 'brand', class: 'ui-paste-open' }, ['Open']),
      error
    ])
    form.addEventListener('submit', (event) => {
      event.preventDefault()
      const data = window.penpaLink.puzzleDataOfLink(input.value)
      error.hidden = data !== null
      if (data !== null) {
        // A broken query would be read before the new `#` data, so the query goes.
        history.pushState(null, '', location.pathname + data)
        location.reload()
      }
    })
    const page = el('div', { class: 'ui-paste-page' }, [form])
    const paint = () => setDark(page, engine.getShownTheme() === 'dark')
    paint()
    engine.on('systemTheme', paint)
    engine.ignoreChangesIn(page)
    document.body.append(page)
    // Web Awesome upgrades the box after this script runs; the focus waits for it.
    customElements.whenDefined('wa-input').then(() => input.focus())
  }

  if (!engine.hasPuzzle) {
    show(false)
  } else {
    // engine_bridge.js has already logged the error.
    engine.ready.catch(() => show(true))
  }
})()
