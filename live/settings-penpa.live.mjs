import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { NO_M_LINK } from './setter-page.mjs'
import { AKARI_SOLVE, DESK_SIZE, openPenpa, openSolvePage, SETTINGS_KEY, settingsEntry, PENPA_ORIGIN, useBrowser, waitForDesk, waitForSettingsLoaded } from './page.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const cookie = (name, value) => ({ name, value, url: `${PENPA_ORIGIN}/`, expires: Math.floor(Date.now() / 1000) + 3600 })
// Each setting Penpa+ kept in a cookie, at a value that is not the default, as its cookie held it and as the store holds it.
const KEPT = {
  auto_save_history: ['true', true],
  check_pencil_marks: ['true', true],
  conflict_detection: ['3', 3],
  custom_colors_on: ['true', true],
  ignore_line_style: ['true', true],
  local_storage: ['false', false],
  mousemiddle_button: ['2', 2],
  reload_button: ['true', true],
  secondcolor: ['3', 3],
  starbattle_dots: ['2', 2],
  sudoku_centre_size: ['2', 2],
  sudoku_normal_size: ['2', 2],
  gridtype: ['hex', 'hex'],
  displaysize: ['50', 50],
  tab_settings: ['["Surface"]', ['Surface']],
  shortcuts_enabled: ['0', false]
}
const OLD_COOKIES = [
  ...Object.entries(KEPT).map(([name, [held]]) => cookie(name, held)),
  cookie('chinstrap_outline_text', '0')
]
const KEPT_STORED = { ...Object.fromEntries(Object.entries(KEPT).map(([name, [, value]]) => [name, value])), outline_text: false }

const stored = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)).settings, SETTINGS_KEY)
const picked = (settings, names) => Object.fromEntries(names.map((name) => [name, settings[name]]))
const cookieNames = async (context) => (await context.cookies()).map(({ name }) => name).sort()
const open = (options = {}) => openSolvePage(browser(), AKARI_SOLVE, { served: true, look: 'new', ...options })
const settingsOf = (page) => page.evaluate(() => engine.getSettings())

describe('a browser with Penpa+ settings in cookies', () => {
  it('has them in the store and on the page, and the cookies are gone', async () => {
    const { context, page } = await open({ cookies: [...OLD_COOKIES, cookie('color_theme', '2')] })
    assert.deepEqual(picked(await stored(page), Object.keys(KEPT_STORED)), KEPT_STORED)
    assert.deepEqual(await cookieNames(context), ['color_theme'], 'Penpa+\'s theme cookie is not ours to move')
    const shown = await settingsOf(page)
    const listed = Object.keys(KEPT_STORED).filter((name) => name in shown)
    assert.ok(listed.length > 10, 'the engine lists the settings the check compares')
    assert.deepEqual(picked(shown, listed), picked(KEPT_STORED, listed))
    assert.equal(await page.evaluate(() => UserSettings.shortcuts_enabled), false)
    await context.close()
  })

  it('loads a store that holds names no setting has any more', async () => {
    const old = { app_language: 'JP', shorten_links: true, quick_panel_button: false, responsive_mode: 2, timerbar_status: 2, warn_long_links: false, resize_whitespace: true }
    const { context, page } = await open({ storage: Object.fromEntries([settingsEntry({ ...old, secondcolor: 4 })]) })
    assert.equal((await settingsOf(page)).secondcolor, 4)
    assert.deepEqual(await page.evaluate(() => [UserSettings.app_language, UserSettings.shorten_links, PenpaText.get('close')]), [undefined, undefined, 'Close'])
    await page.evaluate(() => engine.setSetting('starbattle_dots', 2))
    assert.deepEqual(picked(await stored(page), ['secondcolor', 'starbattle_dots']), { secondcolor: 4, starbattle_dots: 2 })
    await context.close()
  })

  it('keeps the store\'s value over a cookie\'s', async () => {
    const { context, page } = await open({ cookies: [cookie('secondcolor', '3'), cookie('starbattle_dots', '3')], storage: Object.fromEntries([settingsEntry({ secondcolor: 4 })]) })
    assert.deepEqual(picked(await settingsOf(page), ['secondcolor', 'starbattle_dots']), { secondcolor: 4, starbattle_dots: 3 })
    await context.close()
  })

  it('says so and takes the rest when the Tab set cookie is not JSON', async () => {
    const warnings = []
    const { context, page } = await open({
      cookies: [cookie('tab_settings', '[Surface'), cookie('secondcolor', '3')],
      setup: (c) => c.on('console', (message) => { if (message.type() === 'warning') warnings.push(message.text()) })
    })
    assert.equal((await settingsOf(page)).secondcolor, 3)
    assert.equal((await stored(page)).tab_settings?.length ?? 0, 0)
    assert.ok(warnings.some((text) => text.includes('tab_settings')), `a warning names the cookie: ${warnings}`)
    await context.close()
  })
})

describe('a new board', () => {
  it('has the saved grid type, cell size and Tab set', async () => {
    const storage = Object.fromEntries([settingsEntry({ gridtype: 'hex', displaysize: 50, tab_settings: ['Surface'] })])
    const storageState = { cookies: [], origins: [{ origin: PENPA_ORIGIN, localStorage: Object.entries(storage).map(([name, value]) => ({ name, value })) }] }
    const { context, page } = await openPenpa(browser(), '', { served: true, contextOptions: { ...DESK_SIZE, storageState } })
    await waitForSettingsLoaded(page)
    assert.deepEqual(await page.evaluate(() => [UserSettings.gridtype, UserSettings.displaysize, UserSettings.tab_settings]), ['hex', 50, ['Surface']])
    await context.close()
  })
})

describe('a link in Penpa+\'s first format', () => {
  it('has the saved outline and shortcuts choices, and keeps a new choice', async () => {
    const storage = Object.fromEntries([settingsEntry({ outline_text: false, shortcuts_enabled: false })])
    const { context, page } = await openSolvePage(browser(), NO_M_LINK, { served: true, look: 'new', storage, edit: true, solve: false })
    assert.deepEqual(picked(await settingsOf(page), ['outline_text', 'shortcuts_enabled']), { outline_text: false, shortcuts_enabled: false })
    await page.evaluate(() => engine.setSetting('secondcolor', 3))
    assert.equal((await stored(page)).secondcolor, 3)
    await context.close()
  })
})

describe('engine.setSetting', () => {
  const CHANGED = {
    sudoku_centre_size: 2,
    sudoku_normal_size: 2,
    outline_text: false,
    secondcolor: 3,
    custom_colors_on: true,
    conflict_detection: 3,
    check_pencil_marks: true,
    ignore_line_style: true,
    starbattle_dots: 2,
    local_storage: false,
    auto_save_history: true,
    reload_button: true,
    shortcuts_enabled: false
  }

  it('writes the store and no cookie, and the choice is there after a reload', async () => {
    const { context, page } = await open()
    await page.evaluate((changed) => Object.entries(changed).forEach(([name, value]) => engine.setSetting(name, value)), CHANGED)
    assert.deepEqual(picked(await stored(page), Object.keys(CHANGED)), CHANGED)
    assert.deepEqual(await context.cookies(), [])
    // A new tab: Reload protection, now on, would hold a reload back.
    const next = await context.newPage()
    await next.goto(page.url())
    await waitForDesk(next)
    assert.deepEqual(picked(await settingsOf(next), Object.keys(CHANGED)), CHANGED)
    await context.close()
  })

  it('saves no shortcuts value the solver did not choose', async () => {
    const { context, page } = await open()
    // As Penpa+ does for an alphabet puzzle.
    await page.evaluate(() => {
      UserSettings.shortcuts_enabled = false
      engine.setSetting('secondcolor', 3)
    })
    assert.equal('shortcuts_enabled' in await stored(page), false)
    await context.close()
  })

  it('leaves the choices another open tab made', async () => {
    const { context, page } = await open()
    const other = await context.newPage()
    await other.goto(page.url())
    await waitForDesk(other)
    await other.evaluate(() => {
      engine.setSetting('conflict_detection', 3)
      engine.setSetting('outline_text', false)
    })
    // Firefox shows one tab another's write a moment later.
    await settleTo(async () => picked(await stored(page), ['conflict_detection', 'outline_text']), { conflict_detection: 3, outline_text: false })
    await page.evaluate(() => engine.setSetting('secondcolor', 3))
    assert.deepEqual(picked(await stored(page), ['conflict_detection', 'outline_text', 'secondcolor']), { conflict_detection: 3, outline_text: false, secondcolor: 3 })
    await context.close()
  })

  it('keeps no "off for this puzzle" conflict detection among the settings', async () => {
    const { context, page } = await open()
    await page.evaluate(() => {
      engine.setSetting('conflict_detection', 3)
      engine.setSetting('conflict_detection', 2)
      engine.setSetting('secondcolor', 3)
    })
    assert.equal('conflict_detection' in await stored(page), false)
    await context.close()
  })
})

const restarted = async (context, query) => {
  const storageState = await context.storageState()
  await context.close()
  return openPenpa(browser(), query, { served: true, contextOptions: { ...DESK_SIZE, storageState } })
}

// Penpa+'s own page, which only the tests open: the store is its storage too.
describe('a setting Penpa+\'s own controls change', () => {
  it('reads back after the browser restarts', async () => {
    const first = await openPenpa(browser(), '', { served: true })
    await waitForSettingsLoaded(first.page)
    await first.page.evaluate(() => {
      UserSettings.secondcolor = 3
      UserSettings.ignore_line_style = true
    })
    const second = await restarted(first.context, '')
    await waitForSettingsLoaded(second.page)
    assert.deepEqual(await second.page.evaluate(() => [UserSettings.secondcolor, UserSettings.ignore_line_style]), [3, true])
    await second.context.close()
  })
})

describe('conflict detection', () => {
  const ON = 1
  const OFF_THIS_PUZZLE = 2
  const OFF_ALL_PUZZLES = 3
  // Read once Penpa+ has loaded its settings, so the default is not read before a saved value lands.
  const readConflictDetection = async (page) => {
    await waitForSettingsLoaded(page)
    return page.evaluate(() => UserSettings.conflict_detection)
  }
  // Setting another setting afterwards makes Penpa+ save every setting, conflict_detection included.
  const setThenSaveOthers = (page, value) => page.evaluate((v) => {
    UserSettings.conflict_detection = v
    UserSettings.ignore_line_style = true
  }, value)
  it('"off for this puzzle" is on in another puzzle after the browser restarts', async () => {
    const first = await openPenpa(browser(), '', { served: true })
    await setThenSaveOthers(first.page, OFF_THIS_PUZZLE)
    const second = await restarted(first.context, AKARI_SOLVE)
    assert.equal(await readConflictDetection(second.page), ON)
    await second.context.close()
  })

  it('"off for this puzzle" is on in another puzzle opened in a new tab of the same browser', async () => {
    const { context, page } = await openPenpa(browser(), '', { served: true })
    await setThenSaveOthers(page, OFF_THIS_PUZZLE)
    const next = await context.newPage()
    await next.goto(page.url().split(/[?#]/)[0] + AKARI_SOLVE)
    assert.equal(await readConflictDetection(next), ON)
    await context.close()
  })

  it('"off for this puzzle" is on again when another puzzle loads in the same page', async () => {
    const { context, page } = await openPenpa(browser(), '', { served: true })
    await setThenSaveOthers(page, OFF_THIS_PUZZLE)
    await page.evaluate((q) => import_url(location.origin + '/' + q), AKARI_SOLVE)
    await settleTo(() => page.evaluate(() => pu.mmode), 'solve', 'the second puzzle loaded')
    assert.equal(await readConflictDetection(page), ON)
    await context.close()
  })

  it('"off for this puzzle" is on again after New Grid in the same page', async () => {
    const { context, page } = await openPenpa(browser(), '', { served: true })
    await setThenSaveOthers(page, OFF_THIS_PUZZLE)
    await page.evaluate(() => create_newboard())
    assert.equal(await readConflictDetection(page), ON)
    await context.close()
  })

  it('"off for every puzzle" survives a restart', async () => {
    const first = await openPenpa(browser(), '', { served: true })
    await setThenSaveOthers(first.page, OFF_ALL_PUZZLES)
    const second = await restarted(first.context, '')
    assert.equal(await readConflictDetection(second.page), OFF_ALL_PUZZLES)
    await second.context.close()
  })
})
