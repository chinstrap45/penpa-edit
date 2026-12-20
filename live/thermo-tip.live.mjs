// A press on the tip of a thermometer picks it up: dragging back shortens it, dragging on lengthens it, and one undo
// puts it back as it was (#847). The bulb does the same from the start, and a click on it still clears (#867).
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { newBoardSolveLink, openSolvePage, setTool, useBrowser } from './page.mjs'
import { cellPixel } from './replay.mjs'

const browser = useBrowser()

const thermos = (page, key) => page.evaluate((key) => readEngineState().pu_a[key].map((t) => [...t]), key)

async function dragThrough (page, indexes) {
  const [first, ...rest] = indexes
  const start = await cellPixel(page, first)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  for (const index of rest) {
    const at = await cellPixel(page, index)
    await page.mouse.move(at.x, at.y, { steps: 3 })
  }
  await page.mouse.up()
}

const cells = (page, indexes) => page.evaluate((indexes) => indexes.map((i) => pu.centerlist[i]), indexes)

for (const submode of ['thermo', 'nobulbthermo']) {
  describe(`the ${submode} tool`, () => {
    const open = async () => {
      const opened = await openSolvePage(browser(), await newBoardSolveLink(browser()))
      await setTool(opened.page, { mode: 'special', submode })
      return opened
    }

    it('shortens a thermometer dragged back from its tip, and one undo restores it', async () => {
      const { page, context } = await open()
      try {
        const six = await cells(page, [0, 1, 2, 3, 4, 5])
        await dragThrough(page, [0, 1, 2, 3, 4, 5])
        assert.deepEqual(await thermos(page, submode), [six])
        await dragThrough(page, [5, 4, 3])
        assert.deepEqual(await thermos(page, submode), [six.slice(0, 4)])
        await page.evaluate(() => engine.undo())
        assert.deepEqual(await thermos(page, submode), [six])
      } finally {
        await context.close()
      }
    })

    it('lengthens it, and one undo restores it', async () => {
      const { page, context } = await open()
      try {
        const four = await cells(page, [0, 1, 2, 3])
        await dragThrough(page, [0, 1, 2, 3])
        await dragThrough(page, [3, 4, 5])
        assert.deepEqual(await thermos(page, submode), [await cells(page, [0, 1, 2, 3, 4, 5])])
        await page.evaluate(() => engine.undo())
        assert.deepEqual(await thermos(page, submode), [four])
      } finally {
        await context.close()
      }
    })

    it('leaves a press and release on the tip as it was, with no undo step of its own', async () => {
      const { page, context } = await open()
      try {
        const three = await cells(page, [0, 1, 2])
        await dragThrough(page, [0, 1, 2])
        const history = await page.evaluate(() => engine.getState().historyLength)
        await dragThrough(page, [2])
        assert.deepEqual(await thermos(page, submode), [three])
        assert.equal(await page.evaluate(() => engine.getState().historyLength), history)
      } finally {
        await context.close()
      }
    })

    it('shortens a thermometer dragged along from its bulb, and one undo restores it', async () => {
      const { page, context } = await open()
      try {
        const six = await cells(page, [0, 1, 2, 3, 4, 5])
        await dragThrough(page, [0, 1, 2, 3, 4, 5])
        await dragThrough(page, [0, 1, 2])
        assert.deepEqual(await thermos(page, submode), [six.slice(2)])
        await page.evaluate(() => engine.undo())
        assert.deepEqual(await thermos(page, submode), [six])
      } finally {
        await context.close()
      }
    })

    it('lengthens it from the bulb, and one undo restores it', async () => {
      const { page, context } = await open()
      try {
        const three = await cells(page, [1, 2, 3])
        await dragThrough(page, [1, 2, 3])
        await dragThrough(page, [1, 0])
        assert.deepEqual(await thermos(page, submode), [await cells(page, [0, 1, 2, 3])])
        await page.evaluate(() => engine.undo())
        assert.deepEqual(await thermos(page, submode), [three])
      } finally {
        await context.close()
      }
    })

    it('clears a thermometer on a click on its bulb in one undo step, but not a stroke that moved and came back', async () => {
      const { page, context } = await open()
      try {
        const three = await cells(page, [0, 1, 2])
        await dragThrough(page, [0, 1, 2])
        const history = await page.evaluate(() => engine.getState().historyLength)
        await dragThrough(page, [0, 1, 0])
        assert.deepEqual(await thermos(page, submode), [three], 'a stroke that moved never deletes')
        assert.equal(await page.evaluate(() => engine.getState().historyLength), history)
        await dragThrough(page, [0])
        assert.deepEqual(await thermos(page, submode), [[]])
        await page.evaluate(() => engine.undo())
        assert.deepEqual(await thermos(page, submode), [three])
      } finally {
        await context.close()
      }
    })

    it('keeps at least 2 cells when shortened from the bulb', async () => {
      const { page, context } = await open()
      try {
        await dragThrough(page, [0, 1, 2])
        await dragThrough(page, [0, 1, 2])
        assert.equal((await thermos(page, submode))[0].length, 2)
      } finally {
        await context.close()
      }
    })

    it('keeps at least 2 cells', async () => {
      const { page, context } = await open()
      try {
        await dragThrough(page, [0, 1, 2])
        await dragThrough(page, [2, 1, 0])
        assert.equal((await thermos(page, submode))[0].length, 2)
      } finally {
        await context.close()
      }
    })

    it('still clears a thermometer on a click on its bulb, also when the cell is another one\'s tip', async () => {
      const { page, context } = await open()
      try {
        await dragThrough(page, [2, 3, 4])
        await dragThrough(page, [0, 1, 2])
        const [b, a] = await thermos(page, submode)
        assert.deepEqual(a.slice(-1), b.slice(0, 1), 'the cell is one thermometer\'s tip and the other\'s bulb')
        await dragThrough(page, [2])
        assert.deepEqual(await thermos(page, submode), [[], a], 'the bulb press clears the thermometer that starts there')
      } finally {
        await context.close()
      }
    })
  })
}
