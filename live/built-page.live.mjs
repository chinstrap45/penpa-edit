import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { boardSizeInPage, openPenpa, openSolvePage, replayingInPage, setTool, shadedCellsInPage, useBrowser, userTagsInPage } from './page.mjs'
import { settleTo } from './settle.mjs'
import { competitiveLinkInPage, linkFromNewBoard, puzzleSolveLinkInPage, shadeFirstCellInPage, taggedSolveLinkInPage, unmarkedReplayLinkInPage } from './boards.mjs'

const browser = useBrowser()

const boardLink = (fields = {}) => linkFromNewBoard(browser(), puzzleSolveLinkInPage, { title: '', author: '', rules: '', tabs: [], size: 4, ...fields })

async function onPage (link, act, options = {}) {
  const open = options.edit || options.bare ? openPenpa : openSolvePage
  const { context, page } = await open(browser(), link, { served: true, ...options })
  try {
    if (!options.bare) await page.evaluate(() => engine.ready)
    return await act(page)
  } finally {
    await context.close()
  }
}

const tool = (page) => page.evaluate(() => engine.getTool())

const tagged = (tags) => linkFromNewBoard(browser(), taggedSolveLinkInPage, { tags })

const SCENARIOS = {
  digit: async () => onPage(await boardLink(), async (page) => {
    await setTool(page, { mode: 'surface', style: 1 })
    await page.keyboard.press('2')
    await settleTo(async () => (await tool(page)).style, 8)
  }),

  pause: async () => onPage(await boardLink(), async (page) => {
    await page.keyboard.press('F4')
    await settleTo(() => page.evaluate(() => engine.getTimer().covered), true)
    await page.keyboard.press('F4')
    await settleTo(() => page.evaluate(() => engine.getTimer().covered), false)
  }),

  tags: async () => onPage(await tagged(['thermo', 'no such tag', 'classic']), async (page) => {
    const listed = await page.evaluate(() => penpa_tags.options_groups.flatMap((group) => penpa_tags.options[group]))
    assert.deepEqual(await page.evaluate(userTagsInPage), listed.filter((tag) => ['thermo', 'classic'].includes(tag)))
  }),

  alphabet: async () => onPage(await tagged(['alphabet']), async (page) => {
    assert.equal(await page.evaluate(() => UserSettings.shortcuts_enabled), false)
  }),

  contest: async () => {
    const link = await linkFromNewBoard(browser(), competitiveLinkInPage)
    await onPage(link, async (page) => {
      await setTool(page, { mode: 'surface', style: 1 })
      await page.evaluate(shadeFirstCellInPage)
      await page.keyboard.press('Control+z')
      assert.equal(await page.evaluate(shadedCellsInPage), 1)
    })
  },

  replay: async () => {
    const link = await linkFromNewBoard(browser(), unmarkedReplayLinkInPage)
    // `openPenpa` waits for no desk, which a link that does not open never shows.
    await onPage(link, async (page) => {
      await assert.doesNotReject(page.evaluate(() => engine.ready))
      assert.equal(await page.evaluate(replayingInPage), true)
    }, { bare: true, solve: true })
  },

  newGrid: async () => onPage(await tagged(['starbattle']), async (page) => {
    // The new grid is kept in Saved puzzles and the page reloads on it.
    await Promise.all([page.waitForEvent('load'), page.evaluate(() => { engine.newGrid('square', {}) })])
    await page.waitForFunction(() => window.engine)
    await page.evaluate(() => engine.ready)
    assert.deepEqual(await page.evaluate(userTagsInPage), ['starbattle'])
  }, { edit: true }),

  blank: async () => onPage('', async (page) => {
    assert.deepEqual(await page.evaluate(boardSizeInPage), ['square', 10, 10])
  }, { edit: true })
}

const NAMES = {
  digit: 'picks a Surface colour with a digit',
  pause: 'covers the board and uncovers it with F4',
  tags: 'keeps a link\'s listed genre tags, in the list\'s order, as the picker gave them back',
  alphabet: 'turns the shortcut keys off for an alphabet puzzle',
  contest: 'takes no Ctrl+Z on a competitive link',
  replay: 'opens a replay link',
  newGrid: 'keeps the genre tags through New grid',
  blank: 'starts a Setter page with no link on a 10 by 10 square grid, as Penpa+\'s New grid boxes read'
}

describe('a page built without Penpa+\'s controls', () => {
  for (const [name, title] of Object.entries(NAMES)) {
    it(title, SCENARIOS[name])
  }
})
