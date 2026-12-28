// The rows of the phone page's sheets: a button, a switch, a few choices side by side and a list of them. A row's `icon` is one of the
// names in ICONS.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { copyByHand, el } = window.uiKit

  const digit = (x, y) => `<text x="${x}" y="${y}" font-family="system-ui, sans-serif" font-size="8" font-weight="600" text-anchor="middle" fill="currentColor" stroke="none">1</text>`
  const ICONS = {
    rules: '<path d="M6 3h9l4 4v14H6z"/><path d="M9 11h7M9 15h7"/>',
    pause: '<path d="M9 6v12M15 6v12" stroke-width="3"/>',
    resume: '<path d="M8 5l11 7-11 7z" fill="currentColor"/>',
    solved: '<path d="M4 12.5l5.5 5.5L20 7"/>',
    theme: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor"/>',
    vibration: '<rect x="8" y="4" width="8" height="16" rx="1.5"/><path d="M4.5 8v8M1.5 10v4M19.5 8v8M22.5 10v4"/>',
    numbers: `<path d="M8 8h13v13H8zM14.5 8v13M8 14.5h13"/>${digit(11.5, 6)}${digit(4, 14)}`,
    paste: '<path d="M9 5H6v16h12V5h-3M9 3h6v4H9zM12 10v7M9 14l3 3 3-3"/>',
    link: '<path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"/>',
    size: '<path d="M4 4h16v16H4zM12 8v8M8 12h8"/>',
    open: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>',
    howTo: '<circle cx="12" cy="12" r="8.5"/><path d="M9.5 9.7a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.1.9-1.1 1.8M12 16.7h.01"/>',
    settings: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
    restart: '<path d="M5 5v5h5"/><path d="M5.5 10a7.5 7.5 0 1 1-1 5"/>'
  }

  function iconNode (icon) {
    const node = el('span', { class: 'ph-row-icon', 'aria-hidden': 'true' })
    node.innerHTML = `<svg viewBox="0 0 24 24">${ICONS[icon]}</svg>`
    return node
  }
  const iconOf = (icon) => (icon ? [iconNode(icon)] : [])
  const nameNode = (label) => el('span', { class: 'ph-row-name' }, [label])

  // A button that shows `icon`, a whole <svg>, and is named by `attrs`.
  function iconKey (icon, attrs, onPress) {
    const button = el('button', { type: 'button', class: 'ph-icon', ...attrs })
    button.innerHTML = icon
    button.addEventListener('click', onPress)
    return button
  }

  function buttonRow (label, onPress, { icon, isDanger = false } = {}) {
    const row = el('button', { type: 'button', class: isDanger ? 'ph-row is-discard' : 'ph-row' }, [...iconOf(icon), nameNode(label)])
    row.addEventListener('click', onPress)
    return row
  }

  function switchRow (label, isOn, onChange, { icon } = {}) {
    const input = el('input', { type: 'checkbox', role: 'switch' })
    input.checked = isOn
    input.addEventListener('change', () => onChange(input.checked))
    return el('label', { class: 'ph-row' }, [...iconOf(icon), nameNode(label), input])
  }

  function choiceRow (label, choices, chosen, onChange, { icon } = {}) {
    const inputs = choices.map(([value, name]) => {
      const input = el('input', { type: 'radio', name: label, value })
      input.checked = value === chosen
      input.addEventListener('change', () => onChange(value))
      return el('label', { class: 'ph-choice' }, [input, name])
    })
    return el('fieldset', { class: 'ph-row', 'aria-label': label }, [...iconOf(icon), nameNode(label), el('div', { class: 'ph-choices' }, inputs)])
  }

  function selectRow (label, choices, onChange) {
    const select = el('select', { class: 'ph-select' }, choices.map(([value, name]) => el('option', { value: String(value) }, [name])))
    select.addEventListener('change', () => onChange(choices[select.selectedIndex][0]))
    return el('label', { class: 'ph-row' }, [nameNode(label), select])
  }

  // Copies the replay link and says under itself how that went.
  function replayRows () {
    const told = el('div', { class: 'ph-copied', role: 'status' })
    const copy = buttonRow('Copy replay link', async () => {
      const { message, failed, text } = await window.puzzleActions.copyReplayLink()
      told.replaceChildren(message, ...(failed && text ? [copyByHand(text)] : []))
    }, { icon: 'link' })
    return [copy, told]
  }

  window.phoneRows = { iconNode, iconKey, buttonRow, switchRow, choiceRow, selectRow, replayRows }
})()
