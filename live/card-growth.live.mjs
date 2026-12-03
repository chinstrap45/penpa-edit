// A card whose content makes it taller on a layout the solver changed stays clear of its neighbours: the UI fuzz's
// shrunk repros, and the rule's other cases, replayed as scripted lists on the solve page. `runActionList` checks every UI
// fuzz rule after each step, cards-do-not-overlap among them; the other tests read the cards' boxes themselves.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { useBrowser, newBoardSolveLink } from './page.mjs'
import { CARD_GAP_PX, SLACK_PX } from './desk-layout.mjs'
import { dragAction as drag, resizeAction as resize, scriptedList } from './ui-fuzz/actions.mjs'
import { runActionList } from './ui-fuzz/engine.mjs'
import { uiFuzzPuzzles } from './ui-fuzz/puzzles.mjs'
import { openTarget } from './ui-fuzz/target.mjs'

const browser = useBrowser()
const puzzles = await uiFuzzPuzzles()

// The preset list's first entry, Puzzle defaults: loading it shows Pinned's undo line, a row taller.
const LOAD_DEFAULTS = ['preset load', 0]

const puzzle = (name) => puzzles.find((p) => p.name === name)
const replays = (name, steps) => runActionList({ openTarget: openTarget(browser()), puzzle: puzzle(name), actions: scriptedList(steps) })

async function boxesAround (name, steps) {
  const target = await openTarget(browser())(puzzle(name))
  const boxes = async () => Object.fromEntries((await target.snapshot()).cards.filter((c) => c.shown).map((c) => [c.name, c.rect]))
  try {
    const actions = scriptedList(steps)
    for (const action of actions.slice(0, -1)) {
      await action.run({}, { page: target.page })
      await target.drawn()
    }
    const before = await boxes()
    await actions.at(-1).run({}, { page: target.page })
    await target.drawn()
    return { before, after: await boxes() }
  } finally {
    await target.close()
  }
}

const bottom = (box) => box.y + box.height
// The desk places cards in whole pixels and the boxes are read in fractional ones: this much apart is the same place.
const near = (actual, expected, what) => assert.ok(Math.abs(actual - expected) <= SLACK_PX, `${what}: ${actual}, expected ${expected}`)

// Pinned dragged up and left, over Mode's column, and Mode dragged up to just under it: the undo line's row reaches Mode.
const MODE_UNDER_PINNED = [drag('Pinned', -240, -240), drag('Mode', 0, -240), drag('Mode', 0, 20), drag('Mode', 0, 20)]
// Rules dragged into the top corner, then a preset load, which sizes the cards the solver left alone again.
const RULES_DRAGGED = [drag('Rules', -240, -240), ['preset load', 1]]

describe('a card that grows on a layout the solver changed', () => {
  // The fitted Mode sits at the column's middle, so these steps never bring it near Pinned; the next test is the one that reaches the growth.
  it('the ticket\'s Pinned steps leave no two cards overlapping', async () => {
    await replays('akari', [
      drag('Pinned', -240, -240),
      LOAD_DEFAULTS,
      ['preset save', 0],
      resize('Mode', 'top', -240, -80),
      LOAD_DEFAULTS
    ])
  })

  it('Pinned, taller with its preset undo line, moves a Mode card placed by hand just under it down', async () => {
    await replays('akari', [...MODE_UNDER_PINNED, LOAD_DEFAULTS])
  })

  it('a card placed by hand moves down to the desk\'s gap under the growing card, its size kept', async () => {
    const { before, after } = await boxesAround('akari', [...MODE_UNDER_PINNED, LOAD_DEFAULTS])
    assert.ok(after.Pinned.height > before.Pinned.height, 'Pinned grew')
    near(after.Mode.y, bottom(after.Pinned) + CARD_GAP_PX, 'Mode\'s top')
    assert.equal(after.Mode.height, before.Mode.height)
  })

  it('a card the growth pushes moves on whatever it then covers', async () => {
    // Recent dragged up to 10 px under Mode, so Mode's move reaches it.
    // A pick first, so Recent has a chip and is on the page to drag.
    await replays('akari', [['mode pick', 232], ...MODE_UNDER_PINNED, drag('Recent', 0, -240), drag('Recent', 0, 20), LOAD_DEFAULTS])
  })

  it('a card the solver put over the growing one stays where it is', async () => {
    const { before, after } = await boxesAround('akari', [drag('Pinned', -240, -240), drag('Mode', 0, -240), LOAD_DEFAULTS])
    assert.ok(after.Pinned.height > before.Pinned.height, 'Pinned grew')
    assert.ok(before.Mode.y < bottom(before.Pinned), 'Mode starts over Pinned')
    assert.deepEqual(after.Mode, before.Mode)
  })

  it('a card the solver resizes over another moves nothing', async () => {
    const { before, after } = await boxesAround('akari', [resize('Pinned', 'bottom', 0, 240)])
    assert.deepEqual(after.Mode, before.Mode)
    assert.ok(bottom(after.Pinned) > after.Mode.y, 'Pinned reaches over Mode')
  })

  it('a card that grows over one with no room left below it stops above it', async () => {
    const { before, after } = await boxesAround('akari', [
      // Mode at the desk's bottom, and Pinned dragged down to a few pixels above it.
      drag('Mode', 0, 240), drag('Mode', 0, 240),
      drag('Pinned', 0, 240), drag('Pinned', 0, 240), drag('Pinned', 0, 80), drag('Pinned', 0, -20), drag('Pinned', 0, -20),
      LOAD_DEFAULTS
    ])
    assert.deepEqual(after.Mode, before.Mode)
    assert.ok(bottom(after.Pinned) + CARD_GAP_PX <= after.Mode.y + SLACK_PX, `Pinned ends at ${bottom(after.Pinned)}, over Mode at ${after.Mode.y}`)
  })

  // Mode dragged down and left, over Recent, which sits at the desk's bottom. The last load grows neither card, so the two
  // tests below do not reach #391's squeeze (#617).
  const MODE_DRAGGED_DOWN = [['mode pick', 232], drag('Mode', -240, 240), ['preset star', 39], ['mode pick', 465], ['preset load', 4]]

  it('Recent and a Mode card dragged down and left, both grown by a preset load, stay clear (#391)', async () => {
    await replays('slitherlink', MODE_DRAGGED_DOWN)
  })

  it('the Mode card dragged there keeps its place, and Recent keeps its bottom edge, squeezed to the room under Mode (#391)', async () => {
    const { before, after } = await boxesAround('slitherlink', MODE_DRAGGED_DOWN)
    near(after.Mode.x, before.Mode.x, 'Mode\'s left')
    near(after.Mode.y, before.Mode.y, 'Mode\'s top')
    near(bottom(after.Recent), bottom(before.Recent), 'Recent\'s bottom')
    assert.ok(bottom(after.Mode) + CARD_GAP_PX <= after.Recent.y + SLACK_PX, `Mode ends at ${bottom(after.Mode)}, over Recent at ${after.Recent.y}`)
  })

  it('Rules, dragged by hand, stays clear of Mouse on a preset load', async () => {
    // None of the fuzz's puzzles has rules, so this one runs on a board that does.
    const ruled = { name: 'ruled board', source: await newBoardSolveLink(browser(), undefined, 'Shade some cells.') }
    await runActionList({ openTarget: openTarget(browser()), puzzle: ruled, actions: scriptedList(RULES_DRAGGED) })
  })
})
