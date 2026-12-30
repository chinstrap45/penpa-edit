import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { answerLeaving, openPenpa, useBrowser, waitForDesk, withPage, DESK_SIZE, waInput, footerButton, chooseSetterItem } from './page.mjs'
import { modeInPage, puzzleInPage, solveHashInPage } from './edit-load.mjs'
import { settleTo } from './settle.mjs'
import { editLinkOfNewBoard, NO_M_LINK, savedIndexOf as indexOf, shadingInPage } from './setter-page.mjs'
import { NURIKABE_IMPORT } from './boards.mjs'

const browser = useBrowser()

const editLinkWithGiven = (size) => editLinkOfNewBoard(browser(), { columns: size, given: '7' })

const penpaPuzzleOf = (link) => withPage(browser(), '', async (page) => {
  await page.evaluate((l) => import_url(l), link)
  return page.evaluate(puzzleInPage)
})

const dialog = (page) => page.locator('wa-dialog.ui-load')
const problem = (page) => dialog(page).getByRole('alert')

async function submitLink (page, text) {
  await chooseSetterItem(page, 'Load')
  await waInput(dialog(page), 'Link').fill(text)
  await footerButton(dialog(page), 'Load').click()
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

  it('asks for an edit link or a puzz.link link in the box', async () => {
    await chooseSetterItem(page, 'Load')
    assert.equal(await dialog(page).locator('wa-input').getAttribute('placeholder'), 'An edit link or a puzz.link link')
  })

  it('opens a Penpa+ edit link as a new entry, with the puzzle Penpa+ loads from it', async () => {
    const otherLink = await editLinkWithGiven(6)
    const expected = await penpaPuzzleOf(`https://chinstrap45.github.io/penpa-edit/index.html${otherLink.replace('#', '?')}`)
    await submitLink(page, `https://chinstrap45.github.io/penpa-edit/edit.html${otherLink}`)
    await page.waitForEvent('load')
    await waitForDesk(page)
    assert.equal(await page.evaluate(puzzleInPage), expected)
    assert.equal(await page.evaluate(modeInPage), '', 'Edit mode, as Penpa+ opens an edit link')
    await settleTo(async () => (await indexOf(page))?.length, 2)
    const stored = await indexOf(page)
    assert.equal(new Set(stored.map((entry) => entry.id)).size, 2, 'the puzzle open before stays as its own entry')
  })

  it('keeps the address of the open puzzle when the setter stays at the browser\'s leave prompt', async () => {
    const otherLink = await editLinkWithGiven(6)
    const asked = answerLeaving(page, { leave: false })
    await page.evaluate(() => { UserSettings.reload_button = 1 })
    const address = page.url()
    await submitLink(page, `https://chinstrap45.github.io/penpa-edit/edit.html${otherLink}`)
    await settleTo(() => asked, ['beforeunload'], 'the browser asked')
    assert.equal(page.url(), address)
  })

  // Penpa+ opens a link with no `m` in Edit mode (loadver1 in general.js), but its Load URL cannot read one, so the board is checked against the link's.
  it('opens a Penpa+ link with no m as a new entry, in Edit mode', async () => {
    await submitLink(page, `https://chinstrap45.github.io/penpa-edit/edit.html${NO_M_LINK}`)
    await page.waitForEvent('load')
    await waitForDesk(page)
    assert.deepEqual(await page.evaluate(shadingInPage), { nx: 5, ny: 5, shaded: 1 })
    assert.equal(await page.evaluate(modeInPage), '', 'Edit mode, as Penpa+ opens it')
    await settleTo(async () => (await indexOf(page))?.length, 2)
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

  // The cell size is part of a link, so one taken from the window would make the same puzz.link link share differently.
  it('loads a puzz.link link at the same cell size in any window', async (t) => {
    const linkAt = async (viewport) => {
      const sized = await openPenpa(browser(), '', { edit: true, contextOptions: { viewport } })
      t.after(() => sized.context.close())
      await waitForDesk(sized.page)
      await submitLink(sized.page, NURIKABE_IMPORT)
      await sized.page.waitForEvent('load')
      await waitForDesk(sized.page)
      return sized.page.evaluate(() => engine.getLinks().solve.replace(/^[^#]*/, ''))
    }
    assert.equal(await linkAt({ width: 1920, height: 1200 }), await linkAt({ width: 1100, height: 700 }))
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

  it('asks for the whole link when the text is no link', async () => {
    await submitLink(page, 'not a link at all')
    await settleTo(async () => (await problem(page).textContent()).trim(), 'That is not a puzzle link. Paste the whole link, from https:// to the end.')
  })

  it('shows a failed puzz.link import as the sentence alone, with no exception text', async () => {
    await submitLink(page, 'https://puzz.link/p?nonsense/zzz')
    await settleTo(() => problem(page).isVisible(), true, 'the message shows')
    assert.equal(await problem(page).innerText(), 'This puzz.link link could not be imported. It may be incomplete or damaged. The board is unchanged.')
  })

  // The load is stubbed, with no reload: it never settles for a null `result`, and resolves any other.
  async function stubbedLoad (result) {
    await chooseSetterItem(page, 'Load')
    const box = waInput(dialog(page), 'Link')
    await box.fill(NURIKABE_IMPORT)
    await page.evaluate((result) => {
      window.loads = 0
      engine.loadLink = () => {
        window.loads++
        return result === null ? new Promise(() => {}) : Promise.resolve(result)
      }
    }, result)
    // Enter submits from a timeout, so a press is waited out.
    const pressEnter = async () => {
      await box.press('Enter')
      await page.evaluate(() => new Promise((resolve) => setTimeout(resolve)))
    }
    return { ran: () => page.evaluate(() => window.loads), pressEnter, click: () => footerButton(dialog(page), 'Load').click() }
  }

  it('runs the load once when Load is clicked and Enter pressed while it is running', async () => {
    const { ran, pressEnter, click } = await stubbedLoad(null)
    await click()
    await pressEnter()
    assert.equal(await ran(), 1)
  })

  it('runs the load once when Enter is pressed again while it is running', async () => {
    const { ran, pressEnter } = await stubbedLoad(null)
    await pressEnter()
    await pressEnter()
    assert.equal(await ran(), 1)
  })

  it('does not run the load again once it has succeeded, while the page is about to reload', async () => {
    const { ran, pressEnter } = await stubbedLoad({ loaded: true })
    await pressEnter()
    await pressEnter()
    assert.equal(await ran(), 1)
  })

  it('runs the load again after a refusal', async () => {
    const { ran, pressEnter } = await stubbedLoad({ loaded: false, message: 'No.' })
    await pressEnter()
    await pressEnter()
    assert.equal(await ran(), 2)
  })

  // A solve's Clone says m=edit, but Penpa+ opens it as a solve (`l=solvedup`).
  for (const [name, link] of [['a solve link', async () => await page.evaluate(solveHashInPage)], ['a solve\'s Clone', async () => `${openLink}&l=solvedup`]]) {
    it(`turns ${name} away, since it holds no puzzle to edit`, async () => {
      const text = 'https://chinstrap45.github.io/penpa-edit/solve.html' + await link()
      const before = await page.evaluate(puzzleInPage)
      await submitLink(page, text)
      await settleTo(() => problem(page).isVisible(), true, 'the message shows')
      assert.match(await problem(page).textContent(), /solve link/)
      assert.equal(await page.evaluate(puzzleInPage), before)
      assert.equal((await indexOf(page)).length, 1, 'no entry was added')
    })
  }
})
