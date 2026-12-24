// The top bar's words for whether the page can tell the puzzle is solved (#647).
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { before, describe, it } from 'node:test'
import { addContrastHelpers, ANSWER_CELL, buildNumberBoardInPage, GIVEN_CELL, linkFromNewBoard, linkOfButtonInPage, makeNumberSolveLink, openSolvePage, setTheme, puzzleSolveLinkInPage, textRatio, typeDigitInPage, typedDigits, useBrowser, WCAG_AA_TEXT, withPage } from './page.mjs'
import { outside, overlapping, readBarInPage, steady, tryTwice } from './desk-layout.mjs'
import { orAnswerLinkInPage, shadeAnswerButOneInPage } from './answer-label-boards.mjs'
import { galleryEntries, recordedEntries } from './gallery-puzzles.mjs'
import { readRecording } from './recordings.mjs'
import { clickCell, replay } from './replay.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const carriesAnswer = (link) => /[#&]a=/.test(link)

// Read here, not in a hook: each answered recording is a test of its own, with its own time limit.
const ANSWERED = (await recordedEntries()).filter(({ link }) => carriesAnswer(link))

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

// Enters the digit that completes the number board's answer.
async function enterAnswer (page) {
  await page.evaluate(() => engine.setTool({ mode: 'number', submode: '1' }))
  await clickCell(page, ANSWER_CELL)
  await page.keyboard.press('2')
}

async function withSolvePage (link, act) {
  const { context, page } = await openSolvePage(browser(), link)
  try {
    return await act(page)
  } finally {
    await context.close()
  }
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
    await settleTo(() => typedDigits(page), ['2'], 'the digit is on the board (the premise)')
    await sleep(QUIET_WATCH_MS)
    assert.equal(await solvedDialog(page).count(), 0)
  })

  it('says the check is on for a link with several accepted answers, and one of them is announced', async (t) => {
    const { query, shaded } = await linkFromNewBoard(browser(), orAnswerLinkInPage, { filled: true })
    const { page } = await open(t, query)
    assert.deepEqual(await read(page), ON)
    await page.evaluate(() => engine.setTool({ mode: 'surface' }))
    await clickCell(page, shaded)
    await solvedDialog(page).waitFor()
  })

  it('says there is no check for an OR answer with nothing in any category, which nothing can solve', async (t) => {
    const { query } = await linkFromNewBoard(browser(), orAnswerLinkInPage, { filled: false })
    const { page } = await open(t, query)
    assert.deepEqual(await read(page), NONE)
  })

  describe('on the gallery puzzles', () => {
    let entries
    before(async () => { entries = await galleryEntries(browser()) })

    it('says the check is on exactly where the link carries an answer', async () => {
      const seen = new Set()
      for (const { id, link } of entries) {
        const hasAnswer = carriesAnswer(link)
        seen.add(hasAnswer)
        // One page at a time, so the browser holds one entry's page and not all of them.
        await withSolvePage(link.slice(link.indexOf('#')), async (page) => assert.deepEqual(await read(page), hasAnswer ? ON : NONE, id))
      }
      assert.equal(seen.size, 2, 'the gallery has puzzles with and without an answer (the premise)')
    })
  })

  // The built entries have no recording: `large` is the answered one, and its answer is entered below.
  describe('on the answered recorded gallery puzzles', () => {
    it('there are some (the premise)', () => assert.notEqual(ANSWERED.length, 0))

    for (const { id, recording } of ANSWERED) {
      it(`is right about ${id}: its solve ends with Penpa+'s check saying solved`, async () => {
        const { checkpoints, report } = await replay(browser(), await readRecording(recording), { id })
        assert.equal(report, null)
        assert.match(checkpoints.at(-1).state, /^sol_flag = 1$/m)
      })
    }
  })

  it('is right about the large entry: shading what its answer shades is announced as solved, a digit noted on it aside', async (t) => {
    const { link } = (await galleryEntries(browser())).find((entry) => entry.id === 'large')
    const { page } = await open(t, link)
    // Its check compares Shading alone; with no box ticked Penpa+ would compare the digit too.
    await page.evaluate(typeDigitInPage, { index: 1, digit: '5' })
    // The last cell is a click, so the check runs as it does for a solver.
    const last = await page.evaluate(shadeAnswerButOneInPage)
    assert.equal(await solvedDialog(page).count(), 0, 'one cell short (the premise)')
    await clickCell(page, last)
    await solvedDialog(page).waitFor()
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
// Wide enough that a short heading's bar still shows the words.
const WITH_WORDS = 1360

async function barAt (page, width) {
  await page.setViewportSize({ width, height: 720 })
  return steady(page, readBarInPage)
}

const button = (page, name) => page.getByRole('button', { name, exact: true })

const BUTTONS = ['Undo', 'Redo', 'Try', 'Pause', 'Restart', 'Penpa+', 'Copy replay link', 'Set a puzzle', 'Cards', 'Help', 'Settings']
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
    assert.equal(await assertTrialMovesNothing(page, [WITH_WORDS, 1040, 1020]), true, 'widths with the words and without (the premise)')
  })

  it('keeps its decision into a tenth trial, whose label is wider', async (t) => {
    const { page } = await open(t, await makeNumberSolveLink(browser()))
    // The narrowest width that shows the words, where the least room is to spare.
    let width = WITH_WORDS
    while ((await barAt(page, width - 2)).labelShown) width -= 2
    const none = await barAt(page, width)
    assert.equal(none.labelShown, true, 'the words show at this width (the premise)')
    for (let depth = 1; depth <= 10; depth++) await button(page, 'Try').click()
    await page.getByText('Trial 10', { exact: true }).waitFor()
    const deep = await steady(page, readBarInPage)
    assert.deepEqual([deep.labelShown, places(deep)], [none.labelShown, places(none)], `at ${width}px`)
  })
})
