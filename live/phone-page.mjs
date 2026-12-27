// Opening the phone page (docs/phone.html) with a made-up puzzle and reaching its parts by touch.
import { afterChange, linkFromNewBoard, openPhonePage, puzzleSolveLinkInPage } from './page.mjs'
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
