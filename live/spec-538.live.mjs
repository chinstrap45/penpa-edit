// Spec #538's closing check, run once on spec-538 and then sorted away: one test per slice's acceptance, on solve.html.
// Blind to: phones and tablets, and anything TESTING.md's links exercise that no test opens (AGENTS.md § End-to-end seam).
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { AKARI_SOLVE, flipSettingsSwitch, insetFrameBoardInPage, linkFromNewBoard, openSolvePage, useBrowser } from './page.mjs'
import { cellPixel } from './replay.mjs'
import { settle } from './settle.mjs'

const browser = useBrowser()

describe('spec #538 end to end', () => {
  it('#549: the hook reports a click that writes an edit as one press, and the undo after it', async (t) => {
    const { context, page } = await openSolvePage(browser(), AKARI_SOLVE)
    t.after(() => context.close())
    await page.evaluate(() => {
      window.seenCalls = []
      PuzzleCalls.subscribe({ after: (call) => window.seenCalls.push({ kind: call.kind, kinds: [...call.kinds] }) })
      return engine.setTool({ mode: 'surface', submode: null })
    })
    const { x, y } = await cellPixel(page, 0)
    await page.mouse.click(x, y)
    await page.getByRole('button', { name: 'Undo' }).click()
    const undos = () => page.evaluate(() => window.seenCalls.filter((call) => call.kind === 'undo').length)
    assert.equal(await settle(undos, 1), 1, 'the undo once')
    const seen = await page.evaluate(() => window.seenCalls)
    assert.ok(seen.some((call) => call.kind === 'press' && call.kinds.includes('edit')), 'the click is one press with its edit inside')
    assert.ok(!seen.some((call) => call.kind === 'edit'), 'the edit inside the press is never reported alone')
  })

  it('#550: one link reader picks the query with p=, else the # data, keeps + and reads the old origins', async (t) => {
    const { context, page } = await openSolvePage(browser(), AKARI_SOLVE)
    t.after(() => context.close())
    const read = await page.evaluate(() => ({
      fbclid: window.penpaLink.puzzleDataOfLink('https://chinstrap45.github.io/penpa-edit/solve.html?fbclid=x#m=solve&p=a+b'),
      query: window.penpaLink.puzzleDataOfLink('https://caneff.github.io/penpa-edit/?m=solve&p=a+b#p=other'),
      foreign: window.penpaLink.puzzleDataOfLink('https://example.com/penpa-edit/#p=abc'),
      solve: window.penpaLink.isSolveLink('?fbclid=x#m=solve&p=abc')
    }))
    assert.deepEqual(read, { fbclid: '#m=solve&p=a+b', query: '#m=solve&p=a+b', foreign: null, solve: true })
  })

  it('#551: the Bridge crops a blank ring itself and says the depth on getState()', async (t) => {
    const link = await linkFromNewBoard(browser(), insetFrameBoardInPage, { columns: 8, rows: 8, ring: 1 })
    const { context, page } = await openSolvePage(browser(), link)
    t.after(() => context.close())
    assert.equal(await page.evaluate(() => typeof engine.cropBlankRing), 'undefined', 'cropBlankRing left the interface')
    const depth = () => page.evaluate(() => engine.getState().croppedCells)
    assert.equal(await settle(depth, 1), 1)
    await flipSettingsSwitch(page, 'Crop a blank border')
    assert.equal(await settle(depth, 0), 0)
  })

  it('#552: conflict detection off for this puzzle survives a reload set through the Bridge alone', async (t) => {
    const { context, page } = await openSolvePage(browser(), AKARI_SOLVE)
    t.after(() => context.close())
    await page.evaluate(() => engine.setSetting('conflict_detection', 2))
    await page.reload()
    await page.waitForFunction(() => typeof engine !== 'undefined' && engine.ready)
    await page.evaluate(() => engine.ready)
    assert.equal(await settle(() => page.evaluate(() => engine.getSettings().conflict_detection), 2), 2)
  })

  it('#553: every tool says onOff and drawsOnEdges, read from Penpa+', async (t) => {
    const { context, page } = await openSolvePage(browser(), AKARI_SOLVE)
    t.after(() => context.close())
    const tools = await page.evaluate(() => engine.listTools().map((tool) => ({ key: `${tool.mode}/${tool.submode}`, onOff: tool.onOff, drawsOnEdges: tool.drawsOnEdges })))
    assert.ok(tools.length > 0)
    for (const tool of tools) {
      assert.equal(typeof tool.onOff, 'boolean', tool.key)
      assert.equal(typeof tool.drawsOnEdges, 'boolean', tool.key)
    }
    assert.equal(tools.find((tool) => tool.key === 'symbol/cross')?.onOff, true, 'Cross arms switches its parts')
    assert.equal(tools.find((tool) => tool.key === 'number/3')?.drawsOnEdges, false, 'a quarter number stays in its cell')
  })
})
