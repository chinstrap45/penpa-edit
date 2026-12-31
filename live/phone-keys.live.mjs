// The phone page's keypad and pinned modes, by touch. Live, since Node lays out no page, holds no finger down and opens no second page on
// what the first one saved.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readEngineState } from './canonical-state.mjs'
import { addContrastHelpers, afterChange, PENPA_ORIGIN, PHONE_HEIGHTS, textRatio, useBrowser, WCAG_AA_TEXT, DESK_SIZE } from './page.mjs'
import { boardLink, BOARDS, centreOfCell, checkLayout, columnsOf, inEachLook, key, keypad, layoutInPage, LEAST_KEY_PX, mode, modeNames, modes, MODES, namedKeysInPage, openModes, openPhone, openPhoneOnBoard, phoneLink, pick, place, pressBack, sheet, sheetCount, tapCell, toolOf, touchOf, useTool, waitForBar, waitForTheme, withLastPins } from './phone-page.mjs'
import { pinLabels } from './pin-card.mjs'
import { settleTo } from './settle.mjs'

/* global engine */

const browser = useBrowser()
const open = (names, options) => openModes(browser(), names, options)

const spoken = (page, name) => mode(page, name).evaluate((node) => node.ariaLabel ?? node.textContent)
const keyNames = (page) => keypad(page).getByRole('button').evaluateAll((nodes) => nodes.map((node) => node.ariaLabel ?? node.textContent))
const DIGIT_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'abc, letters', '0', 'Erase']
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

// Runs `check` in each theme at each height the page is made for.
async function eachScreen (page, check) {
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

// Until the Undo of an unpin is gone. The page's clock is installed.
async function endOffer (page) {
  await page.clock.runFor(await page.evaluate(() => window.uiKit.NOTICE_VISIBLE_MS) + 1)
}

// The page as it opens on a 9x9 board, with the modes named as its pins.
const openPinned = async (names, options) => openPhone(browser(), await boardLink(browser(), { size: 9 }), { setup: withLastPins(names), ...options })

describe('the keypad', () => {
  it('writes digits and letters in the selected cell, erases them, and Undo takes each back', async () => {
    const page = await open(['Digits', 'Shade'])
    await pick(page, 'Digits')
    assert.deepEqual(await keyNames(page), DIGIT_KEYS)
    await tapCell(page, 2, 3)
    await key(page, '7').tap()
    await settleTo(() => numbers(page), ['7'])
    await key(page, 'Erase').tap()
    await settleTo(() => numbers(page), [])
    await key(page, 'abc, letters').tap()
    assert.equal((await keyNames(page)).join(''), 'ABCDEFGHIJKLMNOPQRSTUVWXYZ123, number keysErase')
    await key(page, 'Z').tap()
    await settleTo(() => numbers(page), ['Z'])
    await key(page, '123, number keys').tap()
    assert.deepEqual(await keyNames(page), DIGIT_KEYS)
    for (const left of [[], ['7'], []]) {
      await place(page, 'Undo').tap()
      await settleTo(() => numbers(page), left)
    }
  })

  it('writes and erases with the Number tool too', async () => {
    const page = await open(['Number'])
    await pick(page, 'Number')
    await tapCell(page, 0, 0)
    await key(page, '1').tap()
    await key(page, '2').tap()
    await settleTo(() => numbers(page), ['12'])
    await key(page, 'Erase').tap()
    await settleTo(() => numbers(page), [])
  })

  it('has a tool\'s twelve colours in its squares, and the next tap on the board has the one chosen', async () => {
    const page = await open(['Shade', 'Digits'])
    await pick(page, 'Shade')
    assert.equal((await keyNames(page)).length, 12)
    await key(page, 'blue').tap()
    await settleTo(() => key(page, 'blue').getAttribute('aria-pressed'), 'true')
    await tapCell(page, 1, 1)
    assert.deepEqual(Object.values((await answer(page)).surface), [5])
  })

  it('colours the selected cell with Colours, and takes the colour off again', async () => {
    const page = await open(['Colours'])
    await pick(page, 'Colours')
    await tapCell(page, 1, 1)
    await key(page, 'blue').tap()
    await settleTo(async () => Object.keys((await answer(page)).surface).length, 1)
    await key(page, 'blue').tap()
    await settleTo(async () => Object.keys((await answer(page)).surface).length, 0)
  })

  it('has a line\'s styles in its squares, and the next line is drawn in the one chosen', async () => {
    const page = await open(['Wall'])
    await pick(page, 'Wall')
    await key(page, 'red').tap()
    await settleTo(() => key(page, 'red').getAttribute('aria-pressed'), 'true')
    const wanted = await page.evaluate(() => engine.listTools().find(({ mode }) => mode === 'wall').styles.find(({ name }) => name === 'red').style)
    assert.equal(await page.evaluate(() => engine.getTool().style), wanted)
  })

  it('has a shape\'s versions in its squares, places the one chosen and erases it', async () => {
    const page = await open(['Star'])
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

describe('the keypad across an update', () => {
  it('keeps the node of each of its twelve keys when a digit is typed', async () => {
    const page = await open(['Digits'])
    await tapCell(page, 2, 3)
    await keypad(page).evaluate((node) => { window.keysBefore = [...node.querySelectorAll('button')] })
    await key(page, '7').tap()
    await settleTo(() => numbers(page), ['7'])
    await afterChange(page)
    assert.deepEqual(await keypad(page).evaluate((node) => [...node.querySelectorAll('button')].map((each, i) => each === window.keysBefore[i])), Array(12).fill(true))
  })

  it('keeps the focus on the key of the same name in another tool\'s keys, and takes it when there is none', async () => {
    const page = await open(['Digits'])
    const focused = () => page.evaluate(() => document.activeElement.ariaLabel ?? document.activeElement.textContent)
    await key(page, 'Erase').focus()
    await useTool(page, 'Star')
    await key(page, 'Version 2').waitFor()
    assert.equal(await focused(), 'Erase')
    await key(page, 'Version 2').focus()
    await useTool(page, 'Shade')
    await key(page, 'blue').waitFor()
    assert.equal(await focused(), 'Keypad')
  })

  it('keeps the focus on the letters key, which moves among the keys it opens and closes', async () => {
    const page = await open(['Number'])
    const focused = () => page.evaluate(() => document.activeElement.ariaLabel)
    for (const [from, to] of [['abc, letters', '123, number keys'], ['123, number keys', 'abc, letters']]) {
      await key(page, from).focus()
      await page.keyboard.press('Enter')
      await key(page, to).waitFor()
      assert.equal(await focused(), to)
    }
  })

  it('keeps its scroll when a choice that leaves the choices open is made', async () => {
    const page = await open(['Number'])
    await mode(page, 'Number').tap()
    await key(page, 'red').waitFor()
    const scrolled = await keypad(page).evaluate((node) => {
      node.scrollTop = node.scrollHeight
      return node.scrollTop
    })
    assert.ok(scrolled > 0, 'the choices of Number do not all fit')
    await keypad(page).getByRole('button', { name: 'up', exact: true }).evaluate((node) => node.click())
    await settleTo(() => page.evaluate(() => engine.getOrientation()), 'U')
    await afterChange(page)
    assert.equal(await keypad(page).evaluate((node) => node.scrollTop), scrolled)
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

  it('stand in the squares of Stars, and a tap places the one pressed where it belongs, clears it or replaces it', async () => {
    const page = await open(['Stars', 'Digits'])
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

  it('are laid by a dragged finger, or a ship end is made of the ship middle', async () => {
    const page = await open(['Ships'])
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

  it('leave the line of Shade + line to a drag, with its colours behind a second tap', async () => {
    const page = await open(['Shade + line', 'Digits'])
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

describe('the names on the keys', () => {
  it('stand under the marks, none cut, on keys of the size the digits have', async () => {
    const page = await open(['Digits', 'Shade'], { board: { size: 10, rows: 20 } })
    await addContrastHelpers(page)
    await inEachLook(page, async (where) => {
      await useTool(page, 'Digits')
      await afterChange(page)
      const { width } = await key(page, '1').boundingBox()
      for (const [submode, wanted] of [['linedir', ['Edge ×', 'Arrowhead', 'All in turn']], ['edgexoi', ['Yellow', 'Second colour', 'Edge ×', 'All in turn']], ['battleship', ['Ship middle', 'Ship circle', 'Dot', 'Water', 'All in turn']]]) {
        await page.evaluate((next) => engine.setTool({ mode: 'combi', submode: next }), submode)
        await afterChange(page)
        const { names, labels, wrong } = await page.evaluate(namedKeysInPage)
        assert.deepEqual([names, labels, wrong], [wanted, wanted, []], `${where}, ${submode}`)
        assert.equal((await key(page, 'All in turn').boundingBox()).width, width, where)
      }
      assert.ok(await textRatio(key(page, 'All in turn').locator('.ph-key-name')) >= WCAG_AA_TEXT, where)
    })
  })

  it('tell the keys 5 to 0 of Darts apart, and each places its own', async () => {
    const page = await open(['Digits'], { board: { size: 10, rows: 20 } })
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

  it('says how it is used, with its tap and its drag where it has them, and a tool with keys says nothing', async () => {
    const page = await open(['Digits'])
    const said = async (mode, submode) => {
      await page.evaluate((tool) => engine.setTool(tool), { mode, submode })
      await afterChange(page)
      return await help(page).locator('p').allInnerTexts()
    }
    assert.deepEqual(await said('combi', 'hashi'), ['Drag between cells: a bridge, again: double.', 'Tap: × in the cell → clear', 'Drag: bridge between cells → double → clear'])
    assert.deepEqual((await said('combi', 'edgesub')).map((line) => line.split(':')[0]), ['Drag along grid lines; a second helper line.', 'Drag'], 'a tap does nothing with it')
    assert.deepEqual((await said('special', 'polygon')).map((line) => line.split(':')[0]), ['Tap corner by corner to draw a polygon.', 'Tap'], 'a drag is only a tap')
    for (const [mode, submode] of [['sudoku', '1'], ['surface', null], ['combi', 'star'], ['symbol', 'star']]) {
      assert.deepEqual(await said(mode, submode), [], `${mode} has keys`)
    }
  })

  for (const [board, fields] of [['9x9', { size: 9 }], ['10x20', { size: 10, rows: 20 }]]) {
    it(`says it in the keys' room, in text that reads, on ${board}`, async () => {
      const page = await open(['Digits', 'Shade'], { board: fields })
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

  it('has its sizes behind the second tap beside the layering, and the next one tapped is placed in the version chosen', async () => {
    const page = await open(['Digits'], { board: { size: 9 } })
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

  it('leaves a pinned size as it is, which names its size, and stands beside it in another', async () => {
    const page = await open(['Digits'], { board: { size: 9 } })
    await page.evaluate(() => window.pinList.list.replace([{ mode: 'symbol', submode: 'square_M', style: null }]))
    await useShape(page, 'square_M')
    await settleTo(() => modeNames(page), ['Square M', 'Digits'])
    await mode(page, 'Square M').tap()
    await key(page, 'Square XS').tap()
    await settleTo(() => modeNames(page), ['Square M', 'Digits', 'Square XS'])
    await mode(page, 'Square M').tap()
    await settleTo(() => page.evaluate(() => engine.getTool().submode), 'square_M')
    assert.deepEqual(await page.evaluate(() => window.pinList.list.snapshot().map(({ submode }) => submode)), ['square_M'])
  })

  it('shows its size on the mode in use where the name has no room, and all its choices without a scroll', async () => {
    const page = await open(['Digits', 'Shade'], { board: { size: 10, rows: 20 } })
    await inEachLook(page, async (where) => {
      for (const [submode, name, heading, count] of [['square_M', 'Square M', 'Size', 5], ['battleship_B', 'Black ship', 'Colour', 6], ['arrow_B_B', 'Black fat arrow', 'Colour', 3], ['degital_B', 'Black segment digit', 'Colour', 4]]) {
        await useShape(page, submode)
        await mode(page, name).tap()
        await settleTo(async () => (await choicesIn(page, heading)).length, count, where)
        const { wrong } = await page.evaluate(namedKeysInPage)
        assert.deepEqual(wrong, [], `${where}, ${name}`)
        assert.equal(await keypad(page).evaluate((node) => node.scrollHeight <= node.clientHeight), true, `${where}, ${name}`)
      }
    })
  })

  it('names its size on its button where the name has no room, pinned or in use, and is one of the tools just used in any size', async () => {
    const page = await open(['Digits', 'Corner', 'Shade', 'Wall'], { board: { size: 10, rows: 20 } })
    const shown = (name) => mode(page, name).evaluate((node) => {
      const size = node.querySelector('.ph-mode-size')
      const box = size.getBoundingClientRect()
      const [frame, bar] = [node, node.querySelector('.ph-strip')].map((part) => part?.getBoundingClientRect())
      return node.querySelector('.ph-mode-name').checkVisibility() ? node.querySelector('.ph-mode-name').textContent : size.checkVisibility() && box.bottom <= (bar?.top ?? frame.bottom) ? size.textContent : 'cut'
    })
    await page.evaluate(() => window.pinList.list.replace(['hexpoint_M', 'square_LL', 'diamond_M', 'square_M', 'triup_S'].map((submode) => ({ mode: 'symbol', submode, style: null }))))
    await useShape(page, 'square_M')
    await inEachLook(page, async (where) => {
      for (const [name, size] of [['Square M', 'M'], ['Square XL', 'XL'], ['Hexagon point M', 'M'], ['Triangle up S', 'S']]) {
        const text = await shown(name)
        assert.ok([size, name].includes(text.replaceAll('\u00ad', '')), `${where}, ${name}: ${text}`)
      }
      assert.equal(await shown('Square M'), 'M', where)
    })
    await page.evaluate((tools) => window.pinList.list.replace(tools), [toolOf('Digits')])
    for (const size of ['L', 'XS']) {
      await useShape(page, size === 'L' ? 'square_L' : 'square_SS')
      await settleTo(() => modeNames(page), ['Digits', `Square ${size}`])
    }
  })
})

describe('a second tap on the mode in use', () => {
  it('is shown and spoken on a mode with choices only', async () => {
    const page = await open(['Digits', 'Number', 'Shade', 'Line ×', 'Star'])
    const strips = () => modes(page).locator('.ph-strip').count()
    const WORDS = { Digits: ', tap for colour', Number: ', tap for style and orientation', Shade: '', 'Line ×': '', Star: ', tap for style' }
    for (const [name, words] of Object.entries(WORDS)) {
      await pick(page, name)
      await settleTo(() => spoken(page, name), name + words)
      assert.equal(await strips(), words ? 1 : 0, name)
    }
    assert.equal(await spoken(page, 'Digits'), 'Digits', 'a mode not in use names itself alone')
  })

  it('opens the colours of Digits, and choosing one brings the keys back with a mark of that colour', async () => {
    const page = await open(['Digits', 'Shade'])
    await pick(page, 'Digits')
    const strip = () => mode(page, 'Digits').locator('.ph-strip').evaluate((node) => [getComputedStyle(node.querySelector('.ph-colour')).backgroundColor, node.classList.contains('is-open')])
    await mode(page, 'Digits').tap()
    await settleTo(() => spoken(page, 'Digits'), 'Digits, tap for the keys')
    assert.equal((await strip())[1], true, 'the arrow is turned')
    await key(page, 'Draw on edges').tap()
    await settleTo(() => key(page, 'Draw on edges').getAttribute('aria-pressed'), 'true')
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

  it('leaves the choices of Number open, which has two kinds, and another mode\'s tap closes them', async () => {
    const page = await open(['Number', 'Digits'])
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
    it(`are squares of ${LEAST_KEY_PX} px or more on ${name}, four modes in one column and more in two, in both themes`, async () => {
      const page = await open(Object.keys(MODES).slice(0, 8), { board })
      await pick(page, 'Digits')
      await addContrastHelpers(page)
      for (const [count, columns] of [[8, 2], [5, 2], [4, 1]]) {
        await page.evaluate((tools) => window.pinList.list.replace(tools), Object.keys(MODES).slice(0, count).map(toolOf))
        await settleTo(async () => (await modeNames(page)).length, count)
        await eachScreen(page, async (screen) => {
          const layout = await page.evaluate(layoutInPage)
          const where = `${count} modes, ${screen}`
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
          const ratios = await Promise.all([key(page, '1'), key(page, 'abc, letters'), mode(page, 'Digits').locator('.ph-mode-name'), mode(page, 'Shade').locator('.ph-mode-name')].map(textRatio))
          assert.ok(Math.min(...ratios) >= WCAG_AA_TEXT, `${where}: ${ratios}`)
        })
      }
    })
  }

  it('leave the letters the whole width, in squares as large', async () => {
    const page = await open(Object.keys(MODES).slice(0, 8), { board: { size: 10, rows: 20 } })
    await pick(page, 'Digits')
    await key(page, 'abc, letters').tap()
    const { modes: hidden, ...layout } = await page.evaluate(layoutInPage)
    assert.equal(layout.keys.length, 28)
    assert.deepEqual(hidden.filter(({ left, right }) => right > left), [], 'the modes are out of the way')
    checkLayout({ ...layout, modes: [] }, 'letters')
  })
})

describe('a held mode', () => {
  it('shows its name, Penpa+\'s and Unpin, and stays unpicked', async () => {
    const page = await open(['Digits', 'Corner'])
    await pick(page, 'Digits')
    await hold(page, 'Corner')
    await sheet(page, 'Corner: Sudoku Corner').getByRole('button', { name: 'Unpin' }).waitFor()
    assert.equal(await mode(page, 'Digits').getAttribute('aria-pressed'), 'true')
    await page.keyboard.press('Escape')
    await settleTo(() => sheetCount(page), 0)
    assert.deepEqual(await modeNames(page), ['Digits', 'Corner'])
  })

  it('shows one name for a symbol, whose label on the desktop pages is another tool\'s name here', async () => {
    const page = await open(['Digits', 'Star'])
    await hold(page, 'Star')
    await page.getByRole('dialog', { name: 'Star', exact: true }).getByRole('button', { name: 'Unpin' }).waitFor()
  })

  it('is no hold once the pointer has moved away', async () => {
    const page = await open(['Digits', 'Corner'])
    const { x, y } = await mode(page, 'Digits').boundingBox()
    // A mouse: Chromium itself cancels a finger's press once it moves, which other browsers may not.
    await page.mouse.move(x + 10, y + 10)
    await page.mouse.down()
    await page.mouse.move(x + 10, y + 40)
    await page.waitForTimeout(await page.evaluate(() => 2 * window.boardTouch.HOLD_MS)) // longer than a hold: nothing opens
    await page.mouse.up()
    assert.equal(await sheetCount(page), 0)
  })

  it('unpins, with an Undo in its own place that covers no key and moves none, and the desktop page has the same pins', async () => {
    const names = ['Digits', 'Corner', 'Shade', 'Wall', 'Star']
    const page = await open(names, { board: { size: 10, rows: 20 } })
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

  it('takes a ninth pin into the eighth place once its Undo is gone', async () => {
    const names = Object.keys(MODES)
    const page = await open(names)
    await pick(page, 'Corner')
    await page.clock.install()
    await unpin(page, 'Digits')
    assert.equal((await modeNames(page)).length, 7)
    await endOffer(page)
    await settleTo(() => modeNames(page), names.slice(1))
  })
})

const pinned = (page) => page.evaluate(() => window.pinList.list.snapshot().map(window.toolGuide.toolKey))
// The first key and every mode: how many keys there are is the tool's.
const boxesOf = async (page) => {
  const { keys: [firstKey], modes } = await page.evaluate(layoutInPage)
  return { firstKey, modes }
}

describe('the tools used that are not pinned', () => {
  it('stay after the pins once another is picked, unpinned, and picking one moves nothing', async () => {
    const page = await open(['Digits', 'Shade'])
    await useTool(page, 'Number')
    await settleTo(() => modeNames(page), ['Digits', 'Shade', 'Number'])
    assert.equal(await spoken(page, 'Number'), 'Number, tap for style and orientation')
    await mode(page, 'Number').tap()
    await key(page, 'red').tap()
    await settleTo(() => key(page, 'red').getAttribute('aria-pressed'), 'true')
    const red = await page.evaluate(() => engine.getTool().style)
    await afterChange(page)
    await useTool(page, 'Wall')
    const all = ['Digits', 'Shade', 'Number', 'Wall']
    await settleTo(() => modeNames(page), all)
    await eachScreen(page, async (screen) => {
      const before = await boxesOf(page)
      for (const name of ['Digits', 'Wall', 'Number', 'Shade']) {
        await pick(page, name)
        assert.deepEqual(await modeNames(page), all, `${name}, ${screen}`)
        assert.deepEqual(await boxesOf(page), before, `${name}, ${screen}`)
      }
    })
    await pick(page, 'Number')
    assert.equal(await page.evaluate(() => engine.getTool().style), red)
    assert.deepEqual(await pinned(page), [MODES.Digits, MODES.Shade])
    const desktop = await page.context().newPage()
    await desktop.setViewportSize(DESK_SIZE.viewport)
    await desktop.goto(`${PENPA_ORIGIN}/solve.html${await boardLink(browser(), { size: 9 })}`)
    await settleTo(() => pinLabels(desktop), ['Sudoku Normal', 'Surface'])
  })

  it('keep a colour each, also two of one mode', async () => {
    const page = await open(['Shade'])
    const styleNow = () => page.evaluate(() => engine.getTool().style)
    await useTool(page, 'Corner')
    await settleTo(() => modeNames(page), ['Shade', 'Corner'])
    await useTool(page, 'Digits')
    await settleTo(() => modeNames(page), ['Shade', 'Corner', 'Digits'])
    const chosen = {}
    for (const [name, colour] of [['Corner', 'green'], ['Digits', 'red']]) {
      await pick(page, name)
      await mode(page, name).tap()
      await key(page, colour).tap()
      chosen[name] = await styleNow()
    }
    assert.notEqual(chosen.Corner, chosen.Digits)
    for (const name of ['Corner', 'Digits']) {
      await pick(page, name)
      await settleTo(styleNow, chosen[name], name)
    }
  })

  it('keep a colour chosen just before another tool is picked', async () => {
    const page = await open(['Shade'])
    const styleNow = () => page.evaluate(() => engine.getTool().style)
    await useTool(page, 'Stars')
    await settleTo(() => modeNames(page), ['Shade', 'Stars'])
    await useTool(page, 'Line ×')
    await settleTo(() => mode(page, 'Line ×').getAttribute('aria-pressed'), 'true')
    const before = await styleNow()
    // In one task, so the page has not yet been told of the colour when the tool is left.
    const red = await page.evaluate(() => {
      document.querySelector('.ph-key[aria-label="red"]').click()
      const { style } = engine.getTool()
      document.querySelector('.ph-mode[aria-label="Stars"]').click()
      return style
    })
    assert.notEqual(red, before)
    await settleTo(() => mode(page, 'Stars').getAttribute('aria-pressed'), 'true')
    await pick(page, 'Line ×')
    await settleTo(styleNow, red)
  })

  it('go, the one used longest ago first, when a pin takes the place of one', async () => {
    const page = await open(['Digits'])
    for (const name of ['Number', 'Wall', 'Star']) {
      await useTool(page, name)
      await settleTo(() => mode(page, name).getAttribute('aria-pressed'), 'true')
    }
    await page.evaluate((thermo) => window.pinList.list.toggle(thermo), toolOf('Thermo'))
    await settleTo(() => modeNames(page), ['Digits', 'Thermo', 'Wall', 'Star'])
  })

  it('leave the Undo of the fourth pin its place', async () => {
    const names = Object.keys(MODES).slice(0, 4)
    const page = await open(names)
    await unpin(page, names[3])
    const undo = modes(page).getByRole('button', { name: `Undo unpin of ${names[3]}` })
    await undo.waitFor()
    await useTool(page, 'Number')
    await settleTo(() => modeNames(page), [names[0], names[1], 'Number'])
    await undo.tap()
    await settleTo(() => pinned(page), names.map((name) => MODES[name]))
  })

  it('give their places to newer ones, the one used longest ago first, and the others stay where they are', async () => {
    const page = await open(['Digits', 'Shade'])
    await useTool(page, 'Number')
    await settleTo(() => modeNames(page), ['Digits', 'Shade', 'Number'])
    await useTool(page, 'Wall')
    await settleTo(() => modeNames(page), ['Digits', 'Shade', 'Number', 'Wall'])
    await pick(page, 'Number')
    await useTool(page, 'Star')
    await settleTo(() => modeNames(page), ['Digits', 'Shade', 'Number', 'Star'])
    await useTool(page, 'Thermo')
    await settleTo(() => modeNames(page), ['Digits', 'Shade', 'Thermo', 'Star'])
  })

  it('are pinned from a hold, and one unpinned while it is not in use goes', async () => {
    const page = await open(['Digits'])
    await useTool(page, 'Number')
    await settleTo(() => modeNames(page), ['Digits', 'Number'])
    await pick(page, 'Digits')
    await hold(page, 'Number')
    await page.getByRole('dialog').getByRole('button', { name: 'Pin', exact: true }).tap()
    await settleTo(() => pinned(page), [MODES.Digits, MODES.Number])
    await settleTo(() => sheetCount(page), 0)
    assert.deepEqual(await modeNames(page), ['Digits', 'Number'])
    await page.clock.install()
    await unpin(page, 'Number')
    await endOffer(page)
    await settleTo(() => modes(page).getByRole('button', { name: 'Undo unpin of Number' }).count(), 0)
    assert.deepEqual(await modeNames(page), ['Digits'])
  })

  it('leave an Undo its place and themselves theirs, and the tool unpinned while in use stays', async () => {
    const page = await open(['Digits', 'Shade'])
    await useTool(page, 'Number')
    await settleTo(() => modeNames(page), ['Digits', 'Shade', 'Number'])
    await useTool(page, 'Wall')
    await settleTo(() => modeNames(page), ['Digits', 'Shade', 'Number', 'Wall'])
    await pick(page, 'Shade')
    await page.clock.install()
    const { modes: [, , ...before] } = await boxesOf(page)
    await unpin(page, 'Shade')
    await modes(page).getByRole('button', { name: 'Undo unpin of Shade' }).waitFor()
    assert.deepEqual((await boxesOf(page)).modes.slice(1), before)
    await endOffer(page)
    await settleTo(() => modeNames(page), ['Digits', 'Number', 'Wall', 'Shade'])
  })

  it('do not count a tool a held Shift lends', async () => {
    const page = await open(['Digits'])
    await page.keyboard.down('Shift')
    await settleTo(() => page.evaluate(() => engine.getTool().submode), '2')
    await afterChange(page)
    assert.deepEqual(await modeNames(page), ['Digits'])
    await page.keyboard.up('Shift')
    await settleTo(() => mode(page, 'Digits').getAttribute('aria-pressed'), 'true')
    assert.deepEqual(await modeNames(page), ['Digits'])
  })

  for (const names of [['Digits', 'Shade', 'Number', 'Wall'], ['Digits', 'Shade', 'Number', 'Wall', 'Star']]) {
    it(`and the pins stay as they are under a held Shift, with ${names.length} pins`, async () => {
      const page = await open(names)
      await settleTo(() => modeNames(page), names)
      const before = await boxesOf(page)
      await page.keyboard.down('Shift')
      await settleTo(() => page.evaluate(() => engine.getTool().submode), '2')
      await afterChange(page)
      assert.deepEqual(await modeNames(page), names)
      assert.deepEqual(await boxesOf(page), before)
      await page.keyboard.up('Shift')
    })
  }

  it('are all in their places again when the one pin, unpinned while in use, is brought back', async () => {
    const page = await open(['Digits'])
    const all = ['Digits', 'Wall', 'Star', 'Number']
    for (const name of all.slice(1)) {
      await useTool(page, name)
      await settleTo(() => mode(page, name).getAttribute('aria-pressed'), 'true')
    }
    await pick(page, 'Digits')
    await unpin(page, 'Digits')
    const undo = modes(page).getByRole('button', { name: 'Undo unpin of Digits' })
    await undo.waitFor()
    assert.deepEqual(await modeNames(page), all.slice(1))
    await undo.tap()
    await settleTo(() => modeNames(page), all)
  })

  it('never change the size or the place of the keys: with four pins the one in use has the fourth place', async () => {
    const names = Object.keys(MODES).slice(0, 4)
    const page = await open(names, { board: { size: 10, rows: 20 } })
    await eachScreen(page, async (where) => {
      await pick(page, names[0])
      const before = await boxesOf(page)
      await useTool(page, 'Number')
      await settleTo(() => modeNames(page), [...names.slice(0, 3), 'Number'], where)
      assert.deepEqual(await boxesOf(page), before, where)
      await pick(page, names[1])
      await settleTo(() => modeNames(page), names, where)
    })
  })

  it('leave eight pins in place, the last but for the tool in use, and holding that offers to pin it', async () => {
    const names = Object.keys(MODES)
    const page = await open(names)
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

describe('Add tools', () => {
  const add = (page) => modes(page).getByRole('button', { name: 'Add tools', exact: true })
  const presets = (page) => sheet(page, 'Presets')

  it('stands in the first free place with no pins, as large as a mode, and the tools used never take its place', async () => {
    const page = await openPinned([])
    await addContrastHelpers(page)
    const names = ['Thermo', 'Wall', 'Star', 'Number']
    for (const [i, name] of names.entries()) {
      await useTool(page, name)
      await settleTo(() => mode(page, name).getAttribute('aria-pressed'), 'true')
      assert.equal((await modeNames(page)).at(-1), 'Add tools', `after ${i + 1} tools`)
    }
    assert.deepEqual(await modeNames(page), ['Star', 'Number', 'Wall', 'Add tools'])
    await eachScreen(page, async (where) => {
      const layout = await page.evaluate(layoutInPage)
      assert.equal(columnsOf(layout.modes), 1, where)
      checkLayout(layout, where)
      assert.deepEqual([layout.pictureless, layout.cutNames, layout.nameless], [[], [], []], where)
      const ratio = await textRatio(add(page).locator('.ph-mode-name'))
      assert.ok(ratio >= WCAG_AA_TEXT, `${where}: ${ratio}`)
    })
  })

  it('opens the presets on the Tools page, each closed by a Back of its own, and goes once a preset is loaded', async () => {
    const page = await openPinned([])
    const tools = page.getByRole('region', { name: 'Tools', exact: true })
    await add(page).tap()
    await presets(page).waitFor()
    assert.equal(await tools.isVisible(), true)
    await pressBack(page)
    await settleTo(() => sheetCount(page), 0)
    assert.equal(await tools.isVisible(), true)
    await afterChange(page)
    await pressBack(page)
    await settleTo(() => tools.isVisible(), false)
    await add(page).tap()
    await presets(page).getByRole('button', { name: 'Sudoku with lines and marks', exact: true }).tap()
    await settleTo(() => sheetCount(page), 0)
    await place(page, 'Board').tap()
    await modes(page).waitFor()
    assert.equal(await add(page).count(), 0)
  })
})

describe('a puzzle opened', () => {
  const inUse = (page) => page.evaluate(() => window.toolGuide.toolKey(engine.getTool()))
  const SCREENS = ['light', 'dark'].flatMap((colorScheme) => PHONE_HEIGHTS.map((height) => ({ colorScheme, viewport: { width: 412, height } })))

  for (const contextOptions of SCREENS) {
    const screen = `${contextOptions.colorScheme}, 412x${contextOptions.viewport.height}`
    it(`starts on its first pin, and again on the tool in use once it has been opened before (${screen})`, async () => {
      const page = await openPinned(['Wall', 'Digits', 'Shade'], { contextOptions })
      assert.equal(await inUse(page), MODES.Wall)
      assert.equal(await mode(page, 'Wall').getAttribute('aria-pressed'), 'true')
      await pick(page, 'Digits')
      for (const words of ['reloaded', 'reloaded again']) {
        await page.reload()
        await page.evaluate(() => window.phoneReady)
        assert.equal(await inUse(page), MODES.Digits, words)
      }
    })

    it(`starts on the edge tool its answer check has pinned in front (${screen})`, async () => {
      const link = await phoneLink(browser(), { checks: ['sol_loopedge_exact'], rules: '' })
      const page = await openPhone(browser(), link, { setup: withLastPins(['Shade', 'Digits']), contextOptions })
      assert.equal(await inUse(page), 'lineE/1')
    })
  }

  for (const { from, setup, pinned } of [
    { from: 'the Tab set', pinned: ['Shade', 'Digits'] },
    { from: 'the last pins', setup: withLastPins(['Wall', 'Digits']), pinned: ['Wall', 'Digits'] }
  ]) {
    it(`starts on the pin that enters its answer, though ${from} put another before it, and a reload keeps the tool picked since`, async () => {
      const link = await phoneLink(browser(), { size: 9, tabs: ['Surface', 'Sudoku Normal'], checks: ['sol_number'], rules: '' })
      const page = await openPhone(browser(), link, { setup })
      assert.equal(await inUse(page), MODES.Digits)
      await settleTo(() => modeNames(page), pinned)
      await tapCell(page, 2, 3)
      await key(page, '2').tap()
      await settleTo(() => numbers(page), ['2'])
      await pick(page, pinned[0])
      await page.reload()
      await page.evaluate(() => window.phoneReady)
      assert.equal(await inUse(page), MODES[pinned[0]])
    })
  }

  it('keeps the tool of its link when nothing is pinned', async () => {
    const page = await openPinned([])
    assert.equal(await inUse(page), MODES.Shade)
    assert.equal(await mode(page, 'Shade').getAttribute('aria-pressed'), 'true')
    assert.deepEqual(await pinned(page), [])
  })
})

describe('a puzzle with an answer check', () => {
  it('opens with an edge tool in front of the pins last used, which a tap picks, and which stays gone once unpinned', async () => {
    const link = await phoneLink(browser(), { checks: ['sol_loopedge_exact'] })
    const page = await openPhoneOnBoard(browser(), link, { setup: withLastPins(['Shade', 'Digits']) })
    await pick(page, 'Shade')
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
  it('keep a colour each: a mode picked again has the one last chosen for it', async () => {
    const page = await open(['Digits', 'Corner'])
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

  it('say when they cannot be saved, with the keys as large as they must be', async () => {
    const page = await open(Object.keys(MODES).slice(0, 8), { board: { size: 10, rows: 20 } })
    await pick(page, 'Digits')
    await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('stubbed', 'QuotaExceededError') } })
    await unpin(page, 'Star')
    await page.getByRole('alert').getByText('Your pinned tools are not being saved: this browser\'s storage for the page is full.').waitFor()
    await afterChange(page)
    const layout = await page.evaluate(layoutInPage)
    const note = await page.getByRole('alert').boundingBox()
    checkLayout({ ...layout, top: note.y + note.height }, 'with the note')
  })
})
