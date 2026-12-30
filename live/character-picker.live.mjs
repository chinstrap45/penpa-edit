// The Character picker on the solve and Setter pages: clicks, typing and focus, which only a page can show.
import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { openPenpa, openSolvePage, readSolverDigits, readSolverMarks, setTool, useBrowser, waitForDesk, DESK_SIZE } from './page.mjs'
import { cellPixel, clickCell } from './replay.mjs'
import { settle, settleTo } from './settle.mjs'
import { editLinkOfNewBoard, hashOf } from './setter-page.mjs'
import { newBoardSolveLink } from './boards.mjs'

const browser = useBrowser()

const CELL = 1
const NORMAL = { mode: 'number', submode: '1' }
const CORNER = { mode: 'number', submode: '3' }

const toggle = (page) => page.getByRole('button', { name: 'Characters…' })
const picker = (page) => page.getByRole('group', { name: 'Characters', exact: true })
const box = (page) => picker(page).getByRole('textbox', { name: 'Text to enter' })
const recent = (page) => picker(page).getByRole('group', { name: 'Recently used' })
const character = (page, set, text) => picker(page).getByRole('group', { name: set, exact: true }).getByRole('button', { name: text, exact: true })

// The text in each cell the solver (on the Setter page, the Solution layer) has entered into, in cell order.
const entered = async (page) => Object.values(JSON.parse(await readSolverDigits(page))).map(([text]) => text)
const focused = (page) => page.evaluate(() => document.activeElement === document.body ? 'body' : document.activeElement.outerHTML)

async function pick (page, set, text) {
  await picker(page).getByRole('button', { name: set, exact: true }).click()
  await character(page, set, text).click()
}

async function typeInBox (page, text) {
  await box(page).fill(text)
  await box(page).press('Enter')
}

const PAGES = [
  ['solve', async () => openSolvePage(browser(), await newBoardSolveLink(browser()), { contextOptions: DESK_SIZE })],
  ['Setter', async () => {
    const opened = await openPenpa(browser(), await editLinkOfNewBoard(browser(), { columns: 6 }), { edit: true, contextOptions: DESK_SIZE })
    await waitForDesk(opened.page)
    await opened.page.getByRole('radio', { name: 'Solution', exact: true }).click()
    return opened
  }]
]

for (const [name, open] of PAGES) {
  describe(`the Character picker on the ${name} page`, () => {
    let opened
    let page
    beforeEach(async () => {
      opened = await open()
      page = opened.page
      await setTool(page, NORMAL)
      await clickCell(page, CELL)
    })
    afterEach(async () => { await opened?.context.close() })

    it('enters ♔, α and × at the cursor on a click, and leaves the keyboard with the board', async () => {
      await toggle(page).click()
      for (const [set, text] of [['Chess', '♔'], ['Greek', 'α'], ['Signs', '×']]) {
        await pick(page, set, text)
        await settleTo(() => entered(page), [text])
        assert.equal(await focused(page), 'body')
      }
    })

    it('enters ? and Ω typed or pasted in the box', async () => {
      await toggle(page).click()
      for (const text of ['?', 'Ω']) {
        await typeInBox(page, text)
        await settleTo(() => entered(page), [text])
        assert.equal(await focused(page), 'body')
      }
    })
  })
}

describe('the Character picker', () => {
  let opened
  let page
  beforeEach(async () => {
    opened = await openSolvePage(browser(), await newBoardSolveLink(browser()), { contextOptions: DESK_SIZE })
    page = opened.page
    await setTool(page, NORMAL)
    await clickCell(page, CELL)
  })
  afterEach(async () => { await opened?.context.close() })

  it('is folded until asked for, and is offered with the Number tool alone', async () => {
    assert.equal(await picker(page).count(), 0)
    await toggle(page).click()
    await picker(page).waitFor()
    await setTool(page, { mode: 'surface' })
    await toggle(page).waitFor({ state: 'hidden' })
    assert.equal(await picker(page).count(), 0)
    await setTool(page, NORMAL)
    await toggle(page).waitFor()
    assert.equal(await picker(page).count(), 0, 'it comes back folded')
  })

  it('opens below its button for every set, and only the characters scroll', async () => {
    // What a browser leaves of a 1366x768 laptop screen.
    await page.setViewportSize({ width: 1366, height: 650 })
    await toggle(page).click()
    await picker(page).waitFor()
    await pick(page, 'Greek', 'α')
    const button = await toggle(page).boundingBox()
    const boxes = {}
    for (const set of await picker(page).locator('.ui-characters-sets button').allTextContents()) {
      await picker(page).getByRole('button', { name: set, exact: true }).click()
      const { y, height } = await picker(page).boundingBox()
      boxes[set] = y
      assert.ok(y >= button.y + button.height, `${set} opens below the button`)
      assert.ok(y + height <= 650, `${set} ends inside the window`)
    }
    assert.equal(new Set(Object.values(boxes)).size, 1, JSON.stringify(boxes))

    const [first, last] = await picker(page).getByRole('group', { name: 'Kanji', exact: true }).getByRole('button').evaluateAll((all) => [all[0], all.at(-1)].map((b) => b.textContent))
    const headTop = (await box(page).boundingBox()).y
    await character(page, 'Kanji', last).scrollIntoViewIfNeeded()
    const lastTop = (await character(page, 'Kanji', last).boundingBox()).y
    assert.equal((await box(page).boundingBox()).y, headTop, 'the text box stays in place')
    assert.ok((await character(page, 'Kanji', first).boundingBox()).y < headTop + 60, 'the longest set has scrolled')
    await character(page, 'Kanji', last).click()
    await settleTo(() => recent(page).getByRole('button').first().textContent(), last, 'the character is entered')
    assert.equal((await character(page, 'Kanji', last).boundingBox()).y, lastTop, 'entering it does not move the scroll')
  })

  it('enters a character in every selected cell', async () => {
    const [from, to] = [await cellPixel(page, CELL), await cellPixel(page, CELL + 2)]
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(to.x, to.y, { steps: 20 })
    await page.mouse.up()
    await toggle(page).click()
    await pick(page, 'Cards', '♠')
    await settleTo(() => entered(page), ['♠', '♠', '♠'])
  })

  it('follows the Number sub-mode: Normal takes a pasted word whole, Corner adds to the cell', async () => {
    await toggle(page).click()
    await typeInBox(page, 'Ωx')
    await settleTo(() => entered(page), ['Ωx'])
    await page.keyboard.press('Delete')
    await setTool(page, CORNER)
    await pick(page, 'Greek', 'α')
    await pick(page, 'Greek', 'β')
    await settleTo(() => readSolverMarks(page), ['αβ'])
    assert.deepEqual(await entered(page), [])
  })

  it('keeps the characters used lately first, after a reload too', async () => {
    await toggle(page).click()
    await pick(page, 'Greek', 'α')
    await pick(page, 'Chess', '♔')
    const names = () => recent(page).getByRole('button').allTextContents()
    assert.deepEqual(await settle(names, ['♔', 'α']), ['♔', 'α'])
    await page.reload()
    await waitForDesk(page)
    await setTool(page, NORMAL)
    await toggle(page).click()
    assert.deepEqual(await names(), ['♔', 'α'])
  })

  it('works from the keyboard, and closing it gives the keyboard back to the board', async () => {
    await toggle(page).focus()
    await page.keyboard.press('Enter')
    await character(page, 'Signs', '#').focus()
    await page.keyboard.press('Enter')
    await settleTo(() => entered(page), ['#'])
    await page.keyboard.press('Escape')
    await picker(page).waitFor({ state: 'hidden' })
    assert.equal(await focused(page), 'body')
    await page.keyboard.press('7')
    await settleTo(() => entered(page), ['7'])
  })

  it('closes on Escape from its box, and after a click has handed the keyboard to the board', async () => {
    await toggle(page).click()
    await box(page).press('Escape')
    await picker(page).waitFor({ state: 'hidden' })
    assert.equal(await focused(page), 'body')
    await toggle(page).click()
    await page.keyboard.press('Escape')
    await picker(page).waitFor({ state: 'hidden' })
  })

  it('enters no character in Candidates, and lists none as used', async () => {
    await setTool(page, { mode: 'number', submode: '7' })
    await toggle(page).click()
    await pick(page, 'Greek', 'α')
    assert.equal(await recent(page).getByRole('button').count(), 0)
    assert.equal(await page.evaluate(() => engine.enterText('α')), false)
  })

  it('enters nothing and picks no shape version while the pause covers the board', async () => {
    const called = await page.evaluate(() => {
      engine.pauseTimer()
      const text = engine.enterText('5')
      engine.setTool({ mode: 'symbol', submode: 'star' })
      return [text, engine.pickVersion(3), engine.getVersion()]
    })
    assert.deepEqual(called, [false, false, 1])
    assert.deepEqual(await entered(page), [])
  })

  it('closes on a second press of its button', async () => {
    await toggle(page).click()
    await toggle(page).click()
    await picker(page).waitFor({ state: 'hidden' })
    assert.equal(await focused(page), 'body')
  })
})

describe('a character in a share link', () => {
  it('survives it as a given, and an answer check on it passes', async () => {
    const setter = await openPenpa(browser(), await editLinkOfNewBoard(browser(), { columns: 4 }), { edit: true, contextOptions: DESK_SIZE })
    let link
    let givens
    try {
      const { page } = setter
      await waitForDesk(page)
      await setTool(page, NORMAL)
      await clickCell(page, 5)
      await toggle(page).click()
      await pick(page, 'Greek', 'α')
      await page.getByRole('radio', { name: 'Solution', exact: true }).click()
      await setTool(page, NORMAL)
      await clickCell(page, CELL)
      if (!await picker(page).isVisible()) {
        await toggle(page).click()
      }
      await pick(page, 'Chess', '♔')
      await settleTo(() => entered(page), ['♔'])
      // Penpa+'s answer check reads a character outside A-Z and 0-9 only in a puzzle of this genre.
      await page.evaluate(() => engine.setShareInfo({ genres: ['non-alphanumeric'] }))
      await settleTo(() => page.evaluate(() => engine.getAnswerCheck().ticked), ['sol_number'])
      givens = await page.evaluate(() => engine.getPuzzleId())
      link = (await page.evaluate(() => engine.getLinks())).solve
    } finally {
      await setter.context.close()
    }
    const solve = await openSolvePage(browser(), hashOf(link), { contextOptions: DESK_SIZE })
    try {
      const { page } = solve
      assert.equal(await page.evaluate(() => engine.getPuzzleId()), givens, 'the given α is in the link')
      const solved = () => page.evaluate(() => engine.getState().solved)
      assert.equal(await solved(), false, 'not solved by entering nothing')
      await setTool(page, NORMAL)
      await clickCell(page, CELL)
      await toggle(page).click()
      await pick(page, 'Chess', '♔')
      assert.equal(await settle(solved, true), true)
    } finally {
      await solve.context.close()
    }
  })
})
