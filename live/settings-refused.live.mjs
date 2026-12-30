// A setting the browser will not store still applies on the desk pages, and one notice says so (#1314).
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { DESK_SIZE, openPenpa, refuseStorageInPage, useBrowser, waitForDesk } from './page.mjs'
import { openNumberBoard } from './boards.mjs'

const browser = useBrowser()

describe('a setting the browser will not store', () => {
  const PAGES = {
    solve: () => openNumberBoard(browser()),
    Setter: async () => {
      const opened = await openPenpa(browser(), '', { edit: true, contextOptions: DESK_SIZE })
      await waitForDesk(opened.page)
      return opened
    }
  }
  for (const [name, open] of Object.entries(PAGES)) {
    it(`applies, and one notice says it is not saved, on the ${name} page`, async (t) => {
      const { context, page } = await open()
      t.after(() => context.close())
      await page.evaluate(refuseStorageInPage, { prefix: 'chinstrap-settings' })
      await page.evaluate(() => engine.setTheme('dark'))
      const notice = page.getByRole('alert').filter({ hasText: 'Your settings are not being saved in this browser. They hold until you close this page.' })
      await notice.waitFor()
      assert.equal(await page.evaluate(() => engine.getSettings().theme), 'dark')
      await page.evaluate(() => engine.setTheme('light'))
      assert.equal(await page.evaluate(() => engine.getSettings().theme), 'light')
      assert.equal(await notice.count(), 1)
      await notice.getByRole('button', { name: 'Dismiss' }).click()
      await notice.waitFor({ state: 'hidden' })
      await page.evaluate(() => engine.setTheme('dark'))
      assert.equal(await notice.isVisible(), false)
    })
  }
})
