// The phone page's Settings sheet: the Settings rows that do something on a phone and are not in its menu.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el } = window.uiKit
  const { BOARD_ROWS, CHECKING_ROWS, SOLVE_PROGRESS_ROW, PROGRESS_ROWS, BOARD_OPTIONS, BRIGHTNESS_LABEL, settingSection, clearProgressRow, settingsFileRow, credits, contactLine } = window.settingRows
  const { boardView, phoneRows, phoneSheet } = window

  // A phone's Back would go through every saved copy in the browser's history.
  const LEFT_OUT = 'auto_save_history'
  // The coordinates' switch is in the menu, and phone-numbers.js draws them in one look.
  const OPTIONS = ['innerGridOnly', 'letters', 'crop']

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

  function optionRows () {
    return BOARD_OPTIONS
      .filter(({ name, under, squareOnly }) => OPTIONS.includes(name) && (!under || boardView.isWanted(under)) && (!squareOnly || engine.hasSquareCells()))
      .map(({ name, label }) => phoneRows.switchRow(label, boardView.isWanted(name), (isOn) => boardView.setWanted(name, isOn)))
  }

  function open () {
    const brightness = make.select(BRIGHTNESS_LABEL, boardView.BRIGHTNESS_CHOICES.map((percent) => [percent, `${percent}%`]), boardView.setBrightness)
    brightness.show(boardView.getBrightness())
    const board = settingSection(BOARD_ROWS, make)
    const checking = settingSection(CHECKING_ROWS, make)
    const progress = settingSection([SOLVE_PROGRESS_ROW, ...PROGRESS_ROWS.filter(([name]) => name !== LEFT_OUT)], make)
    ;[board, checking, progress].forEach(({ refresh }) => refresh())
    const sections = [
      ['Board', [...board.rows, brightness.node, ...optionRows()]],
      ['Checking', checking.rows],
      ['Progress', [...progress.rows, clearProgressRow(make).row]],
      ['Settings file', [settingsFileRow(make).row]],
      ['About', [credits(), el('div', { class: 'ui-settings-about' }, [contactLine()])]]
    ]
    phoneSheet.open('Settings', sections.map(([title, rows]) =>
      el('section', { 'aria-label': title }, [el('h3', { class: 'ph-sheet-heading' }, [title]), ...rows])))
  }

  window.phoneSettings = { open }
})()
