// The public names (GLOSSARY.md, Public names): each `data-*` name an outside script reads the solve page or the Setter page by resolves to exactly one element.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { AKARI_SOLVE, linkFromNewBoard, openPenpa, openSettings, openSolvePage, puzzleSolveLinkInPage, useBrowser } from './page.mjs'

const browser = useBrowser()

const TAB_NAMES = ['board', 'checking', 'progress', 'page', 'keyboard', 'about']
const SETTER_TAB_NAMES = ['board', 'checking', 'progress', 'setter', 'page', 'keyboard', 'about']
const PART_NAMES = ['timer', 'puzzleinfo', 'stop_watch', 'ruletext', 'puzzle-container', 'saveinfotitle', 'saveinforules']

const TEXT = { title: 'Lamps', author: 'Chris', rules: 'Place lamps.\nSecond line' }

// What the boxes an outside script reads hold.
const boxesInPage = () => Object.fromEntries(Object.entries({
  title: '[data-part="saveinfotitle"]', author: '#saveinfoauthor', rules: '[data-part="saveinforules"]'
}).map(([key, selector]) => [key, document.querySelector(selector).value]))

const namesFor = (tabs) => [
  ['dialog', 'settings'],
  ['bar', 'top'],
  ['button', 'help'],
  ['button', 'settings'],
  ...tabs.flatMap((name) => [['tab', name], ['tab-panel', name]]),
  ...PART_NAMES.map((name) => ['part', name])
]

// Opens Settings and fails naming each public name that does not resolve to exactly one element.
async function assertEachResolvesOnce (page, names) {
  await openSettings(page)
  const counts = await page.evaluate((list) => list.map(([kind, name]) => [kind, name, document.querySelectorAll(`[data-${kind}="${name}"]`).length]), names)
  assert.deepEqual(counts.filter(([, , count]) => count !== 1).map(([kind, name, count]) => `data-${kind}="${name}" matches ${count}`), [])
}

describe('the public names on the solve page and the Setter page', () => {
  it('each resolves to exactly one element', async () => {
    const { page } = await openSolvePage(browser(), AKARI_SOLVE, { served: true })
    await assertEachResolvesOnce(page, namesFor(TAB_NAMES))
  })

  it('each resolves to exactly one element on the Setter page, the Setter tab with them', async () => {
    const { page } = await openPenpa(browser(), '', { edit: true, served: true })
    await page.evaluate(() => window.deskReady)
    await assertEachResolvesOnce(page, namesFor(SETTER_TAB_NAMES))
  })

  it('the names sit on the parts the readers look for', async () => {
    const { page } = await openSolvePage(browser(), AKARI_SOLVE, { served: true })
    await openSettings(page)
    const found = await page.evaluate((PARTS) => ({
      dialog: document.querySelector('[data-dialog="settings"]') === document.querySelector('.ui-root wa-dialog[label="Settings"]'),
      bar: document.querySelector('[data-bar="top"]') === document.querySelector('.ui-root > .ui-bar'),
      gear: document.querySelector('[data-button="settings"]').parentElement === document.querySelector('.ui-root > .ui-bar'),
      gearLabel: document.querySelector('[data-button="settings"] .ui-sr-only').textContent.trim(),
      pageTab: document.querySelector('[data-tab="page"]').getAttribute('aria-controls') === document.querySelector('[data-tab-panel="page"]').id,
      misplacedParts: PARTS.filter((name) => document.querySelector(`[data-part="${name}"]`) !== document.getElementById(name))
    }), PART_NAMES)
    assert.deepEqual(found, { dialog: true, bar: true, gear: true, gearLabel: 'Settings', pageTab: true, misplacedParts: [] })
  })

  it('the text boxes hold the puzzle\'s title, author and rules', async () => {
    const link = await linkFromNewBoard(browser(), puzzleSolveLinkInPage, { ...TEXT, tabs: ['Surface'], size: 4 })
    const { page } = await openSolvePage(browser(), link, { served: true })
    assert.deepEqual(await page.evaluate(boxesInPage), TEXT)
  })

  it('the text boxes follow what the Setter page writes', async () => {
    const { page } = await openPenpa(browser(), '', { edit: true, served: true })
    await page.evaluate(async (text) => { await window.deskReady; await engine.setShareInfo(text) }, TEXT)
    assert.deepEqual(await page.evaluate(boxesInPage), TEXT)
  })
})
