import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { DESK_SIZE, linkFromNewBoard, openPenpa, useBrowser, waitForDesk } from './page.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const LINK_MAKERS = ['maketext', 'maketext_duplicate', 'maketext_solve', 'maketext_compsolve', 'maketext_solve_solution', 'maketext_replay']

function makeLinkInPage (maker) {
  const stacks = [pu.pu_a.command_replay, pu.pu_a_col.command_replay]
  for (const stack of stacks) {
    stack.push(['surface', 1, 1, 'pu_a', 0, 0])
    stack.push(['surface', 2, 1, 'pu_a', 0, 0])
  }
  const before = JSON.stringify(stacks.map((s) => s.__a))
  pu[maker]()
  return { before, after: JSON.stringify(stacks.map((s) => s.__a)) }
}

function replayLeftOutOfLinkInPage () {
  const stacks = [pu.pu_a.command_replay, pu.pu_a_col.command_replay]
  const linkWithoutReplay = pu.maketext()
  for (const stack of stacks) stack.push(['surface', 1, 1, 'pu_a', 0, 0])
  const link = pu.maketext()
  for (const stack of stacks) stack.__a = []
  return link === linkWithoutReplay
}

describe('making a link', () => {
  let opened
  before(async () => { opened = await openPenpa(browser()) })
  after(async () => { await opened?.context.close() })

  for (const maker of LINK_MAKERS) {
    it(`${maker} leaves both answer replay stacks as they were`, async () => {
      const r = await opened.page.evaluate(makeLinkInPage, maker)
      assert.equal(r.after, r.before)
    })
  }

  it('an edit link keeps the answer replay out of the link', async () => {
    assert.equal(await opened.page.evaluate(replayLeftOutOfLinkInPage), true)
  })
})

function editLinkWithGivenInPage () {
  create_newboard()
  pu.pu_q.number[pu.centerlist[0]] = [7, 1, '1']
  const url = pu.maketext()
  return url.slice(url.indexOf('#'))
}

describe('an edit link opened on solve.html', () => {
  it('opens on edit.html with its puzzle, in Edit mode', async (t) => {
    const link = await linkFromNewBoard(browser(), editLinkWithGivenInPage)
    const { context, page } = await openPenpa(browser(), link, { solve: true, contextOptions: DESK_SIZE })
    t.after(() => context.close())
    await settleTo(() => new URL(page.url()).pathname.split('/').pop(), 'edit.html')
    await waitForDesk(page)
    assert.deepEqual(await page.evaluate(() => Object.values(pu.pu_q.number)), [[7, 1, '1']])
    assert.notEqual(await page.evaluate(() => pu.mmode), 'solve')
  })
})

// Stores a board with a second given where boot() looks for the solve progress of the open edit link (PenpaProgress.tryLoad).
async function storeProgressForLinkInPage () {
  pu.pu_q.number[pu.centerlist[1]] = [3, 1, '1']
  await localforage.setItem(PenpaProgress.getHash(pu.url), pu.maketext_duplicate())
}

describe('an edit link with solve progress saved under it', () => {
  it('opens on edit.html as the link\'s own puzzle', async (t) => {
    const link = await linkFromNewBoard(browser(), editLinkWithGivenInPage)
    const { context, page } = await openPenpa(browser(), link, { served: true, contextOptions: DESK_SIZE })
    t.after(() => context.close())
    await page.waitForFunction(() => pu.url)
    await page.evaluate(storeProgressForLinkInPage)
    await page.goto(new URL(`/edit.html${link}`, page.url()).href)
    await waitForDesk(page)
    assert.deepEqual(await page.evaluate(() => Object.values(pu.pu_q.number)), [[7, 1, '1']])
  })
})
