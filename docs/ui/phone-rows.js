// The rows of the phone page's sheets: a button, a switch, a few choices side by side, a list of them and the replay link's copy. A row's
// `icon` is one of the names in ICONS.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { copyByHand } = window.uiKit
  const { LitElement, html, nothing, render, repeat } = window.lit

  const digit = (x, y) => `<text x="${x}" y="${y}" font-family="system-ui, sans-serif" font-size="8" font-weight="600" text-anchor="middle" fill="currentColor" stroke="none">1</text>`
  const ICONS = {
    rules: '<path d="M6 3h9l4 4v14H6z"/><path d="M9 11h7M9 15h7"/>',
    pause: '<path d="M9 6v12M15 6v12" stroke-width="3"/>',
    resume: '<path d="M8 5l11 7-11 7z" fill="currentColor"/>',
    solved: '<path d="M4 12.5l5.5 5.5L20 7"/>',
    theme: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor"/>',
    numbers: `<path d="M8 8h13v13H8zM14.5 8v13M8 14.5h13"/>${digit(11.5, 6)}${digit(4, 14)}`,
    paste: '<path d="M9 5H6v16h12V5h-3M9 3h6v4H9zM12 10v7M9 14l3 3 3-3"/>',
    recent: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>',
    link: '<path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"/>',
    size: '<path d="M4 4h16v16H4zM12 8v8M8 12h8"/>',
    open: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>',
    howTo: '<circle cx="12" cy="12" r="8.5"/><path d="M9.5 9.7a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.1.9-1.1 1.8M12 16.7h.01"/>',
    settings: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
    restart: '<path d="M5 5v5h5"/><path d="M5.5 10a7.5 7.5 0 1 1-1 5"/>'
  }

  // Each row is a template. The makers under them give a row as a node, for the modules both pages use.
  const templates = {
    icon: (icon) => html`<span class="ph-row-icon" aria-hidden="true" .innerHTML=${`<svg viewBox="0 0 24 24">${ICONS[icon]}</svg>`}></span>`,

    button: (label, onPress, { icon, isDanger = false, isDisabled = false } = {}) =>
      html`<button type="button" class=${isDanger ? 'ph-row is-discard' : 'ph-row'} ?disabled=${isDisabled} @click=${onPress}>${iconOf(icon)}${nameOf(label)}</button>`,

    switch: (label, isOn, onChange, { icon } = {}) =>
      html`<label class="ph-row">${iconOf(icon)}${nameOf(label)}<input type="checkbox" role="switch" .checked=${isOn} @change=${(e) => onChange(e.target.checked)}></label>`,

    // `icon` is a whole <svg>, and `label` names the button. A toggle says whether it `isPressed`.
    iconKey: (icon, label, onPress, { isPressed, isDisabled } = {}) =>
      html`<button type="button" class="ph-icon" aria-label=${label} aria-pressed=${isPressed ?? nothing} ?disabled=${isDisabled} .innerHTML=${icon} @click=${onPress}></button>`,

    choice: (label, choices, chosen, onChange, { icon } = {}) =>
      html`<fieldset class="ph-row" aria-label=${label}>${iconOf(icon)}${nameOf(label)}<div class="ph-choices">${choices.map(([value, name]) =>
        html`<label class="ph-choice"><input type="radio" name=${label} value=${value} .checked=${value === chosen} @change=${() => onChange(value)}>${name}</label>`)}</div></fieldset>`,

    select: (label, choices, onChange) =>
      html`<label class="ph-row">${nameOf(label)}<select class="ph-select" @change=${(e) => onChange(choices[e.target.selectedIndex][0])}>${choices.map(([value, name]) =>
        html`<option value=${String(value)}>${name}</option>`)}</select></label>`
  }
  const iconOf = (icon) => (icon ? templates.icon(icon) : nothing)
  const nameOf = (label) => html`<span class="ph-row-name">${label}</span>`

  function nodeOf (template) {
    const fragment = document.createDocumentFragment()
    render(template, fragment)
    return fragment.firstElementChild
  }
  const iconNode = (icon) => nodeOf(templates.icon(icon))
  const buttonRow = (...row) => nodeOf(templates.button(...row))
  const switchRow = (...row) => nodeOf(templates.switch(...row))
  const selectRow = (...row) => nodeOf(templates.select(...row))

  // Copies the replay link and says under itself how that went.
  class PhoneReplay extends LitElement {
    static properties = { told: { state: true } }

    constructor () {
      super()
      this.told = nothing
      this.times = 0
    }

    createRenderRoot () { return this }

    async copy () {
      const { message, failed, text } = await window.puzzleActions.copyReplayLink()
      this.times += 1
      this.told = [message, failed && text ? copyByHand(text) : nothing]
    }

    render () {
      return [templates.button('Copy replay link', () => this.copy(), { icon: 'link' }), html`<div class="ph-copied" role="status">${repeat([this.times], (time) => time, () => this.told)}</div>`]
    }
  }
  customElements.define('ph-replay', PhoneReplay)

  window.phoneRows = { templates, iconNode, buttonRow, switchRow, selectRow }
})()
