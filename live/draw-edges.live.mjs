// The Mode card's "Draw on edges" control: it sets Penpa+'s Draw on Edges option, shows only for the tools the option
// changes, opens with the link's value, and keeps a flip for the visit only, whatever index.html saved.
import assert from 'node:assert/strict'
import { after, describe, it } from 'node:test'
import { afterChange, board, DIGIT_CELL, newBoardSolveLink, openPenpa, openSolvePage, PENPA_ORIGIN, setTool, typeDigitInPage, useBrowser, withPage } from './page.mjs'
import { cellPixel, numberPlaces } from './replay.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const CELL = 8
const NEXT_CELL = 9

const edgesState = (page) => page.evaluate(() => engine.getSettings().draw_edges)

const control = (page) => page.getByRole('region', { name: 'Mode' }).getByRole('group', { name: 'Draw on edges' })
const pressedName = async (page) => control(page).locator('button[aria-pressed=true]').textContent()

async function typeAt (page, pixel, digit) {
  await page.mouse.click(pixel.x, pixel.y)
  await page.keyboard.press(digit)
}

describe('the Draw on edges control', () => {
  const opened = []
  after(async () => { await Promise.all(opened.map((o) => o.context.close())) })

  async function open (query) {
    const page = await openSolvePage(browser(), query)
    opened.push(page)
    return page.page
  }

  let links
  const linksOf = async () => { links ??= { off: await newBoardSolveLink(browser()), on: await newBoardSolveLink(browser(), undefined, undefined, true) }; return links }

  it('puts a Number click on an edge when on, in the cell when off', async () => {
    const page = await open((await linksOf()).off)
    await setTool(page, { mode: 'number', submode: '1' })
    const here = await cellPixel(page, CELL)
    const there = await cellPixel(page, NEXT_CELL)
    const between = { x: (here.x + there.x) / 2, y: (here.y + there.y) / 2 }

    await control(page).getByRole('button', { name: 'On', exact: true }).click()
    assert.equal(await edgesState(page), true)
    await typeAt(page, between, '5')
    assert.deepEqual(await numberPlaces(page), ['edge'])

    await control(page).getByRole('button', { name: 'Off', exact: true }).click()
    assert.equal(await edgesState(page), false)
    await typeAt(page, between, '6')
    assert.deepEqual((await numberPlaces(page)).sort(), ['cell', 'edge'], 'the first digit stays on its edge, the second is in a cell')
    assert.ok((await board(page)).entered.number)
  })

  it('opens on with a link that is on, and a flip is gone after a reload', async () => {
    const { on } = await linksOf()
    const page = await open(on)
    await setTool(page, { mode: 'number', submode: '1' })
    assert.equal(await edgesState(page), true)
    assert.equal((await pressedName(page)).trim(), 'On')
    await control(page).getByRole('button', { name: 'Off', exact: true }).click()
    assert.equal(await edgesState(page), false)
    await settleTo(async () => (await pressedName(page)).trim(), 'Off', 'the control shows the flip')
    assert.equal(await page.evaluate(() => engine.saveProgress()), true, 'the progress is saved after the flip')
    await page.reload()
    await page.evaluate(() => engine.ready)
    await setTool(page, { mode: 'number', submode: '1' })
    await settleTo(() => edgesState(page), true, 'the link\'s value is back')
    assert.equal((await pressedName(page)).trim(), 'On')
  })

  it('shows for the tools Draw on Edges changes, and not for Surface or Line', async () => {
    const page = await open((await linksOf()).off)
    const shown = {}
    const tools = [
      { mode: 'number', submode: '1' }, { mode: 'number', submode: '3' }, { mode: 'number', submode: '9' }, { mode: 'symbol', submode: 'circle_L' },
      { mode: 'move', submode: '1' }, { mode: 'sudoku', submode: '1' }, { mode: 'surface' }, { mode: 'line', submode: '1' }
    ]
    for (const tool of tools) {
      await setTool(page, tool)
      await afterChange(page)
      shown[`${tool.mode}/${tool.submode ?? ''}`] = await control(page).isVisible()
    }
    assert.deepEqual(shown, { 'number/1': true, 'number/3': false, 'number/9': false, 'symbol/circle_L': true, 'move/1': true, 'sudoku/1': true, 'surface/': false, 'line/1': false })
  })

  it('keeps the control inside the Mode card when the current tool brings it in', async () => {
    const page = await open((await linksOf()).off)
    const card = page.getByRole('region', { name: 'Mode' })
    await setTool(page, { mode: 'surface' })
    await afterChange(page)
    await setTool(page, { mode: 'sudoku', submode: '1' })
    const inside = async () => {
      const [body, group] = await Promise.all([card.locator('.ui-body').boundingBox(), control(page).boundingBox()])
      return group !== null && group.y + group.height <= body.y + body.height + 1 && await card.locator('.ui-body').evaluate((b) => b.scrollHeight <= b.clientHeight)
    }
    await settleTo(inside, true, 'the control and the whole card body show')
  })
})

// The header field that holds Draw on Edges.
const DRAW_EDGES_FIELD = 19

// Runs in the page: the link with the header's Draw on Edges field cut off, as links from before the field are.
function withoutDrawEdgesField ({ hash, field }) {
  let text = decrypt_data(/(?:^|&)p=([^&]*)/.exec(hash.slice(1))[1])
  for (let i = COMPRESS_SUB.length - 1; i >= 0; i--) text = text.split(COMPRESS_SUB[i][1]).join(COMPRESS_SUB[i][0])
  const lines = text.split('\n')
  lines[0] = lines[0].split(',').slice(0, field).join(',')
  let out = lines.join('\n')
  for (let i = 0; i < COMPRESS_SUB.length; i++) out = out.split(COMPRESS_SUB[i][0]).join(COMPRESS_SUB[i][1])
  return '#m=solve&p=' + encrypt_data(out)
}

// The Draw on Edges value in the page's saved progress text: true, false, or null when nothing is saved or the text has no field.
const storedDrawEdges = (page, link) => page.evaluate(async ({ field, puzzle }) => {
  const hash = PenpaProgress.getHash(puzzle)
  // solve.html keeps an entry of its own; index.html's is the text itself.
  const text = (await SolveProgress.read(hash))?.link ?? await localforage.getItem(hash)
  const p = /[#&]p=([^&]*)/.exec(text ?? '')
  const value = p && decrypt_data(p[1]).split('\n')[0].split(',')[field]
  return value === undefined || value === null ? null : value === 'ON' || value === '1'
}, { field: DRAW_EDGES_FIELD, puzzle: /(?:^|&)p=([^&=]*)/.exec(link.slice(1))[1] })

describe('the Draw on edges value index.html saved', () => {
  const contexts = []
  after(async () => { await Promise.all(contexts.map((context) => context.close())) })

  // Opens `link` on index.html, flips Draw on Edges with its button, makes a move so the autosave writes, then opens the link on solve.html.
  async function solveAfterIndexFlip (link) {
    const { context, page } = await openPenpa(browser(), link, { served: true })
    contexts.push(context)
    await page.evaluate(() => sw_timer.pause())
    const want = await page.evaluate(() => !UserSettings.draw_edges)
    await page.evaluate(() => document.getElementById('edge_button').dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
    await page.evaluate(typeDigitInPage, { index: DIGIT_CELL, digit: '7' })
    await settleTo(() => storedDrawEdges(page, link), want, 'index.html saved the flipped value')
    await page.goto(PENPA_ORIGIN + '/solve.html' + link)
    await page.evaluate(() => engine.ready)
    return page
  }

  it('opens off when the link is off and index.html flipped it on', async () => {
    const page = await solveAfterIndexFlip(await newBoardSolveLink(browser()))
    assert.equal(await edgesState(page), false)
  })

  it('opens on when the link is on and index.html flipped it off', async () => {
    const page = await solveAfterIndexFlip(await newBoardSolveLink(browser(), undefined, undefined, true))
    assert.equal(await edgesState(page), true)
  })

  it('opens off when the link has no Draw on Edges field, whatever index.html saved', async () => {
    const hash = await newBoardSolveLink(browser())
    const old = await withPage(browser(), '', (page) => page.evaluate(withoutDrawEdgesField, { hash, field: DRAW_EDGES_FIELD }))
    const page = await solveAfterIndexFlip(old)
    assert.equal(await edgesState(page), false)
  })
})

describe('the Draw on edges value solve.html saves and reads', () => {
  const opened = []
  after(async () => { await Promise.all(opened.map((o) => o.context.close())) })

  it('writes the link\'s value into the saved progress after a flip', async () => {
    const link = await newBoardSolveLink(browser())
    const o = await openSolvePage(browser(), link, { served: true })
    opened.push(o)
    await o.page.evaluate(() => engine.setSetting('draw_edges', true))
    assert.equal(await o.page.evaluate(() => engine.saveProgress()), true)
    assert.equal(await storedDrawEdges(o.page, link), false)
  })

  it('reads the value from a link that carries its puzzle in the query', async () => {
    const hash = await newBoardSolveLink(browser(), undefined, undefined, true)
    const o = await openSolvePage(browser(), '?' + hash.slice(1))
    opened.push(o)
    assert.equal(await edgesState(o.page), true)
  })
})
