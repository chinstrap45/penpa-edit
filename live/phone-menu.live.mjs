// The phone page's menu, by touch. Live, since only a browser stacks dialogs, sends Back and lays out a sheet that scrolls. A page opening
// is the dear part, so a test asks what it can of the one it has.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { addContrastHelpers, afterChange, allowClipboard, PHONE_HEIGHTS, readClipboard, savedSetting, selectedCells, textRatio, typedDigits, UPSTREAM_PAGE, useBrowser, WCAG_AA_TEXT, WCAG_GRAPHIC } from './page.mjs'
import { boardLink, cellSize, centreOfCell, FINGER_PX, hold, isPicking, key, openMenu, openPhone, phoneLink, pinch, place, pressBack, sheet, sheetCount, tapCell, touchOf, waitForBar, waitForTheme } from './phone-page.mjs'
import { refuseWritesInPage } from './setter-page.mjs'
import { settleTo } from './settle.mjs'
import { inWebKit, inWebKitRun } from './webkit.mjs'

/* global engine */

const browser = useBrowser()

const SIZE = 'Add or remove rows and columns'
const RESTART = 'Restart the puzzle?'

const open = async (t, fields = { size: 9 }) => openPhone(t, browser(), await boardLink(browser(), fields))
const row = (page, title, name) => sheet(page, title).getByRole('button', { name, exact: true })
const isShown = (page, title) => sheet(page, title).isVisible()
const back = pressBack
const digits = (page) => page.evaluate(() => engine.setTool({ mode: 'sudoku', submode: '1' }))
const pausedCover = (page) => page.getByRole('region', { name: 'Paused' })
const clockRow = (page, word) => sheet(page, 'Menu').getByRole('button', { name: new RegExp(`^${word} the clock \\d\\d:\\d\\d$`) })
async function pauseByMenu (page) {
  await openMenu(page)
  await clockRow(page, 'Pause').tap()
  await pausedCover(page).waitFor()
}

describe('Back in the phone page\'s menu', () => {
  it('closes what the menu opened, then the menu, then picking or Tools, one at a time', async (t) => {
    const page = await openPhone(t, browser(), await phoneLink(browser()))
    await back(page)
    await settleTo(() => sheetCount(page), 0)
    await digits(page)
    await hold(page, await touchOf(page), 1, 1)
    await openMenu(page)
    const OPENED = { Rules: 'Made up', [SIZE]: SIZE, 'How to': 'How to', Settings: 'Settings', Restart: RESTART }
    for (const [name, title] of Object.entries(OPENED)) {
      await row(page, 'Menu', name).tap()
      await sheet(page, title).waitFor()
      assert.equal(await isShown(page, 'Menu'), false, `${name}: the menu is out of sight`)
      await (name === 'Rules' ? sheet(page, title).getByRole('button', { name: 'Close' }).tap() : back(page))
      await settleTo(async () => [await isShown(page, 'Menu'), await sheetCount(page)], [true, 1], `${name}: the menu alone is back`)
    }
    await back(page)
    await settleTo(() => sheetCount(page), 0)
    assert.equal(await isPicking(page), true)
    await back(page)
    await settleTo(() => isPicking(page), false)

    const isOnTools = () => page.getByRole('region', { name: 'Tools', exact: true }).isVisible()
    await place(page, 'Tools').tap()
    await openMenu(page)
    await row(page, 'Menu', 'Settings').tap()
    await row(page, 'Settings', 'Clear this puzzle\'s saved progress').tap()
    for (const [closed, left] of [['Clear this puzzle\'s saved progress?', 2], ['Settings', 1], ['Menu', 0]]) {
      await sheet(page, closed).waitFor()
      await back(page)
      await settleTo(() => sheetCount(page), left, `${closed} alone is closed`)
      assert.equal(await isOnTools(), true)
    }
    await back(page)
    await settleTo(isOnTools, false)
  })
})

describe('the sheets of the phone page\'s menu', () => {
  it('have their rows in order, each of the menu\'s with an icon, and fit or scroll with Close in reach, in both themes', async (t) => {
    const page = await open(t)
    await addContrastHelpers(page)
    await openMenu(page)
    const names = (title) => sheet(page, title).locator('.ph-row-name').allInnerTexts()
    // Safari has no `vibrate`, and Settings then offers no choice of it.
    const vibration = inWebKitRun() ? [] : ['Vibration']
    assert.deepEqual(await names('Menu'), ['Rules', 'Pause the clock', 'Theme', 'Row and column numbers', 'Open a puzzle link', 'Recent puzzles', 'Copy replay link', SIZE, 'Open in Penpa+', 'How to', 'Settings', 'Restart'])
    const icons = sheet(page, 'Menu').locator('.ph-row > .ph-row-icon:first-child[aria-hidden="true"]')
    assert.equal(await icons.count(), 12)

    async function check (title, where) {
      const box = await sheet(page, title).boundingBox()
      const close = await sheet(page, title).getByRole('button', { name: 'Close' }).boundingBox()
      assert.ok(box.y >= 0 && box.y + box.height === 768 && close.y >= box.y && close.y + close.height <= 768, `${where}: Close is on the screen`)
      const cut = await sheet(page, title).evaluate((node) => [node.querySelector('.ph-sheet-body'), ...node.querySelectorAll('.ph-row')].filter((part) => part.scrollWidth > part.clientWidth).map((part) => part.textContent))
      assert.deepEqual(cut, [], `${where}: nothing is wider than the sheet`)
      const texts = sheet(page, title).locator('.ph-row-name, .ph-choice, .ph-sheet-heading, .ph-select, .ui-help, .ui-settings-about p, dt, dd')
      const ratios = await Promise.all((await texts.all()).map(textRatio))
      assert.ok(Math.min(...ratios) >= WCAG_AA_TEXT, `${where}: ${ratios}`)
    }
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme })
      await waitForTheme(page, colorScheme === 'dark')
      await check('Menu', `Menu, ${colorScheme}`)
      const ratios = await Promise.all((await icons.all()).map(textRatio))
      assert.ok(Math.min(...ratios) >= WCAG_GRAPHIC, `${colorScheme} icons: ${ratios}`)
      for (const title of ['How to', 'Settings']) {
        await row(page, 'Menu', title).tap()
        await sheet(page, title).waitFor()
        await check(title, `${title}, ${colorScheme}`)
        assert.doesNotMatch(await sheet(page, title).innerText(), /\bmodes?\b|\bSurface\b|\bSpecial\b/, `${title} calls a tool what the page calls it`)
        if (title === 'Settings') {
          assert.ok(await sheet(page, title).locator('.ph-sheet-body').evaluate((node) => node.scrollHeight > node.clientHeight), 'Settings scrolls')
          assert.deepEqual(await names(title), ['Sudoku centre marks', 'Sudoku digits', 'Outline on text', 'Custom colours', 'Board brightness in the dark theme', 'Crop a blank border', ...vibration,
            'Conflict detection', 'Check pencil marks', 'Any colour matches a green line', 'Star battle dots', 'Save progress in this browser', 'Ask before leaving the page',
            'Clear this puzzle\'s saved progress', 'Export settings', 'Import settings'])
        }
        await back(page)
        await settleTo(() => isShown(page, 'Menu'), true)
      }
    }

    // A choice is there when the sheet is opened again.
    const inSettings = (role, name) => sheet(page, 'Settings').getByRole(role, { name })
    await row(page, 'Menu', 'Settings').tap()
    await inSettings('switch', 'Check pencil marks').tap()
    await inSettings('combobox', 'Conflict detection').selectOption('Off for this puzzle')
    assert.equal(await sheet(page, 'Settings').getByText('This puzzle only').isVisible(), true)
    await back(page)
    await sheet(page, 'Menu').getByRole('switch', { name: 'Row and column numbers' }).tap()
    await row(page, 'Menu', 'Settings').tap()
    assert.deepEqual(await page.evaluate(() => { const { check_pencil_marks: pencil, conflict_detection: conflicts } = engine.getSettings(); return [pencil, conflicts] }), [true, 2])
    assert.equal(await inSettings('switch', 'Check pencil marks').isChecked(), true)
    assert.equal(await inSettings('combobox', 'Conflict detection').locator('option:checked').innerText(), 'Off for this puzzle')
    const numbers = sheet(page, 'Settings').getByRole('region', { name: 'Row and column numbers' })
    assert.equal(await numbers.getByRole('switch', { name: 'Number the inner grid only' }).isChecked(), true, 'the numbers\' own rows are there once they are on, under the switch\'s name')
  })
})

describe('the phone page\'s menu', () => {
  it('shows every row to Restart with no scrolling, each large enough for a finger', async (t) => {
    const page = await open(t)
    for (const height of PHONE_HEIGHTS) {
      await page.setViewportSize({ width: 412, height })
      await waitForBar(page, height)
      for (const colorScheme of ['light', 'dark']) {
        await page.emulateMedia({ colorScheme })
        await waitForTheme(page, colorScheme === 'dark')
        await openMenu(page)
        const seen = await sheet(page, 'Menu').evaluate((node, least) => {
          const body = node.querySelector('.ph-sheet-body')
          return {
            scrolls: body.scrollHeight - body.clientHeight,
            small: [...body.querySelectorAll('.ph-row')].filter((row) => row.getBoundingClientRect().height < least).map((row) => row.textContent)
          }
        }, FINGER_PX)
        assert.deepEqual(seen, { scrolls: 0, small: [] }, `412x${height}, ${colorScheme}`)
        const { y, height: tall } = await row(page, 'Menu', 'Restart').boundingBox()
        assert.ok(y + tall <= height, `412x${height}: Restart ends at ${y + tall}`)
        await back(page)
        await settleTo(() => sheetCount(page), 0)
      }
    }
  })

  for (const [height, colorScheme] of [[PHONE_HEIGHTS[0], 'light'], [PHONE_HEIGHTS[1], 'dark']]) {
    it(`ends a polygon begun when it restarts the puzzle, so the next one is drawn, at 412x${height} in ${colorScheme}`, async (t) => {
      const page = await open(t)
      await page.emulateMedia({ colorScheme })
      await page.setViewportSize({ width: 412, height })
      await waitForBar(page, height)
      const touch = await touchOf(page)
      const corner = async (row, column) => {
        const [{ x, y }, half] = [await centreOfCell(page, row, column), await cellSize(page) / 2]
        return { x: x + half, y: y + half }
      }
      const tapCorner = async (row, column) => {
        const { x, y } = await corner(row, column)
        await page.touchscreen.tap(x, y)
        await afterChange(page)
      }
      const polygons = () => page.evaluate(() => readEngineState().pu_a.polygon.map((points) => points.length))
      await page.evaluate(() => engine.setTool({ mode: 'special', submode: 'polygon' }))
      await tapCorner(1, 1)
      await settleTo(polygons, [2])
      await openMenu(page)
      await row(page, 'Menu', 'Restart').tap()
      await row(page, RESTART, 'Restart puzzle').tap()
      await settleTo(polygons, [])
      // Each move of the finger would throw, which fails the test.
      await touch('touchStart', await corner(2, 2))
      await touch('touchMove', await corner(2, 5))
      await touch('touchEnd')
      await settleTo(async () => (await polygons()).length, 1)
    })
  }

  it('pauses behind a cover and resumes, and Restart asks, then ends the picking and a Try begun on an empty board', async (t) => {
    const page = await open(t)
    const boardShown = () => page.getByRole('region', { name: 'Board', exact: true }).isVisible()
    const cover = pausedCover(page)
    await digits(page)
    await place(page, 'Try').tap()
    await tapCell(page, 0, 0)
    await key(page, '5').tap()
    await settleTo(() => typedDigits(page), ['5'])
    await page.waitForFunction(() => engine.getTimer().seconds >= 1)

    await pauseByMenu(page)
    assert.equal(await sheetCount(page), 0)
    assert.equal(await boardShown(), false)
    assert.equal(await page.evaluate(() => engine.getTimer().paused), true)
    // The engine refuses a finger and an erase on a covered board, whatever a page shows over it.
    assert.deepEqual(await page.evaluate(() => [engine.pressBoard({ x: 100, y: 200 }), engine.tapBoard({ x: 100, y: 200 }), engine.startPicking({ x: 100, y: 200 }), engine.clearCells()]), [false, false, false, false])
    await openMenu(page)
    assert.deepEqual(await Promise.all([SIZE, 'Restart', 'Settings'].map((name) => row(page, 'Menu', name).isDisabled())), [true, true, false])
    await clockRow(page, 'Resume').tap()
    await settleTo(boardShown, true)
    await pauseByMenu(page)
    await cover.getByRole('button', { name: 'Resume' }).tap()
    await settleTo(async () => [await cover.isVisible(), await boardShown(), await page.evaluate(() => engine.getTimer().paused)], [false, true, false])

    await hold(page, await touchOf(page), 2, 2)
    await openMenu(page)
    await row(page, 'Menu', 'Restart').tap()
    await row(page, RESTART, 'Cancel').tap()
    await settleTo(() => isShown(page, 'Menu'), true)
    assert.deepEqual(await typedDigits(page), ['5'])
    await row(page, 'Menu', 'Restart').tap()
    const before = await page.evaluate(() => engine.getTimer().seconds)
    await row(page, RESTART, 'Restart puzzle').tap()
    await settleTo(() => typedDigits(page), [])
    await afterChange(page)
    assert.equal(await sheetCount(page), 0)
    assert.equal(await page.getByRole('group', { name: 'Trial' }).isVisible(), false, 'the Try is over')
    assert.equal(await isPicking(page), false)
    assert.equal(await place(page, 'Tools').isVisible(), true)
    const { seconds, paused } = await page.evaluate(() => engine.getTimer())
    assert.ok(seconds < before && !paused, `the clock is at ${seconds} s, from ${before} s`)
  })

  it('keeps a real keyboard off the paused board, leaving it F4 and the keys of Resume', async (t) => {
    const page = await openPhone(t, browser(), await boardLink(browser(), { size: 9 }), { hasHoldHint: true })
    const isPaused = () => page.evaluate(() => engine.getTimer().paused)
    const onBoard = async () => ({
      digits: await typedDigits(page),
      selected: await selectedCells(page),
      ...await page.evaluate(() => {
        const { historyLength, canRedo } = engine.getState()
        return { historyLength, canRedo, tool: engine.getTool() }
      })
    })
    await digits(page)
    await tapCell(page, 0, 0)
    await page.keyboard.press('5')
    await page.keyboard.press('6')
    // So a redo is there to press.
    await page.keyboard.press('Control+z')
    await settleTo(() => typedDigits(page), ['5'])

    await pauseByMenu(page)
    const before = await onBoard()
    for (const pressed of ['7', 'ArrowRight', '3', 'Delete', 'Backspace', 'Control+z', 'Control+y', ' ', 'Enter', 'z']) {
      await page.evaluate(() => document.activeElement.blur())
      await page.keyboard.press(pressed)
      assert.deepEqual(await onBoard(), before, `'${pressed}' on the paused board`)
    }
    await page.evaluate(() => window.addEventListener('keydown', (e) => { window.escapePrevented = e.defaultPrevented }))
    await page.keyboard.press('Escape')
    assert.equal(await page.evaluate(() => window.escapePrevented), false, 'Escape is the browser\'s')
    assert.deepEqual(await onBoard(), before, 'Escape on the paused board')
    // Ten digits are what end the hint.
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press(String(1 + i % 2))
    }
    assert.equal(await isPaused(), true)

    for (const pressed of ['Enter', ' ']) {
      await pausedCover(page).getByRole('button', { name: 'Resume' }).focus()
      await page.keyboard.press(pressed)
      await settleTo(isPaused, false, `'${pressed}' resumes`)
      await pauseByMenu(page)
    }
    await page.evaluate(() => document.activeElement.blur())
    await page.keyboard.press('F4')
    await settleTo(isPaused, false, 'F4 resumes')
    await page.keyboard.press('8')
    await settleTo(() => typedDigits(page), ['8'])
    assert.equal(await savedSetting(page, 'holdHintDone'), null, 'the digits of a paused board do not count')
  })

  it('changes only the clock\'s text when the clock ticks', async (t) => {
    const page = await open(t)
    await openMenu(page)
    const time = sheet(page, 'Menu').locator('.ph-row-time')
    await time.waitFor()
    const shown = await time.innerText()
    await sheet(page, 'Menu').evaluate((menu) => {
      window.menuChanges = []
      new MutationObserver((records) => window.menuChanges.push(...records))
        .observe(menu, { subtree: true, childList: true, attributes: true, characterData: true })
    })
    await settleTo(async () => await time.innerText() !== shown, true, 'the clock ticks')
    const elsewhere = await page.evaluate(() => window.menuChanges
      .filter(({ target }) => !(target.nodeType === Node.TEXT_NODE ? target.parentElement : target).closest('.ph-row-time'))
      .map(({ type, target }) => `${type} on ${target.nodeName} ${target.className ?? ''}`))
    assert.deepEqual(elsewhere, [])
  })

  it('copies the replay link, changes a zoomed board\'s size, and asks before Penpa+ when nothing is saved or the storage is full', async (t) => {
    const page = await open(t)
    await allowClipboard(page.context())
    const touch = await touchOf(page)
    const fitted = await cellSize(page)
    await pinch(touch, await centreOfCell(page, 4, 4), { times: 2 })
    const fit = page.getByRole('button', { name: 'Fit', exact: true })
    await fit.waitFor()

    await openMenu(page)
    await row(page, 'Menu', 'Copy replay link').tap()
    await sheet(page, 'Menu').getByText('Copied the replay link.').waitFor()
    if (!inWebKit('clipboard-read').skip) assert.match(await readClipboard(page), UPSTREAM_PAGE)
    // Copied again, the message is a new node, so it is announced again.
    await sheet(page, 'Menu').getByRole('status').evaluate((node) => {
      window.saidAgain = []
      new MutationObserver((records) => window.saidAgain.push(...records.flatMap((record) => [...record.addedNodes].map((added) => added.textContent))))
        .observe(node, { childList: true, subtree: true })
    })
    await row(page, 'Menu', 'Copy replay link').tap()
    await settleTo(async () => (await page.evaluate(() => window.saidAgain)).includes('Copied the replay link.'), true, 'said again')

    await row(page, 'Menu', SIZE).tap()
    const size = sheet(page, SIZE)
    await size.getByText('9 × 9').waitFor()
    await size.getByRole('button', { name: /^Remove the row above/ }).tap()
    await size.getByRole('status').getByText(/part of the grid/).waitFor()
    await size.getByRole('button', { name: 'Add a column on the left' }).tap()
    await size.getByText('10 × 9').waitFor()
    await settleTo(() => fit.isVisible(), false)
    assert.ok(await cellSize(page) < fitted, 'ten columns fit where nine did')
    await back(page)

    await page.evaluate(() => engine.setSetting('local_storage', false))
    await row(page, 'Menu', 'Open in Penpa+').tap()
    await row(page, 'Progress is not being saved', 'Stay here').tap()
    await settleTo(() => isShown(page, 'Menu'), true)
    await page.evaluate(() => engine.setSetting('local_storage', true))
    await page.evaluate(refuseWritesInPage)
    await row(page, 'Menu', 'Open in Penpa+').tap()
    await row(page, 'Progress is not being saved', 'Stay here').tap()
    await settleTo(() => isShown(page, 'Menu'), true)
    await page.evaluate(() => window.letWrites())
    await row(page, 'Menu', 'Open in Penpa+').tap()
    await page.waitForURL(UPSTREAM_PAGE)
  })
})
