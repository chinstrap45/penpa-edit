// A broken edit link on `edit.html` ends on the Setter's Paste page: an edit link to paste, or New grid or Saved puzzles.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { answerLeaving, openPenpa, useBrowser, waitForDesk } from './page.mjs'
import { settleTo } from './settle.mjs'
import { editLinkOfNewBoard } from './setter-page.mjs'

const browser = useBrowser()

const BROKEN = '#m=edit&p=!!!notbase64'

async function openBroken (t, { welcomeSeen = true } = {}) {
  const { context, page } = await openPenpa(browser(), BROKEN, { edit: true, welcome: true, ready: () => document.querySelector('.ui-paste') !== null })
  t.after(() => context.close())
  if (welcomeSeen) {
    await page.evaluate(() => settingsStore.set('welcomeSeen', true))
  }
  return { page, box: page.getByRole('textbox', { name: 'Edit link' }), error: page.getByRole('alert') }
}

const button = (page, name) => page.getByRole('button', { name, exact: true })

describe('a broken edit link on edit.html', () => {
  it('shows an edit link box, and New grid and Saved puzzles', async (t) => {
    const { page, box } = await openBroken(t)
    await box.waitFor()
    assert.equal(await page.getByRole('heading', { name: "This edit link didn't open" }).count(), 1)
    assert.match(await page.locator('#paste-link-input').getAttribute('placeholder'), /edit\.html\?m=edit&p=/)
    assert.equal(await button(page, 'Open').isDisabled(), true)
    assert.equal(await button(page, 'New grid').count(), 1)
    assert.equal(await button(page, 'Saved puzzles').count(), 1)
  })

  for (const name of ['New grid', 'Saved puzzles']) {
    it(`leaves for a fresh Setter page with the ${name} dialog open, once`, async (t) => {
      const { page } = await openBroken(t)
      await button(page, name).click()
      await page.getByRole('dialog', { name }).waitFor()
      assert.equal(new URL(page.url()).hash, '')
      assert.equal(await page.locator('.ui-paste').count(), 0)
      await page.reload()
      await waitForDesk(page)
      assert.equal(await page.getByRole('dialog', { name }).count(), 0, 'a reload asks for no dialog')
    })

    it(`puts no Welcome over the ${name} dialog on a first visit, and keeps it for the next`, async (t) => {
      const { page } = await openBroken(t, { welcomeSeen: false })
      await button(page, name).click()
      await page.getByRole('dialog', { name }).waitFor()
      assert.equal(await page.locator('.ui-welcome').count(), 0)
      assert.notEqual(await page.evaluate(() => settingsStore.get('welcomeSeen')), true)
    })
  }

  it('keeps its own address when the setter stays at the browser\'s leave prompt over a pasted link', async (t) => {
    const link = 'https://chinstrap45.github.io/penpa-edit/edit.html' + await editLinkOfNewBoard(browser(), { columns: 4 })
    const { page, box } = await openBroken(t)
    const asked = answerLeaving(page, { leave: false })
    await page.evaluate(() => { UserSettings.reload_button = 1 })
    const address = page.url()
    await box.fill(link)
    await button(page, 'Open').click()
    await settleTo(() => asked, ['beforeunload'], 'the browser asked')
    assert.equal(page.url(), address)
  })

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
    assert.equal(await page.evaluate(() => pu.nx), 4)
  })

  it('opens a pasted puzz.link link on the Setter page', async (t) => {
    const { page, box } = await openBroken(t)
    await box.fill('https://puzz.link/p?nurikabe/5/5/1g2g3')
    await button(page, 'Open').click()
    await page.getByRole('region', { name: 'Board' }).waitFor()
    await page.evaluate(() => engine.ready)
    assert.deepEqual(await page.evaluate(() => [pu.nx, pu.mmode === 'solve']), [5, false])
  })

  it('shows a puzz.link link that cannot be imported, with the link to open and no board sentence', async (t) => {
    const { page, box, error } = await openBroken(t)
    await box.fill('https://puzz.link/p?starbattle/10/10/')
    await button(page, 'Open').click()
    await error.getByRole('link', { name: 'open it on puzz.link' }).waitFor()
    assert.equal(await error.innerText(), 'This puzz.link link could not be imported. It may be incomplete or damaged.\nIt may still open on puzz.link: open it on puzz.link.')
  })

  it('says a link could not be opened when opening it throws', async (t) => {
    const { page, box, error } = await openBroken(t)
    await page.evaluate(() => { engine.loadLink = () => Promise.reject(new Error('planted')) })
    await box.fill('https://puzz.link/p?nurikabe/5/5/1g2g3')
    await button(page, 'Open').click()
    await settleTo(() => error.textContent(), 'This link could not be opened.')
  })
})
