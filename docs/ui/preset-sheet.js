// The phone page's sheet of pin presets: save the pins as one, load one, star it, delete a saved one.
(function () {
  'use strict'

  const { el, undoBar } = window.uiKit
  const { presetGroups, loadPreset, savePreset, deletePreset, isStarred, toggleStar } = window.presetList
  const { findTool } = window.toolGuide
  const { toolPicture } = window.toolPictures

  const STAR_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.8l1.9 4 4.3.6-3.1 3 .8 4.3L8 11.6l-3.9 2.1.8-4.3-3.1-3 4.3-.6z"/></svg>'
  const DELETE_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 4h11M6 4V2.5h4V4M4 4l.7 9.5h6.6L12 4M6.5 6.5v4.5M9.5 6.5v4.5"/></svg>'

  function iconKey (icon, attrs, onPress) {
    const button = el('button', { type: 'button', class: 'ph-icon', ...attrs })
    button.innerHTML = icon
    button.addEventListener('click', onPress)
    return button
  }

  // `offerUndo(message, label, undo)` is called after a load, which closes the sheet.
  function openPresets (pins, offerUndo) {
    const offer = undoBar()
    const list = el('div')
    const tools = engine.listTools()

    // A tool this board's grid has no use for is not loaded, so it is not shown.
    const picturesOf = ({ isPuzzleDefaults, tools: held }) => (isPuzzleDefaults ? engine.tabSet() : held).map((tool) => findTool(tools, tool)).filter(Boolean).map(toolPicture)

    function presetRow (preset) {
      const { name, note, saved, isPuzzleDefaults } = preset
      const load = el('button', { type: 'button', class: 'ph-preset' }, [name, ...(note ? [el('span', { class: 'ph-tool-more' }, [note])] : []), el('span', { class: 'ph-preset-pictures' }, picturesOf(preset))])
      load.addEventListener('click', () => {
        window.phoneSheet.close()
        loadPreset(pins, preset, (undo) => offerUndo(`Loaded “${name}”.`, `Undo load of ${name}`, undo))
      })
      const star = () => iconKey(STAR_ICON, { 'aria-label': `Favourite ${name}`, 'aria-pressed': String(isStarred(preset)) }, () => {
        toggleStar(preset)
        draw()
        // Its row is a new one, in another group.
        list.querySelector(`[aria-label="${CSS.escape(`Favourite ${name}`)}"]`).focus({ preventScroll: true })
      })
      const remove = () => iconKey(DELETE_ICON, { 'aria-label': `Delete preset ${name}` }, () => {
        const undoDelete = deletePreset(name)
        draw()
        offer.show(`Deleted “${name}”.`, `Undo delete of ${name}`, () => {
          undoDelete()
          draw()
        })
      })
      return el('div', { class: 'ph-preset-row' }, [load, ...(isPuzzleDefaults ? [] : [star()]), ...(saved ? [remove()] : [])])
    }

    function draw () {
      list.replaceChildren(...presetGroups().filter(({ presets }) => presets.length).map(({ title, presets }) =>
        el('section', { 'aria-label': title }, [el('h3', { class: 'ph-preset-heading' }, [title]), ...presets.map(presetRow)])))
    }

    const field = el('input', { type: 'text', class: 'ph-field', 'aria-label': 'Preset name', placeholder: 'Name these pins', autocomplete: 'off', enterkeyhint: 'done' })
    const save = el('button', { type: 'submit', class: 'ph-text' }, ['Save'])
    const showSavable = () => { save.disabled = pins.length === 0 || field.value.trim() === '' }
    field.addEventListener('input', showSavable)
    const form = el('form', { class: 'ph-preset-save' }, [field, save])
    form.addEventListener('submit', (e) => {
      e.preventDefault()
      const name = field.value.trim()
      const undoReplace = savePreset(name, pins.snapshot())
      const undoSave = undoReplace ?? (() => deletePreset(name))
      field.value = ''
      field.blur()
      showSavable()
      draw()
      offer.show(`${undoReplace ? 'Replaced' : 'Saved'} “${name}”.`, `Undo save of ${name}`, () => {
        undoSave()
        draw()
      })
    })

    showSavable()
    draw()
    window.phoneSheet.open('Presets', [form, list, el('div', { class: 'ph-offer' }, [offer.node])])
  }

  window.presetSheet = { openPresets }
})()
