// The top bar's words for whether the page can tell the puzzle is solved (#647).
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { before, describe, it } from 'node:test'
import { addContrastHelpers, ANSWER_CELL, buildNumberBoardInPage, GIVEN_CELL, linkFromNewBoard, linkOfButtonInPage, makeNumberSolveLink, openSolvePage, setTheme, puzzleSolveLinkInPage, textRatio, useBrowser, WCAG_AA_TEXT, withPage } from './page.mjs'
import { overlaps, SLACK_PX, steady } from './desk-layout.mjs'
import { galleryEntries } from './gallery-puzzles.mjs'
import { readRecording } from './recordings.mjs'
import { clickCell, replay } from './replay.mjs'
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

const numberLinkWithoutAnswer = (browser) => withPage(browser, '', async (page) => {
  await page.evaluate(buildNumberBoardInPage, { given: GIVEN_CELL, answer: ANSWER_CELL })
  return page.evaluate(linkOfButtonInPage, 'savetext_solve')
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

async function open (t, link) {
  const opened = await openSolvePage(browser(), link)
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
        const { page } = await open(t, link.slice(link.indexOf('#')))
        assert.deepEqual(await read(page), hasAnswer ? ON : NONE, id)
      }
      assert.equal(seen.size, 2, 'the gallery has puzzles with and without an answer (the premise)')
    })

    it('is right about the answered ones: each one\'s recorded solve ends with Penpa+\'s check saying solved', async () => {
      const answered = entries.filter(({ link }) => /[#&]a=/.test(link))
      for (const { id } of answered) {
        const recording = await readRecording(`solve/${id}`)
        const { checkpoints, report } = await replay(browser(), recording, { id })
        assert.equal(report, null, id)
        assert.match(checkpoints.at(-1).state, /^sol_flag = 1$/m, `${id} ends solved`)
      }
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

// A heading long enough to meet the controls somewhere in the widths below, and one wider than a two-deep trial box,
// which runs out of room while the bar still has free room for a trial.
const HEADED = { title: 'A title of some length', author: 'An author', rules: 'Shade some cells.', tabs: ['Surface'] }
const LONG_HEADED = { ...HEADED, title: 'A sixty character title that no narrow bar can hold in full!', author: 'An author with thirty letters!' }
const WIDTHS = Array.from({ length: 31 }, (_, i) => 1500 - i * 20)
const NARROW = 1100

function readBarInPage () {
  const bar = document.querySelector('.ui-bar')
  const outer = bar.getBoundingClientRect()
  const items = [...bar.children].filter((node) => !node.matches('.ui-spacer') && node.getBoundingClientRect().width > 0)
    .map((node) => { const r = node.getBoundingClientRect(); return { name: node.matches('.ui-timer') ? 'clock' : node.textContent.trim(), x: r.x, y: r.y, w: r.width, h: r.height } })
  const title = bar.querySelector('.ui-title')
  const author = bar.querySelector('.ui-author')
  return {
    labelShown: bar.querySelector('.ui-answer-check').getBoundingClientRect().width > 0,
    compact: bar.classList.contains('is-compact'),
    cut: [title, author].some((node) => node.scrollWidth > node.clientWidth),
    bar: { left: outer.left, right: outer.right },
    items
  }
}

const overlapping = ({ items }) => items.flatMap((a, i) => items.slice(i + 1).filter((b) => overlaps(a, b)).map((b) => `${a.name} / ${b.name}`))
const outside = ({ bar, items }) => items.filter((item) => item.x < bar.left - SLACK_PX || item.x + item.w > bar.right + SLACK_PX).map((item) => item.name)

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

const BUTTONS = ['Undo', 'Redo', 'Try', 'Pause', 'Restart', 'Penpa+', 'Cards', 'Settings']
const places = ({ items }) => items.filter((item) => BUTTONS.some((name) => item.name.startsWith(name)))

// At each width, reads the bar with no trial and two deep, and checks the words, the buttons' size and their places stay.
// Returns whether the words showed at some width and not at another.
async function assertTrialMovesNothing (page, widths) {
  const seen = new Set()
  for (const width of widths) {
    const none = await barAt(page, width)
    seen.add(none.labelShown)
    await tryTwice(page)
    const deep = await steady(page, readBarInPage)
    assert.deepEqual([deep.labelShown, deep.compact, places(deep)], [none.labelShown, none.compact, places(none)], `at ${width}px`)
    await button(page, 'Discard all').click()
    await page.getByText('Trial 2', { exact: true }).waitFor({ state: 'hidden' })
  }
  return seen.size === 2
}

describe('the answer check label in a bar short of room', () => {
  let link
  let longLink
  before(async () => {
    link = await linkFromNewBoard(browser(), puzzleSolveLinkInPage, HEADED)
    longLink = await linkFromNewBoard(browser(), puzzleSolveLinkInPage, LONG_HEADED)
  })

  for (const [name, headed] of [['a short heading', () => link], ['a heading wider than a trial box', () => longLink]]) {
    it(`goes before the heading is cut and before a button shrinks, with ${name}`, async (t) => {
      const { page } = await open(t, headed())
      const reads = []
      for (const width of WIDTHS) reads.push({ width, ...await barAt(page, width) })
      for (const { width, labelShown, compact, cut } of reads) {
        assert.equal(labelShown && (compact || cut), false, `at ${width}px: ${JSON.stringify({ labelShown, compact, cut })}`)
      }
      assert.equal(reads.some((r) => !r.labelShown), true, 'some width drops it (the premise)')
      const widest = await barAt(page, 1920)
      assert.equal(widest.labelShown, true, 'and a bar grown wide shows it again')
    })
  }

  it(`overlaps nothing at ${NARROW}px wide with a two-deep trial`, async (t) => {
    const { page } = await open(t, longLink)
    await barAt(page, NARROW)
    await tryTwice(page)
    const read = await steady(page, readBarInPage)
    assert.deepEqual([overlapping(read), outside(read)], [[], []])
  })

  it('stays as it was when a trial opens, so no button moves', async (t) => {
    const { page } = await open(t, link)
    assert.equal(await assertTrialMovesNothing(page, [WIDTHS[0], NARROW, 1040]), true, 'widths with the words and without (the premise)')
  })

  it('goes where keeping it would leave a two-deep trial no room, so a short heading\'s bar moves no button either', async (t) => {
    const { page } = await open(t, await makeNumberSolveLink(browser()))
    assert.equal(await assertTrialMovesNothing(page, [1200, 1040, 1000]), true, 'widths with the words and without (the premise)')
  })

  it('keeps its decision into a tenth trial, whose label is wider', async (t) => {
    const { page } = await open(t, await makeNumberSolveLink(browser()))
    // The narrowest width that shows the words, where the least room is to spare.
    let width = 1200
    while ((await barAt(page, width - 2)).labelShown) width -= 2
    const none = await barAt(page, width)
    for (let depth = 1; depth <= 10; depth++) await button(page, 'Try').click()
    await page.getByText('Trial 10', { exact: true }).waitFor()
    const deep = await steady(page, readBarInPage)
    assert.deepEqual([deep.labelShown, places(deep)], [none.labelShown, places(none)], `at ${width}px`)
  })
})
