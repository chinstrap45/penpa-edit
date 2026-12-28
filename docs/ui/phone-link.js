// Opens another puzzle on the phone page from a pasted link, which is read before the open puzzle is left.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el } = window.uiKit
  const { NOT_SAVED_QUESTION } = window.puzzleActions
  const { phoneSheet } = window

  const TITLE = 'Open a puzzle link'

  // The engine sends an edit link on to the Setter page's address.
  function goTo (data) {
    phoneSheet.closeAll()
    window.phoneBack.leave(() => {
      // A broken query would be read before the new `#` data, so the query goes.
      history.pushState(null, '', location.pathname + data)
      location.reload()
    })
  }

  // The save finishes before the page is left, since one made on unload alone can lose the race.
  async function isProgressSaved () {
    try {
      return await engine.saveProgress()
    } catch (error) {
      console.warn('the progress could not be saved before another puzzle opens:', error)
      return false
    }
  }

  // `leave(data)` opens the puzzle a link that could be read holds.
  function createForm (leave = goTo) {
    const field = el('input', { type: 'text', class: 'ph-field', 'aria-label': 'Puzzle link', placeholder: 'https://…', inputmode: 'url', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'go' })
    const submit = el('button', { type: 'submit', class: 'ph-text', disabled: '' }, ['Open'])
    const problem = el('p', { class: 'ph-link-problem', role: 'alert' })
    field.addEventListener('input', () => {
      problem.textContent = ''
      submit.disabled = field.value.trim() === ''
    })
    const form = el('form', { class: 'ph-link' }, [
      el('div', { class: 'ph-link-line' }, [field, submit]),
      problem,
      el('p', { class: 'ph-link-note' }, ['Takes Penpa+, puzz.link, pzv.jp and pzprxs links.'])
    ])
    form.addEventListener('submit', (e) => {
      e.preventDefault()
      const text = field.value.trim()
      if (text === '') {
        return
      }
      let read
      try {
        read = engine.readLink(text)
      } catch (error) {
        console.warn('the link could not be read:', error)
        read = { message: 'This link could not be opened.' }
      }
      if (read.data === undefined) {
        problem.textContent = read.message
        return
      }
      leave(read.data)
    })
    engine.ignoreChangesIn(form)
    return form
  }

  async function leaveOpenPuzzle (data) {
    if (await isProgressSaved()) {
      goTo(data)
      return
    }
    phoneSheet.ask({
      ...NOT_SAVED_QUESTION,
      text: 'Saving in this browser is off or did not work, so what you entered on this puzzle is lost when another one opens.',
      onConfirm: () => goTo(data)
    })
  }

  const open = () => phoneSheet.open(TITLE, [createForm(leaveOpenPuzzle)])

  window.phoneLink = { TITLE, createForm, open }
})()
