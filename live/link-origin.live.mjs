// The link's origin, `o=<row>,<col>` (#828): every link the fork writes for a puzzle with a Row 1, column 1 carries it, and a page
// opening such a link numbers the board from it until the viewer picks their own.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { boardLinkOf } from './board-coordinates.mjs'
import { barButton, COORDINATE_KEYS, DESK_SIZE, labelsInPage, openPenpa, openSolvePage, PENPA_MARK, PENPA_ORIGIN, useBrowser, waitForDesk } from './page.mjs'
import { settleTo } from './settle.mjs'
import { editLinkOfNewBoard, hashOf } from './setter-page.mjs'

const browser = useBrowser()

const boardInPage = () => JSON.parse(JSON.stringify([pu.gridtype, pu.nx, pu.ny, pu.space, pu.centerlist, pu.pu_q.number, pu.mmode]))

const SIDE = 7
const ON = { [COORDINATE_KEYS.coordinates]: '1', [COORDINATE_KEYS.marker]: '1' }
// The cell at row 2, column 3 (from 0) is label 1, so the columns count from -2 and the rows from -1.
const PICK = { row: 2, col: 3 }
const O = '&o=2,3'
const LABELS = { columns: ['-2', '-1', '0', '1', '2', '3', '4'], rows: ['-1', '0', '1', '2', '3', '4', '5'] }
const DEFAULT_LABELS = { columns: ['1', '2', '3', '4', '5', '6', '7'], rows: ['1', '2', '3', '4', '5', '6', '7'] }
const PICK_KEY_PREFIX = 'chinstrap-solve-coordinates-pick-v1-'

const labelsOf = async (page) => {
  const labels = (await page.evaluate(labelsInPage)).filter((l) => l.side === 'start')
  return { columns: labels.filter((l) => l.axis === 'column').map((l) => l.text), rows: labels.filter((l) => l.axis === 'row').map((l) => l.text) }
}
const pickKeys = (page) => page.evaluate((prefix) => Object.keys(localStorage).filter((key) => key.startsWith(prefix)), PICK_KEY_PREFIX)
const solveLink = () => boardLinkOf(browser(), { columns: SIDE, rows: SIDE })

async function open (t, link) {
  const opened = await openSolvePage(browser(), link, { served: true, look: 'new', storage: ON })
  t.after(() => opened.context.close())
  return opened
}

const openMenu = (page) => page.getByRole('button', { name: 'Board coordinates options', exact: true }).click()

async function pickCell (page, { row, col }) {
  await openMenu(page)
  await page.getByRole('button', { name: 'Pick', exact: true }).click()
  const at = await page.evaluate(({ row, col }) => {
    const axes = engine.getGridAxes()
    return { x: axes.columns[col], y: axes.rows[row] }
  }, { row, col })
  await page.mouse.click(at.x, at.y)
  await settleTo(() => pickKeys(page).then((keys) => keys.length), 1, 'the pick is saved')
}

async function copied (page, button) {
  await page.evaluate(() => navigator.clipboard.writeText(''))
  await button.click()
  await settleTo(() => page.evaluate(() => navigator.clipboard.readText()).then((text) => text !== ''), true, 'the clipboard is written')
  return page.evaluate(() => navigator.clipboard.readText())
}

// A replay link's `q` and `r` differ on every encoding.
const steady = (link) => link.replace(/&[qr]=[^&]*/g, '')

async function copiedReplay ({ context, page }) {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  return copied(page, barButton(page, 'Copy replay link'))
}

describe('a solve link with `o`', () => {
  it('numbers the board from it, saves no pick, and the replay link carries it on', async (t) => {
    const opened = await open(t, await solveLink() + O)
    await settleTo(() => labelsOf(opened.page), LABELS, 'the labels count from the link\'s origin')
    assert.deepEqual(await pickKeys(opened.page), [])
    const replay = await copiedReplay(opened)
    assert.ok(replay.includes(O), replay)
  })

  it('writes the replay link as it was when there is no origin', async (t) => {
    const opened = await open(t, await solveLink())
    const replay = await copiedReplay(opened)
    assert.equal(steady(replay), steady(await opened.page.evaluate(() => engine.getReplayLink())))
  })

  it('gives way to the viewer\'s own pick, on later opens too, and comes back when that is reset', async (t) => {
    const link = await solveLink() + O
    const { context, page } = await open(t, link)
    const ownLabels = { columns: ['0', '1', '2', '3', '4', '5', '6'], rows: ['0', '1', '2', '3', '4', '5', '6'] }
    await pickCell(page, { row: 1, col: 1 })
    await settleTo(() => labelsOf(page), ownLabels, 'the viewer\'s pick wins')
    const again = await context.newPage()
    await again.goto(page.url())
    await waitForDesk(again)
    await settleTo(() => labelsOf(again), ownLabels, 'the viewer\'s pick wins over the link again')
    await openMenu(again)
    await again.getByRole('button', { name: 'Reset', exact: true }).click()
    await settleTo(() => labelsOf(again), LABELS, 'the link\'s origin is back')
  })

  for (const value of ['garbage', '1', '-1,0', '1.5,2', '1,2,3', '2,7', '7,2']) {
    it(`ignores o=${value}: the default origin, and a replay link without it`, async (t) => {
      const opened = await open(t, `${await solveLink()}&o=${value}`)
      await settleTo(() => labelsOf(opened.page), DEFAULT_LABELS, 'the labels count from the default origin')
      assert.doesNotMatch(await copiedReplay(opened), /&o=/)
    })
  }

  it('is neither applied nor written on a hex grid', async (t) => {
    const link = await boardLinkOf(browser(), { columns: 6, rows: 6, gridtype: 'hex' })
    const plain = await open(t, link)
    await settleTo(() => labelsOf(plain.page).then((l) => l.columns.length > 0 && l.rows.length > 0), true, 'hex labels are drawn')
    const expected = await labelsOf(plain.page)
    const opened = await open(t, `${link}&o=1,1`)
    await settleTo(() => labelsOf(opened.page), expected, 'hex labels are unchanged by o')
    assert.doesNotMatch(await copiedReplay(opened), /&o=/)
  })

  it('opens on the plain Penpa+ page as the same puzzle as without it', async (t) => {
    const link = await solveLink()
    const boardOf = async (data) => {
      const { context, page } = await openPenpa(browser(), `${data}&${PENPA_MARK}`)
      t.after(() => context.close())
      return page.evaluate(boardInPage)
    }
    assert.deepEqual(await boardOf(link + O), await boardOf(link))
  })

  for (const mode of ['solve', 'edit']) {
    it(`keeps it on the forward from index.html to ${mode}.html`, async (t) => {
      const link = mode === 'solve' ? await solveLink() : await editLinkOfNewBoard(browser(), { columns: SIDE })
      const { context, page } = await openPenpa(browser(), '', { served: true, forward: true, contextOptions: DESK_SIZE })
      t.after(() => context.close())
      const visited = []
      page.on('framenavigated', (frame) => visited.push(frame.url()))
      await page.goto(`${PENPA_ORIGIN}/index.html${link}${O}`)
      await settleTo(() => visited.some((url) => url.endsWith(`/${mode}.html${link}${O}`)), true, `forwarded to ${mode}.html with its data`)
      await waitForDesk(page)
    })
  }
})

describe('the Setter page\'s links', () => {
  const LINKS = ['edit', 'solve', 'clone', 'contest', 'replay']

  async function openSetter (t, link) {
    const opened = await openPenpa(browser(), link, { edit: true, served: true, contextOptions: DESK_SIZE })
    t.after(() => opened.context.close())
    await waitForDesk(opened.page)
    await opened.context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await opened.page.evaluate(() => window.boardView.setWanted('coordinates', true))
    return opened
  }

  const shareDialog = (page) => page.locator('wa-dialog.ui-share')
  const copyLinkOf = (page, name) => copied(page, shareDialog(page).getByRole('button', { name: `Copy ${name} link` }))

  // Every link the Share dialog writes, the Discord text and the address Test solve opens, and the engine's own links to compare with.
  async function written ({ context, page }) {
    await barButton(page, 'Share').click()
    const own = await page.evaluate(() => engine.getLinks())
    const links = {}
    for (const name of LINKS) {
      links[name] = await copyLinkOf(page, name)
    }
    const discord = await copied(page, shareDialog(page).getByRole('button', { name: 'Copy for Discord' }))
    const [tab] = await Promise.all([context.waitForEvent('page'), shareDialog(page).getByRole('button', { name: 'Test solve' }).click()])
    await tab.waitForLoadState()
    const testSolve = tab.url()
    await tab.close()
    return { own, links, discord, testSolve }
  }

  it('carry the pick, each as the link without it plus `o`', async (t) => {
    const setter = await openSetter(t, await editLinkOfNewBoard(browser(), { columns: SIDE }))
    await pickCell(setter.page, PICK)
    const { own, links, discord, testSolve } = await written(setter)
    for (const name of LINKS) {
      assert.equal(steady(links[name]), steady(own[name]) + O, name)
    }
    assert.ok(discord.includes(`${own.solve}${O}>)`), discord)
    assert.ok(testSolve.endsWith(O), testSolve)
  })

  it('are unchanged without a pick', async (t) => {
    const setter = await openSetter(t, await editLinkOfNewBoard(browser(), { columns: SIDE }))
    const { own, links, discord, testSolve } = await written(setter)
    for (const name of LINKS) {
      assert.equal(steady(links[name]), steady(own[name]), name)
    }
    assert.equal(discord, `[Untitled puzzle](<${own.solve}>)`)
    assert.equal(hashOf(testSolve), hashOf(own.solve))
  })

  it('open in a fresh browser with the setter\'s labels and no pick saved', async (t) => {
    const setter = await openSetter(t, await editLinkOfNewBoard(browser(), { columns: SIDE }))
    await pickCell(setter.page, PICK)
    await settleTo(() => labelsOf(setter.page), LABELS, 'the setter\'s labels')
    await barButton(setter.page, 'Share').click()
    const solve = await copyLinkOf(setter.page, 'solve')
    const edit = await copyLinkOf(setter.page, 'edit')

    const viewer = await open(t, hashOf(solve))
    await settleTo(() => labelsOf(viewer.page), LABELS, 'the viewer\'s labels')
    assert.deepEqual(await pickKeys(viewer.page), [])

    // The Setter page takes the link out of its address once loaded, and still has the origin.
    const other = await openSetter(t, hashOf(edit))
    await settleTo(() => labelsOf(other.page), LABELS, 'the labels of the edit link')
    assert.deepEqual(await pickKeys(other.page), [])
    await barButton(other.page, 'Share').click()
    assert.match(await copyLinkOf(other.page, 'edit'), new RegExp(`${O}$`), 'the link\'s origin is carried on')
  })
})
