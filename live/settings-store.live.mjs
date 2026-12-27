import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { moveCard } from './desk-layout.mjs'
import { AKARI_SOLVE, openSolvePage, PENPA_ORIGIN, refuseStorageInPage, SETTINGS_KEY, savedSetting, takePageErrors, useBrowser, waitForDesk } from './page.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const PRESETS = [{ name: 'Mine', tools: [] }]
const LAYOUT = { left: 320, right: 400, board: 500, deskWidth: 1400, byHand: ['left'] }

// Every old settings key, each at a value that is not its default.
const OLD_SETTINGS = {
  'chinstrap-solve-theme-v1': 'dark',
  'chinstrap-solve-tour-v1': 'seen',
  'chinstrap.pinPresets': JSON.stringify(PRESETS),
  'chinstrap.pinPresetStars': JSON.stringify(['saved:Mine']),
  'chinstrap-solve-docked-v1': JSON.stringify(LAYOUT),
  'chinstrap-solve-mouse-closed-v1': '1',
  'chinstrap-solve-recent-closed-v1': '1',
  'chinstrap-solve-rules-text-v1': '18',
  'chinstrap-edit-answer-ticked-v1': JSON.stringify(['kept']),
  'chinstrap-solve-grid-numbers-v1': '1',
  'chinstrap-solve-crop-blank-border-off-v1': '1',
  'chinstrap-solve-number-grid-only-v1': 'all',
  'chinstrap-solve-labels-all-sides-v1': 'off',
  'chinstrap-solve-labels-all-sides-v2': '1',
  'chinstrap-solve-hover-band-v1': 'off',
  'chinstrap-solve-coordinates-bold-v1': '1',
  'chinstrap-solve-coordinates-corner-name-v1': '1',
  'chinstrap-solve-coordinates-letters-v1': '1',
  'chinstrap-solve-coordinates-size-v1': '100',
  'chinstrap-solve-coordinates-size-v2': '14',
  'chinstrap-solve-coordinates-ink-v1': '"#112233"',
  'chinstrap-solve-coordinates-band-v1': '"#445566"',
  'chinstrap-solve-coordinates-highlight-v1': '"#778899"',
  'chinstrap-solve-coordinates-look-migrated-v1': '1',
  'chinstrap-solve-coordinates-size-converted-v1': '1',
  'chinstrap-solve-board-brightness-v1': '84',
  'chinstrap-solve-layout-v1': '{}',
  'chinstrap-solve-pins-width-v1': '300'
}

const MIGRATED = {
  theme: 'dark',
  welcomeSeen: true,
  pinPresets: PRESETS,
  pinPresetStars: ['saved:Mine'],
  closedCards: ['mouse', 'recent'],
  rulesText: 18,
  answerTicked: ['kept'],
  coordinates: true,
  crop: false,
  innerGridOnly: false,
  farLabels: true,
  selectionBand: false,
  coordinatesBold: true,
  cornerName: true,
  letters: true,
  coordinatesSize: 14,
  coordinatesInk: '#112233',
  coordinatesBand: '#445566',
  coordinatesHighlight: '#778899',
  boardBrightness: 84
}

// Data, not settings: of another puzzle than the one opened, so nothing on the page writes them.
const DATA = {
  'chinstrap.pins:other': '{"nextId":1,"pins":[]}',
  'chinstrap.conflict-off:other': '1',
  'chinstrap-solved-v1-other': '1',
  'chinstrap-original-puzzle-ids-v1': '{"a":"b"}',
  'chinstrap-solve-coordinates-pick-v1-other': '{"row":1,"col":1}',
  'chinstrap-solve-coordinates-pick-index-v1': '["other"]',
  'chinstrap-solve-coordinates-range-v1-other': '{"row1":0,"col1":0,"row2":1,"col2":1}',
  'chinstrap-solve-coordinates-range-index-v1': '["other"]',
  'chinstrap-solve-progress-v1:other': 'progress',
  'chinstrap-edit-saved-v1:other': 'draft'
}

const open = (storage) => openSolvePage(browser(), AKARI_SOLVE, { served: true, look: 'new', storage })
const entries = (page) => page.evaluate(() => Object.fromEntries(Object.entries(localStorage)))
const store = async (page) => JSON.parse((await entries(page))[SETTINGS_KEY])
const isDark = (page) => page.evaluate(() => document.documentElement.classList.contains('wa-dark'))
const isWanted = (page, name) => page.evaluate((n) => window.boardView.isWanted(n), name)

describe('the settings store (#826)', () => {
  it('takes every old key into the store once, removes it, and leaves the data keys as they are', async () => {
    const { context, page } = await open({ ...OLD_SETTINGS, ...DATA })
    const saved = await entries(page)
    assert.deepEqual(Object.keys(saved).filter((key) => key in OLD_SETTINGS), [], 'no old key is left')
    for (const [key, value] of Object.entries(DATA)) assert.equal(saved[key], value, key)
    const { version, settings } = await store(page)
    assert.equal(version, 1)
    // The desk saves its layout again as it opens, so only the hand-set side is compared.
    const { layout, ...others } = settings
    assert.equal(layout.left, LAYOUT.left)
    assert.deepEqual(others, MIGRATED)
    assert.equal(await isDark(page), true, 'the theme is on the page')
    assert.equal(await isWanted(page, 'coordinates'), true)
    assert.equal(await page.getByRole('region', { name: 'Mouse' }).isVisible(), false, 'the closed card stays closed')
    await page.reload()
    await waitForDesk(page)
    const { layout: _, ...later } = (await store(page)).settings
    assert.deepEqual(later, MIGRATED, 'a later load reads the store')
    await context.close()
  })

  it('takes a v1-only machine\'s size in percent and its labels on all four sides', async () => {
    const { context, page } = await open({ 'chinstrap-solve-grid-numbers-v1': '1', 'chinstrap-solve-coordinates-size-v1': '80' })
    assert.equal(await savedSetting(page, 'coordinatesSize'), 15, '80% of 19px')
    assert.equal(await savedSetting(page, 'farLabels'), true)
    await context.close()
  })

  it('keeps the labels on two sides for a v1-only machine that had turned the far ones off', async () => {
    const { context, page } = await open({ 'chinstrap-solve-grid-numbers-v1': '1', 'chinstrap-solve-labels-all-sides-v1': 'off' })
    assert.equal(await savedSetting(page, 'farLabels'), null)
    assert.equal(await savedSetting(page, 'coordinatesSize'), 19, 'the old look')
    await context.close()
  })

  it('starts a fresh browser at the defaults', async () => {
    const { context, page } = await open({})
    const { layout, ...others } = (await store(page)).settings
    assert.deepEqual(others, { welcomeSeen: true })
    assert.equal(await isDark(page), false)
    assert.equal(await isWanted(page, 'coordinates'), false)
    assert.equal(await isWanted(page, 'crop'), true)
    await context.close()
  })

  for (const [what, raw] of [['text that does not parse', '{"version":1,'], ['another shape', '[1]'], ['no settings object', '{"version":1}']]) {
    it(`opens a store holding ${what} at the defaults, and replaces it with one it reads`, async () => {
      const { context, page, errors } = await open({ [SETTINGS_KEY]: raw })
      assert.equal(await isDark(page), false)
      assert.equal(await isWanted(page, 'coordinates'), false)
      await page.evaluate(() => engine.setTheme('dark'))
      assert.equal((await store(page)).settings.theme, 'dark')
      assert.deepEqual(errors, [])
      await context.close()
    })
  }

  it('leaves a store from a newer version, and a Penpa+ cookie, as they are on both pages (#1004)', async () => {
    const newer = '{"version":2,"settings":{"theme":"dark"}}'
    const { context, page, errors } = await openSolvePage(browser(), AKARI_SOLVE, {
      served: true, look: 'new', storage: { [SETTINGS_KEY]: newer, 'chinstrap-solve-theme-v1': 'dark' }, cookies: [{ name: 'secondcolor', value: '3', url: PENPA_ORIGIN }]
    })
    const warnings = []
    page.on('console', (message) => { if (message.type() === 'warning' && message.text().startsWith(SETTINGS_KEY)) warnings.push(message.text()) })
    for (const address of [`${PENPA_ORIGIN}/solve.html${AKARI_SOLVE}`, `${PENPA_ORIGIN}/edit.html`]) {
      warnings.length = 0
      await page.goto('about:blank')
      await page.goto(address)
      await waitForDesk(page)
      await page.waitForFunction(() => !document.querySelector('.ui-welcome'))
      assert.equal(await isDark(page), false, `${address}: the defaults`)
      await page.evaluate(() => { engine.setTheme('dark'); engine.setSetting('secondcolor', 3) })
      await moveCard(page, 'Pinned', 'above', 'Mouse')
      assert.equal(await isDark(page), true, `${address}: the choice holds on the page`)
      assert.notEqual(await savedSetting(page, 'layout'), null, `${address}: the moved card is held`)
      assert.equal((await entries(page))[SETTINGS_KEY], newer, address)
      assert.equal((await entries(page))['chinstrap-solve-theme-v1'], 'dark', `${address}: the old key is left`)
      assert.equal(warnings.length, 1, `${address}: ${warnings.join('\n')}`)
    }
    assert.deepEqual((await context.cookies()).map(({ name, value }) => [name, value]), [['secondcolor', '3']])
    assert.deepEqual(errors, [])
    await context.close()
  })

  it('keeps each choice when two tabs set settings in turn', async () => {
    const { context, page: first } = await open({})
    const second = await context.newPage()
    await second.goto(first.url())
    await waitForDesk(second)
    await first.evaluate(() => engine.setTheme('dark'))
    // Chromium hands one tab's localStorage write to the other a moment later, so each tab sets only once it reads the last change.
    await settleTo(() => savedSetting(second, 'theme'), 'dark', 'the second tab reads the theme')
    await second.evaluate(() => window.boardView.setWanted('coordinates', true))
    await settleTo(() => savedSetting(first, 'coordinates'), true, 'the first tab reads the coordinates')
    await first.evaluate(() => window.boardView.setWanted('crop', false))
    const { theme, coordinates, crop } = (await store(first)).settings
    assert.deepEqual({ theme, coordinates, crop }, { theme: 'dark', coordinates: true, crop: false })
    await context.close()
  })

  const REFUSALS = [
    ['the storage is full on the first', 'reload'],
    // The desk's next, smaller write makes the store without the old settings.
    ['the storage refuses only the first write', 'once']
  ]
  for (const [when, until] of REFUSALS) {
    it(`carries the old settings over on the next visit when ${when}`, async () => {
      const { context, page } = await openSolvePage(browser(), AKARI_SOLVE, {
        served: true,
        look: 'new',
        storage: { 'chinstrap.pinPresets': JSON.stringify(PRESETS) },
        setup: (context) => context.addInitScript(refuseStorageInPage, { prefix: SETTINGS_KEY, until })
      })
      const errors = takePageErrors()
      assert.ok(errors.length > 0 && errors.every((error) => error.includes('the storage is full')), `the first visit was refused: ${errors}`)
      await page.reload()
      await waitForDesk(page)
      assert.deepEqual(await savedSetting(page, 'pinPresets'), PRESETS)
      await context.close()
    })
  }

  it('lets a value the store already holds win over an old key left behind, and takes the rest', async () => {
    const { context, page } = await open({
      [SETTINGS_KEY]: '{"version":1,"settings":{"theme":"light"}}',
      'chinstrap-solve-theme-v1': 'dark',
      'chinstrap.pinPresets': JSON.stringify(PRESETS)
    })
    const { theme, pinPresets } = (await store(page)).settings
    assert.deepEqual({ theme, pinPresets }, { theme: 'light', pinPresets: PRESETS })
    assert.deepEqual(Object.keys(await entries(page)).filter((key) => key in OLD_SETTINGS), [])
    await context.close()
  })

  it('is one store for the Solve page and the Setter page', async () => {
    const { context, page } = await open({})
    await page.goto(`${PENPA_ORIGIN}/edit.html`)
    await waitForDesk(page)
    await page.evaluate(() => { engine.setTheme('dark'); window.boardView.setWanted('coordinates', true) })
    await page.reload()
    await waitForDesk(page)
    assert.equal(await isDark(page), true)
    assert.equal(await isWanted(page, 'coordinates'), true)
    await page.goto(`${PENPA_ORIGIN}/solve.html${AKARI_SOLVE}`)
    await waitForDesk(page)
    assert.equal(await isDark(page), true)
    assert.equal(await isWanted(page, 'coordinates'), true)
    await context.close()
  })
})
