// The public names (GLOSSARY.md) are the `data-*` names outside scripts read the solve page and the Setter page by, one per part of the page.
// A name says what the part is, never what a reader does with it. They are set when the desk is built, so a reader looks for them after `window.deskReady`.
// They are:
// - `data-dialog="settings"`: the Settings dialog. (`data-dialog="close"` on a dialog's button is Web Awesome's own, and is not a public name.)
// - `data-tab="<section>"` and `data-tab-panel="<section>"`: a Settings section's tab and its panel, the section's title in lower case (`board`, `checking`, `progress`, `setter` on the Setter page only, `page`, `keyboard`, `about`).
// - `data-bar="top"`: the controls at the page's top right. `data-button="settings"`: their Settings (gear) button. `data-button="help"`: their ? button.
// - `data-part="<id>"`: the parts of Penpa+'s page the pages keep, named by their ids: `timer`, `puzzleinfo`, `stop_watch`, `ruletext`, `puzzle-container`, `saveinfotitle`, `saveinforules`. None is shown. The last two hold the puzzle's title and rules, and `#saveinfoauthor` (no public name) its author. Penpa+'s controls (`header`, `tool-container`, `tool-holder`, `float-key`) are not on these pages (#923), and its `btnarea` and `timerpanel` (pzpr's) never were.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { AKARI_SOLVE, openPenpa, openSettings, openSolvePage, useBrowser } from './page.mjs'
import { linkFromNewBoard, puzzleSolveLinkInPage } from './boards.mjs'

const browser = useBrowser()

const TAB_NAMES = ['board', 'checking', 'progress', 'page', 'keyboard', 'about']
const SETTER_TAB_NAMES = ['board', 'checking', 'progress', 'setter', 'page', 'keyboard', 'about']
const PART_NAMES = ['timer', 'puzzleinfo', 'stop_watch', 'ruletext', 'puzzle-container', 'saveinfotitle', 'saveinforules']

const TEXT = { title: 'Lamps', author: 'Chris', rules: 'Place lamps.\nSecond line' }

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
      bar: document.querySelector('[data-bar="top"]') === document.querySelector('.ui-corner-right > .ui-corner-controls'),
      gear: document.querySelector('[data-button="settings"]').parentElement === document.querySelector('[data-bar="top"]'),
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
