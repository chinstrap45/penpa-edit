// WCAG AA colour contrast on `solve.html`, read by axe-core's `color-contrast` rule on the loaded page: with a puzzle
// loaded, with Settings open, with another dialog open and on the welcome dialog, in each theme. A planted low-contrast
// colour must fail it, so a pass is a check that can fail.
// `edit.html` is read once in each theme: a puzzle loaded, the Solution layer drawn.
// Nightly tier (#973); the pass with a puzzle loaded, in each theme, is in `sweeps-typical.live.mjs`.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { AXE_SOURCE, contrastViolations, openIn, openSetterIn } from './contrast.mjs'
import { addContrastHelpers, animationsDone, flipSettingsSwitch, openPenpa, useBrowser, openSettings, THEME_KEY, showSection, SITE_NAME } from './page.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const WELCOME_DIALOG = '.ui-welcome'
async function openWelcomeIn (theme) {
  const opened = await openIn(browser(), theme, { welcome: true })
  await opened.page.getByRole('dialog', { name: `Welcome to ${SITE_NAME}` }).waitFor()
  await animationsDone(opened.page)
  return opened
}

for (const theme of ['light', 'dark']) {
  describe(`WCAG AA contrast, ${theme} theme`, () => {
    it('holds with the clock paused and dimmed (#532)', async (t) => {
      const { context, page } = await openIn(browser(), theme)
      t.after(() => context.close())
      await page.getByRole('button', { name: 'Pause', exact: true }).click()
      await page.getByRole('region', { name: 'Paused' }).waitFor()
      assert.equal(await page.getByRole('timer').evaluate((node) => node.classList.contains('is-paused')), true, 'the clock is dimmed')
      assert.deepEqual(await contrastViolations(page), [])
    })

    it('holds with the board coordinates on and a selection band shown (#513; axe cannot judge a label with a pseudo-element band behind it, so the banded labels are read from pixels in board-coordinates-selection.live.mjs)', async (t) => {
      const { context, page } = await openIn(browser(), theme)
      t.after(() => context.close())
      await flipSettingsSwitch(page, 'Show board coordinates')
      const point = await page.evaluate(() => {
        const at = (axis) => document.querySelector(`.ui-grid-coordinate[data-axis="${axis}"][data-side="start"]`).getBoundingClientRect()
        return { x: (at('column').left + at('column').right) / 2, y: (at('row').top + at('row').bottom) / 2 }
      })
      await page.evaluate(() => engine.setTool({ mode: 'sudoku', submode: '1' }))
      await page.mouse.click(point.x, point.y)
      await settleTo(() => page.evaluate(() => document.querySelectorAll('.ui-grid-coordinate-selected').length), 4, 'a band is shown', { patient: true })
      assert.deepEqual(await contrastViolations(page), [])
    })

    it('holds with the board coordinates on at the quiet defaults (#694; axe skips the aria-hidden labels, whose #8a8a8a on white is 3.45:1 by the spec\'s choice, so this judges the rest of the page)', async (t) => {
      const { context, page } = await openIn(browser(), theme, { look: 'new' })
      t.after(() => context.close())
      await flipSettingsSwitch(page, 'Show board coordinates')
      assert.deepEqual(await contrastViolations(page), [])
    })

    it('holds with the Board coordinates menu open, coordinates off and on (#939)', async (t) => {
      const { context, page } = await openIn(browser(), theme)
      t.after(() => context.close())
      await page.getByRole('button', { name: 'Board coordinates options', exact: true }).click()
      const menu = page.locator('wa-dropdown.ui-coordinates-menu')
      await menu.getByRole('button', { name: 'Off', exact: true }).waitFor()
      await animationsDone(page)
      assert.deepEqual(await contrastViolations(page), [], 'off')
      await menu.getByRole('button', { name: 'On', exact: true }).click()
      await animationsDone(page)
      assert.deepEqual(await contrastViolations(page), [], 'on')
    })

    it('holds with Settings open', async (t) => {
      const { context, page } = await openIn(browser(), theme)
      t.after(() => context.close())
      await openSettings(page)
      for (const section of ['Board', 'Checking', 'Progress', 'Page', 'Keyboard', 'About']) {
        await showSection(page, section)
        await page.mouse.move(0, 0)
        await animationsDone(page)
        assert.deepEqual(await contrastViolations(page), [], section)
      }
    })

    it('holds with the Help sheet open', async (t) => {
      const { context, page } = await openIn(browser(), theme)
      t.after(() => context.close())
      await page.keyboard.press('?')
      await page.getByRole('dialog', { name: 'Help' }).waitFor()
      await page.mouse.move(0, 0)
      await animationsDone(page)
      assert.deepEqual(await contrastViolations(page), [])
    })

    it('holds with the Add or remove rows and columns dialog open', async (t) => {
      const { context, page } = await openIn(browser(), theme)
      t.after(() => context.close())
      await page.getByRole('region', { name: 'Board' }).getByRole('button', { name: 'Add or remove rows and columns' }).click()
      await page.getByRole('dialog', { name: 'Add or remove rows and columns' }).waitFor()
      await animationsDone(page)
      assert.deepEqual(await contrastViolations(page), [])
    })

    it('holds on the Setter page with the Solution layer drawn (#783)', async (t) => {
      const { context, page } = await openSetterIn(browser(), theme)
      t.after(() => context.close())
      await page.getByRole('radio', { name: 'Solution', exact: true }).click()
      await settleTo(() => page.evaluate(() => engine.getLayer()), 'solution')
      await page.mouse.move(0, 0)
      await animationsDone(page)
      assert.deepEqual(await contrastViolations(page), [])
    })

    it('holds on the welcome dialog', async (t) => {
      const { context, page } = await openWelcomeIn(theme)
      t.after(() => context.close())
      assert.deepEqual(await contrastViolations(page, WELCOME_DIALOG), [])
    })
  })
}

describe('WCAG AA contrast, the Mode list', () => {
  it('holds with a search typed, light theme (#940)', async (t) => {
    const { context, page } = await openIn(browser(), 'light')
    t.after(() => context.close())
    const search = page.getByRole('region', { name: 'Mode' }).getByRole('combobox')
    // 'lineox' draws a hint beside its row; 'line' draws group counts of two figures, which axe judges (it leaves a one-character count).
    for (const [words, drawn] of [['lineox', '.ui-tmatch:not([hidden])'], ['line', '.ui-tcount']]) {
      await search.fill(words)
      await page.locator(drawn).first().waitFor()
      await animationsDone(page)
      assert.deepEqual(await contrastViolations(page, '.ui-list:not([hidden])'), [], words)
    }
  })
})

describe('the contrast check', () => {
  it('fails on a planted low-contrast colour', async (t) => {
    const { context, page } = await openIn(browser(), 'light')
    t.after(() => context.close())
    await page.addStyleTag({ content: '.ui-card, .ui-card * { color: #bbb !important; background: #fff !important; }' })
    const found = await contrastViolations(page)
    assert.ok(found.length > 0, 'a planted #bbb on white is reported')
  })

  it('fails on a planted low-contrast colour in the Settings dialog, which axe cannot judge itself', async (t) => {
    const { context, page } = await openIn(browser(), 'light')
    t.after(() => context.close())
    await openSettings(page)
    await showSection(page, 'Board')
    await animationsDone(page)
    await page.addStyleTag({ content: 'wa-dialog[open] .ui-help { color: #ddd !important; }' })
    const found = await contrastViolations(page)
    assert.ok(found.some((line) => line.includes('ui-help')), `a planted #ddd help line is reported: ${JSON.stringify(found)}`)
  })

  it('fails on a planted low-contrast colour in the welcome dialog', async (t) => {
    const { context, page } = await openWelcomeIn('light')
    t.after(() => context.close())
    await page.addStyleTag({ content: '.ui-welcome p { color: #ddd !important; }' })
    const found = await contrastViolations(page, WELCOME_DIALOG)
    assert.ok(found.some((line) => line.includes('ui-welcome')), `a planted #ddd welcome line is reported: ${JSON.stringify(found)}`)
  })
})

// A link that does not load ends on the paste page, where no desk is built; the popup is raised on that page too.
for (const theme of ['light', 'dark']) {
  describe(`WCAG AA contrast without a desk, ${theme} theme`, () => {
    async function openBrokenIn (t, { edit = false } = {}) {
      const { context, page } = await openPenpa(browser(), `#m=${edit ? 'edit' : 'solve'}&p=!!!notbase64`, {
        edit,
        solve: !edit,
        welcome: true,
        ready: () => document.querySelector('.ui-paste') !== null,
        setup: (context) => context.addInitScript(([key, value]) => localStorage.setItem(key, value), [THEME_KEY, theme])
      })
      t.after(() => context.close())
      await page.getByRole('heading', { name: edit ? "This edit link didn't open" : "This link didn't open" }).waitFor()
      await page.addScriptTag({ path: AXE_SOURCE })
      await addContrastHelpers(page)
      await page.addStyleTag({ content: 'body.engine-no-puzzle { height: 100vh; }' })
      await animationsDone(page)
      return page
    }

    it('holds on the paste page of a broken link', async (t) => {
      const page = await openBrokenIn(t)
      assert.deepEqual(await contrastViolations(page, '.ui-paste'), [])
    })

    it('holds on the Setter\'s Paste page of a broken link', async (t) => {
      const page = await openBrokenIn(t, { edit: true })
      assert.deepEqual(await contrastViolations(page, '.ui-paste'), [])
    })

    it('holds in a Penpa+ popup', async (t) => {
      const page = await openBrokenIn(t)
      await page.evaluate(() => window.infoMsg('<h2 class="info">A message</h2>'))
      await page.locator('.swal2-popup').waitFor()
      await animationsDone(page)
      assert.deepEqual(await contrastViolations(page, '.swal2-popup'), [])
    })
  })
}
