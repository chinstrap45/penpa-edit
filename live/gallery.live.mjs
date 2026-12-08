// The review page (`docs/gallery.html`): a list of representative puzzles, each opened in `solve.html` (a built one in `edit.html` when the
// Setter page is picked) inside an iframe whose size the reviewer picks, with Previous / Next and the arrow keys stepping through the list and the puzzle,
// page and size kept in the page's address.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { galleryEntries, renderGalleryFile } from './gallery-puzzles.mjs'
import { flipSettingsSwitch, labelsInPage, openPenpa, openSolvePage, useBrowser } from './page.mjs'

const browser = useBrowser()

const GALLERY_FILE = new URL('../docs/gallery-puzzles.js', import.meta.url)
const GALLERY_URL = new URL('../docs/gallery.html', import.meta.url).href

const IDS = ['sudoku-9x9', 'sudoku-6x6', 'killer', 'starbattle', 'slitherlink', 'or-shading', 'long-rules', 'outside-clues', 'rectangle', 'hex', 'triangle', 'no-rules', 'large']
const SIZES = { '1366x768': { width: 1366, height: 768 }, '1920x1080': { width: 1920, height: 1080 } }
// Longer than a board takes to draw on a loaded box.
const BOARD_MS = 15000
const WINDOW = { viewport: { width: 1600, height: 900 } }
const BUILT = ['long-rules', 'outside-clues', 'no-rules', 'large']
const PAGES = { solve: 'solve.html', setter: 'edit.html' }
// A side-15 Hexagon grid, as Penpa+'s New grid makes it.
const LARGE_CELLS = 631

const listed = () => {
  const source = readFileSync(GALLERY_FILE, 'utf8')
  // eslint-disable-next-line no-new-func -- reads the list from the page's own script text
  return new Function(`${source}; return GALLERY_PUZZLES`)()
}

const open = (query = '') => openPenpa(browser(), query, {
  url: GALLERY_URL,
  contextOptions: WINDOW,
  ready: () => document.querySelectorAll('#puzzle-list [data-id]').length > 0
})

async function boardFrame (page, id) {
  const frame = await (await page.locator('#stage iframe').elementHandle()).contentFrame()
  try {
    await page.frameLocator('#stage iframe').getByRole('region', { name: 'Board' }).waitFor({ timeout: BOARD_MS })
    await frame.evaluate(() => engine.ready)
  } catch (e) {
    throw new Error(`${id}: its board did not load: ${e.message}`, { cause: e })
  }
  return frame
}

const puzzleOf = (frame) => frame.evaluate(() => ({ nx: pu.nx, ny: pu.ny, setter: JSON.stringify(pu.pu_q) }))

// The puzzle `entry`'s link opens on `solve.html` by itself, outside the review page, so a puzzle of the same grid type
// opened in its place does not pass.
async function directPuzzle (entry) {
  const { context, page } = await openSolvePage(browser(), entry.link)
  try {
    return await puzzleOf(page)
  } finally {
    await context.close()
  }
}

const selectedId = (page) => page.locator('#puzzle-list [aria-current="true"]').getAttribute('data-id')
const frameBox = (page) => page.locator('#stage iframe').evaluate((el) => ({ width: el.getBoundingClientRect().width, height: el.getBoundingClientRect().height }))

describe('the review page', () => {
  it('lists the puzzles the ticket names, from a file the generator writes', async () => {
    assert.deepEqual(listed().map((p) => p.id), IDS)
    assert.equal(readFileSync(GALLERY_FILE, 'utf8'), renderGalleryFile(await galleryEntries(browser())), 'run `node live/generate-gallery.mjs`')
  })

  it('opens the first puzzle and puts the puzzle and size in the address', async () => {
    const { page } = await open()
    assert.equal(await selectedId(page), IDS[0])
    assert.match((await boardFrame(page, IDS[0])).url(), /\/solve\.html#/)
    const params = new URL(page.url()).searchParams
    assert.deepEqual([params.get('puzzle'), params.get('size')], [IDS[0], 'fill'])
  })

  async function assertOpensEntry (page, entry) {
    assert.equal(await selectedId(page), entry.id)
    const frame = await boardFrame(page, entry.id)
    assert.equal(await frame.evaluate(() => pu.gridtype), entry.gridtype, `${entry.id} loads a ${entry.gridtype} board`)
    assert.deepEqual(await puzzleOf(frame), await directPuzzle(entry), `${entry.id} loads its own board`)
  }

  const nextButton = (page) => page.getByRole('button', { name: 'Next', exact: true })
  const previousButton = (page) => page.getByRole('button', { name: 'Previous', exact: true })

  it('opens the first puzzle with nothing before it, and the last with nothing after it', async () => {
    const first = await open()
    assert.equal(await previousButton(first.page).isDisabled(), true, 'nothing before the first')
    assert.equal(await nextButton(first.page).isDisabled(), false)
    const last = await open(`?puzzle=${IDS.at(-1)}`)
    assert.equal(await selectedId(last.page), IDS.at(-1))
    assert.equal(await nextButton(last.page).isDisabled(), true, 'nothing after the last')
    assert.equal(await previousButton(last.page).isDisabled(), false)
  })

  const entryOf = (id) => listed().find((entry) => entry.id === id)

  it('loads the first puzzle\'s own board', async () => {
    const { page } = await open()
    await assertOpensEntry(page, entryOf(IDS[0]))
  })

  // One test per puzzle, so each gets its own `--test-timeout` and a failure names its puzzle.
  for (const [i, id] of IDS.entries()) {
    if (i === 0) continue
    const before = IDS[i - 1]
    it(`steps to ${id} with Next from ${before}, loading its board`, async () => {
      const { page } = await open(`?puzzle=${before}`)
      assert.equal(await selectedId(page), before)
      await boardFrame(page, before)
      await nextButton(page).click()
      await assertOpensEntry(page, entryOf(id))
    })
    it(`steps back to ${before} with Previous from ${id}`, async () => {
      const { page } = await open(`?puzzle=${id}`)
      assert.equal(await selectedId(page), id)
      await boardFrame(page, id)
      await previousButton(page).click()
      assert.equal(await selectedId(page), before)
      await boardFrame(page, before)
    })
  }

  it('steps with the arrow keys while focus is in the list, and opens a clicked entry', async () => {
    const { page } = await open()
    await page.locator(`#puzzle-list [data-id="${IDS[0]}"]`).focus()
    await page.keyboard.press('ArrowDown')
    assert.equal(await selectedId(page), IDS[1])
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowUp')
    assert.equal(await selectedId(page), IDS[1])
    await page.locator('#puzzle-list [data-id="killer"]').click()
    assert.equal(await selectedId(page), 'killer')
    await boardFrame(page, 'killer')
  })

  it('lays the solve page out at the size picked', async () => {
    const { page } = await open()
    for (const [name, want] of Object.entries(SIZES)) {
      await page.getByRole('combobox', { name: 'Size' }).selectOption(name)
      assert.deepEqual(await frameBox(page), want, `${name} sets the iframe's size`)
      assert.equal(await (await boardFrame(page, name)).evaluate(() => innerWidth), want.width, `${name} is the solve page's window`)
      assert.equal(new URL(page.url()).searchParams.get('size'), name)
    }
    await page.getByRole('combobox', { name: 'Size' }).selectOption('fill')
    const stage = await page.locator('#stage').evaluate((el) => ({ width: el.clientWidth, height: el.clientHeight }))
    assert.deepEqual(await frameBox(page), stage, 'fill takes the whole stage')
  })

  it('reopens the puzzle and size its address names', async () => {
    const { page } = await open('?puzzle=killer&size=1920x1080')
    assert.equal(await selectedId(page), 'killer')
    assert.equal(await page.getByRole('combobox', { name: 'Size' }).inputValue(), '1920x1080')
    assert.deepEqual(await frameBox(page), SIZES['1920x1080'])
    await page.reload()
    assert.equal(await selectedId(page), 'killer')
    assert.deepEqual(await frameBox(page), SIZES['1920x1080'])
    await boardFrame(page, 'killer')
  })

  it('falls back to the first puzzle and fill for an address it does not know', async () => {
    const { page } = await open('?puzzle=nope&size=7x7')
    assert.equal(await selectedId(page), IDS[0])
    assert.equal(await page.getByRole('combobox', { name: 'Size' }).inputValue(), 'fill')
  })
})

// The entry that shows what "Number the inner grid only" does: a 6x6 grid inside a thick frame, a one-cell clue margin around it.
describe('the "Outside clues" entry', () => {
  const numbers = (labels, axis, side) => labels.filter((l) => l.axis === axis && l.side === side).map((l) => l.text)

  it('numbers the framed grid 1 to 6 on all four sides with the switch on, and the margin too with it off', async () => {
    const entry = (await galleryEntries(browser())).find((e) => e.id === 'outside-clues')
    const { context, page } = await openSolvePage(browser(), entry.link)
    await flipSettingsSwitch(page, 'Show board coordinates')
    await flipSettingsSwitch(page, 'Labels on all four sides')
    const gridOnly = await page.evaluate(labelsInPage)
    const oneToSix = ['1', '2', '3', '4', '5', '6']
    for (const axis of ['column', 'row']) for (const side of ['start', 'end']) assert.deepEqual(numbers(gridOnly, axis, side), oneToSix, `${axis} ${side}, grid only`)
    await flipSettingsSwitch(page, 'Number the inner grid only')
    const whole = await page.evaluate(labelsInPage)
    for (const axis of ['column', 'row']) for (const side of ['start', 'end']) assert.equal(numbers(whole, axis, side).length, 8, `${axis} ${side}, margin numbered too`)
    await context.close()
  })
})

const pagePicker = (page) => page.getByRole('combobox', { name: 'Page' })
const setterOption = (page) => pagePicker(page).locator('option[value="setter"]')
const pageOfFrame = (frame) => new URL(frame.url()).pathname.split('/').pop()
const givensOf = (frame) => frame.evaluate(() => ({ nx: pu.nx, ny: pu.ny, givens: JSON.stringify(pu.pu_q.number) }))

describe('the "large" entry', () => {
  for (const [name, file] of Object.entries(PAGES)) {
    for (const size of [...Object.keys(SIZES), 'fill']) {
      it(`opens the side-15 hex on ${file} at ${size}, with no error`, async () => {
        const { context, page, errors } = await open(`?puzzle=large&page=${name}&size=${size}`)
        try {
          const frame = await boardFrame(page, 'large')
          assert.equal(pageOfFrame(frame), file)
          assert.deepEqual(await frame.evaluate(() => ({ gridtype: pu.gridtype, cells: pu.centerlist.length, givens: Object.keys(pu.pu_q.number).length })),
            { gridtype: 'hex', cells: LARGE_CELLS, givens: 63 })
          assert.deepEqual(errors, [])
        } finally {
          await context.close()
        }
      })
    }
  }

  it('carries a Solution layer shading a third of the cells in its edit link', async () => {
    const { context, page } = await open('?puzzle=large&page=setter')
    try {
      const frame = await boardFrame(page, 'large')
      assert.equal(await frame.evaluate(() => Object.keys(pu.pu_a.surface).length), Math.ceil(LARGE_CELLS / 3))
    } finally {
      await context.close()
    }
  })
})

describe('the review page\'s page picker', () => {
  for (const id of BUILT) {
    it(`opens ${id} on edit.html in Edit mode with its givens`, async () => {
      const { context, page } = await open(`?puzzle=${id}`)
      try {
        const solving = await boardFrame(page, id)
        assert.equal(pageOfFrame(solving), PAGES.solve)
        const want = await givensOf(solving)
        await pagePicker(page).selectOption({ label: 'Setter page' })
        const setting = await boardFrame(page, id)
        assert.equal(pageOfFrame(setting), PAGES.setter)
        assert.deepEqual(await setting.evaluate(() => ({ solving: pu.mmode === 'solve', layer: pu.mode.qa })), { solving: false, layer: 'pu_q' })
        assert.deepEqual(await givensOf(setting), want)
        assert.equal(new URL(page.url()).searchParams.get('page'), 'setter')
      } finally {
        await context.close()
      }
    })
  }

  it('has Setter page disabled, with a tooltip, on every recorded entry and enabled on every built one', async () => {
    const { context, page } = await open()
    try {
      for (const id of IDS) {
        await page.locator(`#puzzle-list [data-id="${id}"]`).click()
        const built = BUILT.includes(id)
        assert.equal(await setterOption(page).evaluate((option) => option.disabled), !built, id)
        assert.equal(await pagePicker(page).getAttribute('title'), built ? null : 'This puzzle has no edit link for the Setter page', id)
      }
      await boardFrame(page, IDS.at(-1))
    } finally {
      await context.close()
    }
  })

  const addressPage = (page) => new URL(page.url()).searchParams.get('page')

  it('keeps the Setter page over built entries and drops to the Solve page on a recorded one', async () => {
    const { context, page } = await open('?puzzle=outside-clues&page=setter')
    try {
      await boardFrame(page, 'outside-clues')
      await page.locator('#puzzle-list [data-id="large"]').click()
      assert.equal(pageOfFrame(await boardFrame(page, 'large')), PAGES.setter)
      await page.locator('#puzzle-list [data-id="killer"]').click()
      assert.equal(pageOfFrame(await boardFrame(page, 'killer')), PAGES.solve)
      assert.deepEqual([await pagePicker(page).inputValue(), addressPage(page)], ['solve', 'solve'])
      await page.locator('#puzzle-list [data-id="large"]').click()
      assert.equal(pageOfFrame(await boardFrame(page, 'large')), PAGES.solve)
    } finally {
      await context.close()
    }
  })

  it('falls back to the Solve page for a page it does not know', async () => {
    const { context, page } = await open('?puzzle=large&page=nope')
    try {
      assert.equal(pageOfFrame(await boardFrame(page, 'large')), PAGES.solve)
      assert.deepEqual([await pagePicker(page).inputValue(), addressPage(page)], ['solve', 'solve'])
    } finally {
      await context.close()
    }
  })
})
