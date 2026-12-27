// The phone page (docs/phone.html) on a touch screen. Live, since Node lays out no page and closes no sheet.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  addContrastHelpers, afterChange, borderClueLinkInPage, insetFrameBoardInPage, linkFromNewBoard, openPenpa, openPhonePage, PENPA_ORIGIN, PHONE_HEIGHTS, PHONE_SCREEN, puzzleSolveLinkInPage, readSolverDigits,
  shadedCellIndices, shadeFirstCellInPage, takePageErrors, textRatio, useBrowser, waitForDesk, WCAG_AA_TEXT
} from './page.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const RULES = 'Shade some cells.\nNo two shaded cells touch.'
const linkOf = (fields = {}) => linkFromNewBoard(browser(), puzzleSolveLinkInPage, { title: 'Made up', author: 'A Tester', rules: RULES, tabs: ['Surface'], size: 6, ...fields })

let madeUpLink
const madeUp = () => (madeUpLink ??= linkOf())

const place = (page, name) => page.getByRole('button', { name, exact: true })
const sheet = (page, name) => page.getByRole('dialog', { name })
const sheetCount = (page) => page.locator('dialog').count()

async function open (t, query, options) {
  const opened = await openPhonePage(browser(), query, options)
  t.after(() => opened.context.close())
  return opened.page
}

// The page with the rules, which a first opening shows, closed.
async function openOnBoard (t, query, options) {
  const page = await open(t, query, options)
  await sheet(page, 'Made up').getByRole('button', { name: 'Close' }).tap()
  await settleTo(() => sheetCount(page), 0)
  return page
}

const shade = (page) => page.evaluate(() => engine.setTool({ mode: 'surface', style: 1 }))

const centreOfCell = (page, row, column) => page.evaluate(([r, c]) => {
  const { rows, columns } = engine.getGridAxes()
  return { x: columns[c], y: rows[r] }
}, [row, column])

async function tapCell (page, row, column) {
  const { x, y } = await centreOfCell(page, row, column)
  await page.touchscreen.tap(x, y)
  await afterChange(page)
}

function boxesInPage () {
  const box = (selector) => {
    const { left, top, right, bottom } = document.querySelector(selector).getBoundingClientRect()
    return { left, top, right, bottom }
  }
  return {
    board: box('.ph-board'),
    keys: box('.ph-keys'),
    bar: box('.ph-bar'),
    places: [...document.querySelectorAll('.ph-bar button')].map((node) => {
      const { left, width } = node.getBoundingClientRect()
      return [node.textContent.trim(), Math.round(left), Math.round(width)]
    })
  }
}

const PLACES = ['Undo', 'Redo', 'Try', 'Tools', 'Menu']

// Runs before the page's scripts: on every frame, what it drew of the desktop or of Penpa+'s own page, and the first frame's boxes.
// It needs `boxesInPage` beside it.
function watchFramesInPage () {
  window.frames = 0
  window.foreign = []
  const FOREIGN = '.ui-root, .ui-desk, .ui-card, .boot, .boot-card, .ui-paste-page, .ui-welcome, .swal2-popup, #puzzle-container > *'
  const look = () => {
    if (document.querySelector('.ph-bar')) {
      window.frames++
      window.firstBoxes ??= boxesInPage()
      for (const node of document.querySelectorAll(FOREIGN)) {
        if (node.checkVisibility({ visibilityProperty: true })) window.foreign.push(node.className || node.id)
      }
    }
    requestAnimationFrame(look)
  }
  requestAnimationFrame(look)
}

describe('the phone page while it loads', () => {
  it('draws its own layout from the first frame, every place where it stays, and never anything of the desktop', async (t) => {
    const requested = []
    const { context, page } = await openPenpa(browser(), await madeUp(), {
      phone: true,
      served: true,
      contextOptions: PHONE_SCREEN,
      setup: async (ctx) => {
        await ctx.addInitScript(`{ ${boxesInPage}; (${watchFramesInPage})() }`)
        ctx.on('request', (request) => requested.push(new URL(request.url()).pathname))
        // The UI's scripts arrive after a few frames, as on a slow phone.
        await ctx.route(/\/ui\/.*\.js(\?|$)/, async (route) => {
          await route.request().frame().waitForFunction(() => window.frames > 2)
          await route.fallback()
        })
      }
    })
    t.after(() => context.close())
    const first = await page.evaluate(() => window.firstBoxes)
    assert.deepEqual(first.places.map(([name]) => name), PLACES)
    await page.evaluate(() => window.phoneReady)
    await afterChange(page)
    const last = await page.evaluate(boxesInPage)
    assert.deepEqual(first.places, last.places, 'no place of the bar moved')
    assert.deepEqual(first.bar, last.bar)
    // A square board: its area was drawn as large as the board then is, but for the few px whole cells leave.
    assert.ok(Math.abs(first.board.bottom - last.board.bottom) <= 6, `the board's area ended at ${first.board.bottom}, then ${last.board.bottom}`)
    assert.deepEqual(await page.evaluate(() => [...new Set(window.foreign)]), [])
    assert.deepEqual(requested.filter((path) => /desk|card|webawesome/.test(path)), ['/ui/rules-card.js'])
  })
})

// A 9x9 grid with a clue above every column and left of every row.
const CLUES = [12, 7, 15, 9, 21, 6, 11, 18, 8].flatMap((clue, i) => [[0, i + 1, String(clue)], [i + 1, 0, String(clue)]])
const outsideCluesLink = () => linkFromNewBoard(browser(), insetFrameBoardInPage, { columns: 10, rows: 10, ring: { top: 1, left: 1, bottom: 0, right: 0 }, clues: CLUES })
const BOARDS = [
  ['6x6', { size: 6 }],
  ['9x9', { size: 9 }],
  ['10x14', { size: 10, rows: 14 }],
  ['15x15', { size: 15 }],
  ['10x20', { size: 10, rows: 20 }],
  ['9x9 with clues outside', { size: 10, link: outsideCluesLink }]
]
const MIN_KEYS_PX = 4 * 45 + 3 * 6 + 8 + 10
// 6 px on each side, and what rounding to whole pixels takes.
const THIN_MARGINS_PX = 14

function fitInPage () {
  const { left, top, right, bottom } = document.querySelector('.ph-board').firstElementChild.getBoundingClientRect()
  const { rows, columns } = engine.getGridAxes()
  return {
    drawn: { left, top, right, bottom },
    cell: engine.getState().cellSize,
    grid: { left: columns[0], right: columns.at(-1), top: rows[0], bottom: rows.at(-1), columns: columns.length, rows: rows.length },
    scrolls: document.scrollingElement.scrollWidth > innerWidth || document.scrollingElement.scrollHeight > innerHeight,
    ground: getComputedStyle(document.querySelector('.ph-page')).backgroundColor
  }
}

describe('the board on the phone page', () => {
  for (const [name, { link, ...fields }] of BOARDS) {
    it(`fits ${name} at 412 px wide with nothing overlapping, in both themes`, async (t) => {
      const page = link ? await open(t, await link()) : await openOnBoard(t, await linkOf(fields))
      const grounds = []
      for (const colorScheme of ['light', 'dark']) {
        await page.emulateMedia({ colorScheme })
        for (const height of PHONE_HEIGHTS) {
          await page.setViewportSize({ width: 412, height })
          const where = `${colorScheme}, 412x${height}`
          await settleTo(() => page.evaluate(() => document.querySelector('.ph-bar').getBoundingClientRect().bottom), height, where)
          await afterChange(page)
          const { drawn, cell, grid, scrolls, ground } = await page.evaluate(fitInPage)
          const { board, keys, bar, places } = await page.evaluate(boxesInPage)
          grounds.push(ground)
          assert.equal(scrolls, false, `${where}: the page does not scroll`)
          assert.deepEqual([grid.columns, grid.rows], [fields.size, fields.rows ?? fields.size], where)
          // The clues' row and column count as the grid's own.
          assert.ok(grid.left - cell / 2 >= Math.max(0, drawn.left) && grid.right + cell / 2 <= Math.min(412, drawn.right), `${where}: every column is on the screen`)
          assert.ok(grid.top - cell / 2 >= Math.max(0, drawn.top) && grid.bottom + cell / 2 <= drawn.bottom, `${where}: every row is on the screen`)
          assert.ok(Math.abs(drawn.left - (412 - drawn.right)) <= 1, `${where}: the margins are even`)
          assert.ok(drawn.bottom <= board.bottom && board.bottom <= keys.top && keys.bottom <= bar.top, `${where}: board, keys and bar are one under another`)
          assert.ok(keys.bottom - keys.top >= MIN_KEYS_PX, `${where}: the keys have ${keys.bottom - keys.top} px`)
          // One px more per cell would not fit: the board is held by the screen's width, or by the keys' least height.
          const widest = grid.columns * (cell + 1) + THIN_MARGINS_PX > 412
          const tallest = grid.rows * (cell + 1) + THIN_MARGINS_PX > bar.top - MIN_KEYS_PX
          assert.ok(widest || tallest, `${where}: a ${cell} px cell leaves room for a larger one`)
          assert.deepEqual(places.map(([, , width]) => width).filter((width) => Math.abs(width - 412 / 5) > 1), [], `${where}: five equal places`)
        }
      }
      assert.equal(new Set(grounds).size, 2, 'the page follows the theme')
    })
  }

  it('keeps a clue on the grid\'s outer edge whole', async (t) => {
    const page = await open(t, await linkFromNewBoard(browser(), borderClueLinkInPage))
    const { drawn, grid, cell } = await page.evaluate(fitInPage)
    assert.ok(grid.left - cell / 2 - drawn.left >= cell / 2 - 1, `${grid.left - cell / 2 - drawn.left} px left of the grid, for half a cell of ${cell / 2}`)
  })

  it('marks a tapped cell, and Undo and Redo take it back and forth', async (t) => {
    const page = await openOnBoard(t, await madeUp())
    const enabled = () => Promise.all(PLACES.map((name) => place(page, name).isEnabled()))
    assert.deepEqual(await enabled(), [false, false, false, false, true])
    await shade(page)
    await tapCell(page, 1, 2)
    await settleTo(() => shadedCellIndices(page), [8])
    assert.deepEqual(await enabled(), [true, false, false, false, true])
    await place(page, 'Undo').tap()
    await settleTo(() => shadedCellIndices(page), [])
    await settleTo(enabled, [false, true, false, false, true])
    await place(page, 'Redo').tap()
    await settleTo(() => shadedCellIndices(page), [8])
  })
})

describe('the rules on the phone page', () => {
  it('open by themselves the first time only, as a sheet as tall as their text', async (t) => {
    const page = await open(t, await madeUp())
    const rules = sheet(page, 'Made up')
    await rules.waitFor()
    assert.match(await rules.innerText(), /by A Tester\s+Shade some cells\.\s+No two shaded cells touch\./)
    const { y, height } = await rules.boundingBox()
    assert.equal(y + height, 768, 'the sheet sits at the bottom')
    assert.ok(height < 768 / 3, `two lines of rules make a sheet of ${height} px`)
    await page.reload()
    await page.evaluate(() => window.phoneReady)
    assert.equal(await sheetCount(page), 0, 'the second opening goes straight to the board')
  })

  const WAYS = {
    Close: (page) => sheet(page, 'Made up').getByRole('button', { name: 'Close' }).tap(),
    // The browser's close request, which Android's Back sends too.
    Back: (page) => page.keyboard.press('Escape'),
    'a tap outside': (page) => tapCell(page, 0, 0)
  }
  for (const [way, act] of Object.entries(WAYS)) {
    it(`close on ${way}, with nothing marked on the board`, async (t) => {
      const page = await open(t, await madeUp())
      await shade(page)
      await sheet(page, 'Made up').waitFor()
      await act(page)
      await settleTo(() => sheetCount(page), 0)
      assert.deepEqual(await shadedCellIndices(page), [])
    })
  }

  it('keep a typed key off the board under them', async (t) => {
    const page = await openOnBoard(t, await madeUp())
    await page.evaluate(() => engine.setTool({ mode: 'number', submode: '1' }))
    await tapCell(page, 0, 0)
    await place(page, 'Menu').tap()
    await sheet(page, 'Menu').getByRole('button', { name: 'Rules' }).tap()
    await sheet(page, 'Made up').waitFor()
    await page.keyboard.press('5')
    await afterChange(page)
    assert.equal(await readSolverDigits(page), '{}')
    await page.keyboard.press('Escape')
    await settleTo(() => sheetCount(page), 0)
    await page.keyboard.press('5')
    await settleTo(async () => (await readSolverDigits(page)).includes('5'), true, 'the same key types once the sheet is gone')
  })

  it('open again from the menu, where a long text scrolls with Close in reach', async (t) => {
    const page = await openOnBoard(t, await linkOf({ rules: Array(80).fill(RULES).join('\n') }))
    await place(page, 'Menu').tap()
    await sheet(page, 'Menu').getByRole('button', { name: 'Rules' }).tap()
    const rules = sheet(page, 'Made up')
    await rules.waitFor()
    assert.equal(await sheetCount(page), 1, 'the menu is gone')
    assert.ok((await rules.boundingBox()).y > 60, 'some of the board stays in view')
    assert.ok(await rules.locator('.ph-sheet-body').evaluate((node) => node.scrollHeight > node.clientHeight), 'the text scrolls')
    await rules.getByRole('button', { name: 'Close' }).tap()
    await settleTo(() => sheetCount(page), 0)
  })

  it('do not open for a puzzle that has none', async (t) => {
    const page = await open(t, await linkOf({ rules: '' }))
    assert.equal(await sheetCount(page), 0)
    await place(page, 'Menu').tap()
    await sheet(page, 'Menu').getByRole('button', { name: 'Rules' }).tap()
    await sheet(page, 'Made up').getByText('This puzzle came with no rules.').waitFor()
  })
})

describe('the phone page\'s menu', () => {
  it('sets the theme, which stays through a reload, with text that reads in each', async (t) => {
    const page = await openOnBoard(t, await madeUp())
    await addContrastHelpers(page)
    await place(page, 'Menu').tap()
    const choice = (name) => sheet(page, 'Menu').getByRole('radio', { name })
    assert.equal(await choice('System').isChecked(), true)
    const ratios = async () => {
      const texts = page.locator('.ph-sheet-title, .ph-row, .ph-choice, .ph-bar [data-place="menu"]')
      return Promise.all((await texts.all()).map(textRatio))
    }
    for (const [name, dark] of [['Dark', true], ['Light', false]]) {
      await choice(name).tap()
      await settleTo(() => page.evaluate(() => [engine.getShownTheme() === 'dark', document.documentElement.classList.contains('boot-dark')]), [dark, dark])
      const found = await ratios()
      assert.equal(found.length, 7)
      assert.ok(Math.min(...found) >= WCAG_AA_TEXT, `${name}: ${found}`)
    }
    await choice('Dark').tap()
    await page.reload()
    await page.evaluate(() => window.phoneReady)
    assert.equal(await page.evaluate(() => engine.getThemeChoice()), 'dark')
    assert.equal(await page.evaluate(() => document.documentElement.classList.contains('boot-dark')), true)
  })
})

describe('progress on the phone page', () => {
  it('is there on the next opening, also when the desktop page saved it', async (t) => {
    const { context, page: desktop } = await openPenpa(browser(), await madeUp(), { solve: true, served: true })
    t.after(() => context.close())
    await waitForDesk(desktop)
    const saved = (page) => page.evaluate(() => saveProgressNow())
    await desktop.evaluate(shadeFirstCellInPage)
    assert.equal(await saved(desktop), true)
    await desktop.close()

    const page = await context.newPage()
    const openPhone = async () => {
      await page.goto('about:blank')
      await page.goto(`${PENPA_ORIGIN}/phone.html${await madeUp()}`)
      await page.evaluate(() => engine.ready.then(() => window.phoneReady))
    }
    await openPhone()
    assert.deepEqual(await shadedCellIndices(page), [0])
    await page.keyboard.press('Escape')
    await settleTo(() => sheetCount(page), 0)
    const { x, y } = await centreOfCell(page, 2, 0)
    await page.mouse.click(x, y)
    await settleTo(() => shadedCellIndices(page), [0, 12])
    assert.equal(await saved(page), true)
    await openPhone()
    assert.deepEqual(await shadedCellIndices(page), [0, 12])
    assert.equal(await place(page, 'Undo').isEnabled(), true, 'the undo history came along')
  })

  it('says so when it cannot be saved', async (t) => {
    const page = await openOnBoard(t, await madeUp())
    await page.evaluate(() => { localforage.setItem = () => Promise.reject(new DOMException('stubbed', 'QuotaExceededError')) })
    await shade(page)
    await tapCell(page, 0, 0)
    await tapCell(page, 1, 1)
    await page.getByRole('alert').getByText('Your progress is not being saved in this browser.').waitFor()
    assert.equal(await page.getByRole('alert').count(), 1)
  })
})

describe('a phone page with no puzzle to show', () => {
  const broken = {
    'a cut-off link': async () => (await madeUp()).slice(0, -40),
    'a link whose data is garbage': () => '#m=solve&p=!!!notbase64'
  }
  const openWithout = async (t, query) => {
    const { context, page } = await openPenpa(browser(), query, { phone: true, served: true, contextOptions: PHONE_SCREEN })
    t.after(() => context.close())
    return page
  }
  const failure = (page) => page.getByText('This page didn’t finish loading')

  for (const [why, query] of Object.entries(broken)) {
    it(`says that ${why} did not open`, async (t) => {
      const page = await openWithout(t, await query())
      await page.getByRole('alert').getByRole('heading', { name: "This link didn't open" }).waitFor()
      assert.equal(await page.getByText('Part of it is missing or damaged. Copy the whole link again and open it.').isVisible(), true)
      assert.equal(await failure(page).isVisible(), false)
      assert.equal(await place(page, 'Menu').isDisabled(), true)
      await settleTo(() => page.locator('.swal2-popup').count(), 0)
    })
  }

  it('says that an address with no link holds none', async (t) => {
    const page = await openWithout(t, '')
    await page.getByRole('heading', { name: 'No puzzle here yet' }).waitFor()
    assert.equal(await failure(page).isVisible(), false)
  })

  it('shows the page\'s failure message, with no rules over it, when one of its scripts does not load', async (t) => {
    const { context, page } = await openPenpa(browser(), await madeUp(), {
      phone: true, served: true, contextOptions: PHONE_SCREEN, setup: (ctx) => ctx.route(/\/js\/recorder\.js/, (route) => route.abort())
    })
    t.after(() => context.close())
    await failure(page).waitFor()
    await page.evaluate(() => engine.ready)
    await afterChange(page)
    assert.equal(await sheetCount(page), 0)
    // The browser logs the script it could not load.
    takePageErrors()
  })
})
