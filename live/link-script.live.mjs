import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { openPenpa, useBrowser } from './page.mjs'

const browser = useBrowser()

async function makeLink (build, arg) {
  const { context, page } = await openPenpa(browser())
  const url = await page.evaluate(build, arg)
  await context.close()
  return url.slice(url.indexOf('#'))
}

const sourceLink = (source) => makeLink((source) => {
  pu.share_info.source = source
  return pu.maketext_solve()
}, source)

// Only an http(s) address, or one that resolves to the page's own scheme, is linked.
const SOURCES = [
  { source: 'javascript:alert("link-script")', href: null },
  { source: 'https://example.com/puzzle?id=1', href: 'https://example.com/puzzle?id=1' },
  { source: ' https://example.com/p', href: 'https://example.com/p' },
  { source: '//example.com/p', href: '//example.com/p' }
]

for (const { source, href } of SOURCES) {
  describe(`a solve link whose Source is ${JSON.stringify(source)}`, () => {
    let opened
    before(async () => { opened = await openPenpa(browser(), await sourceLink(source)) })
    after(async () => { await opened?.context.close() })

    it(href === null ? 'is not linked' : `links to ${href}`, async () => {
      assert.equal(await opened.page.evaluate(() => document.querySelector('#puzzlesourcelink').getAttribute('href')), href)
    })
  })
}
