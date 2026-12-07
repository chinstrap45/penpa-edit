// `edit.html` is tinted amber while the Solution layer is drawn (#783): the desk, the top bar, the cards and their title bars. The board
// keeps its fill, and `solve.html` is never tinted.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { addContrastHelpers, animationsDone, newBoardSolveLink, openPenpa, openSolvePage, setTheme, setTool, useBrowser, waitForDesk, DESK_SIZE } from './page.mjs'
import { clickCell } from './replay.mjs'
import { settleTo } from './settle.mjs'
import { editLinkOfNewBoard, reopen, savedIndexOf } from './setter-page.mjs'

const browser = useBrowser()

// The values Chris approved (#783), each surface's plain colour mixed with the amber.
const AMBER = 'oklch(0.75 0.15 70)'
const mix = (colour, percent) => `color-mix(in oklch, ${colour} ${percent}%, ${AMBER})`
const TINTED = {
  light: { desk: mix('#e7e4dc', 82), card: mix('#fbfaf7', 93), head: mix('#ece8de', 80), bar: mix('#2b2f38', 72), board: 'oklch(1 0 0)', filled: 'oklch(0.55 0.14 60)' },
  dark: { desk: mix('#16181d', 73), card: mix('#22252c', 85), head: mix('#2b2f38', 67), bar: mix('#2b2f38', 58), board: '#22252c', filled: 'oklch(0.55 0.14 60)' }
}
const PLAIN = {
  light: { desk: '#e7e4dc', card: '#fbfaf7', head: '#ece8de', bar: '#2b2f38', board: 'oklch(1 0 0)' },
  dark: { desk: '#16181d', card: '#22252c', head: '#2b2f38', bar: '#2b2f38', board: '#22252c' }
}

const SURFACES = { desk: '.ui-desk', card: '.ui-card-mouse', head: '.ui-card-mouse .ui-head', bar: '.ui-bar', board: '.ui-card-board', filled: '.ui-layer[aria-checked="true"]' }

// The surfaces whose painted background is not `want`'s colour, each as `name: got`. One 8-bit step of rounding is allowed.
const wrongSurfaces = (page, want) => page.evaluate(({ surfaces, want }) => {
  const { parse } = window.__helpers()
  return Object.entries(want).flatMap(([name, colour]) => {
    const got = parse(getComputedStyle(document.querySelector(surfaces[name])).backgroundColor)
    return parse(colour).every((value, i) => Math.abs(value - got[i]) <= 1) ? [] : [`${name}: ${got}`]
  })
}, { surfaces: SURFACES, want })

async function assertLayer (page, layer, theme, message) {
  await settleTo(() => page.evaluate(() => engine.getLayer()), layer, message)
  await animationsDone(page)
  await settleTo(() => wrongSurfaces(page, (layer === 'solution' ? TINTED : PLAIN)[theme]), [], `${message}: the ${theme} colours of the ${layer} layer`)
}

const switchTo = (page, name) => page.getByRole('radio', { name, exact: true }).click()

describe('the Setter page\'s Solution tint', () => {
  for (const theme of ['light', 'dark']) {
    it(`is on exactly while the Solution layer is drawn, by button, F2, F3, a middle click and a reload, and leaves the board's fill (${theme})`, async (t) => {
      const link = await editLinkOfNewBoard(browser(), { columns: 6 })
      const { context, page } = await openPenpa(browser(), link, { edit: true, contextOptions: DESK_SIZE })
      t.after(() => context.close())
      await waitForDesk(page)
      await addContrastHelpers(page)
      await setTheme(page, theme)
      await assertLayer(page, 'problem', theme, 'as opened')
      await switchTo(page, 'Solution')
      await assertLayer(page, 'solution', theme, 'after the Solution button')
      await switchTo(page, 'Problem')
      await assertLayer(page, 'problem', theme, 'after the Problem button')
      await page.keyboard.press('F3')
      await assertLayer(page, 'solution', theme, 'after F3')
      await page.keyboard.press('F2')
      await assertLayer(page, 'problem', theme, 'after F2')
      // Penpa+'s middle click switches layers only with its setting on.
      await page.evaluate(() => engine.setSetting('mousemiddle_button', 2))
      await page.locator('.ui-card-board #canvas').click({ button: 'middle' })
      await assertLayer(page, 'solution', theme, 'after a middle click')

      await switchTo(page, 'Solution')
      await setTool(page, { mode: 'number', submode: '1' })
      await clickCell(page, 7)
      await page.keyboard.press('5')
      await settleTo(async () => (await savedIndexOf(page))?.length, 1)
      await page.evaluate(() => engine.savedPuzzles.whenWritten())
      await reopen(page, page.url().split('#')[0])
      await addContrastHelpers(page)
      await assertLayer(page, 'solution', theme, 'after a reload on Solution')
    })
  }

  it('is never on solve.html', async (t) => {
    const { context, page } = await openSolvePage(browser(), await newBoardSolveLink(browser()))
    t.after(() => context.close())
    await page.keyboard.press('F3')
    await setTheme(page, 'dark')
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains('ui-solution-layer')), false)
  })
})
