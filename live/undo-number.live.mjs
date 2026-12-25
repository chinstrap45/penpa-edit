/* global saveProgressNow -- progress_autosave.js defines it in the page */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { openPenpa, shadeInPage, useBrowser } from './page.mjs'
import { clickCell } from './replay.mjs'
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

// Four: with the old wrap, this count leaves the saved top group and the first one after the reload both numbered 1.
const STARS = [0, 2, 4, 6]
const NEXT_STAR = 18

// One undo and one redo, each reading the state after it.
async function undoRedo (page, read) {
  await page.evaluate(() => pu.undo())
  const undone = await read(page)
  await page.evaluate(() => pu.redo())
  return { undone, redone: await read(page) }
}

describe('undo of an object placed after a reload', () => {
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
