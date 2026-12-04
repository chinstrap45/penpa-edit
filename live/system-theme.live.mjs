// The third theme choice, "Same as my system", which is what a page with no saved theme has (#642). The loading screen's
// first frames are `solve-loading.live.mjs`'s.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { AKARI_SOLVE, closeSettings, DESK_SIZE, openPastePage, openSettings, openSolvePage, showSection, THEME_KEY, useBrowser, waitForDesk } from './page.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const savedBeforeLoad = (value) => (context) => context.addInitScript(([key, value]) => {
  // Only the first load: a reload keeps what the page itself saved.
  if (!sessionStorage.getItem('theme-seeded')) {
    sessionStorage.setItem('theme-seeded', '1')
    localStorage.setItem(key, value)
  }
}, [THEME_KEY, value])

async function open (t, system, saved) {
  const opened = await openSolvePage(browser(), AKARI_SOLVE, {
    contextOptions: { ...DESK_SIZE, colorScheme: system },
    setup: saved === undefined ? undefined : savedBeforeLoad(saved)
  })
  t.after(() => opened.context.close())
  return opened.page
}

// The theme the desk is drawn in and the one Penpa+ draws the board in.
const shown = (page) => page.evaluate(() => ({
  desk: document.documentElement.classList.contains('wa-dark') ? 'dark' : 'light',
  board: engine.getSettings().theme
}))
const both = (theme) => ({ desk: theme, board: theme })

const themeSelect = async (page) => (await showSection(page, 'Page')).getByRole('combobox', { name: 'Theme' })

async function chosenInSettings (page) {
  await openSettings(page)
  const value = await (await themeSelect(page)).inputValue()
  await closeSettings(page)
  return value
}

async function choose (page, name) {
  await openSettings(page)
  await (await themeSelect(page)).click()
  await page.getByRole('option', { name, exact: true }).click()
  await closeSettings(page)
}

const SYSTEM = 'Same as my system'

describe('the theme "Same as my system"', () => {
  for (const [why, saved] of [['no saved theme', undefined], ['a saved theme that is not known', 'sepia']]) {
    for (const system of ['light', 'dark']) {
      it(`is what a page with ${why} has, in the ${system} theme of the system`, async (t) => {
        const page = await open(t, system, saved)
        await settleTo(() => shown(page), both(system))
        assert.equal(await chosenInSettings(page), SYSTEM)
      })
    }
  }

  it('follows a change of the system\'s theme without a reload', async (t) => {
    const page = await open(t, 'light')
    await page.evaluate(() => { window.notReloaded = true })
    for (const system of ['dark', 'light']) {
      await page.emulateMedia({ colorScheme: system })
      await settleTo(() => shown(page), both(system))
    }
    assert.equal(await page.evaluate(() => window.notReloaded), true)
  })

  for (const [name, saved, system] of [['Light', 'light', 'dark'], ['Dark', 'dark', 'light']]) {
    it(`gives way to a saved ${name}, through a change of the system's theme, and comes back when chosen`, async (t) => {
      const page = await open(t, system, saved)
      await settleTo(() => shown(page), both(saved))
      assert.equal(await chosenInSettings(page), name)
      await page.emulateMedia({ colorScheme: saved })
      await page.emulateMedia({ colorScheme: system })
      // The change event reaches the page before this call returns; two frames let a wrong follower draw.
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      assert.deepEqual(await shown(page), both(saved))

      await choose(page, SYSTEM)
      await settleTo(() => shown(page), both(system))
      await page.emulateMedia({ colorScheme: saved })
      await settleTo(() => shown(page), both(saved))
      await page.emulateMedia({ colorScheme: system })
      await settleTo(() => shown(page), both(system))

      await page.reload()
      await waitForDesk(page)
      await settleTo(() => shown(page), both(system))
      assert.equal(await chosenInSettings(page), SYSTEM, 'kept for the next visit')
    })
  }

  it('is followed by the paste page without a reload, and a saved theme there is not moved', async (t) => {
    for (const [saved, before, after] of [[undefined, 'light', 'dark'], [undefined, 'dark', 'light'], ['light', 'light', 'light']]) {
      const { context, page } = await openPastePage(browser(), '', {
        contextOptions: { ...DESK_SIZE, colorScheme: before },
        setup: saved === undefined ? undefined : savedBeforeLoad(saved)
      })
      t.after(() => context.close())
      const dark = () => page.evaluate(() => [document.documentElement, document.querySelector('.ui-paste-page')]
        .map((node) => node.className.includes('dark')))
      await settleTo(dark, [before === 'dark', before === 'dark'])
      await page.emulateMedia({ colorScheme: before === 'dark' ? 'light' : 'dark' })
      const want = saved === undefined ? after : saved
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      await settleTo(dark, [want === 'dark', want === 'dark'], `from ${before}, saved ${saved}`)
    }
  })
})
