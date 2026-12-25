// What the contrast checks share: `solve.html` or `edit.html` opened in a theme with axe-core added, and its `color-contrast`
// violations. Not a check itself, so `live/**/*.live.mjs` skips it.
import { createRequire } from 'node:module'
import { addContrastHelpers, animationsDone, makeNumberSolveLink, openPenpa, openSolvePage, WCAG_AA_TEXT, setTheme, waitForDesk, DESK_SIZE } from './page.mjs'
import { editLinkOfNewBoard } from './setter-page.mjs'

export const AXE_SOURCE = createRequire(import.meta.url).resolve('axe-core/axe.min.js')

export async function openIn (browser, theme, { welcome = false, look } = {}) {
  return readyForAxe(await openSolvePage(browser, await makeNumberSolveLink(browser), { welcome, look, served: true }), theme)
}

export async function openSetterIn (browser, theme) {
  const opened = await openPenpa(browser, await editLinkOfNewBoard(browser, { columns: 6 }), { edit: true, served: true, contextOptions: DESK_SIZE })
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

// Has axe judge one-character texts, which it otherwise leaves unjudged. `configure` replaces a check's options, so the check's
// own thresholds are carried over.
export const judgeShortText = (page) => page.evaluate(() => {
  const { options } = axe._audit.checks['color-contrast']
  axe.configure({ checks: [{ id: 'color-contrast', options: { ...options, ignoreLength: true } }] })
})

// Axe's first run after a dialog opens judges only some of its text; the second judges all, so the first is a warm-up.
export const contrastViolations = async (page, scope) => {
  const run = () => page.evaluate(violationsInPage, { aaText: WCAG_AA_TEXT, aaLargeText: AA_LARGE_TEXT, scope })
  await run()
  return (await run()).lines
}
