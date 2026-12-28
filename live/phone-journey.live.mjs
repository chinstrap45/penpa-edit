// One solve on the phone page from the first tap to leaving it and coming back, by touch: each part has a file of its own
// (live/phone*.live.mjs), and only here do they follow each other on one puzzle. Live, since Node lays out no page and keeps no progress.
// It runs in an emulated touch screen, so it says nothing about a real phone: how a finger, a hold, its vibration, Android's Back or an
// installed app behave on Android or an iPhone.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readEngineState } from './canonical-state.mjs'
import { DESK_SIZE, PENPA_ORIGIN, shadedCellIndices, useBrowser, waitForDesk } from './page.mjs'
import { cellSize, centreOfCell, foreignInPage, key, mode, modeNames, openPhone, phoneLink, pinch, place, sheet, sheetCount, tapCell, touchOf } from './phone-page.mjs'
import { settleTo } from './settle.mjs'

/* global engine */

const browser = useBrowser()

const digitsOf = async (page) => Object.values((await page.evaluate(readEngineState)).pu_a.number).map(([text]) => text).sort()
const toolsPage = (page) => page.getByRole('region', { name: 'Tools', exact: true })
const foreign = (page) => page.evaluate(foreignInPage)

describe('a solve on the phone page', () => {
  it('goes from the rules to marks, a Try, another puzzle and back, with nothing lost and nothing of the desktop', async (t) => {
    const link = await phoneLink(browser(), { size: 9 })
    const page = await openPhone(t, browser(), link)
    await sheet(page, 'Made up').getByText('Shade some cells.').waitFor()
    await sheet(page, 'Made up').getByRole('button', { name: 'Close' }).tap()
    await settleTo(() => sheetCount(page), 0)
    assert.deepEqual(await foreign(page), [])

    // A tool pinned on the Tools page and another chosen there, then digits in two cells held together and in one alone.
    await place(page, 'Tools').tap()
    await toolsPage(page).getByRole('button', { name: 'Edit', exact: true }).tap()
    await toolsPage(page).getByRole('group', { name: 'Shading and colour', exact: true }).getByRole('button', { name: 'Shading and colour', exact: true }).tap()
    const pin = toolsPage(page).getByRole('button', { name: 'Pin Shade cells', exact: true })
    if (await pin.getAttribute('aria-pressed') !== 'true') await pin.tap()
    await settleTo(() => pin.getAttribute('aria-pressed'), 'true')
    await toolsPage(page).getByRole('button', { name: 'Done', exact: true }).tap()
    await toolsPage(page).getByRole('textbox', { name: 'Search tools' }).fill('Digits')
    await toolsPage(page).getByRole('region', { name: 'Found' }).getByRole('button', { name: 'Digits', exact: true }).tap()
    await settleTo(() => toolsPage(page).isVisible(), false)
    assert.ok((await modeNames(page)).includes('Shade cells'), 'the pinned tool is beside the keys')

    // Two cells held together, then one tapped alone, which starts a new selection.
    const touch = await touchOf(page)
    await touch('touchStart', await centreOfCell(page, 4, 4))
    await settleTo(() => place(page, 'Done').isVisible(), true)
    await touch('touchEnd')
    await tapCell(page, 6, 2)
    await key(page, '7').tap()
    await settleTo(() => digitsOf(page), ['7', '7'])
    await tapCell(page, 0, 0)
    await key(page, '5').tap()
    await settleTo(() => digitsOf(page), ['5', '7', '7'])
    await place(page, 'Undo').tap()
    await settleTo(() => digitsOf(page), ['7', '7'])
    await place(page, 'Redo').tap()
    await settleTo(() => digitsOf(page), ['5', '7', '7'])

    // Shade by a drag the browser reports in two events, zoomed in and back out.
    await mode(page, 'Shade cells').tap()
    await settleTo(() => mode(page, 'Shade cells').getAttribute('aria-pressed'), 'true')
    await touch('touchStart', await centreOfCell(page, 8, 0))
    await touch('touchMove', await centreOfCell(page, 8, 3))
    await touch('touchEnd')
    await settleTo(async () => (await shadedCellIndices(page)).length, 4)
    const fitted = await cellSize(page)
    await pinch(touch, await centreOfCell(page, 4, 4), { times: 2 })
    assert.ok(await cellSize(page) > fitted * 1.5)
    await place(page, 'Fit').tap()
    await settleTo(() => cellSize(page), fitted)

    // A Try that is thrown away leaves what was there.
    await place(page, 'Try').tap()
    await tapCell(page, 7, 7)
    await settleTo(async () => (await shadedCellIndices(page)).length, 5)
    await page.getByRole('group', { name: 'Trial' }).getByRole('button', { name: 'Discard', exact: true }).tap()
    await settleTo(async () => (await shadedCellIndices(page)).length, 4)
    const marked = [await digitsOf(page), await shadedCellIndices(page)]

    // Another puzzle pasted in the menu, and Back to this one.
    await place(page, 'Menu').tap()
    await sheet(page, 'Menu').getByRole('button', { name: 'Open a puzzle link' }).tap()
    await page.getByRole('textbox', { name: 'Puzzle link' }).fill('https://puzz.link/p?nurikabe/5/5/1g2g3')
    await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Open', exact: true }).tap()])
    await page.evaluate(() => window.phoneReady)
    await settleTo(() => page.evaluate(() => engine.getInfo().title), 'Nurikabe 5×5')
    await Promise.all([page.waitForEvent('load'), page.evaluate(() => { history.back() })])
    await page.evaluate(() => window.phoneReady)
    assert.deepEqual([await digitsOf(page), await shadedCellIndices(page)], marked)
    assert.equal(await sheetCount(page), 0, 'the rules are not shown again')
    assert.deepEqual(await foreign(page), [])

    // The desktop page on the same link has the same progress.
    const desktop = await page.context().newPage()
    await desktop.setViewportSize(DESK_SIZE.viewport)
    await desktop.goto(`${PENPA_ORIGIN}/solve.html${link}`)
    await waitForDesk(desktop)
    await settleTo(async () => [await digitsOf(desktop), await shadedCellIndices(desktop)], marked)
  })
})
