// The Setter page's Background dialog and "Show solution" box (#732, spec #723): an image behind or in front of the grid, drawn and kept in the
// edit link as Penpa+'s Edit Background does, and Penpa+'s Visibility, which hides the Solution layer while the Problem is drawn.
// Driven by clicks; the board is read from the canvas's own pixels, and the edit link is reopened on `index.html`.
import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { barButton, linkFromNewBoard, openPenpa, useBrowser, waitForDesk, DESK_SIZE } from './page.mjs'
import { clickCell } from './replay.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

// A cell of the 6×6 board, shaded black on the Problem layer, so the image has something of the grid to be behind or in front of.
const GIVEN_AT = 7
const ANSWER_AT = 14

function boardLinkInPage (given) {
  document.getElementById('nb_size1').value = 6
  document.getElementById('nb_size2').value = 6
  create_newboard()
  pu.mode_set('surface')
  pu.undoredo_counter++
  pu.set_surface(pu.centerlist[given], 4)
  const url = pu.maketext()
  return url.slice(url.indexOf('#'))
}

// A solid red square.
function redImageInPage () {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 10
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = 'rgb(255, 0, 0)'
  ctx.fillRect(0, 0, 10, 10)
  return canvas.toDataURL()
}

// The canvas's colour at a point in the board's own units, which an image's place and size are given in; the canvas holds more pixels than that.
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
// The dialog stays open once opened, so a test that opened it already does not click the button behind it.
const openDialog = async (page) => {
  if (!await dialog(page).evaluate((node) => node.open)) {
    await barButton(page, 'Background').click()
  }
}
const backgroundData = (page) => page.evaluate(() => ({ ...pu.bg_image_data }))

async function putImage (page, url, values = {}, switches = []) {
  await openDialog(page)
  await field(page, 'Image address').fill(url)
  await field(page, 'Image address').blur()
  for (const [name, value] of Object.entries(values)) {
    await field(page, name).fill(String(value))
    await field(page, name).blur()
  }
  for (const name of switches) {
    await toggle(page, name).click()
  }
}

const PLACED = { 'From the left': 0, 'From the top': 0, Width: 200, Height: 200 }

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
    await putImage(page, image, { 'From the left': 20, 'From the top': 30, Width: 10, Height: 10 })
    await settleTo(async () => isRed(await pixel(page, { x: 25, y: 35 })), true)
    for (const left of [40, 60]) {
      await field(page, 'From the left').fill(String(left))
      await field(page, 'From the left').blur()
      await settleTo(async () => isRed(await pixel(page, { x: left + 5, y: 35 })), true)
      assert.deepEqual(await pixel(page, { x: left - 15, y: 35 }), WHITE)
      assert.equal(await dialog(page).evaluate((node) => node.open), true)
    }
  })

  it('puts the image where "From the left" and "From the top" say, at the size given', async () => {
    await putImage(page, image, { 'From the left': 20, 'From the top': 30, Width: 10, Height: 10 })
    await settleTo(async () => isRed(await pixel(page, { x: 25, y: 35 })), true)
    assert.deepEqual(await pixel(page, { x: 15, y: 35 }), WHITE)
    assert.deepEqual(await pixel(page, { x: 25, y: 45 }), WHITE)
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
    const written = await page.evaluate(() => Math.min(pu.size, 90))
    const base = await page.evaluate(() => pu.bg_image_size)

    const penpa = await openPenpa(browser(), link.slice(link.indexOf('#')))
    try {
      await settleTo(async () => isPink(await pixel(penpa.page, CORNER)), true)
      // The link says the numbers at the cell size it is written at, which is at most Penpa+'s own largest.
      assert.deepEqual(await backgroundData(penpa.page), { ...kept, width: Math.round(200 * written / base), height: Math.round(200 * written / base) })
    } finally {
      await penpa.context.close()
    }
  })

  it('keeps the image in Saved puzzles, and the dialog shows its values after a reload', async () => {
    await putImage(page, image, { ...PLACED, 'Opacity (%)': 50 })
    await settleTo(async () => isPink(await pixel(page, CORNER)), true)
    await page.evaluate(() => engine.savedPuzzles.whenWritten())
    // What is saved is written at the cell size of a link, at most Penpa+'s own largest.
    const width = await page.evaluate(() => Math.round(200 * Math.min(pu.size, 90) / pu.bg_image_size))
    await page.reload()
    await waitForDesk(page)
    await settleTo(async () => isPink(await pixel(page, CORNER)), true)
    await openDialog(page)
    await settleTo(() => field(page, 'Opacity (%)').inputValue(), '50')
    assert.equal(await field(page, 'Image address').inputValue(), image)
    assert.equal(await field(page, 'Width').inputValue(), String(width))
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
    await field(page, 'Image address').fill(image)
    await field(page, 'Image address').blur()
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

  it('refuses a width that is not a whole number above zero, and leaves the board', async () => {
    await putImage(page, '', { Width: 0 })
    await settleTo(async () => /Width/.test(await dialog(page).getByRole('alert').textContent()), true)
    assert.deepEqual(await pixel(page, CORNER), WHITE)
    assert.equal((await backgroundData(page)).url ?? '', '')
  })
})

describe('the Setter page\'s Background image at another cell size', () => {
  const PLACE = { x: 20, y: 30, width: 100, height: 100 }
  // The image's drawn corner points, a few pixels in and out, for numbers drawn `r` times larger than they are written.
  async function checkEdges (page, { x, y, width, height }, r) {
    const inside = { x: x * r + 3, y: y * r + 3 }
    await settleTo(async () => isRed(await pixel(page, inside)), true)
    assert.equal(isRed(await pixel(page, { x: (x + width) * r - 3, y: (y + height) * r - 3 })), true, 'the far corner is inside the image')
    assert.deepEqual(await pixel(page, { x: x * r - 3, y: y * r + 3 }), WHITE)
    assert.deepEqual(await pixel(page, { x: x * r + 3, y: y * r - 3 }), WHITE)
    assert.deepEqual(await pixel(page, { x: (x + width) * r + 3, y: (y + height) * r + 3 }), WHITE)
  }
  const cellSize = (page) => page.evaluate(() => pu.size)

  it('scales the image with the cell size, here and in the link the page writes', async () => {
    const link = await linkFromNewBoard(browser(), boardLinkInPage, GIVEN_AT)
    const first = await openPenpa(browser(), link, { edit: true, contextOptions: DESK_SIZE })
    let second
    let third
    try {
      await waitForDesk(first.page)
      const image = await first.page.evaluate(redImageInPage)
      await first.page.evaluate((values) => engine.setBackground(values), { url: image, ...PLACE })
      // The link says the numbers at the size it is written at, at most Penpa+'s own largest.
      const written = await first.page.evaluate(() => Math.min(pu.size, 90) / pu.bg_image_size)
      const withImage = await first.page.evaluate(() => engine.getLinks().edit)

      // Opened at the size it was written at, then taken to another.
      second = await openPenpa(browser(), withImage.slice(withImage.indexOf('#')), { edit: true, contextOptions: DESK_SIZE })
      await waitForDesk(second.page)
      const base = await second.page.evaluate(() => pu.bg_image_size)
      const shown = await second.page.evaluate(() => engine.getBackground())
      const numbers = { x: shown.x, y: shown.y, width: shown.width, height: shown.height }
      assert.deepEqual(numbers, Object.fromEntries(Object.entries(PLACE).map(([key, n]) => [key, Math.round(n * written)])), 'the dialog shows the link\'s numbers')
      const other = base + 12
      await second.page.evaluate((px) => engine.setCellSize(px), other)
      assert.equal(await cellSize(second.page), other)
      await checkEdges(second.page, numbers, other / base)
      assert.deepEqual(await second.page.evaluate(() => engine.getBackground()), shown, 'a new size leaves the numbers the dialog shows')

      // The link this page writes puts the image at the same place against the grid when Penpa+ opens it.
      const again = await second.page.evaluate(() => engine.getLinks().edit)
      third = await openPenpa(browser(), again.slice(again.indexOf('#')))
      const size = await cellSize(third.page)
      assert.equal(size, Math.min(other, 90), 'Penpa+ opens it at the size written')
      const kept = await backgroundData(third.page)
      assert.deepEqual([kept.x, kept.y, kept.width, kept.height], Object.values(numbers).map((n) => Math.round(n * size / base)))
      await checkEdges(third.page, kept, 1)
    } finally {
      await first.context.close()
      await second?.context.close()
      await third?.context.close()
    }
  })
})

describe('the Setter page\'s "Show solution" box', () => {
  let opened
  let page
  const box = () => page.getByRole('checkbox', { name: 'Show solution' })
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
  })
  afterEach(async () => { await opened?.context.close() })

  it('hides the Solution layer on the board and shows it again, the givens staying', async () => {
    await box().uncheck()
    await settleTo(() => shaded(ANSWER_AT), false)
    assert.equal(await shaded(GIVEN_AT), true)
    await box().check()
    await settleTo(() => shaded(ANSWER_AT), true)
  })

  it('has no say on the Solution layer, where the answer always shows', async () => {
    await box().uncheck()
    await switchTo('Solution')
    await settleTo(() => box().isDisabled(), true)
    assert.equal(await shaded(ANSWER_AT), true)
    await switchTo('Problem')
    await settleTo(() => shaded(ANSWER_AT), false)
    assert.equal(await box().isChecked(), false)
  })
})
