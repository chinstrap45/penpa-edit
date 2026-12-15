import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { openPenpa, useBrowser } from './page.mjs'

const browser = useBrowser()

// `useBrowser` closes a context a test opened and left open, so a file's contexts, and the pages and iframes in them, do
// not pile up until its `after` hook (#833). A context made in a `before` hook is older than every test and stays.
describe('useBrowser', () => {
  let shared
  before(async () => { shared = await browser().newContext() })
  after(async () => { await shared.close() })

  it('lets a test leave its context open', async () => {
    await openPenpa(browser())
    assert.equal(browser().contexts().length, 2, 'the shared context and the test\'s own')
  })

  it('has closed the context the test before it left open', () => {
    assert.deepEqual(browser().contexts(), [shared])
  })

  it('closes a context whose test closed it itself without error', async () => {
    const { context } = await openPenpa(browser())
    await context.close()
  })

  it('keeps a context made in a before hook across tests', () => {
    assert.deepEqual(browser().contexts(), [shared])
  })
})
