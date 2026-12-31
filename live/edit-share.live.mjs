import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { controlButton, UPSTREAM_SITE, openPenpa, openSolvePage, setTool, sourceInPage, useBrowser, waitForDesk, DESK_SIZE, waInput, allowClipboard, readClipboard } from './page.mjs'
import { clickCell } from './replay.mjs'
import { settleTo } from './settle.mjs'
import { editLinkOfNewBoard, hashOf } from './setter-page.mjs'

const browser = useBrowser()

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
  pu.answer_check.add('sol_number')
}

const puzzleInPage = () => ({
  given: pu.pu_q.number,
  answers: Object.keys(pu.pu_a.number).length,
  gridtype: pu.gridtype,
  solveMode: pu.mmode === 'solve',
  checks: [...pu.answer_check],
  hasSolution: Boolean(pu.solution)
})

const answerCellInPage = (index) => String(pu.centerlist[index])
const answerKeysInPage = () => Object.keys(pu.pu_a.number)

const GIVEN_CELL = 0
const ANSWER_CELL = 1
const TITLE = 'Shared, with a comma & more'
const AUTHOR = 'Chris N'
const SOURCE = 'https://example.test/?id=1&x=2'
const RULES = 'Place digits, one per cell.\nNo repeats.'
const MESSAGE = 'Well done, you finished it & more\nSecond line'
const LINKS = ['edit', 'solve', 'clone', 'contest', 'replay']

// The dialog's rows are the host's children, outside the inner dialog that holds the role.
const shareDialog = (page) => page.locator('wa-dialog.ui-share')
const copyButton = (page, name) => shareDialog(page).getByRole('button', { name: `Copy ${name} link` })
const otherLinks = (page) => shareDialog(page).locator('details.ui-share-other')
const rulesCard = (page) => page.locator('.ui-card-rules')
const addRules = (page) => rulesCard(page).getByRole('button', { name: 'Add a title and rules' })
// The three kinds folded under "Other links".
const FOLDED = ['clone', 'contest', 'replay']

async function fillShare (page) {
  const dialog = shareDialog(page)
  await waInput(dialog, 'Title').fill(TITLE)
  await waInput(dialog, 'Author').fill(AUTHOR)
  await waInput(dialog, 'Source').fill(SOURCE)
  await dialog.getByLabel('Rules', { exact: true }).fill(RULES)
  await dialog.getByLabel('Message when solved').fill(MESSAGE)
}

describe('the Setter page\'s Rules card', () => {
  let opened
  let page
  beforeEach(async () => {
    const link = await editLinkOfNewBoard(browser(), { columns: 4 })
    opened = await openPenpa(browser(), link, { edit: true, contextOptions: DESK_SIZE })
    page = opened.page
    await waitForDesk(page)
  })
  afterEach(async () => { await opened?.context.close() })

  const isOnTitle = () => page.evaluate(() => document.activeElement.label)
  const close = async () => {
    await page.keyboard.press('Escape')
    await shareDialog(page).getByRole('dialog').waitFor({ state: 'hidden' })
  }

  it('with no rules offers to add them, and opens Share at its details with Title focused', async () => {
    await page.setViewportSize({ width: 1366, height: 768 })
    assert.equal(await rulesCard(page).locator('.ui-fold').isVisible(), false)
    await addRules(page).click()
    await settleTo(isOnTitle, 'Title')
    await settleTo(() => shareDialog(page).evaluate((node) => {
      const body = node.shadowRoot.querySelector('[part~="body"]').getBoundingClientRect()
      return Math.abs(node.querySelector('.ui-share-details').getBoundingClientRect().top - body.top) < 30
    }), true, 'the details are at the top of the dialog')
  })

  it('shows the rules and title as written, which open Share again by click and by Enter, but not by a link in them', async () => {
    await addRules(page).click()
    await waInput(shareDialog(page), 'Title').fill(TITLE)
    await shareDialog(page).getByLabel('Rules', { exact: true }).fill('Place digits.\nSee https://example.test/how')
    await waInput(shareDialog(page), 'Author').fill(AUTHOR)
    await close()
    await settleTo(() => rulesCard(page).locator('.ui-rules-line').allTextContents(), ['Place digits.', 'See https://example.test/how'])
    assert.equal(await rulesCard(page).getByRole('heading', { level: 1 }).textContent(), TITLE)
    assert.equal(await rulesCard(page).locator('.ui-fold').isVisible(), true)
    await rulesCard(page).locator('.ui-rules-line', { hasText: 'Place digits.' }).click()
    await settleTo(isOnTitle, 'Title')
    await close()
    await rulesCard(page).locator('.ui-rules-edit').press('Enter')
    await settleTo(isOnTitle, 'Title')
    await close()
    const popup = page.waitForEvent('popup')
    await rulesCard(page).getByRole('link').click()
    await (await popup).close()
    assert.equal(await shareDialog(page).getByRole('dialog').isVisible(), false)
  })
})

describe('the Setter page\'s Share dialog', () => {
  let opened
  let page
  beforeEach(async () => {
    const link = await editLinkOfNewBoard(browser(), { columns: 4 })
    opened = await openPenpa(browser(), link, { edit: true, contextOptions: DESK_SIZE })
    page = opened.page
    await waitForDesk(page)
    await allowClipboard(opened.context)
    await page.evaluate(setPuzzleInPage, { given: GIVEN_CELL, answer: ANSWER_CELL })
    await controlButton(page, 'Share').click()
    await waInput(shareDialog(page), 'Title').waitFor()
    await fillShare(page)
  })
  afterEach(async () => { await opened?.context.close() })

  const copied = async (name, button = copyButton(page, name)) => {
    if (FOLDED.includes(name) && !await otherLinks(page).evaluate((node) => node.open)) {
      await otherLinks(page).locator('summary').click()
    }
    await button.click()
    await settleTo(() => readClipboard(page).then((text) => text !== ''), true, `the ${name} link reached the clipboard`)
    const text = await readClipboard(page)
    await page.evaluate(() => navigator.clipboard.writeText(''))
    return text
  }

  it('copies five links, each opening on the engine page as the same puzzle, the edit and clone links in Edit mode and the rest in Solve mode, the solve link with the answer check', async () => {
    const original = await page.evaluate(puzzleInPage)
    for (const name of LINKS) {
      const link = await copied(name)
      const penpa = await openPenpa(browser(), hashOf(link))
      try {
        const shown = await penpa.page.evaluate(puzzleInPage)
        assert.deepEqual({ given: shown.given, gridtype: shown.gridtype, solveMode: shown.solveMode },
          { given: original.given, gridtype: original.gridtype, solveMode: name !== 'edit' && name !== 'clone' }, name)
        if (name === 'solve') {
          assert.deepEqual({ checks: shown.checks, hasSolution: shown.hasSolution }, { checks: original.checks, hasSolution: true }, 'the solve link carries the answer check')
        }
      } finally {
        await penpa.context.close()
      }
    }
    assert.deepEqual(await page.evaluate(answerKeysInPage), [await page.evaluate(answerCellInPage, ANSWER_CELL)], 'the Solution layer holds the answer')
  })

  it('names edit.html in the edit and clone links, solve.html in the solve and contest links and upstream\'s site in the replay link, on a served page', async () => {
    const link = await editLinkOfNewBoard(browser(), { columns: 4 })
    const served = await openPenpa(browser(), link, { edit: true, served: true, contextOptions: DESK_SIZE })
    try {
      await waitForDesk(served.page)
      const addresses = await served.page.evaluate(() => Object.fromEntries(Object.entries(engine.getLinks()).map(([name, url]) => [name, url.slice(0, url.indexOf('#'))])))
      assert.deepEqual(addresses, {
        edit: 'https://penpa.test/edit.html',
        solve: 'https://penpa.test/solve.html',
        clone: 'https://penpa.test/edit.html',
        contest: 'https://penpa.test/solve.html',
        replay: UPSTREAM_SITE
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
      assert.deepEqual(await again.page.evaluate(() => engine.getShareInfo()),
        { title: TITLE, author: AUTHOR, source: SOURCE, rules: RULES, genres: [], message: MESSAGE })
      await controlButton(again.page, 'Share').click()
      assert.equal(await shareDialog(again.page).getByLabel('Message when solved').inputValue(), MESSAGE)
      const shown = await again.page.evaluate(puzzleInPage)
      assert.deepEqual({ answers: shown.answers, solveMode: shown.solveMode }, { answers: 1, solveMode: false })
    } finally {
      await again.context.close()
    }
  })

  it('shows the title, author, source and rules on the solve page opened from the solve link', async () => {
    const link = await copied('solve')
    const solve = await openSolvePage(browser(), hashOf(link))
    try {
      assert.deepEqual(await solve.page.evaluate(() => engine.getInfo()), { title: TITLE, author: AUTHOR, rules: RULES })
      assert.equal(await solve.page.evaluate(sourceInPage), SOURCE)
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
      assert.equal(await solve.page.locator('.ui-solved-message').innerText(), MESSAGE)
    } finally {
      await solve.context.close()
    }
  })

  it('opens on the three main copy buttons without scrolling on a 1366x768 window, the solve links first and filled, the first focused', async () => {
    await page.setViewportSize({ width: 1366, height: 768 })
    const dialog = shareDialog(page)
    // `fillShare` left the dialog scrolled to its last field.
    await page.keyboard.press('Escape')
    await dialog.getByRole('dialog').waitFor({ state: 'hidden' })
    await controlButton(page, 'Share').click()
    const buttons = dialog.locator('.ui-share-links wa-button')
    assert.deepEqual(await buttons.allTextContents(), ['Copy solve link', 'Copy for Discord', 'Copy edit link', 'Copy clone link', 'Copy contest link', 'Copy replay link'])
    assert.deepEqual(await buttons.evaluateAll((all) => all.map((node) => node.getAttribute('variant'))), ['brand', 'brand', 'neutral', 'neutral', 'neutral', 'neutral'])
    assert.deepEqual(await buttons.evaluateAll((all) => all.map((node) => node.checkVisibility())), [true, true, true, false, false, false])
    await settleTo(() => dialog.evaluate((node) => {
      const scroller = node.shadowRoot.querySelector('[part~="body"]')
      const body = scroller.getBoundingClientRect()
      const cut = [...node.querySelectorAll('.ui-share-links wa-button')].filter((button) => button.checkVisibility()).filter((button) => {
        const box = button.getBoundingClientRect()
        return box.top < body.top || box.bottom > Math.min(body.bottom, window.innerHeight)
      }).map((button) => button.textContent)
      return { scrolled: scroller.scrollTop, cut, focused: document.activeElement.textContent }
    }), { scrolled: 0, cut: [], focused: 'Copy solve link' })
  })

  it('folds the other links under a closed "Other links", each saying who it is for, and closes it again on the next opening', async () => {
    const dialog = shareDialog(page)
    await dialog.locator('summary', { hasText: 'Other links' }).click()
    assert.deepEqual(await otherLinks(page).locator('.ui-share-hint').allTextContents(), [
      'For another setter. Opens a copy to edit.',
      'For contests: solvers get no undo and no Move tool.',
      'For showing a solve. Plays the Solution layer back on Penpa+.'
    ])
    await page.keyboard.press('Escape')
    await dialog.getByRole('dialog').waitFor({ state: 'hidden' })
    await controlButton(page, 'Share').click()
    await waInput(dialog, 'Title').waitFor()
    assert.equal(await otherLinks(page).evaluate((node) => node.open), false)
  })

  it('says what a sudoku genre does, with "None" in the empty Genre box', async () => {
    const genre = shareDialog(page).locator('wa-select[label="Genre"]')
    assert.deepEqual(await genre.evaluate((node) => [node.getAttribute('placeholder'), node.getAttribute('hint')]),
      ['None', 'A sudoku genre marks clashing digits for the solver.'])
  })

  it('opens a contest link on a solve page with no undo, redo or Try, and no Move tool', async () => {
    const link = await copied('contest')
    const solve = await openSolvePage(browser(), hashOf(link))
    try {
      await setTool(solve.page, { mode: 'number', submode: '1' })
      await clickCell(solve.page, ANSWER_CELL)
      await solve.page.keyboard.press('2')
      const typed = () => solve.page.evaluate(() => Object.keys(pu.pu_a.number).length)
      await settleTo(typed, 1)
      for (const name of ['Undo', 'Redo']) {
        assert.equal(await controlButton(solve.page, name).evaluate((node) => node.hasAttribute('disabled')), true, `${name} is off`)
      }
      assert.equal(await solve.page.locator('.ui-try').evaluate((node) => node.hasAttribute('disabled')), true, 'Try is off')
      await solve.page.keyboard.press('Control+z')
      assert.equal(await solve.page.evaluate(() => engine.undo()), false)
      // With something to redo, which no undo here can make: the link alone keeps Redo off.
      assert.equal(await solve.page.evaluate(() => {
        const { command_undo: done, command_redo: undone } = pu[pu.mode.qa]
        undone.push(done.__a.at(-1))
        return engine.getState().canRedo || engine.redo()
      }), false)
      assert.equal(await typed(), 1)
      assert.equal(await solve.page.evaluate(() => engine.listTools().some(({ mode }) => mode === 'move')), false)
    } finally {
      await solve.context.close()
    }
  })

  it('puts the details under their heading after the links, Title and Author side by side', async () => {
    const dialog = shareDialog(page)
    await dialog.getByRole('heading', { name: 'Details' }).waitFor({ timeout: 5000 })
    // Read in one go, so the dialog cannot move between the reads.
    await settleTo(() => dialog.evaluate((node) => {
      const box = (selector) => node.querySelector(selector).getBoundingClientRect()
      const [title, author, links] = ['wa-input[label="Title"]', 'wa-input[label="Author"]', '.ui-share-links'].map(box)
      return { authorBelowTitle: author.top - title.top, titleLeftOfAuthor: title.left < author.left, linksAboveTitle: links.bottom < title.top }
    }), { authorBelowTitle: 0, titleLeftOfAuthor: true, linksAboveTitle: true })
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

  const testSolve = (setter) => shareDialog(setter).getByRole('button', { name: 'Test solve' }).click()
  const testSolveInNewTab = async (setter = page) => {
    const tab = opened.context.waitForEvent('page')
    await testSolve(setter)
    const solve = await tab
    await waitForDesk(solve)
    return solve
  }
  const solveTitle = async (solve) => (await solve.evaluate(() => engine.getInfo())).title
  const testSolveTabs = () => opened.context.pages().filter((tab) => new URL(tab.url()).pathname.endsWith('/solve.html'))

  it('opens the solve link, with the answer check as set, on solve.html in a new tab with Test solve', async () => {
    const solve = await testSolveInNewTab()
    assert.equal(new URL(solve.url()).pathname.split('/').pop(), 'solve.html')
    assert.deepEqual(await solve.evaluate(() => ({ check: engine.hasAnswerCheck(), title: engine.getInfo().title })),
      { check: true, title: TITLE })
    assert.equal((await solve.evaluate(puzzleInPage)).solveMode, true)
  })

  it('opens the same test-solve tab with the Test solve button, without the Share dialog', async () => {
    await page.keyboard.press('Escape')
    await shareDialog(page).waitFor({ state: 'hidden' })
    const tab = opened.context.waitForEvent('page')
    await controlButton(page, 'Test solve').click()
    const solve = await tab
    await waitForDesk(solve)
    assert.deepEqual(await solve.evaluate(() => ({ check: engine.hasAnswerCheck(), title: engine.getInfo().title })),
      { check: true, title: TITLE })
    assert.equal(await shareDialog(page).isVisible(), false)
    await controlButton(page, 'Share').click()
    await waInput(shareDialog(page), 'Title').fill('From the dialog')
    const loaded = solve.waitForEvent('load')
    await testSolve(page)
    await loaded
    assert.equal(testSolveTabs().length, 1)
  })

  it('says so in the Share dialog when the Test solve button cannot make the link', async () => {
    await page.keyboard.press('Escape')
    await shareDialog(page).waitFor({ state: 'hidden' })
    await page.evaluate(() => { engine.getLinks = () => { throw new Error('planted') } })
    await controlButton(page, 'Test solve').click()
    await settleTo(() => shareDialog(page).getByRole('alert').textContent(), 'Could not open the solve link: planted')
    assert.equal(testSolveTabs().length, 0)
  })

  it('loads each later Test solve into the same tab', async () => {
    const solve = await testSolveInNewTab()
    for (const title of ['Second', 'Third']) {
      await waInput(shareDialog(page), 'Title').fill(title)
      const loaded = solve.waitForEvent('load')
      await testSolve(page)
      await loaded
      await waitForDesk(solve)
      assert.equal(await solveTitle(solve), title)
    }
    assert.equal(testSolveTabs().length, 1)
  })

  it('loads Test solve again after Back in the test-solve tab', async () => {
    const solve = await testSolveInNewTab()
    const pressWithTitle = async (title) => {
      await waInput(shareDialog(page), 'Title').fill(title)
      const loaded = solve.waitForEvent('load')
      await testSolve(page)
      await loaded
      await waitForDesk(solve)
    }
    await pressWithTitle('Second')
    await solve.goBack()
    await waitForDesk(solve)
    await pressWithTitle('Third')
    assert.equal(await solveTitle(solve), 'Third')
  })

  it('opens a new tab with Test solve once the test-solve tab is closed', async () => {
    await (await testSolveInNewTab()).close()
    assert.equal(await solveTitle(await testSolveInNewTab()), TITLE)
  })

  it('keeps a test-solve tab for each Setter tab', async () => {
    const first = await testSolveInNewTab()
    // Opened from the first: only tabs related by an opener can reach each other's named windows.
    const popup = opened.context.waitForEvent('page')
    await page.evaluate(() => { window.open(location.href) })
    const other = await popup
    await waitForDesk(other)
    await controlButton(other, 'Share').click()
    await waInput(shareDialog(other), 'Title').fill('Other puzzle')
    const second = await testSolveInNewTab(other)
    assert.deepEqual([await solveTitle(first), await solveTitle(second)], [TITLE, 'Other puzzle'])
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
      popups: [...document.querySelectorAll('.swal2-container')].filter((node) => node.checkVisibility()).length
    })), { penpaDialog: false, popups: 0 })
  })

  const discordButton = () => shareDialog(page).getByRole('button', { name: 'Copy for Discord' })
  const copiedForDiscord = () => copied('Discord', discordButton())
  const nameShare = async (title, author) => {
    await waInput(shareDialog(page), 'Title').fill(title)
    await waInput(shareDialog(page), 'Author').fill(author)
  }
  const status = () => shareDialog(page).getByRole('status').textContent()

  it('copies the solve link for Discord as a masked link named by title and author, with no preview card', async () => {
    await nameShare('Kropki [hard]', 'ChinStrap')
    const solve = await copied('solve')
    assert.equal(await copiedForDiscord(), `[Kropki \\[hard\\] by ChinStrap](<${solve}>)`)
    assert.equal(await status(), 'Copied the Discord link.')
  })

  it('puts Copy for Discord in the solve link\'s row', async () => {
    const row = shareDialog(page).locator('li.ui-share-link').filter({ has: page.getByRole('button', { name: 'Copy solve link' }) })
    assert.equal(await row.getByRole('button', { name: 'Copy for Discord' }).count(), 1)
  })

  it('escapes Discord\'s markdown characters in the title and the author', async () => {
    await nameShare('a\\b*c_d~e|f`g', '[x]_y')
    const text = await copiedForDiscord()
    assert.equal(text.slice(0, text.indexOf('](<') + 1), '[a\\\\b\\*c\\_d\\~e\\|f\\`g by \\[x\\]\\_y]')
  })

  it('names the Discord link by the title alone with no author, and Untitled puzzle with no title', async () => {
    for (const [title, author, name] of [['', '', 'Untitled puzzle'], ['Kropki', '', 'Kropki'], ['', 'ChinStrap', 'Untitled puzzle by ChinStrap'], ['  ', ' ', 'Untitled puzzle']]) {
      await nameShare(title, author)
      const solve = await copied('solve')
      assert.equal(await copiedForDiscord(), `[${name}](<${solve}>)`)
    }
  })

  it('says when the text for Discord is over 2000 characters, and only then', async () => {
    await nameShare('t', '')
    for (const [length, message] of [
      [2000, 'Copied the Discord link.'],
      [2001, 'Copied the Discord link. It is over Discord\'s 2000-character limit without Nitro.']
    ]) {
      // A real link's length moves in steps, so the link is stubbed to put the text on each side of the limit.
      await page.evaluate((size) => { engine.getLinks = () => ({ solve: 'x'.repeat(size) }) }, length - '[t](<>)'.length)
      assert.equal((await copiedForDiscord()).length, length)
      assert.equal(await status(), message)
    }
  })

  it('says so when the clipboard is not allowed for the Discord link', async () => {
    await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('blocked')) })
    await discordButton().click()
    await settleTo(() => shareDialog(page).getByRole('alert').textContent(), 'This browser did not let the page copy the Discord link. Copy it from here:')
    assert.equal(await shareDialog(page).getByRole('alert').getAttribute('class'), 'ui-form-problem ui-share-problem', 'the problem line\'s look')
    assert.match(await shareDialog(page).getByRole('textbox', { name: 'Link to copy' }).inputValue(), /^\[.*\]\(<.*>\)$/)
  })

  it('says so when the clipboard is not allowed', async () => {
    await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('blocked')) })
    await copyButton(page, 'edit').click()
    await settleTo(() => shareDialog(page).getByRole('alert').textContent(), 'This browser did not let the page copy the edit link. Copy it from here:')
    assert.equal(await shareDialog(page).getByRole('alert').getAttribute('class'), 'ui-form-problem ui-share-problem', 'the problem line\'s look')
    assert.match(await shareDialog(page).getByRole('textbox', { name: 'Link to copy' }).inputValue(), /penpa|github/)
    await settleTo(() => shareDialog(page).getByRole('textbox', { name: 'Link to copy' }).evaluate((node) =>
      node.getRootNode().activeElement === node && node.selectionStart === 0 && node.selectionEnd === node.value.length), true, 'the link is selected')
  })
})
