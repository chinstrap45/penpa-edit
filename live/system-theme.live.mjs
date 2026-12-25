// The third theme choice, "Same as my system", which is what a page with no saved theme has (#642). The loading screen's
// first frames are `solve-loading.live.mjs`'s.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { AKARI_SOLVE, afterChange, animationsDone, closeSettings, DESK_SIZE, openPastePage, openPenpa, openSettings, openSolvePage, showSection, THEME_KEY, useBrowser, waitForDesk, saveSetting } from './page.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

// Saves `value` as the theme and reloads, so the page opens with it. Not an init script, which would save it again on a
// later reload.
async function reopenSaved (page, value) {
  await saveSetting(page, 'theme', value)
  await page.reload()
}

async function open (t, system, saved) {
  const { context, page } = await openSolvePage(browser(), AKARI_SOLVE, { contextOptions: { ...DESK_SIZE, colorScheme: system } })
  t.after(() => context.close())
  if (saved !== undefined) {
    await reopenSaved(page, saved)
    await waitForDesk(page)
  }
  return page
}

// The theme the desk is drawn in and the one Penpa+ draws the board in.
const shown = (page) => page.evaluate(() => ({
  desk: document.documentElement.classList.contains('wa-dark') ? 'dark' : 'light',
  board: engine.getSettings().theme
}))
const both = (theme) => ({ desk: theme, board: theme })

const themeSelect = async (page) => (await showSection(page, 'Page')).getByRole('combobox', { name: 'Theme', exact: true })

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
      await afterChange(page)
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
      // Saved before the first load: beside openPastePage's init script, a value written on the page is often lost in a reload.
      const setup = saved && ((context) => context.addInitScript(([key, value]) => localStorage.setItem(key, value), [THEME_KEY, saved]))
      const { context, page } = await openPastePage(browser(), '', { setup, contextOptions: { ...DESK_SIZE, colorScheme: before } })
      t.after(() => context.close())
      await page.evaluate(() => { window.notReloaded = true })
      const dark = () => page.evaluate(() => [document.documentElement, document.querySelector('.ui-paste-page')]
        .map((node) => node.className.includes('dark')))
      await settleTo(dark, [before === 'dark', before === 'dark'])
      await page.emulateMedia({ colorScheme: before === 'dark' ? 'light' : 'dark' })
      const want = saved === undefined ? after : saved
      await afterChange(page)
      await settleTo(dark, [want === 'dark', want === 'dark'], `from ${before}, saved ${saved}`)
      assert.equal(await page.evaluate(() => window.notReloaded), true)
    }
  })
})

// Runs in the page, on the Theme field's host: how much of its shown choice does not fit.
function cutOffInPage (host) {
  const input = host.shadowRoot.querySelector('[part~="display-input"]')
  return { shown: input.value, cut: Math.max(0, input.scrollWidth - input.clientWidth) }
}

describe('the Theme field in Settings', () => {
  // The page's text sizes: the desk's, which grows with the window, and the Rules card's smallest and largest.
  for (const [size, viewport, rulesText] of [
    ['the smallest', DESK_SIZE.viewport, 10],
    ['the largest', { width: 2560, height: 1440 }, 20]
  ]) {
    for (const theme of ['light', 'dark']) {
      it(`shows each choice whole at ${size} text size, in the ${theme} theme`, async (t) => {
        const { context, page } = await openSolvePage(browser(), AKARI_SOLVE, { contextOptions: { viewport, colorScheme: theme } })
        t.after(() => context.close())
        await saveSetting(page, 'rulesText', rulesText)
        await page.reload()
        await waitForDesk(page)
        for (const name of [SYSTEM, 'Light', 'Dark']) {
          await choose(page, name)
          await openSettings(page)
          await showSection(page, 'Page')
          await animationsDone(page)
          const field = page.locator('wa-dialog[open] wa-select[label="Theme"]')
          await settleTo(() => field.evaluate(cutOffInPage), { shown: name, cut: 0 })
          await closeSettings(page)
        }
      })
    }
  }
})

describe('the Setter bar', () => {
  it('stays dark with "Same as my system" on a dark system', async (t) => {
    const { context, page } = await openPenpa(browser(), '', { edit: true, contextOptions: { ...DESK_SIZE, colorScheme: 'dark' } })
    t.after(() => context.close())
    await waitForDesk(page)
    // The bar reads the theme again at each change of the board.
    await page.locator('.ui-card-board canvas').first().click()
    await settleTo(() => page.evaluate(() => engine.getState().canUndo), true)
    assert.equal(await page.evaluate(() => document.querySelector('.ui-root').classList.contains('ui-dark')), true)
  })
})
