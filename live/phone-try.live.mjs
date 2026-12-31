// The phone page's Try and what a solve shows, by touch. Live, since Node lays out no page: whether Keep and Discard fit under the board
// is measured.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { addContrastHelpers, afterChange, allowClipboard, makeNumberSolveLink, PHONE_HEIGHTS, readClipboard, setTool, shadedCellIndices, textRatio, typedDigits, useBrowser, WCAG_AA_TEXT } from './page.mjs'
import { linkFromNewBoard } from './boards.mjs'
import { boardLink, BOARDS, centreOfCell, checkLayout, isPicking, key, layoutInPage, openPhone, place, shade, sheet, sheetCount, tapCell, touchOf, waitForBar, waitForTheme } from './phone-page.mjs'
import { settleTo } from './settle.mjs'
import { inWebKit } from './webkit.mjs'

/* global engine */

const browser = useBrowser()

const STRIP_BOARD = { size: 9 }
const TALL_BOARD = { size: 10, rows: 20 }
// The boards that leave the keys no room for a strip.
const TALL = ['10x14', '10x20']
const TRIAL_RULE = 'Keep or discard all you do next'

async function open (t, board) {
  const page = await openPhone(t, browser(), await boardLink(browser(), board))
  await shade(page)
  return page
}

const strip = (page) => page.getByRole('group', { name: 'Trial' })
const stripButton = (page, name) => strip(page).getByRole('button', { name, exact: true })
const tapTry = async (page) => {
  await place(page, 'Try').tap()
  await afterChange(page)
}
const isInBar = (page) => page.evaluate(() => document.querySelector('.ph-page').classList.contains('is-trial-in-bar'))
const shaded = (page, expected, message) => settleTo(() => shadedCellIndices(page), expected, message)
const buttonsOf = (locator) => locator.getByRole('button').evaluateAll((nodes) => nodes.filter((node) => node.checkVisibility()).map((node) => node.ariaLabel ?? node.textContent))

const boardNow = (page) => page.evaluate(() => {
  const { left, top, width, height } = engine.getCanvasBox()
  return { cell: engine.getState().cellSize, left, top, width, height }
})

describe('a trial and the board\'s size', () => {
  for (const [name, fields] of BOARDS) {
    it(`leaves ${name} as it was, with Keep and Discard ${TALL.includes(name) ? 'behind Try' : 'under it'} and the keys large enough, in both themes`, async (t) => {
      const page = await open(t, fields)
      await addContrastHelpers(page)
      // Digits' keys and eight modes.
      await page.evaluate(() => {
        engine.setTool({ mode: 'sudoku', submode: '1' })
        window.pinList.list.replace(engine.listTools().slice(0, 8).map(({ mode, submode }) => ({ mode, submode, style: null })))
      })
      for (const height of PHONE_HEIGHTS) {
        await page.setViewportSize({ width: 412, height })
        await waitForBar(page, height)
        await afterChange(page)
        const before = await boardNow(page)
        await tapTry(page)
        const where = `412x${height}`
        assert.deepEqual(await boardNow(page), before, `${where}: with a trial on`)
        assert.equal(await isInBar(page), TALL.includes(name), where)
        assert.equal(await strip(page).isVisible(), !TALL.includes(name), where)
        const layout = await page.evaluate(layoutInPage)
        if (await isInBar(page)) {
          checkLayout(layout, where)
          await tapTry(page)
          await sheet(page, 'Trial 1').getByRole('button', { name: 'Keep' }).tap()
        } else {
          const box = await strip(page).boundingBox()
          assert.ok(box.y >= layout.top, `${where}: the strip is under the board`)
          checkLayout({ ...layout, top: box.y + box.height }, where)
          for (const colorScheme of ['light', 'dark']) {
            await page.emulateMedia({ colorScheme })
            await waitForTheme(page, colorScheme === 'dark')
            const ratios = await Promise.all([strip(page).getByText('Trial 1'), strip(page).getByText(TRIAL_RULE), stripButton(page, 'Keep'), stripButton(page, 'Discard')].map(textRatio))
            assert.ok(Math.min(...ratios) >= WCAG_AA_TEXT, `${colorScheme}: ${ratios}`)
          }
          await stripButton(page, 'Keep').tap()
        }
        await afterChange(page)
        assert.deepEqual(await boardNow(page), before, `${where}: with the trial over`)
      }
    })
  }

  it('has no strip where only the line on holding a cell has the room for it', async (t) => {
    const page = await openPhone(t, browser(), await boardLink(browser(), STRIP_BOARD), { hasHoldHint: true })
    await shade(page)
    const keysHeight = () => page.locator('.ph-keys').evaluate((node) => node.clientHeight)
    // Seven px more than the keys at their least and the strip: half the line's room.
    const height = 768 - await keysHeight() + 216 + 52 + 7
    await page.setViewportSize({ width: 412, height })
    await waitForBar(page, height)
    await settleTo(keysHeight, 275)
    await tapTry(page)
    assert.equal(await isInBar(page), true)
    assert.equal(await strip(page).isVisible(), false)
  })

  it('gives the strip\'s room to the note that progress is not saved, and keeps the trial behind Try', async (t) => {
    const page = await open(t, STRIP_BOARD)
    await tapTry(page)
    assert.equal(await strip(page).isVisible(), true)
    const before = await boardNow(page)
    await page.evaluate(() => {
      localforage.setItem = () => Promise.reject(new DOMException('stubbed', 'QuotaExceededError'))
      // Read as the note comes: the clock's next second would draw the strip anew anyway.
      new MutationObserver((_, watcher) => {
        if (document.querySelector('.ph-note')) {
          watcher.disconnect()
          window.stripWithNote = document.querySelector('.ph-trial').checkVisibility()
        }
      }).observe(document.querySelector('.ph-keys'), { childList: true })
    })
    await tapCell(page, 0, 0)
    await page.getByRole('alert').getByText('Your progress is not being saved: this browser\'s storage for the page is full.').waitFor()
    assert.equal(await page.evaluate(() => window.stripWithNote), false)
    assert.equal(await isInBar(page), true)
    assert.deepEqual(await boardNow(page), before)
  })
})

// Each act by name, on the strip and in the panel.
const PLACES = {
  'the strip': {
    board: STRIP_BOARD,
    act: (page, name) => stripButton(page, name).tap(),
    another: tapTry,
    depth: async (page) => await strip(page).isVisible() ? strip(page).getByText(/^Trial \d+$/).innerText() : null,
    choices: (page) => buttonsOf(strip(page)),
    deepChoices: ['Keep', 'Discard'],
    endBoth: async (page, name) => {
      await stripButton(page, name).tap()
      await stripButton(page, name).tap()
    }
  },
  'the panel': {
    board: TALL_BOARD,
    act: async (page, name) => {
      await tapTry(page)
      await page.getByRole('dialog').getByRole('button', { name, exact: true }).tap()
      await settleTo(() => sheetCount(page), 0, 'the panel closes on a choice')
    },
    another: (page) => PLACES['the panel'].act(page, 'Another Try'),
    depth: async (page) => {
      if (!await isInBar(page)) return null
      await tapTry(page)
      const title = await page.getByRole('dialog').getByRole('heading').innerText()
      await page.keyboard.press('Escape')
      await settleTo(() => sheetCount(page), 0)
      return title
    },
    choices: async (page) => {
      await tapTry(page)
      const names = await buttonsOf(page.getByRole('dialog'))
      await page.keyboard.press('Escape')
      await settleTo(() => sheetCount(page), 0)
      return names.filter((name) => name !== 'Close' && name !== 'Another Try')
    },
    deepChoices: ['Keep', 'Discard', 'Keep all', 'Discard all'],
    endBoth: (page, name) => PLACES['the panel'].act(page, `${name} all`)
  }
}

describe('Keep and Discard', () => {
  for (const [where, { board, act, another, depth, choices, deepChoices, endBoth }] of Object.entries(PLACES)) {
    // One cell shaded before the first trial, in it and in a second.
    async function openDeep (t) {
      const page = await open(t, board)
      const columns = board.size
      await tapCell(page, 0, 0)
      await tapTry(page)
      await tapCell(page, 1, 0)
      await another(page)
      await tapCell(page, 2, 0)
      await shaded(page, [0, columns, 2 * columns])
      return { page, first: [0], second: [0, columns], third: [0, columns, 2 * columns] }
    }

    it(`end one trial at a time in ${where}, and Redo brings back what Discard took`, async (t) => {
      const { page, first, second, third } = await openDeep(t)
      assert.equal(await depth(page), 'Trial 2')
      await act(page, 'Discard')
      await shaded(page, second, 'only the second trial\'s cell is gone')
      assert.equal(await depth(page), 'Trial 1')
      await place(page, 'Redo').tap()
      await shaded(page, third)
      await act(page, 'Discard')
      await shaded(page, first)
      assert.equal(await depth(page), null)
      await tapTry(page)
      await tapCell(page, 1, 0)
      await act(page, 'Keep')
      await shaded(page, second)
      assert.equal(await depth(page), null)
    })

    it(`end both trials from the second in ${where}`, async (t) => {
      const { page, first, second, third } = await openDeep(t)
      assert.deepEqual(await choices(page), deepChoices)
      await endBoth(page, 'Keep')
      await shaded(page, third)
      assert.equal(await depth(page), null)
      await tapTry(page)
      assert.deepEqual(await choices(page), ['Keep', 'Discard'])
      await another(page)
      await place(page, 'Undo').tap()
      await afterChange(page)
      await shaded(page, second, 'an undo by hand past both starts')
      assert.equal(await depth(page), null, 'ends both')
      await place(page, 'Undo').tap()
      await shaded(page, first)
      await tapTry(page)
      await tapCell(page, 1, 0)
      await another(page)
      await tapCell(page, 2, 0)
      await endBoth(page, 'Discard')
      await shaded(page, first)
      assert.equal(await depth(page), null)
    })
  }
})

const textBox = (locator) => locator.evaluate((node) => {
  const range = document.createRange()
  range.selectNodeContents(node)
  const { left, right, top, bottom } = range.getBoundingClientRect()
  return { left, right, top, bottom, isCut: node.scrollWidth > node.clientWidth || node.scrollHeight > node.clientHeight }
})

describe('what a trial does', () => {
  const SCREENS = [[320, 768], [360, 740], [412, 824]]
  async function openAt (t, board, [width, height]) {
    const page = await open(t, board)
    await page.setViewportSize({ width, height })
    await waitForBar(page, height)
    await settleTo(() => page.evaluate(() => document.querySelector('.ph-bar').getBoundingClientRect().width), width)
    await afterChange(page)
    return page
  }

  for (const screen of SCREENS) {
    const where = screen.join('x')

    it(`is said on the strip at ${where}, whole, beside Keep and Discard alone and apart`, async (t) => {
      const page = await openAt(t, STRIP_BOARD, screen)
      for (const title of ['Trial 1', 'Trial 2']) {
        await tapTry(page)
        assert.deepEqual(await buttonsOf(strip(page)), ['Keep', 'Discard'], title)
        const box = await strip(page).boundingBox()
        assert.equal(box.height, 52, title)
        const [name, what] = await Promise.all([title, TRIAL_RULE].map((text) => textBox(strip(page).getByText(text, { exact: true }))))
        const [keep, discard] = await Promise.all(['Keep', 'Discard'].map((text) => stripButton(page, text).boundingBox()))
        assert.equal(what.isCut, false, title)
        assert.ok(what.top >= name.bottom - 1, `${title}: the line is under the trial's name`)
        assert.ok(what.bottom - what.top < name.bottom - name.top, `${title}: the line is the smaller one`)
        assert.ok(what.left >= box.x && what.top >= box.y && what.bottom <= box.y + box.height, `${title}: the line is on the strip`)
        assert.ok(what.right <= keep.x, `${title}: the line ends at ${what.right}, Keep starts at ${keep.x}`)
        assert.ok(discard.x - (keep.x + keep.width) >= 8, `${title}: ${discard.x - (keep.x + keep.width)} px between Keep and Discard`)
        assert.ok(discard.x + discard.width <= screen[0], `${title}: Discard is on the screen`)
      }
    })

    it(`is said in the panel of a tall board at ${where}`, async (t) => {
      const page = await openAt(t, TALL_BOARD, screen)
      await tapTry(page)
      for (const title of ['Trial 1', 'Trial 2']) {
        assert.equal(await isInBar(page), true)
        await tapTry(page)
        const line = sheet(page, title).getByText(TRIAL_RULE, { exact: true })
        assert.equal((await textBox(line)).isCut, false, title)
        assert.ok(await line.isVisible(), title)
        await sheet(page, title).getByRole('button', { name: 'Another Try' }).tap()
        await settleTo(() => sheetCount(page), 0)
      }
    })
  }
})

describe('a contest link on the phone page', () => {
  it('has Try off, as a trial\'s Discard is an undo', async (t) => {
    const link = await linkFromNewBoard(browser(), () => {
      create_newboard()
      UserSettings.tab_settings = ['Surface']
      const url = pu.maketext_compsolve()
      return url.slice(url.indexOf('#'))
    })
    const page = await openPhone(t, browser(), link)
    await settleTo(() => place(page, 'Menu').isEnabled(), true)
    assert.equal(await place(page, 'Try').isEnabled(), false)
  })
})

describe('the Try panel', () => {
  const WAYS = {
    Back: (page) => page.keyboard.press('Escape'),
    'a tap on the board': (page) => tapCell(page, 0, 0)
  }
  for (const [way, act] of Object.entries(WAYS)) {
    it(`closes on ${way}, with the trial still on and nothing marked`, async (t) => {
      const page = await open(t, TALL_BOARD)
      await tapTry(page)
      assert.equal(await sheetCount(page), 0, 'the first tap only starts the trial')
      await tapTry(page)
      await sheet(page, 'Trial 1').waitFor()
      await act(page)
      await settleTo(() => sheetCount(page), 0)
      await afterChange(page)
      assert.deepEqual(await shadedCellIndices(page), [])
      assert.equal(await isInBar(page), true)
    })
  }

  it('is told by the bar\'s colour, which reads in both themes', async (t) => {
    const page = await open(t, TALL_BOARD)
    await addContrastHelpers(page)
    const ground = () => page.evaluate(() => getComputedStyle(document.querySelector('.ph-bar')).backgroundColor)
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme })
      await waitForTheme(page, colorScheme === 'dark')
      const plain = await ground()
      await tapTry(page)
      assert.notEqual(await ground(), plain, colorScheme)
      const ratios = await Promise.all(['Try', 'Menu'].map((name) => textRatio(place(page, name))))
      assert.ok(Math.min(...ratios) >= WCAG_AA_TEXT, `${colorScheme}: ${ratios}`)
      await PLACES['the panel'].act(page, 'Keep')
      assert.equal(await ground(), plain, colorScheme)
    }
  })
})

describe('a trial while cells are picked', () => {
  const picked = (page) => page.evaluate(() => [engine.isPicking(), engine.getMarkedAxes().cells.length])

  for (const [where, { board, act }] of Object.entries(PLACES)) {
    it(`leaves the picking on through Try, Keep and Discard in ${where}, and Back closes one thing at a time`, async (t) => {
      const page = await openPhone(t, browser(), await boardLink(browser(), board))
      await page.evaluate(() => engine.setTool({ mode: 'sudoku', submode: '1' }))
      const touch = await touchOf(page)
      const startPicking = async () => {
        await touch('touchStart', await centreOfCell(page, 0, 0))
        await settleTo(() => page.evaluate(() => engine.isPicking()), true)
        await touch('touchEnd')
        await tapCell(page, 1, 1)
        assert.deepEqual(await picked(page), [true, 2])
      }
      await startPicking()
      await tapTry(page)
      assert.deepEqual(await picked(page), [true, 2])
      assert.equal(await isPicking(page), true)
      await tapCell(page, 2, 2)
      assert.deepEqual(await picked(page), [true, 3])
      if (await isInBar(page)) {
        await tapTry(page)
        await sheet(page, 'Trial 1').waitFor()
        await page.keyboard.press('Escape')
        await settleTo(() => sheetCount(page), 0)
        await afterChange(page)
        assert.deepEqual(await picked(page), [true, 3], 'the first Back closes the panel alone')
      }
      await page.keyboard.press('Escape')
      await settleTo(() => picked(page), [false, 3], 'the next Back ends the picking, with the cells still selected')
      await settleTo(() => isPicking(page), false)

      await key(page, '5').tap()
      await settleTo(() => typedDigits(page), ['5', '5', '5'])
      await startPicking()
      await act(page, 'Discard')
      await settleTo(() => typedDigits(page), [])
      assert.deepEqual(await picked(page), [true, 2])
      await tapTry(page)
      await act(page, 'Keep')
      assert.deepEqual(await picked(page), [true, 2])
    })
  }
})

describe('a hidden board', () => {
  it('dims Undo, Redo and Try, and hides Keep and Discard, until it shows again', async (t) => {
    const page = await open(t, STRIP_BOARD)
    await tapCell(page, 0, 0)
    await tapCell(page, 1, 0)
    await place(page, 'Undo').tap()
    await shaded(page, [0])
    await tapTry(page)
    const enabled = () => Promise.all([place(page, 'Undo'), place(page, 'Redo'), place(page, 'Try')].map((node) => node.isEnabled()))
    assert.deepEqual(await enabled(), Array(3).fill(true))
    await page.evaluate(() => engine.pauseTimer())
    await settleTo(enabled, Array(3).fill(false))
    assert.equal(await strip(page).isVisible(), false)
    const stripOff = () => page.locator('.ph-trial-act').evaluateAll((buttons) => buttons.map((button) => button.disabled))
    assert.deepEqual(await stripOff(), [true, true], 'Keep and Discard are off')
    await page.evaluate(() => engine.startTimer())
    await settleTo(enabled, Array(3).fill(true))
    assert.equal(await stripButton(page, 'Keep').isEnabled(), true)
  })
})

describe('a solve', () => {
  async function openAnswered (t) {
    const page = await openPhone(t, browser(), await makeNumberSolveLink(browser()))
    await setTool(page, { mode: 'number', submode: '1' })
    return page
  }
  async function solve (page) {
    await tapCell(page, 0, 1)
    await key(page, '2').tap()
    await sheet(page, 'Puzzle solved').waitFor()
  }
  const time = (page) => page.getByRole('timer', { name: 'Solved in' })

  it('shows its message and time, then the time in Try\'s place, and keeps what a trial entered', async (t) => {
    const page = await openAnswered(t)
    await page.waitForFunction(() => engine.getTimer().seconds >= 1)
    const tryBox = await place(page, 'Try').boundingBox()
    await tapTry(page)
    await solve(page)
    const seconds = Math.floor(await page.evaluate(() => engine.getTimer().seconds))
    const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
    const text = await sheet(page, 'Puzzle solved').innerText()
    assert.ok(text.includes(`Solved in ${clock}`), text)
    assert.match(text, /Congratulations|solved/i)
    await page.keyboard.press('Escape')
    await settleTo(() => sheetCount(page), 0)
    assert.equal(await place(page, 'Try').isVisible(), false)
    assert.deepEqual(await time(page).boundingBox(), tryBox)
    assert.equal((await time(page).innerText()).trim(), `0${clock}`)
    assert.equal(await strip(page).isVisible(), false, 'the trial is over')
    assert.deepEqual(await typedDigits(page), ['2'])

    assert.equal(await page.evaluate(() => engine.saveProgress()), true)
    await page.reload()
    await page.evaluate(() => window.phoneReady)
    assert.equal((await time(page).innerText()).trim(), `0${clock}`, 'and after a reload')
    assert.equal(await sheetCount(page), 0)
  })

  it('copies the replay link from its message, or shows it when the browser will not copy', async (t) => {
    const page = await openAnswered(t)
    await allowClipboard(page.context())
    await solve(page)
    const copy = sheet(page, 'Puzzle solved').getByRole('button', { name: 'Copy replay link' })
    await copy.tap()
    await sheet(page, 'Puzzle solved').getByText('Copied the replay link.').waitFor()
    const link = await page.evaluate(() => window.boardView.withOrigin(engine.getReplayLink()))
    if (!inWebKit('clipboard-read').skip) assert.equal(await readClipboard(page), link)
    await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('blocked')) })
    await copy.tap()
    await settleTo(() => page.getByRole('textbox', { name: 'Link to copy' }).inputValue(), link)
  })
})
