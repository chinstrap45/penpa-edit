// One browser context is served `docs/` at both the prod and the `/dev/` address, so the two share an origin, as on
// GitHub Pages.
/* global SavedPuzzles, SolveProgress, SAVED_INDEX_KEY, SAVED_PUZZLE_KEY, axe -- the page defines them */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { describe, it } from 'node:test'
import { FORK_URL } from '../test/redirect-urls.mjs'
import { UPSTREAM_SITE, AKARI_SOLVE, animationsDone, openPenpa, serveDocs, setTheme, SITE_NAME, useBrowser, waitForDesk } from './page.mjs'
import { settleTo } from './settle.mjs'
import { editLinkOfNewBoard } from './setter-page.mjs'
import { titledNumberLink } from './boards.mjs'

const browser = useBrowser()
const AXE_SOURCE = createRequire(import.meta.url).resolve('axe-core/axe.min.js')

const PROD = FORK_URL
const DEV = `${PROD}dev/`
const BARE = `${PROD}bare.html`
const ADDRESSES = [['dev', DEV, 'prod', PROD], ['prod', PROD, 'dev', DEV]]

// A context serving both addresses, with `page` on a prod page that runs none of our scripts, so nothing is saved that a
// test did not ask for; `open(url)` opens another page of it.
async function openSite (t) {
  const { context, page } = await openPenpa(browser(), '', {
    url: BARE,
    ready: () => true,
    // The later route wins: `/dev/` is served from `docs/` and not from `docs/dev/`.
    setup: async (ctx) => {
      await serveDocs(ctx, PROD)
      await serveDocs(ctx, DEV)
      await ctx.route(BARE, (route) => route.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html>' }))
    }
  })
  t.after(() => context.close())
  const open = async (url) => {
    const other = await context.newPage()
    await other.goto(url)
    return other
  }
  return { context, page, open }
}

async function openSolve (open, base) {
  const page = await open(`${base}solve.html${AKARI_SOLVE}`)
  await waitForDesk(page)
  return page
}

async function openEdit (open, base, link = '') {
  const page = await open(`${base}edit.html${link}`)
  await waitForDesk(page)
  return page
}

const savedIds = (page) => page.evaluate(() => engine.savedPuzzles.list().map(({ id }) => id))
const isDev = (page) => page.evaluate(() => window.devStorage.isDev)

describe('the dev address', () => {
  it('is dev on every page, and prod is not', async (t) => {
    const { open } = await openSite(t)
    for (const name of ['solve.html', 'edit.html', 'phone.html', 'gallery.html']) {
      for (const [base, expected] of [[DEV, true], [PROD, false]]) {
        const page = await open(base + name)
        await page.waitForFunction(() => window.devStorage !== undefined)
        assert.equal(await isDev(page), expected, base + name)
        await page.close()
      }
    }
  })
})

// By class: a popup of Penpa+'s hides the rest of the body from screen readers, and so from a role locator.
const strip = (page) => page.locator('.dev-strip')
const stripLink = (page) => strip(page).locator('a')
// The query and `#` data each page is opened with.
const PAGE_DATA = [
  ['solve.html', AKARI_SOLVE],
  ['edit.html', ''],
  ['phone.html', AKARI_SOLVE],
  ['gallery.html', '?size=fill#top']
]

describe('the dev mark', () => {
  for (const [name, data] of PAGE_DATA) {
    it(`${name} on dev says dev and links the same page on prod; on prod it does not`, async (t) => {
      const { open } = await openSite(t)
      const dev = await open(`${DEV}${name}${data}`)
      await strip(dev).waitFor()
      assert.match(await strip(dev).innerText(), /dev/)
      await settleTo(() => dev.evaluate(() => document.title.endsWith(' (dev)')), true, 'the title says dev')
      // The page may rewrite its own address as it loads (gallery.html does); the link follows it.
      await stripLink(dev).focus()
      const address = dev.url()
      assert.ok(address.startsWith(`${DEV}${name}`), address)
      assert.equal(await stripLink(dev).getAttribute('href'), address.replace(DEV, PROD))

      const prod = await open(`${PROD}${name}${data}`)
      await prod.waitForFunction(() => document.title !== '')
      assert.equal(await strip(prod).count(), 0)
      assert.doesNotMatch(await prod.title(), /\(dev\)/)
    })
  }

  it('keeps the query and # data in the link, and the link goes to prod', async (t) => {
    const { open } = await openSite(t)
    const page = await openSolve(open, DEV)
    assert.equal(await stripLink(page).getAttribute('href'), `${PROD}solve.html${AKARI_SOLVE}`)
    await stripLink(page).click()
    await page.waitForURL(`${PROD}solve.html${AKARI_SOLVE}`)
  })

  it('stays on the title once the puzzle has named the tab', async (t) => {
    const { open } = await openSite(t)
    const link = await titledNumberLink(browser(), 'Lamps', 'Someone')
    const page = await open(`${DEV}solve.html${link}`)
    await waitForDesk(page)
    await settleTo(() => page.title(), `Lamps by Someone - ${SITE_NAME} (dev)`)
  })

  it('sits above the desk, covering none of it', async (t) => {
    const { open } = await openSite(t)
    for (const page of [await openSolve(open, DEV), await openEdit(open, DEV)]) {
      const stripBox = await strip(page).boundingBox()
      assert.equal(stripBox.y, 0)
      assert.equal((await page.locator('.ui-desk').boundingBox()).y, stripBox.height)
      const desk = await page.locator('.ui-desk').boundingBox()
      assert.ok(desk.y + desk.height <= page.viewportSize().height, 'the desk ends inside the window')
    }
  })

  it('sits above the phone page, whose bar stays on the screen', async (t) => {
    const { open } = await openSite(t)
    const page = await open(`${DEV}phone.html${AKARI_SOLVE}`)
    await page.evaluate(() => window.phoneReady)
    const { y, height } = await page.locator('.ph-page').boundingBox()
    assert.equal(y, (await strip(page).boundingBox()).height)
    assert.equal(y + height, page.viewportSize().height)
  })

  it('collapses on the phone page to a chip clear of the bar, on a phone that keeps room under it for itself', async (t) => {
    const { open } = await openSite(t)
    const page = await open(`${DEV}phone.html${AKARI_SOLVE}`)
    await page.evaluate(() => window.phoneReady)
    await page.addStyleTag({ content: ':root { --ph-safe-bottom: 24px !important; }' })
    await page.getByRole('button', { name: 'Hide the dev strip' }).click()
    const box = await page.locator('.dev-chip').boundingBox()
    const bar = await page.locator('.ph-bar').boundingBox()
    assert.ok(box.y + box.height <= bar.y, `the chip ends at ${box.y + box.height}, the bar starts at ${bar.y}`)
  })

  it('collapses to a corner chip that outlasts a reload, and the chip brings the strip back', async (t) => {
    const { open } = await openSite(t)
    const page = await openSolve(open, DEV)
    await page.getByRole('button', { name: 'Hide the dev strip' }).click()
    await page.reload()
    await waitForDesk(page)
    const chip = page.getByRole('button', { name: 'Show the dev strip' })
    assert.equal(await strip(page).isVisible(), false)
    assert.equal(await chip.innerText(), 'dev')
    const { width, height } = page.viewportSize()
    const box = await chip.boundingBox()
    assert.ok(box.x + box.width <= width && box.y + box.height <= height && box.x > width / 2 && box.y > height / 2, 'the chip is in the lower right')
    assert.equal((await page.locator('.ui-desk').boundingBox()).y, 0)
    await chip.click()
    assert.equal(await strip(page).isVisible(), true)
    assert.equal(await chip.isVisible(), false)
    assert.equal((await page.locator('.ui-desk').boundingBox()).y, (await strip(page).boundingBox()).height)
    await page.reload()
    await waitForDesk(page)
    assert.equal(await strip(page).isVisible(), true)
  })

  it('keeps the chip visible when the page fails to load, and readable in both themes', async (t) => {
    const { open } = await openSite(t)
    const page = await openSolve(open, DEV)
    await page.getByRole('button', { name: 'Hide the dev strip' }).click()
    // The solve page's failure message hides every other child of the body.
    await page.addStyleTag({ content: 'html.boot-failed body > :not(.boot-failure) { visibility: hidden !important; }' })
    await page.evaluate(() => document.documentElement.classList.add('boot-failed'))
    assert.equal(await page.locator('.dev-chip').isVisible(), true)
    await page.evaluate(() => document.documentElement.classList.remove('boot-failed'))
    await page.addScriptTag({ path: AXE_SOURCE })
    await page.addStyleTag({ content: 'body.engine-mounted { height: 100vh; }' })
    for (const theme of ['light', 'dark']) {
      await setTheme(page, theme)
      await animationsDone(page)
      const result = await page.evaluate(async () => {
        const { violations, passes } = await axe.run('.dev-chip', { runOnly: ['color-contrast'] })
        return { violations: violations.flatMap((v) => v.nodes.map((n) => n.failureSummary)), passed: passes.flatMap((p) => p.nodes).length }
      })
      assert.deepEqual(result.violations, [], theme)
      assert.equal(result.passed, 1, `the chip was judged in ${theme}`)
    }
  })

  for (const theme of ['light', 'dark']) {
    it(`passes the contrast check in the ${theme} theme`, async (t) => {
      const { open } = await openSite(t)
      const page = await openSolve(open, DEV)
      await setTheme(page, theme)
      await animationsDone(page)
      await page.addScriptTag({ path: AXE_SOURCE })
      // The page's `body` is 0 high with `overflow: hidden`, which axe counts as clipping.
      await page.addStyleTag({ content: 'body.engine-mounted { height: 100vh; }' })
      const result = await page.evaluate(async () => {
        const { violations, passes } = await axe.run('.dev-strip', { runOnly: ['color-contrast'] })
        return { violations: violations.flatMap((v) => v.nodes.map((n) => n.failureSummary)), passed: passes.flatMap((p) => p.nodes).length }
      })
      assert.deepEqual(result.violations, [])
      assert.equal(result.passed, 3, 'the words, the link and the close button were judged')
    })
  }

  it('writes the replay link the solve page writes on upstream\'s site, whatever copy it is', async (t) => {
    const { open } = await openSite(t)
    const page = await openSolve(open, DEV)
    const link = await page.evaluate(() => engine.getReplayLink())
    assert.ok(link.startsWith(UPSTREAM_SITE), link)
  })

  it('leaves the links the Setter page writes naming /dev/', async (t) => {
    const { open } = await openSite(t)
    const page = await openEdit(open, DEV)
    const links = await page.evaluate(() => Object.values(engine.getLinks()))
    assert.equal(links.length, 5)
    // The replay link names upstream's site.
    for (const link of links.filter((link) => !link.startsWith(UPSTREAM_SITE))) {
      assert.ok(link.startsWith(DEV), link)
    }
    assert.equal(links.filter((link) => link.startsWith(DEV)).length, 4)
  })
})

describe('what one address saves', () => {
  for (const [from, fromUrl, to, toUrl] of ADDRESSES) {
    it(`a fork setting, progress, a Saved puzzle and a cookie written on ${from} are not read on ${to}`, async (t) => {
      const { open } = await openSite(t)
      const writer = await openSolve(open, fromUrl)
      await writer.evaluate(() => {
        window.settingsStore.set('rulesText', 21)
      })
      await settleTo(() => writer.evaluate(() => engine.saveProgress()), true)
      const key = await writer.evaluate(async () => (await localforage.keys()).find((name) => name.startsWith(SolveProgress.key(''))))
      assert.ok(key, 'the writer saved its progress')
      const link = await editLinkOfNewBoard(browser(), { columns: 6 })
      const editor = await openEdit(open, fromUrl, link)
      await editor.evaluate(() => SavedPuzzles.whenWritten())
      const [written] = await savedIds(editor)
      assert.ok(written, 'the writer saved the puzzle')

      // The Setter page reads, since a solve page on the same puzzle would save progress of its own as it loads.
      const reader = await openEdit(open, toUrl)
      // Written once both pages are up: a page that loads reads a Penpa+ setting's cookie into its settings and expires it.
      await writer.evaluate(() => { document.cookie = 'secondcolor=1;path=/' })
      assert.equal(await writer.evaluate(() => document.cookie), 'secondcolor=1', 'the writer reads its own cookie')
      assert.deepEqual(await reader.evaluate((progressKey) => Promise.all([
        window.settingsStore.get('rulesText') ?? null,
        localforage.getItem(progressKey),
        // By name: prod reads every cookie, dev's under its prefixed name.
        document.cookie.split('; ').find((pair) => pair.startsWith('secondcolor=')) ?? null
      ]), key), [null, null, null])
      // The reader's own blank grid may be listed; the writer's puzzle is not.
      assert.equal((await savedIds(reader)).includes(written), false)
    })
  }

  it('in sessionStorage on prod is not read by the same tab on dev', async (t) => {
    const { page } = await openSite(t)
    await page.evaluate(() => sessionStorage.setItem('chinstrap-edit-open-v1', 'x'))
    await page.goto(`${DEV}solve.html${AKARI_SOLVE}`)
    await waitForDesk(page)
    assert.equal(await page.evaluate(() => sessionStorage.getItem('chinstrap-edit-open-v1')), null)
  })

  it('on prod survives Penpa+\'s Clear all progress on dev', async (t) => {
    const { page, open } = await openSite(t)
    await page.evaluate(() => localStorage.setItem('penpa_prod', 'kept'))
    const dev = await openSolve(open, DEV)
    const listed = await dev.evaluate(() => {
      localStorage.setItem('penpa_dev', 'gone')
      const byIndex = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i))
      // Penpa+'s own names; the solve page's progress keeps a key that only holds one.
      return [Object.keys(localStorage), byIndex].map((keys) => keys.filter((key) => key.startsWith('penpa_')))
    })
    assert.deepEqual(listed, [['penpa_dev'], ['penpa_dev']])
    await dev.evaluate(async () => {
      await PenpaProgress.clearAllPuzzles()
    })
    assert.equal(await dev.evaluate(() => localStorage.getItem('penpa_dev')), null)
    assert.equal(await page.evaluate(() => localStorage.getItem('penpa_prod')), 'kept')
  })
})

describe('prod', () => {
  it('reads a setting, a progress entry and a Saved puzzle written before the scope existed', async (t) => {
    const { page: bare, open } = await openSite(t)
    const link = (await editLinkOfNewBoard(browser(), { columns: 6 })).slice(1)
    // Written by the page that runs none of our scripts, under the names the pages use today.
    await bare.addScriptTag({ url: `${PROD}js/libs/localforage.min.js` })
    await bare.evaluate(async (data) => {
      localStorage.setItem('chinstrap-settings', JSON.stringify({ version: 1, settings: { rulesText: 21 } }))
      await localforage.setItem('chinstrap-solve-progress-v1:old', { link: 'progress' })
      await localforage.setItem('chinstrap-edit-saved-v1', [{ id: 'old', title: 'Old', changed: 1 }])
      await localforage.setItem('chinstrap-edit-saved-v1:old', data)
    }, link)

    const page = await openEdit(open, PROD)
    assert.equal(await page.evaluate(() => window.settingsStore.get('rulesText')), 21)
    assert.deepEqual(await page.evaluate(() => localforage.getItem('chinstrap-solve-progress-v1:old')), { link: 'progress' })
    assert.deepEqual(await savedIds(page), ['old'])
    assert.equal(await page.evaluate(() => SavedPuzzles.currentId()), 'old')
  })
})

describe('the same Saved puzzle on dev and on prod', () => {
  it('opens in a tab of each, neither as a copy', async (t) => {
    const { open } = await openSite(t)
    const link = (await editLinkOfNewBoard(browser(), { columns: 6 })).slice(1)
    const seed = async (base) => {
      const page = await openEdit(open, base)
      await page.evaluate(async (data) => {
        await SavedPuzzles.whenWritten()
        await localforage.setItem(SAVED_INDEX_KEY, [{ id: 'same', title: 'Same', changed: 1 }])
        await localforage.setItem(SAVED_PUZZLE_KEY('same'), data)
      }, link)
      await page.close()
    }
    await seed(PROD)
    await seed(DEV)
    for (const base of [PROD, DEV]) {
      const page = await openEdit(open, base)
      assert.equal(await page.evaluate(() => SavedPuzzles.currentId()), 'same', base)
    }
  })
})
