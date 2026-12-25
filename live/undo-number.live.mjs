/* global saveProgressNow -- progress_autosave.js defines it in the page */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { openPenpa, shadeInPage, useBrowser } from './page.mjs'
import { clickCell, pointPixel } from './replay.mjs'
import { settle } from './settle.mjs'

const browser = useBrowser()

const FIRST_SHADED = 20
const SECOND_SHADED = 22
const TYPED = 12

// The ways to type a digit into one cell: the edit mode and the submode's code (the first character of its entry in `pu.mode`).
const WAYS = [
  { name: 'number mode', editMode: 'number', submode: '1' },
  { name: 'sudoku mode, normal', editMode: 'sudoku', submode: '1' },
  { name: 'sudoku mode, corner', editMode: 'sudoku', submode: '2' },
  { name: 'sudoku mode, center', editMode: 'sudoku', submode: '3' }
]

function typeDigitInPage ({ index, editMode, submode }) {
  pu.mode_set(editMode)
  pu.mode.pu_a[editMode][0] = submode
  pu.selection = [pu.centerlist[index]]
  pu.cursol = pu.centerlist[index]
  pu.key_number('5')
}

const DELETES = [
  { name: 'backspace in number mode', key: 'key_backspace', editMode: 'number' },
  { name: 'space in number mode', key: 'key_space', editMode: 'number' },
  { name: 'space in sudoku mode', key: 'key_space', editMode: 'sudoku' }
]

function deleteDigitInPage ({ index, key, editMode }) {
  const cell = pu.centerlist[index]
  pu.pu_a.number[cell] = ['5', 1, '1']
  pu.mode_set(editMode)
  pu.selection = [cell]
  pu.cursol = cell
  pu[key]()
}

describe('undo after typing a number in a single cell', () => {
  for (const way of WAYS) {
    it(`removes one shaded cell, not two, when an undo of the number lay between them: ${way.name}`, async () => {
      const { context, page } = await openPenpa(browser())
      await page.evaluate(() => { pu.mode.qa = 'pu_a' })
      await page.evaluate(shadeInPage, FIRST_SHADED)
      await page.evaluate(typeDigitInPage, { index: TYPED, ...way })
      const typed = await page.evaluate(() => pu.pu_a.command_undo.__a.length)
      assert.equal(typed, 2, 'the digit was entered as one move on top of the shading')
      await page.evaluate(() => pu.undo())
      await page.evaluate(shadeInPage, SECOND_SHADED)
      await page.evaluate(() => pu.undo())
      const shaded = await page.evaluate(() => Object.keys(pu.pu_a.surface))
      const first = String(await page.evaluate((i) => pu.centerlist[i], FIRST_SHADED))
      assert.deepEqual(shaded, [first], 'the first shaded cell survives the undo of the second')
      await context.close()
    })
  }
})

describe('undo after deleting the digit of a single cell', () => {
  for (const way of DELETES) {
    it(`removes one shaded cell, not two, when an undo of the deletion lay between them: ${way.name}`, async () => {
      const { context, page } = await openPenpa(browser())
      await page.evaluate(() => { pu.mode.qa = 'pu_a' })
      await page.evaluate(shadeInPage, FIRST_SHADED)
      await page.evaluate(deleteDigitInPage, { index: TYPED, ...way })
      const deleted = await page.evaluate((i) => pu.pu_a.number[pu.centerlist[i]], TYPED)
      assert.equal(deleted, undefined, 'the digit was deleted')
      await page.evaluate(() => pu.undo())
      await page.evaluate(shadeInPage, SECOND_SHADED)
      await page.evaluate(() => pu.undo())
      const shaded = await page.evaluate(() => Object.keys(pu.pu_a.surface))
      const first = String(await page.evaluate((i) => pu.centerlist[i], FIRST_SHADED))
      assert.deepEqual(shaded, [first], 'the first shaded cell survives the undo of the second')
      await context.close()
    })
  }
})

const MARKED = 21
const STROKE_FROM = 20
const STROKE_TO = 23
const SINGLE_FROM = 38
const SINGLE_TO = 39
// Four: with the old wrap, this count leaves the saved top group and the first one after the reload both numbered 1.
const STARS = [0, 2, 4, 6]
const NEXT_STAR = 18

const corners = (page) => page.evaluate((i) => {
  const first = 4 * (pu.centerlist[i] + pu.nx0 * pu.ny0)
  const side = 4 * (pu.centerlist[i] + 2 * pu.nx0 * pu.ny0)
  return [first, side].flatMap((slot) => [0, 1, 2, 3].map((j) => pu[pu.mode.qa].numberS[slot + j]?.[0])).filter(Boolean)
}, MARKED)

// One undo and one redo, each reading the state after it.
async function undoRedo (page, read) {
  await page.evaluate(() => pu.undo())
  const undone = await read(page)
  await page.evaluate(() => pu.redo())
  return { undone, redone: await read(page) }
}

describe('undo of one action that changes several things', () => {
  // On the answer layer, whose replay records the deletion too.
  it('brings back all of a cell\'s corner and side marks after Delete in Number mode', async (t) => {
    const { context, page } = await openPenpa(browser())
    t.after(() => context.close())
    await page.evaluate((i) => {
      pu.mode.qa = 'pu_a'
      pu.mode_set('sudoku')
      pu.mode.pu_a.sudoku[0] = '2'
      pu.selection = [pu.centerlist[i]]
      pu.cursol = pu.centerlist[i]
      for (const digit of ['1', '2', '3', '4', '5', '6']) pu.key_number(digit)
      pu.mode_set('number')
    }, MARKED)
    const marks = await corners(page)
    assert.deepEqual(marks, ['1', '2', '3', '4', '5', '6'], 'four corner marks, two side marks and no digit')
    const replayed = await page.evaluate(() => pu.pu_a.command_replay.__a.length)
    await page.keyboard.press('Delete')
    assert.deepEqual(await corners(page), [], 'Delete removed them')
    const groups = await page.evaluate((from) => pu.pu_a.command_replay.__a.slice(from).map((entry) => entry[4]), replayed)
    assert.equal(groups.length, 7, 'six marks and the digit slot are replayed')
    assert.equal(new Set(groups).size, 1, `one group in the replay: ${groups}`)
    assert.deepEqual(await undoRedo(page, corners), { undone: marks, redone: [] })
  })

  // The free tools, through the real pointer handler: the erase branch under test is chosen by the press.
  const FREE = [
    { name: 'Line Free', mode: 'line', ends: (i, j) => [pu.centerlist[i], pu.centerlist[j]] },
    { name: 'Edge Free', mode: 'lineE', ends: (i, j) => [pu.point[pu.centerlist[i]].surround[0], pu.point[pu.centerlist[j]].surround[0]] }
  ]

  async function openFree (t, { mode }) {
    const { context, page } = await openPenpa(browser())
    t.after(() => context.close())
    await page.evaluate((m) => {
      pu.mode_set(m)
      pu.mode.pu_q[m][0] = '3'
    }, mode)
    const segments = (p) => p.evaluate((m) => Object.keys(pu.pu_q[m]).sort(), mode)
    const stroke = async (ends, from, to) => {
      const [a, b] = await page.evaluate(`(${ends})(${from}, ${to})`)
      const start = await pointPixel(page, a)
      const end = await pointPixel(page, b)
      await page.mouse.move(start.x, start.y)
      await page.mouse.down()
      await page.mouse.move(end.x, end.y, { steps: 4 })
      await page.mouse.up()
    }
    return { page, segments, stroke }
  }

  for (const free of FREE) {
    it(`brings back a whole erased ${free.name} stroke`, async (t) => {
      const { page, segments, stroke } = await openFree(t, free)
      await stroke(free.ends, STROKE_FROM, STROKE_TO)
      const drawn = await segments(page)
      assert.equal(drawn.length, 3, 'the stroke has three segments')
      await stroke(free.ends, STROKE_FROM, STROKE_TO)
      assert.deepEqual(await segments(page), [], 'the second stroke erased them')
      assert.deepEqual(await undoRedo(page, segments), { undone: drawn, redone: [] })
    })

    it(`keeps a one-segment ${free.name} stroke apart from the stroke before it`, async (t) => {
      const { page, segments, stroke } = await openFree(t, free)
      await stroke(free.ends, STROKE_FROM, STROKE_TO)
      const drawn = await segments(page)
      await stroke(free.ends, SINGLE_FROM, SINGLE_TO)
      const both = await segments(page)
      assert.equal(both.length, 4)
      assert.deepEqual(await undoRedo(page, segments), { undone: drawn, redone: both }, 'drawing one segment')
      await stroke(free.ends, STROKE_FROM, STROKE_FROM + 1)
      const erased = await segments(page)
      assert.equal(erased.length, 3, 'one segment of the first stroke is erased')
      assert.deepEqual(await undoRedo(page, segments), { undone: both, redone: erased }, 'erasing one segment')
    })
  }

  for (const object of ['star', 'mines', 'doublemines']) {
    it(`removes one ${object} after a reload, not the one before it too`, async (t) => {
      const { context, page } = await openPenpa(browser(), '', { served: true })
      t.after(() => context.close())
      const origin = new URL(page.url()).origin + '/'
      const link = await page.evaluate(() => pu.maketext_solve())
      const open = async () => {
        const opened = await context.newPage()
        await opened.goto(origin + link.slice(link.indexOf('#')))
        await opened.waitForFunction(() => typeof pu !== 'undefined')
        await opened.evaluate((tool) => {
          pu.mode_set('combi')
          pu.mode.pu_a.combi[0] = tool
        }, object)
        return opened
      }
      const stars = (p) => p.evaluate(() => Object.keys(pu.pu_a.symbol).sort())

      const first = await open()
      for (const cell of STARS) await clickCell(first, cell)
      const saved = await stars(first)
      assert.equal(saved.length, STARS.length)
      assert.equal(await first.evaluate(() => saveProgressNow()), true)
      await first.close()

      const second = await open()
      assert.deepEqual(await settle(() => stars(second), saved), saved, 'the saved stars are restored')
      await clickCell(second, NEXT_STAR)
      const more = await stars(second)
      assert.equal(more.length, STARS.length + 1)
      assert.deepEqual(await undoRedo(second, stars), { undone: saved, redone: more })
    })
  }
})
