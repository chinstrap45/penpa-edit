// index.html is no page of the fork's (ADR 0001 § Penpa+'s page and links). On a screen that is not touch-first it forwards a solve link, a solve's
// Clone or no link to solve.html and an edit link to edit.html, with the same query or `#` data, by `location.replace` so Back does not
// return to it; solve.html sends an edit link on to edit.html. A link carrying the Penpa+ button's mark goes to upstream's site, as every
// link does on a touch-first screen (`pointer: coarse`: a phone or tablet), from the fork's own pages too, with no link to upstream's front page.
// A window's width alone forwards nothing (#1003). A link with no `m` is an edit link,
// as Penpa+ opens it in Edit mode. Served over one origin, as Pages serves the pages, with the forward kept (`forward: true`); the board is
// compared by its givens, read the same way on both pages.
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { DESK_SIZE, makeNumberSolveLink, openPenpa, PENPA_MARK, PENPA_ORIGIN, UPSTREAM_SITE as UPSTREAM, useBrowser, waitForDesk, withPage } from './page.mjs'
import { settleTo } from './settle.mjs'
import { editLinkOfNewBoard, NO_M_LINK, shadingInPage } from './setter-page.mjs'

const browser = useBrowser()

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true }
const TABLET = { viewport: { width: 1024, height: 1366 }, hasTouch: true }
// Half of a 1366 px laptop screen, with a mouse.
const NARROW_WINDOW = { viewport: { width: 683, height: 700 } }

const givens = (page) => page.evaluate(() => JSON.parse(JSON.stringify(pu.pu_q.number)))
const pathOf = (page) => new URL(page.url()).pathname
const dataOf = (page) => { const url = new URL(page.url()); return url.search + url.hash }

// Starts from a blank page so Back has somewhere to go. `visited` is every address the page took, since edit.html takes the
// link out of its address once it has loaded it. Waits for no page: a forwarded page is not the one opened.
async function openFork (path, data, contextOptions = DESK_SIZE) {
  const { context, page } = await openPenpa(browser(), '', { served: true, forward: true, contextOptions, ready: () => true })
  await page.goto('about:blank')
  const visited = []
  page.on('framenavigated', (frame) => visited.push(frame.url()))
  await page.goto(`${PENPA_ORIGIN}/${path}${data}`)
  return { context, page, visited }
}

const openIndex = (data, contextOptions) => openFork('index.html', data, contextOptions)

const withoutData = (page) => page.url().split(/[?#]/)[0]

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

  it('goes to upstream\'s site with the link unchanged and the mark on a touch-first screen, at a phone\'s width and a tablet\'s', async (t) => {
    for (const [screen, options] of [['phone', PHONE], ['tablet', TABLET]]) {
      for (const path of ['index.html', 'solve.html']) {
        const { context, page } = await openFork(path, hashLink, options)
        t.after(() => context.close())
        await settleTo(() => withoutData(page), UPSTREAM, `${screen}, ${path}`)
        assert.equal(dataOf(page), `${hashLink}&${PENPA_MARK}`, `${screen}, ${path}: the link's data and the mark`)
      }
    }
  })

  it('stays on solve.html in a narrow window with a mouse', async (t) => {
    const { context, page } = await openFork('solve.html', hashLink, NARROW_WINDOW)
    t.after(() => context.close())
    await waitForDesk(page)
    assert.equal(pathOf(page), '/solve.html')
  })

  it('goes to upstream\'s site when the Penpa+ button marked it, in either form, with the mark once', async (t) => {
    for (const data of [`${hashLink}&${PENPA_MARK}`, `?${hashLink.slice(1)}&${PENPA_MARK}`]) {
      const { context, page } = await openIndex(data)
      t.after(() => context.close())
      await settleTo(() => withoutData(page), UPSTREAM, data)
      assert.equal(dataOf(page), data, 'the marked link\'s data came along unchanged')
    }
  })
})

// The page reads a link's puzzle from its query when the query holds `p=`, else from its `#` data (boot() in general.js), so
// a link with both is a solve by whichever the page reads.
describe('a link with both a query and `#` data opened on index.html', () => {
  let hashLink
  before(async () => { hashLink = await makeNumberSolveLink(browser()) })

  it('is a solve when only its `#` data says so: forwarded, and sent to upstream by the mark in the `#` data', async (t) => {
    const forwarded = await openIndex(`?x=1${hashLink}`)
    t.after(() => forwarded.context.close())
    await waitForDesk(forwarded.page)
    assert.equal(pathOf(forwarded.page), '/solve.html', 'a query with no `p=` leaves the `#` data to decide')
    const marked = await openIndex(`?x=1${hashLink}&${PENPA_MARK}`)
    t.after(() => marked.context.close())
    await settleTo(() => withoutData(marked.page), UPSTREAM, 'the mark in the `#` data')
  })

  it('is a solve when its query says so: forwarded, and sent to upstream by the mark in the query', async (t) => {
    const query = `?${hashLink.slice(1)}`
    const forwarded = await openIndex(`${query}#m=edit`)
    t.after(() => forwarded.context.close())
    await waitForDesk(forwarded.page)
    assert.equal(pathOf(forwarded.page), '/solve.html', 'the query alone decides the forward')
    const marked = await openIndex(`${query}&${PENPA_MARK}#m=edit`)
    t.after(() => marked.context.close())
    await settleTo(() => withoutData(marked.page), UPSTREAM, 'the mark in the query')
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

  it('goes to upstream\'s site with the link and the mark on a touch-first screen, at a phone\'s width and a tablet\'s', async (t) => {
    for (const [screen, options] of [['phone', PHONE], ['tablet', TABLET]]) {
      for (const path of ['index.html', 'edit.html']) {
        const { context, page } = await openFork(path, editLink, options)
        t.after(() => context.close())
        await settleTo(() => withoutData(page), UPSTREAM, `${screen}, ${path}`)
        assert.equal(dataOf(page), `${editLink}&${PENPA_MARK}`, `${screen}, ${path}: the link's data and the mark`)
      }
    }
  })

  it('stays on edit.html in a narrow window with a mouse', async (t) => {
    const { context, page } = await openFork('edit.html', editLink, NARROW_WINDOW)
    t.after(() => context.close())
    await waitForDesk(page)
    assert.equal(pathOf(page), '/edit.html')
  })

  it('goes to upstream\'s site when it carries the Penpa+ mark', async (t) => {
    const { context, page } = await openIndex(`${editLink}&${PENPA_MARK}`)
    t.after(() => context.close())
    await settleTo(() => withoutData(page), UPSTREAM, 'the marked edit link')
  })

  // Penpa+ opens a link with no `m` in Edit mode (loadver1 in general.js), so it is an edit link.
  it('lands on edit.html from index.html and from solve.html when it has no m', async (t) => {
    const fromIndex = await openIndex(NO_M_LINK)
    t.after(() => fromIndex.context.close())
    await settleTo(() => pathOf(fromIndex.page), '/edit.html', 'from index.html')
    await waitForDesk(fromIndex.page)
    assert.deepEqual(await fromIndex.page.evaluate(shadingInPage), { nx: 5, ny: 5, shaded: 1 }, 'the board is the one the link holds')
    const fromSolve = await openPenpa(browser(), NO_M_LINK, { served: true, solve: true, contextOptions: DESK_SIZE })
    t.after(() => fromSolve.context.close())
    await settleTo(() => pathOf(fromSolve.page), '/edit.html', 'from solve.html')
    await waitForDesk(fromSolve.page)
    assert.deepEqual(await fromSolve.page.evaluate(shadingInPage), { nx: 5, ny: 5, shaded: 1 })
  })

  it('lands a solve\'s Clone on solve.html, which Penpa+ opens as a solve', async (t) => {
    const clone = await withPage(browser(), await makeNumberSolveLink(browser()), (solving) => solving.evaluate(cloneOfSolveInPage))
    assert.match(clone, /^#m=edit&/, 'a Clone says m=edit')
    const { context, page } = await openIndex(clone)
    t.after(() => context.close())
    await waitForDesk(page)
    assert.equal(pathOf(page), '/solve.html')
    assert.equal(await page.evaluate(() => pu.mmode), 'solve')
  })
})

describe('the site root with no link', () => {
  it('shows the solve page\'s Paste page on a desktop screen', async (t) => {
    const { context, page } = await openFork('', '')
    t.after(() => context.close())
    await page.locator('.ui-paste-page').waitFor()
    assert.equal(pathOf(page), '/solve.html')
  })

  it('shows the Paste page in a narrow window with a mouse', async (t) => {
    const { context, page } = await openFork('', '', NARROW_WINDOW)
    t.after(() => context.close())
    await page.locator('.ui-paste-page').waitFor()
    assert.equal(pathOf(page), '/solve.html')
  })

  it('goes to upstream\'s front page, with no link or mark, on a touch-first screen', async (t) => {
    const { context, page } = await openFork('', '', PHONE)
    t.after(() => context.close())
    await settleTo(() => page.url(), UPSTREAM, 'the front page')
  })
})

// The Review page frames solve.html and edit.html: a framed page is left alone, and so is a page on a disk, which is no site.
describe('a page the phone forward leaves alone', () => {
  it('is solve.html in a frame on a touch-first screen', async (t) => {
    const hashLink = await makeNumberSolveLink(browser())
    // The outer page has no forward of its own, so only the frame's is in question.
    const host = `${PENPA_ORIGIN}/frame-host.html`
    const { context, page } = await openPenpa(browser(), '', {
      served: true,
      forward: true,
      contextOptions: TABLET,
      ready: () => true,
      url: host,
      setup: (context) => context.route(host, (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' }))
    })
    t.after(() => context.close())
    const frameAddress = await page.evaluate(async (link) => {
      const frame = document.createElement('iframe')
      frame.src = `solve.html${link}`
      document.body.append(frame)
      await new Promise((resolve) => frame.addEventListener('load', resolve))
      return frame.contentWindow.location.href.split('#')[0]
    }, hashLink)
    assert.equal(frameAddress, `${PENPA_ORIGIN}/solve.html`)
  })

  for (const name of ['index.html', 'solve.html', 'edit.html']) {
    it(`is ${name} opened from disk on a phone, marked link or not`, async (t) => {
      const link = await makeNumberSolveLink(browser())
      const options = { solve: name === 'solve.html', edit: name === 'edit.html', contextOptions: PHONE, ready: () => true }
      for (const query of [link, `${link}&${PENPA_MARK}`]) {
        const { context, page } = await openPenpa(browser(), query, options)
        t.after(() => context.close())
        await page.waitForLoadState('load')
        assert.match(page.url(), new RegExp(`^file:.*/${name}`))
      }
    })
  }
})
