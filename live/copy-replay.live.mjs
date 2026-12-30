import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { controlButton, openPenpa, PENPA_MARK, readSolverDigits, typeDigitInPage, UPSTREAM_PAGE, useBrowser, waitForDesk, chooseAction, moreItem, openMore, allowClipboard, readClipboard } from './page.mjs'
import { setRightCardsClosed } from './desk-layout.mjs'
import { settleTo } from './settle.mjs'
import { unpackUpstreamDocs } from './upstream-docs.mjs'
import { DIGIT_CELL, MARK_CELL, SHADED_CELL, openNumberBoard } from './boards.mjs'

const browser = useBrowser()

// Cells and digits in an order that is not the board's, so a replay in board order would show.
const MOVES = [[SHADED_CELL, '3'], [DIGIT_CELL, '1'], [MARK_CELL, '2']]

const copyReplay = (page) => chooseAction(page, 'Copy replay link')

async function openSolver (t) {
  const opened = await openNumberBoard(browser())
  t.after(() => opened.context.close())
  await allowClipboard(opened.context)
  return opened.page
}

async function enter (page, moves) {
  for (const [index, digit] of moves) await page.evaluate(typeDigitInPage, { index, digit })
}

async function copyLink (page) {
  await copyReplay(page)
  await settleTo(() => page.getByRole('status').filter({ hasText: 'Copied the replay link.' }).count(), 1, 'the page says it copied')
  return readClipboard(page)
}

// The link names upstream's site, so upstream's own player plays it, from upstream/master's `docs/`: the network is stubbed.
async function playback (t, link) {
  const upstream = unpackUpstreamDocs()
  t.after(() => upstream.remove())
  const { context, page } = await openPenpa(browser(), link.slice(link.indexOf('#')), { url: upstream.pageUrl })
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

    await copyReplay(page)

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

  it('leaves the focus on the link to copy by hand once the menu has closed', async (t) => {
    const page = await openSolver(t)
    await page.evaluate(() => {
      navigator.clipboard.writeText = () => Promise.reject(new Error('blocked'))
      // Past the timeouts that hand the focus back to the board.
      window.menuClosed = new Promise((resolve) => document.querySelector('.ui-more').addEventListener('wa-after-hide', () => setTimeout(resolve, 200), { once: true }))
    })
    await setRightCardsClosed(page, true)
    await openMore(page)
    await moreItem(page, 'Copy replay link').click()
    await page.evaluate(() => window.menuClosed)
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Link to copy')
  })

  it('says so when Penpa+ cannot encode the replay', async (t) => {
    const page = await openSolver(t)
    // Penpa+ writes its own failure into the link rather than throwing.
    await page.evaluate(() => { pu.maketext_replay = () => `${location.href}&r=penpaerror` })

    await copyReplay(page)

    await settleTo(() => page.getByRole('alert').filter({ hasText: 'Could not make the replay link.' }).count(), 1, 'the page says it failed')
  })

  it('is not on the Setter page', async (t) => {
    const { context, page } = await openPenpa(browser(), '', { edit: true })
    t.after(() => context.close())
    await controlButton(page, 'Share').waitFor()

    assert.equal(await controlButton(page, 'Copy replay link').count(), 0)
  })
})
