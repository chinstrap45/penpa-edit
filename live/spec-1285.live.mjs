// The closing check of spec #1285: every screen of the Phone page's own, opened in turn on the built page, is its Lit element, and the desktop
// pages load no Lit. It runs in Chromium as an emulated 412x768 touch screen, so it says nothing about a real phone, its finger, Back or
// vibration, nor about looks (the slices' shots) or times (the slices' figures).
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { DESK_SIZE, makeNumberSolveLink, openPenpa, PENPA_ORIGIN, PHONE_SCREEN, useBrowser, waitForDesk } from './page.mjs'
import { boardLink, centreOfCell, hold, isPicking, key, openMenu, openPhone, phoneLink, pinch, place, pressBack, sheet, sheetCount, tapCell, touchOf } from './phone-page.mjs'
import { settleTo } from './settle.mjs'

/* global engine */

const browser = useBrowser()

const has = (page, tag) => page.locator(tag).count().then((n) => n > 0)
const shown = async (page, tag) => assert.ok(await has(page, tag), `${tag} is on the page`)
const backTo = async (page, count) => { await pressBack(page); await settleTo(() => sheetCount(page), count) }
const row = (page, title, name) => sheet(page, title).getByRole('button', { name, exact: true })

describe('the phone page\'s screens', () => {
  it('are each a Lit element, through one solve', async (t) => {
    const page = await openPhone(t, browser(), await phoneLink(browser(), { size: 9 }))
    await sheet(page, 'Made up').getByText('Shade some cells.').waitFor()
    for (const tag of ['ph-sheet', 'ph-rules', 'ph-bar', 'ph-keypad', 'ph-mode-column']) await shown(page, tag)
    await sheet(page, 'Made up').getByRole('button', { name: 'Close' }).tap()
    await settleTo(() => sheetCount(page), 0)

    await page.evaluate(() => engine.setTool({ mode: 'sudoku', submode: '1' }))
    await key(page, '1').waitFor()
    const keys = await page.locator('.ph-key').elementHandles()
    await hold(page, await touchOf(page), 1, 1)
    await shown(page, 'ph-picking-check')
    await key(page, '5').tap()
    assert.deepEqual(await page.evaluate((nodes) => nodes.map((node) => node.isConnected), keys), keys.map(() => true))
    await pressBack(page)
    await settleTo(() => isPicking(page), false)

    await openMenu(page)
    for (const tag of ['ph-menu', 'ph-replay']) await shown(page, tag)
    for (const [name, title, tag] of [['How to', 'How to', 'ph-howto'], ['Settings', 'Settings', 'ph-settings'],
      ['Open a puzzle link', 'Open a puzzle link', 'ph-link'], ['Recent puzzles', 'Recent puzzles', 'ph-recent'],
      ['Add or remove rows and columns', 'Add or remove rows and columns', 'ph-size']]) {
      await row(page, 'Menu', name).tap()
      await sheet(page, title).waitFor()
      await shown(page, tag)
      await backTo(page, 1)
    }
    await sheet(page, 'Menu').getByRole('button', { name: /^Pause the clock/ }).tap()
    await page.getByRole('region', { name: 'Paused' }).waitFor()
    await shown(page, 'ph-paused')
    await page.getByRole('button', { name: 'Resume', exact: true }).tap()
    await settleTo(() => page.getByRole('region', { name: 'Paused' }).isVisible(), false)

    await place(page, 'Tools').tap()
    const tools = page.getByRole('region', { name: 'Tools', exact: true })
    await tools.waitFor()
    await shown(page, 'ph-tools')
    await tools.getByRole('button', { name: /^Presets/ }).first().tap()
    await sheet(page, 'Presets').waitFor()
    await shown(page, 'ph-presets')
    await backTo(page, 0)
    await pressBack(page)
    await settleTo(() => tools.isVisible(), false)

    await place(page, 'Try').tap()
    await page.getByRole('group', { name: 'Trial' }).getByRole('button', { name: 'Discard', exact: true }).tap()
    await shown(page, 'ph-trial')

    await pinch(await touchOf(page), await centreOfCell(page, 4, 4), { times: 2 })
    await shown(page, 'ph-fit')
    await place(page, 'Fit').tap()
    await settleTo(() => place(page, 'Fit').isVisible(), false)
  })

  it('show the solved time, and take the board\'s place with no puzzle', async (t) => {
    const solved = await openPhone(t, browser(), await makeNumberSolveLink(browser()))
    await solved.evaluate(() => engine.setTool({ mode: 'number', submode: '1' }))
    await tapCell(solved, 0, 1)
    await key(solved, '2').tap()
    await sheet(solved, 'Puzzle solved').waitFor()
    await backTo(solved, 0)
    await solved.getByRole('timer', { name: 'Solved in' }).waitFor()
    await shown(solved, 'ph-solved-time')

    const { context, page } = await openPenpa(browser(), '', { phone: true, served: true, contextOptions: PHONE_SCREEN })
    t.after(() => context.close())
    await page.getByRole('heading', { name: 'No puzzle here yet' }).waitFor()
    await shown(page, 'ph-message')
    await shown(page, 'ph-link')
  })

  it('leave the desktop pages without Lit', async (t) => {
    const phone = await openPhone(t, browser(), await boardLink(browser(), { size: 9 }))
    assert.equal(await phone.evaluate(() => typeof window.lit), 'object')
    const desktop = await phone.context().newPage()
    await desktop.setViewportSize(DESK_SIZE.viewport)
    await desktop.goto(`${PENPA_ORIGIN}/solve.html${await boardLink(browser(), { size: 9 })}`)
    await waitForDesk(desktop)
    assert.equal(await desktop.evaluate(() => typeof window.lit), 'undefined')
  })
})
