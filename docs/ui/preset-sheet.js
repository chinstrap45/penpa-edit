// The phone page's sheet of pin presets: save the pins as one, load one, star it, delete a saved one.
(function () {
  'use strict'

  const { el, undoBar, icon16, STAR_PATH, TRASH_PATH } = window.uiKit
  const { templates } = window.phoneRows
  const { presetGroups, loadPreset, savePreset, deletePreset, isStarred, toggleStar, onWrite } = window.presetList
  const { findTool, toolKey } = window.toolGuide
  const { toolPicture } = window.toolPictures
  const { LitElement, html, nothing, repeat } = window.lit

  function presetButton (pins, preset, loaded, offerUndo, onPress) {
    const { name, note } = preset
    const button = el('button', { type: 'button', class: 'ph-preset' }, [name, ...(note ? [el('span', { class: 'ph-tool-more' }, [note])] : []), el('span', { class: 'ph-preset-pictures' }, loaded.map(toolPicture))])
    button.addEventListener('click', () => {
      onPress()
      loadPreset(pins, preset, (undo) => offerUndo(`Loaded “${name}”.`, `Undo load of ${name}`, undo))
    })
    return button
  }

  // The button of each preset, a node: one that reads and loads as before keeps the one it has. `onPress` runs before the load.
  function presetButtons (pins, tools, offerUndo, onPress) {
    const made = new Map()
    return (preset) => {
      // A tool this board's grid has no use for is not loaded, so it is not shown.
      const loaded = (preset.isPuzzleDefaults ? engine.tabSet() : preset.tools).map((tool) => findTool(tools, tool)).filter(Boolean)
      const from = JSON.stringify([preset, loaded.map(toolKey)])
      if (!made.has(from)) {
        made.set(from, presetButton(pins, preset, loaded, offerUndo, onPress))
      }
      return made.get(from)
    }
  }

  class PhonePresets extends LitElement {
    static properties = { typed: { state: true }, refusals: { state: true } }

    constructor () {
      super()
      this.typed = ''
      // How many writes in a row the browser has refused.
      this.refusals = 0
      this.offer = undoBar()
      this.tools = engine.listTools()
      onWrite((isStored) => { this.refusals = isStored ? 0 : this.refusals + 1 })
    }

    createRenderRoot () { return this }

    loadButton (preset) {
      // At the first call: `pins` and `offerUndo` are set after the element is made.
      this.buttons ??= presetButtons(this.pins, this.tools, this.offerUndo, window.phoneSheet.close)
      return this.buttons(preset)
    }

    async star (preset) {
      toggleStar(preset)
      this.requestUpdate()
      await this.updateComplete
      // Its row is a new one, in another group.
      this.querySelector(`[aria-label="${CSS.escape(`Favourite ${preset.name}`)}"]`).focus({ preventScroll: true })
    }

    remove ({ name }) {
      const undoDelete = deletePreset(name)
      if (!undoDelete) {
        return
      }
      this.requestUpdate()
      this.offer.show(`Deleted “${name}”.`, `Undo delete of ${name}`, () => {
        undoDelete()
        this.requestUpdate()
      })
    }

    save (e) {
      e.preventDefault()
      const name = this.typed.trim()
      const saved = savePreset(name, this.pins.snapshot())
      // Refused: the field keeps its name, to try again.
      if (!saved) {
        return
      }
      const undoSave = saved.putBack ?? (() => deletePreset(name))
      e.target.querySelector('input').blur()
      this.typed = ''
      this.requestUpdate()
      this.offer.show(`${saved.putBack ? 'Replaced' : 'Saved'} “${name}”.`, `Undo save of ${name}`, () => {
        undoSave()
        this.requestUpdate()
      })
    }

    row (preset) {
      const { name, saved, isPuzzleDefaults } = preset
      const star = isPuzzleDefaults ? nothing : templates.iconKey(icon16(STAR_PATH), `Favourite ${name}`, () => this.star(preset), String(isStarred(preset)))
      const remove = saved ? templates.iconKey(icon16(TRASH_PATH), `Delete preset ${name}`, () => this.remove(preset)) : nothing
      return html`<div class="ph-preset-row">${this.loadButton(preset)}${star}${remove}</div>`
    }

    render () {
      const groups = presetGroups().filter(({ presets }) => presets.length)
      const isSavable = this.pins.length > 0 && this.typed.trim() !== ''
      // A new node at each refusal, so each one is announced.
      const refused = this.refusals
        ? repeat([this.refusals], (count) => count, () => html`<p class="ph-sheet-note" role="alert">Your presets are not being saved in this browser: its storage is full or blocked.</p>`)
        : nothing
      return [
        html`<form class="ph-preset-save" @submit=${this.save}><input type="text" class="ph-field" aria-label="Preset name" placeholder="Name these pins" autocomplete="off" enterkeyhint="done" .value=${this.typed} @input=${(e) => { this.typed = e.target.value }}><button type="submit" class="ph-text" ?disabled=${!isSavable}>Save</button></form>`,
        html`<div>${repeat(groups, ({ title }) => title, ({ title, presets }) => html`<section aria-label=${title}><h3 class="ph-sheet-heading">${title}</h3>${repeat(presets, ({ key }) => key, (preset) => this.row(preset))}</section>`)}</div>`,
        // At the sheet's foot, which stays in sight: the sheet hides the page's own note.
        html`<div class="ph-offer">${refused}${this.offer.node}</div>`
      ]
    }
  }
  customElements.define('ph-presets', PhonePresets)

  function openPresets (pins, offerUndo) {
    const sheet = el('ph-presets')
    Object.assign(sheet, { pins, offerUndo })
    window.phoneSheet.open('Presets', [sheet])
  }

  window.presetSheet = { openPresets, presetButtons }
})()
