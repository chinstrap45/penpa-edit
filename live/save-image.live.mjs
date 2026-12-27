// Why live: the picture is drawn on a canvas and handed over as a downloaded file, which only a browser makes.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { describe, it } from 'node:test'
import { chooseAction, chooseSetterItem, controlButton, DESK_SIZE, linkFromNewBoard, openPenpa, openSolvePage, setTheme, useBrowser, waitForDesk } from './page.mjs'
import { settleTo } from './settle.mjs'
import { editLinkOfNewBoard } from './setter-page.mjs'

const browser = useBrowser()

const saveDialog = (page) => page.locator('wa-dialog.ui-save-image')
const TITLE = 'Made up: a/b?'
const RULES = 'Shade some cells so that every made up condition holds, however long the sentence that states it happens to be. '.repeat(3).trim()

async function openSetter (options = {}) {
  const link = await editLinkOfNewBoard(browser(), { columns: 4, given: '5' })
  const opened = await openPenpa(browser(), link, { edit: true, contextOptions: DESK_SIZE, ...options })
  await waitForDesk(opened.page)
  return opened
}

// In a page: a shaded cell beside the given, and the first cell selected with the Number tool, which draws a cursor.
function drawAndSelectInPage () {
  pu.mode_set('surface')
  pu.undoredo_counter++
  pu.set_surface(pu.centerlist[1], 1)
  pu.mode_set('number')
  pu.cursol = pu.centerlist[2]
  pu.selection = [pu.cursol]
  pu.redraw()
}

// In a page: the size of the picture, and the count and box of its pixels that are not white.
async function measureInPage ({ base64, type }) {
  const image = new Image()
  image.src = `data:${type};base64,${base64}`
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  const ctx = canvas.getContext('2d')
  ctx.drawImage(image, 0, 0)
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
  let ink = 0
  const box = { left: canvas.width, top: canvas.height, right: 0, bottom: 0 }
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] > 250 && data[i + 1] > 250 && data[i + 2] > 250 && data[i + 3] === 255) continue
    ink++
    const x = (i / 4) % canvas.width
    const y = Math.floor(i / 4 / canvas.width)
    Object.assign(box, { left: Math.min(box.left, x), top: Math.min(box.top, y), right: Math.max(box.right, x), bottom: Math.max(box.bottom, y) })
  }
  return { width: canvas.width, height: canvas.height, ink, box }
}

const SVG_TYPE = 'image/svg+xml'
const measure = (page, buffer, type = 'image/png') => page.evaluate(measureInPage, { base64: buffer.toString('base64'), type })

// The picture the Engine API returns, as bytes.
const picture = async (page, options) => Buffer.from(await page.evaluate(async (o) => {
  const bytes = new Uint8Array(await (await engine.getPicture(o)).arrayBuffer())
  return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''))
}, options), 'base64')

async function download (page, format) {
  const dialog = saveDialog(page)
  await dialog.getByRole('radio', { name: format }).check()
  const [file] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'Download' }).click()])
  return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) }
}

const boardState = () => ({
  canvas: pu.canvas.toDataURL(),
  size: [pu.canvas.width, pu.canvas.height, engine.getState().cellSize],
  selection: [...pu.selection],
  cursor: pu.cursol,
  tool: engine.getTool(),
  history: engine.getState().historyLength
})

describe('Save image', () => {
  for (const [name, open, choose] of [
    ['the Setter page', () => openSetter(), (page) => chooseSetterItem(page, 'Save image')],
    ['the Solve page', async () => openSolvePage(browser(), await linkFromNewBoard(browser(), () => {
      create_newboard(undefined, { ...newgrid_form(), size1: 4, size2: 4 })
      pu.pu_q.number[pu.centerlist[0]] = ['5', 1, '1']
      const url = pu.maketext_solve()
      return url.slice(url.indexOf('#'))
    }), { contextOptions: DESK_SIZE }), (page) => chooseAction(page, 'Save image')]
  ]) {
    it(`downloads a PNG and an SVG of what is drawn on ${name}, leaving the board as it was`, async () => {
      const { page } = await open()
      await waitForDesk(page)
      const bare = await measure(page, await picture(page))
      await page.evaluate(drawAndSelectInPage)
      const before = await page.evaluate(boardState)
      await choose(page)
      const png = await download(page, 'PNG')
      const svg = await download(page, 'SVG')
      assert.match(png.name, /\.png$/)
      assert.match(svg.name, /\.svg$/)
      const drawn = await measure(page, png.bytes)
      assert.ok(drawn.ink > bare.ink * 1.2, `the shaded cell is in the PNG: ${drawn.ink} pixels of ink after ${bare.ink}`)
      const vector = await measure(page, svg.bytes, SVG_TYPE)
      // The two differ in scale, so the share of the picture that is ink is what is compared.
      const share = ({ ink, width, height }) => ink / (width * height)
      assert.ok(Math.abs(share(vector) - share(drawn)) < share(drawn) / 5, `the SVG shows what the PNG does: ${share(vector)} of it is ink, of the PNG ${share(drawn)}`)
      assert.ok(svg.bytes.toString().includes('>5</text>'), 'the given is text in the SVG')
      assert.deepEqual(await page.evaluate(boardState), before)
    })
  }

  it('leaves the selection, the cursor and the theme out of the picture', async () => {
    const { page } = await openSetter()
    await page.evaluate(drawAndSelectInPage)
    const selected = await picture(page)
    await page.evaluate(() => {
      pu.selection = []
      pu.mode_set('surface')
      pu.redraw()
    })
    assert.equal(selected.equals(await picture(page)), true, 'the same picture with and without a selection')
    await setTheme(page, 'dark')
    assert.equal(selected.equals(await picture(page)), true, 'the same picture in the dark theme')
  })

  it('wraps long rules under the grid, with the title and author over it, and names the file from the title', async () => {
    const { page } = await openSetter()
    await chooseSetterItem(page, 'Save image')
    const dialog = saveDialog(page)
    const heading = dialog.locator('wa-switch', { hasText: 'Title and author' })
    const rules = dialog.locator('wa-switch', { hasText: 'Rules' })
    assert.deepEqual([await heading.getAttribute('disabled'), await rules.getAttribute('disabled')], ['', ''], 'off when the puzzle has none')
    await page.keyboard.press('Escape')
    await page.evaluate((info) => engine.setShareInfo(info), { title: TITLE, author: 'ChinStrap', rules: RULES })
    await chooseSetterItem(page, 'Save image')
    await heading.click()
    await rules.click()
    const svg = await download(page, 'SVG')
    assert.equal(svg.name, 'Made up a b.svg')
    const read = await page.evaluate((text) => {
      const node = document.importNode(new DOMParser().parseFromString(text, 'image/svg+xml').documentElement, true)
      document.body.append(node)
      const width = node.width.baseVal.value
      const height = node.height.baseVal.value
      // The board's own labels sit in the nested <svg>.
      const lines = [...node.querySelectorAll(':scope > text')].map((line) => {
        const box = line.getBBox()
        return { text: line.textContent, left: box.x, right: box.x + box.width, bottom: box.y + box.height }
      })
      const board = node.querySelector(':scope > svg')
      const boardTop = board.y.baseVal.value
      node.remove()
      return { width, height, boardTop, lines }
    }, svg.bytes.toString())
    const [title, author, ...wrapped] = read.lines
    assert.deepEqual([title.text, author.text], [TITLE, 'by ChinStrap'])
    assert.ok(author.bottom <= read.boardTop + 1, 'the heading is over the grid')
    assert.ok(wrapped.length > 1, 'the rules are on several lines')
    assert.equal(wrapped.map((line) => line.text).join(' '), RULES, 'every word of the rules is there')
    const cut = read.lines.filter((line) => line.left < 0 || line.right > read.width || line.bottom > read.height)
    assert.deepEqual(cut, [], 'no line leaves the picture')
    const png = await measure(page, await picture(page, { rules: true }))
    const bare = await measure(page, await picture(page))
    assert.ok(png.height > bare.height, 'the PNG grows to hold the rules')
    assert.ok(png.box.left > 0 && png.box.right < png.width - 1 && png.box.bottom < png.height - 1, `the rules are not cut off: ${JSON.stringify(png)}`)
  })

  for (const [gridtype, form] of [['square', { size1: 6, size2: 6 }], ['hex', { size1: 4, space: [0] }], ['penrose_P3', { size1: 4, size2: 5, rotational: 0, variation: 0.1 }]]) {
    it(`crops to a whole ${gridtype} grid`, async () => {
      const link = await linkFromNewBoard(browser(), ({ gridtype, form }) => {
        UserSettings.gridtype = gridtype
        create_newboard(undefined, { ...newgrid_form(), ...form })
        const url = pu.maketext()
        return url.slice(url.indexOf('#'))
      }, { gridtype, form })
      const { page } = await openPenpa(browser(), link, { edit: true, contextOptions: DESK_SIZE })
      await waitForDesk(page)
      const cropped = await measure(page, await picture(page))
      const whole = await measure(page, await picture(page, { crop: false }))
      assert.equal(cropped.ink, whole.ink, 'no ink is lost')
      assert.ok(cropped.width < whole.width || cropped.height < whole.height, 'the blank border is gone')
      const { box, width, height } = cropped
      assert.ok(box.left > 0 && box.top > 0 && box.right < width - 1 && box.bottom < height - 1, `the grid is inside the picture: ${JSON.stringify(cropped)}`)
    })
  }

  it('says why a background image from another site blocks the picture, and saves nothing', async () => {
    const { page } = await openSetter({
      setup: (context) => context.route('https://elsewhere.test/**', (route) => route.fulfill({
        contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20"/></svg>'
      }))
    })
    // A real tainted canvas: the image is loaded with no leave to copy it.
    await page.evaluate(async () => {
      const image = new Image()
      image.src = 'https://elsewhere.test/background.svg'
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 20
      canvas.getContext('2d').drawImage(image, 0, 0)
      Object.assign(pu.bg_image_data, { url: image.src, x: 0, y: 0 })
      Object.assign(pu, { bg_image: image, bg_image_canvas: canvas })
    })
    await chooseSetterItem(page, 'Save image')
    const dialog = saveDialog(page)
    await dialog.getByText('A background image from another site can block the picture.').waitFor()
    const downloads = []
    page.on('download', (file) => downloads.push(file.suggestedFilename()))
    for (const format of ['PNG', 'SVG']) {
      await dialog.getByRole('radio', { name: format }).check()
      await dialog.getByRole('button', { name: 'Download' }).click()
      await settleTo(async () => (await dialog.getByRole('alert').textContent()).includes('does not let the page copy it'), true, `${format} says why`)
    }
    assert.deepEqual(downloads, [])
  })

  it('copies the PNG, and offers no copy of an SVG', async () => {
    const { page, context } = await openSetter()
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await chooseSetterItem(page, 'Save image')
    const dialog = saveDialog(page)
    await dialog.getByRole('button', { name: 'Copy image' }).click()
    await settleTo(() => page.evaluate(async () => (await navigator.clipboard.read())[0]?.types.join()), 'image/png')
    await dialog.getByRole('radio', { name: 'SVG' }).check()
    await dialog.getByRole('button', { name: 'Copy image' }).waitFor({ state: 'hidden' })
  })

  it('is off on a paused board, which it would show', async () => {
    const { page } = await openSolvePage(browser(), await linkFromNewBoard(browser(), () => {
      create_newboard(undefined, { ...newgrid_form(), size1: 4, size2: 4 })
      const url = pu.maketext_solve()
      return url.slice(url.indexOf('#'))
    }), { contextOptions: DESK_SIZE })
    await waitForDesk(page)
    await page.evaluate(() => engine.pauseTimer())
    await settleTo(() => controlButton(page, 'Save image').getAttribute('disabled'), '')
  })
})
