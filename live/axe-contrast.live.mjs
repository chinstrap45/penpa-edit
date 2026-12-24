// WCAG AA colour contrast on `solve.html`, read by axe-core's `color-contrast` rule on the loaded page: with a puzzle
// loaded, with Settings open, with another dialog open and on the welcome dialog, in each theme. A planted low-contrast
// colour must fail it, so a pass is a check that can fail.
// `edit.html` is read once in each theme: a puzzle loaded, the Solution layer drawn.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { describe, it } from 'node:test'
import { addContrastHelpers, animationsDone, flipSettingsSwitch, makeNumberSolveLink, openPastePage, openPenpa, openSolvePage, useBrowser, openSettings, THEME_KEY, WCAG_AA_TEXT, setTheme, showSection, waitForDesk, DESK_SIZE, SITE_NAME } from './page.mjs'
import { editLinkOfNewBoard } from './setter-page.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()
const AXE_SOURCE = createRequire(import.meta.url).resolve('axe-core/axe.min.js')

async function openIn (theme, { welcome = false, look } = {}) {
  return readyForAxe(await openSolvePage(browser(), await makeNumberSolveLink(browser()), { welcome, look, served: true }), theme)
}

async function openSetterIn (theme) {
  const opened = await openPenpa(browser(), await editLinkOfNewBoard(browser(), { columns: 6 }), { edit: true, served: true, contextOptions: DESK_SIZE })
  await waitForDesk(opened.page)
  return readyForAxe(opened, theme)
}

async function readyForAxe (opened, theme) {
  await opened.page.addScriptTag({ path: AXE_SOURCE })
  await addContrastHelpers(opened.page)
  // The page's `body` is 0 high with `overflow: hidden`; axe counts the fixed desk inside it as clipped and skips all its text.
  await opened.page.addStyleTag({ content: 'body.engine-mounted { height: 100vh; }' })
  await setTheme(opened.page, theme)
  // The colours ease to the new theme's; axe reads them only once the easing is over.
  await animationsDone(opened.page)
  return opened
}

// WCAG AA: 4.5:1, or 3:1 for large text (24px, or 18.66px and bold).
const AA_LARGE_TEXT = 3

// Runs in the page: axe's colour-contrast violations as one line each, plus the text it could not judge and this measures
// instead. Axe cannot read the panel colour behind a dialog's slotted text (it sits in Web Awesome's shadow DOM), so it
// reports that text as `bgOverlap`; those nodes are measured through the flat tree. Other undecided nodes (a one-character
// glyph, a swatch's letter on its colour) stay unjudged here; `dark-theme.live.mjs` measures the swatches.
async function violationsInPage ({ aaText, aaLargeText, scope }) {
  const { violations, incomplete } = await axe.run(scope ? document.querySelector(scope) : document, { runOnly: ['color-contrast'], elementRef: true })
  const lines = violations.flatMap((v) => v.nodes.map((n) => {
    const data = n.any[0]?.data ?? {}
    return `${data.fgColor} on ${data.bgColor} = ${data.contrastRatio} (needs ${data.expectedContrastRatio}): ${n.target.join(' ')}`
  }))
  const { parse, over, ratio } = window.__helpers()
  const measured = incomplete.flatMap((i) => i.nodes).filter((n) => n.any[0]?.data?.messageKey === 'bgOverlap')
  for (const { element, target } of measured) {
    const style = getComputedStyle(element)
    const ground = window.__groundOf(element, parse, over)
    const fg = parse(style.color)
    fg[3] *= window.__opacityOf(element)
    const large = parseFloat(style.fontSize) >= 24 || (parseFloat(style.fontSize) >= 18.66 && Number(style.fontWeight) >= 700)
    const needed = large ? aaLargeText : aaText
    const got = ratio(over(fg, ground), ground)
    if (got < needed) lines.push(`${style.color} on rgb(${ground.slice(0, 3)}) = ${got.toFixed(2)} (needs ${needed}): ${target.join(' ')}`)
  }
  return { lines, measured: measured.length }
}

// Axe's first run after a dialog opens judges only some of its text; the second judges all, so the first is a warm-up.
const contrastViolations = async (page, scope) => {
  const run = () => page.evaluate(violationsInPage, { aaText: WCAG_AA_TEXT, aaLargeText: AA_LARGE_TEXT, scope })
  await run()
  return (await run()).lines
}

const WELCOME_DIALOG = '.ui-welcome'
async function openWelcomeIn (theme) {
  const opened = await openIn(theme, { welcome: true })
  await opened.page.getByRole('dialog', { name: `Welcome to ${SITE_NAME}` }).waitFor()
  await animationsDone(opened.page)
  return opened
}

for (const theme of ['light', 'dark']) {
  describe(`WCAG AA contrast, ${theme} theme`, () => {
    it('holds with a puzzle loaded', async (t) => {
      const { context, page } = await openIn(theme)
      t.after(() => context.close())
      assert.deepEqual(await contrastViolations(page), [])
    })

    it('holds with the clock paused and dimmed (#532)', async (t) => {
      const { context, page } = await openIn(theme)
      t.after(() => context.close())
      await page.getByRole('button', { name: 'Pause', exact: true }).click()
      await page.getByRole('region', { name: 'Paused' }).waitFor()
      assert.equal(await page.getByRole('timer').evaluate((node) => node.classList.contains('is-paused')), true, 'the clock is dimmed')
      assert.deepEqual(await contrastViolations(page), [])
    })

    it('holds with the board coordinates on and a selection band shown (#513; axe cannot judge a label with a pseudo-element band behind it, so the banded labels are read from pixels in board-coordinates-selection.live.mjs)', async (t) => {
      const { context, page } = await openIn(theme)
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
      const { context, page } = await openIn(theme, { look: 'new' })
      t.after(() => context.close())
      await flipSettingsSwitch(page, 'Show board coordinates')
      assert.deepEqual(await contrastViolations(page), [])
    })

    it('holds with Settings open', async (t) => {
      const { context, page } = await openIn(theme)
      t.after(() => context.close())
      await openSettings(page)
      for (const section of ['Board', 'Checking', 'Progress', 'Page', 'Keyboard', 'Help', 'About']) {
        await showSection(page, section)
        await page.mouse.move(0, 0)
        await animationsDone(page)
        assert.deepEqual(await contrastViolations(page), [], section)
      }
    })

    it('holds with the Add or remove rows and columns dialog open', async (t) => {
      const { context, page } = await openIn(theme)
      t.after(() => context.close())
      await page.getByRole('region', { name: 'Board' }).getByRole('button', { name: 'Add or remove rows and columns' }).click()
      await page.getByRole('dialog', { name: 'Add or remove rows and columns' }).waitFor()
      await animationsDone(page)
      assert.deepEqual(await contrastViolations(page), [])
    })

    it('holds on the Setter page with the Solution layer drawn (#783)', async (t) => {
      const { context, page } = await openSetterIn(theme)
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

describe('the contrast check', () => {
  it('fails on a planted low-contrast colour', async (t) => {
    const { context, page } = await openIn('light')
    t.after(() => context.close())
    await page.addStyleTag({ content: '.ui-card, .ui-card * { color: #bbb !important; background: #fff !important; }' })
    const found = await contrastViolations(page)
    assert.ok(found.length > 0, 'a planted #bbb on white is reported')
  })

  it('fails on a planted low-contrast colour in the Settings dialog, which axe cannot judge itself', async (t) => {
    const { context, page } = await openIn('light')
    t.after(() => context.close())
    await openSettings(page)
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
    async function openBrokenIn (t) {
      const { context, page } = await openPastePage(browser(), '#m=solve&p=!!!notbase64', {
        setup: (context) => context.addInitScript(([key, value]) => localStorage.setItem(key, value), [THEME_KEY, theme])
      })
      t.after(() => context.close())
      await page.getByRole('heading', { name: 'This link didn’t open' }).waitFor()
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

    it('holds on the Setter page\'s recovery page', async (t) => {
      const { context, page } = await openPenpa(browser(), '#m=edit&p=!!!notbase64', {
        edit: true,
        welcome: true,
        ready: () => document.querySelector('.ui-paste') !== null,
        setup: (context) => context.addInitScript(([key, value]) => localStorage.setItem(key, value), [THEME_KEY, theme])
      })
      t.after(() => context.close())
      await page.getByRole('heading', { name: 'This edit link didn’t open' }).waitFor()
      await page.addScriptTag({ path: AXE_SOURCE })
      await addContrastHelpers(page)
      await page.addStyleTag({ content: 'body.engine-no-puzzle { height: 100vh; }' })
      await animationsDone(page)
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
