// What the live tests of `solve.html` share for the Pinned card's preset picker: its field, list and name form, found by role and
// accessible name. Not a check itself, so `live/**/*.live.mjs` skips it.
import { chipName, newBoardSolveLink, openSolvePage } from './page.mjs'

export const pinnedCard = (page) => page.getByRole('region', { name: 'Pinned' })
// Sets the card's width itself, which lays nothing else out again.
export const resizePinned = (page, width) => pinnedCard(page).evaluate((card, w) => { card.style.width = `${w}px` }, width)
export const presetField = (page) => pinnedCard(page).getByRole('combobox', { name: 'Pin presets' })
export const presetList = (page) => pinnedCard(page).getByRole('listbox', { name: 'Presets' })
export const closed = (page) => presetList(page).waitFor({ state: 'hidden' })
export const openList = async (page) => {
  await closed(page)
  await presetField(page).click()
  await presetList(page).waitFor()
}
// Every preset the list offers, each as its group, its name and the tool keys it pins; Escape closes the list.
export const readPresets = async (page) => {
  await openList(page)
  const presets = await presetList(page).locator('[role=option][data-tools]').evaluateAll((options) =>
    options.map((o) => ({ group: o.closest('[role=group]').getAttribute('aria-label'), name: o.textContent, tools: o.dataset.tools.split(',') })))
  await page.keyboard.press('Escape')
  await closed(page)
  return presets
}
export const choosePreset = async (page, name) => {
  await openList(page)
  await presetList(page).getByRole('option', { name, exact: true }).click()
  await closed(page)
}
export const nameField = (page) => pinnedCard(page).getByRole('textbox', { name: 'Preset name' })
export const saveButton = (page) => pinnedCard(page).getByRole('button', { name: 'Save pins…', exact: true })

export const savePreset = async (page, name) => {
  await saveButton(page).click()
  await nameField(page).fill(name)
  await pinnedCard(page).getByRole('button', { name: 'Save', exact: true }).click()
}

export const deleteButton = (page, name) => presetList(page).getByRole('button', { name: `Delete preset ${name}`, exact: true })
export const deletePreset = async (page, name) => {
  await openList(page)
  await deleteButton(page, name).click()
}

export const pinChips = (page) => pinnedCard(page).locator('.ui-chip')
export const pinChipTexts = async (page) => (await pinChips(page).locator('.ui-chip-main').allInnerTexts()).map(chipName)
// Each pin's full label, which its minus names whatever the chip's text.
export const pinLabels = async (page) => (await pinChips(page).locator('.ui-chip-unpin').evaluateAll((nodes) => nodes.map((n) => n.getAttribute('aria-label'))))
  .map((name) => name.replace(/^Unpin /, ''))
export const toolKeyOf = ({ mode, submode }) => `${mode}/${submode ?? ''}`

// A pin's minus is drawn only on a pin that is pointed at or focused, this faint until it is itself.
export const SHOWN_MINUS_OPACITY = '0.6'

export const PIN_TAB_SET = ['Line Normal', 'Sudoku Corner', 'Surface']

export const withPinnedPage = (browser, body) => async () => {
  const opened = await openSolvePage(browser(), await newBoardSolveLink(browser(), PIN_TAB_SET))
  try {
    await body(opened.page)
  } finally {
    await opened.context.close()
  }
}

const readPinNamesInPage = () => [...document.querySelectorAll('section[aria-label="Pinned"] .ui-chip')].map((chip) => {
  const label = chip.querySelector('.ui-chip-label')
  // A soft hyphen is a break point pins.js put in the name, not a letter of it.
  const shown = label.textContent.replaceAll('\u00AD', '')
  return { chip: chip.querySelector('.ui-chip-main').getAttribute('aria-label'), shown, overflows: label.scrollWidth > label.clientWidth }
})

// The pins that show less than their whole name: overflowing, or shortened.
export const cutPins = async (page) => (await page.evaluate(readPinNamesInPage))
  .filter(({ chip, shown, overflows }) => overflows || shown.replace(/\s+/g, '') !== chipName(chip).replace(/\s+/g, ''))
  .map(({ chip, shown }) => `${chipName(chip)}: ${shown}`)

export const modeCard = (page) => page.getByRole('region', { name: 'Mode' })
export const chipColours = (page) => pinChips(page).evaluateAll((nodes) => nodes.map((n) => n.style.getPropertyValue('--ui-pin-colour')))
export const undoLine = (page) => pinnedCard(page).locator('.ui-undo-bar')
export const toolNamed = (page, name) => page.evaluate((n) => {
  const tool = engine.listTools().find((t) => window.toolGuide.chipLabel(t) === n)
  return { mode: tool.mode, submode: tool.submode }
}, name)
