// What the phone page's keypad and tiles show for every tool. Live, since the tools, their marks and versions are the engine bridge's to
// list and Node lays out no page. Sweeps: a case of each kind is in live/phone-keys.live.mjs and live/phone-tools.live.mjs.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { addContrastHelpers, afterChange, textRatio, useBrowser, WCAG_AA_TEXT } from './page.mjs'
import { inEachLook, key, namedKeysInPage, openModes, useTool } from './phone-page.mjs'

/* global engine */

const browser = useBrowser()
const open = (t, names, options) => openModes(t, browser(), names, options)

describe('the marks of every combined tool', () => {
  for (const [board, fields] of [['9x9', { size: 9 }], ['10x20', { size: 10, rows: 20 }]]) {
    it(`have their names under them, none cut, on keys of the size the digits have, on ${board}`, async (t) => {
      const page = await open(t, ['Digits', 'Shade'], { board: fields })
      await addContrastHelpers(page)
      const tools = await page.evaluate(() => engine.listTools().filter((tool) => engine.listMarks(tool).length).map(({ mode, submode }) => ({ mode, submode })))
      assert.equal(tools.length, 17)
      await inEachLook(page, async (where) => {
        await useTool(page, 'Digits')
        await afterChange(page)
        const { width } = await key(page, '1').boundingBox()
        for (const tool of tools) {
          await page.evaluate((next) => engine.setTool(next), tool)
          await afterChange(page)
          const { names, labels, wrong } = await page.evaluate(namedKeysInPage)
          // The key after the marks of Draw and Draw dashed says what it is for too.
          const [last] = ['pen', 'pendash'].includes(tool.submode) ? [names.pop(), labels.pop()] : []
          assert.equal(last, ['pen', 'pendash'].includes(tool.submode) ? 'Both' : undefined, `${where}, ${tool.submode}`)
          assert.deepEqual(names, labels, `${where}, ${tool.submode}`)
          assert.equal(names.at(-1), 'All in turn')
          assert.deepEqual(wrong, [], `${where}, ${tool.submode}`)
          assert.equal((await key(page, 'All in turn').boundingBox()).width, width, where)
        }
        assert.ok(await textRatio(key(page, 'All in turn').locator('.ph-key-name')) >= WCAG_AA_TEXT, where)
      })
    })
  }
})

describe('every tool', () => {
  it('has keys, or says how it is used with no word of a mouse', async (t) => {
    const page = await open(t, ['Digits'])
    const said = await page.evaluate(async () => {
      const said = []
      for (const tool of engine.listTools()) {
        engine.setTool({ mode: tool.mode, submode: tool.submode })
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        const pad = document.querySelector('.ph-pad')
        const text = pad.querySelector('.ph-use')?.innerText ?? ''
        said.push({ name: window.toolPictures.toolName(tool), keys: pad.querySelectorAll('.ph-key').length, text })
      }
      return said
    })
    assert.ok(said.length > 100, `${said.length} tools`)
    assert.deepEqual(said.filter(({ keys, text }) => (keys === 0) !== (text !== '')).map(({ name }) => name), [], 'keys and words, or neither')
    const texts = said.filter(({ text }) => text)
    assert.deepEqual(texts.map(({ name }) => name).sort(), ['Arrow', 'Bridges', 'Cell arrow', 'Circle arrow', 'Corner triangles', 'Edges + helper', 'Flick letter', 'Flick number', 'Frame', 'Polygon', 'Thermo', 'Thermo, no bulb'])
    assert.deepEqual(texts.filter(({ text }) => /click|right-|mouse|—/i.test(text)), [])
    const linesOf = (name) => texts.find((tool) => tool.name === name).text.split(/\n+/)
    assert.deepEqual(linesOf('Bridges'), ['Drag between cells: a bridge, again: double.', 'Tap: × in the cell → clear', 'Drag: bridge between cells → double → clear'])
    assert.deepEqual(linesOf('Edges + helper').map((line) => line.split(':')[0]), ['Drag along grid lines; a second helper line.', 'Drag'], 'a tap does nothing with it')
    assert.deepEqual(linesOf('Polygon').map((line) => line.split(':')[0]), ['Tap corner by corner to draw a polygon.', 'Tap'], 'a drag is only a tap')
  })

  it('of a Shape set in sizes or colours has each on a key, by a name that is whole', async (t) => {
    const page = await open(t, ['Digits'], { board: { size: 10, rows: 20 } })
    const firsts = await page.evaluate(() => window.toolPictures.shapeSetsOf(engine.listTools()).sets.map(({ first, variants }) => ({ submode: first.submode, count: variants.length })))
    assert.equal(firsts.length, 18)
    await inEachLook(page, async (where) => {
      for (const { submode, count } of firsts) {
        await page.evaluate((next) => engine.setTool({ mode: 'symbol', submode: next }), submode)
        await afterChange(page)
        await page.locator('.ph-mode[aria-pressed="true"]').tap()
        await afterChange(page)
        const { names, wrong } = await page.evaluate(namedKeysInPage)
        assert.deepEqual([new Set(names).size, names.includes(''), wrong], [count, false, []], `${where}, ${submode}: ${names}`)
      }
    })
  })
})
