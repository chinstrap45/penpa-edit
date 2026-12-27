import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { FORK_URL } from '../test/redirect-urls.mjs'
import { openPenpa, serveDocs, useBrowser } from './page.mjs'

const browser = useBrowser()

const LOCALHOST = 'http://localhost'
const LOCAL_PAGE = `${LOCALHOST}/engine-test.html`

const baseUrlWithShortening = (page, on) => page.evaluate((shorten) => {
  UserSettings.shorten_links = shorten
  return pu.maketext_baseurl()
}, on)

describe('the base address of a share link from a local page', () => {
  it('names the fork on a file:// page with shortening on', async () => {
    const { context, page } = await openPenpa(browser())
    assert.equal(await baseUrlWithShortening(page, true), FORK_URL)
    await context.close()
  })

  it('names the fork on a localhost page with shortening on', async () => {
    const { context, page } = await openPenpa(browser(), '', { url: LOCAL_PAGE, setup: (ctx) => serveDocs(ctx, LOCALHOST) })
    assert.equal(await baseUrlWithShortening(page, true), FORK_URL)
    await context.close()
  })

  it('keeps the localhost page\'s own address with shortening off', async () => {
    const { context, page } = await openPenpa(browser(), '', { url: LOCAL_PAGE, setup: (ctx) => serveDocs(ctx, LOCALHOST) })
    assert.equal(await baseUrlWithShortening(page, false), LOCAL_PAGE)
    await context.close()
  })
})
