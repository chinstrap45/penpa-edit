import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { FORK_URL } from '../test/redirect-urls.mjs'
import { openPenpa, PENPA_ORIGIN, serveDocs, useBrowser } from './page.mjs'

const browser = useBrowser()

const LOCALHOST = 'http://localhost'
const LOCAL_PAGE = `${LOCALHOST}/engine-test.html`

const baseUrl = (page) => page.evaluate(() => pu.maketext_baseurl())

describe('the base address of a share link from a local page', () => {
  it('names the fork on a file:// page', async () => {
    const { context, page } = await openPenpa(browser())
    assert.equal(await baseUrl(page), FORK_URL)
    await context.close()
  })

  it('names the fork on a localhost page', async () => {
    const { context, page } = await openPenpa(browser(), '', { url: LOCAL_PAGE, setup: (ctx) => serveDocs(ctx, LOCALHOST) })
    assert.equal(await baseUrl(page), FORK_URL)
    await context.close()
  })

  it('keeps a served page\'s own address', async () => {
    const { context, page } = await openPenpa(browser(), '', { served: true })
    assert.equal(await baseUrl(page), `${PENPA_ORIGIN}/engine-test.html`)
    await context.close()
  })
})
