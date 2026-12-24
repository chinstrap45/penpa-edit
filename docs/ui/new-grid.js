// The Setter page's New grid dialog (#728): a grid type and its fields, read from `engine.listGridTypes()` so a type the engine adds needs no change
// here, made as a new Saved puzzles entry. A refused value shows its message and leaves the open puzzle. Reaches Penpa+ only through `engine`
// (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, formDialog, onDeskReady, takeOpenAfterReload, textButton } = window.uiKit

  onDeskReady(({ bar }) => {
    const types = engine.listGridTypes()
    const typeSelect = el('wa-select', { label: 'Grid type', value: types[0].type }, types.map(({ type, label }) => el('wa-option', { value: type }, [label])))
    const fieldBox = el('div', { class: 'ui-new-grid-fields' })
    const submit = el('wa-button', { slot: 'footer', variant: 'brand' }, ['Create'])
    const { dialog, say } = formDialog({ label: 'New grid', className: 'ui-new-grid', fields: [typeSelect, fieldBox], buttons: [submit], submit: create })

    // The type shown and each field's control with how to read it; a wa-select has no value until it is upgraded, so the type is kept here.
    let shown = types[0].type
    let controls = []

    function control (field) {
      if (field.kind === 'number') {
        const node = el('wa-input', { label: field.label, type: 'number', min: String(field.min), max: String(field.max), step: String(field.step ?? 1), value: String(field.value) })
        return { key: field.key, node, read: () => (node.value === '' ? NaN : Number(node.value)) }
      }
      if (field.kind === 'choice') {
        const node = el('wa-select', { label: field.label, value: String(field.value) },
          field.options.map(([value, label]) => el('wa-option', { value: String(value) }, [label])))
        const typed = (text) => field.options.find(([value]) => String(value) === text)[0]
        return { key: field.key, node, read: () => typed(node.value) }
      }
      const node = el('wa-switch', {}, [field.label])
      node.checked = field.value
      return { key: field.key, node, read: () => node.checked }
    }

    function showFields () {
      const { fields } = types.find(({ type }) => type === shown)
      controls = fields.map(control)
      fieldBox.replaceChildren(...controls.map(({ node }) => node))
      say(null)
    }
    typeSelect.addEventListener('change', () => {
      shown = typeSelect.value
      showFields()
    })
    showFields()

    async function create () {
      say(null)
      submit.toggleAttribute('disabled', true)
      try {
        const result = await engine.newGrid(shown, Object.fromEntries(controls.map(({ key, read }) => [key, read()])))
        if (!result.created) {
          say(result.message)
        }
      } catch (err) {
        say(`Could not make this grid: ${err.message}`)
      } finally {
        submit.toggleAttribute('disabled', false)
      }
    }
    submit.addEventListener('click', create)

    const openButton = textButton('New grid', 'Start a new puzzle on a grid of your choice, as a new saved puzzle', () => {
      showFields()
      dialog.open = true
    })
    bar.append(openButton.node)
    bar.after(dialog)
    if (takeOpenAfterReload('new-grid')) {
      dialog.open = true
    }
  })
})()
