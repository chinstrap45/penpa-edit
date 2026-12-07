// The Setter page's Load dialog (#730, spec #723): a Penpa+ edit link and a puzz.link link each open as a new Saved puzzles entry, with the
// puzzle Penpa+'s own page loads from them; a link that cannot be read shows a message and leaves the open puzzle. Driven by clicks.
import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { barButton, linkFromNewBoard, NURIKABE_IMPORT, openPenpa, useBrowser, waitForDesk, withPage, DESK_SIZE } from './page.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const INDEX_KEY = 'chinstrap-edit-saved-v1'

// An edit link for a board of `size` with one given in its first cell.
const editLinkWithGiven = (size) => linkFromNewBoard(browser(), (n) => {
  document.getElementById('nb_size1').value = n
  document.getElementById('nb_size2').value = n
  create_newboard()
  pu.mode_set('number')
  pu.cursol = pu.centerlist[0]
  pu.selection = [pu.cursol]
  pu.key_number('7')
  const url = pu.maketext()
  return url.slice(url.indexOf('#'))
}, size)

// What the page holds of the puzzle, read the same way on `index.html` and `edit.html`.
const puzzleInPage = () => JSON.stringify({ gridtype: pu.gridtype, nx: pu.nx, ny: pu.ny, number: pu.pu_q.number, numberS: pu.pu_q.numberS, surface: pu.pu_q.surface })

// The puzzle `index.html` has after Load URL takes `link`: what Penpa+ loads from it.
const penpaPuzzleOf = (link) => withPage(browser(), '', async (page) => {
  await page.evaluate((l) => import_url(l), link)
  return page.evaluate(puzzleInPage)
})

const indexOf = (page) => page.evaluate((key) => localforage.getItem(key), INDEX_KEY)
const loadButton = (page) => barButton(page, 'Load')
const dialog = (page) => page.locator('wa-dialog.ui-load')
const problem = (page) => dialog(page).getByRole('alert')

async function submitLink (page, text) {
  await loadButton(page).click()
  await dialog(page).locator('wa-input input').fill(text)
  await dialog(page).getByRole('button', { name: 'Load', exact: true }).click()
}

describe('the Setter page\'s Load dialog', () => {
  let opened
  let page
  let openLink
  beforeEach(async () => {
    openLink = await editLinkWithGiven(4)
    opened = await openPenpa(browser(), openLink, { edit: true, contextOptions: DESK_SIZE })
    page = opened.page
    await waitForDesk(page)
    await settleTo(async () => (await indexOf(page))?.length, 1)
  })
  afterEach(async () => { await opened?.context.close() })

  it('opens a Penpa+ edit link as a new entry, with the puzzle Penpa+ loads from it', async () => {
    const otherLink = await editLinkWithGiven(6)
    const expected = await penpaPuzzleOf(`https://chinstrap45.github.io/penpa-edit/index.html${otherLink.replace('#', '?')}`)
    await submitLink(page, `https://chinstrap45.github.io/penpa-edit/edit.html${otherLink}`)
    await page.waitForEvent('load')
    await waitForDesk(page)
    assert.equal(await page.evaluate(puzzleInPage), expected)
    assert.equal(await page.evaluate(() => pu.mmode), '', 'Edit mode, as Penpa+ opens an edit link')
    await settleTo(async () => (await indexOf(page))?.length, 2)
    const stored = await indexOf(page)
    assert.equal(new Set(stored.map((entry) => entry.id)).size, 2, 'the puzzle open before stays as its own entry')
  })

  it('opens a puzz.link link as a new entry, with the puzzle Penpa+ loads from it', async () => {
    const expected = await penpaPuzzleOf(NURIKABE_IMPORT)
    await submitLink(page, NURIKABE_IMPORT)
    await page.waitForEvent('load')
    await waitForDesk(page)
    assert.equal(await page.evaluate(puzzleInPage), expected)
    await settleTo(async () => (await indexOf(page))?.length, 2)
    const stored = await indexOf(page)
    assert.equal(new Set(stored.map((entry) => entry.id)).size, 2, 'the puzzle open before stays as its own entry')
  })

  const UNREADABLE = {
    nothing: '',
    'text that is no link': 'not a link at all',
    'a Penpa+ link with damaged data': 'https://chinstrap45.github.io/penpa-edit/edit.html#m=edit&p=notvaliddata',
    'a puzz.link link it cannot import': 'https://puzz.link/p?starbattle/10/10/'
  }
  for (const [name, text] of Object.entries(UNREADABLE)) {
    it(`shows a message and keeps the open puzzle: ${name}`, async () => {
      const before = await page.evaluate(puzzleInPage)
      await submitLink(page, text)
      await settleTo(() => problem(page).isVisible(), true, 'the message shows')
      assert.equal(await page.evaluate(puzzleInPage), before)
      assert.equal((await indexOf(page)).length, 1, 'no entry was added')
      assert.deepEqual(opened.errors, [])
    })
  }

  it('turns a solve link away, since it holds no puzzle to edit', async () => {
    const solveLink = 'https://chinstrap45.github.io/penpa-edit/solve.html' + await page.evaluate(() => pu.maketext_solve().slice(pu.maketext_solve().indexOf('#')))
    const before = await page.evaluate(puzzleInPage)
    await submitLink(page, solveLink)
    await settleTo(() => problem(page).isVisible(), true, 'the message shows')
    assert.match(await problem(page).textContent(), /solve link/)
    assert.equal(await page.evaluate(puzzleInPage), before)
  })
})
