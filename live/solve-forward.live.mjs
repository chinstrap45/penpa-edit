// index.html forwards a solve link to solve.html and an edit link to edit.html on a desktop-sized screen, with the same
// query or `#` data, by `location.replace` so Back does not return to it; solve.html sends an edit link on to edit.html. A link with no
// `m` is an edit link, as Penpa+ opens it in Edit mode. A phone-sized screen, a solve's Clone and a link carrying the Penpa+ button's
// mark stay on index.html. Served over one origin, as Pages serves the pages; the board
// is compared by its givens, read the same way on both pages.
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { DESK_SIZE, makeNumberSolveLink, openPenpa, PENPA_MARK, PENPA_ORIGIN, useBrowser, waitForDesk, withPage } from './page.mjs'
import { settleTo } from './settle.mjs'
import { editLinkOfNewBoard, NO_M_LINK, shadingInPage } from './setter-page.mjs'

const browser = useBrowser()

const PHONE_SIZE = { viewport: { width: 390, height: 844 } }

const givens = (page) => page.evaluate(() => JSON.parse(JSON.stringify(pu.pu_q.number)))
const pathOf = (page) => new URL(page.url()).pathname
const dataOf = (page) => { const url = new URL(page.url()); return url.search + url.hash }

// Starts from a blank page so Back has somewhere to go. `visited` is every address the page took, since edit.html takes the
// link out of its address once it has loaded it.
async function openIndex (data, contextOptions = DESK_SIZE) {
  const { context, page } = await openPenpa(browser(), '', { served: true, contextOptions })
  await page.goto('about:blank')
  const visited = []
  page.on('framenavigated', (frame) => visited.push(frame.url()))
  await page.goto(`${PENPA_ORIGIN}/index.html${data}`)
  await page.waitForFunction(() => typeof pu !== 'undefined' && pu.url)
  return { context, page, visited }
}

describe('a solve link opened on index.html', () => {
  let hashLink
  let expectedGivens
  before(async () => {
    hashLink = await makeNumberSolveLink(browser())
    const { context, page } = await openPenpa(browser(), hashLink, { served: true, solve: true, contextOptions: DESK_SIZE })
    try {
      await waitForDesk(page)
      expectedGivens = await givens(page)
    } finally {
      await context.close()
    }
  })

  for (const form of ['#', '?']) {
    it(`lands on solve.html with its data and the same board on a desktop screen, in ${form} form`, async (t) => {
      const data = form + hashLink.slice(1)
      const { context, page } = await openIndex(data)
      t.after(() => context.close())
      await waitForDesk(page)
      assert.equal(pathOf(page), '/solve.html', 'the page is the solve page')
      assert.equal(dataOf(page), data, 'the link\'s data came along unchanged')
      assert.deepEqual(await givens(page), expectedGivens, 'the board is the one the link holds')
    })
  }

  it('leaves no index.html entry for Back to return to', async (t) => {
    const { context, page } = await openIndex(hashLink)
    t.after(() => context.close())
    await waitForDesk(page)
    await page.goBack()
    assert.equal(page.url(), 'about:blank', 'Back goes to the page before the link')
  })

  it('stays on index.html on a phone-sized screen', async (t) => {
    const { context, page } = await openIndex(hashLink, PHONE_SIZE)
    t.after(() => context.close())
    assert.equal(pathOf(page), '/index.html')
    assert.deepEqual(await givens(page), expectedGivens)
  })

  it('stays on index.html on a touch screen, whatever its width', async (t) => {
    const { context, page } = await openIndex(hashLink, { ...DESK_SIZE, hasTouch: true })
    t.after(() => context.close())
    assert.equal(await page.evaluate(() => matchMedia('(pointer: coarse)').matches), true, 'the screen reads as touch')
    assert.equal(pathOf(page), '/index.html')
  })

  it('stays on index.html when the solve page\'s Penpa+ button marked it, in either form', async (t) => {
    for (const data of [`${hashLink}&${PENPA_MARK}`, `?${hashLink.slice(1)}&${PENPA_MARK}`]) {
      const { context, page } = await openIndex(data)
      t.after(() => context.close())
      assert.equal(pathOf(page), '/index.html', data)
      assert.deepEqual(await givens(page), expectedGivens, 'the mark leaves the board as the link holds it')
    }
  })
})

// The page reads a link's puzzle from its query when the query holds `p=`, else from its `#` data (boot() in general.js), so
// a link with both is a solve by whichever the page reads. The forward and the Back to Penpa (chinstrap45 fork) button must agree on that
// A link the page is forwarded away from needs no button, and one it stays on as a solve needs it.
describe('a link with both a query and `#` data opened on index.html', () => {
  let hashLink
  before(async () => { hashLink = await makeNumberSolveLink(browser()) })

  const hasButton = (page) => page.evaluate(() => Boolean(document.querySelector('#top_button #chinstrap')))

  it('is a solve when only its `#` data says so: forwarded, and kept on index.html by the mark with the button', async (t) => {
    const forwarded = await openIndex(`?x=1${hashLink}`)
    t.after(() => forwarded.context.close())
    await waitForDesk(forwarded.page)
    assert.equal(pathOf(forwarded.page), '/solve.html', 'a query with no `p=` leaves the `#` data to decide')
    const kept = await openIndex(`?x=1${hashLink}&${PENPA_MARK}`)
    t.after(() => kept.context.close())
    assert.equal(pathOf(kept.page), '/index.html', 'the mark in the `#` data keeps the page')
    assert.equal(await hasButton(kept.page), true, 'a page held as a solve has the button')
  })

  it('is a solve when its query says so: forwarded, and kept on index.html by the mark with the button', async (t) => {
    const query = `?${hashLink.slice(1)}`
    const forwarded = await openIndex(`${query}#m=edit`)
    t.after(() => forwarded.context.close())
    await waitForDesk(forwarded.page)
    assert.equal(pathOf(forwarded.page), '/solve.html', 'the query alone decides the forward')
    const kept = await openIndex(`${query}&${PENPA_MARK}#m=edit`)
    t.after(() => kept.context.close())
    assert.equal(pathOf(kept.page), '/index.html', 'the mark in the query keeps the page')
    assert.equal(await hasButton(kept.page), true, 'a page held as a solve has the button')
  })
})

// The Clone a solver makes of a solve link (duplicate() in general.js).
function cloneOfSolveInPage () {
  const url = pu.maketext_duplicate()
  return url.slice(url.indexOf('#')) + '&l=solvedup'
}

describe('an edit link opened on index.html', () => {
  let editLink
  before(async () => { editLink = await editLinkOfNewBoard(browser(), { columns: 10, given: '7' }) })

  for (const form of ['#', '?']) {
    it(`lands on edit.html with its data on a desktop screen, in ${form} form`, async (t) => {
      const data = form + editLink.slice(1)
      const { context, page, visited } = await openIndex(data)
      t.after(() => context.close())
      await waitForDesk(page)
      assert.equal(pathOf(page), '/edit.html', 'the page is the Setter page')
      assert.ok(visited.includes(`${PENPA_ORIGIN}/edit.html${data}`), 'the link\'s data came along unchanged')
      assert.deepEqual(Object.values(await givens(page)), [['7', 1, '1']], 'the board is the one the link holds')
      assert.notEqual(await page.evaluate(() => pu.mmode), 'solve', 'it opens for editing')
    })
  }

  it('stays on index.html on a phone-sized screen', async (t) => {
    const { context, page } = await openIndex(editLink, PHONE_SIZE)
    t.after(() => context.close())
    assert.equal(pathOf(page), '/index.html')
  })

  it('stays on index.html when it carries the Penpa+ mark', async (t) => {
    const { context, page } = await openIndex(`${editLink}&${PENPA_MARK}`)
    t.after(() => context.close())
    assert.equal(pathOf(page), '/index.html')
  })

  // Penpa+ opens a link with no `m` in Edit mode (loadver1 in general.js), so it is an edit link.
  it('lands on edit.html from index.html and from solve.html when it has no m', async (t) => {
    // Not openIndex: Penpa+ sets no `pu.url` for a link of this format.
    const fromIndex = await openPenpa(browser(), '', { served: true, contextOptions: DESK_SIZE })
    t.after(() => fromIndex.context.close())
    await fromIndex.page.goto(`${PENPA_ORIGIN}/index.html${NO_M_LINK}`)
    await settleTo(() => pathOf(fromIndex.page), '/edit.html', 'from index.html')
    await waitForDesk(fromIndex.page)
    assert.equal(pathOf(fromIndex.page), '/edit.html', 'from index.html')
    assert.deepEqual(await fromIndex.page.evaluate(shadingInPage), { nx: 5, ny: 5, shaded: 1 }, 'the board is the one the link holds')
    const fromSolve = await openPenpa(browser(), NO_M_LINK, { served: true, solve: true, contextOptions: DESK_SIZE })
    t.after(() => fromSolve.context.close())
    await settleTo(() => pathOf(fromSolve.page), '/edit.html', 'from solve.html')
    await waitForDesk(fromSolve.page)
    assert.deepEqual(await fromSolve.page.evaluate(shadingInPage), { nx: 5, ny: 5, shaded: 1 })
  })

  it('stays on index.html when it is a solve\'s Clone, which Penpa+ opens as a solve', async (t) => {
    const clone = await withPage(browser(), await makeNumberSolveLink(browser()), (solving) => solving.evaluate(cloneOfSolveInPage))
    assert.match(clone, /^#m=edit&/, 'a Clone says m=edit')
    const { context, page } = await openIndex(clone)
    t.after(() => context.close())
    assert.equal(pathOf(page), '/index.html')
    assert.equal(await page.evaluate(() => pu.mmode), 'solve')
  })
})
