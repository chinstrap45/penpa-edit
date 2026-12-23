// The pins and the Tab cycle of `solve.html`: the engine reports the link's Tab set, the Pinned card seeds from it once
// per puzzle (or from the last pins used, #848) and keeps it across reloads, Tab, Shift+Tab, Enter and Z/X/C/V step or jump between pins, a pin remembers its
// style, and the board's frame tells the pins apart; a pin keeps its colour, the chips are labelled with their keys and tooltips, and the Settings has no Reset pins. The UI is found by role and accessible name, the board by what Penpa+
// would save (`readEngineState`, defined by recorder.js); the keys are real key presses.
import assert from 'node:assert/strict'
import { before, after, describe, it } from 'node:test'
import { linkFromNewBoard, newBoardSolveLinkInPage, openPenpa, DESK_SIZE, animationsDone, afterChange, assertQuiet, cardBodyButtons, chipName, currentTool, newBoardSolveLink, openSolvePage, setTool, storedEntries, typedDigits, useBrowser, useTool, waitForDesk, waitForTool, recentCard, setShortcuts, showSection } from './page.mjs'
import { clickCell } from './replay.mjs'
import { settle, settleTo } from './settle.mjs'
import { editLinkOfNewBoard, reopen } from './setter-page.mjs'

import { chipColours, undoLine, toolNamed, withPinnedPage, pinLabels, pinChips, pinnedCard, modeCard, choosePreset } from './pin-card.mjs'

const browser = useBrowser()
const colourOfChip = async (page, name) => {
  const texts = await pinLabels(page)
  return (await chipColours(page))[texts.indexOf(name)]
}
const pinToolAt = async (page, index) => {
  const tool = await page.evaluate((i) => { const t = engine.listTools()[i]; return { mode: t.mode, submode: t.submode, name: window.toolGuide.chipLabel(t) } }, index)
  await setTool(page, { mode: tool.mode, submode: tool.submode })
  await modeCard(page).getByRole('button', { name: `Pin ${tool.name}`, exact: true }).click()
  return tool.name
}
const inPinnedPage = (body) => withPinnedPage(browser, body)

// Index in `pu.centerlist` of a cell clear of the board's edges.
const CELL = 12

const openSolve = async (tabSet) => openSolvePage(browser(), await newBoardSolveLink(browser(), tabSet))

const pinnedChips = (page) => cardBodyButtons(page, 'Pinned', { name: /^(?!Undo|Unpin|Save pins)/ })
const chipNames = async (page) => (await pinnedChips(page).allInnerTexts()).map(chipName)

const frameColour = (page) => page.getByRole('region', { name: 'Board' }).evaluate((card) => getComputedStyle(card).outlineColor)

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
    const { chosen, now } = await page.evaluate(() => {
      const style = document.querySelector('section[aria-label="Mode"] .ui-stylebtn[aria-pressed="false"]')
      style.click()
      const chosen = engine.getTool().style
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', bubbles: true }))
      return { chosen, now: engine.getTool().style }
    })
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
    await page.getByRole('button', { name: 'Unpin Line Normal' }).click()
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
      await page.evaluate(([k, saved]) => { localStorage.removeItem('chinstrap.pins-last'); localStorage.setItem(k, JSON.stringify(saved)) }, [key, value])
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

const BOARD_BODY = 'section[aria-label="Board"] .ui-body'
const PINNED_BODY = 'section[aria-label="Pinned"] .ui-body'
const RULES_BODY = 'section[aria-label="Rules"] .ui-body'
const overCentre = async (page, selector) => {
  const box = await page.locator(selector).boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
}
// Records every wheel event's `defaultPrevented` from now, read after every handler has run; `true` means the page's own scrolling was stopped.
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

  it('counts a notch of 120, or of 3 lines, as one step and carries nothing over', async () => {
    const { page } = opened
    await freshSwipe(page)
    await toLine(page)
    await wheelBurst(page, [120, 120, 120, 120, 120])
    // Five steps from Line round four pins to Surface; a carried 20 per notch would make a sixth, Special.
    await waitForTool(page, { mode: 'surface', submode: null }, 'five notches of 120 are five steps')
    await toLine(page)
    await wheelBurst(page, [3], { deltaMode: 1 })
    await waitForTool(page, { mode: 'surface', submode: null }, '3 lines are a notch')
  })

  it('adds up a trackpad\'s small deltas: 60 of 100 px is no step, 100 is one', async () => {
    const { page } = opened
    await freshSwipe(page)
    await toLine(page)
    await wheelBurst(page, [10, 10, 10, 10, 10, 10])
    assert.equal(await modeNow(page), 'line', '60 of 100 px is no step')
    await wheelBurst(page, [10, 10, 10, 10])
    await waitForTool(page, { mode: 'surface', submode: null }, '100 px in all is one step')
  })

  it('moves one swipe at most three steps', async () => {
    const { page } = opened
    await freshSwipe(page)
    await toLine(page)
    await wheelBurst(page, Array(60).fill(10))
    await waitForTool(page, { mode: 'symbol', submode: 'circle_L' }, '600 px of small deltas in one swipe are three steps, not six')
  })

  it('starts a new sum when the direction changes', async () => {
    const { page } = opened
    await freshSwipe(page)
    await toLine(page)
    await wheelBurst(page, [60, -50, -50])
    // Without the reset the sum is 60 - 100 = -40 and nothing steps; with it, -100 is one step up from Line to Shape.
    await waitForTool(page, { mode: 'symbol', submode: 'circle_L' }, '-100 after the turn is one step up')
  })

  it('forgets a leftover after a pause', async () => {
    const { page } = opened
    await toLine(page)
    await wheelBurst(page, [60])
    // A sleep, allowed for a "nothing happened" check: the swipe gap is 300 ms of the clock.
    await page.waitForTimeout(400)
    await wheelBurst(page, [60])
    await afterChange(page)
    assert.equal(await modeNow(page), 'line', '60 and 60 a pause apart are no step')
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
    for (let i = 0; i < 12; i += 1) await page.getByRole('region', { name: 'Board' }).getByRole('button', { name: 'Zoom in' }).click()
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

  const styleButton = (name) => opened.page.getByRole('region', { name: 'Mode' }).getByRole('group', { name: 'Style' }).getByRole('button', { name })

  it('returns a pin with the last style used on it, though another pin of the mode used another', async () => {
    const { page } = opened
    await setTool(page, { mode: 'line', submode: '1' })
    await styleButton('red').click()
    await settleTo(async () => (await currentTool(page)).style, 8)
    await page.keyboard.press('Tab')
    await waitForTool(page, { mode: 'line', submode: '2' })
    await styleButton('blue').click()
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
    const nameOf = (tool) => page.evaluate((t) => window.toolGuide.chipLabel(engine.listTools().find((x) => x.mode === t.mode && x.submode === t.submode)), tool)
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

  const modeCard = (page) => page.getByRole('region', { name: 'Mode' })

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

// #848: the givens a setter draws change the puzzle's id, so the Setter page keeps one pin set, and a puzzle with no pins of its
// own starts from the last pins used.
describe('the pins across puzzles', () => {
  it('stay the same on the Setter page when it opens a puzzle with other givens, and across a reload', async () => {
    const link = await editLinkOfNewBoard(browser(), { columns: 4 })
    const { context, page } = await openPenpa(browser(), link, { edit: true, contextOptions: DESK_SIZE })
    try {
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
    } finally {
      await context.close()
    }
  })

  it('start a puzzle with none of its own from the last pins used, and a puzzle with its own keeps them', async () => {
    const firstTabSet = ['Line Normal', 'Sudoku Corner']
    const first = await openSolve(firstTabSet)
    try {
      const { page } = first
      await settleTo(() => chipNames(page), firstTabSet)
      await page.getByRole('button', { name: 'Unpin Line Normal' }).click()
      await settleTo(() => chipNames(page), ['Sudoku Corner'])
      const solveAddress = page.url().split(/[?#]/)[0]
      // A board of another size is another puzzle id; the Tab set is not part of an id.
      const other = await linkFromNewBoard(browser(), newBoardSolveLinkInPage, { names: ['Surface', 'Special'], size: 5 })
      await reopen(page, solveAddress + other)
      await settleTo(() => chipNames(page), ['Sudoku Corner'], 'the last pins, not this link\'s Tab set')
      await page.getByRole('button', { name: 'Unpin Sudoku Corner' }).click()
      await settleTo(() => chipNames(page), [])
      // The last pins are now none, and the first puzzle's own are not.
      await reopen(page, solveAddress + await newBoardSolveLink(browser(), firstTabSet))
      await settleTo(() => chipNames(page), ['Sudoku Corner'], 'the puzzle\'s own pins, not the last used')
    } finally {
      await first.context.close()
    }
  })

  it('on the Setter page start from the Tab set, not the pins last used on the solve page, and leave them be', async () => {
    const first = await openSolve(['Line Normal', 'Sudoku Corner'])
    try {
      const { page } = first
      await page.getByRole('button', { name: 'Unpin Line Normal' }).click()
      await settleTo(() => chipNames(page), ['Sudoku Corner'])
      const editAddress = page.url().split(/[?#]/)[0].replace('solve.html', 'edit.html')
      await reopen(page, editAddress + await editLinkOfNewBoard(browser(), { columns: 4 }))
      await settleTo(() => chipNames(page), [])
      // Opening the Setter page leaves the solve page's last pins alone.
      const solveAddress = editAddress.replace('edit.html', 'solve.html')
      const other = await linkFromNewBoard(browser(), newBoardSolveLinkInPage, { names: ['Surface', 'Special'], size: 5 })
      await reopen(page, solveAddress + other)
      await settleTo(() => chipNames(page), ['Sudoku Corner'], 'the last pins the solve page left, after the Setter page opened')
    } finally {
      await first.context.close()
    }
  })
})

describe('pin colours', () => {
  it('give every pin its own colour, however many there are', inPinnedPage(async (page) => {
    const count = await page.evaluate(() => { window.pinList.list.replace(engine.listTools()); return engine.listTools().length })
    assert.ok(count > 30, `${count} pins, well past a short palette`)
    await settleTo(async () => (await chipColours(page)).length, count)
    const colours = await chipColours(page)
    assert.equal(new Set(colours).size, count, `${count} pins, ${new Set(colours).size} different colours`)
  }))

  it('keep a tool\'s colour when it is pinned again, though another tool was pinned meanwhile', inPinnedPage(async (page) => {
    await page.evaluate(() => window.pinList.list.replace(engine.listTools().slice(0, 8)))
    await settleTo(async () => (await chipColours(page)).length, 8)
    const names = await pinLabels(page)
    const before = await colourOfChip(page, names[2])
    await pinnedCard(page).getByRole('button', { name: `Unpin ${names[2]}` }).click()
    await settleTo(async () => (await pinLabels(page)).length, 7)
    await pinToolAt(page, 8)
    await settleTo(async () => (await pinLabels(page)).length, 8)
    await setTool(page, await toolNamed(page, names[2]))
    await modeCard(page).getByRole('button', { name: `Pin ${names[2]}`, exact: true }).click()
    await settleTo(async () => (await pinLabels(page)).length, 9)
    assert.equal(await colourOfChip(page, names[2]), before)
    const colours = await chipColours(page)
    assert.equal(new Set(colours).size, 9, `still nine different colours: ${colours}`)
  }))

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

  // A stored value this code did not write must not reach a chip's colour: each of these is read as no colour for the tool.
  for (const colours of [null, 'red', { 'line/1': 1.5, 'sudoku/2': 'x', 'surface/': -1 }]) {
    it(`are real colours whatever a stored value holds: ${JSON.stringify(colours)}`, inPinnedPage(async (page) => {
      await page.evaluate((bad) => {
        const key = Object.keys(localStorage).find((k) => k.startsWith('chinstrap.pins:'))
        localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)), colours: bad }))
      }, colours)
      await page.reload()
      await waitForDesk(page)
      await settleTo(async () => (await chipColours(page)).length, 3)
      const drawn = await chipColours(page)
      assert.equal(drawn.every((c) => /^oklch\(0\.\d/.test(c)), true, `colours: ${drawn}`)
      assert.equal(new Set(drawn).size, 3)
    }))
  }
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
  // The titles of PIN_TAB_SET's chips with no key to name: each shows its full name, so the plain name alone.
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
