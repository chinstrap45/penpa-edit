// Where a finger marks on the phone's Setter page (docs/phone-edit.html): the place lit before it lifts, and the On edges switch.
// Live, since Node lays out no page: only a browser sends a finger and draws what is lit over the board.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { readEngineState } from './canonical-state.mjs'
import { afterChange, openPhonePage, PENPA_ORIGIN, useBrowser } from './page.mjs'
import { assertReads, FINGER_PX, inEachLook, isPicking, key, mode, pick, place, sheet, touchOf } from './phone-page.mjs'
import { settleTo } from './settle.mjs'

/* global engine, pu */

const browser = useBrowser()

const newGrid = (page) => sheet(page, 'New grid')
const chip = (page, group, name) => newGrid(page).getByRole('group', { name: group }).getByRole('button', { name, exact: true })
const edges = (page) => page.getByRole('button', { name: 'On edges', exact: true })

// The page on a grid New grid made: a 9x9 Sudoku, or a Hexagon of side 4.
async function onGrid (shape = 'Sudoku') {
  const { page } = await openPhonePage(browser(), '', { url: `${PENPA_ORIGIN}/phone-edit.html` })
  if (shape === 'Hexagon') {
    await chip(page, 'Shape', 'Hexagon').tap()
    await chip(page, 'Size', '4').tap()
  }
  await Promise.all([page.waitForEvent('load'), newGrid(page).getByRole('button', { name: 'Make grid' }).tap()])
  await page.evaluate(() => window.phoneReady)
  await afterChange(page)
  return page
}

// Places about the middle of the board, in viewport px: a cell, two of its edges that share a corner, and that corner.
const placesInPage = () => {
  const { left, top } = engine.getCanvasBox()
  const at = (id) => ({ x: left + pu.point[id].x, y: top + pu.point[id].y })
  const middle = { x: pu.canvasx / 2, y: pu.canvasy / 2 }
  const far = (id) => Math.hypot(pu.point[id].x - middle.x, pu.point[id].y - middle.y)
  const cell = [...pu.centerlist].sort((a, b) => far(a) - far(b))[0]
  const corner = pu.point[cell].surround[0]
  const [edge, next] = [...new Set(pu.point.flatMap((point, id) => point && pu.types[2].includes(point.type) && point.edge_to_vertex.includes(corner) ? [id] : []))]
    .filter((id) => pu.point[id].neighbor.includes(cell))
  return { cell: at(cell), edge: at(edge), next: at(next), corner: at(corner) }
}

const marks = async (page, name) => (await page.evaluate(readEngineState)).pu_q[name] ?? {}
const markedAt = (page, name) => page.evaluate((feature) => {
  const { left, top } = engine.getCanvasBox()
  return Object.keys(pu.pu_q[feature]).map((id) => ({ x: left + pu.point[id].x, y: top + pu.point[id].y }))
}, name)

// What is lit: its kind, the middle of its shape and how wide the ring round it is; null with nothing lit.
const litIn = () => {
  const svg = document.querySelector('.ph-lit')
  if (!svg?.firstElementChild) {
    return null
  }
  const box = svg.firstElementChild.getBoundingClientRect()
  const ring = svg.querySelector('.ph-lit-ring')
  return {
    kind: svg.dataset.kind,
    x: (box.left + box.right) / 2,
    y: (box.top + box.bottom) / 2,
    ring: ring ? ring.getBoundingClientRect().width : 0
  }
}
const lit = (page) => page.evaluate(litIn)

const NEAR_PX = 2
const assertAt = (got, want, message) => assert.ok(Math.hypot(got.x - want.x, got.y - want.y) < NEAR_PX, `${message}: ${JSON.stringify(got)} for ${JSON.stringify(want)}`)

// A Shape tool with On edges on: the pinned small circle.
async function useCircle (page) {
  await pick(page, 'Circle S')
  await edges(page).tap()
  await settleTo(() => edges(page).getAttribute('aria-pressed'), 'true')
  await afterChange(page)
}

const chooseStarDot = (page) => page.evaluate(() => {
  engine.setTool({ mode: 'combi', submode: 'star' })
  engine.pickMark('dot')
})

describe('the place a finger is about to mark on the phone Setter page', () => {
  for (const shape of ['Sudoku', 'Hexagon']) {
    for (const kind of ['cell', 'edge', 'corner']) {
      it(`is the one that gets the mark, for a ${kind} on a ${shape}`, async () => {
        const page = await onGrid(shape)
        if (kind === 'cell') {
          await pick(page, 'Shade')
        } else {
          await chooseStarDot(page)
        }
        await afterChange(page)
        const target = (await page.evaluate(placesInPage))[kind]
        const touch = await touchOf(page)
        await touch('touchStart', { x: target.x + 3, y: target.y + 2 })
        const shown = await lit(page)
        assert.equal(shown.kind, kind)
        assertAt(shown, target, 'the lit place')
        if (kind !== 'cell') {
          assert.ok(shown.ring > FINGER_PX, `a ring ${shown.ring} px wide is not wider than a fingertip`)
        }
        await touch('touchEnd')
        await afterChange(page)
        assert.equal(await lit(page), null)
        const [mark, ...others] = await markedAt(page, kind === 'cell' ? 'surface' : 'symbol')
        assert.deepEqual(others, [])
        assertAt(mark, target, 'the mark')
      })
    }

    it(`moves with a finger that slides to a neighbouring edge, and marks that edge alone on a ${shape}`, async () => {
      const page = await onGrid(shape)
      await useCircle(page)
      const { edge, next } = await page.evaluate(placesInPage)
      const touch = await touchOf(page)
      await touch('touchStart', edge)
      assertAt(await lit(page), edge, 'lit where the finger lands')
      for (let i = 1; i <= 4; i++) {
        await touch('touchMove', { x: edge.x + (next.x - edge.x) * i / 4, y: edge.y + (next.y - edge.y) * i / 4 })
      }
      assertAt(await lit(page), next, 'lit where it slid')
      assert.deepEqual(await marks(page, 'symbol'), {}, 'nothing is drawn before the lift')
      await touch('touchEnd')
      await afterChange(page)
      await key(page, 'Version 1').tap()
      await afterChange(page)
      const [mark, ...others] = await markedAt(page, 'symbol')
      assert.deepEqual(others, [])
      assertAt(mark, next, 'the mark')

      await place(page, 'Undo').tap()
      await afterChange(page)
      assert.deepEqual(await marks(page, 'symbol'), {})
      assert.equal(await place(page, 'Undo').isEnabled(), false)
    })
  }

  it('is still slid by a finger that rested on an edge, and by none while cells are picked', async () => {
    const page = await onGrid()
    await pick(page, 'Number')
    await edges(page).tap()
    await settleTo(() => edges(page).getAttribute('aria-pressed'), 'true')
    await afterChange(page)
    const { cell, edge, next } = await page.evaluate(placesInPage)
    const touch = await touchOf(page)
    await touch('touchStart', edge)
    // Longer than a hold: nothing starts.
    await page.waitForTimeout(await page.evaluate(() => 2 * window.boardTouch.HOLD_MS))
    assert.equal(await isPicking(page), false)
    await touch('touchMove', next)
    assertAt(await lit(page), next, 'lit where it slid')
    await touch('touchEnd')

    await touch('touchStart', cell)
    await settleTo(() => isPicking(page), true)
    await touch('touchEnd')
    const picked = () => page.evaluate(() => engine.countSelected())
    const before = await picked()
    await touch('touchStart', edge)
    await touch('touchMove', next)
    await touch('touchEnd')
    await settleTo(async () => await picked() > before, true)
  })

  it('is dropped by a second finger, which places nothing', async () => {
    const page = await onGrid()
    await pick(page, 'Shade')
    const { cell } = await page.evaluate(placesInPage)
    const touch = await touchOf(page)
    await touch('touchStart', cell)
    assert.equal((await lit(page)).kind, 'cell')
    await touch('touchStart', cell, { x: cell.x + 80, y: cell.y + 80 })
    assert.equal(await lit(page), null)
    await touch('touchEnd')
    await afterChange(page)
    assert.deepEqual(await marks(page, 'surface'), {})
    assert.equal(await place(page, 'Undo').isEnabled(), false)
  })

  it('follows a drag that shades, and shows nothing for a drag that draws a line', async () => {
    const page = await onGrid()
    const { cell, corner } = await page.evaluate(placesInPage)
    const across = { x: cell.x + 2 * (cell.x - corner.x), y: cell.y }
    const touch = await touchOf(page)
    const slide = async () => {
      await touch('touchStart', cell)
      await touch('touchMove', { x: (cell.x + across.x) / 2, y: cell.y })
      await touch('touchMove', across)
    }
    await pick(page, 'Shade')
    await slide()
    assertAt(await lit(page), across, 'the cell being shaded')
    await touch('touchEnd')
    await page.evaluate(() => engine.setTool({ mode: 'combi', submode: 'linex' }))
    await slide()
    assert.equal(await lit(page), null)
    await touch('touchEnd')
  })

  it('has a white circle on an edge that hides the grid line under it', async () => {
    const page = await onGrid()
    await useCircle(page)
    const { edge } = await page.evaluate(placesInPage)
    // The darkest of the canvas's pixels at the edge's middle.
    const darkest = () => page.evaluate(({ x, y }) => {
      const canvas = pu.canvas
      const box = canvas.getBoundingClientRect()
      const scale = canvas.width / box.width
      const { data } = canvas.getContext('2d').getImageData(Math.round((x - box.left) * scale) - 1, Math.round((y - box.top) * scale) - 1, 3, 3)
      return Math.min(...data.filter((_, i) => i % 4 !== 3))
    }, edge)
    assert.ok(await darkest() < 128, 'a grid line runs there')
    await page.touchscreen.tap(edge.x, edge.y)
    await afterChange(page)
    await key(page, 'Version 1').tap()
    await afterChange(page)
    // The cursor stands on the edge until another place is tapped.
    const { cell } = await page.evaluate(placesInPage)
    await page.touchscreen.tap(cell.x, cell.y)
    await afterChange(page)
    assert.equal(await darkest(), 255)
  })
})

describe('the On edges switch of the phone Setter page', () => {
  it('is shown only for a tool that can mark edges, and says whether it is on, in both themes', async () => {
    const page = await onGrid()
    await pick(page, 'Shade')
    assert.equal(await edges(page).count(), 0)
    await pick(page, 'Number')
    await edges(page).waitFor()
    assert.equal(await edges(page).getAttribute('aria-pressed'), 'false')
    await inEachLook(page, async (where) => {
      const { width, height } = await edges(page).boundingBox()
      assert.ok(Math.min(width, height) >= FINGER_PX, `${where}: ${width} by ${height}`)
    })
    await edges(page).tap()
    await settleTo(() => edges(page).getAttribute('aria-pressed'), 'true')
    await assertReads(page, edges(page))
    await edges(page).tap()
    await settleTo(() => edges(page).getAttribute('aria-pressed'), 'false')
    await mode(page, 'Shade').tap()
    await settleTo(() => edges(page).count(), 0)
  })
})
