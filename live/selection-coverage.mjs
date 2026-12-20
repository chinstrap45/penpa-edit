// Preloaded (`node --import`) into a live file's run, never by the seam (#864). Wraps
// Playwright's `chromium.launch` so every page a live file opens runs with JS coverage on, and writes to
// `$SELECTION_COVERAGE_DIR/<pid>.json`, as the process exits, the `docs/ui/` scripts the file's pages loaded: each with its
// functions as `[name, start, end, ran]`, `ran` being 1 when V8 counted a call. Also the `docs/ui/` files its pages requested,
// stylesheets among them. Pages closed by their browser's close are read first; a page still open when the process dies is lost. A page whose coverage could not be started or read is written under `failures`.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { PENPA_ORIGIN } from './page.mjs'

const dir = process.env.SELECTION_COVERAGE_DIR
const scripts = new Map()
const resources = new Set()
const tracked = new Set()
const failures = []

const uiPath = (url) => {
  const m = /^file:\/\/.*\/docs\/(ui\/[^?#]*)/.exec(url) ?? (url.startsWith(PENPA_ORIGIN + '/') ? /^\/(ui\/[^?#]*)/.exec(url.slice(PENPA_ORIGIN.length)) : null)
  return m ? `docs/${m[1]}` : null
}

async function track (page) {
  if (tracked.has(page)) return
  tracked.add(page)
  page.on('request', (r) => { const p = uiPath(r.url()); if (p) resources.add(p) })
  try { await page.coverage.startJSCoverage({ resetOnNavigation: false }) } catch (e) { failures.push(`start: ${e.message}`); return }
  const close = page.close.bind(page)
  page.close = async (...args) => { await flush(page); return close(...args) }
}

async function flush (page) {
  if (!tracked.delete(page)) return
  let entries
  try { entries = await page.coverage.stopJSCoverage() } catch (e) { failures.push(`stop: ${e.message}`); return }
  for (const { url, functions } of entries) {
    const path = uiPath(url)
    if (!path) continue
    const merged = scripts.get(path) ?? new Map()
    scripts.set(path, merged)
    for (const f of functions) {
      const { startOffset, endOffset, count } = f.ranges[0]
      const key = `${startOffset}-${endOffset}`
      const was = merged.get(key)
      merged.set(key, [f.functionName, startOffset, endOffset, (was?.[3] || count > 0) ? 1 : 0])
    }
  }
}

if (dir) {
  const launch = chromium.launch.bind(chromium)
  chromium.launch = async (...args) => {
    const browser = await launch(...args)
    const newContext = browser.newContext.bind(browser)
    const close = browser.close.bind(browser)
    const hook = (context) => {
      context.on('page', track)
      const newPage = context.newPage.bind(context)
      context.newPage = async (...a) => { const page = await newPage(...a); await track(page); return page }
      const closeContext = context.close.bind(context)
      context.close = async (...a) => { await Promise.all(context.pages().map(flush)); return closeContext(...a) }
      return context
    }
    browser.newContext = async (...a) => hook(await newContext(...a))
    browser.close = async (...a) => {
      await Promise.all(browser.contexts().flatMap((c) => c.pages()).map(flush))
      return close(...a)
    }
    return browser
  }
  process.on('exit', () => {
    const out = { scripts: Object.fromEntries([...scripts].map(([path, fns]) => [path, [...fns.values()]])), resources: [...resources].sort(), failures }
    writeFileSync(join(dir, `${process.pid}.json`), JSON.stringify(out))
  })
}
