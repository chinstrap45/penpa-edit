import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { openPenpa, useBrowser } from './page.mjs'

const browser = useBrowser()

// The last test reads what the one before it left behind, so those two run in this order. Contexts are compared by identity:
// `deepEqual` or `equal` on the objects walks Playwright's context objects, which fails slowly and prints nothing readable, so the check is of `===`.
describe('useBrowser', () => {
  let shared
  before(async () => { shared = await browser().newContext() })
  after(async () => { await shared.close() })

  it('runs in the browser PENPA_BROWSER names', () => {
    assert.equal(browser().browserType().name(), process.env.PENPA_BROWSER || 'chromium')
  })

  it('lets a test leave its context open', async () => {
    const { context } = await openPenpa(browser())
    const open = browser().contexts()
    assert.equal(open.length, 2)
    assert.ok(open.includes(shared) && open.includes(context), 'the shared context and the test\'s own')
  })

  it('has closed that context, and kept the one a before hook made', () => {
    const open = browser().contexts()
    assert.equal(open.length, 1)
    assert.equal(open[0] === shared, true, 'only the shared context is left')
  })
})
