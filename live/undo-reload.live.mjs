/* global saveProgressNow -- progress_autosave.js defines it in the page */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { openPenpa, shadeInPage, useBrowser } from './page.mjs'
import { clickCell } from './replay.mjs'
import { settle, settleTo } from './settle.mjs'

const browser = useBrowser()

// By Penpa+'s own calls: the engine page has no Bridge.
function useCompositeInPage (submode) {
  pu.mode_set('combi')
  pu.subcombimode(submode)
}

const SAVED_CELL = 12
const NEW_CELL = 20
const GROUP = 7
const LINE_EDGE = '5,6'
// Four objects: a group id that ever restarts at 1 is then shared by the last one saved and the first one placed after the reload.
const SAVED_OBJECTS = [0, 2, 4, 6]
const NEW_OBJECT = 18

function solveLinkInPage () {
  pu.pu_q.number[pu.centerlist[0]] = [5, 1, '1']
  return pu.maketext_solve()
}

// A function that opens `link`, on the site `page` is served from, in a new page of `context`.
function opener (context, page, link) {
  const url = page.url().split(/[?#]/)[0] + link.slice(link.indexOf('#'))
  return async () => {
    const p = await context.newPage()
    await p.goto(url)
    await p.waitForFunction(() => typeof pu !== 'undefined')
    return p
  }
}

function stateInPage () {
  const lengths = ['pu_q', 'pu_q_col', 'pu_a', 'pu_a_col'].map((p) => pu[p].command_undo.__a.length)
  return { shaded: Object.keys(pu.pu_a.surface), lengths, counter: pu.undoredo_counter }
}

describe('undo after reopening saved progress', () => {
  it('removes one group of edits, not two, and keeps the stacks paired', async () => {
    const { context, page } = await openPenpa(browser(), '', { served: true })
    const open = opener(context, page, await page.evaluate(solveLinkInPage))

    const first = await open()
    await first.evaluate(shadeInPage, SAVED_CELL)
    const savedGroup = await first.evaluate(() => pu.pu_a.command_undo.__a.at(-1)[4])
    await first.evaluate(() => PenpaProgress.save())
    const savedCell = String(await first.evaluate((i) => pu.centerlist[i], SAVED_CELL))
    await first.close()

    const second = await open()
    const restored = await settle(() => second.evaluate(stateInPage).then((s) => s.shaded), [savedCell])
    assert.deepEqual(restored, [savedCell], 'the saved move is restored')
    assert.equal((await second.evaluate(stateInPage)).counter, savedGroup + 1, 'the counter starts past the restored group')
    await second.evaluate(shadeInPage, NEW_CELL)
    await second.evaluate(() => pu.undo())
    const after = await second.evaluate(stateInPage)
    assert.deepEqual(after.shaded, [savedCell], 'one undo removes the new move only')
    assert.equal(after.lengths[2], after.lengths[3], 'the answer and its colors have equal undo lengths')
    assert.equal(after.lengths[0], after.lengths[1], 'the question and its colors have equal undo lengths')
    await context.close()
  })

  for (const submode of ['star', 'mines', 'doublemines']) {
    it(`removes the ${submode} placed after it, not the one saved before it too`, async (t) => {
      const { context, page } = await openPenpa(browser(), '', { served: true })
      t.after(() => context.close())
      const open = opener(context, page, await page.evaluate(solveLinkInPage))
      const objects = (p) => p.evaluate(() => Object.keys(pu.pu_a.symbol))

      const first = await open()
      await first.evaluate(useCompositeInPage, submode)
      for (const cell of SAVED_OBJECTS) await clickCell(first, cell)
      const saved = await objects(first)
      assert.equal(saved.length, SAVED_OBJECTS.length, 'each click placed one')
      assert.equal(await first.evaluate(() => saveProgressNow()), true, 'the save is stored before the page closes')
      await first.close()

      const second = await open()
      await settleTo(() => objects(second), saved, 'the saved objects are restored')
      await second.evaluate(useCompositeInPage, submode)
      await clickCell(second, NEW_OBJECT)
      const added = await objects(second)
      assert.equal(added.length, saved.length + 1, 'the click after the reload placed one')
      await second.evaluate(() => pu.undo())
      assert.deepEqual(await objects(second), saved, 'one undo removes the new object only')
      await second.evaluate(() => pu.redo())
      assert.deepEqual(await objects(second), added, 'redo brings it back')
    })
  }
})

function recordDeleteLineEInPage ({ key, group }) {
  pu.mode.qa = 'pu_a'
  pu.pu_q.deletelineE[key] = 1
  pu.record('deletelineE', key, group)
  pu.record_replay('deletelineE', key, group)
  const last = (stack) => stack.__a[stack.__a.length - 1]
  return {
    undo: [last(pu.pu_a.command_undo), last(pu.pu_a_col.command_undo)],
    replay: [last(pu.pu_a.command_replay), last(pu.pu_a_col.command_replay)]
  }
}

describe('recording the delete of a question line edge', () => {
  it('keeps the edge and the group id on both stacks of the answer', async () => {
    const { context, page } = await openPenpa(browser())
    const r = await page.evaluate(recordDeleteLineEInPage, { key: LINE_EDGE, group: GROUP })
    for (const stacks of [r.undo, r.replay]) {
      assert.deepEqual(stacks.map((e) => e.slice(0, 5)), [
        ['deletelineE', LINE_EDGE, '1', 'pu_q', GROUP],
        ['deletelineE', LINE_EDGE, '1', 'pu_q_col', GROUP]
      ])
    }
    await context.close()
  })
})
