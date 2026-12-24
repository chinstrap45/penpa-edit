// Copy replay link on the solve page (#825): the copied link names upstream's site (#907) and opens Penpa+'s replay player there on the solve so far.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { barButton, DIGIT_CELL, MARK_CELL, openNumberBoard, openPenpa, PENPA_MARK, readSolverDigits, serveDocs, SHADED_CELL, typeDigitInPage, UPSTREAM_PAGE, UPSTREAM_SITE, useBrowser, waitForDesk } from './page.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

// Cells and digits in an order that is not the board's, so a replay in board order would show.
const MOVES = [[SHADED_CELL, '3'], [DIGIT_CELL, '1'], [MARK_CELL, '2']]

const button = (page) => barButton(page, 'Copy replay link')

async function openSolver (t) {
  const opened = await openNumberBoard(browser())
  t.after(() => opened.context.close())
  await opened.context.grantPermissions(['clipboard-read', 'clipboard-write'])
  return opened.page
}

async function enter (page, moves) {
  for (const [index, digit] of moves) await page.evaluate(typeDigitInPage, { index, digit })
}

async function copyLink (page) {
  await button(page).click()
  await settleTo(() => page.getByRole('status').filter({ hasText: 'Copied the replay link.' }).count(), 1, 'the page says it copied')
  return page.evaluate(() => navigator.clipboard.readText())
}

// The player on upstream's site is served from this checkout's `docs/`: the network is stubbed.

// The solver's digits after each step of the player, from its empty start to its last move.
async function playback (t, link) {
  const { context, page } = await openPenpa(browser(), '', { url: link, setup: (context) => serveDocs(context, UPSTREAM_SITE.replace(/\/$/, '')) })
  t.after(() => context.close())
  const forward = page.locator('#replay_forward_btn')
  await forward.waitFor()
  const seen = [await readSolverDigits(page)]
  while (await page.evaluate(() => pu.pu_a.command_redo.__a.length > 0)) {
    await forward.click()
    seen.push(await readSolverDigits(page))
  }
  return seen
}

// What the player must show: the digits as the solve page held them after each of `moves`, starting empty.
async function statesWhileEntering (page, moves, from) {
  const seen = from ? [...from] : [await readSolverDigits(page)]
  for (const move of moves) {
    await enter(page, [move])
    seen.push(await readSolverDigits(page))
  }
  return seen
}

describe('Copy replay link', () => {
  it('copies a link on upstream\'s site, carrying the mark', async (t) => {
    const page = await openSolver(t)

    const link = await copyLink(page)

    assert.match(link, UPSTREAM_PAGE)
    assert.equal(link.includes(`&${PENPA_MARK}`), true, 'the Redirect script leaves it there')
  })

  it('copies a link that plays the solver\'s marks back in order', async (t) => {
    const page = await openSolver(t)
    const expected = await statesWhileEntering(page, MOVES)

    const link = await copyLink(page)

    assert.deepEqual(await playback(t, link), expected)
  })

  it('keeps the moves made before a reload', async (t) => {
    const page = await openSolver(t)
    const before = await statesWhileEntering(page, MOVES.slice(0, 2))
    assert.equal(await page.evaluate(() => engine.saveProgress()), true)
    await page.reload()
    await waitForDesk(page)
    await settleTo(() => readSolverDigits(page), before.at(-1), 'the reload kept the digits')
    const expected = await statesWhileEntering(page, MOVES.slice(2), before)

    const link = await copyLink(page)

    assert.deepEqual(await playback(t, link), expected)
  })

  it('shows a plain message and the selected link, kept until closed, when the clipboard is not allowed', async (t) => {
    const page = await openSolver(t)
    await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('blocked')) })
    await page.clock.install()

    await button(page).click()

    const notice = page.getByRole('alert').filter({ hasText: 'This browser did not let the page copy the replay link. Copy it from here:' })
    await notice.waitFor()
    assert.doesNotMatch(await notice.textContent(), /blocked/)
    // Past any time a notice would go by itself.
    await page.clock.fastForward(60000)
    const field = notice.getByRole('textbox', { name: 'Link to copy' })
    const value = await field.inputValue()
    assert.match(value, UPSTREAM_PAGE)
    assert.equal(value.includes(`&${PENPA_MARK}`), true)
    await settleTo(() => field.evaluate((node) => [node.value.slice(node.selectionStart, node.selectionEnd), document.activeElement === node]), [value, true])
    assert.equal(await notice.isVisible(), true, 'it stays')
    await notice.getByRole('button', { name: 'Close' }).click()
    assert.equal(await notice.isVisible(), false)
  })

  it('says so when Penpa+ cannot encode the replay', async (t) => {
    const page = await openSolver(t)
    // Penpa+ writes its own failure into the link rather than throwing.
    await page.evaluate(() => { pu.maketext_replay = () => `${location.href}&r=penpaerror` })

    await button(page).click()

    await settleTo(() => page.getByRole('alert').filter({ hasText: 'Could not make the replay link.' }).count(), 1, 'the page says it failed')
  })

  it('is not on the Setter page', async (t) => {
    const { context, page } = await openPenpa(browser(), '', { edit: true })
    t.after(() => context.close())
    await barButton(page, 'Share').waitFor()

    assert.equal(await button(page).count(), 0)
  })
})
