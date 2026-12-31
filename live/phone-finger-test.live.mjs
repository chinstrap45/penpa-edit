// The finger test page (docs/finger-test.html), traced as a finger would. Live, since only a browser lays the page out, makes touch events and
// has a clipboard. Blind to a real finger and a real phone's screen.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { allowClipboard, openPenpa, PENPA_ORIGIN, PHONE_HEIGHTS, PHONE_SCREEN, readClipboard, useBrowser } from './page.mjs'
import { FINGER_PX, touchOf, waitForTheme } from './phone-page.mjs'
import { settleTo } from './settle.mjs'
import { inWebKit } from './webkit.mjs'

const browser = useBrowser()
const PAGE = 'finger-test.html'
const TARGETS = 20
const PX_PER_MM = 160 / 25.4

async function open (options = {}) {
  const { page } = await openPenpa(browser(), '', {
    url: `${PENPA_ORIGIN}/${PAGE}`,
    served: true,
    contextOptions: PHONE_SCREEN,
    ready: () => document.querySelector('.ft-target') !== null,
    ...options
  })
  return { page, touch: await touchOf(page) }
}

const count = (page) => page.locator('.ft-count').innerText()
const isAt = (page, number) => settleTo(() => count(page), `${number} of ${TARGETS}`)
const button = (page, name) => page.getByRole('button', { name, exact: true })
const results = (page) => page.getByRole('textbox', { name: 'Results' })
const said = (page) => page.getByRole('status').innerText()

// The drawn target's points in viewport px, the first of them where the start is marked.
const targetInPage = () => {
  const line = document.querySelector('.ft-target')
  const matrix = line.getScreenCTM()
  const at = [...line.points].map((point) => point.matrixTransform(matrix)).map(({ x, y }) => ({ x, y }))
  const { x, y, width, height } = document.querySelector('.ft-start').getBoundingClientRect()
  return { at, start: { x: x + width / 2, y: y + height / 2 } }
}
const target = (page) => page.evaluate(targetInPage)

const off = ({ x, y }, error = { x: 0, y: 0 }) => ({ x: x + error.x * PX_PER_MM, y: y + error.y * PX_PER_MM })

// Traces the target shown, its start and its end each missed by so many mm.
async function trace (page, touch, startError, endError) {
  const { at } = await target(page)
  const places = [off(at[0], startError), ...at.slice(1, -1), off(at.at(-1), endError)]
  await touch('touchStart', places[0])
  for (const place of places.slice(1)) await touch('touchMove', place)
  await touch('touchEnd')
  return places
}

async function traceAll (page, touch, errorsOf = () => []) {
  const traced = []
  for (let i = 0; i < TARGETS; i++) {
    await isAt(page, i + 1)
    traced.push(await trace(page, touch, ...errorsOf(i)))
  }
  await results(page).waitFor()
  return traced
}

const copied = async (page) => JSON.parse(await results(page).inputValue())

describe('the finger test page', () => {
  it('shows twenty targets: ten lines and ten edges, half of each on each grid, in all four directions, some bent, and marks each start', async () => {
    const { page, touch } = await open()
    const seen = []
    for (let i = 0; i < TARGETS; i++) {
      await isAt(page, i + 1)
      const { at, start } = await target(page)
      assert.ok(Math.hypot(at[0].x - start.x, at[0].y - start.y) < 0.5, `target ${i + 1} starts where the mark is`)
      seen.push(at)
      await trace(page, touch)
    }
    await results(page).waitFor()
    const targets = (await copied(page)).drags.map(({ grid, target: { kind, at } }) => ({ grid, kind, at }))
    const tally = (keyOf) => targets.map(keyOf).reduce((sums, key) => ({ ...sums, [key]: (sums[key] ?? 0) + 1 }), {})
    assert.deepEqual(tally(({ kind, grid }) => `${kind} ${grid}`), { 'line 6': 5, 'edge 6': 5, 'edge 10': 5, 'line 10': 5 })
    // A cell's centre is half-way between two grid lines, whose places are whole.
    assert.deepEqual(targets.filter(({ kind, at }) => at.flat().some((place) => Math.abs(place % 1) !== (kind === 'line' ? 0.5 : 0))), [])
    assert.deepEqual(targets.filter(({ grid, at }) => at.flat().some((place) => place <= 0 || place >= grid)), [])
    const lengths = targets.map(({ at }) => at.slice(1).reduce((sum, [x, y], i) => sum + Math.abs(x - at[i][0]) + Math.abs(y - at[i][1]), 0))
    assert.deepEqual([...new Set(lengths)].sort(), [1, 2, 3, 4])
    for (const kind of ['line', 'edge']) {
      const ofKind = targets.filter((one) => one.kind === kind)
      const ways = ofKind.map(({ at: [[x, y], [nextX, nextY]] }) => [Math.sign(nextX - x), Math.sign(nextY - y)].join())
      assert.deepEqual([...new Set(ways)].sort(), ['-1,0', '0,-1', '0,1', '1,0'], kind)
      assert.ok(ofKind.some(({ at }) => at.length === 3), `a bent ${kind}`)
    }
    assert.notDeepEqual(targets.slice(0, 5).map(({ kind }) => kind), Array(5).fill(targets[0].kind), 'the kinds are mixed')
    // What was drawn is what is written.
    const lengthsOf = (points) => points.slice(1).map(([x, y], i) => Math.round(Math.hypot(x - points[i][0], y - points[i][1])))
    const written = (await copied(page)).drags.map(({ cell, target: { at } }) => lengthsOf(at.map((point) => point.map((place) => place * cell))))
    assert.deepEqual(seen.map((points) => lengthsOf(points.map(({ x, y }) => [x, y]))), written)
  })

  it('fits with no scrolling at both heights and in both themes, its grid as wide as the phone page\'s board', async () => {
    const { page, touch } = await open()
    // What a blank 6 by 6 and a 10 by 10 grid measure on the phone page 412 px wide.
    const WIDE = { 6: 396, 10: 390 }
    const inEach = async (check) => {
      for (const colorScheme of ['light', 'dark']) {
        await page.emulateMedia({ colorScheme })
        await waitForTheme(page, colorScheme === 'dark')
        for (const height of PHONE_HEIGHTS) {
          await page.setViewportSize({ width: 412, height })
          await settleTo(() => page.evaluate(() => innerHeight), height)
          await check(`${colorScheme}, ${height}`, height)
        }
      }
    }
    const fits = async (where, height, locators) => {
      for (const locator of locators) {
        const { x, y, width, height: high } = await locator.boundingBox()
        assert.ok(x >= 0 && y >= 0 && x + width <= 412 && y + high <= height, `${where}: ${JSON.stringify([x, y, width, high])}`)
      }
      assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('html, body, main, section')].filter((node) => node.scrollHeight > node.clientHeight + 1 && node.clientHeight > 0).map((node) => node.className || node.tagName)), [], where)
    }
    const board = page.locator('.ft-board')
    const seenGrids = new Set()
    for (let i = 0; i < 6; i++) {
      await isAt(page, i + 1)
      if ([0, 5].includes(i)) {
        await inEach(async (where, height) => {
          await fits(where, height, [board, page.locator('.ft-count'), page.locator('.ft-how'), button(page, 'Again')])
          assert.ok((await button(page, 'Again').boundingBox()).height >= FINGER_PX, where)
          const wide = Math.round((await board.boundingBox()).width)
          assert.ok(Object.values(WIDE).includes(wide), `${where}: ${wide}`)
          seenGrids.add(wide)
        })
      }
      await trace(page, touch)
    }
    assert.deepEqual([...seenGrids].sort(), Object.values(WIDE).sort())
    for (let i = 6; i < TARGETS; i++) {
      await isAt(page, i + 1)
      await trace(page, touch)
    }
    await results(page).waitFor()
    await inEach((where, height) => fits(where, height, [page.getByRole('table'), results(page), button(page, 'Copy results'), button(page, 'Again')]))
  })

  it('gives back the error of twenty drags, in mm and in cells', async () => {
    const { page, touch } = await open()
    // Half the drags miss by one amount and half by the other, so the average is midway and the spread is half the gap.
    await traceAll(page, touch, (i) => i % 2
      ? [{ x: 0.3 + 1.2, y: 0.5 + 0.8 }, { x: -0.7 + 0.6, y: -0.4 + 1.5 }]
      : [{ x: 0.3 - 1.2, y: 0.5 - 0.8 }, { x: -0.7 - 0.6, y: -0.4 - 1.5 }])
    const { start, end } = await copied(page)
    const isNear = (got, want, room, what) => assert.ok(Math.abs(got - want) <= room, `${what}: ${got}, not ${want}`)
    for (const [name, got, want] of [
      ['start', start, { x: 0.3, y: 0.5, spreadX: 1.2, spreadY: 0.8 }],
      ['end', end, { x: -0.7, y: -0.4, spreadX: 0.6, spreadY: 1.5 }]
    ]) {
      for (const key of Object.keys(want)) isNear(got.mm[key], want[key], 0.1, `${name} ${key}`)
      // Ten drags on cells of 66 px and ten on cells of 39 px.
      for (const key of ['x', 'y']) isNear(got.cells[key], want[key] * PX_PER_MM * (1 / 66 + 1 / 39) / 2, 0.02, `${name} ${key} in cells`)
    }
    const rows = await page.getByRole('row').evaluateAll((nodes) => nodes.map((node) => [...node.cells].map((cell) => cell.innerText.replace(/\s+/g, ' ').trim())))
    const mmOf = (text) => Number(text.match(/^([\d.]+) mm/)[1])
    const row = (name) => rows.find(([heading]) => heading === name).slice(1)
    assert.deepEqual(rows[0].slice(1), ['Start', 'End'])
    assert.deepEqual(row('Average, up or down').map((text) => text.match(/low|high/)[0]), ['low', 'high'])
    assert.deepEqual(row('Average, sideways').map((text) => text.match(/left|right/)[0]), ['right', 'left'])
    for (const [name, want] of [['Average, up or down', [0.5, 0.4]], ['Average, sideways', [0.3, 0.7]], ['Spread, up or down', [0.8, 1.5]], ['Spread, sideways', [1.2, 0.6]]]) {
      row(name).forEach((text, i) => {
        isNear(mmOf(text), want[i], 0.1001, `${name}: ${text}`)
        assert.match(text, /[\d.]+ cells/)
      })
    }
    assert.match(await page.locator('main').innerText(), /approximate/)
  })

  it('copies one text that parses, with the screen, and each drag\'s target, places and times', async () => {
    const { page, touch } = await open({ setup: allowClipboard })
    const traced = await traceAll(page, touch, () => [{ x: 1, y: 0 }, { x: 0, y: 1 }])
    await button(page, 'Copy results').tap()
    await settleTo(() => said(page), 'Copied.')
    const text = await results(page).inputValue()
    if (!inWebKit('clipboard-read').skip) assert.equal(await readClipboard(page), text)
    const { screen, drags } = JSON.parse(text)
    assert.deepEqual(screen, await page.evaluate(() => ({ size: [window.screen.width, window.screen.height], page: [innerWidth, innerHeight], pixelRatio: devicePixelRatio })))
    assert.equal(drags.length, TARGETS)
    drags.forEach(({ cell, target: { at }, touch: places }, i) => {
      // `touch` is in px from the grid's corner and `target` in cells, so the one misses the other by the mm this test sent.
      const missed = (place, [x, y]) => [place[0] - x * cell, place[1] - y * cell].map((px) => Math.round(px / PX_PER_MM * 10) / 10)
      assert.deepEqual([missed(places[0], at[0]), missed(places.at(-1), at.at(-1))], [[1, 0], [0, 1]], `drag ${i + 1}`)
      assert.ok(places.length >= traced[i].length, `drag ${i + 1} holds each place`)
      const times = places.map(([, , ms]) => ms)
      assert.equal(times[0], 0)
      assert.ok(times.at(-1) > 0 && times.every((ms, j) => j === 0 || ms >= times[j - 1]), `drag ${i + 1}: ${times}`)
    })
  })

  it('says so and selects the text where the clipboard refuses', async () => {
    const { page, touch } = await open({
      setup: (context) => context.addInitScript(() => {
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('refused')) } })
      })
    })
    await traceAll(page, touch)
    await button(page, 'Copy results').tap()
    await settleTo(async () => /copy it by hand/.test(await said(page)), true)
    assert.equal(await results(page).evaluate((box) => box.value.slice(box.selectionStart, box.selectionEnd) === box.value && document.activeElement === box), true)
  })

  it('asks again after a second finger, a touchcancel, a tap or a drag of under half a cell', async () => {
    const { page, touch } = await open()
    const { at: [start, next] } = await target(page)
    const towards = (part) => ({ x: start.x + (next.x - start.x) * part, y: start.y + (next.y - start.y) * part })
    const cut = /cut off/
    const short = /too short/
    const isAsked = async (words) => {
      await settleTo(async () => words.test(await said(page)), true, `says ${words}`)
      assert.equal(await count(page), `1 of ${TARGETS}`)
      assert.equal(await page.locator('.ft-trail').getAttribute('points'), '', 'nothing of it is left drawn')
      // A whole target clears the words, and Again brings the first back.
      await trace(page, touch)
      await isAt(page, 2)
      assert.doesNotMatch(await said(page), words)
      await button(page, 'Again').tap()
      await isAt(page, 1)
    }
    await touch('touchStart', start)
    await touch('touchMove', next)
    await touch('touchStart', next, { x: 40, y: start.y })
    await touch('touchEnd')
    await isAsked(cut)

    await touch('touchStart', start)
    await touch('touchMove', next)
    await touch('touchCancel')
    await isAsked(cut)

    await touch('touchStart', start)
    await touch('touchEnd')
    await isAsked(short)

    // This target's first segment is three cells long.
    await touch('touchStart', start)
    await touch('touchMove', towards(0.4 / 3))
    await touch('touchEnd')
    await isAsked(short)

    await touch('touchStart', start)
    await touch('touchMove', towards(0.6 / 3))
    await touch('touchEnd')
    await isAt(page, 2)
  })

  it('draws the finger\'s own way and nothing else while it traces', async () => {
    const { page, touch } = await open()
    const { at: [start, next] } = await target(page)
    const wander = [start, { x: start.x + 31, y: start.y + 17 }, { x: start.x + 80, y: start.y - 12 }, next]
    const drawnInPage = () => {
      const line = document.querySelector('.ft-trail')
      return [...line.points].map((point) => point.matrixTransform(line.getScreenCTM())).map(({ x, y }) => [Math.round(x), Math.round(y)])
    }
    await touch('touchStart', wander[0])
    const shapes = await page.locator('.ft-board *').count()
    for (const place of wander.slice(1)) await touch('touchMove', place)
    await settleTo(() => page.evaluate(drawnInPage), wander.map(({ x, y }) => [Math.round(x), Math.round(y)]))
    assert.equal(await page.locator('.ft-board *').count(), shapes)
    await touch('touchEnd')
  })

  it('takes back the last drag alone with Again, on the way and at the end', async () => {
    const { page, touch } = await open()
    assert.equal(await button(page, 'Again').isDisabled(), true)
    const shifted = [{ x: 2, y: 0 }, { x: 2, y: 0 }]
    await trace(page, touch)
    await isAt(page, 2)
    const second = await target(page)
    await trace(page, touch, ...shifted)
    await isAt(page, 3)
    await button(page, 'Again').tap()
    await isAt(page, 2)
    assert.deepEqual(await target(page), second)
    for (let i = 1; i < TARGETS; i++) {
      await isAt(page, i + 1)
      await trace(page, touch, ...(i === TARGETS - 1 ? shifted : []))
    }
    await results(page).waitFor()
    const before = (await copied(page)).drags
    await button(page, 'Again').tap()
    await isAt(page, TARGETS)
    await trace(page, touch)
    await results(page).waitFor()
    const { drags } = await copied(page)
    assert.deepEqual(drags.slice(0, -1), before.slice(0, -1))
    const startOf = ({ touch: [[x]], target: { at }, cell }) => Math.round((x - at[0][0] * cell) / PX_PER_MM * 10) / 10
    assert.deepEqual([startOf(before.at(-1)), startOf(drags.at(-1))], [2, 0])
    assert.equal(startOf(drags[1]), 0)
  })

  it('asks for nothing once loaded and stores nothing', async () => {
    const { page, touch } = await open({ setup: allowClipboard })
    await page.waitForLoadState('networkidle')
    const requests = []
    page.on('request', (request) => requests.push(request.url()))
    await traceAll(page, touch)
    await button(page, 'Copy results').tap()
    await settleTo(() => said(page), 'Copied.')
    assert.deepEqual(requests, [])
    assert.deepEqual(await page.evaluate(async () => ({
      local: localStorage.length, session: sessionStorage.length, cookie: document.cookie, databases: (await indexedDB.databases()).length, workers: (await navigator.serviceWorker?.getRegistrations())?.length ?? 0
    })), { local: 0, session: 0, cookie: '', databases: 0, workers: 0 })
    assert.match(await page.locator('main').innerText(), /[Nn]othing.*(sent|stored)/)
  })
})

describe('the finger test page as deployed', () => {
  const ROOT = fileURLToPath(new URL('..', import.meta.url))
  const SITE = 'https://built.test'
  let folder
  before(() => {
    folder = mkdtempSync(join(tmpdir(), 'penpa-finger-'))
    execFileSync(process.execPath, [join(ROOT, 'live/build-site.mjs'), ROOT, ROOT, join(folder, 'site')])
  })
  after(() => rmSync(folder, { recursive: true, force: true }))

  it('is under /dev/ whole, out of search engines on both sites, and named by no other page', async () => {
    const { page, touch } = await open({
      url: `${SITE}/dev/${PAGE}`,
      served: false,
      setup: (context) => context.route(`${SITE}/**`, (route) => {
        const path = join(folder, 'site', new URL(route.request().url()).pathname)
        return existsSync(path) ? route.fulfill({ path }) : route.fulfill({ status: 404 })
      })
    })
    await trace(page, touch)
    await isAt(page, 2)
    for (const site of ['', 'dev']) {
      const docs = join(folder, 'site', site)
      assert.match(readFileSync(join(docs, PAGE), 'utf8'), /<meta name="robots" content="noindex/, site)
      const naming = readdirSync(docs, { recursive: true })
        .filter((file) => /\.(html|js|css|json)$/.test(file) && !(site === '' && file.startsWith('dev/')))
        .filter((file) => readFileSync(join(docs, file), 'utf8').includes('finger-test'))
      assert.deepEqual(naming.filter((file) => !['ui/finger-test.js', 'ui/finger-test.css'].includes(file)), [PAGE], site)
    }
  })
})
