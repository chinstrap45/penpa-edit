// A broken edit link on `edit.html` ends on the Setter page's recovery page: an edit link to paste, or New grid or Saved puzzles.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { openPenpa, useBrowser } from './page.mjs'
import { settleTo } from './settle.mjs'
import { editLinkOfNewBoard } from './setter-page.mjs'

const browser = useBrowser()

const BROKEN = '#m=edit&p=!!!notbase64'

async function openBroken (t) {
  const { context, page } = await openPenpa(browser(), BROKEN, { edit: true, welcome: true, ready: () => document.querySelector('.ui-paste') !== null })
  t.after(() => context.close())
  await page.evaluate(() => settingsStore.set('welcomeSeen', true))
  return { page, box: page.getByRole('textbox', { name: 'Edit link' }), error: page.getByRole('alert') }
}

const button = (page, name) => page.getByRole('button', { name, exact: true })

describe('a broken edit link on edit.html', () => {
  it('shows the Setter recovery page: an edit link box, and New grid and Saved puzzles', async (t) => {
    const { page, box } = await openBroken(t)
    await box.waitFor()
    assert.equal(await page.getByRole('heading', { name: 'This edit link didn’t open' }).count(), 1)
    assert.match(await page.locator('#paste-link-input').getAttribute('placeholder'), /edit\.html\?m=edit&p=/)
    assert.equal(await button(page, 'Open').isDisabled(), true)
    assert.equal(await button(page, 'New grid').count(), 1)
    assert.equal(await button(page, 'Saved puzzles').count(), 1)
  })

  for (const [name, dialog] of [['New grid', 'New grid'], ['Saved puzzles', 'Saved puzzles']]) {
    it(`leaves for a fresh Setter page with the ${dialog} dialog open from ${name}`, async (t) => {
      const { page } = await openBroken(t)
      await button(page, name).click()
      await page.getByRole('dialog', { name: dialog }).waitFor()
      assert.equal(new URL(page.url()).hash, '')
      assert.equal(await page.locator('.ui-paste').count(), 0)
    })
  }

  it('opens a pasted edit link, and refuses a solve link', async (t) => {
    const link = 'https://chinstrap45.github.io/penpa-edit/edit.html' + await editLinkOfNewBoard(browser(), { columns: 4 })
    const { page, box, error } = await openBroken(t)
    await box.fill(link.replace('m=edit', 'm=solve'))
    await button(page, 'Open').click()
    await settleTo(async () => /solve link/.test(await error.textContent()), true)
    await box.fill(link)
    await button(page, 'Open').click()
    await page.getByRole('region', { name: 'Board' }).waitFor()
    await page.evaluate(() => engine.ready)
    assert.equal(await page.evaluate(() => engine.getState().columns ?? pu.nx), 4)
  })

  it('opens a pasted puzz.link link on the Setter page', async (t) => {
    const { page, box } = await openBroken(t)
    await box.fill('https://puzz.link/p?nurikabe/5/5/1g2g3')
    await button(page, 'Open').click()
    await page.getByRole('region', { name: 'Board' }).waitFor()
    await page.evaluate(() => engine.ready)
    assert.deepEqual(await page.evaluate(() => [pu.nx, pu.mmode === 'solve']), [5, false])
  })
})
