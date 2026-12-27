// What an iPhone needs of the phone page: Back with no `CloseWatcher`, nothing selected or offered by a held finger, the notch and
// home bar kept clear, and its home screen icon. Live, since only a browser moves through history, lays out and holds a finger.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { afterChange, useBrowser } from './page.mjs'
import { boardLink, centreOfCell, key, openPhone, phoneLink, place, pressBack, sheet, sheetCount, touchOf } from './phone-page.mjs'
import { settleTo } from './settle.mjs'

/* global engine */

const browser = useBrowser()

const open = async (t, options) => openPhone(t, browser(), await boardLink(browser(), { size: 9 }), options)
const digits = (page) => page.evaluate(() => engine.setTool({ mode: 'sudoku', submode: '1' }))
const isOnTools = (page) => page.getByRole('region', { name: 'Tools', exact: true }).isVisible()
const isPicking = (page) => place(page, 'Done').isVisible()

// As on an iPhone, whichever browser runs the test.
const noCloseWatcher = (context) => context.addInitScript(() => { delete window.CloseWatcher })

async function hold (page, touch, row, column) {
  await touch('touchStart', await centreOfCell(page, row, column))
  await settleTo(() => isPicking(page), true)
  await touch('touchEnd')
}

describe('going back with no CloseWatcher, as on an iPhone', () => {
  it('closes a sheet, then the menu under it, then picking, then Tools, one at a time', async (t) => {
    const page = await open(t, { setup: noCloseWatcher })
    await digits(page)
    await hold(page, await touchOf(page), 1, 1)
    await place(page, 'Menu').tap()
    await sheet(page, 'Menu').getByRole('button', { name: 'How to', exact: true }).tap()
    await sheet(page, 'How to').waitFor()
    for (const [left, picking] of [[1, true], [0, true], [0, false]]) {
      await pressBack(page)
      await settleTo(async () => [await sheetCount(page), await isPicking(page)], [left, picking])
    }
    await place(page, 'Tools').tap()
    await settleTo(() => isOnTools(page), true)
    await pressBack(page)
    await settleTo(() => isOnTools(page), false)
  })

  it('leaves nothing behind what a button closed, so the next one back leaves the page', async (t) => {
    const page = await open(t, { setup: noCloseWatcher })
    await place(page, 'Menu').tap()
    await sheet(page, 'Menu').getByRole('button', { name: 'Close' }).tap()
    await place(page, 'Tools').tap()
    await place(page, 'Board').tap()
    await digits(page)
    await hold(page, await touchOf(page), 1, 1)
    await place(page, 'Done').tap()
    await settleTo(() => isPicking(page), false)
    await afterChange(page)
    await settleTo(() => page.evaluate(() => history.state), null)
    await page.goBack()
    assert.equal(page.url(), 'about:blank')
  })
})

describe('a finger held on the phone page', () => {
  it('selects no text and opens no menu, on a cell, a key and a mode\'s sheet, and the rules can still be copied', async (t) => {
    const page = await openPhone(t, browser(), await phoneLink(browser()))
    const offersMenu = (locator) => locator.evaluate((node) => node.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })))
    const styles = (locator) => locator.evaluate((node) => {
      const { userSelect, webkitUserSelect } = getComputedStyle(node)
      // What a touch may do is the element's and its ancestors' together, so the nearest one that says is what counts.
      let at = node
      while (getComputedStyle(at).touchAction === 'auto' && at.parentElement) at = at.parentElement
      return [userSelect || webkitUserSelect, getComputedStyle(at).touchAction]
    })
    const rules = sheet(page, 'Made up')
    assert.equal(await offersMenu(rules.locator('.ph-rules')), true)
    assert.equal((await styles(rules.locator('.ph-rules')))[0], 'text')
    assert.equal(await offersMenu(rules.getByRole('heading')), false)
    assert.deepEqual(await styles(rules), ['none', 'manipulation'])
    await rules.getByRole('button', { name: 'Close' }).tap()
    await settleTo(() => sheetCount(page), 0)

    await digits(page)
    const touch = await touchOf(page)
    await hold(page, touch, 2, 2)
    const { x, y, width, height } = await key(page, '5').boundingBox()
    await touch('touchStart', { x: x + width / 2, y: y + height / 2 })
    await afterChange(page)
    await touch('touchEnd')
    assert.equal(await page.evaluate(() => String(getSelection())), '')
    for (const [node, action] of [[page.locator('.ph-board canvas').first(), 'none'], [key(page, '5'), 'manipulation'], [place(page, 'Menu'), 'manipulation']]) {
      assert.equal(await offersMenu(node), false)
      // A double tap zooms nothing with either of these.
      assert.deepEqual(await styles(node), ['none', action])
    }
  })
})

// An iPhone's notch and home bar, which no headless browser has: the page reads them through these.
const SAFE = { top: 47, right: 0, bottom: 34, left: 0 }
const fakeSafeArea = (page) => page.evaluate((safe) => {
  for (const [side, px] of Object.entries(safe)) document.documentElement.style.setProperty(`--ph-safe-${side}`, `${px}px`)
}, SAFE)

describe('the phone page on a screen with a notch and a home bar', () => {
  it('keeps the board, the bar and a tall sheet clear of them', async (t) => {
    const page = await open(t)
    await fakeSafeArea(page)
    const boxes = () => page.evaluate(() => {
      const box = (node) => node.getBoundingClientRect()
      return {
        board: box(document.querySelector('.ph-board')).top,
        bar: Math.max(...[...document.querySelectorAll('.ph-bar button')].map((node) => box(node).bottom)),
        height: innerHeight
      }
    })
    await settleTo(async () => (await boxes()).board, SAFE.top)
    const { bar, height } = await boxes()
    assert.equal(bar, height - SAFE.bottom)
    await place(page, 'Tools').tap()
    const [tools, barTop] = await page.evaluate(() => [document.querySelector('.ph-tools').getBoundingClientRect().bottom, document.querySelector('.ph-bar').getBoundingClientRect().top])
    assert.ok(tools <= barTop, `the Tools page ends ${tools - barTop} px under the bar`)
    await place(page, 'Board').tap()
    await place(page, 'Menu').tap()
    const body = sheet(page, 'Menu').locator('.ph-sheet-body')
    await body.evaluate((node) => { node.scrollTop = node.scrollHeight })
    const { last, top } = await sheet(page, 'Menu').evaluate((node) => ({
      last: [...node.querySelectorAll('.ph-row')].at(-1).getBoundingClientRect().bottom,
      top: node.getBoundingClientRect().top
    }))
    assert.ok(last <= height - SAFE.bottom, `the last row ends ${height - last} px over the screen's edge`)
    assert.ok(top >= SAFE.top, `the sheet starts ${top} px down`)
  })
})

describe('the phone page on an iPhone\'s home screen', () => {
  it('has a square icon with no see-through parts, which iOS would paint black, and its name and colours', async (t) => {
    const page = await open(t)
    const icon = await page.evaluate(async () => {
      const response = await fetch(document.querySelector('link[rel="apple-touch-icon"]').href)
      const bytes = new DataView(await response.arrayBuffer())
      // A PNG's header: width, height, and at byte 25 its colour type, 2 being red, green and blue alone.
      return [bytes.getUint32(16), bytes.getUint32(20), bytes.getUint8(25)]
    })
    assert.deepEqual(icon, [192, 192, 2])
    const manifest = await page.evaluate(async () => (await fetch(document.querySelector('link[rel="manifest"]').href)).json())
    assert.deepEqual([manifest.name, manifest.display], ['Penpa (chinstrap45 fork)', 'standalone'])
    assert.ok(manifest.theme_color && manifest.background_color)
    assert.notEqual(await page.locator('meta[name="theme-color"]').getAttribute('content'), '')
  })
})
