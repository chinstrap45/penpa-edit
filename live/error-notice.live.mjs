// The notice a page shows when its own code fails after it has opened (#1280). Live, since what it reads is the browser's: an
// `ErrorEvent`'s file, a rejection's stack, the clipboard and where the notice lands on the page.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { inFirefoxRun } from './firefox.mjs'
import { addContrastHelpers, allowClipboard, LAPTOP, refuseStorageInPage, openPastePage, openPhonePage, openSolvePage, openPenpa, PENPA_ORIGIN, readClipboard, serveDocs, setTheme, takePageErrors, textRatio, useBrowser, waitForDesk, WCAG_AA_TEXT } from './page.mjs'
import { settleTo } from './settle.mjs'
import { linkFromNewBoard, puzzleSolveLinkInPage } from './boards.mjs'

/* global engine */

const browser = useBrowser()

const TITLE = 'Secret draft title'
const AUTHOR = 'A Private Setter'
const RULES = 'Shade the hidden cells.'
const OTHER_ORIGIN = 'https://other.test'
const PLANTED = `
  window.plant = (message) => setTimeout(() => { throw new Error(message) })
  window.reject = (message) => setTimeout(() => { Promise.reject(new Error(message)) })
  window.parse = (text) => setTimeout(() => JSON.parse(text))
`
const SECRET_QUERY = 'm=solve&p=SECRETDATA'
const SAYS = 'Something went wrong. You may need to reload the page.'

const solveLink = (fields = {}) => linkFromNewBoard(browser(), puzzleSolveLinkInPage, { title: TITLE, author: AUTHOR, rules: RULES, tabs: ['Surface'], size: 6, ...fields })

// A script of the page's own and one of another origin, which the page is allowed to read the errors of.
async function plantScripts (context) {
  await context.route(`${PENPA_ORIGIN}/planted.js*`, (route) => route.fulfill({ contentType: 'text/javascript', body: PLANTED }))
  await context.route(`${OTHER_ORIGIN}/foreign.js`, (route) => route.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: "setTimeout(() => { throw new Error('foreign') })" }))
}

async function withPlanted (page) {
  await page.addScriptTag({ url: `${PENPA_ORIGIN}/planted.js` })
}

async function openSolve (t, options = {}) {
  const opened = await openSolvePage(browser(), await solveLink(), { served: true, setup: plantScripts, ...options })
  await allowClipboard(opened.context)
  await withPlanted(opened.page)
  return opened
}

const notices = (page) => page.locator('.ui-error-notice')
const copyButton = (page) => page.getByRole('button', { name: 'Copy details' })
const said = (page) => notices(page).evaluateAll((nodes) => nodes.filter((node) => node.checkVisibility({ visibilityProperty: true })).map((node) => node.querySelector('span').textContent))

// Waits until the browser has raised `count` errors and the harness has them, taking them off its list.
async function takeRaised (count) {
  const raised = []
  await settleTo(async () => raised.push(...takePageErrors()), count, `${count} errors are raised`)
}

async function plant (page, how, message) {
  await page.evaluate(([how, message]) => window[how](message), [how, message])
  await takeRaised(1)
}

async function copied (page) {
  await copyButton(page).click()
  await settleTo(async () => (await readClipboard(page)).includes('Page: '), true, 'the details are on the clipboard')
  return readClipboard(page)
}

const activeElement = (page) => page.evaluate(() => document.activeElement.outerHTML.slice(0, 80))

describe('a failure of the page\'s own code', () => {
  it('shows one notice with Copy details and a dismiss button, and takes no focus', async (t) => {
    const { page } = await openSolve(t)
    assert.equal(await notices(page).count(), 0, 'no notice before anything fails')
    const focused = await activeElement(page)

    await plant(page, 'plant', 'first failure')

    await settleTo(() => said(page), [SAYS], 'the notice is up')
    assert.equal(await copyButton(page).count(), 1)
    assert.equal(await notices(page).getByRole('button', { name: 'Dismiss' }).count(), 1)
    assert.equal(await activeElement(page), focused, 'the focus stays where it was')
    assert.equal(await notices(page).evaluate((node) => node.parentElement.className), 'ui-notices')

    await copyButton(page).click()
    assert.equal(await activeElement(page), focused, 'a click on the notice takes no focus either')
  })

  // Where the notice ends, against where the grid and the Try's buttons start.
  const clearances = (page) => notices(page).evaluate((node) => {
    const { bottom } = node.getBoundingClientRect()
    const trial = document.querySelector('.ui-trial')
    const grid = engine.getGridArea()
    // A board fitted again in what is left is whole in view, and one only pushed down runs out of the bottom.
    const inView = grid.bottom <= document.querySelector('.ui-card-board > .ui-body').getBoundingClientRect().bottom
    return { grid: bottom <= grid.top, inView, trial: trial.hidden || bottom <= trial.getBoundingClientRect().top }
  })
  const CLEAR = { grid: true, inView: true, trial: true }

  for (const [name, fields, viewport] of [['a 9x9 board on a laptop', { size: 9 }, LAPTOP], ['a tall board in a narrow window', { size: 10, rows: 20 }, { width: 1100, height: 768 }]]) {
    it(`covers no grid on ${name}, with a Try on and the details shown`, async (t) => {
      const { page } = await openSolvePage(browser(), await solveLink(fields), { served: true, setup: plantScripts, contextOptions: { viewport } })
      await withPlanted(page)
      await page.getByRole('button', { name: 'Try', exact: true }).click()
      const gridTop = () => page.evaluate(() => engine.getGridArea().top)
      const before = await gridTop()

      await plant(page, 'plant', 'over the board')
      await settleTo(() => said(page), [SAYS])
      await settleTo(() => clearances(page), CLEAR)

      await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('no')) })
      await copyButton(page).click()
      await page.getByRole('textbox', { name: 'Error details' }).waitFor()
      await settleTo(() => clearances(page), CLEAR)

      await notices(page).getByRole('button', { name: 'Dismiss' }).click()
      await settleTo(gridTop, before, 'the board takes its room back')
    })
  }

  it('shows an error raised before the page had a place for the notice', async (t) => {
    const early = async (context) => {
      await context.route(/\/ui\/tool-guide\.js/, (route) => route.fulfill({
        contentType: 'text/javascript',
        body: `${readFileSync(new URL('../docs/ui/tool-guide.js', import.meta.url), 'utf8')}\n;throw new Error('early')\n`
      }))
    }
    const { page } = await openSolvePage(browser(), await solveLink(), { served: true, setup: early })
    await takeRaised(1)

    await settleTo(() => said(page), [SAYS])
  })

  it('shows one for a rejection with no stack to tell whose it is', async (t) => {
    const { page } = await openSolve(t)

    await page.evaluate((reason) => setTimeout(() => { Promise.reject(reason) }), 'a bare string')
    await takeRaised(1)

    await settleTo(() => said(page), [SAYS])
    assert.match(await copied(page), /^a bare string$/m)
  })

  it('takes a short title and author out, and no line of the message for a stack frame', async (t) => {
    const { page } = await openSolvePage(browser(), await solveLink({ title: 'Fog', author: 'Bo' }), { served: true, setup: plantScripts })
    await allowClipboard(page.context())
    await withPlanted(page)

    await plant(page, 'plant', 'Foggy Fog by Bo\n    at Fog:1:2')
    const text = await copied(page)

    assert.match(text, /^Error: Foggy … by …$/m)
    assert.equal(text.match(/\bFog\b/), null, text)
  })

  it('leaves the message out when the puzzle cannot be read to clean it', async (t) => {
    const { page } = await openSolve(t)
    await plant(page, 'plant', `about ${TITLE}`)
    await page.evaluate(() => { engine.getInfo = () => { throw new Error('unreadable') } })

    const text = await copied(page)

    assert.match(text, /^\(message left out: /m)
    assert.equal(text.includes(TITLE), false, text)
  })

  it('shows one for an unhandled rejection', async (t) => {
    const { page } = await openSolve(t)

    await plant(page, 'reject', 'a rejected promise')

    await settleTo(() => said(page), [SAYS])
    assert.match(await copied(page), /^Error: a rejected promise$/m)
  })

  it('copies the error, the page, the version, the browser and the tool, and nothing of the puzzle', async (t) => {
    const { page } = await openSolve(t)
    const address = page.url()
    const data = address.slice(address.indexOf('&p=') + 3)
    await page.evaluate(() => engine.setTool({ mode: 'surface' }))

    await page.addScriptTag({ url: `${PENPA_ORIGIN}/planted.js?${SECRET_QUERY}` })

    await plant(page, 'plant', `boom ${TITLE} by ${AUTHOR}: ${RULES} at ${PENPA_ORIGIN}/solve.html?m=solve#frag=1 and #m=solve&p=${data} then ${data}`)
    const text = await copied(page)

    assert.match(text, /^Error: boom /m)
    // Chromium's form of a stack line, or Firefox's.
    assert.match(text, /^(?:\s+at .*|\S*@)https:\/\/penpa\.test\/planted\.js:\d+:\d+\)?$/m, 'the stack keeps its line and column')
    assert.match(text, /^Page: https:\/\/penpa\.test\/solve\.html \(prod\)$/m)
    assert.match(text, new RegExp(`^Version: ${await page.evaluate(() => window.ver)}$`, 'm'))
    assert.ok(text.includes(`\nBrowser: ${await page.evaluate(() => navigator.userAgent)}\n`), text)
    assert.match(text, /^Tool: surface/m)
    for (const secret of [TITLE, AUTHOR, RULES, data.slice(0, 40), '?m=', '#frag', '#m=', 'p=', 'SECRETDATA']) {
      assert.equal(text.includes(secret), false, `the details hold ${secret}:\n${text}`)
    }
  })

  it('leaves out what a parse error quotes of its input', async (t) => {
    const { page } = await openSolve(t)

    await plant(page, 'parse', '{"e":"7 3 9"} trailing')
    await plant(page, 'parse', 'secret 7 3 9')

    const text = await copied(page)
    assert.match(text, /^SyntaxError: /m)
    assert.equal(text.includes('7 3 9'), false, text)
  })

  it('calls the dev site dev', async (t) => {
    const dev = 'https://chinstrap45.github.io/penpa-edit/dev/'
    const { context, page } = await openPenpa(browser(), '', {
      solve: true,
      url: `${dev}solve.html${await solveLink()}`,
      ready: () => Boolean(window.deskReady),
      setup: async (ctx) => {
        await serveDocs(ctx, dev)
        await ctx.route(`${dev}planted.js`, (route) => route.fulfill({ contentType: 'text/javascript', body: PLANTED }))
      }
    })
    t.after(() => context.close())
    await waitForDesk(page)
    await allowClipboard(context)

    await page.addScriptTag({ url: `${dev}planted.js` })
    await plant(page, 'plant', 'on dev')

    assert.match(await copied(page), /^Page: https:\/\/chinstrap45\.github\.io\/penpa-edit\/dev\/solve\.html \(dev\)$/m)
  })

  it('adds no second notice for a repeat, and updates the one notice for another error', async (t) => {
    const { page } = await openSolve(t)
    const dismiss = () => notices(page).getByRole('button', { name: 'Dismiss' }).click()

    await plant(page, 'plant', 'the same')
    await plant(page, 'plant', 'the same')
    assert.equal(await notices(page).count(), 1)
    await dismiss()
    await settleTo(() => said(page), [])
    await plant(page, 'plant', 'the same')
    assert.deepEqual(await said(page), [], 'a dismissed error stays dismissed')

    await plant(page, 'plant', 'another')
    await settleTo(() => said(page), [SAYS])
    assert.equal(await notices(page).count(), 1)
    assert.match(await copied(page), /^Error: another$/m)
  })

  it('shows nothing for a script of another origin or scheme, for inline script an extension put in the page, or for the ResizeObserver notice', async (t) => {
    const { page } = await openSolve(t)

    await page.addScriptTag({ content: "setTimeout(() => { throw new Error('extension') })\n//# sourceURL=chrome-extension://abcd/content.js" })
    await page.addScriptTag({ content: "setTimeout(() => { Promise.reject(new Error('extension rejection')) })\n//# sourceURL=moz-extension://abcd/content.js" })
    await page.addScriptTag({ content: "setTimeout(() => { throw new Error('unnamed extension') })" })
    await page.evaluate((url) => new Promise((resolve, reject) => {
      const script = Object.assign(document.createElement('script'), { src: url, crossOrigin: 'anonymous', onload: resolve, onerror: reject })
      document.head.append(script)
    }), `${OTHER_ORIGIN}/foreign.js`)
    await takeRaised(4)
    await page.evaluate(() => window.dispatchEvent(new ErrorEvent('error', { message: 'ResizeObserver loop completed with undelivered notifications.', filename: location.href })))
    await page.evaluate(() => window.dispatchEvent(new ErrorEvent('error', { message: 'from the notice itself', filename: new URL('ui/error-notice.js', location.href).href })))
    assert.equal(await notices(page).count(), 0)

    await plant(page, 'plant', 'ours')
    await settleTo(() => said(page), [SAYS])
    assert.match(await copied(page), /^Error: ours$/m)
  })

  it('shows nothing for a rejection in a script an extension put in the page', { skip: !inFirefoxRun() && 'only Firefox names such a script in the stack' }, async (t) => {
    const { page } = await openSolve(t)

    await page.addScriptTag({ content: "setTimeout(() => { Promise.reject(new Error('unnamed extension rejection')) })" })
    await takeRaised(1)
    assert.equal(await notices(page).count(), 0)

    await plant(page, 'reject', 'ours')
    await settleTo(() => said(page), [SAYS])
  })

  it('cannot loop on an error inside its own code', async (t) => {
    const { page } = await openSolve(t)

    await page.addScriptTag({ content: "setTimeout(() => { Promise.reject({ get message () { throw new Error('inside the notice') } }) })" })
    await takeRaised(1)
    await plant(page, 'plant', 'afterwards')

    await settleTo(() => said(page), [SAYS])
    assert.deepEqual(takePageErrors(), [], 'the notice raised nothing of its own')
  })

  it('shows the details to copy by hand where the browser refuses the clipboard', async (t) => {
    const { page } = await openSolve(t)
    await plant(page, 'plant', 'refused')
    await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('no')) })

    await copyButton(page).click()

    const field = page.getByRole('textbox', { name: 'Error details' })
    await field.waitFor()
    assert.match(await field.inputValue(), /^Error: refused$/m)
  })

  it('leaves the boot failure message alone on top', async (t) => {
    const { page } = await openSolve(t)
    await plant(page, 'plant', 'then the page fails')
    await settleTo(() => said(page), [SAYS])

    await page.evaluate(() => window.solvePage.showFailure())

    await settleTo(() => said(page), [])
    assert.equal(await page.locator('.boot-failure').isVisible(), true)
  })

  for (const theme of ['light', 'dark']) {
    it(`reads in the ${theme} theme`, async (t) => {
      const { page } = await openSolve(t)
      await setTheme(page, theme)
      await addContrastHelpers(page)
      await plant(page, 'plant', 'themed')
      await settleTo(() => said(page), [SAYS])
      for (const part of [notices(page).locator('span'), copyButton(page), notices(page).getByRole('button', { name: 'Dismiss' })]) {
        assert.ok(await textRatio(part) >= WCAG_AA_TEXT, `${await part.textContent()}: ${await textRatio(part)}`)
      }
    })
  }

  it('shows on the Setter page', async (t) => {
    const { context, page } = await openPenpa(browser(), '', { edit: true, served: true, setup: plantScripts })
    t.after(() => context.close())
    await waitForDesk(page)
    await withPlanted(page)

    await plant(page, 'plant', 'while setting')

    await settleTo(() => said(page), [SAYS])
  })

  it('shows on the paste page', async (t) => {
    const { context, page } = await openPastePage(browser(), '', { served: true, setup: plantScripts })
    t.after(() => context.close())
    await withPlanted(page)

    await plant(page, 'plant', 'with no puzzle')

    await settleTo(() => said(page), [SAYS])
  })

  for (const theme of ['light', 'dark']) {
    it(`follows the Phone page's notices, off the board, in the ${theme} theme`, async (t) => {
      // A tall board takes all the height the keys and the notes leave it. Progress that could not be read gives the page a note of its own.
      const { context, page } = await openPhonePage(browser(), await solveLink({ size: 10, rows: 20 }), {
        setup: async (context) => {
          await plantScripts(context)
          await context.addInitScript(refuseStorageInPage, { prefix: 'chinstrap', until: 0 })
        },
        contextOptions: { colorScheme: theme }
      })
      t.after(() => context.close())
      await withPlanted(page)
      await addContrastHelpers(page)
      // The page's first visit shows the rules over it.
      await page.keyboard.press('Escape')

      // An entry, which cannot be saved.
      const board = await page.locator('.ph-board canvas:visible').first().boundingBox()
      await page.touchscreen.tap(board.x + board.width / 2, board.y + board.height / 2)
      await page.locator('.ph-note').waitFor()

      await plant(page, 'plant', 'on a phone')

      await settleTo(() => said(page), [SAYS])
      assert.equal(await notices(page).evaluate((node) => node.previousElementSibling.className), 'ph-note', 'under the page\'s own note')
      // Every key stays above the bar: the board, not the keys, gives the notice its room.
      await settleTo(() => page.evaluate(() => {
        const bar = document.querySelector('.ph-bar').getBoundingClientRect()
        const lowest = Math.max(...[...document.querySelectorAll('.ph-play button')].map((key) => key.getBoundingClientRect().bottom))
        const notice = document.querySelector('.ui-error-notice').getBoundingClientRect()
        const board = document.querySelector('.ph-board canvas').getBoundingClientRect()
        return { keysAboveBar: lowest <= bar.top, boardAboveNotice: board.bottom <= notice.top }
      }), { keysAboveBar: true, boardAboveNotice: true })
      for (const part of [notices(page).locator('span'), copyButton(page)]) {
        assert.ok(await textRatio(part) >= WCAG_AA_TEXT, `${await part.textContent()}: ${await textRatio(part)}`)
      }
    })
  }
})
