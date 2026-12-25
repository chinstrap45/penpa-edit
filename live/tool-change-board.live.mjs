// A change of tool on `solve.html`, made in each way below, draws nothing over the grid or its border ink.
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { afterChange, animationsDone, newBoardSolveLink, openSolvePage, recentCard, useBrowser, useTool, waitForTool } from './page.mjs'

const browser = useBrowser()

// At least half the thick border line, which is drawn centred on the outer cells' edge.
const BORDER_INK_PX = 3

const LINE = { mode: 'line', submode: '1' }
const CORNER = { mode: 'sudoku', submode: '2' }
const NORMAL = { mode: 'sudoku', submode: '1' }
const SURFACE = { mode: 'surface', submode: null }

// Runs in the page: from now until `__stopWatch()`, notes in every frame each element drawn over the visible grid, its border
// ink included, that was not drawn there when the watch began. A frame is read, not the settled page, so something that fades out
// again is seen. The white margin round the grid is left to the tool cue (#957).
function watchOverBoardInPage (inkPx) {
  const body = document.querySelector('section[aria-label="Board"] .ui-body')
  const drawnOver = () => {
    const view = body.getBoundingClientRect()
    const grid = engine.getGridArea()
    const [left, right] = [Math.max(view.left, grid.left - inkPx), Math.min(view.right, grid.right + inkPx)]
    const [top, bottom] = [Math.max(view.top, grid.top - inkPx), Math.min(view.bottom, grid.bottom + inkPx)]
    return [...document.body.querySelectorAll('*')].filter((node) => {
      const r = node.getBoundingClientRect()
      return r.width > 0 && r.height > 0 && r.left < right && r.right > left && r.top < bottom && r.bottom > top &&
        node.checkVisibility({ opacityProperty: true, visibilityProperty: true })
    })
  }
  const before = new Set(drawnOver())
  const added = new Set()
  let frame
  const read = () => {
    drawnOver().filter((node) => !before.has(node)).forEach((node) => added.add(`${node.tagName.toLowerCase()}.${node.getAttribute('class') ?? ''} "${node.textContent.trim().slice(0, 40)}"`))
    frame = requestAnimationFrame(read)
  }
  read()
  window.__stopWatch = () => {
    cancelAnimationFrame(frame)
    return [...added]
  }
}

describe('a tool change', () => {
  let opened
  before(async () => { opened = await openSolvePage(browser(), await newBoardSolveLink(browser(), ['Line Normal'])) })
  after(async () => { await opened?.context.close() })

  const mode = () => opened.page.getByRole('region', { name: 'Mode' })

  async function assertNothingDrawn (change, want) {
    const { page } = opened
    await page.evaluate(watchOverBoardInPage, BORDER_INK_PX)
    await change(page)
    await waitForTool(page, want)
    await afterChange(page)
    assert.deepEqual(await page.evaluate(() => window.__stopWatch()), [])
  }

  // Pins Line then Sudoku Corner, and starts from the unpinned Sudoku Normal, the pins last left at Sudoku Corner.
  async function start () {
    const { page } = opened
    await page.evaluate((pins) => window.pinList.list.replace(pins), [LINE, CORNER].map((t) => ({ ...t, style: null })))
    for (const tool of [CORNER, NORMAL]) await useTool(page, tool)
    await page.evaluate(() => document.activeElement?.blur())
    await animationsDone(page)
  }

  const WAYS = {
    'a pinned chip\'s click': { want: CORNER, change: (page) => page.getByRole('region', { name: 'Pinned' }).locator('.ui-chip-main').nth(1).click() },
    'a pin\'s jump key': { want: CORNER, change: (page) => page.keyboard.press('x') },
    Tab: { want: LINE, change: (page) => page.keyboard.press('Tab') },
    'the wheel': { want: LINE, change: (page) => page.mouse.wheel(0, 100) },
    'a Recent chip': {
      want: SURFACE,
      ready: async (page) => {
        for (const tool of [SURFACE, NORMAL]) await useTool(page, tool)
        await animationsDone(page)
      },
      change: (page) => recentCard(page).getByRole('button', { name: /^Surface/ }).first().click()
    },
    'the Mode list': {
      want: LINE,
      ready: async () => {
        await mode().getByRole('combobox', { name: 'Tool' }).click()
        await mode().getByRole('button', { name: 'Everything', exact: true }).click()
      },
      change: () => mode().locator(`[role=treeitem][data-mode="${LINE.mode}"][data-submode="${LINE.submode}"]`).click()
    }
  }

  for (const [name, { want, change, ready }] of Object.entries(WAYS)) {
    it(`by ${name} draws nothing over the board`, async () => {
      await start()
      await ready?.(opened.page)
      await assertNothingDrawn(change, want)
    })
  }
})
