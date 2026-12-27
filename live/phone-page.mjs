// Opening the phone page (docs/phone.html) with a made-up puzzle and reaching its parts by touch.
import { afterChange, insetFrameBoardInPage, linkFromNewBoard, openPhonePage, puzzleSolveLinkInPage } from './page.mjs'
import { settleTo } from './settle.mjs'

export const RULES = 'Shade some cells.\nNo two shaded cells touch.'

/* global engine */

const links = new Map()
export function phoneLink (browser, fields = {}) {
  const key = JSON.stringify(fields)
  if (!links.has(key)) {
    links.set(key, linkFromNewBoard(browser, puzzleSolveLinkInPage, { title: 'Made up', author: 'A Tester', rules: RULES, tabs: ['Surface'], size: 6, ...fields }))
  }
  return links.get(key)
}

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

// A 9x9 grid with a clue above every column and left of every row.
const CLUES = [12, 7, 15, 9, 21, 6, 11, 18, 8].flatMap((clue, i) => [[0, i + 1, String(clue)], [i + 1, 0, String(clue)]])
const outsideCluesLink = (browser) => linkFromNewBoard(browser, insetFrameBoardInPage, { columns: 10, rows: 10, ring: { top: 1, left: 1, bottom: 0, right: 0 }, clues: CLUES })
// The board sizes the phone page is measured on.
export const BOARDS = [
  ['6x6', { size: 6 }],
  ['9x9', { size: 9 }],
  ['10x14', { size: 10, rows: 14 }],
  ['15x15', { size: 15 }],
  ['10x20', { size: 10, rows: 20 }],
  ['9x9 with clues outside', { size: 10, link: outsideCluesLink }]
]

export const cellSize = (page) => page.evaluate(() => engine.getState().cellSize)

// The page on a board, and `touch(type, ...places)`, which sends where every finger down now is. `link` is a board's own link.
export async function openPhoneToTouch (t, browser, { link, ...fields }) {
  const page = link ? await openPhone(t, browser, await link(browser)) : await openPhoneOnBoard(t, browser, await phoneLink(browser, fields))
  const cdp = await page.context().newCDPSession(page)
  const touch = (type, ...places) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: places.map(({ x, y }, id) => ({ x, y, id })) })
  return { page, touch }
}

// Two fingers land `spread` px each side of `at`, part to `times` as far and move by `by`.
export async function pinch (touch, at, { spread = 40, times = 1, by = { x: 0, y: 0 } }) {
  const fingers = (half, { x, y }) => [{ x: x - half, y }, { x: x + half, y }]
  await touch('touchStart', ...fingers(spread, at))
  const steps = 4
  for (let i = 1; i <= steps; i++) {
    const part = i / steps
    await touch('touchMove', ...fingers(spread * (1 + (times - 1) * part), { x: at.x + by.x * part, y: at.y + by.y * part }))
  }
  await touch('touchEnd')
}
