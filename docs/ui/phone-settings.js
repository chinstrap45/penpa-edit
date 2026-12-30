// The phone page's Settings sheet: the Settings rows that do something on a phone and are not in its menu.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el } = window.uiKit
  const { BOARD_ROWS, CHECKING_ROWS, SOLVE_PROGRESS_ROW, PROGRESS_ROWS, BOARD_OPTIONS, BRIGHTNESS_LABEL, settingSection, clearProgressRow, settingsFileRow, credits, contactLine } = window.settingRows
  const { boardView, phoneNumbers, phoneRows, phoneSheet, vibration } = window
  const { LitElement, html, repeat } = window.lit

  // A phone's Back would go through every saved copy in the browser's history, and Shade has no second colour on a phone.
  const LEFT_OUT = ['auto_save_history', 'secondcolor']
  const offered = (rows) => rows.filter(([name]) => !LEFT_OUT.includes(name))
  // The numbers' switch is in the menu, and phone-numbers.js draws them in one look.
  const NUMBER_OPTIONS = ['innerGridOnly', 'letters']

  const make = {
    toggle (label, onChange) {
      const node = phoneRows.switchRow(label, false, onChange)
      return { node, show: (value) => { node.querySelector('input').checked = value } }
    },
    select (label, choices, onChange) {
      const node = phoneRows.selectRow(label, choices, onChange)
      return { node, show: (value) => { node.querySelector('select').value = String(value) } }
    },
    button: (label, onPress, isDanger = false) => phoneRows.buttonRow(label, onPress, { isDanger }),
    ask: (question) => () => phoneSheet.ask(question)
  }

  function optionRows (names) {
    return BOARD_OPTIONS
      .filter(({ name, under, squareOnly }) => names.includes(name) && (!under || boardView.isWanted(under)) && (!squareOnly || engine.hasSquareCells()))
      .map(({ name, label }) => phoneRows.templates.switch(label, boardView.isWanted(name), (isOn) => boardView.setWanted(name, isOn)))
  }

  // The sheet's sections, each `[title, rows]`, showing the values of now.
  function makeSections () {
    const brightness = make.select(BRIGHTNESS_LABEL, boardView.BRIGHTNESS_CHOICES.map((percent) => [percent, `${percent}%`]), boardView.setBrightness)
    brightness.show(boardView.getBrightness())
    const board = settingSection(offered(BOARD_ROWS), make)
    const checking = settingSection(CHECKING_ROWS, make)
    const progress = settingSection([SOLVE_PROGRESS_ROW, ...offered(PROGRESS_ROWS)], make)
    ;[board, checking, progress].forEach(({ refresh }) => refresh())
    const numbers = optionRows(NUMBER_OPTIONS)
    const vibrationRows = vibration.isOffered ? [phoneRows.templates.choice('Vibration', vibration.CHOICES, vibration.choice(), vibration.choose)] : []
    return [
      ['Board', [...board.rows, brightness.node, ...optionRows(['crop']), ...vibrationRows]],
      ...(numbers.length ? [[phoneNumbers.TITLE, numbers]] : []),
      ['Checking', checking.rows],
      ['Progress', [...progress.rows, clearProgressRow(make).row]],
      ['Settings file', [settingsFileRow(make).row]],
      ['About', [credits(), el('div', { class: 'ui-settings-about' }, [contactLine()])]]
    ]
  }

  class PhoneSettings extends LitElement {
    constructor () {
      super()
      this.sections = makeSections()
    }

    createRenderRoot () { return this }

    render () {
      return repeat(this.sections, ([title]) => title, ([title, rows]) => html`<section aria-label=${title}><h3 class="ph-sheet-heading">${title}</h3>${rows}</section>`)
    }
  }
  customElements.define('ph-settings', PhoneSettings)

  const open = () => phoneSheet.open('Settings', [el('ph-settings')])

  window.phoneSettings = { open }
})()
