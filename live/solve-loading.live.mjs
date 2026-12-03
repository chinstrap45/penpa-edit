// `solve.html` never shows Penpa+'s page (#627): while its scripts load, and when the link's puzzle cannot be loaded.
// Frames are watched by an init script that hit-tests the viewport on every animation frame.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { AKARI_SOLVE, openPenpa, PENPA_ORIGIN, serveDocs, THEME_KEY, useBrowser, WELCOME_KEY, WELCOME_SEEN } from './page.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const VIEWPORT = { width: 1400, height: 900 }
const CUT_LINK = AKARI_SOLVE.slice(0, -40)
const GARBAGE_LINK = '#m=solve&p=!!!notbase64'
// A puzz.link inside a link, of a genre Penpa+ lacks: the load ends outside solve mode, past boot()'s own failure.
const BAD_IMPORT_LINK = '#m=solve&p=https://puzz.link/p?nosuchgenre/5/5/x'

// Runs in the page before its scripts: on every frame, records each grid point where Penpa+'s header or tools can be hit.
function watchFramesInPage () {
  window.penpaSeen = []
  window.framesLooked = 0
  window.popupFrames = 0
  const look = () => {
    if (document.body) {
      window.framesLooked++
      if (document.querySelector('.swal2-popup')) window.popupFrames++
      for (let x = 5; x < window.innerWidth; x += 60) {
        for (let y = 5; y < window.innerHeight; y += 40) {
          const hit = document.elementFromPoint(x, y)?.closest('#header, #app-container, #float-key')
          if (hit) window.penpaSeen.push(`${hit.id} at ${x},${y}`)
        }
      }
    }
    requestAnimationFrame(look)
  }
  requestAnimationFrame(look)
}

const framesInPage = () => ({ looked: window.framesLooked > 0, seen: window.penpaSeen.slice(0, 5) })
const NOTHING_SEEN = { looked: true, seen: [] }

// Opens the served solve page with every script under `ui/` held back until `release()`.
async function openHeld (t, query, theme) {
  const context = await browser().newContext({ viewport: VIEWPORT })
  t.after(() => context.close())
  await context.route(/^https?:\/\//, (route) => route.fulfill({ status: 200, body: '' }))
  await serveDocs(context, PENPA_ORIGIN)
  const held = []
  let holding = true
  await context.route(/\/ui\/.*\.js(\?|$)/, (route) => holding ? held.push(route) : route.fallback())
  await context.addInitScript(([themeKey, theme, welcomeKey, seen]) => {
    localStorage.setItem(themeKey, theme)
    localStorage.setItem(welcomeKey, seen)
  }, [THEME_KEY, theme, WELCOME_KEY, WELCOME_SEEN])
  await context.addInitScript(watchFramesInPage)
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.stack || String(e)))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto(`${PENPA_ORIGIN}/solve.html${query}`, { waitUntil: 'commit' })
  // The bridge is the last of our scripts before the UI's, so once it ran the page is as loaded as it gets.
  await page.waitForFunction(() => window.engine && window.framesLooked > 2)
  const release = async () => {
    holding = false
    await Promise.all(held.splice(0).map((route) => route.fallback()))
  }
  return { page, errors, release }
}

function loadingLookInPage () {
  const boot = document.querySelector('.boot')
  const box = (node) => {
    const r = node.getBoundingClientRect()
    return [r.left, r.top, r.width, r.height].map(Math.round)
  }
  const shown = (selector) => [...boot.querySelectorAll(selector)].filter((node) => node.checkVisibility())
  return {
    ground: getComputedStyle(boot).backgroundColor,
    bar: shown('.boot-bar').map((node) => [box(node), getComputedStyle(node).backgroundColor]),
    cards: shown('.boot-card').map((node) => [node.dataset.card, box(node), getComputedStyle(node).backgroundImage])
  }
}

const COLOURS = {
  light: { ground: 'rgb(231, 228, 220)', card: 'rgb(251, 250, 247)', head: 'rgb(236, 232, 222)' },
  dark: { ground: 'rgb(22, 24, 29)', card: 'rgb(34, 37, 44)', head: 'rgb(43, 47, 56)' }
}

describe('solve.html while it loads', () => {
  for (const theme of ['light', 'dark']) {
    it(`shows our ground, bar and card outlines in the ${theme} theme, never Penpa+'s page, until the desk is shown`, async (t) => {
      const { page, errors, release } = await openHeld(t, AKARI_SOLVE, theme)
      const { ground, card, head } = COLOURS[theme]
      const band = `linear-gradient(${head} 28px, ${card} 28px)`
      const look = await page.evaluate(loadingLookInPage)
      assert.equal(look.ground, ground)
      assert.deepEqual(look.bar, [[[0, 0, 1400, 60], 'rgb(43, 47, 56)']])
      assert.deepEqual(look.cards, [
        ['mouse', [14, 72, 266, 816], band],
        ['board', [292, 70, 662, 818], band],
        ['pins', [966, 72, 420, 112], band],
        ['mode', [966, 318, 420, 188], band]
      ])
      assert.deepEqual(await page.evaluate(framesInPage), NOTHING_SEEN)
      await release()
      await page.getByRole('region', { name: 'Board' }).waitFor()
      await page.evaluate(() => engine.ready)
      assert.equal(await page.locator('.boot').isVisible(), false, 'the outlines are gone')
      assert.deepEqual(await page.evaluate(framesInPage), NOTHING_SEEN)
      assert.deepEqual(errors, [])
    })

    it(`shows only the ${theme} ground on a page with no link, until the paste page is there`, async (t) => {
      const { page, errors, release } = await openHeld(t, '?fbclid=x', theme)
      const look = await page.evaluate(loadingLookInPage)
      assert.deepEqual(look, { ground: COLOURS[theme].ground, bar: [], cards: [] })
      assert.deepEqual(await page.evaluate(framesInPage), NOTHING_SEEN)
      await release()
      await page.getByRole('textbox', { name: 'Penpa+ link' }).waitFor()
      assert.equal(await page.locator('.boot').isVisible(), false)
      assert.equal(await page.locator('.ui-paste-page').evaluate((n) => getComputedStyle(n).backgroundColor), COLOURS[theme].ground)
      assert.deepEqual(await page.evaluate(framesInPage), NOTHING_SEEN)
      assert.deepEqual(errors, [])
    })
  }
})

async function openBroken (t, query) {
  const warnings = []
  const { context, page } = await openPenpa(browser(), query, {
    solve: true,
    contextOptions: { viewport: VIEWPORT },
    // No desk is built, so there is no welcome to wait out; the board opened afterwards finds it already seen.
    welcome: true,
    setup: async (context) => {
      await context.addInitScript(([key, seen]) => localStorage.setItem(key, seen), [WELCOME_KEY, WELCOME_SEEN])
      await context.addInitScript(watchFramesInPage)
      context.on('console', (m) => { if (m.type() === 'warning') warnings.push(m.text()) })
    }
  })
  t.after(() => context.close())
  const box = page.getByRole('textbox', { name: 'Penpa+ link' })
  await box.waitFor()
  return { page, warnings, box }
}

const rejectionInPage = () => engine.ready.then(() => 'resolved', (error) => String(error))
const popups = (page) => () => page.locator('.swal2-popup').count()

describe('solve.html on a link whose puzzle cannot be loaded', () => {
  for (const [why, query, failure] of [
    ['a cut-off link', CUT_LINK, /invalid|InvalidCharacterError/],
    ['a link whose data is garbage', GARBAGE_LINK, /InvalidCharacterError/],
    ['a cut-off link with its puzzle in the query', `?${CUT_LINK.slice(1)}`, /invalid|InvalidCharacterError/],
    ['a link that loads outside solve mode', BAD_IMPORT_LINK, /did not open in solve mode/]
  ]) {
    it(`ends on the paste page for ${why}, keeps the failure in the console, and opens a good link pasted there`, async (t) => {
      const { page, warnings, box } = await openBroken(t, query)
      assert.equal(await page.getByRole('heading', { name: 'This link didn’t open' }).count(), 1)
      assert.equal(await page.getByText('Part of it is missing or damaged. Copy the whole link again and paste it here.').isVisible(), true)
      await settleTo(popups(page), 0, 'no popup is left over the paste page')
      await settleTo(() => page.evaluate(() => document.activeElement.id), 'paste-link-input', 'the field is focused')
      assert.equal(await page.getByText('New Grid / Update').isVisible(), false, 'Penpa+\'s page is hidden')
      assert.deepEqual(await page.evaluate(framesInPage), NOTHING_SEEN)
      // A load that gets past boot() raises upstream's own import popup before the failure is known; the others raise none.
      if (query !== BAD_IMPORT_LINK) assert.equal(await page.evaluate(() => window.popupFrames), 0, 'no popup flashed')
      assert.match(await page.evaluate(rejectionInPage), failure)
      assert.match(warnings.join('\n'), failure)
      assert.doesNotMatch(await page.locator('body').innerText(), /Error/, 'no raw error text on the page')

      await box.fill(`https://chinstrap45.github.io/penpa-edit/solve.html${AKARI_SOLVE}`)
      await page.getByRole('button', { name: 'Open' }).click()
      await page.getByRole('region', { name: 'Board' }).waitFor()
      await page.evaluate(() => engine.ready)
      assert.deepEqual(await page.evaluate(() => [location.search, location.hash]), ['', AKARI_SOLVE])
    })
  }

  it('ends on the paste page again when the broken link is reloaded', async (t) => {
    const { page, box } = await openBroken(t, CUT_LINK)
    await page.reload()
    await box.waitFor()
    assert.equal(await page.getByRole('heading', { name: 'This link didn’t open' }).count(), 1)
  })
})

describe('the plain paste page', () => {
  it('keeps its heading, says what to paste, and leaves the example to the field', async (t) => {
    const { page, box } = await openBroken(t, '')
    assert.equal(await page.getByRole('heading', { name: 'ChinStrap solve page' }).count(), 1)
    assert.equal(await page.locator('.ui-paste p:visible').innerText(), 'Paste a Penpa+ link to solve its puzzle here.')
    assert.equal(await box.count(), 1)
    assert.match(await page.locator('#paste-link-input').getAttribute('placeholder'), /solve\.html\?m=solve&p=/)
  })
})

function popupLookInPage () {
  const popup = document.querySelector('.swal2-popup')
  const outer = popup.getBoundingClientRect()
  const button = popup.querySelector('.swal2-confirm').getBoundingClientRect()
  return {
    width: Math.round(popup.offsetWidth),
    icon: popup.querySelector('.swal2-icon').checkVisibility(),
    title: popup.querySelector('.swal2-title').textContent,
    titleAlign: getComputedStyle(popup.querySelector('.swal2-title')).textAlign,
    textAligns: [...popup.querySelectorAll('.swal2-html-container, .swal2-html-container *')].map((n) => getComputedStyle(n).textAlign),
    button: popup.querySelector('.swal2-confirm').textContent,
    buttonFromRight: Math.round(outer.right - button.right),
    buttonFromBottom: Math.round(outer.bottom - button.bottom)
  }
}

describe('a Penpa+ popup on solve.html', () => {
  for (const [call, title] of [['errorMsg', 'That didn’t work'], ['infoMsg', 'Good to know']]) {
    it(`from ${call} is 420px wide with no icon, left-aligned text and its OK button at the bottom right`, async (t) => {
      const { context, page } = await openPenpa(browser(), AKARI_SOLVE, { solve: true, contextOptions: { viewport: VIEWPORT } })
      t.after(() => context.close())
      await page.evaluate(() => engine.ready)
      await page.evaluate((call) => window[call]('<h2 class="info">A message</h2>'), call)
      await page.locator('.swal2-popup').waitFor()
      await settleTo(() => page.evaluate(popupLookInPage), {
        width: 420, icon: false, title, titleAlign: 'left', textAligns: ['left', 'left'], button: 'OK', buttonFromRight: 22, buttonFromBottom: 18
      })
    })
  }

  it('says "Keep trying." for a wrong answer', async (t) => {
    const { context, page } = await openPenpa(browser(), AKARI_SOLVE, { solve: true })
    t.after(() => context.close())
    assert.equal(await page.evaluate(() => PenpaText.get('solution_incorrect_main')), 'Keep trying.')
  })
})
