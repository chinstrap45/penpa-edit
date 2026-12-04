// The top bar's words for whether the page can tell the puzzle is solved (#647).
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { before, describe, it } from 'node:test'
import { addContrastHelpers, ANSWER_CELL, buildNumberBoardInPage, GIVEN_CELL, linkFromNewBoard, makeNumberSolveLink, openSolvePage, setTheme, puzzleSolveLinkInPage, textRatio, useBrowser, WCAG_AA_TEXT, withPage } from './page.mjs'
import { steady } from './desk-layout.mjs'
import { galleryEntries } from './gallery-puzzles.mjs'
import { clickCell } from './replay.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const ON = { words: 'Answer check on', tooltip: "You'll be told when the puzzle is solved" }
const NONE = { words: 'No answer check', tooltip: "This link has no answer, so the page can't tell when it's solved" }

// How long a "nothing was announced" check watches; an absent dialog cannot be waited for.
const QUIET_WATCH_MS = 1000

const solvedDialog = (page) => page.getByRole('dialog', { name: 'Puzzle solved' })
const label = (page) => page.locator('.ui-answer-check')

async function read (page) {
  const node = label(page)
  const tooltip = page.locator(`wa-tooltip[for="${await node.getAttribute('id')}"]`)
  return { words: await node.textContent(), tooltip: await tooltip.textContent() }
}

function numberLinkWithoutAnswerInPage () {
  const url = pu.maketext_solve()
  return url.slice(url.indexOf('#'))
}

const numberLinkWithoutAnswer = (browser) => withPage(browser, '', async (page) => {
  await page.evaluate(buildNumberBoardInPage, { given: GIVEN_CELL, answer: ANSWER_CELL })
  return page.evaluate(numberLinkWithoutAnswerInPage)
})

// Two OR categories, a shaded cell and a black square on another: either one solves. `filled: false` ticks both
// categories and draws in neither.
function orAnswerInPage ({ filled }) {
  document.getElementById('nb_size1').value = 4
  document.getElementById('nb_size2').value = 4
  create_newboard()
  const cells = [pu.centerlist[5], pu.centerlist[10]]
  if (filled) {
    pu.pu_a.surface[cells[0]] = 1
    pu.pu_a.symbol[cells[1]] = [2, 'square_LL', 1]
  }
  document.getElementById('sol_or_surface').checked = true
  document.getElementById('sol_or_square').checked = true
  const url = pu.maketext_solve_solution()
  return { query: url.slice(url.indexOf('#')), cells }
}

// Enters the digit that completes the number board's answer.
async function enterAnswer (page) {
  await page.evaluate(() => engine.setTool({ mode: 'number', submode: '1' }))
  await clickCell(page, ANSWER_CELL)
  await page.keyboard.press('2')
}

async function open (t, link, options) {
  const opened = await openSolvePage(browser(), link, options)
  t.after(() => opened.context.close())
  return opened
}

describe('the answer check label', () => {
  it('says the check is on for a link with an answer, and entering it is announced', async (t) => {
    const { page } = await open(t, await makeNumberSolveLink(browser()))
    assert.deepEqual(await read(page), ON)
    await enterAnswer(page)
    await solvedDialog(page).waitFor()
  })

  it('says there is no check for a link without an answer, and the same entry is not announced', async (t) => {
    const { page } = await open(t, await numberLinkWithoutAnswer(browser()))
    assert.deepEqual(await read(page), NONE)
    await enterAnswer(page)
    await settleTo(() => page.evaluate(() => Object.keys(pu.pu_a.number).length), 1, 'the digit is on the board (the premise)')
    await sleep(QUIET_WATCH_MS)
    assert.equal(await solvedDialog(page).count(), 0)
  })

  it('says the check is on for a link with several accepted answers, and one of them is announced', async (t) => {
    const { query, cells } = await linkFromNewBoard(browser(), orAnswerInPage, { filled: true })
    const { page } = await open(t, query)
    assert.deepEqual(await read(page), ON)
    await page.evaluate((cell) => { pu.pu_a.surface[cell] = 1; pu.redraw() }, cells[0])
    await solvedDialog(page).waitFor()
  })

  it('says there is no check for an OR answer with nothing in any category, which nothing can solve', async (t) => {
    const { query } = await linkFromNewBoard(browser(), orAnswerInPage, { filled: false })
    const { page } = await open(t, query)
    assert.deepEqual(await read(page), NONE)
  })

  describe('on the gallery puzzles', () => {
    let entries
    before(async () => { entries = await galleryEntries(browser()) })

    it('says the check is on exactly where the link carries an answer', async (t) => {
      const seen = new Set()
      for (const { id, link } of entries) {
        const hasAnswer = /[#&]a=/.test(link)
        seen.add(hasAnswer)
        const { page, context } = await openSolvePage(browser(), link.slice(link.indexOf('#')))
        t.after(() => context.close())
        assert.deepEqual(await read(page), hasAnswer ? ON : NONE, id)
        await context.close()
      }
      assert.equal(seen.size, 2, 'the gallery has puzzles with and without an answer (the premise)')
    })
  })

  it('follows the pause button, inside the clock\'s group, and is no stop for Tab', async (t) => {
    const { page } = await open(t, await makeNumberSolveLink(browser()))
    assert.equal(await label(page).evaluate((node) => node.previousElementSibling.textContent.trim()), 'Pause')
    assert.equal(await label(page).evaluate((node) => node.nextElementSibling.matches('.ui-bar-divider')), true)
    await page.getByRole('button', { name: 'Pause', exact: true }).focus()
    await page.keyboard.press('Tab')
    assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), 'Restart')
  })

  for (const theme of ['light', 'dark']) {
    it(`is 13px text at ${WCAG_AA_TEXT}:1 or more against the bar in the ${theme} theme`, async (t) => {
      const { page } = await open(t, await makeNumberSolveLink(browser()))
      await setTheme(page, theme)
      await addContrastHelpers(page)
      assert.equal(await label(page).evaluate((node) => getComputedStyle(node).fontSize), '13px')
      const ratio = await textRatio(label(page))
      assert.equal(ratio >= WCAG_AA_TEXT, true, `${ratio.toFixed(2)}:1`)
    })
  }
})

// A heading long enough to meet the controls somewhere in the widths below.
const HEADED = { title: 'A title of some length', author: 'An author', rules: 'Shade some cells.', tabs: ['Surface'] }
const WIDTHS = Array.from({ length: 31 }, (_, i) => 1500 - i * 20)
const NARROW = 1100
// How far two bar items may share before it counts as an overlap: a rounded layout's own error.
const SLACK_PX = 0.5

function readBarInPage () {
  const bar = document.querySelector('.ui-bar')
  const outer = bar.getBoundingClientRect()
  const items = [...bar.children].filter((node) => !node.matches('.ui-spacer') && node.getBoundingClientRect().width > 0)
    .map((node) => { const r = node.getBoundingClientRect(); return { name: node.matches('.ui-timer') ? 'clock' : node.textContent.trim(), left: r.left, right: r.right } })
  const title = bar.querySelector('.ui-title')
  const author = bar.querySelector('.ui-author')
  return {
    labelShown: bar.querySelector('.ui-answer-check').getBoundingClientRect().width > 0,
    compact: bar.classList.contains('is-compact'),
    cut: [title, author].some((node) => node.scrollWidth > node.clientWidth),
    outside: items.filter((item) => item.left < outer.left || item.right > outer.right).map((item) => item.name),
    items
  }
}

const overlaps = ({ items }) => items.flatMap((a, i) => items.slice(i + 1)
  .filter((b) => a.left < b.right - SLACK_PX && b.left < a.right - SLACK_PX).map((b) => `${a.name} / ${b.name}`))

async function barAt (page, width) {
  await page.setViewportSize({ width, height: 720 })
  return steady(page, readBarInPage)
}

const button = (page, name) => page.getByRole('button', { name, exact: true })

async function tryTwice (page) {
  await button(page, 'Try').click()
  await button(page, 'Try').click()
  await page.getByText('Trial 2', { exact: true }).waitFor()
}

const places = ({ items }) => items.filter((item) => ['Undo', 'Redo', 'Try', 'Pause', 'Restart', 'Penpa+', 'Cards', 'Settings'].some((name) => item.name.startsWith(name)))

describe('the answer check label in a bar short of room', () => {
  let link
  before(async () => { link = await linkFromNewBoard(browser(), puzzleSolveLinkInPage, HEADED) })

  it('goes before the heading is cut and before a button shrinks', async (t) => {
    const { page } = await open(t, link)
    const reads = []
    for (const width of WIDTHS) reads.push({ width, ...await barAt(page, width) })
    for (const { width, labelShown, compact, cut } of reads) {
      assert.equal(labelShown && (compact || cut), false, `at ${width}px: ${JSON.stringify({ labelShown, compact, cut })}`)
    }
    assert.equal(reads[0].labelShown, true, 'a wide bar shows it (the premise)')
    assert.equal(reads.some((r) => !r.labelShown && !r.compact && !r.cut), true, 'some width drops the label alone')
    assert.equal((await barAt(page, WIDTHS[0])).labelShown, true, 'and a bar grown back shows it again')
  })

  it('goes where keeping it would leave a two-deep trial no room, so a short heading\'s bar moves no button either', async (t) => {
    const { page } = await open(t, await makeNumberSolveLink(browser()))
    const seen = new Set()
    for (const width of [NARROW, 1040, 1000]) {
      const none = await barAt(page, width)
      seen.add(none.labelShown)
      await tryTwice(page)
      const deep = await steady(page, readBarInPage)
      assert.deepEqual([deep.labelShown, places(deep)], [none.labelShown, places(none)], `at ${width}px`)
      await button(page, 'Discard all').click()
      await page.getByText('Trial 2', { exact: true }).waitFor({ state: 'hidden' })
    }
    assert.equal(seen.size, 2, 'widths with the label and without it (the premise)')
  })

  it(`overlaps nothing at ${NARROW}px wide with a two-deep trial`, async (t) => {
    const { page } = await open(t, link)
    await barAt(page, NARROW)
    await tryTwice(page)
    const read = await steady(page, readBarInPage)
    assert.deepEqual([overlaps(read), read.outside], [[], []])
  })

  it('stays as it was when a trial opens, so no button moves', async (t) => {
    const { page } = await open(t, link)
    const seen = new Set()
    for (const width of [WIDTHS[0], NARROW, 1040]) {
      const none = await barAt(page, width)
      seen.add(none.labelShown)
      await tryTwice(page)
      const deep = await steady(page, readBarInPage)
      assert.deepEqual([deep.labelShown, deep.compact, places(deep)], [none.labelShown, none.compact, places(none)], `at ${width}px`)
      await button(page, 'Discard all').click()
      await page.getByText('Trial 2', { exact: true }).waitFor({ state: 'hidden' })
    }
    assert.equal(seen.size, 2, 'widths with the label and without it (the premise)')
  })
})
