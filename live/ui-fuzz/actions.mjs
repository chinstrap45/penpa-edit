// Each action is one step that leaves the mouse up, no key held and no list or dialog open, so a shrunk list reads as plain
// steps and replays from its numbers. A list names its puzzle first, so its path replays on the same one.
import fc from 'fast-check'
import { cardBar, CARDS, columnBar, dragCardBar, dragColumnBar, liftCard, moveCard, readDeskInPage } from '../desk-layout.mjs'
import { DRAG_REACH, pointsInPage } from '../fuzz.mjs'
import { cardsMenuItem, CLOSEABLE_CARDS, closeCardsMenu, closeSettings, openCardsMenu, openSettings, showSection, waitForDesk } from '../page.mjs'
import { choosePreset, closed, openList, pinnedCard, presetField, presetList, saveButton, savePreset } from '../pin-card.mjs'
import { pickInModeCard, pointPixel } from '../replay.mjs'
import { settle } from '../settle.mjs'
import { PIN_KEYS } from './rules.mjs'

export const WINDOW_SIZES = [
  { width: 1366, height: 768 }, { width: 1440, height: 900 }, { width: 1536, height: 864 }, { width: 1600, height: 900 }, { width: 1920, height: 1080 }
]
// A tool or a board point is drawn as a number the run wraps to what the page offers then (the puzzle's tools, the points
// the current mode takes), so a list replays from its numbers on any puzzle.
const PICK = fc.nat({ max: 999 })
const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9']
const MAX_DRAG_POINTS = 3
const DRAG = fc.array(PICK, { minLength: 2, maxLength: MAX_DRAG_POINTS })
const UNDO_KEY = 'Control+z'
const REDO_KEY = 'Control+y'
export const AREAS = ['bar', 'board', 'pinned', 'mode', 'recent', 'layout', 'theme']
const FOCUS_FACTOR = 5
const SIDES = ['left', 'right']
// Where a moved card is dropped: a slot beside another side card, or the Board's end a side column with no card would take.
const DROPS = [...CLOSEABLE_CARDS, ...SIDES.map((side) => `${side} end of the Board`)]
const BOARD_END_INSET_PX = 20
const SLOTS = ['above', 'below']
const FOLDS = ['arrow', 'double-click']
const MOVES = [-240, -80, -20, 0, 20, 80, 240]
const MOVE = fc.nat({ max: MOVES.length - 1 })
const DRAG_MOVES = 5
const INTERRUPTIONS = ['Escape', 'resize', 'blur']
const RELOAD_TIMEOUT_MS = 30000
const PAUSE_KEY = 'F4'
const THEME_OPTIONS = { system: 'Same as my system', light: 'Light', dark: 'Dark' }
// The pins' own unpin buttons (docs/ui/pins.js): a role-and-name match on "Unpin " also takes the "Unpin all" button.
// `live/unpin-all.live.mjs` checks it finds one per pin on the real page.
export const UNPIN_SELECTOR = '.ui-pins .ui-chip-unpin'

async function boardPoints (page) {
  const offered = await page.evaluate(pointsInPage)
  if (!offered.points.length) throw new Error('the board offers no point in the current mode')
  return offered
}

async function drag (page, [first, ...rest], button) {
  const { points, size } = await boardPoints(page)
  let at = points[first % points.length]
  const start = await pointPixel(page, at.num)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down({ button })
  try {
    for (const pick of rest) {
      const from = at
      const near = points.filter((p) => p.num !== from.num && Math.hypot(p.x - from.x, p.y - from.y) <= DRAG_REACH * size)
      at = near.length ? near[pick % near.length] : from
      const { x, y } = await pointPixel(page, at.num)
      await page.mouse.move(x, y)
    }
  } finally {
    await page.mouse.up({ button })
  }
}

async function boardPixel (page, pick) {
  const { points } = await boardPoints(page)
  return pointPixel(page, points[pick % points.length].num)
}

async function history (page, name, key, via) {
  if (via === 'key') return page.keyboard.press(key)
  const button = page.getByRole('button', { name, exact: true })
  if (!await button.evaluate((node) => node.hasAttribute('disabled'))) await button.click()
}

const button = (scope, name) => scope.getByRole('button', { name, exact: true })
const card = (page, name) => page.getByRole('region', { name, exact: true })
const settingsDialog = (page) => page.getByRole('dialog', { name: 'Settings' })
const isDisabled = (locator) => locator.evaluate((node) => node.hasAttribute('disabled') || node.getAttribute('aria-disabled') === 'true')

// What a step that found its control under something else (an open list or popup) resolves to: a click there reaches what
// is on top, so the step does nothing.
const COVERED = 'covered by something else'

async function reachable (locator) {
  await locator.scrollIntoViewIfNeeded()
  const box = await locator.boundingBox()
  if (!box) return false
  return locator.evaluate((node, { x, y }) => {
    const hit = document.elementFromPoint(x, y)
    // The hit is inside the element, or inside the Web Awesome control whose shadow DOM holds it (a slotted label).
    for (let n = node; n; n = n.getRootNode().host) if (n.contains(hit)) return true
    return false
  }, { x: box.x + box.width / 2, y: box.y + box.height / 2 })
}

async function clickReachable (locator) {
  if (!await reachable(locator)) return COVERED
  await locator.click()
}

async function clickNth (locator, pick, none) {
  const count = await locator.count()
  if (!count) return none
  const target = locator.nth(pick % count)
  const name = (await target.getAttribute('aria-label')) ?? (await target.innerText()).replace(/\s+/g, ' ').trim()
  return (await clickReachable(target)) ?? name
}

const CARD_CLOSED = 'card closed'

const isOpen = (page, name) => card(page, name).isVisible()
const heading = (page, name) => card(page, name).locator('.ui-head h2')

const isFolded = (page, name) => button(card(page, name), `Unfold the ${name} card`).isVisible()

// A step inside a card needs it on the desk with its body showing.
const inOpenCard = (name, run) => async (page, arg) => {
  if (!await isOpen(page, name)) return CARD_CLOSED
  if (await isFolded(page, name)) return 'card folded'
  return run(page, arg)
}

async function headingCentre (page, name) {
  const section = card(page, name)
  if (!await section.isVisible()) return null
  const box = await heading(page, name).boundingBox()
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

async function mouseDrag (page, from, dx, dy, midway) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  try {
    await page.mouse.move(from.x + dx / 2, from.y + dy / 2, { steps: DRAG_MOVES })
    await midway?.()
    await page.mouse.move(from.x + dx, from.y + dy, { steps: DRAG_MOVES })
  } finally {
    await page.mouse.up()
  }
}

const NO_BAR = 'no bar to drag'

// A bar is off the desk with its column or card, and a bar that can move nothing is not drawn.
async function dragBar (bar, drag) {
  if (!await bar.isVisible()) return NO_BAR
  if (!await reachable(bar)) return COVERED
  await drag()
}

// A card already dropped on the Board's end stays where it is unless that column is off the desk.
async function dropOnBoardEnd (page, name, side) {
  const box = await card(page, 'Board').boundingBox()
  const x = side === 'left' ? box.x + BOARD_END_INSET_PX : box.x + box.width - BOARD_END_INSET_PX
  await liftCard(page, name, { x, y: box.y + box.height / 2 })
  await page.mouse.up()
}

async function inSettings (page, inDialog) {
  const result = await inDialog(await openSettings(page))
  // The callback may have closed the dialog itself, and an Escape then would reach the page.
  if (await settingsDialog(page).isVisible()) await closeSettings(page)
  await settingsDialog(page).waitFor({ state: 'hidden' })
  return result
}

const otherSize = (page) => WINDOW_SIZES[page.viewportSize().width === WINDOW_SIZES[0].width ? WINDOW_SIZES.length - 1 : 0]

async function inPresetList (page, inList) {
  if (!await reachable(presetField(page))) return COVERED
  await openList(page)
  const result = await inList(presetList(page))
  await presetField(page).press('Escape')
  await closed(page)
  return result
}

// Each kind: `kind` its name, `area` the one of AREAS it exercises, `weight` how often it is drawn against the others, `arg` the
// arbitrary of its argument, `label(arg)` the step as a list prints it (no comma: a printed list is joined by commas), and
// `run(page, arg)` the step, resolving to words for what the wrapped numbers picked, or nothing.
export const KINDS = [
  {
    kind: 'mode pick',
    area: 'mode',
    weight: 3,
    arg: PICK,
    label: (pick) => `pick tool ${pick} in the Mode card`,
    run: inOpenCard('Mode', async (page, pick) => {
      const tools = await page.evaluate(() => engine.listTools())
      const tool = tools[pick % tools.length]
      if (!await reachable(card(page, 'Mode').getByRole('combobox', { name: 'Tool' }))) return COVERED
      await pickInModeCard(page, tool)
      return tool.name
    })
  },
  {
    kind: 'click',
    area: 'board',
    weight: 5,
    arg: PICK,
    label: (pick) => `click board point ${pick}`,
    run: async (page, pick) => {
      const { x, y } = await boardPixel(page, pick)
      await page.mouse.click(x, y)
    }
  },
  {
    kind: 'digit',
    area: 'board',
    weight: 4,
    arg: fc.tuple(PICK, fc.constantFrom(...DIGITS)),
    label: ([pick, digit]) => `click board point ${pick} and type ${digit}`,
    run: async (page, [pick, digit]) => {
      const { x, y } = await boardPixel(page, pick)
      await page.mouse.click(x, y)
      await page.keyboard.press(digit)
    }
  },
  {
    kind: 'drag',
    area: 'board',
    weight: 3,
    arg: DRAG,
    label: ([first, ...rest]) => `drag from board point ${first} through neighbours ${rest.join(' ')}`,
    run: (page, picks) => drag(page, picks, 'left')
  },
  {
    kind: 'right drag',
    area: 'board',
    weight: 2,
    arg: DRAG,
    label: ([first, ...rest]) => `right-drag from board point ${first} through neighbours ${rest.join(' ')}`,
    run: (page, picks) => drag(page, picks, 'right')
  },
  {
    kind: 'undo',
    area: 'bar',
    weight: 2,
    arg: fc.constantFrom('button', 'key'),
    label: (via) => `undo by ${via}`,
    run: (page, via) => history(page, 'Undo', UNDO_KEY, via)
  },
  {
    kind: 'redo',
    area: 'bar',
    weight: 2,
    arg: fc.constantFrom('button', 'key'),
    label: (via) => `redo by ${via}`,
    run: (page, via) => history(page, 'Redo', REDO_KEY, via)
  },
  {
    kind: 'resize',
    area: 'layout',
    weight: 1,
    arg: fc.nat({ max: WINDOW_SIZES.length - 1 }),
    label: (i) => `resize to ${WINDOW_SIZES[i].width}x${WINDOW_SIZES[i].height}`,
    run: async (page, i) => {
      await page.setViewportSize(WINDOW_SIZES[i])
      await waitForDeskSettled(page)
    }
  },
  {
    kind: 'mode search',
    area: 'mode',
    weight: 2,
    arg: fc.tuple(PICK, PICK),
    label: ([tool, word]) => `search the Mode card for word ${word} of tool ${tool} and press Enter`,
    run: inOpenCard('Mode', async (page, [pick, wordPick]) => {
      const tools = await page.evaluate(() => engine.listTools())
      const words = tools[pick % tools.length].name.split(/[^\p{L}\p{N}]+/u).filter((w) => w !== '')
      const word = words[wordPick % words.length]
      const field = card(page, 'Mode').getByRole('combobox', { name: 'Tool' })
      if (!await reachable(field)) return COVERED
      await field.click()
      await field.fill(word)
      await field.press('Enter')
      // Enter with no match keeps the list open; Escape leaves the field either way.
      await field.press('Escape')
      return word
    })
  },
  {
    kind: 'pin toggle',
    area: 'pinned',
    weight: 2,
    arg: fc.constant(null),
    label: () => 'pin or unpin the current tool in the Mode card',
    run: inOpenCard('Mode', async (page) => {
      const toggle = card(page, 'Mode').getByRole('button', { name: /^(Pin|Unpin) / })
      if (!await toggle.count() || await isDisabled(toggle.first())) return 'no pin button'
      return clickNth(toggle, 0)
    })
  },
  {
    kind: 'unpin',
    area: 'pinned',
    weight: 1,
    arg: PICK,
    label: (pick) => `unpin pin ${pick} in the Pinned card`,
    run: inOpenCard('Pinned', (page, pick) => clickNth(pinnedCard(page).locator(UNPIN_SELECTOR), pick, 'no pin'))
  },
  {
    kind: 'pin pick',
    area: 'pinned',
    weight: 2,
    arg: PICK,
    label: (pick) => `pick pin ${pick} in the Pinned card`,
    run: inOpenCard('Pinned', (page, pick) => clickNth(pinnedCard(page).locator('.ui-pins .ui-chip-main'), pick, 'no pin'))
  },
  {
    kind: 'pin key',
    area: 'pinned',
    weight: 2,
    // The key as typed (`z`); a chip shows it in capitals. A key press looks for no control, so it needs no open Pinned card.
    arg: fc.constantFrom(...PIN_KEYS.map((key) => key.toLowerCase())),
    label: (key) => `press pin key ${key.toUpperCase()}`,
    run: (page, key) => page.keyboard.press(key)
  },
  {
    kind: 'pin drag',
    area: 'pinned',
    weight: 1,
    arg: fc.tuple(PICK, PICK),
    label: ([from, to]) => `drag pin ${from} onto pin ${to}`,
    run: inOpenCard('Pinned', async (page, [from, to]) => {
      const chips = pinnedCard(page).locator('.ui-pins .ui-chip')
      const count = await chips.count()
      if (count < 2) return 'fewer than two pins'
      const target = chips.nth(to % count)
      if (!await reachable(chips.nth(from % count)) || !await reachable(target)) return COVERED
      const box = await target.boundingBox()
      await chips.nth(from % count).dragTo(target, { targetPosition: { x: 2, y: box.height / 2 } })
    })
  },
  {
    kind: 'recent pick',
    area: 'recent',
    weight: 2,
    arg: PICK,
    label: (pick) => `pick tool ${pick} in the Recent card`,
    run: inOpenCard('Recent', (page, pick) => clickNth(card(page, 'Recent').locator('.ui-recent .ui-chip-main'), pick, 'nothing recent'))
  },
  {
    kind: 'recent pin',
    area: 'recent',
    weight: 1,
    arg: PICK,
    label: (pick) => `pin tool ${pick} from the Recent card`,
    run: inOpenCard('Recent', (page, pick) => clickNth(card(page, 'Recent').getByRole('button', { name: /^Pin / }), pick, 'nothing recent'))
  },
  {
    kind: 'preset load',
    area: 'pinned',
    weight: 1,
    arg: PICK,
    label: (pick) => `load preset ${pick}`,
    run: inOpenCard('Pinned', async (page, pick) => {
      const name = await inPresetList(page, async (list) => {
        const options = list.getByRole('option')
        // The option's name, which leaves out the note Puzzle defaults shows under its name (pin-presets.js, `aria-hidden`).
        return options.nth(pick % await options.count()).evaluate((option) => {
          const named = option.cloneNode(true)
          named.querySelectorAll('[aria-hidden="true"]').forEach((node) => node.remove())
          return named.textContent.replace(/\s+/g, ' ').trim()
        })
      })
      if (name === COVERED) return name
      await choosePreset(page, name)
      return name
    })
  },
  {
    kind: 'preset save',
    area: 'pinned',
    weight: 1,
    arg: fc.nat({ max: 3 }),
    label: (n) => `save the pins as preset Fuzz ${n}`,
    run: inOpenCard('Pinned', async (page, n) => {
      const save = saveButton(page)
      if (await isDisabled(save)) return 'save is off'
      if (!await reachable(save)) return COVERED
      await savePreset(page, `Fuzz ${n}`)
    })
  },
  {
    kind: 'preset star',
    area: 'pinned',
    weight: 1,
    arg: PICK,
    label: (pick) => `star or unstar preset ${pick}`,
    run: inOpenCard('Pinned', (page, pick) => inPresetList(page, (list) => clickNth(list.getByRole('button', { name: /^Favourite / }), pick, 'no preset')))
  },
  {
    kind: 'preset delete',
    area: 'pinned',
    weight: 1,
    arg: fc.tuple(PICK, fc.boolean()),
    label: ([pick, undo]) => `delete saved preset ${pick}${undo ? ' and undo it' : ''}`,
    run: inOpenCard('Pinned', (page, [pick, undo]) => inPresetList(page, async (list) => {
      const deleted = await clickNth(list.getByRole('button', { name: /^Delete preset / }), pick, 'no saved preset')
      if (undo && deleted.startsWith('Delete preset ')) await pinnedCard(page).getByRole('button', { name: /^Undo delete of / }).click()
      return deleted
    }))
  },
  {
    kind: 'column bar drag',
    area: 'layout',
    weight: 2,
    arg: fc.tuple(fc.nat({ max: SIDES.length - 1 }), MOVE),
    label: ([side, dx]) => `drag the ${SIDES[side]} column bar by ${MOVES[dx]}`,
    run: (page, [side, dx]) => dragBar(columnBar(page, SIDES[side]), () => dragColumnBar(page, SIDES[side], MOVES[dx]))
  },
  {
    kind: 'card bar drag',
    area: 'layout',
    weight: 2,
    // Picked among the bars drawn: most cards have none, the bottom card of each column and a card over closed ones.
    arg: fc.tuple(PICK, MOVE),
    label: ([pick, dy]) => `drag drawn card bar ${pick} by ${MOVES[dy]}`,
    run: async (page, [pick, dy]) => {
      const drawn = []
      for (const name of CLOSEABLE_CARDS) if (await cardBar(page, name).isVisible()) drawn.push(name)
      if (!drawn.length) return NO_BAR
      const name = drawn[pick % drawn.length]
      return (await dragBar(cardBar(page, name), () => dragCardBar(page, name, MOVES[dy]))) ?? `the bar under ${name}`
    }
  },
  {
    kind: 'card move',
    area: 'layout',
    weight: 3,
    arg: fc.tuple(fc.nat({ max: CLOSEABLE_CARDS.length - 1 }), fc.nat({ max: DROPS.length - 1 }), fc.constantFrom(...SLOTS)),
    label: ([c, to, where]) => `move the ${CLOSEABLE_CARDS[c]} card ${to < CLOSEABLE_CARDS.length ? `${where} the ${DROPS[to]} card` : `to the ${DROPS[to]}`}`,
    run: async (page, [c, to, where]) => {
      const name = CLOSEABLE_CARDS[c]
      if (!await isOpen(page, name)) return CARD_CLOSED
      const target = DROPS[to]
      if (target === name) return 'onto itself'
      if (to < CLOSEABLE_CARDS.length && !await isOpen(page, target)) return 'target closed'
      if (!await reachable(heading(page, name))) return COVERED
      if (to < CLOSEABLE_CARDS.length) await moveCard(page, name, where, target)
      else await dropOnBoardEnd(page, name, SIDES[to - CLOSEABLE_CARDS.length])
    }
  },
  {
    kind: 'fold card',
    area: 'layout',
    weight: 2,
    arg: fc.tuple(fc.nat({ max: CLOSEABLE_CARDS.length - 1 }), fc.constantFrom(...FOLDS)),
    label: ([c, by]) => `fold or unfold the ${CLOSEABLE_CARDS[c]} card by ${by === 'arrow' ? 'its arrow' : 'a double-click on its title'}`,
    run: async (page, [c, by]) => {
      const name = CLOSEABLE_CARDS[c]
      if (!await isOpen(page, name)) return CARD_CLOSED
      const control = by === 'arrow' ? card(page, name).getByRole('button', { name: /^(Fold|Unfold) / }) : heading(page, name)
      if (!await reachable(control)) return COVERED
      if (by === 'arrow') await control.click()
      else await control.dblclick()
    }
  },
  {
    kind: 'interrupted drag',
    area: 'layout',
    weight: 1,
    arg: fc.tuple(fc.nat({ max: CARDS.length - 1 }), fc.constantFrom(...INTERRUPTIONS)),
    label: ([c, how]) => `drag the ${CARDS[c]} card and ${how === 'Escape' ? 'press Escape' : how === 'resize' ? 'resize the window' : 'leave the window'} halfway`,
    run: async (page, [c, how]) => {
      const from = await headingCentre(page, CARDS[c])
      if (!from) return CARD_CLOSED
      const midway = {
        Escape: () => page.keyboard.press('Escape'),
        resize: () => page.setViewportSize(otherSize(page)),
        // Headless Chromium keeps its page focused, so the window losing focus is the event the page would hear.
        blur: () => page.evaluate(() => window.dispatchEvent(new Event('blur')))
      }[how]
      await mouseDrag(page, from, MOVES[MOVES.length - 2], MOVES[MOVES.length - 2], midway)
      if (how === 'resize') await waitForDeskSettled(page)
    }
  },
  {
    kind: 'close card',
    area: 'layout',
    weight: 1,
    arg: fc.nat({ max: CLOSEABLE_CARDS.length - 1 }),
    label: (c) => `close the ${CLOSEABLE_CARDS[c]} card`,
    run: async (page, c) => {
      const close = button(page, `Close the ${CLOSEABLE_CARDS[c]} card`)
      if (!await close.isVisible()) return 'already closed'
      return clickReachable(close)
    }
  },
  {
    kind: 'reopen card',
    area: 'layout',
    weight: 1,
    arg: fc.nat({ max: CLOSEABLE_CARDS.length - 1 }),
    label: (c) => `reopen the ${CLOSEABLE_CARDS[c]} card from the Cards menu`,
    run: async (page, c) => {
      await openCardsMenu(page)
      const item = cardsMenuItem(page, CLOSEABLE_CARDS[c])
      const { checked, disabled } = await item.evaluate((node) => ({ checked: node.checked, disabled: node.disabled }))
      if (!checked && !disabled) await item.click()
      await closeCardsMenu(page)
      if (disabled) return 'nothing to show in this puzzle'
      if (checked) return 'already shown'
    }
  },
  {
    kind: 'reset layout',
    area: 'layout',
    weight: 1,
    arg: fc.constant(null),
    label: () => 'Reset layout in the Settings dialog',
    run: (page) => inSettings(page, async () => (await showSection(page, 'Page')).getByRole('button', { name: 'Reset layout' }).click())
  },
  {
    kind: 'theme',
    area: 'theme',
    weight: 1,
    arg: fc.constantFrom(...Object.keys(THEME_OPTIONS)),
    label: (theme) => `choose ${THEME_OPTIONS[theme]} as the theme in Settings`,
    run: (page, theme) => inSettings(page, async (dialog) => {
      await showSection(page, 'Page')
      await dialog.getByRole('combobox', { name: 'Theme', exact: true }).click()
      await page.getByRole('option', { name: THEME_OPTIONS[theme], exact: true }).click()
    })
  },
  {
    kind: 'restart',
    area: 'bar',
    weight: 1,
    arg: fc.boolean(),
    label: (confirm) => `Restart and ${confirm ? 'confirm' : 'cancel'}`,
    run: async (page, confirm) => {
      await button(page, 'Restart').click()
      const dialog = page.getByRole('dialog', { name: 'Restart the puzzle?' })
      await dialog.waitFor()
      await button(page, confirm ? 'Restart puzzle' : 'Cancel').click()
      await dialog.waitFor({ state: 'hidden' })
    }
  },
  {
    kind: 'pause and resume',
    area: 'bar',
    weight: 1,
    arg: fc.tuple(fc.constantFrom('button', PAUSE_KEY), fc.constantFrom('button', 'cover', PAUSE_KEY)),
    label: ([pause, resume]) => `pause by ${pause} and resume by ${resume}`,
    run: async (page, [pause, resume]) => {
      const cover = card(page, 'Paused')
      if (pause === PAUSE_KEY) await page.keyboard.press(PAUSE_KEY)
      else await button(page, 'Pause').click()
      await cover.waitFor()
      if (resume === PAUSE_KEY) await page.keyboard.press(PAUSE_KEY)
      else if (resume === 'cover') await button(cover, 'Resume').click()
      else await button(page.locator('.ui-bar'), 'Resume').click()
      await cover.waitFor({ state: 'hidden' })
    }
  },
  {
    kind: 'reload',
    area: 'layout',
    weight: 1,
    arg: fc.constant(null),
    label: () => 'reload the page',
    run: async (page) => {
      await page.reload({ timeout: RELOAD_TIMEOUT_MS })
      await waitForDesk(page)
    }
  }
]

// The desk lays out again and the board refits in a ResizeObserver after `setViewportSize` has returned, so the step
// waits until the cards' rectangles stop moving: a snapshot taken before would be a layout still on its way.
const waitForDeskSettled = (page) => settle(() => page.evaluate(readDeskInPage, CARDS))

// `kind` and `arg` are what `rules.mjs` reads of the step.
function commandOf (k, arg) {
  let picked = null
  return {
    kind: k.kind,
    area: k.area,
    arg,
    check: () => true,
    run: async (model, real) => { picked = (await k.run(real.page, arg)) ?? null },
    toString: () => k.label(arg) + (picked ? ` (${picked.replaceAll(',', ' ')})` : '')
  }
}

export const REPLAY_PATH = /\/\*replayPath="([^"]*)"\*\//

const DEFAULT_MAX_ACTIONS = 20

// The weights shape the lists, so a `replayPath` replays only with the focus it was found with.
export const actionList = (puzzles, { maxActions = DEFAULT_MAX_ACTIONS, replayPath, focus = [] } = {}) => fc.constantFrom(...puzzles).chain((puzzle) => {
  const weight = (k) => k.weight * (focus.includes(k.area) ? FOCUS_FACTOR : 1)
  const action = fc.oneof(...KINDS.map((k) => ({ weight: weight(k), arbitrary: k.arg.map((arg) => commandOf(k, arg)) })))
  return fc.commands([action], { maxCommands: maxActions, size: 'max', replayPath }).map((commands) => ({ puzzle, actions: commands, toString: () => String(commands) }))
})

export function scriptedList (actions) {
  return actions.map(([kind, arg]) => {
    const k = KINDS.find((x) => x.kind === kind)
    if (!k) throw new Error(`no action kind "${kind}"`)
    return commandOf(k, arg)
  })
}
