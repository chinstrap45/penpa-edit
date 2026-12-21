// End-to-end check of spec #887: the folder Pages deploys, built by live/build-site.mjs, opened in a browser at the site's
// real address with the built dev Redirect script running at document start. It does not reach (the seam's blind spot):
// GitHub Pages itself, the Pages workflow run, the github-pages environment, the branch rename, Tampermonkey's own install,
// match and update handling, phones and tablets, or anything TESTING.md's links exercise that no test opens. The prod side
// is this checkout's docs/ too, since `main` does not exist before the merge.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { FORK_URL, RAW_SCRIPT_URL, UPSTREAM_URL, ZWEGNER_URL } from '../test/redirect-urls.mjs'
import { AKARI_SOLVE, openPenpa, useBrowser, waitForDesk } from './page.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()
const REPO = fileURLToPath(new URL('..', import.meta.url))
const DEV = `${FORK_URL}dev/`
const scratch = mkdtempSync(join(tmpdir(), 'spec-887-'))
after(() => rmSync(scratch, { recursive: true, force: true }))
const SITE = join(scratch, 'site')
execFileSync(process.execPath, [join(REPO, 'live/build-site.mjs'), REPO, REPO, SITE])
const built = (path) => readFileSync(join(SITE, path), 'utf8')
const read = (path) => readFileSync(join(REPO, path), 'utf8')

async function openSite (t, userscript) {
  const { context, page } = await openPenpa(browser(), '', {
    url: `${FORK_URL}bare.html`,
    ready: () => true,
    setup: async (ctx) => {
      await ctx.route(`${FORK_URL}**`, (route) => {
        const path = decodeURIComponent(new URL(route.request().url()).pathname).slice('/penpa-edit'.length)
        if (path === '/bare.html') return route.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html>' })
        return route.fulfill({ path: join(SITE, path.endsWith('/') ? `${path}index.html` : path) })
      })
      for (const origin of [UPSTREAM_URL, ZWEGNER_URL]) {
        await ctx.route(`${origin}**`, (route) => route.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html>' }))
      }
    }
  })
  t.after(() => context.close())
  if (userscript) await context.addInitScript({ content: userscript })
  return { context, page }
}

async function open (context, url) {
  const page = await context.newPage()
  await page.goto(url)
  return page
}

describe('spec #887 end to end', () => {
  it('serves prod at the root unmarked and dev under /dev/ marked, noindex and naming itself in its links', async (t) => {
    const { context } = await openSite(t)
    const dev = await open(context, `${DEV}solve.html${AKARI_SOLVE}`)
    await waitForDesk(dev)
    await dev.locator('.dev-strip').waitFor()
    await settleTo(() => dev.evaluate(() => document.title.endsWith(' (dev)')), true)
    assert.equal(await dev.locator('meta[name=robots][content=noindex]').count(), 1)
    assert.equal(await dev.locator('.dev-strip a').getAttribute('href'), `${FORK_URL}solve.html${AKARI_SOLVE}`)
    const setter = await open(context, `${DEV}edit.html`)
    await waitForDesk(setter)
    for (const link of await setter.evaluate(() => Object.values(engine.getLinks()))) {
      assert.ok(link.startsWith(DEV), link)
    }
    const prod = await open(context, `${FORK_URL}solve.html${AKARI_SOLVE}`)
    await waitForDesk(prod)
    assert.equal(await prod.locator('.dev-strip').count(), 0)
    assert.equal(await prod.locator('meta[content=noindex]').count(), 0)
    assert.doesNotMatch(await prod.title(), /\(dev\)/)
    for (const name of ['index.html', 'solve.html', 'edit.html', 'gallery.html']) {
      assert.doesNotMatch(built(name), /penpa-edit\/dev\/(solve|edit|index)\.html/, `${name} does not link dev`)
    }
  })

  it('keeps what dev saves from prod', async (t) => {
    const { context } = await openSite(t)
    const dev = await open(context, `${DEV}solve.html${AKARI_SOLVE}`)
    await waitForDesk(dev)
    await dev.evaluate(() => {
      window.settingsStore.set('rulesText', 21)
      window.setCookie('responsive_mode', '1', 30)
    })
    await settleTo(() => dev.evaluate(() => engine.saveProgress()), true)
    const key = await dev.evaluate(async () => (await localforage.keys())[0])
    const prod = await open(context, `${FORK_URL}edit.html`)
    await waitForDesk(prod)
    assert.deepEqual(await prod.evaluate((name) => Promise.all([
      window.settingsStore.get('rulesText') ?? null,
      localforage.getItem(name),
      window.getCookie('responsive_mode')
    ]), key), [null, null, null])
  })

  it('the built dev Redirect script sends Swaroop, Zach Wegner and prod links to dev, and leaves dev alone', async (t) => {
    const { context } = await openSite(t, built('dev/penpa-redirect.user.js'))
    for (const from of [UPSTREAM_URL, ZWEGNER_URL, FORK_URL]) {
      const page = await context.newPage()
      await page.goto(`${from}index.html${AKARI_SOLVE}`, { waitUntil: 'commit' })
      await page.waitForURL(`${DEV}solve.html${AKARI_SOLVE}`)
      await waitForDesk(page)
      assert.equal(await page.locator('.dev-strip').count(), 1, from)
      await page.close()
    }
  })

  it('has the prod Redirect script update from main, and the branches and tooling named as the spec says', () => {
    const script = read('userscript/penpa-redirect.user.js')
    for (const key of ['updateURL', 'downloadURL']) {
      assert.match(script, new RegExp(`^// @${key}\\s+${RegExp.escape(RAW_SCRIPT_URL)}$`, 'm'))
    }
    assert.match(RAW_SCRIPT_URL, /\/main\/userscript\//)
    assert.match(read('AGENTS.md'), /\*\*Prod branch\*\*: `main`/)
    assert.match(read('AGENTS.md'), /run-narrowed\.mjs --changed origin\/dev/)
    assert.match(read('.github/workflows/ci.yml'), /branches: \[dev\]/)
    assert.match(read('.github/scripts/require-checks.sh'), /refs\/heads\/dev|~DEFAULT_BRANCH|dev: safety-net/)
    for (const word of ['Prod', 'Dev', 'Promotion']) assert.match(read('GLOSSARY.md'), new RegExp(`\\b${word}\\b`))
  })
})
