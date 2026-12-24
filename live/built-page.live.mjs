// The engine on a page built without Penpa+'s controls (#923): the keys and link fields it used to read off a control
// now come from the tool table and the puzzle. Driven on the built pages with real keys. Each of `BUILT_PAGE_PLANTS`
// (`live/plants.mjs`) turns one of the checks red.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { linkFromNewBoard, openPenpa, openSolvePage, puzzleSolveLinkInPage, setTool, takePageErrors, useBrowser } from './page.mjs'
import { BUILT_PAGE_PLANTS, plantSetup } from './plants.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const boardLink = (fields = {}) => linkFromNewBoard(browser(), puzzleSolveLinkInPage, { title: '', author: '', rules: '', tabs: [], size: 4, ...fields })

async function onPage (link, plant, act, options = {}) {
  const setup = plant && await plantSetup(plant)
  const open = options.edit ? openPenpa : openSolvePage
  const { context, page } = await open(browser(), link, { served: true, setup, ...options })
  try {
    await page.evaluate(() => engine.ready)
    return await act(page)
  } finally {
    await context.close()
  }
}

const tool = (page) => page.evaluate(() => engine.getTool())

const tagged = (tags) => linkFromNewBoard(browser(), ({ tags }) => {
  create_newboard()
  pu.user_tags = tags
  const url = pu.maketext_solve()
  return url.slice(url.indexOf('#'))
}, { tags })

const SCENARIOS = {
  digit: async (plant) => onPage(await boardLink(), plant, async (page) => {
    await setTool(page, { mode: 'surface', style: 1 })
    await page.keyboard.press('2')
    await settleTo(async () => (await tool(page)).style, 8)
  }),

  tabs: async (plant) => onPage(await boardLink({ tabs: ['Surface', 'Line Diagonal'] }), plant, async (page) => {
    await setTool(page, { mode: 'line', submode: '1' })
    await setTool(page, { mode: 'surface' })
    await page.keyboard.press('Tab')
    await settleTo(async () => { const { mode, submode } = await tool(page); return `${mode}/${submode}` }, 'line/2')
  }),

  pause: async (plant) => onPage(await boardLink(), plant, async (page) => {
    await page.keyboard.press('F4')
    await settleTo(() => page.evaluate(() => engine.getTimer().covered), true)
    await page.keyboard.press('F4')
    await settleTo(() => page.evaluate(() => engine.getTimer().covered), false)
  }),

  tags: async (plant) => onPage(await tagged(['thermo', 'no such tag', 'classic']), plant, async (page) => {
    const listed = await page.evaluate(() => penpa_tags.options_groups.flatMap((group) => penpa_tags.options[group]))
    assert.deepEqual(await page.evaluate(() => pu.user_tags), listed.filter((tag) => ['thermo', 'classic'].includes(tag)))
  }),

  alphabet: async (plant) => onPage(await tagged(['alphabet']), plant, async (page) => {
    assert.equal(await page.evaluate(() => UserSettings.shortcuts_enabled), false)
  }),

  contest: async (plant) => {
    const link = await linkFromNewBoard(browser(), () => {
      create_newboard()
      const url = pu.maketext_compsolve()
      return url.slice(url.indexOf('#'))
    })
    await onPage(link, plant, async (page) => {
      await setTool(page, { mode: 'surface', style: 1 })
      await page.evaluate(() => { pu.undoredo_counter++; pu.set_surface(pu.centerlist[0], 1); pu.redraw() })
      await page.keyboard.press('Control+z')
      assert.equal(await page.evaluate(() => Object.keys(pu.pu_a.surface).length), 1)
    })
  },

  blank: async (plant) => onPage('', plant, async (page) => {
    assert.deepEqual(await page.evaluate(() => [pu.gridtype, pu.nx, pu.ny]), ['square', 10, 10])
  }, { edit: true })
}

const NAMES = {
  digit: 'picks a Surface colour with a digit',
  tabs: 'goes through the link\'s Tab set with Tab, sub-mode included',
  pause: 'covers the board and uncovers it with F4',
  tags: 'keeps a link\'s listed genre tags, in the list\'s order, as the picker gave them back',
  alphabet: 'turns the shortcut keys off for an alphabet puzzle',
  contest: 'takes no Ctrl+Z on a competitive link',
  blank: 'starts a Setter page with no link on a 10 by 10 square grid, as index.html\'s New grid boxes read'
}

describe('a page built without Penpa+\'s controls', () => {
  for (const [name, title] of Object.entries(NAMES)) {
    it(title, () => SCENARIOS[name]())
  }
})

describe('a planted change to the paths only such a page takes', () => {
  for (const plant of BUILT_PAGE_PLANTS) {
    it(`${plant.id} turns ${plant.scenario} red`, async () => {
      await assert.rejects(SCENARIOS[plant.scenario](plant), assert.AssertionError)
      takePageErrors()
    })
  }
})
