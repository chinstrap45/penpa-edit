import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { openPenpa, useBrowser } from './page.mjs'
import { settle, settleTo } from './settle.mjs'

const browser = useBrowser()

describe('number mode, circle submode (PR 216)', () => {
  it('deletes an empty circle on one more backspace', async () => {
    const { context, page } = await openPenpa(browser())
    const remains = await page.evaluate(() => {
      const k = pu.nx0 * 2 + 3
      pu.mode.qa = 'pu_q'
      pu.mode.pu_q.edit_mode = 'number'
      pu.mode.pu_q.number = ['1']
      pu.selection = [k]
      pu.pu_q.number[k] = ['', 1, '1']
      pu.key_backspace()
      return k in pu.pu_q.number
    })
    assert.equal(remains, false)
    await context.close()
  })
})

describe('long links and Load URL (PR 229)', () => {
  const LONG_LINK = 'x'.repeat(9000)

  it('warns about a very long link only while the setting is on', async () => {
    const { context, page } = await openPenpa(browser())
    const popup = () => page.evaluate(() => Boolean(document.querySelector('.swal2-popup.swal2-show')))
    await page.evaluate((text) => update_textarea(text), LONG_LINK)
    await settleTo(popup, true, 'popup with the setting on')
    await page.evaluate(() => { Swal.close(); UserSettings.warn_long_links = false })
    await settleTo(popup, false)
    await page.evaluate((text) => update_textarea(text), LONG_LINK)
    assert.equal(await settle(popup, true), false, 'no popup with the setting off')
    await context.close()
  })

  it('reads back what the shorten-links setter was given', async () => {
    const { context, page } = await openPenpa(browser())
    const read = await page.evaluate(() => {
      UserSettings.shorten_links = true
      const on = UserSettings.shorten_links
      UserSettings.shorten_links = false
      return [on, UserSettings.shorten_links]
    })
    assert.deepEqual(read, [true, false])
    await context.close()
  })

  // Loads one number's link, built by `makeUrl`, through Load URL; returns a reader of the clue count it arrives with.
  const loadedClues = async (page, makeUrl) => {
    await page.evaluate(() => {
      pu.mode.qa = 'pu_q'
      pu.pu_q.number = {}
      pu.pu_q.number[pu.nx0 * 2 + 3] = ['7', 1, '1']
    })
    const data = await page.evaluate(() => pu.maketext().split('#').pop().split('?').pop())
    await page.evaluate(() => { pu.pu_q.number = {} })
    await page.evaluate((url) => import_url(url), makeUrl(data))
    return () => page.evaluate(() => Object.keys(pu.pu_q.number).length)
  }

  for (const [name, makeUrl] of [
    ['a URL with no penpa-edit in its path', (d) => `https://example.test/local/dev/?${d}`],
    ['a link pasted without https://', (d) => `chinstrap45.github.io/penpa-edit/?${d}`]
  ]) {
    it(`loads ${name}`, async () => {
      const { context, page } = await openPenpa(browser())
      const read = await loadedClues(page, makeUrl)
      await settleTo(read, 1)
      await context.close()
    })
  }
})
