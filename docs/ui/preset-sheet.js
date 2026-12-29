// The phone page's sheet of pin presets: save the pins as one, load one, star it, delete a saved one.
(function () {
  'use strict'

  const { el, undoBar, icon16, STAR_PATH, TRASH_PATH } = window.uiKit
  const { iconKey } = window.phoneRows
  const { presetGroups, loadPreset, savePreset, deletePreset, isStarred, toggleStar, onWrite } = window.presetList
  const { findTool } = window.toolGuide
  const { toolPicture } = window.toolPictures

  // The button that loads `preset`. `onPress()` is called first, and `offerUndo(message, label, undo)` after.
  function presetButton (pins, preset, tools, offerUndo, onPress) {
    const { name, note, isPuzzleDefaults } = preset
    // A tool this board's grid has no use for is not loaded, so it is not shown.
    const pictures = (isPuzzleDefaults ? engine.tabSet() : preset.tools).map((tool) => findTool(tools, tool)).filter(Boolean).map(toolPicture)
    const button = el('button', { type: 'button', class: 'ph-preset' }, [name, ...(note ? [el('span', { class: 'ph-tool-more' }, [note])] : []), el('span', { class: 'ph-preset-pictures' }, pictures)])
    button.addEventListener('click', () => {
      onPress()
      loadPreset(pins, preset, (undo) => offerUndo(`Loaded “${name}”.`, `Undo load of ${name}`, undo))
    })
    return button
  }

  // `offerUndo` is as in `presetButton`; a load closes the sheet.
  function openPresets (pins, offerUndo) {
    const offer = undoBar()
    const list = el('div')
    const tools = engine.listTools()

    function presetRow (preset) {
      const { name, saved, isPuzzleDefaults } = preset
      const load = presetButton(pins, preset, tools, offerUndo, window.phoneSheet.close)
      const star = () => iconKey(icon16(STAR_PATH), { 'aria-label': `Favourite ${name}`, 'aria-pressed': String(isStarred(preset)) }, () => {
        toggleStar(preset)
        draw()
        // Its row is a new one, in another group.
        list.querySelector(`[aria-label="${CSS.escape(`Favourite ${name}`)}"]`).focus({ preventScroll: true })
      })
      const remove = () => iconKey(icon16(TRASH_PATH), { 'aria-label': `Delete preset ${name}` }, () => {
        const undoDelete = deletePreset(name)
        if (!undoDelete) {
          return
        }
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
        el('section', { 'aria-label': title }, [el('h3', { class: 'ph-sheet-heading' }, [title]), ...presets.map(presetRow)])))
    }

    const field = el('input', { type: 'text', class: 'ph-field', 'aria-label': 'Preset name', placeholder: 'Name these pins', autocomplete: 'off', enterkeyhint: 'done' })
    const save = el('button', { type: 'submit', class: 'ph-text' }, ['Save'])
    const showSavable = () => { save.disabled = pins.length === 0 || field.value.trim() === '' }
    field.addEventListener('input', showSavable)
    const form = el('form', { class: 'ph-preset-save' }, [field, save])
    form.addEventListener('submit', (e) => {
      e.preventDefault()
      const name = field.value.trim()
      const saved = savePreset(name, pins.snapshot())
      // Refused: the field keeps its name, to try again.
      if (!saved) {
        return
      }
      const undoSave = saved.putBack ?? (() => deletePreset(name))
      field.value = ''
      field.blur()
      showSavable()
      draw()
      offer.show(`${saved.putBack ? 'Replaced' : 'Saved'} “${name}”.`, `Undo save of ${name}`, () => {
        undoSave()
        draw()
      })
    })

    showSavable()
    draw()
    // At the sheet's foot, which stays in sight: the sheet hides the page's own note.
    const foot = el('div', { class: 'ph-offer' }, [offer.node])
    onWrite((isStored) => {
      // A new node at each refusal, so each one is announced.
      foot.querySelector('[role=alert]')?.remove()
      if (!isStored) {
        foot.prepend(el('p', { class: 'ph-sheet-note', role: 'alert' }, ['Your presets are not being saved in this browser: its storage is full or blocked.']))
      }
    })
    window.phoneSheet.open('Presets', [form, list, foot])
  }

  window.presetSheet = { openPresets, presetButton }
})()
