// The phone page's Tools page and its presets, by touch. Live, since Node lays out no page, sends no Back and opens no desktop page on
// what the phone saved.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readEngineState } from './canonical-state.mjs'
import { addContrastHelpers, afterChange, DESK_SIZE, PENPA_ORIGIN, PHONE_HEIGHTS, refuseStorageInPage, SETTINGS_KEY, textRatio, useBrowser, WCAG_AA_TEXT, WCAG_GRAPHIC } from './page.mjs'
import { boardLinkOf } from './board-coordinates.mjs'
import { boardLink, centreOfCell, inEachLook, key, mode, modeNames, MODES, openModes, openPhone, pickingCheck, place, sheet, sheetCount, tapCell, waitForTheme } from './phone-page.mjs'
import { choosePreset, pinLabels, readPresets } from './pin-card.mjs'
import { settleTo } from './settle.mjs'

/* global engine */

const browser = useBrowser()

const toolsPage = (page) => page.getByRole('region', { name: 'Tools', exact: true })
const button = (page, name) => toolsPage(page).getByRole('button', { name, exact: true })
const group = (page, name) => toolsPage(page).getByRole('group', { name, exact: true })
const foldRow = (page, name) => group(page, name).getByRole('button', { name, exact: true })
const isOpen = (page, name) => foldRow(page, name).getAttribute('aria-expanded')
const search = (page) => toolsPage(page).getByRole('textbox', { name: 'Search tools' })
const pinnedSection = (page) => toolsPage(page).getByRole('region', { name: 'Pinned' })
const pinnedNames = (page) => pinnedSection(page).locator('.ph-tool, .ph-pin-row').evaluateAll((nodes) => nodes.map((node) => node.ariaLabel ?? node.querySelector('.ph-tool-name').textContent))
const found = (page) => toolsPage(page).getByRole('region', { name: 'Found' }).getByRole('button')
const toolNow = (page) => page.evaluate(() => { const { mode, submode } = engine.getTool(); return `${mode}/${submode ?? ''}` })

async function openTools (t, names, options) {
  const page = await openModes(t, browser(), names, options)
  await place(page, 'Tools').tap()
  await toolsPage(page).waitFor()
  return page
}

// The desktop page on the same puzzle, in the same browser.
async function openDesktop (page) {
  const desktop = await page.context().newPage()
  await desktop.setViewportSize(DESK_SIZE.viewport)
  await desktop.goto(`${PENPA_ORIGIN}/solve.html${await boardLink(browser(), { size: 9 })}`)
  await desktop.evaluate(() => window.deskReady)
  return desktop
}

describe('the bar on the Tools page', () => {
  it('keeps its five places, reads Board, dims Undo, Redo and Try, and Board goes back', async (t) => {
    const page = await openModes(t, browser(), ['Shade', 'Digits'])
    await tapCell(page, 0, 0)
    await tapCell(page, 1, 1)
    await place(page, 'Undo').tap()
    const bar = () => page.locator('.ph-bar button').evaluateAll((nodes) => nodes.map((node) => [node.textContent, node.disabled, node.getBoundingClientRect().left]))
    await settleTo(() => place(page, 'Redo').isEnabled(), true)
    const onBoard = await bar()
    assert.deepEqual(onBoard.map(([name, isDim]) => [name, isDim]).filter(([name]) => name !== 'Try'), [['Undo', false], ['Redo', false], ['Tools', false], ['Menu', false]])
    await place(page, 'Tools').tap()
    const onTools = onBoard.map(([name, , left]) => name === 'Tools' ? ['Board', false, left] : [name, name !== 'Menu', left])
    await settleTo(bar, onTools)
    assert.equal(await page.getByRole('region', { name: 'Board', exact: true }).isVisible(), false, 'the board is hidden')
    await place(page, 'Board').tap()
    await settleTo(bar, onBoard)
    assert.equal(await toolsPage(page).isVisible(), false)
  })

  it('goes back on Back too, a sheet over the page first, and again after a way back by Board', async (t) => {
    const page = await openTools(t, ['Digits'])
    await place(page, 'Board').tap()
    await place(page, 'Tools').tap()
    await button(page, 'Presets').tap()
    await sheet(page, 'Presets').waitFor()
    // The browser's close request, which Android's Back sends too.
    await page.keyboard.press('Escape')
    await settleTo(() => sheetCount(page), 0)
    assert.equal(await toolsPage(page).isVisible(), true)
    await page.keyboard.press('Escape')
    await settleTo(() => toolsPage(page).isVisible(), false)
    await place(page, 'Tools').waitFor()
  })

  it('opens from Tools while cells are picked, which ends the picking with the cells still selected, and one Back closes it', async (t) => {
    const page = await openModes(t, browser(), ['Digits'])
    assert.equal(await page.evaluate((at) => engine.startPicking(at), await centreOfCell(page, 1, 1)), true)
    await pickingCheck(page).waitFor()
    await place(page, 'Tools').tap()
    await toolsPage(page).waitFor()
    await settleTo(() => pickingCheck(page).count(), 0)
    assert.deepEqual(await page.evaluate(() => [engine.isPicking(), engine.getMarkedAxes().cells.length]), [false, 1])
    await afterChange(page)
    await page.keyboard.press('Escape')
    await settleTo(() => toolsPage(page).isVisible(), false)
    await place(page, 'Tools').waitFor()
    assert.equal(await pickingCheck(page).count(), 0)
  })

  it('hides a Try and its buttons, which are there again on the board', async (t) => {
    const page = await openModes(t, browser(), ['Shade'])
    await tapCell(page, 0, 0)
    await place(page, 'Try').tap()
    const keep = page.getByRole('group', { name: 'Trial' }).getByRole('button', { name: 'Keep', exact: true })
    await keep.waitFor()
    await place(page, 'Tools').tap()
    assert.deepEqual([await keep.isVisible(), await place(page, 'Try').isDisabled(), await place(page, 'Undo').isDisabled()], [false, true, true])
    await place(page, 'Board').tap()
    await settleTo(async () => [await keep.isEnabled(), await place(page, 'Try').isEnabled(), await place(page, 'Undo').isEnabled()], [true, true, true])
  })

  it('leaves nothing for Back to close once the board is back', async (t) => {
    // A watcher left behind takes Android's next Back, which should leave the page, and shows nothing.
    const countWatchers = (context) => context.addInitScript(() => {
      const watching = window.watching = new Set()
      window.CloseWatcher = class extends window.CloseWatcher {
        constructor () {
          super()
          watching.add(this)
          this.addEventListener('close', () => watching.delete(this))
        }

        destroy () {
          super.destroy()
          watching.delete(this)
        }
      }
    })
    const page = await openPhone(t, browser(), await boardLink(browser(), { size: 6 }), { setup: countWatchers })
    const watched = () => page.evaluate(() => window.watching.size)
    await place(page, 'Tools').tap()
    await settleTo(watched, 1)
    await place(page, 'Board').tap()
    await settleTo(watched, 0)
  })
})

describe('a tool on the Tools page', () => {
  it('is there for each tool of the engine\'s list, which the Mode card shows, by a tap on its tile or on a size behind it', async (t) => {
    const page = await openTools(t, ['Digits'])
    const { listed, chosen } = await page.evaluate(async () => {
      const keyOf = ({ mode, submode }) => `${mode}/${submode ?? ''}`
      const drawn = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const chosen = []
      for (const tile of document.querySelectorAll('.ph-folds .ph-tool')) {
        tile.click()
        await drawn()
        const found = new Set([keyOf(engine.getTool())])
        document.querySelector('.ph-mode[aria-pressed="true"]').click()
        await drawn()
        const sizes = () => document.querySelectorAll('.ph-choice-keys:is([aria-label="Size"], [aria-label="Colour"]) .has-name')
        for (let i = 0; i < sizes().length; i++) {
          sizes()[i].click()
          await drawn()
          found.add(keyOf(engine.getTool()))
        }
        chosen.push(...found)
      }
      return { listed: engine.listTools().map(keyOf), chosen }
    })
    assert.ok(listed.length > 100, `${listed.length} tools`)
    assert.deepEqual(chosen.sort(), listed.sort())
  })

  it('is a Shape in every size or colour of it, each by its own name', async (t) => {
    const page = await openTools(t, ['Digits'])
    const sets = await page.evaluate(() => window.toolPictures.shapeSetsOf(engine.listTools()).sets.map(({ name, isSized, variants, first }) => [name, isSized ? 'sizes' : 'colours', variants.map((variant) => variant.name).join(), first.submode]))
    const FOUR = 'L,M,S,XS'
    const FIVE = 'XL,L,M,S,XS'
    const GREYS = 'Black,Grey,White'
    assert.deepEqual(sets.map((set) => set.join(' | ')).sort(), [
      ['Circle', 'sizes', FOUR, 'circle_M'], ['Square', 'sizes', FIVE, 'square_M'], ['Diamond', 'sizes', FOUR, 'diamond_M'],
      ['Triangle up', 'sizes', FOUR, 'triup_M'], ['Triangle down', 'sizes', FOUR, 'tridown_M'], ['Triangle left', 'sizes', FOUR, 'trileft_M'], ['Triangle right', 'sizes', FOUR, 'triright_M'],
      ['Hexagon, point up', 'sizes', FIVE, 'hexpoint_M'], ['Hexagon, flat', 'sizes', FIVE, 'hexflat_M'],
      ['Fat arrow', 'colours', GREYS, 'arrow_B_B'], ['Thin arrow', 'colours', GREYS, 'arrow_N_B'], ['Triangle arrow', 'colours', GREYS, 'arrow_tri_B'], ['Edge arrow', 'colours', 'Black,Grey,Green', 'arrow_fouredge_B'],
      ['○ △ □ ×', 'colours', 'Black,Green,Grey', 'ox_B'], ['Bars', 'colours', GREYS, 'bars_B'], ['Maths', 'colours', 'Black,Green', 'math'], ['Segment digit', 'colours', 'Black,Green,Grey,Outline', 'degital_B'],
      ['Ship', 'colours', 'Black,Grey,White,Black curvy,Grey curvy,White curvy', 'battleship_B']
    ].map((set) => set.join(' | ')).sort())
  })

  it('is one for each shape, and picks the size used last, the middle one at first', async (t) => {
    const page = await openTools(t, ['Digits'])
    await foldRow(page, 'Symbols and marks').tap()
    const tilesOf = (name) => group(page, name).locator('.ph-tool').evaluateAll((nodes) => nodes.map((node) => node.ariaLabel))
    assert.deepEqual(await tilesOf('Shapes'), ['Circle', 'Square', 'Diamond', 'Triangle up', 'Triangle down', 'Triangle left', 'Triangle right', 'Hexagon, point up', 'Hexagon, flat'])
    assert.deepEqual((await tilesOf('Arrows')).slice(0, 4), ['Fat arrow', 'Thin arrow', 'Triangle arrow', 'Edge arrow'])
    assert.equal((await tilesOf('Genre symbols')).filter((name) => /ship/i.test(name)).length, 1)
    await foldRow(page, 'Shapes').tap()
    await inEachLook(page, async (where) => {
      await button(page, 'Hexagon, flat').tap()
      await settleTo(() => modeNames(page), ['Digits', 'Hexagon flat M'], where)
      await mode(page, 'Hexagon flat M').tap()
      await key(page, 'Hexagon flat S').waitFor()
      await mode(page, 'Digits').tap()
      await place(page, 'Tools').tap()
    })
    await button(page, 'Square').tap()
    await settleTo(() => toolNow(page), 'symbol/square_M')
    await mode(page, 'Square M').tap()
    await key(page, 'Square XL').tap()
    await settleTo(() => toolNow(page), 'symbol/square_LL')
    await mode(page, 'Digits').tap()
    await place(page, 'Tools').tap()
    assert.equal(await button(page, 'Square').getAttribute('aria-pressed'), 'false')
    await button(page, 'Square').tap()
    await settleTo(() => toolNow(page), 'symbol/square_LL')
    await place(page, 'Tools').tap()
    assert.equal(await button(page, 'Square').getAttribute('aria-pressed'), 'true')
    await button(page, 'Edit').tap()
    await button(page, 'Pin Square XL').tap()
    await settleTo(() => pinnedNames(page), ['Digits', 'Square XL'])
    assert.equal(await button(page, 'Pin Square XL').getAttribute('aria-pressed'), 'true')
    await button(page, 'Done').tap()
    await search(page).fill('square xs')
    await found(page).first().tap()
    await settleTo(() => toolNow(page), 'symbol/square_SS')
  })

  it('is in use on the board after a tap, beside the keys though not pinned, and marks a cell', async (t) => {
    const page = await openTools(t, ['Digits', 'Shade'])
    await foldRow(page, 'Symbols and marks').tap()
    await foldRow(page, 'Shapes').tap()
    await button(page, 'Circle').tap()
    await settleTo(() => toolsPage(page).isVisible(), false)
    await settleTo(() => modeNames(page), ['Digits', 'Shade', 'Circle M'])
    assert.equal(await mode(page, 'Circle M').getAttribute('aria-pressed'), 'true')
    await key(page, 'Version 2').tap()
    await tapCell(page, 1, 1)
    await settleTo(async () => Object.values((await page.evaluate(readEngineState)).pu_a.symbol).map(([version, name]) => [version, name]), [[2, 'circle_M']])
    await place(page, 'Tools').tap()
    assert.equal(await button(page, 'Circle').getAttribute('aria-pressed'), 'true')
  })

  it('is chosen from the pins with the style it had', async (t) => {
    const page = await openTools(t, ['Shade', 'Digits'])
    await place(page, 'Board').tap()
    await key(page, 'blue').tap()
    await place(page, 'Tools').tap()
    await pinnedSection(page).getByRole('button', { name: 'Digits' }).tap()
    await settleTo(() => mode(page, 'Digits').getAttribute('aria-pressed'), 'true')
    await place(page, 'Tools').tap()
    await pinnedSection(page).getByRole('button', { name: 'Shade' }).tap()
    await settleTo(() => key(page, 'blue').getAttribute('aria-pressed'), 'true')
  })
})

// Every tool, by its key: the names it has shown and spoken on its tile, which has a shape's size only while pins are edited, on its row in
// a search for its name and on its key while pinned, the second name of that row, and whether the key has room for the name, idle and in use.
async function namesInPage (pinsAtOnce) {
  const { toolKey, toolRef, toolCall } = window.toolGuide
  const shownOn = (node) => node.querySelector('.ph-tool-name, .ph-mode-name').textContent.replaceAll('\u00ad', '').replaceAll('\u00a0', ' ')
  const namesOn = (node) => node ? [shownOn(node), node.ariaLabel] : ['no row']
  const hasRoomOn = (node) => node.querySelector('.ph-mode-name').checkVisibility()
  const drawn = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const field = document.querySelector('.ph-tools input')
  const tools = engine.listTools()
  const inUse = toolRef(engine.getTool())
  const editing = [...document.querySelectorAll('.ph-tools-head button')].find((node) => node.textContent === 'Edit')
  editing.click()
  const tileNames = new Map([...document.querySelectorAll('.ph-folds .ph-tool')].map((tile) => [shownOn(tile), tile.ariaLabel.replace(/^Pin /, '')]))
  editing.click()
  const found = new Map(tools.map((tool) => {
    const name = window.toolPictures.toolName(tool)
    field.value = name
    field.dispatchEvent(new Event('input'))
    const row = [...document.querySelectorAll('.ph-found .ph-tool')].find((node) => shownOn(node) === name)
    const onTile = tileNames.has(name) ? [name, tileNames.get(name)] : []
    tileNames.delete(name)
    return [toolKey(tool), { names: [...onTile, ...namesOn(row)], second: window.toolPictures.penpaName(tool) }]
  }))
  engine.setTool(inUse)
  for (let i = 0; i < tools.length; i += pinsAtOnce) {
    // The last pins are as many as the others: four would fill the one column, and the tool in use would take the fourth's key.
    const from = Math.min(i, tools.length - pinsAtOnce)
    const pins = tools.slice(from, from + pinsAtOnce)
    window.pinList.list.replace(pins.map(toolRef))
    await drawn()
    const keys = [...document.querySelectorAll('.ph-mode')]
    pins.forEach((pin, at) => {
      found.get(toolKey(pin)).names.push(...namesOn(keys[at]))
      found.get(toolKey(pin)).hasRoom = hasRoomOn(keys[at])
    })
    for (const pin of pins) {
      engine.setTool(toolCall(toolRef(pin)))
      await drawn()
      found.get(toolKey(pin)).hasRoomInUse = hasRoomOn(document.querySelector('.ph-mode[aria-pressed="true"]'))
    }
    engine.setTool(inUse)
  }
  return { tools: [...found].map(([key, tool]) => ({ key, ...tool })), tilesOfNoTool: [...tileNames.keys()] }
}

describe('a tool\'s name', () => {
  it('is the same shown and spoken on its tile, in a search and on its key, which has room for it, and is no other tool\'s', async (t) => {
    const page = await openTools(t, ['Number'])
    // Number is in use: it stands after the pins, which leave it a place, and its label says what a second tap opens.
    const { tools, tilesOfNoTool } = await page.evaluate(namesInPage, 6)
    assert.deepEqual(tilesOfNoTool, [])
    assert.equal(tools.length, await page.evaluate(() => engine.listTools().length))
    const names = tools.map(({ names }) => names.map((name) => name.split(', tap for ')[0]))
    assert.deepEqual(names.filter((all) => new Set(all).size > 1), [], 'several names')
    const first = names.map(([name]) => name)
    assert.deepEqual(first.filter((name, i) => first.indexOf(name) !== i), [], 'the same name twice')
    assert.deepEqual(tools.filter(({ second }, i) => first.some((name, at) => at !== i && name === second)).map(({ second }) => second), [], 'a second name that is another tool\'s')
    assert.deepEqual(tools.filter(({ hasRoom }) => !hasRoom).map(({ key }) => key), [], 'no room on the key')
    assert.deepEqual(tools.filter(({ hasRoomInUse }) => !hasRoomInUse).map(({ key }) => key), [], 'no room on the key in use')
  })
})

describe('the groups', () => {
  it('are folded, Sudoku first, and each opens and folds by itself, also through a search and a visit to the board', async (t) => {
    const page = await openTools(t, ['Digits'])
    const rows = () => toolsPage(page).locator('.ph-fold-row:visible').evaluateAll((nodes) => nodes.map((node) => [node.querySelector('.ph-fold-name').textContent, node.ariaExpanded]))
    const folded = [
      'Sudoku', 'Shading and colour', 'Lines through cells', 'Edges and walls', 'Numbers and letters', 'Symbols and marks', 'Objects and cages', 'Moving things'
    ].map((name) => [name, 'false'])
    assert.deepEqual(await rows(), folded)
    await foldRow(page, 'Sudoku').tap()
    await foldRow(page, 'Moving things').tap()
    const open = folded.map(([name]) => [name, String(['Sudoku', 'Moving things'].includes(name))])
    assert.deepEqual(await rows(), open)
    assert.deepEqual(await group(page, 'Sudoku').locator('.ph-tool').evaluateAll((nodes) => nodes.map((node) => node.ariaLabel)), ['Digits', 'Corner', 'Centre'])
    await search(page).fill('cage')
    await settleTo(rows, [])
    await button(page, 'Clear the search').tap()
    await settleTo(rows, open)
    await place(page, 'Board').tap()
    await place(page, 'Tools').tap()
    assert.deepEqual(await rows(), open)
    await foldRow(page, 'Sudoku').tap()
    assert.deepEqual([await isOpen(page, 'Sudoku'), await isOpen(page, 'Moving things')], ['false', 'true'])
  })
})

describe('the search', () => {
  it('finds a tool by its name and its plain name, Penpa+\'s, its group and a loose spelling, the best match first', async (t) => {
    const page = await openTools(t, ['Digits'])
    const first = { 'corner marks': 'Corner', Surface: 'Shade', edges: 'Edges', cage: 'Cage', candidates: 'Notes', yajilin: 'Shade + line', center: 'Centre', 'helper(x)': 'Line helper', 'genre kakuro': 'Kakuro clue' }
    for (const [words, name] of Object.entries(first)) {
      await search(page).fill(words)
      await settleTo(() => found(page).first().locator('.ph-tool-name').innerText(), name, words)
    }
    // Matched by Penpa+'s name, by an older one there, by its own (Penpa+'s is Line Diagonal) and by its group.
    for (const [words, names] of Object.entries({ Surface: ['Penpa+: Surface'], 'line middle': ['Penpa+: Line Middle'], combi: ['Penpa+: combi'], 'Diagonal line': [], 'moving things': [] })) {
      await search(page).fill(words)
      await settleTo(() => found(page).first().locator('.ph-tool-more').allInnerTexts(), names, words)
    }
    await search(page).fill('zzzz')
    await toolsPage(page).getByText('No tool or preset matches.').waitFor()
    assert.equal(await found(page).count(), 0)
  })

  it('finds the line and edge tools by "loop" and "cross", those with a × in a name first', async (t) => {
    const page = await openTools(t, ['Digits'])
    const names = () => found(page).locator('.ph-tool-name').allInnerTexts()
    const wanted = await page.evaluate(() => engine.listTools().filter((tool) => ['lines', 'edges'].includes(window.toolGuide.placeTool(tool).group)).map(window.toolPictures.toolName))
    assert.ok(wanted.length > 15, `${wanted.length} line and edge tools`)
    for (const word of ['loop', 'cross']) {
      await search(page).fill(word)
      const shown = await names()
      assert.deepEqual(wanted.filter((name) => !shown.includes(name)), [], word)
    }
    const shown = await names()
    assert.ok(shown.indexOf('Line ×') < shown.indexOf('Line') && shown.indexOf('Edges ×') < shown.indexOf('Edges'), shown.join(', '))
  })

  it('finds a preset named with "center" by "center" and by "centre"', async (t) => {
    const page = await openTools(t, ['Digits'])
    await page.evaluate(() => window.presetList.savePreset('My center marks', [{ mode: 'surface', submode: null }]))
    const presets = toolsPage(page).getByRole('region', { name: 'Matching presets' })
    for (const word of ['center', 'centre']) {
      await search(page).fill(word)
      await settleTo(() => presets.locator('.ph-preset').evaluateAll((nodes) => nodes.map((node) => node.firstChild.textContent)), ['My center marks'], word)
    }
  })

  it('lists the presets that match above the tools, and one tapped loads with its Undo', async (t) => {
    const page = await openTools(t, ['Digits', 'Wall'])
    const presets = toolsPage(page).getByRole('region', { name: 'Matching presets' })
    const names = () => presets.locator('.ph-preset').evaluateAll((nodes) => nodes.map((node) => node.firstChild.textContent))
    await inEachLook(page, async (where) => {
      await search(page).fill('slither')
      await settleTo(names, ['Slitherlink'], where)
      await presets.getByRole('button', { name: 'Slitherlink' }).tap()
      await settleTo(() => pinnedNames(page), ['Edges + inside'], where)
      await button(page, 'Undo load of Slitherlink').tap()
      await settleTo(() => pinnedNames(page), ['Digits', 'Wall'], where)
    })
    await search(page).fill('loop')
    await settleTo(names, ['Masyu, Anglers, Hotaru beam, Pencils, Paths with walls', 'Slitherlink', 'Yajilin', 'Hashi'])
    assert.ok((await presets.boundingBox()).y < (await found(page).first().boundingBox()).y)
    await search(page).fill('zzzz')
    await settleTo(() => presets.isVisible(), false)
    await search(page).fill('Slitherlink')
    await settleTo(names, ['Slitherlink'])
    assert.equal(await toolsPage(page).getByText('No tool or preset matches.').count(), 0)
    await presets.getByRole('button', { name: 'Slitherlink' }).tap()
    await settleTo(() => pinnedNames(page), ['Edges + inside'])
    assert.equal(await pinnedSection(page).isVisible(), true, 'the search is over')
    await button(page, 'Undo load of Slitherlink').tap()
    await settleTo(() => pinnedNames(page), ['Digits', 'Wall'])
  })

  it('writes nothing on the board, and a tool found is chosen by a tap', async (t) => {
    const page = await openModes(t, browser(), ['Digits'])
    await tapCell(page, 0, 0)
    await place(page, 'Tools').tap()
    await search(page).tap()
    await page.keyboard.type('5 yajilin')
    await search(page).fill('yajilin')
    await page.keyboard.press('Enter')
    await found(page).first().tap()
    await settleTo(() => toolNow(page), 'combi/yajilin')
    assert.deepEqual((await page.evaluate(readEngineState)).pu_a.number, {})
    await place(page, 'Tools').tap()
    assert.equal(await search(page).inputValue(), '', 'the next visit starts with no search')
  })
})

describe('Edit', () => {
  it('pins, unpins with an Undo and reorders, and the desktop page has the same', async (t) => {
    const page = await openTools(t, ['Digits', 'Corner', 'Wall'])
    await button(page, 'Edit').tap()
    await foldRow(page, 'Shading and colour').tap()
    await button(page, 'Pin Shade').tap()
    await settleTo(() => pinnedNames(page), ['Digits', 'Corner', 'Wall', 'Shade'])
    assert.equal(await button(page, 'Pin Shade').getAttribute('aria-pressed'), 'true')
    await button(page, 'Unpin Corner').tap()
    await settleTo(() => pinnedNames(page), ['Digits', 'Wall', 'Shade'])
    await button(page, 'Undo unpin of Corner').tap()
    await settleTo(() => pinnedNames(page), ['Digits', 'Corner', 'Wall', 'Shade'])
    await button(page, 'Unpin Digits').tap()
    await button(page, 'Move Shade up').tap()
    assert.equal(await page.evaluate(() => document.activeElement.ariaLabel), 'Move Shade up', 'the same button moves it again')
    await button(page, 'Move Shade up').tap()
    await button(page, 'Move Corner down').tap()
    await settleTo(() => pinnedNames(page), ['Shade', 'Wall', 'Corner'])
    assert.deepEqual([await button(page, 'Move Shade up').isDisabled(), await button(page, 'Move Corner down').isDisabled()], [true, true])
    assert.equal(await toolNow(page), 'sudoku/1', 'a tap while editing chooses no tool')
    await button(page, 'Done').tap()
    assert.deepEqual(await pinnedNames(page), ['Shade', 'Wall', 'Corner'])
    const desktop = await openDesktop(page)
    await settleTo(() => pinLabels(desktop), ['Surface', 'Wall', 'Sudoku Corner'])
  })

  it('keeps the focus on the button pressed when its own row moves down', async (t) => {
    const page = await openTools(t, ['Digits', 'Corner', 'Wall'])
    await button(page, 'Edit').tap()
    await button(page, 'Move Digits down').tap()
    await settleTo(() => pinnedNames(page), ['Corner', 'Digits', 'Wall'])
    assert.equal(await page.evaluate(() => document.activeElement.ariaLabel), 'Move Digits down')
  })

  it('says which pins have no place beside the keys', async (t) => {
    const page = await openTools(t, Object.keys(MODES))
    await button(page, 'Edit').tap()
    const texts = await toolsPage(page).getByRole('list', { name: 'Pinned, in order' }).locator('.ph-tool-name, .ph-tools-note').allInnerTexts()
    assert.deepEqual(texts, Object.keys(MODES).toSpliced(8, 0, 'Not beside the keys:'))
  })
})

describe('Presets', () => {
  const inSheet = (page, name) => sheet(page, 'Presets').getByRole('button', { name, exact: true })

  it('loads one, and Undo brings the pins back', async (t) => {
    const page = await openTools(t, ['Digits', 'Wall'])
    await button(page, 'Presets').tap()
    await inSheet(page, 'Sudoku with lines and marks').tap()
    await settleTo(() => sheetCount(page), 0)
    await settleTo(() => pinnedNames(page), ['Digits', 'Corner', 'Centre', 'Shade', 'Line ×'])
    await button(page, 'Undo load of Sudoku with lines and marks').tap()
    await settleTo(() => pinnedNames(page), ['Digits', 'Wall'])
  })

  it('saves the pins as one, which the desktop page lists and loads, and stars and deletes it with an Undo', async (t) => {
    const page = await openTools(t, ['Digits', 'Wall'])
    await button(page, 'Presets').tap()
    const name = sheet(page, 'Presets').getByRole('textbox', { name: 'Preset name' })
    assert.equal(await inSheet(page, 'Save').isDisabled(), true, 'with no name')
    await name.fill('Mine')
    await inSheet(page, 'Save').tap()
    const inGroup = (title) => sheet(page, 'Presets').getByRole('region', { name: title }).locator('.ph-preset').evaluateAll((nodes) => nodes.map((node) => node.firstChild.textContent))
    await settleTo(() => inGroup('Your presets'), ['Mine'])
    await inSheet(page, 'Favourite Mine').tap()
    await settleTo(() => inGroup('Favourites'), ['Mine'])
    await inSheet(page, 'Delete preset Mine').tap()
    await settleTo(() => inSheet(page, 'Mine').count(), 0)
    await inSheet(page, 'Undo delete of Mine').tap()
    await settleTo(() => inGroup('Favourites'), ['Mine'])
    await sheet(page, 'Presets').getByRole('button', { name: 'Close' }).tap()

    const desktop = await openDesktop(page)
    assert.deepEqual((await readPresets(desktop)).filter((preset) => preset.name === 'Mine').length, 1)
    await choosePreset(desktop, 'Akari')
    await settleTo(() => pinLabels(desktop), ['Akari', 'Surface'])
    await choosePreset(desktop, 'Mine')
    await settleTo(() => pinLabels(desktop), ['Sudoku Normal', 'Wall'])
  })

  it('applies a save, star and delete the storage refuses, and says once that they are not saved', async (t) => {
    const page = await openTools(t, ['Digits', 'Wall'])
    await button(page, 'Presets').tap()
    const inGroup = (title) => sheet(page, 'Presets').getByRole('region', { name: title }).locator('.ph-preset').evaluateAll((nodes) => nodes.map((node) => node.firstChild.textContent))
    // As localStorage holds it: the settings store would answer with what the page holds.
    const stored = () => page.evaluate((key) => localStorage.getItem(key), SETTINGS_KEY)
    const before = await stored()
    await page.evaluate(refuseStorageInPage, { prefix: SETTINGS_KEY })

    await sheet(page, 'Presets').getByRole('textbox', { name: 'Preset name' }).fill('Mine')
    await inSheet(page, 'Save').tap()
    await settleTo(() => inGroup('Your presets'), ['Mine'])
    await inSheet(page, 'Favourite Mine').tap()
    await settleTo(() => inGroup('Favourites'), ['Mine'])
    await inSheet(page, 'Delete preset Mine').tap()
    assert.equal(await inSheet(page, 'Undo delete of Mine').count(), 1)
    assert.equal(await stored(), before, 'storage is unchanged')
    const said = 'Your settings are not being saved in this browser.'
    assert.equal(await page.locator('.ph-note').getByText(said).count(), 1)
    // The sheet hides the page's note, so it says so itself, in view.
    const line = sheet(page, 'Presets').getByRole('alert').getByText(said)
    assert.equal(await line.count(), 1)
    assert.equal(await line.evaluate((node) => {
      const { left, top, width, height } = node.getBoundingClientRect()
      return node.contains(document.elementFromPoint(left + width / 2, top + height / 2))
    }), true, 'nothing covers the line')
    await sheet(page, 'Presets').getByRole('button', { name: 'Close' }).tap()
    await button(page, 'Presets').tap()
    assert.equal(await line.count(), 1, 'a sheet opened later says it too')
  })

  it('undoes a save over one of the same name', async (t) => {
    const page = await openTools(t, ['Digits', 'Wall'])
    await button(page, 'Presets').tap()
    const saveAs = async () => {
      await sheet(page, 'Presets').getByRole('textbox', { name: 'Preset name' }).fill('Mine')
      await inSheet(page, 'Save').tap()
    }
    const saved = () => page.evaluate(() => window.presetList.presetGroups().flatMap(({ presets }) => presets).filter((preset) => preset.saved).map(({ tools }) => tools.length))
    await saveAs()
    await settleTo(saved, [2])
    await page.evaluate(() => window.pinList.list.remove(window.pinList.list.at(1)))
    await saveAs()
    await settleTo(saved, [1])
    await inSheet(page, 'Undo save of Mine').tap()
    await settleTo(saved, [2])
  })
})

// Each tile of the groups as its name, its picture's pixels on a square of this size, and the contrast of the picture's strongest
// ink on its ground, null for one drawn in the text's own colour.
const PIXELS = 48
async function tilePicturesInPage (side) {
  const { parse, over, ratio } = window.__helpers()
  const hex = (data) => Array.from(data, (v) => v.toString(16).padStart(2, '0')).join('')
  return Promise.all([...document.querySelectorAll('.ph-folds .ph-tool')].map(async (tile) => {
    const [drawing] = tile.querySelector('.ph-picture').children
    const paper = document.createElement('canvas')
    paper.width = paper.height = side
    const ctx = paper.getContext('2d', { willReadFrequently: true })
    let image = drawing
    if (drawing.localName === 'svg') {
      const copy = drawing.cloneNode(true)
      Object.entries({ xmlns: 'http://www.w3.org/2000/svg', width: side, height: side, fill: 'none', stroke: 'black' }).forEach(([name, value]) => copy.setAttribute(name, value))
      image = new Image()
      image.src = `data:image/svg+xml,${encodeURIComponent(copy.outerHTML)}`
    }
    await image.decode()
    ctx.drawImage(image, 0, 0, side, side)
    const { data } = ctx.getImageData(0, 0, side, side)
    const ground = image === drawing ? window.__groundOf(drawing, parse, over) : null
    const inks = ground ? Array.from({ length: side * side }, (_, i) => data.slice(4 * i, 4 * i + 4)).filter(([, , , alpha]) => alpha) : []
    return { name: tile.ariaLabel, pixels: hex(data), contrast: ground && Math.max(1, ...inks.map((ink) => ratio(over(ink, ground), ground))) }
  }))
}

describe('the tools\' pictures', () => {
  it('draw something on every tile, no two the same, and read in both themes', async (t) => {
    const page = await openTools(t, ['Digits'])
    await addContrastHelpers(page)
    await toolsPage(page).locator('.ph-fold-row').evaluateAll((nodes) => nodes.forEach((node) => node.click()))
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme })
      await waitForTheme(page, colorScheme === 'dark')
      const pictures = await page.evaluate(tilePicturesInPage, PIXELS)
      assert.equal(pictures.length, await page.evaluate(() => {
        const { setOf } = window.toolPictures.shapeSetsOf(engine.listTools())
        return new Set(engine.listTools().map((tool) => setOf(tool)?.name ?? window.toolGuide.toolKey(tool))).size
      }))
      assert.deepEqual(pictures.filter(({ pixels }) => /^0*$/.test(pixels)).map(({ name }) => name), [], 'blank')
      const first = new Map(pictures.map(({ name, pixels }) => [pixels, name]))
      assert.deepEqual(pictures.filter(({ name, pixels }) => first.get(pixels) !== name).map(({ name, pixels }) => [name, first.get(pixels)]), [], 'the same')
      assert.deepEqual(pictures.filter(({ contrast }) => contrast !== null && contrast < WCAG_GRAPHIC).map(({ name, contrast }) => [name, contrast]), [], colorScheme)
    }
  })

  it('are drawn when first seen: none on a group\'s tiles until it is opened, none on the pins until the page is', async (t) => {
    const page = await openModes(t, browser(), ['Digits'])
    const drawn = (selector) => page.locator(`${selector} .ph-picture`).count()
    assert.equal(await drawn('.ph-tools'), await page.locator('.ph-fold-row > .ph-picture').count(), 'only the groups\' own pictures before the first opening')
    await place(page, 'Tools').tap()
    await toolsPage(page).waitFor()
    assert.equal(await drawn('.ph-fold-inside'), 0)
    await foldRow(page, 'Sudoku').tap()
    await settleTo(() => drawn('.ph-fold-inside'), 3)
  })

  for (const gridtype of ['snub_square', 'deltoidal_trihexagonal']) {
    it(`are there for every tool of a ${gridtype} grid, whose cells are of several shapes`, async (t) => {
      const page = await openPhone(t, browser(), await boardLinkOf(browser(), { columns: 6, rows: 6, gridtype }))
      await page.evaluate(() => engine.setTool({ mode: 'combi', submode: 'star' }))
      await settleTo(() => mode(page, 'Stars').getAttribute('aria-pressed'), 'true')
      await place(page, 'Tools').tap()
      await toolsPage(page).locator('.ph-fold-row').evaluateAll((nodes) => nodes.forEach((node) => node.click()))
      const bare = await toolsPage(page).locator('.ph-folds .ph-tool').evaluateAll((nodes) => nodes.filter((node) => !node.querySelector('.ph-picture > :is(svg, img)')).map((node) => node.ariaLabel))
      assert.deepEqual(bare, [])
    })
  }

  it('stand on the pins, before a name found, on each group\'s row while it is folded, and on each preset', async (t) => {
    const page = await openTools(t, ['Digits', 'Stars'])
    const count = (within) => within.locator('.ph-picture > :is(svg, img)').evaluateAll((nodes) => nodes.filter((node) => node.checkVisibility()).length)
    assert.equal(await count(pinnedSection(page)), 2)
    const shade = group(page, 'Shading and colour')
    const sudoku = group(page, 'Sudoku')
    assert.deepEqual([await count(shade), await count(sudoku)], [1 + 4, 1 + 3], 'the group\'s own and its first four tools')
    await foldRow(page, 'Sudoku').tap()
    assert.equal(await count(sudoku), 1 + 3, 'the row\'s own and the tiles')
    assert.deepEqual(await sudoku.locator('.ph-tool-name').allInnerTexts().then((names) => names.map((name) => name.replaceAll('\u00ad', ''))), ['Digits', 'Corner', 'Centre'])
    await button(page, 'Edit').tap()
    assert.equal(await count(pinnedSection(page)), 2, 'while editing')
    await button(page, 'Done').tap()
    await search(page).fill('cage')
    await settleTo(async () => await count(found(page).first()), 1)
    assert.equal(await count(toolsPage(page).getByRole('region', { name: 'Found' })), await found(page).count())
    await button(page, 'Clear the search').tap()
    await button(page, 'Presets').tap()
    const presets = await sheet(page, 'Presets').locator('.ph-preset').evaluateAll((nodes) => nodes.map((node) => [node.firstChild.textContent, node.querySelectorAll('.ph-picture > *').length]))
    assert.deepEqual(presets.filter(([name]) => ['Puzzle defaults', 'Yajilin', 'Star battle'].includes(name)),
      [['Puzzle defaults', await page.evaluate(() => engine.tabSet().length)], ['Yajilin', 1], ['Star battle', 2]])
  })
})

const LEAST_TARGET_PX = 45
function targetsInPage (least) {
  const shown = [...document.querySelectorAll('.ph-tools button, .ph-tools input')].filter((node) => node.checkVisibility())
  return {
    small: shown.map((node) => [node.ariaLabel ?? node.textContent, node.getBoundingClientRect()]).filter(([, { width, height }]) => Math.min(width, height) < least).map(([name]) => name),
    cut: [...document.querySelectorAll('.ph-tool')].filter((node) => node.scrollWidth > node.clientWidth || node.scrollHeight > node.clientHeight).map((node) => node.textContent),
    wide: [...document.querySelectorAll('.ph-tools, .ph-tools-body')].filter((node) => node.scrollWidth > node.clientWidth).map((node) => node.className),
    gap: document.querySelector('.ph-bar').getBoundingClientRect().top - document.querySelector('.ph-tools').getBoundingClientRect().bottom
  }
}

describe('the Tools page\'s look', () => {
  it(`has targets of ${LEAST_TARGET_PX} px or more, no name cut and text that reads, in both themes`, async (t) => {
    const page = await openTools(t, Object.keys(MODES))
    await addContrastHelpers(page)
    await toolsPage(page).locator('.ph-fold-row').evaluateAll((nodes) => nodes.forEach((node) => node.click()))
    for (const height of PHONE_HEIGHTS) {
      await page.setViewportSize({ width: 412, height })
      for (const press of ['Edit', 'Done']) {
        await button(page, press).tap()
        assert.deepEqual(await page.evaluate(targetsInPage, LEAST_TARGET_PX), { small: [], cut: [], wide: [], gap: 0 }, `412x${height}, after ${press}`)
      }
    }
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme })
      await waitForTheme(page, colorScheme === 'dark')
      const texts = ['Edit', 'Digits', 'Wall'].map((name) => pinnedSection(page).getByRole('button', { name, exact: true }))
      const ratios = await Promise.all([...texts, foldRow(page, 'Sudoku')].map(textRatio))
      await search(page).fill('line')
      ratios.push(await textRatio(toolsPage(page).locator('.ph-found .ph-tool-more').first()), await textRatio(toolsPage(page).locator('.ph-preset').first()))
      assert.deepEqual(await page.evaluate(targetsInPage, LEAST_TARGET_PX), { small: [], cut: [], wide: [], gap: 0 }, `${colorScheme}, a search`)
      await button(page, 'Clear the search').tap()
      assert.ok(Math.min(...ratios) >= WCAG_AA_TEXT, `${colorScheme}: ${ratios}`)
    }
  })
})
