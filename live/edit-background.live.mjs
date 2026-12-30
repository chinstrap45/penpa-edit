import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { openSolvePage, openPenpa, useBrowser, waitForDesk, DESK_SIZE, chooseSetterItem, openView, hoverUntilTooltip } from './page.mjs'
import { clickCell } from './replay.mjs'
import { settleTo } from './settle.mjs'
import { linkFromNewBoard } from './boards.mjs'

const browser = useBrowser()

const PENPA_NORMAL_CELL_SIZE = 38

const GIVEN_AT = 7
const ANSWER_AT = 14

function boardLinkInPage (given) {
  create_newboard(undefined, { ...newgrid_form(), size1: 6, size2: 6 })
  pu.mode_set('surface')
  pu.undoredo_counter++
  pu.set_surface(pu.centerlist[given], 4)
  const url = pu.maketext()
  return url.slice(url.indexOf('#'))
}

function boardLinkAtSizeInPage ({ given, size }) {
  UserSettings.displaysize = size
  create_newboard(undefined, { ...newgrid_form(), size1: 6, size2: 6 })
  pu.mode_set('surface')
  pu.undoredo_counter++
  pu.set_surface(pu.centerlist[given], 4)
  const url = pu.maketext()
  return url.slice(url.indexOf('#'))
}

function redImageInPage () {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 10
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = 'rgb(255, 0, 0)'
  ctx.fillRect(0, 0, 10, 10)
  return canvas.toDataURL()
}

// `{ x, y }` is in the board's units, as an image's place and size are; the canvas holds more pixels.
const pixelInPage = ({ x, y }) => {
  const scale = pu.canvas.width / pu.canvasx
  return [...pu.canvas.getContext('2d').getImageData(Math.round(x * scale), Math.round(y * scale), 1, 1).data].slice(0, 3)
}
const cellMiddleInPage = (cell) => ({ x: pu.point[pu.centerlist[cell]].x, y: pu.point[pu.centerlist[cell]].y })

const pixel = (page, at) => page.evaluate(pixelInPage, at)
const cellPixel = async (page, cell) => pixel(page, await page.evaluate(cellMiddleInPage, cell))
const isRed = ([r, g, b]) => r > 200 && g < 60 && b < 60
const isPink = ([r, g, b]) => r > 240 && g > 100 && g < 160 && b > 100 && b < 160
const WHITE = [255, 255, 255]
// A point of the board's top left corner that the image covers and the grid does not.
const CORNER = { x: 5, y: 5 }

const dialog = (page) => page.locator('wa-dialog.ui-background')
const field = (page, name) => dialog(page).getByLabel(name, { exact: true })
const toggle = (page, name) => dialog(page).locator('wa-switch', { hasText: name })
// Once open, the dialog covers the menu behind it.
const openDialog = async (page) => {
  if (!await dialog(page).evaluate((node) => node.open)) {
    await chooseSetterItem(page, 'Background')
  }
}
const backgroundData = (page) => page.evaluate(() => ({ ...pu.bg_image_data }))

async function putImage (page, url, values = {}, switches = []) {
  await openDialog(page)
  await enter(page, 'Image address', url)
  for (const [name, value] of Object.entries(values)) {
    await enter(page, name, value)
  }
  for (const name of switches) {
    await toggle(page, name).click()
  }
}

// A field applies when it changes, which a box does on losing focus.
async function enter (page, name, value) {
  await field(page, name).fill(String(value))
  await field(page, name).blur()
}

// The link's numbers are in the cell size the puzzle came with; the page draws at its window's fit.
const drawnScale = (page) => page.evaluate(() => pu.size / pu.link_size)

const PLACED = { 'From the left (px)': 0, 'From the top (px)': 0, 'Width (px)': 200, 'Height (px)': 200 }

describe('the Setter page\'s Background dialog', () => {
  let opened
  let page
  let image
  beforeEach(async () => {
    const link = await linkFromNewBoard(browser(), boardLinkInPage, GIVEN_AT)
    opened = await openPenpa(browser(), link, { edit: true, contextOptions: DESK_SIZE })
    page = opened.page
    await waitForDesk(page)
    image = await page.evaluate(redImageInPage)
  })
  afterEach(async () => { await opened?.context.close() })

  it('shows the image at its place and opacity, behind the grid, and stays open', async () => {
    await putImage(page, image, { ...PLACED, 'Opacity (%)': 50 })
    await settleTo(async () => isPink(await pixel(page, CORNER)), true)
    assert.equal(isRed(await cellPixel(page, GIVEN_AT)) || isPink(await cellPixel(page, GIVEN_AT)), false, 'the given is drawn over the image')
    assert.equal(await dialog(page).evaluate((node) => node.open), true)
  })

  it('moves the image with each change of "From the left", the dialog staying open', async () => {
    await putImage(page, image, { 'From the left (px)': 20, 'From the top (px)': 30, 'Width (px)': 10, 'Height (px)': 10 })
    const r = await drawnScale(page)
    await settleTo(async () => isRed(await pixel(page, { x: 25 * r, y: 35 * r })), true)
    for (const left of [40, 60]) {
      await enter(page, 'From the left (px)', left)
      await settleTo(async () => isRed(await pixel(page, { x: (left + 5) * r, y: 35 * r })), true)
      assert.deepEqual(await pixel(page, { x: (left - 15) * r, y: 35 * r }), WHITE)
      assert.equal(await dialog(page).evaluate((node) => node.open), true)
    }
  })

  it('puts the image where "From the left" and "From the top" say, at the size given', async () => {
    await putImage(page, image, { 'From the left (px)': 20, 'From the top (px)': 30, 'Width (px)': 10, 'Height (px)': 10 })
    const r = await drawnScale(page)
    await settleTo(async () => isRed(await pixel(page, { x: 25 * r, y: 35 * r })), true)
    assert.deepEqual(await pixel(page, { x: 15 * r, y: 35 * r }), WHITE)
    assert.deepEqual(await pixel(page, { x: 25 * r, y: 45 * r }), WHITE)
  })

  it('draws the image over the grid when asked to', async () => {
    await putImage(page, image, PLACED, ['Draw in front of the grid'])
    await settleTo(async () => isRed(await cellPixel(page, GIVEN_AT)), true)
  })

  it('writes the edit link Penpa+ opens with the same image, drawn the same', async () => {
    await putImage(page, image, { ...PLACED, 'Opacity (%)': 50 })
    await settleTo(async () => isPink(await pixel(page, CORNER)), true)
    const kept = await backgroundData(page)
    assert.deepEqual(kept, { url: image, x: 0, y: 0, width: 200, height: 200, opacity: 50, threshold: 240, foreground: false, mask_white: false })
    const link = await page.evaluate(() => engine.getLinks().edit)

    const penpa = await openPenpa(browser(), link.slice(link.indexOf('#')))
    try {
      await settleTo(async () => isPink(await pixel(penpa.page, CORNER)), true)
      assert.deepEqual(await backgroundData(penpa.page), kept)
    } finally {
      await penpa.context.close()
    }
  })

  it('keeps the image in Saved puzzles, and the dialog shows its values after a reload', async () => {
    await putImage(page, image, { ...PLACED, 'Opacity (%)': 50 })
    await settleTo(async () => isPink(await pixel(page, CORNER)), true)
    await page.evaluate(() => engine.savedPuzzles.whenWritten())
    await page.reload()
    await waitForDesk(page)
    await settleTo(async () => isPink(await pixel(page, CORNER)), true)
    await openDialog(page)
    await settleTo(() => field(page, 'Opacity (%)').inputValue(), '50')
    assert.equal(await field(page, 'Image address').inputValue(), image)
    assert.equal(await field(page, 'Width (px)').inputValue(), '200')
  })

  it('keeps a new image across a reload with nothing else set', async () => {
    await putImage(page, image)
    await settleTo(async () => (await backgroundData(page)).url, image)
    await page.evaluate(() => engine.savedPuzzles.whenWritten())
    await page.reload()
    await waitForDesk(page)
    await settleTo(async () => (await backgroundData(page)).url, image)
  })

  it('names the unit of each size and place field', async () => {
    await openDialog(page)
    const labels = await dialog(page).locator('wa-input[type="number"]').evaluateAll((all) => all.map((node) => node.getAttribute('label')))
    assert.deepEqual(labels, ['From the left (px)', 'From the top (px)', 'Width (px)', 'Height (px)', 'Opacity (%)', 'White above (0 to 255)'])
  })

  it('shows "White above" only while white is removed', async () => {
    await openDialog(page)
    const threshold = dialog(page).locator('wa-input[label="White above (0 to 255)"]')
    await settleTo(() => threshold.isVisible(), false)
    await toggle(page, 'Remove the white from the image').click()
    await settleTo(() => threshold.isVisible(), true)
    await toggle(page, 'Remove the white from the image').click()
    await settleTo(() => threshold.isVisible(), false)
  })

  it('lets white removal be turned off with a "White above" it refused', async () => {
    await putImage(page, image, PLACED, ['Remove the white from the image'])
    await enter(page, 'White above (0 to 255)', 999)
    await settleTo(async () => /White above/.test(await dialog(page).getByRole('alert').textContent()), true)
    await toggle(page, 'Remove the white from the image').click()
    await settleTo(async () => (await backgroundData(page)).mask_white, false)
    await settleTo(() => dialog(page).getByRole('alert').isVisible(), false)
  })

  it('offers Remove image only while there is an image', async () => {
    await openDialog(page)
    const remove = dialog(page).getByRole('button', { name: 'Remove image', exact: true })
    await settleTo(() => remove.isDisabled(), true)
    await putImage(page, image, PLACED)
    await settleTo(() => remove.isDisabled(), false)
    await remove.click()
    await settleTo(() => remove.isDisabled(), true)
  })

  it('takes the image off the board and out of the link with Remove', async () => {
    await putImage(page, image, PLACED)
    await settleTo(async () => isRed(await pixel(page, CORNER)), true)
    await openDialog(page)
    await dialog(page).getByRole('button', { name: 'Remove image', exact: true }).click()
    await settleTo(() => pixel(page, CORNER), WHITE)
    assert.equal((await backgroundData(page)).url, '')
  })

  it('says an image did not load, and stays open', async () => {
    await putImage(page, 'data:image/png;base64,AAAA', PLACED)
    await settleTo(async () => /could not be loaded/.test(await dialog(page).getByRole('alert').textContent()), true)
    assert.equal(await dialog(page).evaluate((node) => node.open), true)
  })

  it('says a host\'s viewer page is a web page and how to get the picture', async () => {
    await putImage(page, 'https://ibb.co/6RD0QJ2F', PLACED)
    await settleTo(async () => /is the host's web page, not the picture/.test(await dialog(page).getByRole('alert').textContent()), true)
    assert.match(await dialog(page).getByRole('alert').textContent(), /Copy image address/)
  })

  it('says a viewer page on a www. host is a web page too', async () => {
    await putImage(page, 'https://www.imgur.com/gallery/abc', PLACED)
    await settleTo(async () => /is the host's web page, not the picture/.test(await dialog(page).getByRole('alert').textContent()), true)
  })

  it('names the common cause for a viewer-host address that ends in an image extension', async () => {
    await putImage(page, 'https://ibb.co/6RD0QJ2F.jpg', PLACED)
    await settleTo(async () => /often a web page/.test(await dialog(page).getByRole('alert').textContent()), true)
  })

  it('takes a good address after one that did not load', async () => {
    await putImage(page, 'data:image/png;base64,AAAA', PLACED)
    await settleTo(async () => /could not be loaded/.test(await dialog(page).getByRole('alert').textContent()), true)
    await enter(page, 'Image address', image)
    await settleTo(async () => isRed(await pixel(page, CORNER)), true)
  })

  it('changes the opacity of the image already there', async () => {
    await putImage(page, image, PLACED)
    await settleTo(async () => isRed(await pixel(page, CORNER)), true)
    await putImage(page, image, { 'Opacity (%)': 50 })
    await settleTo(async () => isPink(await pixel(page, CORNER)), true)
    await page.evaluate(() => engine.savedPuzzles.whenWritten())
    await page.reload()
    await waitForDesk(page)
    await settleTo(async () => isPink(await pixel(page, CORNER)), true)
  })

  it('refuses a width that is not a whole number above zero, and leaves the image as it was', async () => {
    await putImage(page, image, PLACED)
    await settleTo(async () => isRed(await pixel(page, CORNER)), true)
    await enter(page, 'Width (px)', 0)
    await settleTo(async () => /Width/.test(await dialog(page).getByRole('alert').textContent()), true)
    assert.equal(isRed(await pixel(page, CORNER)), true)
    assert.equal((await backgroundData(page)).width, 200)
  })
})

describe('the Setter page\'s Background image at another cell size', () => {
  async function checkEdges (page, { x, y, width, height }, r) {
    const inside = { x: x * r + 3, y: y * r + 3 }
    await settleTo(async () => isRed(await pixel(page, inside)), true)
    assert.equal(isRed(await pixel(page, { x: (x + width) * r - 3, y: (y + height) * r - 3 })), true, 'the far corner is inside the image')
    assert.deepEqual(await pixel(page, { x: x * r - 3, y: y * r + 3 }), WHITE)
    assert.deepEqual(await pixel(page, { x: x * r + 3, y: y * r - 3 }), WHITE)
    assert.deepEqual(await pixel(page, { x: (x + width) * r + 3, y: (y + height) * r + 3 }), WHITE)
  }
  const cellSize = (page) => page.evaluate(() => pu.size)
  const numbersOf = ({ x, y, width, height }) => ({ x, y, width, height })

  let first
  let image
  const opened = []
  const open = async (link, options) => {
    const page = await openPenpa(browser(), link.slice(link.indexOf('#')), options)
    opened.push(page)
    return page
  }
  beforeEach(async () => {
    const link = await linkFromNewBoard(browser(), boardLinkInPage, GIVEN_AT)
    first = await open(link, { edit: true, contextOptions: DESK_SIZE })
    await waitForDesk(first.page)
    image = await first.page.evaluate(redImageInPage)
  })
  afterEach(async () => { await Promise.all(opened.splice(0).map(({ context }) => context.close())) })

  // Placed so that the image's edges are away from the grid's lines at every cell size a window fits.
  const PLACE = { x: 28, y: 47, width: 76, height: 76 }

  it('opens a link at a cell size other than the page\'s fit with the image in its place against the grid, and writes one that does too', async () => {
    await first.page.evaluate((values) => engine.setBackground(values), { url: image, ...PLACE })
    const withImage = await first.page.evaluate(() => engine.getLinks().edit)

    const second = await open(withImage, { edit: true, contextOptions: DESK_SIZE })
    await waitForDesk(second.page)
    const numbers = numbersOf(await second.page.evaluate(() => engine.getBackground()))
    assert.deepEqual(numbers, PLACE, 'the dialog shows the link\'s numbers')
    const r = await drawnScale(second.page)
    assert.notEqual(r, 1, 'the page is not at the size the link was written at')
    await checkEdges(second.page, numbers, r)

    const again = await second.page.evaluate(() => engine.getLinks().edit)
    const third = await open(again)
    assert.equal(await cellSize(third.page), PENPA_NORMAL_CELL_SIZE, 'Penpa+ opens it at the size the link came with')
    const kept = await backgroundData(third.page)
    assert.deepEqual([kept.x, kept.y, kept.width, kept.height], Object.values(numbers))
    await checkEdges(third.page, kept, 1)
  })

  it('writes the size the link came with from the Setter page and the solve page, at each window size', async () => {
    const CAME_WITH = 45 // not Penpa+'s own, so a page that always wrote that one fails
    const link = await linkFromNewBoard(browser(), boardLinkAtSizeInPage, { given: GIVEN_AT, size: CAME_WITH })
    const maker = await open(link.slice(link.indexOf('#')), { edit: true, contextOptions: DESK_SIZE })
    await waitForDesk(maker.page)
    await maker.page.evaluate((values) => engine.setBackground(values), { url: image, ...PLACE })
    const links = await maker.page.evaluate(() => ({ edit: engine.getLinks().edit, solve: engine.getLinks().solve }))
    const fits = new Set()
    for (const viewport of [{ width: 900, height: 700 }, { width: 1700, height: 1000 }]) {
      const setter = await open(links.edit, { edit: true, contextOptions: { viewport } })
      await waitForDesk(setter.page)
      const solver = await openSolvePage(browser(), links.solve.slice(links.solve.indexOf('#')), { contextOptions: { viewport } })
      opened.push(solver)
      fits.add(await cellSize(setter.page))
      fits.add(await cellSize(solver.page))
      const written = [
        await setter.page.evaluate(() => engine.getLinks().edit),
        await setter.page.evaluate(() => pu.maketext_solve()),
        await solver.page.evaluate(() => pu.maketext_solve())
      ]
      for (const written1 of written) {
        const penpa = await open(written1.slice(written1.indexOf('#')))
        assert.equal(await cellSize(penpa.page), CAME_WITH)
        const kept = await backgroundData(penpa.page)
        assert.deepEqual([kept.x, kept.y, kept.width, kept.height], Object.values(PLACE))
        await checkEdges(penpa.page, kept, 1)
      }
    }
    assert.equal(fits.has(CAME_WITH), false, 'no window fits the size the link came with')
    assert.equal(fits.size > 1, true, 'the windows fit different cell sizes')
  })

  it('writes Penpa+\'s own cell size for a grid made on the page', async () => {
    // newGrid reloads the page: `load` is listened for before the call, and `pu` is made only after `load`.
    const reloaded = first.page.waitForEvent('load')
    // Not returned: the reload would destroy an evaluate still waiting on it.
    await first.page.evaluate(() => { engine.newGrid('square', { columns: 5, rows: 5 }) })
    await reloaded
    await settleTo(() => first.page.evaluate(() => typeof pu !== 'undefined' && pu.link_size), PENPA_NORMAL_CELL_SIZE)
    const link = await first.page.evaluate(() => engine.getLinks().edit)
    const penpa = await open(link.slice(link.indexOf('#')))
    assert.equal(await cellSize(penpa.page), PENPA_NORMAL_CELL_SIZE)
  })

  it('keeps the numbers a change of another field is made at, when the page is at another size', async () => {
    await first.page.evaluate((values) => engine.setBackground(values), { url: image, ...PLACE })
    const withImage = await first.page.evaluate(() => engine.getLinks().edit)
    const second = await open(withImage, { edit: true, contextOptions: DESK_SIZE })
    await waitForDesk(second.page)
    const before = numbersOf(await second.page.evaluate(() => engine.getBackground()))
    const r = await drawnScale(second.page)
    await second.page.evaluate(() => engine.setBackground({ threshold: 200 }))
    assert.deepEqual(numbersOf(await second.page.evaluate(() => engine.getBackground())), before)
    await checkEdges(second.page, before, r)
  })

  it('draws an image with no size of its own at its own size in the link\'s cell size', async () => {
    await first.page.evaluate((values) => engine.setBackground(values), { url: image, x: PLACE.x, y: PLACE.y })
    const withImage = await first.page.evaluate(() => engine.getLinks().edit)
    const second = await open(withImage, { edit: true, contextOptions: DESK_SIZE })
    await waitForDesk(second.page)
    const numbers = numbersOf(await second.page.evaluate(() => engine.getBackground()))
    const OWN = 10
    await checkEdges(second.page, { ...numbers, width: OWN, height: OWN }, await drawnScale(second.page))
  })
})

describe('the Setter page\'s "Show Solution" button', () => {
  const WHY = 'The Solution layer always shows while you draw it'
  let opened
  let page
  const eye = () => page.getByRole('button', { name: 'Show Solution', exact: true })
  const pressed = () => eye().getAttribute('aria-pressed')
  const struck = () => page.locator('.ui-solution-toggle svg .ui-eye-strike').count()
  const shaded = async (cell) => (await cellPixel(page, cell)).join() !== WHITE.join()
  const switchTo = (name) => page.getByRole('radio', { name, exact: true }).click()

  beforeEach(async () => {
    const link = await linkFromNewBoard(browser(), boardLinkInPage, GIVEN_AT)
    opened = await openPenpa(browser(), link, { edit: true, contextOptions: DESK_SIZE })
    page = opened.page
    await waitForDesk(page)
    await switchTo('Solution')
    await page.evaluate(() => engine.setTool({ mode: 'surface', submode: null }))
    await clickCell(page, ANSWER_AT)
    await settleTo(() => shaded(ANSWER_AT), true)
    await switchTo('Problem')
    await openView(page)
  })
  afterEach(async () => { await opened?.context.close() })

  it('hides the Solution layer on the board and shows it again, the givens staying, with its state and eye following', async () => {
    await settleTo(pressed, 'true')
    assert.equal(await struck(), 0)
    await eye().click()
    await settleTo(() => shaded(ANSWER_AT), false)
    assert.equal(await shaded(GIVEN_AT), true)
    await settleTo(pressed, 'false')
    assert.equal(await struck(), 1)
    await openView(page)
    await eye().click()
    await settleTo(() => shaded(ANSWER_AT), true)
    await settleTo(pressed, 'true')
    assert.equal(await struck(), 0)
  })

  it('follows a change made elsewhere', async () => {
    await page.evaluate(() => engine.setSolutionShown(false))
    await settleTo(pressed, 'false')
    assert.equal(await struck(), 1)
  })

  it('is off limits on the Solution layer, where the answer always shows, and says why', async () => {
    await eye().click()
    await switchTo('Solution')
    await openView(page)
    await settleTo(() => eye().isDisabled(), true)
    assert.equal(await shaded(ANSWER_AT), true)
    assert.equal(await pressed(), 'false', 'it shows the setting as it stands')
    assert.equal(await eye().getAttribute('aria-description'), WHY)
    await hoverUntilTooltip(page, () => page.locator('.ui-solution-toggle').hover({ force: true }))
    await settleTo(() => page.locator('wa-tooltip[open]').allTextContents(), [WHY], 'the tooltip')
    await switchTo('Problem')
    await settleTo(() => shaded(ANSWER_AT), false)
    await openView(page)
    assert.equal(await eye().isDisabled(), false)
    assert.equal(await eye().getAttribute('aria-description'), null)
  })
})

describe('the engine page\'s Display size', () => {
  it('still writes its own size into a link', async () => {
    const { page, context } = await openPenpa(browser())
    try {
      const size = await page.evaluate(() => {
        UserSettings.displaysize = 60
        return Number(pu.__export_text_shared(false).split(',')[3])
      })
      assert.equal(size, 60)
    } finally {
      await context.close()
    }
  })
})
