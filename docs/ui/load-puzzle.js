// The Setter page's Load dialog (#730): a Penpa+ edit link or a puzz.link link, opened as a new Saved puzzles entry; a link that cannot be read
// shows its message and leaves the open puzzle. Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, formDialog, onDeskReady, textButton } = window.uiKit

  onDeskReady(({ bar }) => {
    const input = el('wa-input', { label: 'Link', placeholder: 'A Penpa+ edit link or a puzz.link link', autocomplete: 'off', spellcheck: 'false' })
    const submit = el('wa-button', { slot: 'footer', variant: 'brand' }, ['Load'])
    const { dialog, say } = formDialog({ label: 'Load a puzzle', className: 'ui-load', fields: [input], buttons: [submit], submit: load })

    async function load () {
      say(null)
      submit.toggleAttribute('disabled', true)
      try {
        const result = await engine.loadLink(input.value)
        if (!result.loaded) {
          say(result.message)
        }
      } catch (err) {
        say(`Could not load this link: ${err.message}`)
      } finally {
        submit.toggleAttribute('disabled', false)
      }
    }
    submit.addEventListener('click', load)

    const openButton = textButton('Load', 'Open a puzzle from a Penpa+ edit link or a puzz.link link, as a new saved puzzle', () => {
      input.value = ''
      say(null)
      dialog.open = true
    })
    bar.append(openButton.node)
    bar.after(dialog)
  })
})()
