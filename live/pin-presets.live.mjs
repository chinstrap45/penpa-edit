// Pin presets of `solve.html`: the Pinned card's "Pin presets" combobox loads a built-in set (for one genre, or the genres
// its name lists, filed by genre group) or one the solver saved, replacing the puzzle's pins. Typing filters the list; a star files a preset under Favourites;
// a saved set can be deleted, with an undo; a load, a same-name save and an unpin can be undone. Saved sets and stars are kept in localStorage and offered on every puzzle. The UI is
// found by role and accessible name; the pins are read by walking them with Tab and by `engine.getTool()`.
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { addContrastHelpers, allTabs, animationsDone, computedColour, currentTool, newBoardSolveLink, openSolvePage, setTheme, useBrowser, waitForDesk, WCAG_AA_TEXT, savedSetting, saveSetting, setTool } from './page.mjs'
import { choosePreset, closed, nameField, openList, pinnedCard, presetField, presetList, saveButton, pinChips, savePreset, toolKeyOf, readPresets, modeCard, chipColours, undoLine, toolNamed, PIN_TAB_SET, withPinnedPage, pinLabels, pinChipTexts } from './pin-card.mjs'
import { settleTo, settle } from './settle.mjs'

const browser = useBrowser()
const linkHash = () => newBoardSolveLink(browser(), PIN_TAB_SET)
const inPinnedPage = (body) => withPinnedPage(browser, body)

const BROAD_TAB_SET = ['Sudoku Normal', 'Line Normal', 'Wall', 'Number Normal', 'Surface']

const link = (tabSet) => newBoardSolveLink(browser(), tabSet)
const openSolve = (hash) => openSolvePage(browser(), hash)

const offered = (page) => presetList(page).getByRole('option').allInnerTexts()
const groupTitles = (page) => presetList(page).getByRole('group').evaluateAll((groups) => groups.map((g) => g.getAttribute('aria-label')))
const optionsOfGroup = (page, title) => presetList(page).getByRole('group', { name: title }).getByRole('option').allInnerTexts()
const hasFavourites = (page) => groupTitles(page).then((titles) => titles.includes('Favourites'))
const star = (page, name) => presetList(page).getByRole('button', { name: `Favourite ${name}`, exact: true })

async function tabToNextTool (page) {
  const before = toolKeyOf(await currentTool(page))
  await page.keyboard.press('Tab')
  await settleTo(async () => toolKeyOf(await currentTool(page)) !== before, true)
  return toolKeyOf(await currentTool(page))
}

async function walkPins (page, count) {
  const keys = []
  await pinnedCard(page).getByRole('button', { name: /^Z/ }).click()
  keys.push(toolKeyOf(await currentTool(page)))
  for (let i = 1; i < count; i++) {
    keys.push(await tabToNextTool(page))
  }
  return keys
}

const seedSavedPresets = async (page, presets) => {
  await saveSetting(page, 'pinPresets', presets)
  await page.reload()
  await waitForDesk(page)
}

const chipCount = (page) => pinChips(page).getByRole('button', { name: /^Unpin / }).count()

// A pick hands the keyboard back to the puzzle: focus is off the Pinned card, the preset's pins are loaded, and Tab lands on
// one of them without the focus returning to the card.
const focusInPinnedCard = (page) => page.evaluate(() => document.activeElement?.closest('.ui-card-pins') !== null)
const assertTabCyclesPins = async (page, keys) => {
  await settleTo(() => focusInPinnedCard(page), false, 'focus left the Pinned card')
  await settleTo(() => chipCount(page), keys.length)
  assert.equal(keys.includes(await tabToNextTool(page)), true, `Tab lands on one of ${keys}`)
  assert.equal(await focusInPinnedCard(page), false, 'focus is still off the Pinned card after Tab')
}

// The tools a setter draws Sudoku clues with; other genres may pin some of them to solve.
const CLUE_TOOLS = [
  'special/thermo', 'special/arrows', 'cage/1', 'symbol/circle_SS', 'symbol/circle_L', 'symbol/square_L', 'symbol/circle_M',
  'symbol/arrow_eight', 'symbol/sudokuetc', 'number/1', 'number/5'
]

// Chris's list of 2026-12-02 (#613), in the order the preset list shows it.
const SUDOKU = 'Sudoku, Kakuro, Skyscrapers'
const SUDOKU_LINES = 'Sudoku with lines and marks'
const PATHS = 'Masyu, Anglers, Hotaru beam, Pencils, Paths with walls'
const SHADING = 'Nurikabe, Heyawake, LITS, Tapa, Kurotto, Statue park, Nonogram'
const SUDOKU_TOOLS = ['sudoku/1', 'sudoku/2', 'sudoku/3', 'surface/']
const BUILT_IN_ROWS = [
  ['Number placement', SUDOKU, SUDOKU_TOOLS],
  ['Number placement', SUDOKU_LINES, [...SUDOKU_TOOLS, 'combi/linex']],
  ['Loops and paths', PATHS, ['combi/linex', 'surface/']],
  ['Loops and paths', 'Slitherlink', ['combi/edgexoi']],
  ['Loops and paths', 'Yajilin', ['combi/yajilin']],
  ['Loops and paths', 'Hashi', ['combi/hashi']],
  ['Shading', SHADING, ['combi/blpo', 'surface/']],
  ['Shading', 'Yin-Yang', ['combi/blwh', 'surface/']],
  ['Regions', 'Fillomino, Pentominous', ['number/1', 'number/7', 'combi/edgex', 'surface/']],
  ['Objects and placement', 'Star battle', ['combi/star', 'surface/']],
  ['Objects and placement', 'Tents', ['combi/tents', 'surface/']],
  ['Objects and placement', 'Battleships', ['combi/battleship', 'surface/']],
  ['Objects and placement', 'Akari', ['combi/akari', 'surface/']],
  ['Objects and placement', 'Minesweeper', ['combi/mines', 'surface/']]
]

// A tool, and the tools that store all it stores (the table in research/pin-presets-audit-2026-12.md). Surface is not here:
// it has colours no other tool places.
const COVERED_BY = {
  'line/1': ['combi/linex', 'combi/linedir', 'combi/yajilin', 'combi/lineox', 'combi/hashi'],
  'line/4': ['combi/linex', 'combi/linedir', 'combi/yajilin'],
  'combi/linex': ['combi/linedir', 'combi/yajilin'],
  'lineE/1': ['combi/edgex', 'combi/edgexoi'],
  'lineE/4': ['combi/edgex', 'combi/edgexoi'],
  'combi/edgex': ['combi/edgexoi'],
  'number/1': ['sudoku/1']
}

describe('the built-in presets', () => {
  let opened
  before(async () => {
    opened = await openSolve(await link(await allTabs(browser())))
    // Every tab seeds a pin each, which would crowd the Pinned card's field under the Recent card.
    await opened.page.evaluate(() => window.pinList.list.replace([]))
  })
  after(async () => { await opened?.context.close() })

  it('are the 14 rows, in order, under the five genre groups', async () => {
    const { page } = opened
    const rows = (await readPresets(page)).map(({ group, name, tools }) => [group, name, tools])
    await openList(page)
    const titles = await groupTitles(page)
    await page.keyboard.press('Escape')
    assert.deepEqual(rows, BUILT_IN_ROWS)
    assert.deepEqual(titles, ['This puzzle', 'Number placement', 'Loops and paths', 'Shading', 'Regions', 'Objects and placement'])
  })

  it('hold no two equal sets, and no tool another tool in its set covers', async () => {
    const presets = await readPresets(opened.page)
    const sets = presets.map(({ tools }) => [...tools].sort().join())
    assert.deepEqual(presets.filter((_, i) => sets.indexOf(sets[i]) !== i).map((p) => p.name), [], 'sets equal to an earlier one')
    const covered = presets.flatMap(({ name, tools }) => tools.flatMap((key) =>
      (COVERED_BY[key] ?? []).filter((other) => tools.includes(other)).map((other) => `${name}: ${key} is covered by ${other}`)))
    assert.deepEqual(covered, [])
  })

  it('pin no Sudoku clue-drawing tool, and every Sudoku preset pins the three entry modes first', async () => {
    const { page } = opened
    const presets = await readPresets(page)
    for (const { name, tools } of presets) {
      if (tools.includes('sudoku/1')) {
        assert.deepEqual(tools.slice(0, 3), ['sudoku/1', 'sudoku/2', 'sudoku/3'], `${name} starts with the entry modes`)
        assert.deepEqual(tools.filter((key) => CLUE_TOOLS.includes(key)), [], `${name} pins a clue tool`)
      }
    }
  })

  it('each load every tool it names, in order, on a square grid with every tab', async () => {
    const { page } = opened
    const presets = await readPresets(page)
    const listed = await page.evaluate(() => engine.listTools().map((t) => `${t.mode}/${t.submode ?? ''}`))
    for (const { name, tools } of presets) {
      for (const key of tools) {
        assert.equal(listed.includes(key), true, `${name}: ${key} is a listed tool`)
      }
      await choosePreset(page, name)
      await settleTo(() => chipCount(page), tools.length, `${name}: one pin per tool`)
      assert.deepEqual(await walkPins(page, tools.length), tools, `${name}: the pins are its tools`)
    }
  })
})

describe('loading a built-in preset', () => {
  let opened
  before(async () => { opened = await openSolve(await link(BROAD_TAB_SET)) })
  after(async () => { await opened?.context.close() })

  it('replaces the pins with its set', async () => {
    const { page } = opened
    await settleTo(() => chipCount(page), 5)
    await choosePreset(page, SUDOKU)
    await settleTo(() => chipCount(page), 4)
    assert.deepEqual(await walkPins(page, 4), ['sudoku/1', 'sudoku/2', 'sudoku/3', 'surface/'])
  })
})

describe('typing in the preset field', () => {
  let opened
  before(async () => { opened = await openSolve(await link(BROAD_TAB_SET)) })
  after(async () => { await opened?.context.close() })

  it('filters the list by name, and by genre group', async () => {
    const { page } = opened
    await presetField(page).fill('masyu')
    assert.deepEqual(await offered(page), [PATHS])
    await presetField(page).fill('loops')
    const loops = await optionsOfGroup(page, 'Loops and paths')
    assert.equal(loops.includes('Slitherlink'), true)
    assert.deepEqual(await groupTitles(page), ['Loops and paths'])
    await presetField(page).fill('zzzz')
    assert.deepEqual(await offered(page), [])
    assert.equal(await presetList(page).getByText('No preset matches.').count(), 1)
    await page.keyboard.press('Escape')
    await closed(page)
  })

  it('keeps a row in the list for each genre its name lists, and Enter loads it', async () => {
    const { page } = opened
    for (const [, name, tools] of BUILT_IN_ROWS.filter(([, name]) => name.includes(', '))) {
      for (const genre of name.split(', ')) {
        // Another load first, so the Loaded line and the pins waited for below can only come from this genre's Enter.
        await choosePreset(page, 'Puzzle defaults')
        await pinnedCard(page).locator('.ui-preset-undo').getByText('Loaded “Puzzle defaults”.').waitFor()
        await presetField(page).click()
        await presetField(page).fill(genre)
        assert.equal((await offered(page)).includes(name), true, `${genre} leaves ${name} in the list`)
        await page.keyboard.press('Enter')
        await closed(page)
        await pinnedCard(page).locator('.ui-preset-undo').getByText(`Loaded “${name}”.`).waitFor()
        await settleTo(() => chipCount(page), tools.length, `${genre}: one pin per tool`)
      }
    }
  })

  it('picks the highlighted preset with Arrow keys and Enter, and hands the keyboard back to the board', async () => {
    const { page } = opened
    await closed(page)
    await presetField(page).click()
    await presetField(page).fill('lines and marks')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await closed(page)
    await assertTabCyclesPins(page, ['sudoku/1', 'sudoku/2', 'sudoku/3', 'surface/', 'combi/linex'])
  })

  it('closes on Escape and loads nothing', async () => {
    const { page } = opened
    const before = await chipCount(page)
    await presetField(page).click()
    await presetField(page).fill('masyu')
    await page.keyboard.press('Escape')
    await closed(page)
    assert.equal(await chipCount(page), before)
  })

  it('offers Puzzle defaults first, found by "default" and "reset", with no star or delete', async () => {
    const { page } = opened
    await openList(page)
    assert.equal((await offered(page))[0].startsWith('Puzzle defaults'), true, 'first entry')
    assert.deepEqual((await groupTitles(page))[0], 'This puzzle')
    assert.equal(await star(page, 'Puzzle defaults').count(), 0, 'no star')
    assert.equal(await presetList(page).getByRole('button', { name: /Delete preset Puzzle defaults/ }).count(), 0, 'no delete')
    for (const word of ['default', 'reset']) {
      await presetField(page).fill(word)
      assert.equal((await offered(page)).some((t) => t.startsWith('Puzzle defaults')), true, `${word} finds it`)
    }
    await presetField(page).fill('')
    await star(page, PATHS).click()
    await presetField(page).fill('default')
    await page.keyboard.press('ArrowDown')
    assert.equal(await presetList(page).locator('[role=option][aria-selected=true]').innerText().then((t) => t.startsWith('Puzzle defaults')), true, 'it is highlighted')
    await page.keyboard.press('Shift+Enter')
    await presetField(page).fill('')
    assert.deepEqual(await optionsOfGroup(page, 'Favourites'), [PATHS], 'Shift+Enter starred nothing, and the stars survive')
    await star(page, PATHS).click()
    await page.keyboard.press('Escape')
    await closed(page)
  })

  it('a partial genre name and Enter load the genre, not Puzzle defaults', async () => {
    const { page } = opened
    await presetField(page).click()
    await presetField(page).fill('pen')
    await page.keyboard.press('Enter')
    await pinnedCard(page).locator('.ui-preset-undo').getByText(`Loaded “${PATHS}”.`).waitFor()
  })

  it('Puzzle defaults replaces the pins and shows the Undo line', async () => {
    const { page } = opened
    const tabSet = await page.evaluate(() => engine.tabSet().map((t) => `${t.mode}/${t.submode ?? ''}`))
    const seeded = tabSet.length
    assert.equal(seeded > 0, true, 'the link seeds pins')
    await choosePreset(page, SUDOKU)
    await choosePreset(page, 'Puzzle defaults')
    await settleTo(() => chipCount(page), seeded)
    assert.deepEqual(await walkPins(page, seeded), tabSet, 'the link\'s own pins, in its order')
    await pinnedCard(page).locator('.ui-preset-undo').getByText('Loaded “Puzzle defaults”.').waitFor()
  })

  it('Shift+Enter with nothing highlighted loads nothing', async () => {
    const { page } = opened
    const before = await chipCount(page)
    await presetField(page).click()
    await presetField(page).fill('masyu')
    await page.keyboard.press('Shift+Enter')
    await presetList(page).waitFor()
    assert.equal(await chipCount(page), before, 'no preset was loaded')
    assert.equal(await star(page, PATHS).getAttribute('aria-pressed'), 'false', 'and none was starred')
    await page.keyboard.press('Escape')
    await closed(page)
  })

  it('picks with the mouse and hands the keyboard back to the board', async () => {
    const { page } = opened
    await choosePreset(page, SUDOKU)
    await assertTabCyclesPins(page, ['sudoku/1', 'sudoku/2', 'sudoku/3', 'surface/'])
  })
})

describe('favourites', () => {
  let opened
  before(async () => { opened = await openSolve(await link(BROAD_TAB_SET)) })
  after(async () => { await opened?.context.close() })

  it('a star files the preset first, under Favourites; it survives a reload; unstarring puts it back', async () => {
    const { page } = opened
    await openList(page)
    assert.equal(await hasFavourites(page), false, 'no favourites yet')
    assert.equal(await star(page, PATHS).getAttribute('aria-pressed'), 'false')
    await star(page, PATHS).click()
    assert.equal(await star(page, PATHS).getAttribute('aria-pressed'), 'true')
    assert.equal((await groupTitles(page))[1], 'Favourites', 'right after the puzzle\'s own entry')
    assert.deepEqual(await optionsOfGroup(page, 'Favourites'), [PATHS])
    assert.equal((await optionsOfGroup(page, 'Loops and paths')).includes(PATHS), false, 'moved out of its genre group')
    await page.keyboard.press('Escape')

    await page.reload()
    await waitForDesk(page)
    await openList(page)
    assert.deepEqual(await optionsOfGroup(page, 'Favourites'), [PATHS])
    await star(page, PATHS).click()
    assert.equal(await hasFavourites(page), false, 'the group goes with its last star')
    assert.equal((await optionsOfGroup(page, 'Loops and paths')).includes(PATHS), true, 'back in its genre group')
    await page.keyboard.press('Escape')
  })

  it('a star on a built-in preset that no longer exists is ignored, with no page error', async () => {
    const { page } = opened
    await saveSetting(page, 'pinPresetStars', ['built-in:Kropki', 'built-in:Masyu', 'built-in:Slitherlink'])
    await page.reload()
    await waitForDesk(page)
    await openList(page)
    assert.deepEqual(await optionsOfGroup(page, 'Favourites'), ['Slitherlink'], 'a renamed row\'s star goes with its old name')
    assert.equal(await presetList(page).getByRole('option', { name: 'Kropki' }).count(), 0)
    await star(page, 'Slitherlink').click()
    assert.deepEqual(await savedSetting(page, 'pinPresetStars'), [], 'the stale star left storage with the next write')
    await page.keyboard.press('Escape')
    await closed(page)
  })

  it('Shift+Enter stars the highlighted preset from the keyboard, and loading one still works from Favourites', async () => {
    const { page } = opened
    await closed(page)
    await presetField(page).click()
    await presetField(page).fill('lines and marks')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Shift+Enter')
    assert.equal(await star(page, SUDOKU_LINES).getAttribute('aria-pressed'), 'true')
    assert.deepEqual(await optionsOfGroup(page, 'Favourites'), [SUDOKU_LINES])
    await page.keyboard.press('Shift+Enter')
    assert.equal(await star(page, SUDOKU_LINES).getAttribute('aria-pressed'), 'false')
    await page.keyboard.press('Shift+Enter')
    await page.keyboard.press('Enter')
    await closed(page)
    await settleTo(() => chipCount(page), 5)
    await openList(page)
    await star(page, SUDOKU_LINES).click()
    await page.keyboard.press('Escape')
  })
})

describe('the compact save flow', () => {
  let opened
  before(async () => { opened = await openSolve(await link(['Line Normal', 'Sudoku Corner', 'Wall'])) })
  after(async () => { await opened?.context.close() })

  const storedNames = async (page) => (await savedSetting(page, 'pinPresets') ?? []).map((p) => p.name)

  // Two rows of chips, each with room for a mode word over its name.
  it('rests with no name field, at most 216 px tall with three pins', async () => {
    const { page } = opened
    await page.setViewportSize({ width: 1366, height: 768 })
    await page.evaluate(() => window.pinList.list.replace([{ mode: 'line', submode: '1' }, { mode: 'sudoku', submode: '2' }, { mode: 'sudoku', submode: '1' }]))
    await settleTo(() => chipCount(page), 3)
    assert.equal(await nameField(page).count(), 0, 'no name field at rest')
    const height = await pinnedCard(page).evaluate((card) => card.getBoundingClientRect().height)
    assert.equal(height <= 216, true, `the Pinned card is ${height} px tall`)
  })

  it('opens a name field from the icon; Escape and Cancel close it storing nothing, Enter and Save store', async () => {
    const { page } = opened
    await saveButton(page).click()
    await nameField(page).fill('Never')
    await page.keyboard.press('Escape')
    assert.equal(await nameField(page).isVisible(), false)
    await saveButton(page).click()
    assert.equal(await nameField(page).inputValue(), '', 'it reopens empty')
    await nameField(page).fill('Never')
    await pinnedCard(page).getByRole('button', { name: 'Cancel', exact: true }).click()
    assert.equal(await nameField(page).isVisible(), false)
    assert.deepEqual(await storedNames(page), [])
    await saveButton(page).click()
    await nameField(page).fill('By enter')
    await page.keyboard.press('Enter')
    assert.equal(await nameField(page).isVisible(), false, 'it closes on save')
    assert.deepEqual(await storedNames(page), ['By enter'])
    await page.evaluate(() => window.pinList.list.replace([{ mode: 'wall', submode: null }]))
    await settleTo(() => chipCount(page), 1)
    await choosePreset(page, 'By enter')
    await settleTo(() => chipCount(page), 3, 'the saved preset loads back')
    assert.deepEqual(await walkPins(page, 3), ['line/1', 'sudoku/2', 'sudoku/1'])
  })

  it('closes on Escape from the Save button too', async () => {
    const { page } = opened
    await saveButton(page).click()
    await nameField(page).fill('Half')
    await pinnedCard(page).getByRole('button', { name: 'Save', exact: true }).focus()
    await page.keyboard.press('Escape')
    assert.equal(await nameField(page).isVisible(), false)
    await settleTo(() => focusInPinnedCard(page), false, 'the focus left the card')
  })
})

describe('the save form', () => {
  let opened
  before(async () => { opened = await openSolve(await link(['Line Normal', 'Sudoku Corner'])) })
  after(async () => { await opened?.context.close() })

  const cardHeight = async (page) => Math.round((await pinnedCard(page).boundingBox()).height * 10) / 10
  const brand = 'oklch(0.55 0.13 255)'
  const confirm = (page) => pinnedCard(page).getByRole('button', { name: 'Save', exact: true })
  const cancel = (page) => pinnedCard(page).getByRole('button', { name: 'Cancel', exact: true })

  it('takes the place of the preset field and its button at the same height, so the card does not grow', async () => {
    const { page } = opened
    const shut = await cardHeight(page)
    const row = await presetField(page).boundingBox()
    await saveButton(page).click()
    await nameField(page).waitFor()
    assert.deepEqual([await presetField(page).isVisible(), await saveButton(page).isVisible()], [false, false])
    const field = await nameField(page).boundingBox()
    assert.ok(Math.abs(field.y + field.height / 2 - (row.y + row.height / 2)) <= 1, `the name field sits where the preset field was: ${JSON.stringify([field, row])}`)
    assert.equal(await cardHeight(page), shut)
    await cancel(page).click()
    await presetField(page).waitFor()
    assert.deepEqual([await nameField(page).isVisible(), await saveButton(page).isVisible(), await cardHeight(page)], [false, true, shut])
    assert.equal(await focusInPinnedCard(page), false, 'the focus left the card')
  })

  // The preset field's text grows with the desk's size, and the row and the form that takes its place grow with it.
  it('holds the preset field, and a name form as tall, on a large desk', async (t) => {
    const large = await openSolvePage(browser(), await link(['Line Normal']), { contextOptions: { viewport: { width: 2400, height: 1350 } } })
    t.after(() => large.context.close())
    const { page } = large
    const heightOf = async (locator) => (await locator.boundingBox()).height
    const row = pinnedCard(page).locator('.ui-preset-row:not([hidden])')
    const field = await heightOf(presetField(page))
    assert.ok(field > 30, `the field is scaled up: ${field}`)
    assert.ok(field <= await heightOf(row) + 0.5, `the field ${field} fits its row ${await heightOf(row)}`)
    await saveButton(page).click()
    await nameField(page).waitFor()
    const named = await heightOf(pinnedCard(page).locator('wa-input.ui-preset-name'))
    assert.ok(Math.abs(named - field) <= 1, `the name field is ${named} tall, the preset field ${field}`)
  })

  it('brings the preset row back on saving', async () => {
    const { page } = opened
    await savePreset(page, 'Row')
    await presetField(page).waitFor()
    assert.deepEqual([await nameField(page).isVisible(), await saveButton(page).isVisible()], [false, true])
  })

  for (const theme of ['light', 'dark']) {
    it(`draws Save as the filled brand button, white on it at 4.5:1 or more, in the ${theme} theme`, async (t) => {
      const { page } = opened
      // Shut whatever the test did, or the next one finds no Save pins button.
      t.after(async () => { if (await nameField(page).isVisible()) await cancel(page).click() })
      await setTheme(page, theme)
      await saveButton(page).click()
      await nameField(page).waitFor()
      // Off the button, whose hover fill is not the one asked for.
      await page.mouse.move(0, 0)
      await animationsDone(page)
      await addContrastHelpers(page)
      const drawn = await confirm(page).evaluate((node) => {
        const { parse, ratio } = window.__helpers()
        const base = node.closest('wa-button')?.shadowRoot.querySelector('[part~="base"]') ?? node
        const { backgroundColor, color } = getComputedStyle(base)
        return { backgroundColor, color, ratio: ratio(parse(color), parse(backgroundColor)) }
      })
      assert.equal(drawn.backgroundColor, await computedColour(page, brand))
      assert.equal(drawn.color, await computedColour(page, 'oklch(1 0 0)'))
      assert.ok(drawn.ratio >= WCAG_AA_TEXT, `${drawn.ratio}:1`)
    })
  }
})

describe('saving a preset', () => {
  let opened
  before(async () => { opened = await openSolve(await link(['Line Normal', 'Sudoku Corner'])) })
  after(async () => { await opened?.context.close() })

  it('is a button that says "Save pins…" in visible text, apart from the load field, and opens a field that says what it is for', async () => {
    const { page } = opened
    // The role finds the button inside the web component, whose text is a slot; the host holds the text the solver reads.
    const host = pinnedCard(page).locator('wa-button.ui-preset-save')
    await settleTo(async () => (await host.innerText()).trim(), 'Save pins…')
    const [button, field] = await Promise.all([saveButton(page).boundingBox(), presetField(page).boundingBox()])
    assert.ok(button.x >= field.x + field.width + 6, `the button starts ${button.x - (field.x + field.width)} px clear of the load field`)
    await saveButton(page).click()
    assert.equal(await nameField(page).getAttribute('placeholder'), 'Name this pin set')
    await page.keyboard.press('Escape')
  })

  it('survives a reload, is listed under Your presets and appears on another puzzle', async () => {
    const { page } = opened
    await savePreset(page, 'My pair')
    await page.reload()
    await waitForDesk(page)
    await page.getByRole('button', { name: 'Unpin Line Normal' }).click()
    await openList(page)
    assert.deepEqual(await optionsOfGroup(page, 'Your presets'), ['My pair'])
    assert.equal((await groupTitles(page)).at(-1), 'Your presets')
    await page.keyboard.press('Escape')
    await choosePreset(page, 'My pair')
    await settleTo(() => chipCount(page), 2)
    assert.deepEqual(await walkPins(page, 2), ['line/1', 'sudoku/2'])

    const other = await link(['Line Normal', 'Sudoku Corner', 'Wall'])
    const base = page.url().split('#')[0]
    await page.goto('about:blank')
    await page.goto(base + other)
    await waitForDesk(page)
    await choosePreset(page, 'My pair')
    await settleTo(() => chipCount(page), 2)
    assert.deepEqual(await walkPins(page, 2), ['line/1', 'sudoku/2'])
  })
})

describe('a saved preset value this page did not write', () => {
  let opened
  before(async () => { opened = await openSolve(await link(['Line Normal'])) })
  after(async () => { await opened?.context.close() })

  const DAMAGED = [['no list', '{"name":'], ['an entry with no tools', [{ name: 'Broken' }]]]
  for (const [what, stored] of DAMAGED) {
    it(`offers no saved preset and says so in the console: ${what}`, async () => {
      const { page } = opened
      const warnings = []
      const onConsole = (m) => { if (m.type() === 'warning') warnings.push(m.text()) }
      page.on('console', onConsole)
      try {
        await saveSetting(page, 'pinPresets', stored)
        await page.reload()
        await waitForDesk(page)
        await openList(page)
        assert.equal(await presetList(page).getByRole('button', { name: /^Delete preset/ }).count(), 0, 'no saved preset is offered')
        await page.keyboard.press('Escape')
        assert.equal(warnings.some((w) => w.includes('setting pinPresets does not hold saved presets')), true, `the console names the setting: ${warnings}`)
      } finally {
        page.off('console', onConsole)
      }
    })
  }
})

describe('deleting a saved preset', () => {
  let opened
  before(async () => {
    opened = await openSolve(await link(['Line Normal']))
    await seedSavedPresets(opened.page, [
      { name: 'First', tools: [{ mode: 'line', submode: '1' }] },
      { name: 'Second', tools: [{ mode: 'line', submode: '1' }] }
    ])
  })
  after(async () => { await opened?.context.close() })

  const deleteButton = (page, name) => presetList(page).getByRole('button', { name: `Delete preset ${name}`, exact: true })

  it('removes it from the list and from storage, and offers undo; built-ins have no delete control', async () => {
    const { page } = opened
    await openList(page)
    assert.equal(await presetList(page).getByRole('button', { name: /^Delete preset/ }).count(), 2, 'one per saved preset, none on a built-in')
    assert.equal(await presetList(page).locator('[role=option][data-tools]').filter({ hasText: new RegExp(`^${PATHS}$`) }).count(), 1)
    await deleteButton(page, 'First').click()
    assert.deepEqual(await optionsOfGroup(page, 'Your presets'), ['Second'])
    assert.equal(await savedSetting(page, 'pinPresets').then((presets) => presets.map((p) => p.name).join()), 'Second')
    await pinnedCard(page).getByRole('button', { name: 'Undo delete of First' }).click()
    assert.deepEqual(await optionsOfGroup(page, 'Your presets'), ['First', 'Second'], 'undo puts it back where it was')
    await deleteButton(page, 'Second').click()
    assert.equal(await savedSetting(page, 'pinPresets').then((presets) => presets.map((p) => p.name).join()), 'First')
    await page.keyboard.press('Escape')
    await closed(page)
  })

  it('stays gone after a reload', async () => {
    const { page } = opened
    await page.reload()
    await waitForDesk(page)
    await openList(page)
    assert.deepEqual(await optionsOfGroup(page, 'Your presets'), ['First'])
    await page.keyboard.press('Escape')
  })

  it('a starred preset that is deleted and brought back is starred again, and a deleted one is not left starred', async () => {
    const { page } = opened
    await openList(page)
    await star(page, 'First').click()
    assert.deepEqual(await optionsOfGroup(page, 'Favourites'), ['First'])
    await deleteButton(page, 'First').click()
    assert.equal(await hasFavourites(page), false)
    assert.deepEqual(await savedSetting(page, 'pinPresetStars'), [], 'the deleted preset is no longer starred in storage')
    await pinnedCard(page).getByRole('button', { name: 'Undo delete of First' }).click()
    assert.deepEqual(await optionsOfGroup(page, 'Favourites'), ['First'])
    await star(page, 'First').click()
    await page.keyboard.press('Escape')
  })
})

describe('a preset naming a tool the link lacks', () => {
  let opened
  before(async () => {
    const hash = await link(['Line Normal'])
    opened = await openSolvePage(browser(), hash, {
      setup: (context) => context.addInitScript(() => {
        localStorage.setItem('chinstrap.pinPresets', JSON.stringify([
          { name: 'Odd set', tools: [{ mode: 'nosuchmode', submode: null }, { mode: 'line', submode: '1' }] }
        ]))
      })
    })
  })
  after(async () => { await opened?.context.close() })

  it('skips that tool and keeps the rest', async () => {
    const { page } = opened
    await choosePreset(page, 'Odd set')
    await settleTo(() => chipCount(page), 1)
    assert.deepEqual(await walkPins(page, 1), ['line/1'])
  })
})

describe('undoing a delete', () => {
  let opened
  before(async () => {
    opened = await openSolve(await link(['Line Normal', 'Sudoku Corner']))
    await seedSavedPresets(opened.page, [{ name: 'A', tools: [{ mode: 'line', submode: '1' }] }])
  })
  after(async () => { await opened?.context.close() })

  it('is no longer offered once a preset of that name is saved, so it cannot replace the newer one', async () => {
    const { page } = opened
    await openList(page)
    await presetList(page).getByRole('button', { name: 'Delete preset A', exact: true }).click()
    await page.keyboard.press('Escape')
    await savePreset(page, 'A')
    assert.equal(await pinnedCard(page).getByRole('button', { name: 'Undo delete of A' }).count(), 0)
    assert.deepEqual((await savedSetting(page, 'pinPresets')).map((p) => p.tools.length), [2])
  })
})

describe('stored favourites this page did not write', () => {
  let opened
  before(async () => {
    opened = await openSolvePage(browser(), await link(['Line Normal']), {
      setup: (context) => context.addInitScript(() => localStorage.setItem('chinstrap.pinPresetStars', '{"a":1}'))
    })
  })
  after(async () => { await opened?.context.close() })

  it('offer no favourite, and the list still opens', async () => {
    const { page } = opened
    await openList(page)
    assert.equal(await hasFavourites(page), false)
    assert.equal((await offered(page)).includes(SUDOKU), true)
    await page.keyboard.press('Escape')
  })
})

describe('preset undo', () => {
  it('Undo after a load brings the earlier pins back', inPinnedPage(async (page) => {
    const earlier = await pinChipTexts(page)
    assert.equal(earlier.length, 3)
    await choosePreset(page, 'Slitherlink')
    assert.notDeepEqual(await settle(() => pinChipTexts(page), earlier), earlier, 'the preset replaced the pins')
    await undoLine(page).getByRole('button', { name: /^Undo/ }).click()
    await settleTo(() => pinChipTexts(page), earlier)
  }))

  it('saving under an existing name offers an Undo that brings the earlier preset back', inPinnedPage(async (page) => {
    await savePreset(page, 'Mine')
    await pinnedCard(page).getByRole('button', { name: 'Unpin Surface' }).click()
    await savePreset(page, 'Mine')
    await undoLine(page).getByText(/Replaced/).waitFor()
    await undoLine(page).getByRole('button', { name: /^Undo/ }).click()
    await choosePreset(page, 'Mine')
    await settleTo(() => pinChipTexts(page), ['Line Normal', 'Sudoku Corner', 'Surface'])
  }))

  it('the Deleted line clears when the list closes', inPinnedPage(async (page) => {
    await savePreset(page, 'Mine')
    await openList(page)
    await presetList(page).getByRole('button', { name: 'Delete preset Mine' }).click()
    await undoLine(page).getByText(/Deleted/).waitFor()
    await page.keyboard.press('Escape')
    await presetList(page).waitFor({ state: 'hidden' })
    await settleTo(() => undoLine(page).textContent(), '')
  }))

  it('Ctrl+Z in the preset field undoes a delete, for a keyboard that cannot reach the Undo button', inPinnedPage(async (page) => {
    await savePreset(page, 'Mine')
    await openList(page)
    await presetField(page).fill('mine your')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Shift+Delete')
    await undoLine(page).getByText(/Deleted/).waitFor()
    await page.keyboard.press('Control+z')
    await undoLine(page).getByText(/Deleted/).waitFor({ state: 'detached' })
    assert.equal(await presetList(page).getByRole('option', { name: 'Mine', exact: true }).count(), 1)
  }))

  it('an Undo line goes away after a few seconds', async (t) => {
    const opened = await openSolvePage(browser(), await linkHash())
    t.after(() => opened.context.close())
    const { page } = opened
    await page.clock.install()
    await choosePreset(page, 'Slitherlink')
    await undoLine(page).getByRole('button', { name: /^Undo/ }).waitFor()
    await page.clock.runFor(60000)
    await settleTo(() => undoLine(page).textContent(), '')
  })
})

describe('unpin undo', () => {
  const unpinLine = (page, name) => undoLine(page).getByText(`Unpinned ${name}.`)
  const undoButton = (page) => undoLine(page).getByRole('button', { name: /^Undo/ })

  it('the chip\'s minus offers an Undo that puts the pin back in its slot, with its key and colour', inPinnedPage(async (page) => {
    const names = await pinLabels(page)
    const colours = await chipColours(page)
    await pinnedCard(page).getByRole('button', { name: `Unpin ${names[1]}` }).click()
    await unpinLine(page, names[1]).waitFor()
    assert.equal((await pinLabels(page)).length, 2)
    await undoButton(page).click()
    await settleTo(() => pinLabels(page), names)
    assert.deepEqual(await chipColours(page), colours)
    assert.deepEqual(await pinChips(page).locator('.ui-chip-num').allInnerTexts(), ['Z', 'X', 'C'])
  }))

  it('Unpin all is one Undo that brings every pin back in order', inPinnedPage(async (page) => {
    const names = await pinLabels(page)
    await pinnedCard(page).getByRole('button', { name: 'Unpin all' }).click()
    await undoLine(page).getByText(/Unpinned all/).waitFor()
    assert.equal((await pinLabels(page)).length, 0)
    await undoButton(page).click()
    await settleTo(() => pinLabels(page), names)
  }))

  it('the Mode card\'s pin button offers the same Undo', inPinnedPage(async (page) => {
    const names = await pinLabels(page)
    await setTool(page, await toolNamed(page, names[0]))
    await modeCard(page).getByRole('button', { name: `Unpin ${names[0]}` }).click()
    await unpinLine(page, names[0]).waitFor()
    await undoButton(page).click()
    await settleTo(() => pinLabels(page), names)
  }))

  it('Undo restores the pin\'s style', inPinnedPage(async (page) => {
    await page.evaluate(() => {
      const [first, second, third] = window.pinList.list.snapshot()
      window.pinList.list.replace([first, { ...second, style: 7 }, third])
    })
    const names = await pinLabels(page)
    const styles = () => page.evaluate(() => window.pinList.list.snapshot().map((p) => p.style))
    const before = await styles()
    assert.equal(before[1], 7)
    await pinnedCard(page).getByRole('button', { name: `Unpin ${names[1]}` }).click()
    await undoButton(page).click()
    await settleTo(styles, before)
  }))

  it('Undo does not pin a tool twice when it was pinned again meanwhile', inPinnedPage(async (page) => {
    const names = await pinLabels(page)
    await pinnedCard(page).getByRole('button', { name: `Unpin ${names[0]}` }).click()
    await unpinLine(page, names[0]).waitFor()
    await setTool(page, await toolNamed(page, names[0]))
    await modeCard(page).getByRole('button', { name: `Pin ${names[0]}`, exact: true }).click()
    await undoButton(page).click()
    const after = await settle(() => pinLabels(page), [...names.slice(1), names[0]])
    assert.equal(after.length, 3)
  }))

  it('a chip drawn before a preset replaced the pins unpins its own tool and Undo restores it', inPinnedPage(async (page) => {
    const names = await pinLabels(page)
    await choosePreset(page, 'Puzzle defaults')
    await undoLine(page).getByText(/Loaded/).waitFor()
    await pinnedCard(page).getByRole('button', { name: `Unpin ${names[0]}` }).click()
    await unpinLine(page, names[0]).waitFor()
    await settleTo(() => pinLabels(page), names.slice(1))
    await undoButton(page).click()
    await settleTo(() => pinLabels(page), names)
  }))

  it('a click on the start of a chip\'s label picks the tool and never unpins', inPinnedPage(async (page) => {
    const main = pinChips(page).nth(2).locator('.ui-chip-main')
    const { height } = await main.boundingBox()
    await main.click({ position: { x: 40, y: height / 2 } })
    assert.equal((await pinChipTexts(page)).length, 3)
    assert.equal(await main.getAttribute('aria-pressed'), 'true')
    assert.equal(await undoLine(page).textContent(), '')
  }))

  it('the minus lies over the chip\'s end in the chip\'s own fill only while the chip is pointed at, and is still a fair target', inPinnedPage(async (page) => {
    const chip = pinChips(page).first()
    const minus = chip.locator('.ui-chip-unpin')
    const lookOf = () => minus.evaluate((node) => ({ opacity: getComputedStyle(node).opacity, fill: getComputedStyle(node).backgroundColor, chipFill: getComputedStyle(node.parentElement).backgroundColor }))
    await page.mouse.move(0, 0)
    assert.equal((await lookOf()).opacity, '0')
    await chip.hover()
    const hovered = await lookOf()
    assert.equal(hovered.opacity, '0.6')
    assert.equal(hovered.fill, hovered.chipFill, 'solid, in the chip\'s own fill')
    assert.notEqual(hovered.fill, 'rgba(0, 0, 0, 0)')
    const [box, edge] = [await minus.boundingBox(), await chip.boundingBox()]
    assert.ok(edge.x + edge.width - (box.x + box.width) <= 2, `the minus ends at ${box.x + box.width}, the chip at ${edge.x + edge.width}`)
    assert.ok(box.width >= 22 && box.height >= 18, `the minus is ${box.width} x ${box.height}`)
  }))
})
