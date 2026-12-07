// The Setter page's Share dialog (#725, spec #723): the fields the links carry, and the five links it copies, each opened on `index.html`
// and `solve.html` to see it is the puzzle that was set. Driven by clicks; the answer check is ticked in the page, since its own setup is a later slice.
import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { barButton, linkFromNewBoard, openPenpa, openSolvePage, setTool, useBrowser, waitForDesk, DESK_SIZE } from './page.mjs'
import { clickCell } from './replay.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()

const GIVEN_CELL = 0
const ANSWER_CELL = 1
const TITLE = 'Shared, with a comma & more'
const AUTHOR = 'Chris N'
const SOURCE = 'https://example.test/?id=1&x=2'
const RULES = 'Place digits, one per cell.\nNo repeats.'
const MESSAGE = 'Well done, you finished it & more'
const LINKS = ['edit', 'solve', 'clone', 'contest', 'replay']

function newBoardInPage () {
  document.getElementById('nb_size1').value = 4
  document.getElementById('nb_size2').value = 4
  create_newboard()
  const url = pu.maketext()
  return url.slice(url.indexOf('#'))
}

// A given in the Problem layer, its answer in the Solution layer, and the number answer check ticked.
function setPuzzleInPage ({ given, answer }) {
  const type = (index, digit) => {
    pu.mode_set('number')
    pu.cursol = pu.centerlist[index]
    pu.selection = [pu.cursol]
    pu.key_number(digit)
  }
  pu.mode_qa('pu_q')
  type(given, '1')
  pu.mode_qa('pu_a')
  type(answer, '2')
  pu.mode_qa('pu_q')
  pu.redraw()
  document.getElementById('sol_number').checked = true
}

const hashOf = (link) => link.slice(link.indexOf('#'))
// The dialog's rows are the host's children, outside the inner dialog that holds the role.
const shareDialog = (page) => page.locator('wa-dialog.ui-share')
const copyButton = (page, name) => shareDialog(page).getByRole('button', { name: `Copy ${name} link` })

async function fillShare (page) {
  const dialog = shareDialog(page)
  await dialog.locator('wa-input[label="Title"] input').fill(TITLE)
  await dialog.locator('wa-input[label="Author"] input').fill(AUTHOR)
  await dialog.locator('wa-input[label="Source"] input').fill(SOURCE)
  await dialog.getByLabel('Rules', { exact: true }).fill(RULES)
  await dialog.getByLabel('Message when solved').fill(MESSAGE)
}

const readClipboard = (page) => page.evaluate(() => navigator.clipboard.readText())

describe('the Setter page\'s Share dialog', () => {
  let opened
  let page
  beforeEach(async () => {
    const link = await linkFromNewBoard(browser(), newBoardInPage)
    opened = await openPenpa(browser(), link, { edit: true, contextOptions: DESK_SIZE })
    page = opened.page
    await waitForDesk(page)
    await opened.context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.evaluate(setPuzzleInPage, { given: GIVEN_CELL, answer: ANSWER_CELL })
    await barButton(page, 'Share').click()
    await shareDialog(page).locator('wa-input[label="Title"] input').waitFor()
    await fillShare(page)
  })
  afterEach(async () => { await opened?.context.close() })

  const copied = async (name) => {
    await copyButton(page, name).click()
    await settleTo(() => readClipboard(page).then((text) => text !== ''), true, `the ${name} link reached the clipboard`)
    const text = await readClipboard(page)
    await page.evaluate(() => navigator.clipboard.writeText(''))
    return text
  }

  it('copies five links, each opening on index.html as the same puzzle, the edit and clone links in Edit mode and the rest in Solve mode', async () => {
    const original = await page.evaluate(() => ({ given: pu.pu_q.number, answer: pu.pu_a.number, gridtype: pu.gridtype }))
    for (const name of LINKS) {
      const link = await copied(name)
      const penpa = await openPenpa(browser(), hashOf(link))
      try {
        const shown = await penpa.page.evaluate(() => ({ given: pu.pu_q.number, gridtype: pu.gridtype, solveMode: pu.mmode === 'solve' }))
        assert.deepEqual(shown, { given: original.given, gridtype: original.gridtype, solveMode: name !== 'edit' && name !== 'clone' }, name)
      } finally {
        await penpa.context.close()
      }
    }
    assert.deepEqual(Object.keys(original.answer), [String(await page.evaluate(() => pu.centerlist[1]))], 'the Solution layer holds the answer')
  })

  it('names edit.html in the edit and clone links and solve.html in the others, on a served page', async () => {
    const link = await linkFromNewBoard(browser(), newBoardInPage)
    const served = await openPenpa(browser(), link, { edit: true, served: true, contextOptions: DESK_SIZE })
    try {
      await waitForDesk(served.page)
      const addresses = await served.page.evaluate(() => Object.fromEntries(Object.entries(engine.getLinks()).map(([name, url]) => [name, url.slice(0, url.indexOf('#'))])))
      assert.deepEqual(addresses, {
        edit: 'https://penpa.test/edit.html',
        solve: 'https://penpa.test/solve.html',
        clone: 'https://penpa.test/edit.html',
        contest: 'https://penpa.test/solve.html',
        replay: 'https://penpa.test/solve.html'
      })
    } finally {
      await served.context.close()
    }
  })

  it('writes the edit link with the answer layer and the fields, which return on the Setter page', async () => {
    const link = await copied('edit')
    const again = await openPenpa(browser(), hashOf(link), { edit: true, contextOptions: DESK_SIZE })
    try {
      await waitForDesk(again.page)
      assert.deepEqual(await again.page.evaluate(() => ({ info: engine.getShareInfo(), answers: Object.keys(pu.pu_a.number).length, edit: pu.mmode !== 'solve' })),
        { info: { title: TITLE, author: AUTHOR, source: SOURCE, rules: RULES, genres: [], message: MESSAGE }, answers: 1, edit: true })
    } finally {
      await again.context.close()
    }
  })

  it('shows the title, author, source and rules on the solve page opened from the solve link', async () => {
    const link = await copied('solve')
    const solve = await openSolvePage(browser(), hashOf(link))
    try {
      assert.deepEqual(await solve.page.evaluate(() => engine.getInfo()), { title: TITLE, author: AUTHOR, rules: RULES })
      assert.equal(await solve.page.evaluate(() => document.getElementById('saveinfosource').value), SOURCE)
    } finally {
      await solve.context.close()
    }
  })

  it('shows the custom answer message to a solver who finishes', async () => {
    const link = await copied('solve')
    const solve = await openSolvePage(browser(), hashOf(link))
    try {
      await setTool(solve.page, { mode: 'number', submode: '1' })
      await clickCell(solve.page, ANSWER_CELL)
      await solve.page.keyboard.press('2')
      await solve.page.getByRole('dialog', { name: 'Puzzle solved' }).waitFor()
      assert.equal(await solve.page.locator('.ui-solved-message').textContent(), MESSAGE)
    } finally {
      await solve.context.close()
    }
  })

  it('writes the genre picked, which the links carry', async () => {
    const dialog = shareDialog(page)
    await dialog.locator('wa-select[label="Genre"]').click()
    await page.locator('wa-option[value="classic"]').click()
    await page.keyboard.press('Escape')
    await settleTo(() => page.evaluate(() => engine.getShareInfo().genres), ['classic'])
    const link = await copied('edit')
    const again = await openPenpa(browser(), hashOf(link), { edit: true, contextOptions: DESK_SIZE })
    try {
      await waitForDesk(again.page)
      assert.deepEqual(await again.page.evaluate(() => engine.getShareInfo().genres), ['classic'])
    } finally {
      await again.context.close()
    }
  })

  it('opens the solve link, with the answer check as set, on solve.html in a new tab with Test solve', async () => {
    const tab = opened.context.waitForEvent('page')
    await shareDialog(page).getByRole('button', { name: 'Test solve' }).click()
    const solve = await tab
    await solve.waitForFunction(() => typeof pu !== 'undefined')
    assert.equal(new URL(solve.url()).pathname.split('/').pop(), 'solve.html')
    await waitForDesk(solve)
    assert.deepEqual(await solve.evaluate(() => ({ check: engine.hasAnswerCheck(), solveMode: pu.mmode === 'solve', title: engine.getInfo().title })),
      { check: true, solveMode: true, title: TITLE })
  })

  it('keeps the title in Saved puzzles without another change to the board', async () => {
    await settleTo(() => page.evaluate(() => engine.savedPuzzles.list().map((entry) => entry.title)), [TITLE])
  })

  it('shows no Penpa+ dialog while the links are copied', async () => {
    for (const name of LINKS) {
      await copied(name)
    }
    assert.deepEqual(await page.evaluate(() => ({
      penpaDialog: engine.getState().penpaDialogOpen,
      modals: [...document.querySelectorAll('.modal, .swal2-container')].filter((node) => node.checkVisibility()).length
    })), { penpaDialog: false, modals: 0 })
  })

  it('says so when the clipboard is not allowed', async () => {
    await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('blocked')) })
    await copyButton(page, 'edit').click()
    await settleTo(() => shareDialog(page).getByRole('alert').textContent(), 'Could not copy the edit link: blocked')
  })
})
