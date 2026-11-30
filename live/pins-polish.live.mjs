// Pins and presets made safe, stable and self-explaining: a preset load and a same-name save can be undone, a tool keeps
// its pin colour, the first four chips are labelled with their keys, the controls say what they do, and the pins reorder by
// dragging. The UI is found by role and accessible name; colours and storage are read as the page holds them.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { newBoardSolveLink, openSolvePage, setTool, useBrowser, waitForDesk, waitForTool, recentCard } from './page.mjs'
import { choosePreset, openList, PIN_TAB_SET, pinChips, pinChipTexts, pinnedCard, presetField, presetList, savePreset, withPinnedPage } from './pin-card.mjs'
import { settle } from './settle.mjs'

const browser = useBrowser()

const modeCard = (page) => page.getByRole('region', { name: 'Mode' })
const chipColours = (page) => pinChips(page).evaluateAll((nodes) => nodes.map((n) => n.style.getPropertyValue('--ui-pin-colour')))
const colourOfChip = async (page, name) => {
  const texts = await pinChipTexts(page)
  return (await chipColours(page))[texts.indexOf(name)]
}
const undoLine = (page) => pinnedCard(page).locator('.ui-preset-undo')
const toolNamed = (page, name) => page.evaluate((n) => {
  const tool = engine.listTools().find((t) => window.toolGuide.chipLabel(t) === n)
  return { mode: tool.mode, submode: tool.submode }
}, name)
const pinToolAt = async (page, index) => {
  const tool = await page.evaluate((i) => { const t = engine.listTools()[i]; return { mode: t.mode, submode: t.submode, name: window.toolGuide.chipLabel(t) } }, index)
  await setTool(page, { mode: tool.mode, submode: tool.submode })
  await modeCard(page).getByRole('button', { name: `Pin ${tool.name}`, exact: true }).click()
  return tool.name
}
const pinsSaved = (page) => page.evaluate(() => {
  const key = Object.keys(localStorage).find((k) => k.startsWith('chinstrap.pins:'))
  return JSON.parse(localStorage.getItem(key)).pins.map((p) => `${p.mode}/${p.submode ?? ''}`)
})

const linkHash = () => newBoardSolveLink(browser(), PIN_TAB_SET)
const inPinnedPage = (body) => withPinnedPage(browser, body)

describe('preset undo', () => {
  it('Undo after a load brings the earlier pins back', inPinnedPage(async (page) => {
    const earlier = await pinChipTexts(page)
    assert.equal(earlier.length, 3)
    await choosePreset(page, 'Slitherlink')
    assert.notDeepEqual(await settle(() => pinChipTexts(page), earlier), earlier, 'the preset replaced the pins')
    await undoLine(page).getByRole('button', { name: /^Undo/ }).click()
    assert.deepEqual(await settle(() => pinChipTexts(page), earlier), earlier)
  }))

  it('saving under an existing name offers an Undo that brings the earlier preset back', inPinnedPage(async (page) => {
    await savePreset(page, 'Mine')
    await pinnedCard(page).getByRole('button', { name: 'Unpin Surface' }).click()
    await savePreset(page, 'Mine')
    await undoLine(page).getByText(/Replaced/).waitFor()
    await undoLine(page).getByRole('button', { name: /^Undo/ }).click()
    await choosePreset(page, 'Mine')
    assert.deepEqual(await settle(() => pinChipTexts(page), ['Line > Normal', 'Sudoku > Corner', 'Surface']), ['Line > Normal', 'Sudoku > Corner', 'Surface'])
  }))

  it('the Deleted line clears when the list closes', inPinnedPage(async (page) => {
    await savePreset(page, 'Mine')
    await openList(page)
    await presetList(page).getByRole('button', { name: 'Delete preset Mine' }).click()
    await undoLine(page).getByText(/Deleted/).waitFor()
    await page.keyboard.press('Escape')
    await presetList(page).waitFor({ state: 'hidden' })
    assert.equal(await settle(() => undoLine(page).textContent(), ''), '')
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
    assert.equal(await settle(() => undoLine(page).textContent(), ''), '')
  })
})

describe('unpin undo', () => {
  const unpinLine = (page, name) => undoLine(page).getByText(`Unpinned ${name}.`)
  const undoButton = (page) => undoLine(page).getByRole('button', { name: /^Undo/ })

  it('the chip\'s minus offers an Undo that puts the pin back in its slot, with its key and colour', inPinnedPage(async (page) => {
    const names = await pinChipTexts(page)
    const colours = await chipColours(page)
    await pinnedCard(page).getByRole('button', { name: `Unpin ${names[1]}` }).click()
    await unpinLine(page, names[1]).waitFor()
    assert.equal((await pinChipTexts(page)).length, 2)
    await undoButton(page).click()
    assert.deepEqual(await settle(() => pinChipTexts(page), names), names)
    assert.deepEqual(await chipColours(page), colours)
    assert.deepEqual(await pinChips(page).locator('.ui-chip-num').allInnerTexts(), ['Z', 'X', 'C'])
  }))

  it('Unpin all is one Undo that brings every pin back in order', inPinnedPage(async (page) => {
    const names = await pinChipTexts(page)
    await pinnedCard(page).getByRole('button', { name: 'Unpin all' }).click()
    await undoLine(page).getByText(/Unpinned all/).waitFor()
    assert.equal((await pinChipTexts(page)).length, 0)
    await undoButton(page).click()
    assert.deepEqual(await settle(() => pinChipTexts(page), names), names)
  }))

  it('the Mode card\'s pin button offers the same Undo', inPinnedPage(async (page) => {
    const names = await pinChipTexts(page)
    await setTool(page, await toolNamed(page, names[0]))
    await modeCard(page).getByRole('button', { name: `Unpin ${names[0]}` }).click()
    await unpinLine(page, names[0]).waitFor()
    await undoButton(page).click()
    assert.deepEqual(await settle(() => pinChipTexts(page), names), names)
  }))

  it('Undo restores the pin\'s style', inPinnedPage(async (page) => {
    await page.evaluate(() => {
      const [first, second, third] = window.pinList.list.snapshot()
      window.pinList.list.replace([first, { ...second, style: 7 }, third])
    })
    const names = await pinChipTexts(page)
    const styles = () => page.evaluate(() => window.pinList.list.snapshot().map((p) => p.style))
    const before = await styles()
    assert.equal(before[1], 7)
    await pinnedCard(page).getByRole('button', { name: `Unpin ${names[1]}` }).click()
    await undoButton(page).click()
    assert.deepEqual(await settle(styles, before), before)
  }))

  it('Undo does not pin a tool twice when it was pinned again meanwhile', inPinnedPage(async (page) => {
    const names = await pinChipTexts(page)
    await pinnedCard(page).getByRole('button', { name: `Unpin ${names[0]}` }).click()
    await unpinLine(page, names[0]).waitFor()
    await setTool(page, await toolNamed(page, names[0]))
    await modeCard(page).getByRole('button', { name: `Pin ${names[0]}`, exact: true }).click()
    await undoButton(page).click()
    const after = await settle(() => pinChipTexts(page), [...names.slice(1), names[0]])
    assert.equal(after.length, 3)
  }))

  it('a chip drawn before a preset replaced the pins unpins its own tool and Undo restores it', inPinnedPage(async (page) => {
    const names = await pinChipTexts(page)
    await choosePreset(page, 'Puzzle defaults')
    await undoLine(page).getByText(/Loaded/).waitFor()
    await pinnedCard(page).getByRole('button', { name: `Unpin ${names[0]}` }).click()
    await unpinLine(page, names[0]).waitFor()
    assert.deepEqual(await settle(() => pinChipTexts(page), names.slice(1)), names.slice(1))
    await undoButton(page).click()
    assert.deepEqual(await settle(() => pinChipTexts(page), names), names)
  }))

  it('a click on the end edge of a chip\'s label picks the tool and never unpins', inPinnedPage(async (page) => {
    const main = pinChips(page).nth(2).locator('.ui-chip-main')
    const { width, height } = await main.boundingBox()
    await main.click({ position: { x: width - 1, y: height / 2 } })
    assert.equal((await pinChipTexts(page)).length, 3)
    assert.equal(await main.getAttribute('aria-pressed'), 'true')
    assert.equal(await undoLine(page).textContent(), '')
  }))

  it('the minus sits clear of the label and is still a fair target', inPinnedPage(async (page) => {
    const chip = pinChips(page).first()
    const main = await chip.locator('.ui-chip-main').boundingBox()
    const minus = await chip.locator('.ui-chip-unpin').boundingBox()
    assert.ok(minus.x - (main.x + main.width) >= 4, `${minus.x - (main.x + main.width)}px between label and minus`)
    assert.ok(minus.width >= 22 && minus.height >= 18, `the minus is ${minus.width} x ${minus.height}`)
  }))
})

describe('pin colours', () => {
  // Every tool the grid offers, far past any fixed list of colours.
  it('give every pin its own colour, however many there are', inPinnedPage(async (page) => {
    const count = await page.evaluate(() => { window.pinList.list.replace(engine.listTools()); return engine.listTools().length })
    assert.ok(count > 30, `${count} pins, well past a short palette`)
    assert.deepEqual(await settle(async () => (await chipColours(page)).length, count), count)
    const colours = await chipColours(page)
    assert.equal(new Set(colours).size, count, `${count} pins, ${new Set(colours).size} different colours`)
  }))

  it('keep a tool\'s colour when it is pinned again, though another tool was pinned meanwhile', inPinnedPage(async (page) => {
    await page.evaluate(() => window.pinList.list.replace(engine.listTools().slice(0, 8)))
    assert.deepEqual(await settle(async () => (await chipColours(page)).length, 8), 8)
    const names = await pinChipTexts(page)
    const before = await colourOfChip(page, names[2])
    await pinnedCard(page).getByRole('button', { name: `Unpin ${names[2]}` }).click()
    assert.deepEqual(await settle(async () => (await pinChipTexts(page)).length, 7), 7)
    await pinToolAt(page, 8)
    assert.deepEqual(await settle(async () => (await pinChipTexts(page)).length, 8), 8)
    await setTool(page, await toolNamed(page, names[2]))
    await modeCard(page).getByRole('button', { name: `Pin ${names[2]}`, exact: true }).click()
    assert.deepEqual(await settle(async () => (await pinChipTexts(page)).length, 9), 9)
    assert.equal(await colourOfChip(page, names[2]), before)
    const colours = await chipColours(page)
    assert.equal(new Set(colours).size, 9, `still nine different colours: ${colours}`)
  }))

  it('survive a preset load and the Puzzle defaults entry', inPinnedPage(async (page) => {
    const names = await pinChipTexts(page)
    const before = await chipColours(page)
    await choosePreset(page, 'Slitherlink')
    await undoLine(page).getByRole('button', { name: /^Undo/ }).click()
    assert.deepEqual(await settle(() => chipColours(page), before), before)
    await choosePreset(page, 'Slitherlink')
    assert.notDeepEqual(await settle(() => pinChipTexts(page), names), names, 'other pins are showing')
    await choosePreset(page, 'Puzzle defaults')
    assert.deepEqual(await settle(() => pinChipTexts(page), names), names)
    assert.deepEqual(await chipColours(page), before)
  }))

  // A stored value this code did not write must not reach a chip's colour: each of these is read as no colour for the tool.
  for (const colours of [null, 'red', { 'line/1': 1.5, 'sudoku/2': 'x', 'surface/': -1 }]) {
    it(`are real colours whatever a stored value holds: ${JSON.stringify(colours)}`, inPinnedPage(async (page) => {
      await page.evaluate((bad) => {
        const key = Object.keys(localStorage).find((k) => k.startsWith('chinstrap.pins:'))
        localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)), colours: bad }))
      }, colours)
      await page.reload()
      await waitForDesk(page)
      assert.deepEqual(await settle(async () => (await chipColours(page)).length, 3), 3)
      const drawn = await chipColours(page)
      assert.equal(drawn.every((c) => /^hsl\(\d/.test(c)), true, `colours: ${drawn}`)
      assert.equal(new Set(drawn).size, 3)
    }))
  }
})

describe('the chips', () => {
  it('label the first four Z, X, C and V and later ones with no key', inPinnedPage(async (page) => {
    await page.evaluate(() => window.pinList.list.replace(engine.listTools().slice(0, 6)))
    assert.deepEqual(await settle(async () => (await pinChips(page).count()), 6), 6)
    const keys = await pinChips(page).locator('.ui-chip-num').allInnerTexts()
    assert.deepEqual(keys, ['Z', 'X', 'C', 'V'])
  }))

  it('say Pin or Unpin in a title', inPinnedPage(async (page) => {
    assert.equal(await pinnedCard(page).getByRole('button', { name: 'Unpin Surface' }).getAttribute('title'), 'Unpin Surface')
    await setTool(page, { mode: 'wall', submode: null })
    assert.equal(await modeCard(page).getByRole('button', { name: 'Pin Wall' }).getAttribute('title'), 'Pin Wall')
  }))

  it('Recent chips have no tan bar', inPinnedPage(async (page) => {
    await setTool(page, { mode: 'wall', submode: null })
    await recentCard(page).getByRole('button', { name: 'Pin Wall' }).waitFor()
    const bar = await recentCard(page).locator('.ui-chip').first().evaluate((n) => getComputedStyle(n).borderLeftWidth)
    assert.equal(bar, '1px')
  }))

  it('have a hover state', inPinnedPage(async (page) => {
    const chip = pinChips(page).nth(1)
    const rest = await chip.evaluate((n) => getComputedStyle(n).backgroundColor)
    await chip.hover()
    assert.notEqual(await settle(() => chip.evaluate((n) => getComputedStyle(n).backgroundColor), rest), rest)
  }))

  it('an empty Pinned card says how to pin', inPinnedPage(async (page) => {
    await page.evaluate(() => window.pinList.list.replace([]))
    await pinnedCard(page).getByText(/pin button/i).waitFor()
  }))
})

describe('Settings', () => {
  it('has no Reset pins button', inPinnedPage(async (page) => {
    await page.getByRole('button', { name: 'Settings' }).click()
    await page.getByRole('button', { name: 'Reset layout' }).first().waitFor()
    assert.equal(await page.getByRole('button', { name: /Reset pins/ }).count(), 0)
  }))
})

describe('swatches', () => {
  const swatchGroup = (page) => modeCard(page).getByRole('group', { name: 'Style' }).getByRole('button')

  it('show the key that picks each, and twelve split six and six', inPinnedPage(async (page) => {
    await setTool(page, { mode: 'multicolor', submode: null })
    await waitForTool(page, { mode: 'multicolor', submode: null })
    await swatchGroup(page).first().waitFor()
    const texts = await swatchGroup(page).evaluateAll((nodes) => nodes.map((n) => n.textContent.trim()))
    assert.deepEqual(texts, ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '11', '12'])
    // The card lays out after the swatches appear, so the rows are read until they settle at six and six.
    const rowCounts = () => swatchGroup(page).evaluateAll((nodes) => {
      const rows = {}
      for (const n of nodes) { const top = Math.round(n.getBoundingClientRect().top); rows[top] = (rows[top] ?? 0) + 1 }
      return Object.keys(rows).map(Number).sort((x, y) => x - y).map((top) => rows[top])
    })
    assert.deepEqual(await settle(rowCounts, [6, 6]), [6, 6], 'swatches sit in two rows of six')
  }))

  it('are picked by the key they show', inPinnedPage(async (page) => {
    await setTool(page, { mode: 'surface', submode: null })
    await waitForTool(page, { mode: 'surface', submode: null })
    await swatchGroup(page).first().waitFor()
    const labels = await swatchGroup(page).evaluateAll((nodes) => nodes.map((n) => n.textContent.trim()))
    // Descending, and without 1: Penpa+ reads 1 then 2 pressed together as the twelfth colour.
    for (const key of labels.filter((l) => l.length === 1 && l !== '1').reverse()) {
      await page.keyboard.press(`Digit${key}`)
      const pressed = swatchGroup(page).and(page.locator('[aria-pressed="true"]'))
      assert.equal(await settle(async () => (await pressed.allInnerTexts()).map((t) => t.trim()), [key]).then((t) => t[0]), key, `key ${key} presses the swatch labelled ${key}`)
    }
  }))
})

describe('dragging a chip', () => {
  it('moves it, Z selects the moved tool, and the order survives a reload', inPinnedPage(async (page) => {
    const before = await pinChipTexts(page)
    const third = pinChips(page).nth(2)
    const first = pinChips(page).nth(0)
    const box = await first.boundingBox()
    await third.dragTo(first, { targetPosition: { x: 2, y: box.height / 2 } })
    const after = [before[2], before[0], before[1]]
    assert.deepEqual(await settle(() => pinChipTexts(page), after), after)
    await page.keyboard.press('KeyZ')
    await waitForTool(page, await toolNamed(page, before[2]))
    assert.equal((await pinsSaved(page)).length, 3)
    await page.reload()
    await waitForDesk(page)
    assert.deepEqual(await settle(() => pinChipTexts(page), after), after)
  }))
})

describe('a pin chip\'s tooltip', () => {
  const setShortcuts = (page, on) => page.evaluate((value) => engine.setSetting('shortcuts_enabled', value), on)
  const titles = (page) => pinChips(page).locator('.ui-chip-main').evaluateAll((nodes) => nodes.map((n) => n.title))
  // The tool's plain name, which a chip's title is when it has no key to name.
  const plainNames = (page) => page.evaluate(() => window.pinList.list.snapshot().map((pin) => window.toolGuide.tooltipAttrs(window.toolGuide.findTool(engine.listTools(), pin)).title))

  it('names the jump key with shortcuts on, and the hold key of a Sudoku tool', inPinnedPage(async (page) => {
    await setShortcuts(page, true)
    const [line, corner, surface] = await plainNames(page)
    await pinChips(page).first().locator('.ui-chip-main').hover()
    assert.deepEqual(await settle(() => titles(page), [`${line} (Z)`, `${corner} (X, hold Shift)`, `${surface} (C)`]),
      [`${line} (Z)`, `${corner} (X, hold Shift)`, `${surface} (C)`])
  }))

  it('drops the jump key but keeps the hold key once shortcuts go off', inPinnedPage(async (page) => {
    await setShortcuts(page, true)
    const [line, corner, surface] = await plainNames(page)
    await setShortcuts(page, false)
    for (const chip of await pinChips(page).all()) await chip.locator('.ui-chip-main').hover()
    assert.deepEqual(await titles(page), [line, `${corner} (hold Shift)`, surface])
  }))

  it('follows a pin to its new slot, and a fifth pin has no jump key', inPinnedPage(async (page) => {
    await setShortcuts(page, true)
    const [line, corner, surface] = await plainNames(page)
    await page.evaluate(() => window.pinList.list.replace(window.pinList.list.snapshot().reverse()))
    await pinChips(page).first().locator('.ui-chip-main').hover()
    assert.deepEqual(await settle(() => titles(page), [`${surface} (Z)`, `${corner} (X, hold Shift)`, `${line} (C)`]),
      [`${surface} (Z)`, `${corner} (X, hold Shift)`, `${line} (C)`])
    await page.evaluate(() => window.pinList.list.replace(engine.listTools().slice(0, 5)))
    assert.deepEqual(await settle(async () => (await pinChips(page).count()), 5), 5)
    const fifth = await page.evaluate(() => window.toolGuide.tooltipAttrs(window.toolGuide.findTool(engine.listTools(), window.pinList.list.snapshot()[4])).title)
    assert.equal((await titles(page))[4], fifth)
  }))

  it('is read again when a keyboard user focuses the chip', inPinnedPage(async (page) => {
    await setShortcuts(page, true)
    const [line] = await plainNames(page)
    await setShortcuts(page, false)
    await pinChips(page).first().locator('.ui-chip-main').focus()
    assert.equal((await titles(page))[0], line)
  }))
})
