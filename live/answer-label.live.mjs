import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { before, describe, it } from 'node:test'
import { addContrastHelpers, ANSWER_CELL, buildNumberBoardInPage, GIVEN_CELL, linkFromNewBoard, linkOfKindInPage, makeNumberSolveLink, openSolvePage, setTheme, textRatio, typeDigitInPage, openMore, typedDigits, useBrowser, WCAG_AA_TEXT, withPage } from './page.mjs'
import { galleryEntries, recordedEntries } from './gallery-puzzles.mjs'
import { readRecording } from './recordings.mjs'
import { clickCell, replay } from './replay.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

function shadeAnswerButOneInPage () {
  engine.setTool({ mode: 'surface' })
  const shaded = JSON.parse(pu.solution)[0].map(Number)
  const rest = shaded.pop()
  for (const cell of shaded) pu.pu_a.surface[cell] = 1
  pu.redraw()
  return pu.centerlist.indexOf(rest)
}

// Two OR categories, a shaded cell and a black square on another: either one solves. `filled: false` ticks both
// categories and draws in neither.
function orAnswerLinkInPage ({ filled }) {
  create_newboard(undefined, { ...newgrid_form(), size1: 4, size2: 4 })
  const [shaded, boxed] = [5, 10]
  const cells = [pu.centerlist[shaded], pu.centerlist[boxed]]
  if (filled) {
    pu.pu_a.surface[cells[0]] = 1
    pu.pu_a.symbol[cells[1]] = [2, 'square_LL', 1]
  }
  pu.answer_check.add('sol_or_surface')
  pu.answer_check.add('sol_or_square')
  const url = pu.maketext_solve_solution()
  return { query: url.slice(url.indexOf('#')), shaded }
}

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
  return page.evaluate(linkOfKindInPage, 'unanswered')
})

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

  for (const theme of ['light', 'dark']) {
    it(`is 13px text at ${WCAG_AA_TEXT}:1 or more against the "⋯" menu in the ${theme} theme`, async (t) => {
      const { page } = await open(t, await makeNumberSolveLink(browser()))
      await setTheme(page, theme)
      await addContrastHelpers(page)
      await openMore(page)
      assert.equal(await label(page).evaluate((node) => getComputedStyle(node).fontSize), '13px')
      const ratio = await textRatio(label(page))
      assert.equal(ratio >= WCAG_AA_TEXT, true, `${ratio.toFixed(2)}:1`)
    })
  }
})
