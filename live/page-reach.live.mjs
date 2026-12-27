// Files the page loads only later (the GIF worker) are covered by `pageReach`'s own tests. This file is
// not the engine side's, so every PR runs it.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { AKARI_SOLVE, openPenpa, PENPA_ORIGIN, useBrowser, waitForSettingsLoaded } from './page.mjs'
import { ENGINE_PAGE, pageReach } from './run-live.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

const browser = useBrowser()

describe(`the page reach of ${ENGINE_PAGE}`, () => {
  it('holds every file the page loads as it boots a puzzle and switches theme', async (t) => {
    const asked = new Set()
    const { context, page } = await openPenpa(browser(), AKARI_SOLVE, {
      served: true,
      setup: (ctx) => ctx.on('request', (request) => {
        const url = new URL(request.url())
        if (url.origin === PENPA_ORIGIN) asked.add('docs' + (url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname)))
      })
    })
    t.after(() => context.close())
    await waitForSettingsLoaded(page)
    await page.waitForLoadState('networkidle')
    assert.ok(asked.has('docs/js/class_p.js') && asked.has('docs/css/light_theme.css'), 'the page loaded its scripts and its stylesheets (the premise)')
    const reach = pageReach(ROOT, ENGINE_PAGE)
    assert.deepEqual([...asked].filter((path) => !reach.has(path)).sort(), [], 'every file the page loaded is reached')
  })
})
