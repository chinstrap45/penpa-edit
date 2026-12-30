// The phone page as an app on the home screen, and a pasted link opened in it. Live, since only a browser reads a manifest, keeps an address
// and goes back.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { FORK_URL, UPSTREAM_URL } from '../test/redirect-urls.mjs'
import { answerLeaving, addContrastHelpers, openPenpa, openPhonePage, PENPA_ORIGIN, PHONE_SCREEN, shadedCellIndices, textRatio, useBrowser, WCAG_AA_TEXT } from './page.mjs'
import { boardLink, cellSize, openPhone, phoneLink, place, shade, sheet, sheetCount, tapCell, waitForTheme } from './phone-page.mjs'
import { settleTo } from './settle.mjs'
import { inWebKit } from './webkit.mjs'
import { editLinkOfNewBoard } from './setter-page.mjs'

/* global engine, UserSettings */

const browser = useBrowser()
const scratch = mkdtempSync(join(tmpdir(), 'phone-home-'))
after(() => rmSync(scratch, { recursive: true, force: true }))

const DEV_URL = `${FORK_URL}dev/`
const PASTE = 'Open a puzzle link'
// The least a finger hits, in px each way.
const FINGER = 44
const noLink = (page) => page.getByRole('heading', { name: 'No puzzle here yet' })
const field = (page) => page.getByRole('textbox', { name: 'Puzzle link' })
const openKey = (page) => page.getByRole('button', { name: 'Open', exact: true })
const themeColour = (page) => page.evaluate(() => document.querySelector('meta[name="theme-color"]').content)
const pageGround = (page) => page.evaluate(() => getComputedStyle(document.querySelector('.ph-page')).backgroundColor)
const titleOf = (page) => page.evaluate(() => engine.getInfo().title)
const toPenpa = (page) => page.getByRole('link', { name: 'Open Penpa+' })
const isUp = (page) => page.evaluate(() => window.phoneReady.then(() => true))

async function openPaste (page) {
  await place(page, 'Menu').tap()
  await sheet(page, 'Menu').getByRole('button', { name: PASTE }).tap()
  await sheet(page, PASTE).waitFor()
}

async function paste (page, link) {
  await field(page).fill(link)
  await openKey(page).tap()
}

// Presses Open and waits for the page that comes of it.
async function pasteAndLoad (page, link) {
  await Promise.all([page.waitForEvent('load'), paste(page, link)])
  await isUp(page)
}

describe('the phone page as an app', () => {
  it('can be installed from prod and from dev, as two apps with names, puzzles and progress of their own', inWebKit('installability'), async (t) => {
    const site = join(scratch, 'site')
    const repo = fileURLToPath(new URL('..', import.meta.url))
    execFileSync(process.execPath, [join(repo, 'live/build-site.mjs'), repo, repo, site])
    const link = await boardLink(browser(), { size: 6 })
    const { context, page } = await openPenpa(browser(), link, {
      url: `${FORK_URL}phone.html`,
      contextOptions: PHONE_SCREEN,
      setup: (ctx) => ctx.route(`${FORK_URL}**`, (route) => route.fulfill({ path: join(site, new URL(route.request().url()).pathname.slice('/penpa-edit'.length)) }))
    })
    t.after(() => context.close())
    await isUp(page)
    const dev = await context.newPage()
    await dev.goto(`${DEV_URL}phone.html`)
    await noLink(dev).waitFor()

    for (const [app, base, name] of [[page, FORK_URL, 'Penpa (chinstrap45 fork)'], [dev, DEV_URL, 'Penpa (chinstrap45 fork) (dev)']]) {
      const cdp = await context.newCDPSession(app)
      assert.deepEqual((await cdp.send('Page.getInstallabilityErrors')).installabilityErrors, [], base)
      const { errors, manifest } = await cdp.send('Page.getAppManifest')
      assert.deepEqual(errors, [], base)
      // An app is known by its id. Neither's scope holds the other's page, so a link opens in its own.
      const address = `${base}phone.html`
      assert.deepEqual([manifest.name, manifest.id, manifest.startUrl, manifest.scope, manifest.display], [name, address, address, address, 'kStandalone'])
    }

    await shade(page)
    await tapCell(page, 1, 2)
    await settleTo(() => shadedCellIndices(page), [8])
    await page.close({ runBeforeUnload: true })
    const again = await context.newPage()
    await again.goto(`${FORK_URL}phone.html`)
    await isUp(again)
    assert.deepEqual(await shadedCellIndices(again), [8], 'the last puzzle, with its progress')
    await dev.reload()
    await noLink(dev).waitFor()
  })

  it('has the phone\'s bar in the theme\'s ground, the system\'s or the one chosen', async (t) => {
    const page = await openPhone(t, browser(), await boardLink(browser(), { size: 6 }))
    const seen = []
    const check = async (dark) => {
      await waitForTheme(page, dark)
      seen.push(await themeColour(page))
      assert.equal(seen.at(-1), await pageGround(page))
    }
    await check(false)
    await page.emulateMedia({ colorScheme: 'dark' })
    await check(true)
    await place(page, 'Menu').tap()
    await sheet(page, 'Menu').getByRole('radio', { name: 'Light' }).tap()
    await check(false)
    assert.notEqual(seen[0], seen[1])
  })
})

describe('a link pasted on the phone page', () => {
  const NURIKABE = 'nurikabe/5/5/1g2g3'
  const DAMAGED = /^Part of this link is missing or damaged\. Copy the whole link again\.$/

  it('that is broken keeps the open puzzle and says why; one that opens leaves it a Back away', async (t) => {
    const page = await openPhone(t, browser(), await boardLink(browser(), { size: 6 }))
    await addContrastHelpers(page)
    await shade(page)
    await tapCell(page, 1, 2)
    const state = async () => [page.url(), await shadedCellIndices(page), await cellSize(page), await page.evaluate(() => [engine.getState().tool, engine.getState().canUndo, engine.getInfo().title])]
    await settleTo(() => shadedCellIndices(page), [8])
    const before = await state()
    const other = await phoneLink(browser(), { title: 'Another', rules: '' })

    await openPaste(page)
    const problem = sheet(page, PASTE).getByRole('alert')
    for (const [link, why] of [
      ['hello', /not a puzzle link/],
      [`https://example.com/${other}`, /not a puzzle link/],
      [UPSTREAM_URL + other.slice(0, -40), DAMAGED],
      [`${UPSTREAM_URL}#m=solve&p=!!!notbase64`, DAMAGED],
      ['https://puzz.link/p?castle/5/5/0', /could not/i],
      ['https://puzz.link/p?nosuchgenre/5/5/x', /./]
    ]) {
      await paste(page, link)
      await settleTo(async () => why.test(await problem.innerText()), true, link)
      assert.deepEqual(await state(), before, link)
    }
    // Refused again, the message is a new node, so it is announced again.
    await problem.evaluate((node) => {
      window.saidAgain = []
      new MutationObserver((records) => window.saidAgain.push(...records.flatMap((record) => [...record.addedNodes].map((added) => added.textContent))))
        .observe(node, { childList: true, subtree: true })
    })
    await openKey(page).tap()
    await settleTo(async () => (await page.evaluate(() => window.saidAgain)).includes(await problem.innerText()), true, 'said again')
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme })
      const ratios = await Promise.all([problem, sheet(page, PASTE).locator('.ph-link-note'), openKey(page)].map(textRatio))
      assert.ok(Math.min(...ratios) >= WCAG_AA_TEXT, `${colorScheme}: ${ratios}`)
    }

    await pasteAndLoad(page, UPSTREAM_URL + other)
    assert.equal(await titleOf(page), 'Another')
    await Promise.all([page.waitForEvent('load'), page.evaluate(() => { history.back() })])
    await isUp(page)
    assert.deepEqual([page.url(), await shadedCellIndices(page)], before.slice(0, 2))
  })

  it('opens in each form the Paste page takes, an edit link on the Setter page\'s address', async (t) => {
    const page = await openPhone(t, browser(), await boardLink(browser(), { size: 6 }))
    const other = await phoneLink(browser(), { title: 'Another', rules: '' })
    for (const [link, title] of [
      [`${FORK_URL}solve.html?${other.slice(1)}`, 'Another'],
      [`https://puzz.link/p?${NURIKABE}`, 'Nurikabe 5×5'],
      [`https://pzv.jp/p.html?${NURIKABE.replace('5/5', '5/6')}`, 'Nurikabe 5×6'],
      [`https://pzprxs.vercel.app/p?${NURIKABE.replace('5/5', '6/5')}`, 'Nurikabe 6×5']
    ]) {
      await openPaste(page)
      await pasteAndLoad(page, link)
      assert.equal(await titleOf(page), title, link)
    }
    await openPaste(page)
    await paste(page, UPSTREAM_URL + await editLinkOfNewBoard(browser(), { columns: 6 }))
    await page.waitForURL(/\/edit\.html#/)
  })

  it('asks first when the open puzzle is not being saved', async (t) => {
    const page = await openPhone(t, browser(), await boardLink(browser(), { size: 6 }))
    const from = page.url()
    await page.evaluate(() => engine.setSetting('local_storage', false))
    await openPaste(page)
    await paste(page, `https://puzz.link/p?${NURIKABE}`)
    const question = sheet(page, 'Progress is not being saved')
    await question.getByRole('button', { name: 'Stay here' }).tap()
    await settleTo(() => sheet(page, PASTE).isVisible(), true)
    assert.equal(page.url(), from)
    await openKey(page).tap()
    await Promise.all([page.waitForEvent('load'), question.getByRole('button', { name: 'Open anyway' }).tap()])
    await isUp(page)
    assert.equal(await titleOf(page), 'Nurikabe 5×5')
  })

  it('keeps its own address when the solver stays at the browser\'s leave prompt over a pasted link', async (t) => {
    const { context, page } = await openPhonePage(browser(), await boardLink(browser(), { size: 6 }))
    t.after(() => context.close())
    const asked = answerLeaving(page, { leave: false })
    await page.evaluate(() => { UserSettings.reload_button = 1 })
    const from = page.url()
    await openPaste(page)
    await paste(page, `https://puzz.link/p?${NURIKABE}`)
    await settleTo(() => asked, ['beforeunload'], 'the browser asked')
    assert.equal(page.url(), from)
  })

  it('opens with no CloseWatcher, as on an iPhone, asked first or not, and one Back returns', async (t) => {
    const page = await openPhone(t, browser(), await boardLink(browser(), { size: 6 }), { setup: (context) => context.addInitScript(() => { delete window.CloseWatcher }) })
    const from = page.url()
    await openPaste(page)
    await pasteAndLoad(page, `https://puzz.link/p?${NURIKABE}`)
    assert.equal(await titleOf(page), 'Nurikabe 5×5')
    await Promise.all([page.waitForEvent('load'), page.evaluate(() => { history.back() })])
    await isUp(page)
    assert.equal(page.url(), from)
    await page.evaluate(() => engine.setSetting('local_storage', false))
    await openPaste(page)
    await paste(page, `https://puzz.link/p?${NURIKABE}`)
    await Promise.all([page.waitForEvent('load'), sheet(page, 'Progress is not being saved').getByRole('button', { name: 'Open anyway' }).tap()])
    await isUp(page)
    assert.equal(await titleOf(page), 'Nurikabe 5×5')
  })

  it('opens from a page with no puzzle, typed, and a broken address offers the last puzzle', async (t) => {
    const { context, page } = await openPenpa(browser(), '', { phone: true, served: true, contextOptions: PHONE_SCREEN })
    t.after(() => context.close())
    await noLink(page).waitFor()
    await field(page).tap()
    const loaded = page.waitForEvent('load')
    await page.keyboard.type(`https://puzz.link/p?${NURIKABE}`)
    await page.keyboard.press('Enter')
    await loaded
    await isUp(page)
    assert.equal(await titleOf(page), 'Nurikabe 5×5')
    assert.equal(await sheetCount(page), 0)

    await page.goto('about:blank')
    await page.goto(`${PENPA_ORIGIN}/phone.html#m=solve&p=!!!notbase64`)
    const last = page.getByRole('button', { name: 'Open your last puzzle' })
    await last.waitFor()
    await Promise.all([page.waitForEvent('load'), last.tap()])
    await isUp(page)
    assert.equal(await titleOf(page), 'Nurikabe 5×5')
  })
})

describe('the way to Penpa+ from the phone page\'s front page', () => {
  it('is a link under the box, at a finger\'s size and readable in both themes, that opens Penpa+\'s own front page', async (t) => {
    const { context, page } = await openPenpa(browser(), '', { phone: true, served: true, contextOptions: PHONE_SCREEN })
    t.after(() => context.close())
    await noLink(page).waitFor()
    await addContrastHelpers(page)
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme })
      await waitForTheme(page, colorScheme === 'dark')
      const ratio = await textRatio(toPenpa(page))
      assert.ok(ratio >= WCAG_AA_TEXT, `${colorScheme}: ${ratio}`)
    }
    const [link, form] = [await toPenpa(page).boundingBox(), await page.locator('.ph-link').boundingBox()]
    assert.ok(Math.min(link.width, link.height) >= FINGER, `${link.width} x ${link.height}`)
    assert.ok(link.y >= form.y + form.height, 'under the box')
    await toPenpa(page).tap()
    await page.waitForURL(UPSTREAM_URL)
    assert.equal(context.pages().length, 1, 'in the same tab')
  })

  it('stands over Recent puzzles, and is not on a page with a puzzle or a link that did not open', async (t) => {
    const page = await openPhone(t, browser(), await boardLink(browser(), { size: 6 }))
    assert.equal(await toPenpa(page).count(), 0, 'a puzzle open')
    await shade(page)
    await tapCell(page, 1, 2)
    await settleTo(() => shadedCellIndices(page), [8])
    await page.evaluate(() => engine.saveProgress())
    await page.goto(`${PENPA_ORIGIN}/phone.html?home`)
    const recent = page.getByRole('region', { name: 'Recent puzzles' })
    await recent.waitFor()
    const [link, list] = [await toPenpa(page).boundingBox(), await recent.boundingBox()]
    assert.ok(link.y + link.height <= list.y, 'over Recent puzzles')

    await page.goto('about:blank')
    await page.goto(`${PENPA_ORIGIN}/phone.html#m=solve&p=!!!notbase64`)
    await page.getByRole('heading', { name: "This link didn't open" }).waitFor()
    assert.equal(await toPenpa(page).count(), 0, 'a link that did not open')
  })
})
