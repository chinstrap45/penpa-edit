// The phone page's keypad and pinned modes, by touch. Live, since Node lays out no page, holds no finger down and opens no second page on
// what the first one saved.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readEngineState } from './canonical-state.mjs'
import { addContrastHelpers, afterChange, PENPA_ORIGIN, PHONE_HEIGHTS, textRatio, useBrowser, WCAG_AA_TEXT, DESK_SIZE } from './page.mjs'
import { boardLink, BOARDS, centreOfCell, checkLayout, columnsOf, key, keypad, layoutInPage, LEAST_KEY_PX, mode, modeNames, modes, MODES, openModes, openPhoneOnBoard, phoneLink, pick, place, sheet, sheetCount, tapCell, toolOf, touchOf, useTool, waitForBar, waitForTheme, withLastPins } from './phone-page.mjs'
import { pinLabels } from './pin-card.mjs'
import { settleTo } from './settle.mjs'

/* global engine */

const browser = useBrowser()
const open = (t, names, options) => openModes(t, browser(), names, options)

const spoken = (page, name) => mode(page, name).evaluate((node) => node.ariaLabel ?? node.textContent)
const keyNames = (page) => keypad(page).getByRole('button').evaluateAll((nodes) => nodes.map((node) => node.ariaLabel ?? node.textContent))
const DIGIT_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Letters', '0', 'Erase']
const answer = async (page) => (await page.evaluate(readEngineState)).pu_a
const numbers = async (page) => Object.values((await answer(page)).number).map(([text]) => text)

async function hold (page, name) {
  const { x, y, width, height } = await mode(page, name).boundingBox()
  const touch = await touchOf(page)
  await touch('touchStart', { x: x + width / 2, y: y + height / 2 })
  await page.getByRole('dialog').waitFor()
  await touch('touchEnd')
  await afterChange(page)
}

async function unpin (page, name) {
  await hold(page, name)
  await page.getByRole('dialog').getByRole('button', { name: 'Unpin' }).tap()
  await settleTo(() => sheetCount(page), 0)
}

describe('the keypad', () => {
  it('writes digits and letters in the selected cell, erases them, and Undo takes each back', async (t) => {
    const page = await open(t, ['Digits', 'Shade'])
    await pick(page, 'Digits')
    assert.deepEqual(await keyNames(page), DIGIT_KEYS)
    await tapCell(page, 2, 3)
    await key(page, '7').tap()
    await settleTo(() => numbers(page), ['7'])
    await key(page, 'Erase').tap()
    await settleTo(() => numbers(page), [])
    await key(page, 'Letters').tap()
    assert.equal((await keyNames(page)).join(''), 'ABCDEFGHIJKLMNOPQRSTUVWXYZNumber keysErase')
    await key(page, 'Z').tap()
    await settleTo(() => numbers(page), ['Z'])
    await key(page, 'Number keys').tap()
    assert.deepEqual(await keyNames(page), DIGIT_KEYS)
    for (const left of [[], ['7'], []]) {
      await place(page, 'Undo').tap()
      await settleTo(() => numbers(page), left)
    }
  })

  it('writes and erases with the Number tool too', async (t) => {
    const page = await open(t, ['Number'])
    await pick(page, 'Number')
    await tapCell(page, 0, 0)
    await key(page, '1').tap()
    await key(page, '2').tap()
    await settleTo(() => numbers(page), ['12'])
    await key(page, 'Erase').tap()
    await settleTo(() => numbers(page), [])
  })

  it('has a tool\'s twelve colours in its squares, and the next tap on the board has the one chosen', async (t) => {
    const page = await open(t, ['Shade', 'Digits'])
    await pick(page, 'Shade')
    assert.equal((await keyNames(page)).length, 12)
    await key(page, 'blue').tap()
    await settleTo(() => key(page, 'blue').getAttribute('aria-pressed'), 'true')
    await tapCell(page, 1, 1)
    assert.deepEqual(Object.values((await answer(page)).surface), [5])
  })

  it('colours the selected cell with Colours, and takes the colour off again', async (t) => {
    const page = await open(t, ['Colours'])
    await pick(page, 'Colours')
    await tapCell(page, 1, 1)
    await key(page, 'blue').tap()
    await settleTo(async () => Object.keys((await answer(page)).surface).length, 1)
    await key(page, 'blue').tap()
    await settleTo(async () => Object.keys((await answer(page)).surface).length, 0)
  })

  it('has a line\'s styles in its squares, and the next line is drawn in the one chosen', async (t) => {
    const page = await open(t, ['Wall'])
    await pick(page, 'Wall')
    await key(page, 'red').tap()
    await settleTo(() => key(page, 'red').getAttribute('aria-pressed'), 'true')
    const wanted = await page.evaluate(() => engine.listTools().find(({ mode }) => mode === 'wall').styles.find(({ name }) => name === 'red').style)
    assert.equal(await page.evaluate(() => engine.getTool().style), wanted)
  })

  it('has a shape\'s versions in its squares, places the one chosen and erases it', async (t) => {
    const page = await open(t, ['Star'])
    await pick(page, 'Star')
    await key(page, 'Version 2').tap()
    await settleTo(() => key(page, 'Version 2').getAttribute('aria-pressed'), 'true')
    await tapCell(page, 1, 1)
    const placed = async () => Object.values((await answer(page)).symbol).map(([version, name]) => [version, name])
    await settleTo(placed, [[2, 'star']])
    await key(page, 'Erase').tap()
    await settleTo(placed, [])
  })
})

describe('the marks of a combined tool', () => {
  const placed = async (page) => {
    const { symbol, surface, line } = await answer(page)
    return [...Object.values(symbol), ...Object.values(surface), ...Object.values(line)]
  }
  const nearEdge = async (page) => {
    const [a, b] = await Promise.all([centreOfCell(page, 1, 1), centreOfCell(page, 1, 2)])
    await page.touchscreen.tap(a.x + (b.x - a.x) * 0.4, a.y)
    await afterChange(page)
  }

  it('stand in the squares of Stars, and a tap places the one pressed where it belongs, clears it or replaces it', async (t) => {
    const page = await open(t, ['Stars', 'Digits'])
    assert.deepEqual(await keyNames(page), ['Star', '×', 'Dot', 'All in turn'])
    assert.equal(await spoken(page, 'Stars'), 'Stars', 'nothing is behind a second tap')
    const pressed = () => keypad(page).locator('[aria-pressed="true"]').evaluateAll((nodes) => nodes.map((node) => node.ariaLabel))
    assert.deepEqual(await pressed(), ['Star'])
    await nearEdge(page)
    await settleTo(() => placed(page), [[2, 'star', 2]])
    await key(page, '×').tap()
    await settleTo(pressed, ['×'])
    await nearEdge(page)
    await settleTo(() => placed(page), [[0, 'star', 2]])
    await place(page, 'Undo').tap()
    await settleTo(() => placed(page), [[2, 'star', 2]])
    await key(page, 'Dot').tap()
    await nearEdge(page)
    await settleTo(async () => (await placed(page)).length, 2)
    await pick(page, 'Digits')
    await pick(page, 'Stars')
    await settleTo(pressed, ['Dot'])
    await nearEdge(page)
    await settleTo(() => placed(page), [[2, 'star', 2]])
    await key(page, 'All in turn').tap()
    await tapCell(page, 1, 1)
    await settleTo(() => placed(page), [[0, 'star', 2]])
  })

  it('are laid by a dragged finger, or a ship end is made of the ship middle', async (t) => {
    const page = await open(t, ['Ships'])
    assert.deepEqual(await keyNames(page), ['Ship middle', 'Ship circle', 'Dot', 'Water', 'All in turn'])
    const touch = await touchOf(page)
    const drag = async (row) => {
      await touch('touchStart', await centreOfCell(page, row, 1))
      await touch('touchMove', await centreOfCell(page, row, 3))
      await touch('touchEnd')
      await afterChange(page)
    }
    await key(page, 'Water').tap()
    await drag(1)
    await settleTo(() => placed(page), Array(3).fill([7, 'battleship_B', 2]))
    await place(page, 'Undo').tap()
    await settleTo(() => placed(page), [])
    await key(page, 'Ship middle').tap()
    await drag(1)
    await settleTo(async () => (await placed(page)).map(([version]) => [3, 4, 5, 6].includes(version)), [true])
  })

  it('leave the line of Shade + line to a drag, with its colours behind a second tap', async (t) => {
    const page = await open(t, ['Shade + line', 'Digits'])
    assert.deepEqual(await keyNames(page), ['Shade', 'Dot', 'Edge ×', 'All in turn'])
    await key(page, 'Edge ×').tap()
    await nearEdge(page)
    await settleTo(() => placed(page), [98])
    await mode(page, 'Shade + line').tap()
    await key(page, 'red').tap()
    await settleTo(() => keyNames(page), ['Shade', 'Dot', 'Edge ×', 'All in turn'])
    const touch = await touchOf(page)
    await touch('touchStart', await centreOfCell(page, 3, 1))
    await touch('touchMove', await centreOfCell(page, 3, 3))
    await touch('touchEnd')
    const red = await page.evaluate(() => engine.getTool().style)
    await settleTo(async () => (await placed(page)).sort((a, b) => a - b), [red, red, 98])
  })
})

// Every key with a name under its picture whose name is not wholly on the key, or touches its picture; and the names.
function namedKeysInPage () {
  const keys = [...document.querySelectorAll('.ph-key.has-name')].map((key) => {
    const text = document.createRange()
    text.selectNodeContents(key.querySelector('.ph-key-name'))
    const [box, words, picture] = [key, text, key.querySelector('.ph-key-picture')].map((part) => part.getBoundingClientRect())
    const drawn = [...key.querySelectorAll('.ph-key-picture > *')].map((node) => node.getBoundingClientRect())
    const isWhole = words.left >= box.left + 1 && words.right <= box.right - 1 && words.top >= picture.bottom - 1 && words.bottom <= box.bottom && drawn.every(({ bottom }) => bottom <= picture.bottom + 1)
    return { name: text.toString().replaceAll('\u00ad', ''), label: key.ariaLabel, isWhole, hasPicture: picture.height >= 14 }
  })
  return { names: keys.map(({ name }) => name), labels: keys.map(({ label }) => label), wrong: keys.filter(({ isWhole, hasPicture }) => !isWhole || !hasPicture).map(({ name }) => name) }
}

// Runs `check(where)` at both heights in both themes.
async function inEachLook (page, check) {
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme })
    await waitForTheme(page, colorScheme === 'dark')
    for (const height of PHONE_HEIGHTS) {
      await page.setViewportSize({ width: 412, height })
      await waitForBar(page, height)
      await afterChange(page)
      await check(`${colorScheme}, 412x${height}`)
    }
  }
}

describe('the names on the keys', () => {
  for (const [board, fields] of [['9x9', { size: 9 }], ['10x20', { size: 10, rows: 20 }]]) {
    it(`stand under every mark of every combined tool, none cut, on keys of the size the digits have, on ${board}`, async (t) => {
      const page = await open(t, ['Digits', 'Shade'], { board: fields })
      await addContrastHelpers(page)
      const tools = await page.evaluate(() => engine.listTools().filter((tool) => engine.listMarks(tool).length).map(({ mode, submode }) => ({ mode, submode })))
      assert.equal(tools.length, 14)
      await inEachLook(page, async (where) => {
        await useTool(page, 'Digits')
        await afterChange(page)
        const { width } = await key(page, '1').boundingBox()
        for (const tool of tools) {
          await page.evaluate((next) => engine.setTool(next), tool)
          await afterChange(page)
          const { names, labels, wrong } = await page.evaluate(namedKeysInPage)
          assert.deepEqual(names, labels, `${where}, ${tool.submode}`)
          assert.equal(names.at(-1), 'All in turn')
          assert.deepEqual(wrong, [], `${where}, ${tool.submode}`)
          assert.equal((await key(page, 'All in turn').boundingBox()).width, width, where)
        }
        assert.ok(await textRatio(key(page, 'All in turn').locator('.ph-key-name')) >= WCAG_AA_TEXT, where)
      })
    })
  }

  it('tell the keys 5 to 0 of Darts apart, and each places its own', async (t) => {
    const page = await open(t, ['Digits'], { board: { size: 10, rows: 20 } })
    await page.evaluate(() => engine.setTool({ mode: 'symbol', submode: 'darts' }))
    await key(page, 'Version 5, ring 5').waitFor()
    await inEachLook(page, async (where) => {
      const { names, wrong } = await page.evaluate(namedKeysInPage)
      assert.deepEqual([names, wrong], [['ring 5', 'ring 6', 'ring 7', 'ring 8', 'ring 9', 'centre'], []], where)
    })
    await key(page, 'Version 7, ring 7').tap()
    await tapCell(page, 9, 5)
    await settleTo(async () => Object.values((await answer(page)).symbol).map(([version, name]) => [version, name]), [[7, 'darts']])
  })
})

describe('a tool with no keys', () => {
  const help = (page) => keypad(page).locator('.ph-use')

  it('says how it is used, with its tap and its drag and no word of a mouse, and a tool with keys says nothing', async (t) => {
    const page = await open(t, ['Digits'])
    const said = await page.evaluate(async () => {
      const said = []
      for (const tool of engine.listTools()) {
        engine.setTool({ mode: tool.mode, submode: tool.submode })
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        const pad = document.querySelector('.ph-pad')
        const text = pad.querySelector('.ph-use')?.innerText ?? ''
        said.push({ name: window.toolPictures.toolName(tool), keys: pad.querySelectorAll('.ph-key').length, text })
      }
      return said
    })
    assert.ok(said.length > 100, `${said.length} tools`)
    assert.deepEqual(said.filter(({ keys, text }) => (keys === 0) !== (text !== '')).map(({ name }) => name), [], 'keys and words, or neither')
    const texts = said.filter(({ text }) => text)
    assert.deepEqual(texts.map(({ name }) => name).sort(), ['Arrow', 'Bridges', 'Cell arrow', 'Circle arrow', 'Corner triangles', 'Edges + helper', 'Flick letter', 'Flick number', 'Frame', 'Polygon', 'Thermo', 'Thermo, no bulb'])
    assert.deepEqual(texts.filter(({ text }) => /click|right-|mouse|—/i.test(text)), [])
    const linesOf = (name) => texts.find((tool) => tool.name === name).text.split(/\n+/)
    assert.deepEqual(linesOf('Bridges'), ['Drag between cells: a bridge, again: double.', 'Tap: × in the cell → clear', 'Drag: bridge between cells → double → clear'])
    assert.deepEqual(linesOf('Edges + helper').map((line) => line.split(':')[0]), ['Drag along grid lines; a second helper line.', 'Drag'], 'a tap does nothing with it')
    assert.deepEqual(linesOf('Polygon').map((line) => line.split(':')[0]), ['Tap corner by corner to draw a polygon.', 'Tap'], 'a drag is only a tap')
  })

  for (const [board, fields] of [['9x9', { size: 9 }], ['10x20', { size: 10, rows: 20 }]]) {
    it(`says it in the keys' room, in text that reads, on ${board}`, async (t) => {
      const page = await open(t, ['Digits', 'Shade'], { board: fields })
      await addContrastHelpers(page)
      await inEachLook(page, async (where) => {
        for (const submode of ['thermo', 'squareframe', 'polygon']) {
          await page.evaluate((next) => engine.setTool({ mode: 'special', submode: next }), submode)
          await afterChange(page)
          assert.deepEqual(await keypad(page).evaluate((node) => [node.scrollHeight <= node.clientHeight, node.scrollWidth <= node.clientWidth]), [true, true], `${where}, ${submode}`)
        }
        assert.ok(await textRatio(help(page).locator('p').first()) >= WCAG_AA_TEXT, where)
      })
    })
  }
})

describe('a shape in sizes or colours', () => {
  const useShape = (page, submode) => page.evaluate((next) => engine.setTool({ mode: 'symbol', submode: next }), submode)
  const choicesIn = (page, name) => keypad(page).getByRole('group', { name, exact: true }).getByRole('button').evaluateAll((nodes) => nodes.map((node) => [node.textContent, node.ariaPressed]))

  it('has its sizes behind the second tap beside the layering, and the next one tapped is placed in the version chosen', async (t) => {
    const page = await open(t, ['Digits'], { board: { size: 9 } })
    await useShape(page, 'circle_M')
    await key(page, 'Version 2').tap()
    await settleTo(() => spoken(page, 'Circle M'), 'Circle M, tap for size and style')
    await mode(page, 'Circle M').tap()
    await settleTo(() => choicesIn(page, 'Size'), [['L', 'false'], ['M', 'true'], ['S', 'false'], ['XS', 'false']])
    assert.deepEqual((await choicesIn(page, 'Style')).length, 3, 'behind lines, in front of them, and On edges')
    await key(page, 'Circle L').tap()
    await settleTo(() => choicesIn(page, 'Size'), [['L', 'true'], ['M', 'false'], ['S', 'false'], ['XS', 'false']], 'the choices stay open')
    await settleTo(() => modeNames(page), ['Digits', 'Circle L'])
    await mode(page, 'Circle L').tap()
    await settleTo(() => key(page, 'Version 2').getAttribute('aria-pressed'), 'true')
    await tapCell(page, 1, 1)
    await settleTo(async () => Object.values((await answer(page)).symbol).map(([version, name]) => [version, name]), [[2, 'circle_L']])
  })

  it('leaves a pinned size as it is, which names its size, and stands beside it in another', async (t) => {
    const page = await open(t, ['Digits'], { board: { size: 9 } })
    await page.evaluate(() => window.pinList.list.replace([{ mode: 'symbol', submode: 'square_M', style: null }]))
    await useShape(page, 'square_M')
    await settleTo(() => modeNames(page), ['Square M'])
    await mode(page, 'Square M').tap()
    await key(page, 'Square XS').tap()
    await settleTo(() => modeNames(page), ['Square M', 'Square XS'])
    await mode(page, 'Square M').tap()
    await settleTo(() => page.evaluate(() => engine.getTool().submode), 'square_M')
    assert.deepEqual(await page.evaluate(() => window.pinList.list.snapshot().map(({ submode }) => submode)), ['square_M'])
  })

  it('shows its size on the mode in use where the name has no room, and all its choices without a scroll', async (t) => {
    const page = await open(t, ['Digits', 'Shade'], { board: { size: 10, rows: 20 } })
    await inEachLook(page, async (where) => {
      for (const [submode, name, heading, count] of [['square_M', 'Square M', 'Size', 5], ['battleship_B', 'Black ship', 'Colour', 6], ['arrow_B_B', 'Black fat arrow', 'Colour', 3], ['degital_B', 'Black segment digit', 'Colour', 4]]) {
        await useShape(page, submode)
        await mode(page, name).tap()
        await settleTo(async () => (await choicesIn(page, heading)).length, count, where)
        const { wrong } = await page.evaluate(namedKeysInPage)
        assert.deepEqual(wrong, [], `${where}, ${name}`)
        assert.equal(await keypad(page).evaluate((node) => node.scrollHeight <= node.clientHeight), true, `${where}, ${name}`)
      }
      await useShape(page, 'square_M')
      await settleTo(() => mode(page, 'Square M').innerText().then((text) => /\bM\b/.test(text)), true, where)
    })
  })
})

describe('a second tap on the mode in use', () => {
  it('is shown and spoken on a mode with choices only', async (t) => {
    const page = await open(t, ['Digits', 'Number', 'Shade', 'Line ×', 'Star'])
    const strips = () => modes(page).locator('.ph-strip').count()
    const WORDS = { Digits: ', tap for colour', Number: ', tap for style and orientation', Shade: '', 'Line ×': '', Star: ', tap for style' }
    for (const [name, words] of Object.entries(WORDS)) {
      await pick(page, name)
      await settleTo(() => spoken(page, name), name + words)
      assert.equal(await strips(), words ? 1 : 0, name)
    }
    assert.equal(await spoken(page, 'Digits'), 'Digits', 'a mode not in use names itself alone')
  })

  it('opens the colours of Digits, and choosing one brings the keys back with a mark of that colour', async (t) => {
    const page = await open(t, ['Digits', 'Shade'])
    await pick(page, 'Digits')
    const strip = () => mode(page, 'Digits').locator('.ph-strip').evaluate((node) => [getComputedStyle(node.querySelector('.ph-colour')).backgroundColor, node.classList.contains('is-open')])
    await mode(page, 'Digits').tap()
    await settleTo(() => spoken(page, 'Digits'), 'Digits, tap for the keys')
    assert.equal((await strip())[1], true, 'the arrow is turned')
    await key(page, 'On edges').tap()
    await settleTo(() => key(page, 'On edges').getAttribute('aria-pressed'), 'true')
    await key(page, 'red').tap()
    await settleTo(() => keyNames(page), DIGIT_KEYS)
    await settleTo(strip, ['rgb(255, 0, 0)', false])
    await tapCell(page, 0, 0)
    await key(page, '4').tap()
    await settleTo(async () => Object.values((await answer(page)).number).map(([text, style]) => [text, style]), [['4', 10]])

    await mode(page, 'Digits').tap()
    await mode(page, 'Digits').tap()
    await settleTo(() => keyNames(page), DIGIT_KEYS)
  })

  it('leaves the choices of Number open, which has two kinds, and another mode\'s tap closes them', async (t) => {
    const page = await open(t, ['Number', 'Digits'])
    await pick(page, 'Number')
    await mode(page, 'Number').tap()
    await key(page, 'red').tap()
    await key(page, 'up').tap()
    await settleTo(() => page.evaluate(() => engine.getOrientation()), 'U')
    assert.equal(await spoken(page, 'Number'), 'Number, tap for the keys')
    await pick(page, 'Digits')
    await settleTo(() => keyNames(page), DIGIT_KEYS)
  })
})

describe('the keys and modes', () => {
  for (const [name, board] of BOARDS) {
    it(`are squares of ${LEAST_KEY_PX} px or more on ${name}, four modes in one column and more in two, in both themes`, async (t) => {
      const page = await open(t, Object.keys(MODES).slice(0, 8), { board })
      await pick(page, 'Digits')
      await addContrastHelpers(page)
      for (const [count, columns] of [[8, 2], [5, 2], [4, 1]]) {
        await page.evaluate((tools) => window.pinList.list.replace(tools), Object.keys(MODES).slice(0, count).map(toolOf))
        await settleTo(async () => (await modeNames(page)).length, count)
        for (const colorScheme of ['light', 'dark']) {
          await page.emulateMedia({ colorScheme })
          await waitForTheme(page, colorScheme === 'dark')
          for (const height of PHONE_HEIGHTS) {
            await page.setViewportSize({ width: 412, height })
            await waitForBar(page, height)
            await afterChange(page)
            const layout = await page.evaluate(layoutInPage)
            const where = `${count} modes, ${colorScheme}, 412x${height}`
            assert.equal(layout.keys.length, 12, where)
            assert.equal(columnsOf(layout.modes), columns, where)
            checkLayout(layout, where)
            const all = [...layout.keys, ...layout.modes]
            const [before, after] = [Math.min(...all.map(({ left }) => left)), 412 - Math.max(...all.map(({ right }) => right))]
            assert.ok(Math.abs(before - after) <= 1, `${where}: ${before} px before the keys and ${after} after the modes`)
            assert.deepEqual([layout.pictureless, layout.cutNames], [[], []], `${where}: each mode has its picture whole and no name is cut`)
            if (name === '9x9') {
              assert.deepEqual(layout.nameless, [], `${where}: every name has room`)
            }
          }
          const ratios = await Promise.all([key(page, '1'), key(page, 'Letters'), mode(page, 'Digits').locator('.ph-mode-name'), mode(page, 'Shade').locator('.ph-mode-name')].map(textRatio))
          assert.ok(Math.min(...ratios) >= WCAG_AA_TEXT, `${colorScheme}: ${ratios}`)
        }
      }
    })
  }

  it('leave the letters the whole width, in squares as large', async (t) => {
    const page = await open(t, Object.keys(MODES).slice(0, 8), { board: { size: 10, rows: 20 } })
    await pick(page, 'Digits')
    await key(page, 'Letters').tap()
    const { modes: hidden, ...layout } = await page.evaluate(layoutInPage)
    assert.equal(layout.keys.length, 28)
    assert.deepEqual(hidden.filter(({ left, right }) => right > left), [], 'the modes are out of the way')
    checkLayout({ ...layout, modes: [] }, 'letters')
  })
})

describe('a held mode', () => {
  it('shows its name, Penpa+\'s and Unpin, and stays unpicked', async (t) => {
    const page = await open(t, ['Digits', 'Corner'])
    await pick(page, 'Digits')
    await hold(page, 'Corner')
    await sheet(page, 'Corner: Sudoku Corner').getByRole('button', { name: 'Unpin' }).waitFor()
    assert.equal(await mode(page, 'Digits').getAttribute('aria-pressed'), 'true')
    await page.keyboard.press('Escape')
    await settleTo(() => sheetCount(page), 0)
    assert.deepEqual(await modeNames(page), ['Digits', 'Corner'])
  })

  it('shows one name for a symbol, whose label on the desktop pages is another tool\'s name here', async (t) => {
    const page = await open(t, ['Digits', 'Star'])
    await hold(page, 'Star')
    await page.getByRole('dialog', { name: 'Star', exact: true }).getByRole('button', { name: 'Unpin' }).waitFor()
  })

  it('is no hold once the pointer has moved away', async (t) => {
    const page = await open(t, ['Digits', 'Corner'])
    const { x, y } = await mode(page, 'Digits').boundingBox()
    // A mouse: Chromium itself cancels a finger's press once it moves, which other browsers may not.
    await page.mouse.move(x + 10, y + 10)
    await page.mouse.down()
    await page.mouse.move(x + 10, y + 40)
    await page.waitForTimeout(await page.evaluate(() => 2 * window.boardTouch.HOLD_MS)) // longer than a hold: nothing opens
    await page.mouse.up()
    assert.equal(await sheetCount(page), 0)
  })

  it('unpins, with an Undo in its own place that covers no key and moves none, and the desktop page has the same pins', async (t) => {
    const names = ['Digits', 'Corner', 'Shade', 'Wall', 'Star']
    const page = await open(t, names, { board: { size: 10, rows: 20 } })
    await pick(page, 'Digits')
    const before = await page.evaluate(layoutInPage)
    await unpin(page, 'Corner')
    const undo = page.getByRole('button', { name: 'Undo unpin of Corner' })
    await undo.waitFor()
    const after = await page.evaluate(layoutInPage)
    assert.deepEqual(after.keys, before.keys)
    const [, gone] = before.modes
    assert.deepEqual(after.modes, before.modes.filter((box) => box !== gone))
    assert.deepEqual(await undo.evaluate((node) => {
      const { left, top, right, bottom } = node.getBoundingClientRect()
      return { left, top, right, bottom }
    }), gone)
    assert.deepEqual(await modeNames(page), ['Digits', 'Shade', 'Wall', 'Star'])
    await undo.tap()
    await settleTo(() => modeNames(page), names)
    await settleTo(() => undo.count(), 0)

    await unpin(page, 'Wall')
    await mode(page, 'Shade').tap()
    await key(page, 'blue').tap()
    await settleTo(() => page.evaluate(() => window.pinList.list.snapshot().find(({ mode: name }) => name === 'surface').style), 5)
    const desktop = await page.context().newPage()
    await desktop.setViewportSize(DESK_SIZE.viewport)
    await desktop.goto(`${PENPA_ORIGIN}/solve.html${await boardLink(browser(), { size: 10, rows: 20 })}`)
    await settleTo(() => pinLabels(desktop), ['Sudoku Normal', 'Sudoku Corner', 'Surface', 'Stars'])
    assert.equal(await desktop.evaluate(() => window.pinList.list.at(2).style), 5, 'with the colour chosen on the phone')
  })

  it('takes a ninth pin into the eighth place once its Undo is gone', async (t) => {
    const names = Object.keys(MODES)
    const page = await open(t, names)
    await pick(page, 'Corner')
    await page.clock.install()
    await unpin(page, 'Digits')
    assert.equal((await modeNames(page)).length, 7)
    await page.clock.runFor(9000)
    await settleTo(() => modeNames(page), names.slice(1))
  })
})

describe('a tool in use that is not pinned', () => {
  it('stands after the pins while it is in use, with its choices behind a second tap', async (t) => {
    const page = await open(t, ['Digits', 'Shade'])
    await useTool(page, 'Number')
    await settleTo(() => modeNames(page), ['Digits', 'Shade', 'Number'])
    assert.equal(await spoken(page, 'Number'), 'Number, tap for style and orientation')
    await mode(page, 'Number').tap()
    await key(page, 'red').tap()
    await settleTo(() => key(page, 'red').getAttribute('aria-pressed'), 'true')
    await pick(page, 'Digits')
    await settleTo(() => modeNames(page), ['Digits', 'Shade'])
  })

  it('takes the eighth place of a full set, a later pin too, and holding it offers to pin it', async (t) => {
    const names = Object.keys(MODES)
    const page = await open(t, names)
    await useTool(page, names[8])
    await settleTo(() => modeNames(page), [...names.slice(0, 7), names[8]])
    await page.evaluate((pins) => window.pinList.list.replace(pins), names.slice(0, 2).map(toolOf))
    await settleTo(() => modeNames(page), [...names.slice(0, 2), names[8]])
    await hold(page, names[8])
    await page.getByRole('dialog').getByRole('button', { name: 'Pin', exact: true }).tap()
    await settleTo(() => page.evaluate(() => window.pinList.list.length), 3)
    await pick(page, names[0])
    assert.deepEqual(await modeNames(page), [...names.slice(0, 2), names[8]])
  })
})

describe('a puzzle with an answer check', () => {
  it('opens with an edge tool in front of the pins last used, which a tap picks, and which stays gone once unpinned', async (t) => {
    const link = await phoneLink(browser(), { checks: ['sol_loopedge_exact'] })
    const page = await openPhoneOnBoard(t, browser(), link, { setup: withLastPins(['Shade', 'Digits']) })
    await useTool(page, 'Shade')
    await settleTo(() => modeNames(page), ['Edges', 'Shade', 'Digits'])
    await pick(page, 'Edges')
    const right = await page.evaluate(() => engine.getTool())
    assert.deepEqual([right.mode, right.submode], ['lineE', '1'])
    await unpin(page, 'Edges')
    await page.reload()
    await page.evaluate(() => window.phoneReady)
    await settleTo(async () => (await page.evaluate(() => window.pinList.list.snapshot().map(({ mode }) => mode))), ['surface', 'sudoku'])
  })
})

describe('the pinned modes', () => {
  it('keep a colour each: a mode picked again has the one last chosen for it', async (t) => {
    const page = await open(t, ['Digits', 'Corner'])
    await pick(page, 'Digits')
    await mode(page, 'Digits').tap()
    await key(page, 'red').tap()
    const styleNow = () => page.evaluate(() => engine.getTool().style)
    await settleTo(styleNow, 10)
    await pick(page, 'Corner')
    await mode(page, 'Corner').tap()
    await key(page, 'green').tap()
    await settleTo(styleNow, 2)
    await pick(page, 'Digits')
    await settleTo(styleNow, 10)
    await pick(page, 'Corner')
    await settleTo(styleNow, 2)
  })

  it('say when they cannot be saved, with the keys as large as they must be', async (t) => {
    const page = await open(t, Object.keys(MODES).slice(0, 8), { board: { size: 10, rows: 20 } })
    await pick(page, 'Digits')
    await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('stubbed', 'QuotaExceededError') } })
    await unpin(page, 'Star')
    await page.getByRole('alert').getByText('Your pinned modes are not being saved in this browser.').waitFor()
    await afterChange(page)
    const layout = await page.evaluate(layoutInPage)
    const note = await page.getByRole('alert').boundingBox()
    checkLayout({ ...layout, top: note.y + note.height }, 'with the note')
  })
})
