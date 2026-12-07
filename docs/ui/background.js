// The Setter page's Background dialog (#732): an image to trace from, with the values of Penpa+'s Edit Background. Apply closes it, so the board
// shows the result; a value the engine refuses or an image that does not load keeps it open with the message.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, onDeskReady, textButton } = window.uiKit

  // The keys of `engine.getBackground()`'s numbers. A blank field is null, which the engine takes for the image's own width or height.
  const NUMBERS = [
    ['x', 'From the left'],
    ['y', 'From the top'],
    ['width', 'Width', 'The image\'s own'],
    ['height', 'Height', 'The image\'s own'],
    ['opacity', 'Opacity (%)'],
    ['threshold', 'White above (0 to 255)']
  ]
  const SWITCHES = [
    ['foreground', 'Draw in front of the grid'],
    ['maskWhite', 'Remove the white from the image']
  ]

  onDeskReady(({ bar }) => {
    if (!engine.isSetterPage) {
      return
    }

    const url = el('wa-input', { label: 'Image address', placeholder: 'https://…', autocomplete: 'off', spellcheck: 'false' })
    const numbers = NUMBERS.map(([key, label, placeholder]) => ({ key, node: el('wa-input', { label, type: 'number', placeholder }) }))
    const switches = SWITCHES.map(([key, label]) => ({ key, node: el('wa-switch', {}, [label]) }))
    const problem = el('p', { class: 'ui-load-problem', role: 'alert', hidden: '' })
    const form = el('form', { class: 'ui-load-form' }, [url,
      el('div', { class: 'ui-background-numbers' }, numbers.map(({ node }) => node)), ...switches.map(({ node }) => node), problem])
    const submit = el('wa-button', { slot: 'footer', variant: 'brand' }, ['Apply'])
    const remove = el('wa-button', { slot: 'footer', appearance: 'filled', variant: 'neutral' }, ['Remove image'])
    const dialog = el('wa-dialog', { label: 'Background image', class: 'ui-background' }, [form, submit, remove,
      el('wa-button', { slot: 'footer', appearance: 'plain', 'data-dialog': 'close' }, ['Close'])])
    engine.ignoreChangesIn(dialog)

    // The newest call's number: an image still loading must not close or mark a dialog a later press has moved on from.
    let latest = 0

    function show () {
      const values = engine.getBackground()
      url.value = values.url
      numbers.forEach(({ key, node }) => { node.value = values[key] === null ? '' : String(values[key]) })
      switches.forEach(({ key, node }) => { node.checked = values[key] })
      problem.hidden = true
    }

    async function set (values) {
      const call = ++latest
      problem.hidden = true
      let message
      try {
        const result = await engine.setBackground(values)
        message = result.shown ? null : result.message
      } catch (err) {
        message = `Could not set the background: ${err.message}`
      }
      if (call !== latest) {
        return
      }
      if (message === null) {
        dialog.open = false
        return
      }
      problem.textContent = message
      problem.hidden = false
    }

    const typed = () => ({
      url: url.value.trim(),
      ...Object.fromEntries(numbers.map(({ key, node }) => [key, node.value === '' ? null : Number(node.value)])),
      ...Object.fromEntries(switches.map(({ key, node }) => [key, node.checked]))
    })
    submit.addEventListener('click', () => set(typed()))
    form.addEventListener('submit', (event) => {
      event.preventDefault()
      set(typed())
    })
    remove.addEventListener('click', () => set({ url: '' }))

    bar.append(textButton('Background', 'Put an image behind the grid to trace from', () => {
      latest++
      show()
      dialog.open = true
    }).node)
    bar.after(dialog)
  })
})()
