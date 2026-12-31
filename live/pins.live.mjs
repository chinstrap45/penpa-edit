import assert from 'node:assert/strict'
import { before, after, describe, it } from 'node:test'
import { openPenpa, DESK_SIZE, animationsDone, afterChange, assertQuiet, cardBodyButtons, chipName, currentTool, openSolvePage, setTool, storedEntries, typedDigits, useBrowser, useTool, waitForDesk, waitForTool, withPage, PENPA_ORIGIN, recentCard, setShortcuts, showSection, labelOf, pressInView, refuseStorageInPage } from './page.mjs'
import { clickCell } from './replay.mjs'
import { settle, settleTo } from './settle.mjs'
import { editLinkOfNewBoard, reopen } from './setter-page.mjs'

import { chipColours, undoLine, withPinnedPage, pinLabels, pinChips, pinnedCard, modeCard, choosePreset, toolKeyOf } from './pin-card.mjs'
import { LAST_PINS_KEY } from './phone-page.mjs'
import { linkFromNewBoard, newBoardSolveLink, newBoardSolveLinkInPage, puzzleSolveLinkInPage } from './boards.mjs'

const browser = useBrowser()
const inPinnedPage = (body) => withPinnedPage(browser, body)

const CELL = 12
const PINS_REFUSED = { prefix: 'chinstrap.pins' }

const openSolve = async (tabSet) => openSolvePage(browser(), await newBoardSolveLink(browser(), tabSet))

const pinnedChips = (page) => cardBodyButtons(page, 'Pinned', { name: /^(?!Undo|Unpin|Save pins)/ })
const chipNames = async (page) => (await pinnedChips(page).allInnerTexts()).map(chipName)

const styleButton = (page, name) => page.getByRole('region', { name: 'Mode' }).getByRole('group', { name: 'Style' }).getByRole('button', { name })

const frameColour = (page) => page.getByRole('region', { name: 'Board' }).evaluate((card) => getComputedStyle(card).outlineColor)

// Saved with Surface in use, its answer check comparing the digits.
const checkedSudokuLink = (tabs = ['Surface', 'Line Normal']) => withPage(browser(), '', (page) => page.evaluate(puzzleSolveLinkInPage, { size: 9, title: '', author: '', tabs, rules: '', checks: ['sol_number'] }))

const stored = (entries) => ({ cookies: [], origins: [{ origin: PENPA_ORIGIN, localStorage: Object.entries(entries).map(([name, value]) => ({ name, value: JSON.stringify(value) })) }] })

describe('the tool a puzzle opens on', () => {
  const inUse = (page) => page.evaluate(() => window.toolGuide.toolKey(engine.getTool()))

  it('is the answer\'s tool put in front of the pins, so a sudoku takes a digit at once, and a reload keeps the tool picked since', async () => {
    const { page } = await openSolvePage(browser(), await checkedSudokuLink(), { served: true })
    assert.equal(await inUse(page), 'sudoku/1')
    await clickCell(page, CELL)
    await page.keyboard.press('2')
    await settleTo(() => typedDigits(page), ['2'])
    await useTool(page, { mode: 'line', submode: '1' })
    await page.reload()
    await waitForDesk(page)
    assert.equal(await inUse(page), 'line/1')
  })

  for (const { from, storage, pinned } of [
    { from: 'the Tab set', pinned: ['surface/', 'sudoku/1'] },
    { from: 'the last pins', storage: { [LAST_PINS_KEY]: JSON.stringify({ pins: [{ mode: 'line', submode: '1' }, { mode: 'sudoku', submode: '1' }] }) }, pinned: ['line/1', 'sudoku/1'] }
  ]) {
    it(`is the pin that enters the answer, though ${from} put another before it`, async () => {
      const { page } = await openSolvePage(browser(), await checkedSudokuLink(['Surface', 'Sudoku Normal']), { served: true, storage })
      assert.equal(await inUse(page), 'sudoku/1')
      assert.deepEqual(await page.evaluate(() => window.pinList.list.snapshot().map(window.toolGuide.toolKey)), pinned)
      await clickCell(page, CELL)
      await page.keyboard.press('2')
      await settleTo(() => typedDigits(page), ['2'])
    })
  }

  it('is the link\'s own with nothing pinned', async () => {
    const storage = { [LAST_PINS_KEY]: JSON.stringify({ pins: [] }) }
    const { page } = await openSolvePage(browser(), await newBoardSolveLink(browser(), ['Surface', 'Line Normal']), { served: true, storage })
    assert.deepEqual(await page.evaluate(() => window.pinList.list.snapshot()), [])
    assert.equal(await inUse(page), 'surface/')
  })

  it('is the link\'s own on the Setter page, whatever is pinned', async () => {
    const storageState = stored({ 'chinstrap.pins:setter': { pins: [{ mode: 'wall', submode: null }] } })
    const { page } = await openPenpa(browser(), '', { edit: true, served: true, contextOptions: { ...DESK_SIZE, storageState } })
    await waitForDesk(page)
    await settleTo(() => chipNames(page), ['Wall'])
    assert.notEqual(await inUse(page), 'wall/')
  })
})

describe('engine.tabSet', () => {
  let opened
  before(async () => { opened = await openSolve(['Line Normal', 'Sudoku Corner', 'Surface', 'Special', 'Shape']) })
  after(async () => { await opened?.context.close() })

  it('lists the link\'s Tab set as modes and sub-modes', async () => {
    const set = await opened.page.evaluate(() => engine.tabSet())
    assert.deepEqual(set.slice(0, 3), [
      { mode: 'line', submode: '1' },
      { mode: 'sudoku', submode: '2' },
      { mode: 'surface', submode: null }
    ])
  })

  it('gives Special and Shape a sub-mode that is a listed tool', async () => {
    const [special, shape] = (await opened.page.evaluate(() => engine.tabSet())).slice(3)
    const listed = await opened.page.evaluate(() => engine.listTools())
    assert.equal(special.mode, 'special')
    assert.equal(shape.mode, 'symbol')
    for (const entry of [special, shape]) {
      assert.equal(listed.some((tool) => tool.mode === entry.mode && tool.submode === entry.submode), true, `${entry.mode} / ${entry.submode} is a listed tool`)
    }
  })
})

describe('a pin toggle the code hides', () => {
  let opened
  before(async () => { opened = await openSolve(['Line Normal']) })
  after(async () => { await opened?.context.close() })

  // A toggle for a tool the link does not list is the one `pinToggle` hides; `.ui-pin-toggle` sets `display`, which the
  // `hidden` attribute alone does not beat.
  it('is not shown', async () => {
    const shown = await opened.page.evaluate(() => {
      const toggle = window.pinBoard.toggleButton(() => ({ mode: 'not-in-this-link', submode: '1', style: null }))
      document.querySelector('.ui-picker-row').append(toggle.node)
      return { hidden: toggle.node.hidden, display: getComputedStyle(toggle.node).display }
    })
    assert.deepEqual(shown, { hidden: true, display: 'none' })
  })
})

describe('a pin picked in the frame a style is chosen', () => {
  let opened
  before(async () => { opened = await openSolve(['Line Normal', 'Sudoku Corner']) })
  after(async () => { await opened?.context.close() })

  // The engine reports the style button's change a frame later; a jump to the same pin before then keeps the new style.
  it('keeps the style just chosen', async () => {
    const { page } = opened
    await useTool(page, { mode: 'line', submode: '1' })
    const { was, chosen, now, handled } = await page.evaluate(() => {
      const style = document.querySelector('section[aria-label="Mode"] .ui-stylebtn[aria-pressed="false"]')
      const was = engine.getTool().style
      style.click()
      const chosen = engine.getTool().style
      // The pins take the key by cancelling it.
      const handled = !document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', bubbles: true, cancelable: true }))
      return { was, chosen, now: engine.getTool().style, handled }
    })
    assert.notEqual(chosen, was, 'the click changed the style')
    assert.equal(handled, true, 'the Z arrived')
    assert.equal(now, chosen, 'Z on the current pin keeps the swatch just picked')
  })
})

describe('the pins', () => {
  let opened
  before(async () => { opened = await openSolve(['Line Normal', 'Sudoku Corner']) })
  after(async () => { await opened?.context.close() })

  it('seeds from the link\'s Tab set and survives a reload', async () => {
    const { page } = opened
    await settleTo(() => chipNames(page), ['Line Normal', 'Sudoku Corner'])
    await pinnedCard(page).getByRole('button', { name: 'Unpin Line Normal' }).click()
    await settleTo(() => chipNames(page), ['Sudoku Corner'])
    await page.reload()
    await waitForDesk(page)
    await settleTo(() => chipNames(page), ['Sudoku Corner'], 'a pin removed stays removed, so the Tab set seeds once')
  })

  // Penpa+'s history copy rewrites the link's `#` part on every save, with the solver's progress in it; the pins are the
  // puzzle's, so they hold across it.
  it('survive a reload of a link the history copy rewrote', async () => {
    const { page } = opened
    await setTool(page, { mode: 'line', submode: '1' })
    await page.getByRole('region', { name: 'Mode' }).getByRole('button', { name: 'Pin Line Normal' }).click()
    const pinned = ['Sudoku Corner', 'Line Normal']
    await settleTo(() => chipNames(page), pinned)
    await page.evaluate(() => engine.setSetting('auto_save_history', true))
    const before = await page.evaluate(() => location.hash)
    await page.evaluate(() => PenpaProgress.save())
    assert.notEqual(await page.evaluate(() => location.hash), before, 'the save rewrote the link')
    await page.reload()
    await waitForDesk(page)
    await settleTo(() => chipNames(page), pinned)
  })
})

describe('a saved value the Pinned card did not write', () => {
  let opened
  before(async () => { opened = await openSolve(['Line Normal', 'Sudoku Corner']) })
  after(async () => { await opened?.context.close() })

  const BAD_VALUES = [
    { pins: [{ submode: '1', style: null }] },
    { pins: [{ mode: 5, submode: '1', style: null }] },
    { pins: 'line' }
  ]
  const savedPinKey = (page) => page.evaluate(() => {
    const keys = Object.keys(localStorage).filter((key) => key.startsWith('chinstrap.pins:'))
    if (keys.length !== 1) throw new Error(`expected one saved pin set, found ${keys.length}`)
    return keys[0]
  })

  const savedPins = async (page) => {
    const key = await savedPinKey(page)
    return page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key)
  }
  const assertSavedShape = (saved) => {
    assert.deepEqual(Object.keys(saved).sort(), ['colours', 'pins'])
    assert.deepEqual(saved.pins.flatMap((p) => Object.keys(p)).filter((k) => !['mode', 'submode', 'style'].includes(k)), [])
  }

  it('is saved with no id or nextId', async () => {
    assertSavedShape(await savedPins(opened.page))
  })

  for (const value of BAD_VALUES) {
    it(`is read as none, so the Tab set seeds again, and the console says so: ${JSON.stringify(value)}`, async () => {
      const { page } = opened
      const seeded = ['Line Normal', 'Sudoku Corner']
      await settleTo(() => chipNames(page), seeded)
      const key = await savedPinKey(page)
      // The last pins hold the same pins, so they go too: the Tab set is what seeds.
      await page.evaluate(([k, saved, lastKey]) => { localStorage.removeItem(lastKey); localStorage.setItem(k, JSON.stringify(saved)) }, [key, value, LAST_PINS_KEY])
      const warnings = []
      const onConsole = (m) => { if (m.type() === 'warning') warnings.push(m.text()) }
      page.on('console', onConsole)
      try {
        await page.reload()
        await waitForDesk(page)
        await settleTo(() => chipNames(page), seeded)
        assert.equal(warnings.some((w) => /does not hold pins/.test(w)), true, `a warning names the replaced value: ${warnings}`)
      } finally {
        page.off('console', onConsole)
      }
    })
  }

  it('still loads a save that holds id and nextId, with the same pins, and saves them again without either', async () => {
    const { page } = opened
    const key = await savedPinKey(page)
    await page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ nextId: 7, pins: [{ id: 3, mode: 'line', submode: '1', style: null }] })), key)
    await page.reload()
    await waitForDesk(page)
    await settleTo(() => chipNames(page), ['Line Normal'])
    assertSavedShape(await savedPins(page))
  })
})

// Pins outside Sudoku, so no Shift starts a hold; holds.live.mjs covers Tab during a hold.
describe('Tab, Shift+Tab and Enter', () => {
  let opened
  before(async () => { opened = await openSolve(['Line Normal', 'Surface']) })
  after(async () => { await opened?.context.close() })

  it('steps forward, back and around the pins', async () => {
    const { page } = opened
    await setTool(page, { mode: 'line', submode: '1' })
    await page.keyboard.press('Tab')
    await waitForTool(page, { mode: 'surface', submode: null }, 'Tab lands on pin 2')
    await page.keyboard.press('Shift+Tab')
    await waitForTool(page, { mode: 'line', submode: '1' }, 'Shift+Tab lands on pin 1')
    await page.keyboard.press('Shift+Tab')
    await waitForTool(page, { mode: 'surface', submode: null }, 'Shift+Tab wraps back to the last pin')
    await page.keyboard.press('Tab')
    await waitForTool(page, { mode: 'line', submode: '1' }, 'Tab wraps to pin 1')
  })

  it('does the same on Enter, unless a button has focus', async () => {
    const { page } = opened
    await setTool(page, { mode: 'line', submode: '1' })
    await page.keyboard.press('Enter')
    await waitForTool(page, { mode: 'surface', submode: null })
    await page.getByRole('region', { name: 'Pinned' }).getByRole('button', { name: 'Unpin Surface' }).focus()
    await page.keyboard.press('Enter')
    await settleTo(() => chipNames(page), ['Line Normal'])
    assert.deepEqual(await currentTool(page).then(({ mode, submode }) => ({ mode, submode })), { mode: 'surface', submode: null })
  })
})

describe('Tab with one pin', () => {
  let opened
  before(async () => { opened = await openSolve(['Line Normal']) })
  after(async () => { await opened?.context.close() })

  it('moves the focus and leaves the tool, and steps once a second pin is there', async () => {
    const { page } = opened
    await setTool(page, { mode: 'surface', submode: null })
    await page.evaluate(() => document.activeElement.blur())
    // In Chromium the first Tab after a blur lands nowhere and the second reaches the page's first button; in Firefox the first does.
    await page.keyboard.press('Tab')
    if (await page.evaluate(() => document.activeElement === document.body)) await page.keyboard.press('Tab')
    assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), 'Fold the Mouse card')
    await afterChange(page)
    assert.equal((await currentTool(page)).mode, 'surface')
    await page.evaluate(() => {
      document.activeElement.blur()
      window.pinList.list.replace([{ mode: 'line', submode: '1', style: null }, { mode: 'surface', submode: null, style: null }])
    })
    await settleTo(() => chipNames(page), ['Line Normal', 'Surface'])
    await page.keyboard.press('Tab')
    await waitForTool(page, { mode: 'line', submode: '1' })
    assert.equal(await page.evaluate(() => document.activeElement === document.body), true, 'the focus stayed')
  })
})

const BOARD_BODY = 'section[aria-label="Board"] .ui-body'
const PINNED_BODY = 'section[aria-label="Pinned"] .ui-body'
const RULES_BODY = 'section[aria-label="Rules"] .ui-body'
const overCentre = async (page, selector) => {
  const box = await page.locator(selector).boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
}
// Records each wheel event's `defaultPrevented` once every handler has run: `true` means the page's own scrolling was stopped.
const watchPrevented = (page) => page.evaluate(() => {
  const first = window.wheelPrevented === undefined
  window.wheelPrevented = []
  if (first) document.addEventListener('wheel', (e) => window.wheelPrevented.push(e.defaultPrevented), { passive: true })
})

describe('the mouse wheel on the page', () => {
  let opened
  before(async () => { opened = await openSolve(['Line Normal', 'Surface', 'Special', 'Shape']) })
  after(async () => { await opened?.context.close() })

  const modeNow = async (page) => (await currentTool(page)).mode
  const toLine = (page) => setTool(page, { mode: 'line', submode: '1' })
  // Sends `deltas` as wheel events in one go, so they land in one swipe whatever the box's load; resolves to each event's `defaultPrevented`.
  const wheelBurst = (page, deltas, init = {}) => page.evaluate(({ selector, deltas: list, init: extra }) => {
    const body = document.querySelector(selector)
    return list.map((deltaY) => {
      const event = new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true, ...extra })
      body.dispatchEvent(event)
      return event.defaultPrevented
    })
  }, { selector: BOARD_BODY, deltas, init })
  // Waits out the page's swipe gap (a sleep, allowed because the gap is the page's own clock), so the last test's swipe is not this one's.
  const freshSwipe = (page) => page.waitForTimeout(350)
  it('steps once per notch, down as Tab and up as Shift+Tab, and keeps the page from scrolling', async () => {
    const { page } = opened
    await watchPrevented(page)
    await toLine(page)
    await overCentre(page, BOARD_BODY)
    await page.mouse.wheel(0, 100)
    await waitForTool(page, { mode: 'surface', submode: null }, 'a notch down is Tab')
    await page.mouse.wheel(0, 100)
    await settleTo(() => modeNow(page), 'special', 'a second notch steps again')
    await page.mouse.wheel(0, -100)
    await waitForTool(page, { mode: 'surface', submode: null }, 'a notch up is Shift+Tab')
    await page.mouse.wheel(0, -100)
    await waitForTool(page, { mode: 'line', submode: '1' }, 'up again, back to pin 1')
    await page.mouse.wheel(0, -100)
    await settleTo(() => modeNow(page), 'symbol', 'up from the first pin wraps to the last')
    assert.deepEqual(await page.evaluate(() => window.wheelPrevented), [true, true, true, true, true])
  })

  it('leaves Ctrl+wheel alone', async () => {
    const { page } = opened
    await toLine(page)
    assert.deepEqual(await wheelBurst(page, [100], { ctrlKey: true }), [false])
    await afterChange(page)
    assert.equal(await modeNow(page), 'line', 'a pinch zoom is not a step')
  })

  it('steps over a card that is not the board when it has no scroll bar, and keeps the page from scrolling', async () => {
    const { page } = opened
    await freshSwipe(page)
    await watchPrevented(page)
    await toLine(page)
    const body = page.locator(PINNED_BODY)
    assert.equal(await body.evaluate((node) => node.scrollHeight > node.clientHeight), false, 'the four pins fit their card')
    await overCentre(page, PINNED_BODY)
    await page.mouse.wheel(0, 100)
    await waitForTool(page, { mode: 'surface', submode: null }, 'a notch over the Pinned card is Tab')
    assert.deepEqual(await page.evaluate(() => window.wheelPrevented), [true])
  })

  it('steps over the page outside every card', async () => {
    const { page } = opened
    await freshSwipe(page)
    await toLine(page)
    await page.mouse.move(2, 2)
    await page.mouse.wheel(0, 100)
    await waitForTool(page, { mode: 'surface', submode: null }, 'a notch over the bare desk is Tab')
  })

  it('does not step while a dialog is open', async () => {
    const { page } = opened
    await freshSwipe(page)
    await toLine(page)
    await page.getByRole('button', { name: 'Settings' }).click()
    await page.locator('wa-dialog[open]').waitFor({ state: 'attached' })
    await overCentre(page, 'section[aria-label="Pinned"] .ui-body')
    await page.mouse.wheel(0, 100)
    await afterChange(page)
    assert.equal(await modeNow(page), 'line', 'a notch with a dialog open is no step')
    await page.keyboard.press('Escape')
    await page.locator('wa-dialog[open]').waitFor({ state: 'detached' })
  })
})

describe('the mouse wheel over a zoomed board', () => {
  let opened
  before(async () => { opened = await openSolve(['Line Normal', 'Surface']) })
  after(async () => { await opened?.context.close() })

  it('scrolls the board and changes no pin once the board overflows its card', async () => {
    const { page } = opened
    const body = page.locator('section[aria-label="Board"] .ui-body')
    await pressInView(page, 'Zoom in', 12)
    await settleTo(() => body.evaluate((node) => node.scrollHeight > node.clientHeight), true, 'the zoomed board overflows')
    await setTool(page, { mode: 'line', submode: '1' })
    const box = await body.boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.wheel(0, 100)
    await settleTo(() => body.evaluate((node) => node.scrollTop > 0), true, 'the board scrolled')
    assert.equal((await currentTool(page)).mode, 'line')
  })
})

describe('the mouse wheel over the Rules card', () => {
  let opened
  before(async () => {
    const rules = Array.from({ length: 80 }, (_, i) => `Rule line ${i + 1}.`).join('\n')
    opened = await openSolvePage(browser(), await newBoardSolveLink(browser(), ['Line Normal', 'Surface'], rules))
  })
  after(async () => { await opened?.context.close() })

  it('scrolls the card and changes no pin', async () => {
    const { page } = opened
    await setTool(page, { mode: 'line', submode: '1' })
    const body = page.locator(RULES_BODY)
    assert.equal(await body.evaluate((node) => node.scrollHeight > node.clientHeight), true, 'the long rules overflow the card')
    const box = await body.boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.wheel(0, 100)
    await settleTo(() => body.evaluate((node) => node.scrollTop > 0), true, 'the card scrolled')
    assert.equal((await currentTool(page)).mode, 'line')
  })

  it('is still the page\'s at the end of the scroll', async () => {
    const { page } = opened
    await setTool(page, { mode: 'line', submode: '1' })
    const body = page.locator(RULES_BODY)
    await body.evaluate((node) => { node.scrollTop = node.scrollHeight })
    const box = await body.boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await watchPrevented(page)
    await page.mouse.wheel(0, 100)
    await afterChange(page)
    assert.equal(await body.evaluate((node) => node.scrollTop + node.clientHeight >= node.scrollHeight - 1), true, 'the card is at its end')
    assert.equal((await currentTool(page)).mode, 'line', 'a notch at the end of the scroll is no step')
    assert.deepEqual(await page.evaluate(() => window.wheelPrevented), [false])
  })
})

describe('the mouse wheel with nothing pinned', () => {
  let opened
  before(async () => { opened = await openSolve([]) })
  after(async () => { await opened?.context.close() })

  it('is left to the page', async () => {
    const { page } = opened
    assert.deepEqual(await chipNames(page), [], 'no pin')
    const outcome = await page.evaluate(() => {
      const event = new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true })
      document.querySelector('section[aria-label="Board"] .ui-body').dispatchEvent(event)
      return event.defaultPrevented
    })
    assert.equal(outcome, false)
  })
})

describe('Z, X, C and V', () => {
  let opened
  before(async () => { opened = await openSolve(['Sudoku Normal', 'Line Normal', 'Wall', 'Number Normal']) })
  after(async () => { await opened?.context.close() })

  it('types Z in Number mode', async () => {
    const { page } = opened
    await setTool(page, { mode: 'number', submode: '1' })
    await clickCell(page, CELL)
    await page.keyboard.press('z')
    await settleTo(() => typedDigits(page), ['z'])
    assert.equal((await currentTool(page)).mode, 'number')
  })

  it('jumps to pins 1 to 4 from Line mode', async () => {
    const { page } = opened
    await setTool(page, { mode: 'line', submode: '1' })
    await page.keyboard.press('z')
    await waitForTool(page, { mode: 'sudoku', submode: '1' })
    await page.keyboard.press('x')
    await waitForTool(page, { mode: 'line', submode: '1' })
    await page.keyboard.press('c')
    await waitForTool(page, { mode: 'wall', submode: null })
    await page.keyboard.press('v')
    await waitForTool(page, { mode: 'number', submode: '1' })
  })

  it('types the letter with Caps Lock on, and does not jump', async () => {
    const { page } = opened
    await setTool(page, { mode: 'line', submode: '1' })
    // An upper-case letter without Shift is how a keyboard with Caps Lock on sends it, and how Penpa+ tells.
    await page.keyboard.press('Z')
    assert.equal((await currentTool(page)).mode, 'line')
    await setTool(page, { mode: 'number', submode: '1' })
    await clickCell(page, CELL)
    await page.keyboard.press('Z')
    await settleTo(() => typedDigits(page), ['Z'])
  })

  it('ends a held Shift on a jump, so the next Shift hold still lends Corner', async () => {
    const { page } = opened
    const held = () => page.evaluate(() => engine.getState().held)
    await setTool(page, { mode: 'sudoku', submode: '1' })
    await page.keyboard.down('Shift')
    try {
      await waitForTool(page, { mode: 'sudoku', submode: '2' })
      await page.keyboard.press('KeyX')
      await waitForTool(page, { mode: 'line', submode: '1' }, 'Shift+X jumps to pin 2')
      await settleTo(held, false, 'the hold ended')
    } finally {
      await page.keyboard.up('Shift')
    }
    await setTool(page, { mode: 'sudoku', submode: '1' })
    await page.keyboard.down('Shift')
    try {
      await waitForTool(page, { mode: 'sudoku', submode: '2' }, 'the next hold lends Corner')
      await settleTo(held, true)
    } finally {
      await page.keyboard.up('Shift')
    }
    await waitForTool(page, { mode: 'sudoku', submode: '1' }, 'and its key-up gives Normal back')
  })
})

describe('what a pin remembers', () => {
  let opened
  before(async () => { opened = await openSolve(['Line Normal', 'Line Diagonal', 'Number Normal']) })
  after(async () => { await opened?.context.close() })

  it('returns a pin with the last style used on it, though another pin of the mode used another', async () => {
    const { page } = opened
    await setTool(page, { mode: 'line', submode: '1' })
    await styleButton(page, 'red').click()
    await settleTo(async () => (await currentTool(page)).style, 8)
    await page.keyboard.press('Tab')
    await waitForTool(page, { mode: 'line', submode: '2' })
    await styleButton(page, 'blue').click()
    await settleTo(async () => (await currentTool(page)).style, 9)
    await page.keyboard.press('Shift+Tab')
    await waitForTool(page, { mode: 'line', submode: '1' })
    assert.equal((await currentTool(page)).style, 8, 'pin 1 is red again')
    await page.keyboard.press('Tab')
    await waitForTool(page, { mode: 'line', submode: '2' })
    assert.equal((await currentTool(page)).style, 9, 'pin 2 is blue again')
  })

  it('returns a pin with its style when the Mode card lands on it', async () => {
    const { page } = opened
    // From pin 2, blue: Penpa+ keeps one style for all of Line, so the pick alone would come back blue.
    assert.equal((await currentTool(page)).style, 9)
    await page.getByRole('combobox', { name: 'Tool' }).fill('Drag through cell centres.')
    await page.locator('[role=treeitem][data-mode=line][data-submode="1"]').click()
    await waitForTool(page, { mode: 'line', submode: '1' })
    await settleTo(async () => (await currentTool(page)).style, 8, 'pin 1 is red again')
    const saved = await page.evaluate(() => window.pinList.list.snapshot())
    assert.equal(saved.find((pin) => pin.mode === 'line' && pin.submode === '1').style, 8, 'and still remembers red')
  })

  it('leaves every pin unchanged when a tool outside the pins is picked in the Mode card', async () => {
    const { page } = opened
    const before = await storedEntries(page)
    const chipsBefore = await chipNames(page)
    const combobox = page.getByRole('combobox', { name: 'Tool' })
    await combobox.fill('Line helper')
    await page.locator('[role=treeitem][data-mode="line"][data-submode="4"]').click()
    await waitForTool(page, { mode: 'line', submode: '4' })
    assert.deepEqual(await chipNames(page), chipsBefore)
    assert.equal(await storedEntries(page), before, 'nothing of the pins was saved again')
  })
})

describe('a pin\'s new style', () => {
  it('is still the pin\'s after another tool is picked and the page reloaded', async () => {
    // Surface first, so the reload does not open on the pin's tool, which would hand the pin the style Penpa+ remembers.
    const { page } = await openSolve(['Surface', 'Line Normal'])
    const lineStyle = () => page.evaluate(() => window.pinList.list.snapshot().find((pin) => pin.mode === 'line').style)
    await setTool(page, { mode: 'line', submode: '1' })
    await styleButton(page, 'red').click()
    await settleTo(lineStyle, 8)
    await setTool(page, { mode: 'surface', submode: null })
    await waitForTool(page, { mode: 'surface', submode: null })
    await page.reload()
    await waitForDesk(page)
    assert.equal(await lineStyle(), 8)
  })
})

describe('the board frame', () => {
  let opened
  before(async () => { opened = await openSolve(['Line Normal']) })
  after(async () => { await opened?.context.close() })

  // The frame takes the current pin's colour whatever the style; the first listed tool, Surface, has colour styles.
  const threeTools = (page) => page.evaluate(() => engine.listTools().slice(0, 3).map(({ mode, submode }) => ({ mode, submode })))

  // The Pinned card marks the current pin's chip in the same draw that colours the frame.
  const pressedChip = (page) => page.getByRole('region', { name: 'Pinned' }).locator('[aria-pressed="true"]').allInnerTexts()
    .then((texts) => texts.map(chipName))
  const frameOnce = async (page, chips) => {
    await settleTo(() => pressedChip(page), chips)
    // The frame eases to the new pin's colour.
    await animationsDone(page)
    return frameColour(page)
  }

  it('gives two pins different colours, and a tool outside the pins its own', async () => {
    const { page } = opened
    const [one, two, other] = await threeTools(page)
    await page.evaluate((entries) => window.pinList.list.replace(entries), [one, two].map((t) => ({ ...t, style: null })))
    await setTool(page, one)
    const nameOf = (tool) => labelOf(page, tool)
    const first = await frameOnce(page, [await nameOf(one)])
    await setTool(page, two)
    const second = await frameOnce(page, [await nameOf(two)])
    assert.notEqual(second, first, 'two pins differ')
    await setTool(page, other)
    const neutral = await frameOnce(page, [])
    assert.notEqual(neutral, first)
    assert.notEqual(neutral, second)
  })
})

describe('the pin toggles', () => {
  let opened
  before(async () => {
    opened = await openSolve(['Line Normal', 'Sudoku Corner', 'Surface', 'Wall'])
    for (const name of ['Unpin Surface', 'Unpin Wall']) {
      await opened.page.getByRole('region', { name: 'Pinned' }).getByRole('button', { name }).click()
    }
  })
  after(async () => { await opened?.context.close() })

  it('has no Pin current tool button', async () => {
    assert.equal(await opened.page.getByRole('button', { name: 'Pin current tool' }).count(), 0)
  })

  it('leaves the engine quiet while nobody touches the page', async () => {
    await assertQuiet(opened.page)
  })

  it('shows the Mode card\'s pin pressed exactly when the current tool is pinned, and toggles it', async () => {
    const { page } = opened
    await setTool(page, { mode: 'line', submode: '1' })
    await modeCard(page).getByRole('button', { name: 'Unpin Line Normal' }).waitFor()
    assert.equal(await modeCard(page).getByRole('button', { name: 'Unpin Line Normal' }).getAttribute('aria-pressed'), 'true')
    await setTool(page, { mode: 'surface', submode: null })
    const pin = modeCard(page).getByRole('button', { name: 'Pin Surface' })
    await pin.waitFor()
    assert.equal(await pin.getAttribute('aria-pressed'), 'false')
    await pin.click()
    await settleTo(() => chipNames(page), ['Line Normal', 'Sudoku Corner', 'Surface'])
    assert.equal(await modeCard(page).getByRole('button', { name: 'Unpin Surface' }).getAttribute('aria-pressed'), 'true')
    await page.keyboard.press('Tab')
    await waitForTool(page, { mode: 'line', submode: '1' })
    await setTool(page, { mode: 'surface', submode: null })
    await waitForTool(page, { mode: 'surface', submode: null })
    await modeCard(page).getByRole('button', { name: 'Unpin Surface' }).click()
    await settleTo(() => chipNames(page), ['Line Normal', 'Sudoku Corner'])
    assert.equal(await modeCard(page).getByRole('button', { name: 'Pin Surface' }).getAttribute('aria-pressed'), 'false')
  })

  it('gives each Recent chip a pin that pins its tool and leaves the current tool alone', async () => {
    const { page } = opened
    await setTool(page, { mode: 'wall', submode: null })
    await afterChange(page)
    await setTool(page, { mode: 'surface', submode: null })
    await waitForTool(page, { mode: 'surface', submode: null })
    const wall = recentCard(page).getByRole('button', { name: 'Pin Wall' })
    await wall.waitFor()
    assert.equal(await wall.getAttribute('aria-pressed'), 'false')
    await wall.click()
    await settleTo(() => chipNames(page), ['Line Normal', 'Sudoku Corner', 'Wall'])
    assert.equal(await recentCard(page).getByRole('button', { name: /Wall/ }).count(), 0)
    assert.equal((await currentTool(page)).mode, 'surface', 'the tool did not change')
    await page.getByRole('region', { name: 'Pinned' }).getByRole('button', { name: 'Unpin Wall' }).click()
    await settleTo(() => chipNames(page), ['Line Normal', 'Sudoku Corner'])
    assert.equal((await currentTool(page)).mode, 'surface')
  })
})

// The givens a setter draws change the puzzle's id, so the Setter page keeps one pin set, and a puzzle with no pins of its own starts from the
// last pins used.
describe('the pins across puzzles', () => {
  it('stay the same on the Setter page when it opens a puzzle with other givens, and across a reload', async () => {
    const link = await editLinkOfNewBoard(browser(), { columns: 4 })
    const { page } = await openPenpa(browser(), link, { edit: true, contextOptions: DESK_SIZE })
    await waitForDesk(page)
    await setTool(page, { mode: 'line', submode: '1' })
    await page.getByRole('region', { name: 'Mode' }).getByRole('button', { name: 'Pin Line Normal' }).click()
    await settleTo(() => chipNames(page), ['Line Normal'])
    // Another board is another puzzle id, as a drawn given makes.
    const otherLink = await editLinkOfNewBoard(browser(), { columns: 5 })
    const editAddress = page.url().split(/[?#]/)[0]
    const idOf = () => page.evaluate(() => engine.getOriginalPuzzleId())
    const first = await idOf()
    await reopen(page, editAddress + otherLink)
    assert.notEqual(await idOf(), first, 'the other link is another puzzle')
    await page.reload()
    await waitForDesk(page)
    await settleTo(() => chipNames(page), ['Line Normal'])
  })

  it('start a puzzle with none of its own from the last pins used, and a puzzle with its own keeps them', async () => {
    const firstTabSet = ['Line Normal', 'Sudoku Corner']
    const first = await openSolve(firstTabSet)
    const { page } = first
    await settleTo(() => chipNames(page), firstTabSet)
    await pinnedCard(page).getByRole('button', { name: 'Unpin Line Normal' }).click()
    await settleTo(() => chipNames(page), ['Sudoku Corner'])
    const solveAddress = page.url().split(/[?#]/)[0]
    // A board of another size is another puzzle id; the Tab set is not part of an id.
    const other = await linkFromNewBoard(browser(), newBoardSolveLinkInPage, { names: ['Surface', 'Special'], size: 5 })
    await reopen(page, solveAddress + other)
    await settleTo(() => chipNames(page), ['Sudoku Corner'], 'the last pins, not this link\'s Tab set')
    await pinnedCard(page).getByRole('button', { name: 'Unpin Sudoku Corner' }).click()
    await settleTo(() => chipNames(page), [])
    await reopen(page, solveAddress + await newBoardSolveLink(browser(), firstTabSet))
    await settleTo(() => chipNames(page), ['Sudoku Corner'], 'the puzzle\'s own pins, not the last used')
  })

  it('on the Setter page start from the Tab set, not the pins last used on the solve page, and leave them be', async () => {
    const first = await openSolve(['Line Normal', 'Sudoku Corner'])
    const { page } = first
    await pinnedCard(page).getByRole('button', { name: 'Unpin Line Normal' }).click()
    await settleTo(() => chipNames(page), ['Sudoku Corner'])
    const editAddress = page.url().split(/[?#]/)[0].replace('solve.html', 'edit.html')
    await reopen(page, editAddress + await editLinkOfNewBoard(browser(), { columns: 4 }))
    await settleTo(() => chipNames(page), [])
    const solveAddress = editAddress.replace('edit.html', 'solve.html')
    const other = await linkFromNewBoard(browser(), newBoardSolveLinkInPage, { names: ['Surface', 'Special'], size: 5 })
    await reopen(page, solveAddress + other)
    await settleTo(() => chipNames(page), ['Sudoku Corner'], 'the last pins the solve page left, after the Setter page opened')
  })
})

describe('pin colours', () => {
  it('survive a preset load and the Puzzle defaults entry', inPinnedPage(async (page) => {
    const names = await pinLabels(page)
    const before = await chipColours(page)
    await choosePreset(page, 'Slitherlink')
    await undoLine(page).getByRole('button', { name: /^Undo/ }).click()
    await settleTo(() => chipColours(page), before)
    await choosePreset(page, 'Slitherlink')
    assert.notDeepEqual(await settle(() => pinLabels(page), names), names, 'other pins are showing')
    await choosePreset(page, 'Puzzle defaults')
    await settleTo(() => pinLabels(page), names)
    assert.deepEqual(await chipColours(page), before)
  }))
})

describe('the chips', () => {
  it('label the first six Z, X, C, V, B and N and later ones with a blank tab', inPinnedPage(async (page) => {
    await page.evaluate(() => window.pinList.list.replace(engine.listTools().slice(0, 8)))
    await settleTo(async () => (await pinChips(page).count()), 8)
    const keys = await pinChips(page).locator('.ui-chip-num').allInnerTexts()
    assert.deepEqual(keys, ['Z', 'X', 'C', 'V', 'B', 'N', '', ''])
  }))

  it('say Pin or Unpin in a title', inPinnedPage(async (page) => {
    assert.equal(await pinnedCard(page).getByRole('button', { name: 'Unpin Surface' }).getAttribute('title'), 'Unpin Surface')
    await setTool(page, { mode: 'wall', submode: null })
    assert.equal(await modeCard(page).getByRole('button', { name: 'Pin Wall' }).getAttribute('title'), 'Pin Wall')
  }))

  it('Recent chips have no tan bar', inPinnedPage(async (page) => {
    await useTool(page, { mode: 'wall', submode: null })
    await useTool(page, { mode: 'surface', submode: null })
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
    await showSection(page, 'Page')
    await page.getByRole('button', { name: 'Reset layout' }).first().waitFor()
    assert.equal(await page.getByRole('button', { name: /Reset pins/ }).count(), 0)
  }))
})

describe('a pin chip\'s tooltip', () => {
  const titles = (page) => pinChips(page).locator('.ui-chip-main').evaluateAll((nodes) => nodes.map((n) => n.title))
  const TITLES = ['Line', 'Corner marks', 'Shade cells']

  it('names the jump key with shortcuts on, and the hold key of a Sudoku tool', inPinnedPage(async (page) => {
    await setShortcuts(page, true)
    const [line, corner, surface] = TITLES
    await settleTo(() => titles(page), [`${line} (Z)`, `${corner} (X, hold Shift)`, `${surface} (C)`])
  }))

  it('drops the jump key but keeps the hold key once shortcuts go off', inPinnedPage(async (page) => {
    await setShortcuts(page, true)
    const [line, corner, surface] = TITLES
    await setShortcuts(page, false)
    await settleTo(() => titles(page), [line, `${corner} (hold Shift)`, surface])
  }))

  it('follows a pin to its new slot, and a seventh pin has no jump key', inPinnedPage(async (page) => {
    await setShortcuts(page, true)
    const [line, corner, surface] = TITLES
    await page.evaluate(() => window.pinList.list.replace(window.pinList.list.snapshot().reverse()))
    await settleTo(() => titles(page), [`${surface} (Z)`, `${corner} (X, hold Shift)`, `${line} (C)`])
    await page.evaluate(() => window.pinList.list.replace(engine.listTools().slice(0, 7)))
    await settleTo(async () => (await pinChips(page).count()), 7)
    const seventh = await page.evaluate(() => window.toolGuide.tooltipAttrs(window.toolGuide.findTool(engine.listTools(), window.pinList.list.snapshot()[6])).title)
    assert.equal((await titles(page))[6], seventh)
  }))
})

// The tools `tabSet` leaves unpinned.
const FIRST_EXTRA = { mode: 'number', submode: '1' }
const SECOND_EXTRA = { mode: 'sudoku', submode: '1' }
const pinPicked = async (page, tool) => {
  await setTool(page, tool)
  await modeCard(page).locator('.ui-picker-row > .ui-pin-toggle').click()
}
const storedPins = (page, key) => page.evaluate((name) => JSON.parse(localStorage.getItem(name)).pins.map(({ mode, submode }) => `${mode}/${submode ?? ''}`), key)

describe('pins with the puzzle open in two tabs', () => {
  async function inTwoTabs (options) {
    const opened = options.setter
      ? await openPenpa(browser(), await editLinkOfNewBoard(browser(), { columns: 4 }), { edit: true, contextOptions: DESK_SIZE })
      : await openSolve(['Line Normal', 'Sudoku Corner', 'Surface'])
    const first = opened.page
    await waitForDesk(first)
    const second = await opened.context.newPage()
    await second.goto(options.setter ? first.url().split('#')[0] : first.url())
    await waitForDesk(second)
    const key = options.setter ? 'chinstrap.pins:setter' : `chinstrap.pins:${await first.evaluate(() => engine.getOriginalPuzzleId())}`
    return { first, second, key }
  }

  for (const setter of [false, true]) {
    it(`keeps a pin added in the other tab, on the ${setter ? 'Setter' : 'solve'} page`, async () => {
      const { first, second, key } = await inTwoTabs({ setter })
      const before = await storedPins(first, key)
      await pinPicked(first, FIRST_EXTRA)
      await pinPicked(second, SECOND_EXTRA)
      assert.deepEqual((await storedPins(first, key)).sort(), [...before, toolKeyOf(FIRST_EXTRA), toolKeyOf(SECOND_EXTRA)].sort())
    })
  }

  it('removes and moves a pin in the stored list, keeping the other tab\'s', async () => {
    const { first, second, key } = await inTwoTabs({})
    const [, corner, surface] = await storedPins(first, key)
    await pinPicked(first, FIRST_EXTRA)
    await second.evaluate(() => window.pinList.list.remove(window.pinList.list.snapshot()[0]))
    assert.deepEqual(await storedPins(first, key), [corner, surface, toolKeyOf(FIRST_EXTRA)])
    await first.evaluate(() => window.pinList.list.move(window.pinList.list.at(2), window.pinList.list.at(1), true))
    assert.deepEqual(await storedPins(first, key), [surface, corner, toolKeyOf(FIRST_EXTRA)])
  })
})

describe('pins when the storage refuses them', () => {
  const saidTimes = (page) => page.getByRole('alert').filter({ hasText: 'pins cannot be saved' }).count()

  async function pinAndUse (page) {
    await pinPicked(page, FIRST_EXTRA)
    await pinPicked(page, SECOND_EXTRA)
    await settleTo(async () => (await pinChips(page).count()), 5)
    await pinChips(page).nth(3).locator('.ui-chip-main').click()
    await waitForTool(page, FIRST_EXTRA)
    assert.equal(await saidTimes(page), 1)
    // Dismissed, the next refused write does not bring it back.
    await page.getByRole('alert').filter({ hasText: 'pins cannot be saved' }).getByRole('button', { name: 'Dismiss' }).click()
    await pinChips(page).nth(3).locator('.ui-chip-unpin').click()
    await settleTo(async () => (await pinChips(page).count()), 4)
    assert.equal(await saidTimes(page), 0)
  }

  for (const [when, setup] of [['as the page opens', (context) => context.addInitScript(refuseStorageInPage, PINS_REFUSED)], ['only after it has opened', undefined]]) {
    it(`still pins, uses and removes tools and says so once, refused ${when}`, async () => {
      const opened = await openSolvePage(browser(), await newBoardSolveLink(browser(), ['Line Normal', 'Sudoku Corner', 'Surface']), { setup })
      if (!setup) {
        await opened.page.evaluate(refuseStorageInPage, PINS_REFUSED)
      }
      await pinAndUse(opened.page)
      assert.deepEqual(opened.errors, [])
    })
  }
})
