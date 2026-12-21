// The test copy of the site under `/dev/` keeps its own saved data (#888, docs/js/dev_storage.js): one browser context is
// served `docs/` at both the prod and the `/dev/` address, so the two share an origin, as on GitHub Pages.
/* global SavedPuzzles, SolveProgress, SAVED_INDEX_KEY, SAVED_PUZZLE_KEY -- the page defines them */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { FORK_URL } from '../test/redirect-urls.mjs'
import { AKARI_SOLVE, openPenpa, serveDocs, useBrowser, waitForDesk } from './page.mjs'
import { settleTo } from './settle.mjs'
import { editLinkOfNewBoard } from './setter-page.mjs'

const browser = useBrowser()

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
    for (const name of ['index.html', 'solve.html', 'edit.html', 'gallery.html']) {
      for (const [base, expected] of [[DEV, true], [PROD, false]]) {
        const page = await open(base + name)
        await page.waitForFunction(() => window.devStorage !== undefined)
        assert.equal(await isDev(page), expected, base + name)
        await page.close()
      }
    }
  })
})

describe('what one address saves', () => {
  for (const [from, fromUrl, to, toUrl] of ADDRESSES) {
    it(`a fork setting, progress, a Saved puzzle and a Penpa+ cookie written on ${from} are not read on ${to}`, async (t) => {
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
      // Written once both pages are up: Penpa+ rewrites its cookies as a page loads.
      await writer.evaluate(() => window.setCookie('responsive_mode', '1', 30))
      assert.equal(await writer.evaluate(() => window.getCookie('responsive_mode')), '1', 'the writer reads its own cookie')
      assert.deepEqual(await reader.evaluate((progressKey) => Promise.all([
        window.settingsStore.get('rulesText') ?? null,
        localforage.getItem(progressKey),
        window.getCookie('responsive_mode')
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
      return [Object.keys(localStorage), byIndex].map((keys) => keys.filter((key) => key.includes('penpa_')))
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
