import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { describe, it } from 'node:test'
import { AKARI_SOLVE, closeSettings, openSettings, openSolvePage, PENPA_ORIGIN, SETTINGS_KEY, showSection, useBrowser, waitForDesk } from './page.mjs'

// The `file` field of a Settings file.
const TAG = 'Penpa (chinstrap45 fork) settings'

const browser = useBrowser()

const open = (storage = {}) => openSolvePage(browser(), AKARI_SOLVE, { served: true, look: 'new', storage })
const isDark = (page) => page.evaluate(() => document.documentElement.classList.contains('wa-dark'))
const isWanted = (page, name) => page.evaluate((n) => window.boardView.isWanted(n), name)
const outline = (page) => page.evaluate(() => engine.getSettings().outline_text)
const storedSettings = async (page) => {
  const { layout, ...rest } = JSON.parse(await page.evaluate((key) => localStorage.getItem(key), SETTINGS_KEY)).settings
  return rest
}
const entries = (page) => page.evaluate(() => Object.fromEntries(Object.entries(localStorage)))
const FILE = { name: 'penpa-settings.json', mimeType: 'application/json' }

async function exportFile (page) {
  await openSettings(page)
  await showSection(page, 'Page')
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export settings', exact: true }).click()])
  const file = { name: download.suggestedFilename(), text: await readFile(await download.path(), 'utf8') }
  await page.keyboard.press('Escape')
  await page.locator('wa-dialog[open]').waitFor({ state: 'detached' })
  return file
}

// Imports `text` through Settings; a good file reloads the page, so the helper waits for the desk again.
async function importFile (page, text, { reloads }) {
  await openSettings(page)
  await showSection(page, 'Page')
  const pick = page.locator('input[type=file][aria-label="Settings file"]')
  const upload = pick.setInputFiles({ ...FILE, buffer: Buffer.from(text) })
  if (!reloads) {
    await upload
    return
  }
  await Promise.all([page.waitForEvent('load'), upload])
  await waitForDesk(page)
}

describe('the Settings file (#845)', () => {
  for (const theme of ['dark', 'light', 'system']) {
    it(`carries a ${theme} theme and the board's options to a fresh browser`, async () => {
      const first = await open()
      await first.page.evaluate((t) => {
        engine.setTheme(t)
        window.boardView.setWanted('coordinates', true)
        window.boardView.setWanted('crop', false)
        engine.setSetting('outline_text', false)
        engine.setSetting('secondcolor', 3)
        engine.setSetting('check_pencil_marks', true)
        engine.setSetting('shortcuts_enabled', false)
      }, theme)
      const file = await exportFile(first.page)
      assert.match(file.name, /^penpa-settings-\d{4}-\d{2}-\d{2}\.json$/)
      // A setting at its default, as "system" is, is left out of the store and so of the file.
      assert.equal(JSON.parse(file.text).settings.theme, theme === 'system' ? undefined : theme)
      const sent = await storedSettings(first.page)
      await first.context.close()

      const second = await open()
      await importFile(second.page, file.text, { reloads: true })
      assert.equal(await second.page.evaluate(() => engine.getThemeChoice()), theme)
      assert.equal(await isDark(second.page), theme === 'dark')
      assert.equal(await isWanted(second.page, 'coordinates'), true)
      assert.equal(await isWanted(second.page, 'crop'), false)
      assert.equal(await outline(second.page), false)
      assert.deepEqual(await second.page.evaluate(() => {
        const { secondcolor, check_pencil_marks: marks, shortcuts_enabled: shortcuts } = engine.getSettings()
        return [secondcolor, marks, shortcuts]
      }), [3, true, false], 'Penpa+\'s settings arrive')
      assert.deepEqual(await storedSettings(second.page), sent, 'every setting arrives as it was')
      assert.deepEqual(second.errors, [])
      await second.context.close()
    })
  }

  it('puts a setting the file lacks back to its default', async () => {
    const empty = await open()
    const bare = JSON.parse((await exportFile(empty.page)).text)
    const text = JSON.stringify(bare)
    await empty.context.close()
    const { context, page } = await open()
    await page.evaluate(() => {
      window.boardView.setWanted('coordinates', true)
      engine.setTheme('dark')
      engine.setSetting('outline_text', false)
      engine.setSetting('secondcolor', 3)
    })
    await importFile(page, text, { reloads: true })
    assert.equal(await page.evaluate(() => engine.getSettings().secondcolor), 2)
    assert.equal(await isWanted(page, 'coordinates'), false)
    assert.equal(await isDark(page), false)
    assert.equal(await outline(page), true)
    await context.close()
  })

  it('takes the outline setting of a file saved before it was in the store', async () => {
    const { context, page } = await open()
    await importFile(page, JSON.stringify({ file: TAG, version: 1, settings: {}, outlineText: false }), { reloads: true })
    assert.equal(await outline(page), false)
    await context.close()
  })

  it('leaves the data keys as they are', async () => {
    const DATA = { 'chinstrap-solve-progress-v1:other': 'progress', 'chinstrap-edit-saved-v1:other': 'draft', 'chinstrap.pins:other': '{"nextId":1,"pins":[]}' }
    const { context, page } = await open(DATA)
    const file = await exportFile(page)
    for (const value of Object.values(DATA)) assert.ok(!file.text.includes(value), 'no data in the file')
    await importFile(page, file.text, { reloads: true })
    const saved = await entries(page)
    for (const [key, value] of Object.entries(DATA)) assert.equal(saved[key], value, key)
    await context.close()
  })

  it('exports on the Setter page and imports on the Solve page', async () => {
    const { context, page } = await open()
    await page.goto(`${PENPA_ORIGIN}/edit.html`)
    await waitForDesk(page)
    await page.evaluate(() => engine.setTheme('dark'))
    const file = await exportFile(page)
    await page.goto(`${PENPA_ORIGIN}/solve.html${AKARI_SOLVE}`)
    await waitForDesk(page)
    await page.evaluate(() => engine.setTheme('light'))
    await importFile(page, file.text, { reloads: true })
    assert.equal(await isDark(page), true)
    await context.close()
  })

  const REFUSED = [
    ['from a newer version', JSON.stringify({ file: TAG, version: 99, settings: { theme: 'light' } }), /newer version/],
    ['that is not JSON', '{"version":1,', /not JSON/],
    ['of another shape', '[1]', /not a settings file from this page/],
    ['of the store alone, with no name', JSON.stringify({ version: 1, settings: { theme: 'light' } }), /not a settings file from this page/],
    ['with an outline setting that is not true or false', JSON.stringify({ file: TAG, version: 1, settings: {}, outlineText: 'no' }), /outline setting/],
    ['with no settings', JSON.stringify({ file: TAG, version: 1 }), /this page can read/]
  ]
  for (const [what, text, message] of REFUSED) {
    it(`refuses a file ${what} with a message and changes nothing`, async () => {
      const { context, page, errors } = await open({ [SETTINGS_KEY]: JSON.stringify({ version: 1, settings: { theme: 'dark', welcomeSeen: true } }) })
      const before = await entries(page)
      const cookies = await page.evaluate(() => document.cookie)
      await importFile(page, text, { reloads: false })
      await page.locator('wa-dialog[open] .ui-form-problem[role=alert]', { hasText: message }).waitFor()
      assert.deepEqual(await entries(page), before)
      assert.equal(await page.evaluate(() => document.cookie), cookies)
      assert.equal(await isDark(page), true)
      assert.deepEqual(errors, [])
      await context.close()
    })
  }

  it('refuses an export and an import over settings saved by a newer version, and leaves them (#1004)', async () => {
    const newer = '{"version":2,"settings":{"theme":"dark"}}'
    const { context, page, errors } = await open({ [SETTINGS_KEY]: newer })
    let downloads = 0
    page.on('download', () => downloads++)
    const problem = (hasText) => page.locator('wa-dialog[open] .ui-form-problem[role=alert]', { hasText }).waitFor()
    await openSettings(page)
    await showSection(page, 'Page')
    await page.getByRole('button', { name: 'Export settings', exact: true }).click()
    await problem(/newer version.*then export/)
    await page.locator('input[type=file][aria-label="Settings file"]').setInputFiles({ ...FILE, buffer: Buffer.from(JSON.stringify({ file: TAG, version: 1, settings: {} })) })
    await problem(/newer version.*not replaced/)
    assert.equal(downloads, 0)
    assert.equal((await entries(page))[SETTINGS_KEY], newer)
    assert.deepEqual(errors, [])
    await context.close()
  })

  it('says why, and does not reload, when the storage refuses an Import', async () => {
    const { context, page } = await open()
    await page.evaluate((key) => {
      const setItem = Storage.prototype.setItem
      Storage.prototype.setItem = function (name, value) {
        if (name === key) throw new DOMException('the storage is full', 'QuotaExceededError')
        return setItem.call(this, name, value)
      }
      window.notReloaded = true
    }, SETTINGS_KEY)
    await importFile(page, JSON.stringify({ file: TAG, version: 1, settings: { theme: 'dark' } }), { reloads: false })
    await page.locator('wa-dialog[open] .ui-form-problem[role=alert]', { hasText: 'the storage is full' }).waitFor()
    assert.equal(await page.evaluate(() => window.notReloaded), true)
    await context.close()
  })

  it('drops a refused file\'s message when Settings is opened again', async () => {
    const { context, page } = await open()
    await importFile(page, '{', { reloads: false })
    const problem = page.locator('wa-dialog[open] .ui-form-problem[role=alert]', { hasText: 'not JSON' })
    await problem.waitFor()
    await closeSettings(page)
    await openSettings(page)
    await showSection(page, 'Page')
    assert.equal(await problem.isVisible(), false)
    await context.close()
  })
})
