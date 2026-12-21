// The folder Pages deploys, built by live/build-site.mjs from this checkout as both branches, opened in a browser at the
// site's real address: its dev pages run from there, and the built dev Redirect script, running at document start, lands
// Penpa+ links and the fork's prod links on them. What each address shows and saves is live/dev-site.live.mjs's.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { FORK_URL, UPSTREAM_URL, ZWEGNER_URL } from '../test/redirect-urls.mjs'
import { AKARI_SOLVE, openPenpa, useBrowser, waitForDesk } from './page.mjs'

const browser = useBrowser()
const DEV = `${FORK_URL}dev/`
const scratch = mkdtempSync(join(tmpdir(), 'built-site-'))
after(() => rmSync(scratch, { recursive: true, force: true }))
const SITE = join(scratch, 'site')
const REPO = fileURLToPath(new URL('..', import.meta.url))
execFileSync(process.execPath, [join(REPO, 'live/build-site.mjs'), REPO, REPO, SITE])

const BLANK = { contentType: 'text/html', body: '<!DOCTYPE html>' }

describe('the built site', () => {
  it('its dev Redirect script sends Swaroop, Zach Wegner and prod links to a running dev page, and leaves it there', async (t) => {
    const { context } = await openPenpa(browser(), '', {
      url: `${FORK_URL}bare.html`,
      ready: () => true,
      setup: async (ctx) => {
        await ctx.route(`${FORK_URL}**`, (route) => {
          const path = new URL(route.request().url()).pathname.slice('/penpa-edit'.length)
          return route.fulfill(path === '/bare.html' ? BLANK : { path: join(SITE, path) })
        })
        for (const origin of [UPSTREAM_URL, ZWEGNER_URL]) {
          await ctx.route(`${origin}**`, (route) => route.fulfill(BLANK))
        }
      }
    })
    t.after(() => context.close())
    await context.addInitScript({ content: readFileSync(join(SITE, 'dev/penpa-redirect.user.js'), 'utf8') })
    for (const from of [UPSTREAM_URL, ZWEGNER_URL, FORK_URL]) {
      const page = await context.newPage()
      await page.goto(`${from}index.html${AKARI_SOLVE}`, { waitUntil: 'commit' })
      await page.waitForURL(`${DEV}solve.html${AKARI_SOLVE}`)
      await waitForDesk(page)
      assert.equal(await page.locator('.dev-strip').count(), 1, from)
      assert.equal(await page.locator('meta[name=robots][content=noindex]').count(), 1, from)
      await page.close()
    }
  })
})
