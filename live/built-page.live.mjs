// The engine on a page built without Penpa+'s controls (#923): the keys and link fields it used to read off a control
// now come from the tool table and the puzzle. Driven on `solve.html` with real keys.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { linkFromNewBoard, openPenpa, openSolvePage, puzzleSolveLinkInPage, setTool, useBrowser } from './page.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const boardLink = (fields = {}) => linkFromNewBoard(browser(), puzzleSolveLinkInPage, { title: '', author: '', rules: '', tabs: [], size: 4, ...fields })

async function withSolvePage (link, act) {
  const { context, page } = await openSolvePage(browser(), link)
  try {
    await page.evaluate(() => engine.ready)
    return await act(page)
  } finally {
    await context.close()
  }
}

const tool = (page) => page.evaluate(() => engine.getTool())

describe('keys on a page with no mode buttons', () => {
  it('a digit picks a Surface colour', async () => {
    await withSolvePage(await boardLink(), async (page) => {
      await setTool(page, { mode: 'surface', style: 1 })
      await page.keyboard.press('2')
      await settleTo(async () => (await tool(page)).style, 8)
    })
  })

  it('Tab goes through the link\'s Tab set, sub-mode included', async () => {
    await withSolvePage(await boardLink({ tabs: ['Surface', 'Line Diagonal'] }), async (page) => {
      await setTool(page, { mode: 'line', submode: '1' })
      await setTool(page, { mode: 'surface' })
      await page.keyboard.press('Tab')
      await settleTo(async () => { const { mode, submode } = await tool(page); return `${mode}/${submode}` }, 'line/2')
    })
  })

  it('F4 covers the board and uncovers it', async () => {
    await withSolvePage(await boardLink(), async (page) => {
      await page.keyboard.press('F4')
      await settleTo(() => page.evaluate(() => engine.getTimer().covered), true)
      await page.keyboard.press('F4')
      await settleTo(() => page.evaluate(() => engine.getTimer().covered), false)
    })
  })
})

describe('a link\'s genre tags on a page with no tag picker', () => {
  const tagged = (tags) => linkFromNewBoard(browser(), ({ tags }) => {
    create_newboard()
    pu.user_tags = tags
    const url = pu.maketext_solve()
    return url.slice(url.indexOf('#'))
  }, { tags })

  it('keeps the listed tags, in the list\'s order, as the picker gave them back', async () => {
    await withSolvePage(await tagged(['thermo', 'no such tag', 'classic']), async (page) => {
      const listed = await page.evaluate(() => penpa_tags.options_groups.flatMap((group) => penpa_tags.options[group]))
      assert.deepEqual(await page.evaluate(() => pu.user_tags), listed.filter((tag) => ['thermo', 'classic'].includes(tag)))
    })
  })

  it('turns the shortcut keys off for an alphabet puzzle', async () => {
    await withSolvePage(await tagged(['alphabet']), async (page) => {
      assert.equal(await page.evaluate(() => UserSettings.shortcuts_enabled), false)
    })
  })
})

describe('a competitive link on a page with no Undo button', () => {
  it('takes no Ctrl+Z', async () => {
    const link = await linkFromNewBoard(browser(), () => {
      create_newboard()
      const url = pu.maketext_compsolve()
      return url.slice(url.indexOf('#'))
    })
    await withSolvePage(link, async (page) => {
      await setTool(page, { mode: 'surface', style: 1 })
      await page.evaluate(() => { pu.undoredo_counter++; pu.set_surface(pu.centerlist[0], 1); pu.redraw() })
      await page.keyboard.press('Control+z')
      assert.equal(await page.evaluate(() => Object.keys(pu.pu_a.surface).length), 1)
    })
  })
})

describe('a Setter page opened with no link', () => {
  it('starts on a 10 by 10 square grid, as index.html\'s New grid boxes read', async () => {
    const { context, page } = await openPenpa(browser(), '', { edit: true })
    try {
      assert.deepEqual(await page.evaluate(() => [pu.gridtype, pu.nx0, pu.ny0]), ['square', 10, 10])
    } finally {
      await context.close()
    }
  })
})
