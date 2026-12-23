import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { openPenpa, useBrowser } from './page.mjs'

const browser = useBrowser()

const FROM = 20
const TO = 22

// Draws a number at FROM, records a Move of it to TO as the Move tool does (the history entry with the start point of each array, then the cell moved)
// and returns where the number stood after the undo and after the redo.
function undoRedoMoveInPage ({ layer, from, to }) {
  pu.mode.qa = layer
  const start = pu.centerlist[from]
  const end = pu.centerlist[to]
  pu[layer].number[start] = ['5', 1, '1']
  pu.record('move', [{ number: start }, end])
  pu[layer].number[end] = pu[layer].number[start]
  delete pu[layer].number[start]
  pu.undo()
  const undone = { atStart: Boolean(pu[layer].number[start]), atEnd: Boolean(pu[layer].number[end]) }
  pu.redo()
  const redone = { atStart: Boolean(pu[layer].number[start]), atEnd: Boolean(pu[layer].number[end]) }
  return { undone, redone }
}

describe('redo of a Move', () => {
  for (const layer of ['pu_q', 'pu_a']) {
    it(`puts the number back at the cell it was moved to: ${layer}`, async (t) => {
      const { context, page } = await openPenpa(browser())
      t.after(() => context.close())
      const { undone, redone } = await page.evaluate(undoRedoMoveInPage, { layer, from: FROM, to: TO })
      assert.deepEqual(undone, { atStart: true, atEnd: false })
      assert.deepEqual(redone, { atStart: false, atEnd: true })
    })
  }
})
