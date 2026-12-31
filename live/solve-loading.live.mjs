// Frames are watched by an init script that hit-tests the viewport on every animation frame.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { addContrastHelpers, afterChange, AKARI_SOLVE, board, makeNumberSolveLink, openPastePage, openPenpa, PENPA_MARK, PENPA_ORIGIN, serveDocs, setTheme, takePageErrors, textRatio, THEME_KEY, typeDigitInPage, useBrowser, WCAG_AA_TEXT, WELCOME_KEY, WELCOME_SEEN, SITE_NAME, UPSTREAM_SITE, writeErrorsOut } from './page.mjs'
import { settleTo } from './settle.mjs'
import { DIGIT_CELL, LONG_RULES_PUZZLE, linkFromNewBoard, puzzleSolveLinkInPage } from './boards.mjs'

const browser = useBrowser()

// What the console or the request says of a script the test blocked, in Chromium or Firefox.
const BLOCKED = /ERR_FAILED|NS_ERROR_FAILURE/

const VIEWPORT = { width: 1400, height: 900 }
const CUT_LINK = AKARI_SOLVE.slice(0, -40)
const GARBAGE_LINK = '#m=solve&p=!!!notbase64'
// A puzz.link inside a link, whose decoder throws: upstream's import shows the raw error, and the load ends outside solve
// mode, past boot()'s own failure.
const BAD_IMPORT_LINK = '#m=solve&p=https://puzz.link/p?starbattle/10/10/'

// Runs in the page before its scripts: on every frame, records each grid point where an engine element outside our UI can be hit.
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
          const hit = document.elementFromPoint(x, y)?.closest('#puzzle-container, #dvique, #stop_watch, #saveinfotitle, #saveinforules, #ruletext')
          if (hit && !hit.closest('.ui-root')) window.penpaSeen.push(`${hit.id} at ${x},${y}`)
        }
      }
    }
    requestAnimationFrame(look)
  }
  requestAnimationFrame(look)
}

const framesInPage = () => ({ looked: window.framesLooked > 0, seen: window.penpaSeen.slice(0, 5) })
const NOTHING_SEEN = { looked: true, seen: [] }

async function servedContext (t, { colorScheme = 'light' } = {}) {
  const context = await browser().newContext({ viewport: VIEWPORT, colorScheme })
  t.after(() => context.close())
  await context.route(/^https?:\/\//, (route) => route.fulfill({ status: 200, body: '' }))
  await serveDocs(context, PENPA_ORIGIN)
  await writeErrorsOut(context)
  return context
}

async function pageWithErrors (context) {
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.stack || String(e)))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  // Firefox's own report of a blocked script does not reach Playwright's console, as Chromium's `ERR_FAILED` does.
  if (context.browser().browserType().name() === 'firefox') page.on('requestfailed', (r) => errors.push(r.failure().errorText))
  return { page, errors }
}

const otherTheme = (theme) => theme === 'dark' ? 'light' : 'dark'

// `seen: false` is a first visit.
async function watchedContext (t, { saved, colorScheme, seen = true }) {
  const context = await servedContext(t, { colorScheme })
  await context.addInitScript(([themeKey, saved, welcomeKey, welcome]) => {
    if (saved) localStorage.setItem(themeKey, saved)
    if (welcome) localStorage.setItem(welcomeKey, welcome)
  }, [THEME_KEY, saved, WELCOME_KEY, seen ? WELCOME_SEEN : null])
  await context.addInitScript(watchFramesInPage)
  return context
}

const UI_SCRIPT_REQUEST = /\/ui\/.*\.js(\?|$)/
// The bridge is the last of our scripts before the UI's, so once it ran the page is as loaded as it gets.
const bridgeRanInPage = () => window.engine && window.framesLooked > 2

// `how` is `watchedContext`'s.
async function openHeld (t, query, how, { file = 'solve.html', holds = UI_SCRIPT_REQUEST, ready = bridgeRanInPage } = {}) {
  const context = await watchedContext(t, how)
  const held = []
  let holding = true
  await context.route(holds, (route) => holding ? held.push(route) : route.fallback())
  const { page, errors } = await pageWithErrors(context)
  await page.goto(`${PENPA_ORIGIN}/${file}${query}`, { waitUntil: 'commit' })
  await page.waitForFunction(ready)
  const release = async () => {
    holding = false
    await Promise.all(held.splice(0).map((route) => route.fallback()))
  }
  return { page, errors, release }
}

// How far a loaded card may lie from its outline.
const SKELETON_SLACK_PX = 5

function loadingLookInPage () {
  const boot = document.querySelector('.boot')
  const box = (node) => {
    const r = node.getBoundingClientRect()
    return [r.left, r.top, r.width, r.height].map(Math.round)
  }
  const shown = (selector) => [...boot.querySelectorAll(selector)].filter((node) => node.checkVisibility())
  return {
    ground: getComputedStyle(boot).backgroundColor,
    corners: shown('.boot-corner').map((node) => [node.dataset.side, box(node), getComputedStyle(node).backgroundColor]),
    cards: shown('.boot-card').map((node) => [node.dataset.card, box(node), getComputedStyle(node).backgroundImage])
  }
}

const COLOURS = {
  light: { ground: 'rgb(231, 228, 220)', card: 'rgb(251, 250, 247)', head: 'rgb(236, 232, 222)' },
  dark: { ground: 'rgb(22, 24, 29)', card: 'rgb(34, 37, 44)', head: 'rgb(43, 47, 56)' }
}

// Serves solve.html with a script of our own first in its body, which stops the parser there until every script the
// head appends has run: the order a full browser cache gives by chance.
async function openBodyHeld (t, query) {
  const context = await servedContext(t)
  const html = readFileSync(new URL('../docs/solve.html', import.meta.url), 'utf8')
  const lastAppended = html.match(/let script_sources = \[([^\]]*)\]/)[1].match(/[^"]+\.js(?=")/g).at(-1).replace(/^\./, '')
  await context.route(/\/solve\.html/, (route) => route.fulfill({
    contentType: 'text/html',
    body: html.replace('<body>', '<body><script src="./body-hold.js"></script>')
  }))
  const { promise: hold, resolve: held } = Promise.withResolvers()
  await context.route(/\/body-hold\.js$/, held)
  await context.addInitScript(([lastScript, welcomeKey, seen]) => {
    localStorage.setItem(welcomeKey, seen)
    // A script's load event does not bubble, so it is caught on the way down.
    document.addEventListener('load', (event) => {
      if (event.target.src?.includes(lastScript)) window.appendedRan = true
    }, true)
  }, [lastAppended, WELCOME_KEY, WELCOME_SEEN])
  const { page, errors } = await pageWithErrors(context)
  await page.goto(`${PENPA_ORIGIN}/solve.html${query}`, { waitUntil: 'commit' })
  const route = await hold
  await page.waitForFunction(() => window.appendedRan)
  await route.fulfill({ contentType: 'text/javascript', body: '' })
  return { page, errors }
}

describe('solve.html while it loads', () => {
  it('opens its puzzle when every script the head appends runs before the body is parsed', async (t) => {
    const { page, errors } = await openBodyHeld(t, AKARI_SOLVE)
    assert.deepEqual(errors, [])
    await page.getByRole('region', { name: 'Board' }).waitFor()
    await page.evaluate(() => engine.ready)
    assert.deepEqual(errors, [])
  })

  for (const [theme, from, how] of ['light', 'dark'].flatMap((theme) => [
    [theme, 'saved', { saved: theme, colorScheme: otherTheme(theme) }],
    [theme, 'system\'s', { colorScheme: theme }]
  ])) {
    it(`shows our ground, corner and card outlines in the ${from} ${theme} theme, never the engine's bare elements, until the desk is shown`, async (t) => {
      const { page, errors, release } = await openHeld(t, AKARI_SOLVE, how)
      const { ground, card, head } = COLOURS[theme]
      const band = `linear-gradient(${head} 22px, ${card} 22px)`
      const boardBand = `linear-gradient(${head} 28px, ${theme === 'light' ? 'oklch(1 0 0)' : card} 28px)`
      assert.equal(await page.evaluate(() => getComputedStyle(document.body).overflow), 'hidden', 'the page under it gives no scrollbar')
      const look = await page.evaluate(loadingLookInPage)
      assert.equal(look.ground, ground)
      assert.deepEqual(look.corners, [['right', [1106, 6, 280, 29], 'rgb(43, 47, 56)']])
      assert.deepEqual(look.cards, [
        ['rules', [14, 6, 260, 70], `linear-gradient(${head} 43px, ${card} 43px)`],
        ['mouse', [14, 86, 260, 776], band],
        ['board', [288, 6, 804, 888], boardBand],
        ['pins', [1106, 40, 280, 160], band],
        ['mode', [1106, 210, 280, 684], band]
      ])
      assert.deepEqual(await page.evaluate(framesInPage), NOTHING_SEEN)
      await release()
      await page.getByRole('region', { name: 'Board' }).waitFor()
      await page.evaluate(() => engine.ready)
      assert.equal(await page.locator('.boot').isVisible(), false, 'the outlines are gone')
      // The loading screen's theme mark stays on the page, so it must not hold the desk to the theme it loaded in.
      const other = otherTheme(theme)
      await setTheme(page, other)
      await settleTo(() => page.evaluate(() => getComputedStyle(document.querySelector('.ui-card-mode')).backgroundColor), COLOURS[other].card)
      assert.deepEqual(await page.evaluate(framesInPage), NOTHING_SEEN)
      assert.deepEqual(errors, [])
    })

    it(`shows only the ${from} ${theme} ground on a page with no link, until the paste page is there`, async (t) => {
      const { page, errors, release } = await openHeld(t, '?fbclid=x', how)
      const look = await page.evaluate(loadingLookInPage)
      assert.deepEqual(look, { ground: COLOURS[theme].ground, corners: [], cards: [] })
      assert.deepEqual(await page.evaluate(framesInPage), NOTHING_SEEN)
      await release()
      await page.getByRole('textbox', { name: 'Puzzle link' }).waitFor()
      assert.equal(await page.locator('.boot').isVisible(), false)
      assert.equal(await page.locator('.ui-paste-page').evaluate((n) => getComputedStyle(n).backgroundColor), COLOURS[theme].ground)
      assert.deepEqual(await page.evaluate(framesInPage), NOTHING_SEEN)
      assert.deepEqual(errors, [])
    })
  }

  for (const viewport of [{ width: 1366, height: 768 }, { width: 1024, height: 768 }, { width: 1920, height: 950 }]) {
    it(`draws a titled puzzle's card outlines where the cards then land, at ${viewport.width}x${viewport.height} (#946)`, async (t) => {
      const link = await linkFromNewBoard(browser(), puzzleSolveLinkInPage, { ...LONG_RULES_PUZZLE, title: 'Made up', author: '', rules: '' })
      const { page, release } = await openHeld(t, link, { colorScheme: 'light' })
      await page.setViewportSize(viewport)
      const outlines = (await page.evaluate(loadingLookInPage)).cards.map(([name, box]) => [name, box])
      await release()
      await page.getByRole('region', { name: 'Board' }).waitFor()
      await page.evaluate(() => engine.ready)
      const landed = async () => Object.fromEntries(await Promise.all(Object.entries({ rules: 'Rules', mouse: 'Mouse', board: 'Board', pins: 'Pinned', mode: 'Mode' }).map(async ([name, card]) => {
        const { x, y, width, height } = await page.getByRole('region', { name: card, exact: true }).boundingBox()
        return [name, [x, y, width, height]]
      })))
      // The outlines' own places that are more than a few px from where the card is.
      const astray = async () => {
        const cards = await landed()
        return outlines.filter(([name, box]) => box.some((edge, i) => Math.abs(edge - cards[name][i]) > SKELETON_SLACK_PX))
          .map(([name, box]) => `${name}: ${box} then ${cards[name].map(Math.round)}`)
      }
      await settleTo(astray, [], 'every outline lies where its card landed')
    })
  }

  // The columns' widths are drawn at text scale 1 only, so here only the bottom the footer sets is read (#1148).
  for (const viewport of [{ width: 2560, height: 1440 }, { width: 3840, height: 2160 }]) {
    it(`draws the left column's bottom where it then lands, at ${viewport.width}x${viewport.height}`, async (t) => {
      const { page, release } = await openHeld(t, AKARI_SOLVE, { colorScheme: 'light' })
      await page.setViewportSize(viewport)
      const [, [, top, , height]] = (await page.evaluate(loadingLookInPage)).cards.find(([name]) => name === 'mouse')
      await release()
      const mouse = page.getByRole('region', { name: 'Mouse', exact: true })
      await mouse.waitFor()
      await settleTo(async () => {
        const box = await mouse.boundingBox()
        return Math.abs(box.y + box.height - top - height) <= SKELETON_SLACK_PX
      }, true, `the outline ends at ${top + height}`)
    })
  }

  it('follows a change of the system\'s theme while it is still loading', async (t) => {
    const { page, release } = await openHeld(t, AKARI_SOLVE, { colorScheme: 'light' })
    await page.emulateMedia({ colorScheme: 'dark' })
    await settleTo(async () => (await page.evaluate(loadingLookInPage)).ground, COLOURS.dark.ground)
    await release()
    await page.getByRole('region', { name: 'Board' }).waitFor()
    await page.evaluate(() => engine.ready)
    assert.equal(await page.evaluate(() => engine.getSettings().theme), 'dark')
  })
})

async function openWatched (t, query, setup) {
  const warnings = []
  const opened = await openPastePage(browser(), query, {
    contextOptions: { viewport: VIEWPORT },
    setup: async (context) => {
      await context.addInitScript(watchFramesInPage)
      context.on('console', (m) => { if (m.type() === 'warning') warnings.push(m.text()) })
      await setup?.(context)
    }
  })
  t.after(() => opened.context.close())
  return { ...opened, warnings }
}

// Runs in the page before its scripts: raises a popup of Penpa+'s own as the page loads, ahead of the link's failure.
function popupWhileLoadingInPage () {
  window.addEventListener('load', () => {
    // Firefox runs an init script in the blank document before the page too.
    if (location.protocol === 'about:') return
    window.infoMsg('raised while loading')
    window.popupRaised = document.querySelector('.swal2-popup') !== null
  })
}

const rejectionInPage = () => engine.ready.then(() => 'resolved', (error) => String(error))

describe('solve.html on a link whose puzzle cannot be loaded', () => {
  for (const [why, query, failure] of [
    ['a cut-off link', CUT_LINK, /invalid|InvalidCharacterError/],
    ['a link whose data is garbage', GARBAGE_LINK, /InvalidCharacterError/],
    ['a cut-off link with its puzzle in the query', `?${CUT_LINK.slice(1)}`, /invalid|InvalidCharacterError/],
    ['a link that loads outside solve mode', BAD_IMPORT_LINK, /did not open in solve mode/]
  ]) {
    it(`ends on the paste page for ${why}, keeps the failure in the console, and opens a good link pasted there`, async (t) => {
      const { page, warnings, box } = await openWatched(t, query)
      assert.equal(await page.getByRole('heading', { name: "This link didn't open" }).count(), 1)
      assert.equal(await page.getByText('Part of it is missing or damaged. Copy the whole link again and paste it here.').isVisible(), true)
      await settleTo(() => page.locator('.swal2-popup').count(), 0, 'no popup is left over the paste page')
      await settleTo(() => page.evaluate(() => document.activeElement.id), 'paste-link-input', 'the field is focused')
      assert.equal(await page.getByText('New Grid / Update').isVisible(), false, 'Penpa+\'s New grid dialog is not there')
      assert.deepEqual(await page.evaluate(framesInPage), NOTHING_SEEN)
      assert.equal(await page.evaluate(() => window.popupFrames), 0, 'no popup, and so no raw error text, was ever painted')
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

  it('closes a popup that was up before the failure, and leaves the focus in the field', async (t) => {
    const { page } = await openWatched(t, GARBAGE_LINK, (context) => context.addInitScript(popupWhileLoadingInPage))
    assert.equal(await page.evaluate(() => window.popupRaised), true, 'a popup was up first')
    await settleTo(() => page.locator('.swal2-popup').count(), 0)
    // SweetAlert hands the focus back 100 ms after a popup closes; this sleep only checks that nothing moved it.
    await page.waitForTimeout(300)
    assert.equal(await page.evaluate(() => document.activeElement.id), 'paste-link-input')
  })

  it('reports a throw in what follows a good load as a console error, not only as a link that did not open', async (t) => {
    const { page, errors } = await openWatched(t, AKARI_SOLVE, (context) => context.addInitScript(() => {
      const getItem = Storage.prototype.getItem
      Storage.prototype.getItem = function (key) {
        if (key.startsWith('chinstrap-solved-v1-')) throw new Error('planted after the load')
        return getItem.call(this, key)
      }
    }))
    await settleTo(() => errors.some((e) => e.startsWith('console.error') && e.includes('planted after the load')), true)
    assert.equal(await page.getByRole('heading', { name: "This link didn't open" }).count(), 1)
    // The planted error is this test's own; the harness would fail the test on it.
    takePageErrors()
  })

  it('ends on the paste page again when the broken link is reloaded', async (t) => {
    const { page, box } = await openWatched(t, CUT_LINK)
    await page.reload()
    await box.waitFor()
    assert.equal(await page.getByRole('heading', { name: "This link didn't open" }).count(), 1)
  })
})

describe('the plain paste page', () => {
  it('keeps its heading, says what to paste, and leaves the example to the field', async (t) => {
    const { page, box } = await openWatched(t, '')
    assert.equal(await page.getByRole('heading', { name: `${SITE_NAME} solve page` }).count(), 1)
    assert.equal(await page.locator('.ui-paste p:visible').innerText(), 'Paste a Penpa+, puzz.link, pzv.jp or pzprxs link to solve its puzzle here.')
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
  for (const [call, title] of [['errorMsg', "That didn't work"], ['infoMsg', 'Good to know']]) {
    it(`from ${call} is 420px wide with no icon, left-aligned text and its OK button at the bottom right`, async (t) => {
      const { context, page } = await openPenpa(browser(), AKARI_SOLVE, { solve: true, contextOptions: { viewport: VIEWPORT } })
      t.after(() => context.close())
      await page.evaluate(() => engine.ready)
      await page.evaluate((call) => window[call]('<h2 class="info" style="text-align: center">A message</h2>'), call)
      await page.locator('.swal2-popup').waitFor()
      await settleTo(() => page.evaluate(popupLookInPage), {
        width: 420, icon: false, title, titleAlign: 'left', textAligns: ['left', 'left'], button: 'OK', buttonFromRight: 22, buttonFromBottom: 18
      })
    })
  }
})

const FAILED_HEADING = 'This page didn’t finish loading'
const SLOW_MS = 3000
const SOLVE_SCRIPTS = readFileSync(new URL('../docs/solve.html', import.meta.url), 'utf8').match(/(?<="\.\/)[^"]+\.js(?=")/g)
const UI_SCRIPTS = SOLVE_SCRIPTS.filter((name) => name.startsWith('ui/'))

const scriptRoute = (file) => new RegExp(`/${RegExp.escape(file)}(\\?|$)`)
const block = (file) => (context) => context.route(scriptRoute(file), (route) => route.abort())

// Serves `ui/board-view.js` with one of its calls replaced by a throw, which the desk build then makes.
const throwFrom = (call) => (context) => context.route(scriptRoute('ui/board-view.js'), (route) => route.fulfill({
  contentType: 'text/javascript',
  body: `${readFileSync(new URL('../docs/ui/board-view.js', import.meta.url), 'utf8')}
window.boardView.${call} = () => { throw new Error('planted desk build failure') }`
}))

async function openBroken (t, query, setup, { theme = 'light', colorScheme, seen = true } = {}) {
  const context = await watchedContext(t, { saved: theme, colorScheme, seen })
  await setup?.(context)
  const { page, errors } = await pageWithErrors(context)
  await page.goto(PENPA_ORIGIN + '/solve.html' + query)
  return { context, page, errors }
}

const heading = (page) => page.getByRole('heading', { name: FAILED_HEADING, includeHidden: true })
const reload = (page) => page.getByRole('button', { name: 'Reload', exact: true })
const toPenpa = (page) => page.getByRole('link', { name: 'Open in Penpa+', exact: true })

// `framesWatched: false` for a page without our style sheet, which the loading screen is styled by.
async function failureShown (page, { framesWatched = true, puzzle = true } = {}) {
  await heading(page).waitFor()
  assert.equal(await page.getByRole('heading', { name: FAILED_HEADING }).count(), 1, 'a screen reader is given the message')
  assert.equal(await page.getByText(puzzle ? 'Reload to try again, or solve this puzzle on the Penpa+ page.' : 'Reload to try again.').isVisible(), true)
  // A trial click fails when anything lies over the control, or a modal dialog has made it inert.
  await reload(page).click({ trial: true, timeout: 5000 })
  if (puzzle) await toPenpa(page).click({ trial: true, timeout: 5000 })
  else assert.equal(await toPenpa(page).count(), 0)
  if (framesWatched) assert.deepEqual(await page.evaluate(framesInPage), NOTHING_SEEN)
}

const BOOM = 'throw new Error("boom")'
const throwsAtLoad = (file, { after = false } = {}) => (context) => context.route(scriptRoute(file), (route) => route.fulfill({
  contentType: 'text/javascript',
  body: after ? `${readFileSync(new URL(`../docs/${file}`, import.meta.url), 'utf8')}\n${BOOM}` : BOOM
}))

const failureGround = (page) => page.locator('.boot-failure').evaluate((n) => getComputedStyle(n).backgroundColor)

async function contrasts (page) {
  await addContrastHelpers(page)
  const nodes = [heading(page), page.getByText('Reload to try again'), reload(page), ...await toPenpa(page).count() ? [toPenpa(page)] : []]
  return Promise.all(nodes.map(textRatio))
}

describe('edit.html while it loads', () => {
  it('draws the outline of a new grid\'s Rules header where the header then lands', async (t) => {
    const { page, release } = await openHeld(t, '', { colorScheme: 'light' }, { file: 'edit.html' })
    const outline = (await page.evaluate(loadingLookInPage)).cards.find(([name]) => name === 'rules')[1]
    await release()
    const rules = page.getByRole('region', { name: 'Rules', exact: true })
    await rules.waitFor()
    await settleTo(async () => {
      const { y, height } = await rules.boundingBox()
      return Math.abs(y - outline[1]) + Math.abs(height - outline[3]) <= SKELETON_SLACK_PX
    }, true, `the outline ${outline}`)
  })
})

describe('edit.html when the desk cannot be built', () => {
  it('says to open the puzzle on the Penpa+ page, not to solve it', async (t) => {
    const context = await watchedContext(t, { saved: 'light' })
    await block('ui/desk.js')(context)
    const { page } = await pageWithErrors(context)
    await page.goto(PENPA_ORIGIN + '/edit.html' + AKARI_SOLVE)
    await heading(page).waitFor()
    assert.equal(await page.getByText('Reload to try again, or open this puzzle on the Penpa+ page.').isVisible(), true)
  })
})

describe('the failure screen of an address with no puzzle', () => {
  for (const [file, query] of [['solve.html', ''], ['solve.html', '?fbclid=x'], ['solve.html', '#m=solve'], ['edit.html', '']]) {
    it(`shows Reload alone, with no words about Penpa+, on ${file}${query}`, async (t) => {
      const context = await watchedContext(t, { saved: 'light' })
      await block(file === 'edit.html' ? 'ui/desk.js' : 'ui/welcome.js')(context)
      const { page } = await pageWithErrors(context)
      await page.goto(`${PENPA_ORIGIN}/${file}${query}`)
      await heading(page).waitFor()
      assert.equal(await page.locator('.boot-failure p:not(.boot-failure-actions)').innerText(), 'Reload to try again.')
      assert.equal(await page.locator('.boot-failure a:visible').count(), 0)
      await reload(page).click({ trial: true, timeout: 5000 })
    })
  }
})

describe('solve.html when the desk cannot be built', () => {
  for (const theme of ['light', 'dark']) {
    for (const [why, setup, failure] of [
      ['a ui script is blocked', block('ui/pins.js'), BLOCKED],
      ['Web Awesome is blocked', block('ui/vendor/webawesome/webawesome.iife.js'), BLOCKED],
      ['the script that builds the desk is blocked', block('ui/desk.js'), BLOCKED],
      ['an engine script is blocked', block('js/engine_bridge.js'), BLOCKED],
      ['an engine script whose absence raises a popup is blocked', block('js/class_p.js'), BLOCKED],
      ['the desk build throws', throwFrom('mount'), /planted desk build failure/],
      ['the desk build throws with the desk half built', throwFrom('watch'), /planted desk build failure/]
    ]) {
      it(`says so in the ${theme} theme when ${why}, and keeps the error in the console`, async (t) => {
        const { page, errors } = await openBroken(t, AKARI_SOLVE, setup, { theme })
        await failureShown(page)
        await settleTo(() => errors.some((e) => failure.test(e)), true, errors.join('\n'))
        for (const got of await contrasts(page)) assert.equal(got >= WCAG_AA_TEXT, true, `contrast ${got}`)
        assert.equal(await failureGround(page), COLOURS[theme].ground)
      })
    }

    // desk.css holds the colours the other sheets draw with; dialogs.css holds the message's own rules.
    for (const [which, sheets] of [['desk.css', /\/ui\/desk\.css/], ['dialogs.css', /\/ui\/dialogs\.css/], ['every sheet of ours', /\/ui\/[a-z-]+\.css/]]) {
      it(`stays readable in the ${theme} theme when ${which} is blocked too`, async (t) => {
        const { page } = await openBroken(t, AKARI_SOLVE, async (context) => {
          await context.route(sheets, (route) => route.abort())
          await block('ui/desk.js')(context)
        }, { theme })
        await failureShown(page, { framesWatched: false })
        for (const got of await contrasts(page)) assert.equal(got >= WCAG_AA_TEXT, true, `contrast ${got}`)
      })
    }
  }

  for (const [why, query, file] of [['on a link', AKARI_SOLVE, 'ui/desk.js'], ['over the paste page of a page with no link', '', 'ui/welcome.js']]) {
    for (const system of ['light', 'dark']) {
      it(`follows a change of the system's theme from ${system} while it shows ${why}`, async (t) => {
        const { page } = await openBroken(t, query, block(file), { theme: null, colorScheme: system })
        await failureShown(page, { puzzle: query !== '' })
        for (const theme of [system, otherTheme(system), system]) {
          await page.emulateMedia({ colorScheme: theme })
          await settleTo(() => failureGround(page), COLOURS[theme].ground)
          for (const got of await contrasts(page)) assert.equal(got >= WCAG_AA_TEXT, true, `contrast ${got} in ${theme}`)
        }
      })
    }
  }

  it('keeps a saved theme through a change of the system\'s theme', async (t) => {
    const { page } = await openBroken(t, AKARI_SOLVE, block('ui/desk.js'), { theme: 'light', colorScheme: 'light' })
    await failureShown(page)
    await page.emulateMedia({ colorScheme: 'dark' })
    // The change event reaches the page before this call returns; two frames let a wrong follower draw.
    await afterChange(page)
    assert.equal(await failureGround(page), COLOURS.light.ground)
  })

  assert.notEqual(UI_SCRIPTS.length, 0)
  for (const file of UI_SCRIPTS) {
    it(`leaves Reload and the link usable on a first visit when ${file} is missing`, async (t) => {
      const { page } = await openBroken(t, AKARI_SOLVE, block(file), { seen: false })
      // The welcome would open once the desk is built, which is after the load event.
      await page.evaluate(() => engine.ready)
      await failureShown(page)
    })
  }

  it('keeps the Tab key off Penpa+\'s controls under the message', async (t) => {
    const { page } = await openBroken(t, AKARI_SOLVE, block('js/engine_bridge.js'))
    await failureShown(page)
    const reached = new Set()
    for (let press = 0; press < 6; press++) {
      await page.keyboard.press('Tab')
      reached.add(await page.evaluate(() => document.activeElement === document.body ? '' : document.activeElement.textContent.trim()))
    }
    reached.delete('')
    assert.deepEqual([...reached].sort(), ['Open in Penpa+', 'Reload'])
  })

  it('does nothing on a press or a double-click before there is a puzzle', async (t) => {
    const { page, errors } = await openBroken(t, AKARI_SOLVE, block('js/class_p.js'))
    await failureShown(page)
    assert.equal(await page.evaluate(() => typeof pu), 'undefined')
    errors.length = 0
    await heading(page).dblclick()
    // The message covers the canvas, the only place the double-click handler acts on.
    await page.locator('#canvas').dispatchEvent('dblclick')
    await afterChange(page)
    assert.deepEqual(errors, [])
  })

  it('loads the page again on Reload', async (t) => {
    let broken = true
    const { page } = await openBroken(t, AKARI_SOLVE, (context) =>
      context.route(scriptRoute('ui/pins.js'), (route) => broken ? route.abort() : route.fallback()))
    await failureShown(page)
    broken = false
    await reload(page).click()
    await page.getByRole('region', { name: 'Board' }).waitFor()
    assert.equal(await heading(page).count(), 1)
    assert.equal(await heading(page).isVisible(), false)
  })

  for (const [where, query] of [['the #', AKARI_SOLVE], ['the query', `?${AKARI_SOLVE.slice(1)}`]]) {
    it(`leaves for upstream's page from a link with its puzzle in ${where}`, async (t) => {
      const { page, errors } = await openBroken(t, query, block('ui/desk.js'))
      await failureShown(page)
      errors.length = 0
      await toPenpa(page).click()
      await settleTo(() => page.url(), `${UPSTREAM_SITE}${query}&${PENPA_MARK}`, 'upstream\'s page has the link')
      assert.deepEqual(errors, [])
    })
  }

  for (const [file, query, on] of [
    ['ui/desk.js', AKARI_SOLVE, 'a link'],
    ['js/engine_bridge.js', AKARI_SOLVE, 'a link'],
    ['js/engine_bridge.js', '', 'a page with no link'],
    ['ui/ui-kit.js', AKARI_SOLVE, 'a link'],
    ['ui/ui-kit.js', '', 'a page with no link'],
    ['ui/paste-link.js', CUT_LINK, 'a broken link'],
    ['js/general.js', AKARI_SOLVE, 'a link'],
    // The bridge then stops partway, with boot() wrapped and no `engine` yet.
    ['js/tool_calls.js', AKARI_SOLVE, 'a link'],
    ['js/main.js', AKARI_SOLVE, 'a link'],
    // One part of a class or of the page's handlers: the others load and run without it.
    ['js/class_p_mouse.js', AKARI_SOLVE, 'a link'],
    ['js/class_p_check.js', AKARI_SOLVE, 'a link'],
    ['js/main_pointer.js', AKARI_SOLVE, 'a link'],
    ['js/new_board.js', AKARI_SOLVE, 'a link']
  ]) {
    it(`says so on ${on} when ${file} throws as it starts`, async (t) => {
      const { page, errors } = await openBroken(t, query, throwsAtLoad(file))
      await failureShown(page, { puzzle: query !== '' })
      assert.equal(errors.some((e) => e.includes('boom')), true, errors.join('\n'))
    })
  }

  for (const [why, file, options] of [
    ['a ui file the desk comes up without throws as it starts', 'ui/pins.js'],
    ['the paste page\'s file throws as it starts on a good link', 'ui/paste-link.js'],
    ['a script of Penpa+\'s throws a harmless error as it starts', 'js/genre_tags.js', { after: true }]
  ]) {
    it(`brings up the desk with no failure message when ${why}`, async (t) => {
      const { page, errors } = await openBroken(t, AKARI_SOLVE, throwsAtLoad(file, options))
      await page.getByRole('region', { name: 'Board' }).waitFor()
      await page.evaluate(() => engine.ready)
      await page.waitForLoadState('load')
      assert.equal(errors.some((e) => e.includes('boom')), true, errors.join('\n'))
      assert.equal(await heading(page).isVisible(), false)
    })
  }

  it('keeps the saved progress through the failure', async (t) => {
    let broken = false
    const link = await makeNumberSolveLink(browser())
    const { page } = await openBroken(t, link, (context) =>
      context.route(scriptRoute('ui/desk.js'), (route) => broken ? route.abort() : route.fallback()))
    await page.getByRole('region', { name: 'Board' }).waitFor()
    await page.evaluate(() => engine.ready)
    await page.evaluate(typeDigitInPage, { index: DIGIT_CELL, digit: '7' })
    const made = (await board(page)).entered
    assert.equal(Object.keys(made.number).length, 1)
    // The autosave's write is not done when the typing returns, and a reload drops it.
    assert.equal(await page.evaluate(() => engine.saveProgress()), true)
    broken = true
    await page.reload()
    await failureShown(page)
    broken = false
    await page.reload()
    await page.getByRole('region', { name: 'Board' }).waitFor()
    await page.evaluate(() => engine.ready)
    assert.deepEqual((await board(page)).entered, made)
  })

  it('shows the loading outline and no failure message while every script is seconds late', async (t) => {
    const { page, errors, release } = await openHeld(t, AKARI_SOLVE, { saved: 'light' }, { holds: /\.js(\?|$)/, ready: () => window.framesLooked > 2 })
    // A sleep, since the check is that nothing happens in this long.
    await page.waitForTimeout(SLOW_MS)
    const look = await page.evaluate(loadingLookInPage)
    assert.deepEqual(look.cards.map(([card]) => card), ['rules', 'mouse', 'board', 'pins', 'mode'])
    assert.equal(await heading(page).isVisible(), false)
    assert.deepEqual(await page.evaluate(framesInPage), NOTHING_SEEN)
    await release()
    await page.getByRole('region', { name: 'Board' }).waitFor()
    await page.evaluate(() => engine.ready)
    assert.equal(await heading(page).isVisible(), false)
    assert.deepEqual(errors, [])
  })

  it('shows no failure message for an error that is not a script failing to load', async (t) => {
    const { page, errors } = await openBroken(t, AKARI_SOLVE, async (context) => {
      await context.route(/\/blocked-picture\.png$/, (route) => route.abort())
      await context.addInitScript(() => {
        window.addEventListener('load', () => {
          const picture = document.createElement('img')
          picture.addEventListener('error', () => { window.pictureFailed = true })
          picture.src = './blocked-picture.png'
          document.body.append(picture)
          throw new Error('planted runtime error')
        })
      })
    })
    await page.getByRole('region', { name: 'Board' }).waitFor()
    await page.evaluate(() => engine.ready)
    await page.waitForFunction(() => window.pictureFailed)
    assert.equal(errors.some((e) => e.includes('planted runtime error')), true, errors.join('\n'))
    assert.equal(await heading(page).isVisible(), false)
  })

  for (const [name, query] of [['a broken link', CUT_LINK], ['a page with no link', '']]) {
    it(`keeps the failure message hidden on the paste page for ${name}`, async (t) => {
      const { page } = await openWatched(t, query)
      assert.equal(await heading(page).count(), 1)
      assert.equal(await heading(page).isVisible(), false)
    })
  }
})
