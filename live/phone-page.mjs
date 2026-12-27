// Opening the phone page (docs/phone.html) with a made-up puzzle and reaching its parts by touch.
import { afterChange, insetFrameBoardInPage, linkFromNewBoard, openPhonePage, puzzleSolveLinkInPage } from './page.mjs'
import { settleTo } from './settle.mjs'

export const RULES = 'Shade some cells.\nNo two shaded cells touch.'

const links = new Map()
export function phoneLink (browser, fields = {}) {
  const key = JSON.stringify(fields)
  if (!links.has(key)) {
    links.set(key, linkFromNewBoard(browser, puzzleSolveLinkInPage, { title: 'Made up', author: 'A Tester', rules: RULES, tabs: ['Surface'], size: 6, ...fields }))
  }
  return links.get(key)
}

// A 9x9 grid with a clue above every column and left of every row.
const CLUES = [12, 7, 15, 9, 21, 6, 11, 18, 8].flatMap((clue, i) => [[0, i + 1, String(clue)], [i + 1, 0, String(clue)]])
// The boards a phone's layout is measured on: `size` columns, and `rows` where there are not as many.
export const BOARDS = [
  ['6x6', { size: 6 }],
  ['9x9', { size: 9 }],
  ['10x14', { size: 10, rows: 14 }],
  ['15x15', { size: 15 }],
  ['10x20', { size: 10, rows: 20 }],
  ['9x9 with clues outside', { size: 10, clues: CLUES }]
]
// A link of one of them, with no rules, so no sheet opens.
export const boardLink = (browser, { clues, ...fields }) => clues
  ? linkFromNewBoard(browser, insetFrameBoardInPage, { columns: 10, rows: 10, ring: { top: 1, left: 1, bottom: 0, right: 0 }, clues })
  : phoneLink(browser, { ...fields, rules: '' })

export const place = (page, name) => page.getByRole('button', { name, exact: true })
export const sheet = (page, name) => page.getByRole('dialog', { name })
export const sheetCount = (page) => page.locator('dialog').count()

export async function openPhone (t, browser, query, options) {
  const opened = await openPhonePage(browser, query, options)
  t.after(() => opened.context.close())
  return opened.page
}

// The page with the rules, which a first opening shows, closed.
export async function openPhoneOnBoard (t, browser, query, options) {
  const page = await openPhone(t, browser, query, options)
  await sheet(page, 'Made up').getByRole('button', { name: 'Close' }).tap()
  await settleTo(() => sheetCount(page), 0)
  return page
}

export const shade = (page) => page.evaluate(() => engine.setTool({ mode: 'surface', style: 1 }))

export const centreOfCell = (page, row, column) => page.evaluate(([r, c]) => {
  const { rows, columns } = engine.getGridAxes()
  return { x: columns[c], y: rows[r] }
}, [row, column])

export async function tapCell (page, row, column) {
  const { x, y } = await centreOfCell(page, row, column)
  await page.touchscreen.tap(x, y)
  await afterChange(page)
}

export const MODES = {
  Digits: 'sudoku/1',
  'Corner marks': 'sudoku/2',
  'Shade cells': 'surface/',
  'Line + edge ×': 'combi/linex',
  Number: 'number/1',
  Stars: 'symbol/star',
  Thermometer: 'special/thermo',
  Wall: 'wall/',
  'Colour selected cells': 'multicolor/'
}
export const toolOf = (name) => {
  const [mode, submode] = MODES[name].split('/')
  return { mode, submode: submode || null, style: null }
}
export const useTool = (page, name) => page.evaluate((tool) => engine.setTool(window.toolGuide.toolCall(tool)), toolOf(name))
const LAST_PINS_KEY = 'chinstrap.pins-last'

export const keypad = (page) => page.getByRole('group', { name: 'Keypad' })
export const key = (page, name) => keypad(page).getByRole('button', { name, exact: true })
export const modes = (page) => page.getByRole('group', { name: 'Pinned modes' })
// A mode's button is named by the mode, and what a tap on it opens after a comma.
export const mode = (page, name) => modes(page).locator('.ph-mode').filter({ has: page.getByText(name, { exact: true }) })
export const modeNames = (page) => modes(page).locator('.ph-mode-name').allInnerTexts()

// The page on a 9x9 board unless told, with the modes named as its pins and the first in use.
export async function openWithPins (t, browser, names, { board = { size: 9 }, ...options } = {}) {
  const stored = JSON.stringify({ pins: names.map(toolOf), colours: {} })
  const page = await openPhone(t, browser, await boardLink(browser, board), {
    setup: (context) => context.addInitScript(([key, value]) => { localStorage.getItem(key) ?? localStorage.setItem(key, value) }, [LAST_PINS_KEY, stored]),
    ...options
  })
  await useTool(page, names[0])
  await settleTo(() => modeNames(page), names.slice(0, 8))
  return page
}
