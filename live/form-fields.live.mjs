import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { useBrowser, waitForSettingsLoaded, withPage } from './page.mjs'

const browser = useBrowser()

// Not in Penpa+'s list order: a link carries the set in the order the puzzle holds it.
const TAB_SET = ['Number Normal', 'Surface']

const onPage = (query, act, options) => withPage(browser(), query, act, { served: true, ...options })

const onSetterPage = (act) => onPage('', async (page) => {
  await page.evaluate(() => engine.ready)
  return act(page)
}, { edit: true })

function linkWithTabsInPage (tabs) {
  create_newboard(undefined, { ...newgrid_form(), size1: 4, size2: 4 })
  pu.tab_set = tabs
  const url = pu.maketext()
  return url.slice(url.indexOf('#'))
}

const SCENARIOS = {
  'a puzzle of its own starts unchecked': () => onSetterPage(async (page) => {
    // The new grid reloads the page, which Firefox can do before an awaited call's answer is back.
    await Promise.all([page.waitForEvent('load'), page.evaluate(() => {
      pu.answer_check.add('sol_number')
      engine.newGrid('square', { columns: 5, rows: 5 })
    })])
    await page.waitForFunction(() => typeof pu !== 'undefined' && pu.nx === 5 && window.engine?.hasPuzzle)
    assert.deepEqual(await page.evaluate(() => engine.getAnswerCheck().ticked), [])
  }),
  'an unknown box is refused': () => onSetterPage(async (page) => {
    const read = await page.evaluate(() => {
      pu.answer_check.add('sol_number')
      let refused = false
      try { engine.setAnswerCheck({ ticked: ['sol_nothing'] }) } catch (err) { refused = err instanceof RangeError }
      return { refused, ticked: [...pu.answer_check] }
    })
    assert.deepEqual(read, { refused: true, ticked: ['sol_number'] })
  }),
  'a link\'s tab set is not saved as the setter\'s own': async () => {
    const link = await onPage('', (page) => page.evaluate(linkWithTabsInPage, TAB_SET))
    await onPage(link, async (page) => {
      await waitForSettingsLoaded(page)
      const saved = await page.evaluate(() => {
        UserSettings.save('mousemiddle_button')
        return settingsStore.read().settings.tab_settings
      })
      assert.deepEqual(saved, [])
    })
  },
  'the Tab key uses the puzzle\'s set': () => onPage('', async (page) => {
    await page.evaluate(() => { pu.tab_set = ['Surface', 'Wall'] })
    const modes = []
    for (let press = 0; press < 2; press++) {
      await page.keyboard.press('Tab')
      modes.push(await page.evaluate(() => pu.mode[pu.mode.qa].edit_mode))
    }
    assert.deepEqual(modes, ['wall', 'surface'])
  })
}

describe('the form state on Puzzle', () => {
  for (const [name, run] of Object.entries(SCENARIOS)) {
    it(name, run)
  }
})
