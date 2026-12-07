// The Setter page's Load dialog (#730): a Penpa+ edit link or a puzz.link link, opened as a new Saved puzzles entry; a link that cannot be read
// shows its message and leaves the open puzzle. Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, onDeskReady, textButton } = window.uiKit

  onDeskReady(({ bar }) => {
    if (!engine.isSetterPage) {
      return
    }

    const input = el('wa-input', { label: 'Link', placeholder: 'A Penpa+ edit link or a puzz.link link', autocomplete: 'off', spellcheck: 'false' })
    const problem = el('p', { class: 'ui-load-problem', role: 'alert', hidden: '' })
    const form = el('form', { class: 'ui-load-form' }, [input, problem])
    const submit = el('wa-button', { slot: 'footer', variant: 'brand' }, ['Load'])
    const dialog = el('wa-dialog', { label: 'Load a puzzle', class: 'ui-load' }, [form, submit,
      el('wa-button', { slot: 'footer', appearance: 'plain', 'data-dialog': 'close' }, ['Close'])])

    async function load () {
      problem.hidden = true
      submit.toggleAttribute('disabled', true)
      try {
        const result = await engine.loadLink(input.value)
        if (!result.loaded) {
          problem.textContent = result.message
          problem.hidden = false
        }
      } catch (err) {
        problem.textContent = `Could not load this link: ${err.message}`
        problem.hidden = false
      } finally {
        submit.toggleAttribute('disabled', false)
      }
    }
    submit.addEventListener('click', load)
    form.addEventListener('submit', (event) => {
      event.preventDefault()
      load()
    })

    const openButton = textButton('Load', 'Open a puzzle from a Penpa+ edit link or a puzz.link link, as a new saved puzzle', () => {
      input.value = ''
      problem.hidden = true
      dialog.open = true
    })
    bar.append(openButton.node)
    bar.after(dialog)
  })
})()
