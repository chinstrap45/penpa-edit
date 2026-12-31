import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { answerLeaving, AKARI_SOLVE, openPenpa, openSolvePage, setTool, typedDigits, useBrowser, SITE_NAME, takePageErrors, saveSetting, sourceInPage } from './page.mjs'
import { clickCell } from './replay.mjs'
import { settleTo } from './settle.mjs'
import { DIGIT_CELL } from './boards.mjs'

const browser = useBrowser()

const UPSTREAM = 'https://swaroopg92.github.io/penpa-edit/'
const FORK = 'https://chinstrap45.github.io/penpa-edit/'
const ZWEGNER = 'https://zwegner.github.io/penpa-edit/'
// The fork's address before the move to chinstrap45: a link shared then must still open.
const OLD_FORK = 'https://caneff.github.io/penpa-edit/'

async function openBare () {
  const { context, page } = await openPenpa(browser(), '', { solve: true })
  const box = page.getByRole('textbox', { name: 'Puzzle link' })
  await box.waitFor()
  return { context, page, box, open: page.getByRole('button', { name: 'Open' }), error: page.getByRole('alert') }
}

const pasteAndOpen = async ({ box, open }, link) => {
  await box.fill(link)
  await open.click()
}

describe('solve.html with no puzzle data', () => {
  it('opens through openPenpa without waiting for a welcome it never shows (#878)', async (t) => {
    const started = Date.now()
    const { context } = await openPenpa(browser(), '', { solve: true })
    t.after(() => context.close())
    const took = Date.now() - started
    // The bound stays under the 10 s the open waited for that welcome.
    assert.ok(took < 8000, `took ${took} ms`)
  })

  it('shows a paste box and no error', async (t) => {
    const bare = await openBare()
    t.after(() => bare.context.close())
    assert.equal(await bare.error.isVisible(), false)
    assert.equal(await bare.page.getByRole('region', { name: 'Board' }).count(), 0, 'no desk is built')
    assert.equal(await bare.page.getByText('New Grid / Update').isVisible(), false, 'Penpa+\'s New grid dialog is not there')
  })

  it('keeps its own address when the solver stays at the browser\'s leave prompt over a pasted link', async (t) => {
    const { context, page } = await openPenpa(browser(), '', { solve: true })
    t.after(() => context.close())
    const box = page.getByRole('textbox', { name: 'Puzzle link' })
    await box.waitFor()
    const asked = answerLeaving(page, { leave: false })
    await page.evaluate(() => { UserSettings.reload_button = 1 })
    const address = page.url()
    await pasteAndOpen({ box, open: page.getByRole('button', { name: 'Open' }) }, `${FORK}solve.html${AKARI_SOLVE}`)
    await settleTo(() => asked, ['beforeunload'], 'the browser asked')
    assert.equal(page.url(), address)
  })

  const ANSWER = '&a=VcIxDQAACANBLz8zsSDmU/82OpOcskfGJwU='
  for (const [host, link, hash] of [
    ['upstream host', `${UPSTREAM}${AKARI_SOLVE}`, AKARI_SOLVE],
    ['upstream host, with a query', `${UPSTREAM}?foo=1${AKARI_SOLVE}`, AKARI_SOLVE],
    ['fork host, solve.html', `${FORK}solve.html${AKARI_SOLVE}`, AKARI_SOLVE],
    ['upstream host, puzzle in the query', `${UPSTREAM}?${AKARI_SOLVE.slice(1)}`, AKARI_SOLVE],
    ['fork host, puzzle in the query', `${FORK}solve.html?${AKARI_SOLVE.slice(1)}`, AKARI_SOLVE],
    ['fork\'s old host, solve.html', `${OLD_FORK}solve.html${AKARI_SOLVE}`, AKARI_SOLVE],
    ['zwegner host, solve.html', `${ZWEGNER}solve.html${AKARI_SOLVE}`, AKARI_SOLVE],
    ['upstream host, puzzle and answer in the query', `${UPSTREAM}?${AKARI_SOLVE.slice(1)}${ANSWER}`, AKARI_SOLVE + ANSWER],
    ['upstream host, a query without p= and the puzzle in the #', `${UPSTREAM}?fbclid=abc${AKARI_SOLVE}`, AKARI_SOLVE],
    ['upstream host, a query whose parameter only ends in p=, and the puzzle in the #', `${UPSTREAM}?sp=1${AKARI_SOLVE}`, AKARI_SOLVE],
    ['upstream host, puzzle in both: the query wins', `${UPSTREAM}?${AKARI_SOLVE.slice(1)}#m=edit&p=other`, AKARI_SOLVE]
  ]) {
    it(`opens a pasted link from the ${host}, with the board loaded and no error`, async (t) => {
      const bare = await openBare()
      t.after(() => bare.context.close())
      await pasteAndOpen(bare, link)
      await bare.page.getByRole('region', { name: 'Board' }).waitFor()
      await bare.page.evaluate(() => engine.ready)
      assert.equal(await bare.page.evaluate(() => location.hash), hash)
      assert.equal(bare.page.url().includes('?'), false, 'the address has no query, empty or not')
      assert.equal(await bare.page.getByRole('textbox', { name: 'Puzzle link' }).count(), 0, 'the box is gone')
    })
  }

  for (const [why, link] of [
    ['a Penpa+ link with no p= in its query or #', `${UPSTREAM}?m=solve`],
    ['a Penpa+ link whose # part holds no puzzle', `${UPSTREAM}#m=solve`],
    ['a Penpa+ link whose query has no p= and # has none', `${UPSTREAM}?fbclid=abc#m=solve`],
    ['a link on a Penpa+ host but another path', `https://swaroopg92.github.io/other/${AKARI_SOLVE}`],
    ['a link on zwegner\'s host but another path', `https://zwegner.github.io/other/${AKARI_SOLVE}`],
    ['a link on another host with Penpa+\'s path', `https://example.com/penpa-edit/${AKARI_SOLVE}`],
    ['a link that is not a Penpa+ link', `https://example.com/page${AKARI_SOLVE}`],
    ['text that is not a link', 'hello']
  ]) {
    it(`shows an error and opens nothing for ${why}`, async (t) => {
      const bare = await openBare()
      t.after(() => bare.context.close())
      await pasteAndOpen(bare, link)
      assert.equal(await bare.error.isVisible(), true)
      assert.equal(await bare.page.evaluate(() => location.hash), '')
      assert.equal(await bare.page.getByRole('region', { name: 'Board' }).count(), 0)
    })
  }
})

describe('the paste page\'s look (#193)', () => {
  const lookInPage = () => {
    const card = document.querySelector('.ui-paste')
    // Read off a canvas, so any colour syntax comes back as 0-255 channels.
    const parse = (css) => {
      const canvas = document.createElement('canvas').getContext('2d')
      canvas.fillStyle = css
      canvas.fillRect(0, 0, 1, 1)
      return [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3)
    }
    return {
      inputTag: document.querySelector('#paste-link-input')?.tagName,
      buttonTag: card.querySelector('[type=submit]')?.tagName,
      upgraded: [...card.querySelectorAll('wa-input, wa-button')].every((n) => n.matches(':defined')),
      htmlDark: document.documentElement.classList.contains('wa-dark'),
      cardBackground: parse(getComputedStyle(card).backgroundColor),
      cardText: parse(getComputedStyle(card).color),
      pageBackground: parse(getComputedStyle(document.body).backgroundColor)
    }
  }

  it('uses the desk\'s Web Awesome input and button, named, with one line of help and an example link in the box', async (t) => {
    const bare = await openBare()
    t.after(() => bare.context.close())
    const look = await bare.page.evaluate(lookInPage)
    assert.equal(look.inputTag, 'WA-INPUT')
    assert.equal(look.buttonTag, 'WA-BUTTON')
    assert.equal(look.upgraded, true)
    assert.equal(await bare.page.getByRole('heading', { name: `${SITE_NAME} solve page` }).count(), 1)
    assert.match(await bare.page.locator('#paste-link-input').getAttribute('placeholder'), /https:\/\/chinstrap45\.github\.io\/penpa-edit\/\S*[?#]\S*p=/, 'an example link')
  })

  it('puts the focus in the box on load, and Enter in it opens the link', async (t) => {
    const bare = await openBare()
    t.after(() => bare.context.close())
    assert.equal(await bare.page.evaluate(() => document.activeElement.id), 'paste-link-input')
    await bare.page.keyboard.type(`${UPSTREAM}${AKARI_SOLVE}`)
    await bare.page.keyboard.press('Enter')
    await bare.page.getByRole('region', { name: 'Board' }).waitFor()
    assert.equal(await bare.page.evaluate(() => location.hash), AKARI_SOLVE)
  })

  const errorColoursInPage = () => {
    const probe = document.createElement('div')
    probe.style.background = 'var(--wa-color-danger-fill-quiet)'
    document.body.append(probe)
    const expected = getComputedStyle(probe).backgroundColor
    probe.remove()
    return { actual: getComputedStyle(document.querySelector('.ui-paste .ui-form-problem')).backgroundColor, expected }
  }

  for (const theme of ['light', 'dark']) {
    it(`shows the error below the box, in the ${theme} theme's danger colours`, async (t) => {
      const bare = await openBare()
      t.after(() => bare.context.close())
      await saveSetting(bare.page, 'theme', theme)
      await bare.page.reload()
      await bare.box.fill('hello')
      await bare.open.click()
      await bare.error.waitFor()
      const { actual, expected } = await bare.page.evaluate(errorColoursInPage)
      assert.equal(actual, expected)
      const [boxBottom, errorTop] = await bare.page.evaluate(() => [
        document.querySelector('#paste-link-input').getBoundingClientRect().bottom,
        document.querySelector('.ui-paste .ui-form-problem').getBoundingClientRect().top])
      assert.equal(errorTop >= boxBottom, true, `the error (top ${errorTop}) is below the box (bottom ${boxBottom})`)
    })
  }

  for (const [theme, dark] of [['light', false], ['dark', true]]) {
    it(`follows the saved ${theme} theme: page, card and text`, async (t) => {
      const bare = await openBare()
      t.after(() => bare.context.close())
      await saveSetting(bare.page, 'theme', theme)
      await bare.page.reload()
      await bare.page.getByRole('textbox', { name: 'Puzzle link' }).waitFor()
      const mean = ([r, g, b]) => (r + g + b) / 3
      let look
      await settleTo(async () => {
        look = await bare.page.evaluate(lookInPage)
        return {
          htmlDark: look.htmlDark,
          darkCard: mean(look.cardBackground) < 100,
          darkPage: mean(look.pageBackground) < 100,
          lightText: mean(look.cardText) > 150
        }
      }, { htmlDark: dark, darkCard: dark, darkPage: dark, lightText: dark }, () => `the page read ${JSON.stringify(look)}`, { patient: true })
    })
  }
})

describe('the Paste page\'s other ways in', () => {
  // The sample's answer, row by row, and the cells it gives.
  const SAMPLE_ANSWER = '135462264153621345543216316524452631'
  const SAMPLE_GIVENS = '035000064000601005503010300020002630'

  it('opens the made-up sample puzzle on digits, whose answer check accepts its answer', async (t) => {
    const bare = await openBare()
    t.after(() => bare.context.close())
    await saveSetting(bare.page, 'welcomeSeen', true)
    await bare.page.getByRole('button', { name: 'Try a sample puzzle' }).click()
    await bare.page.getByRole('region', { name: 'Board' }).waitFor()
    await bare.page.evaluate(() => engine.ready)
    assert.equal(await bare.page.evaluate(() => engine.getInfo().title), 'Sample sudoku')
    assert.equal(await bare.page.evaluate(() => engine.getState().solved), false)
    await settleTo(() => bare.page.evaluate(() => window.toolGuide.toolKey(engine.getTool())), 'sudoku/1', 'a sudoku opens ready for digits')
    for (const [index, digit] of [...SAMPLE_ANSWER].entries()) {
      if (SAMPLE_GIVENS[index] === '0') {
        await clickCell(bare.page, index)
        await bare.page.keyboard.press(digit)
      }
    }
    await settleTo(() => bare.page.evaluate(() => engine.getState().solved), true, 'the answer check accepts the answer')
  })

  it('opens the Setter page by Set a puzzle', async (t) => {
    const bare = await openBare()
    t.after(() => bare.context.close())
    await bare.page.getByRole('button', { name: 'Set a puzzle' }).click()
    await bare.page.waitForURL(/\/edit\.html/)
    await bare.page.getByRole('region', { name: 'Board' }).waitFor()
    assert.equal(await bare.page.evaluate(() => engine.isSetterPage), true)
  })

  it('offers neither on the page of a link that did not open', async (t) => {
    const { context, page } = await openPenpa(browser(), '#m=solve&p=!!!notbase64', { solve: true })
    t.after(() => context.close())
    await page.getByRole('heading', { name: "This link didn't open" }).waitFor()
    assert.equal(await page.getByRole('button', { name: 'Try a sample puzzle' }).count(), 0)
    assert.equal(await page.getByRole('button', { name: 'Set a puzzle' }).count(), 0)
    takePageErrors()
  })

  for (const [why, link] of [
    ['a cut-off Penpa+ link', `${UPSTREAM}${AKARI_SOLVE.slice(0, -200)}`],
    ['a Penpa+ link whose data is garbage', `${UPSTREAM}#m=solve&p=!!!notbase64`]
  ]) {
    it(`keeps ${why} in the box with a message, and opens a good one after`, async (t) => {
      const bare = await openBare()
      t.after(() => bare.context.close())
      await pasteAndOpen(bare, link)
      await bare.error.waitFor()
      assert.match(await bare.error.textContent(), /missing or damaged/)
      assert.equal(await bare.page.evaluate(() => location.hash), '', 'the page was not left')
      assert.equal(await bare.box.inputValue(), link)
      await pasteAndOpen(bare, `${UPSTREAM}${AKARI_SOLVE}`)
      await bare.page.getByRole('region', { name: 'Board' }).waitFor()
    })
  }
})

describe('solve.html with a puzzle in its link', () => {
  it('shows no paste box', async (t) => {
    const { context, page } = await openSolvePage(browser(), AKARI_SOLVE)
    t.after(() => context.close())
    assert.equal(await page.getByRole('textbox', { name: 'Puzzle link' }).count(), 0)
  })
})

describe('a puzz.link, pzv.jp or pzprxs link on the Paste page (#648)', () => {
  const NURIKABE = 'https://puzz.link/p?nurikabe/5/5/1g2g3'
  const PZV = 'http://pzv.jp/p.html?nurikabe/5/5/1g2g3'
  const PZPRXS = 'https://pzprxs.vercel.app/p?nurikabe/5/5/1g2g3'
  const unsolvedRows = (page) => page.locator('.ui-unsolved .ui-puzzle-row')

  const sourceOf = (page) => page.evaluate(sourceInPage)
  const solveLinkOf = (page) => page.evaluate(() => location.hash)

  async function typeSevenAndSave (page) {
    await setTool(page, { mode: 'number', submode: '1' })
    await clickCell(page, DIGIT_CELL)
    await page.keyboard.press('7')
    await settleTo(async () => (await typedDigits(page)).includes('7'), true, 'the digit is on the board')
    await settleTo(() => page.evaluate(() => engine.saveProgress()), true)
  }

  async function pasteLink (bare, link) {
    // The welcome tour would cover the board a test then clicks.
    await saveSetting(bare.page, 'welcomeSeen', true)
    await pasteAndOpen(bare, link)
    await bare.page.getByRole('region', { name: 'Board' }).waitFor()
    await bare.page.evaluate(() => engine.ready)
  }

  for (const [host, link] of [['puzz.link', NURIKABE], ['pzv.jp', PZV], ['pzprxs', PZPRXS]]) {
    it(`opens a ${host} link as a Penpa+ solve link titled by genre and size, with the link as Source`, async (t) => {
      const bare = await openBare()
      t.after(() => bare.context.close())
      await pasteLink(bare, link)
      assert.match(await solveLinkOf(bare.page), /^#m=solve&p=/)
      assert.equal(await bare.page.evaluate(() => engine.getInfo().title), 'Nurikabe 5×5')
      assert.equal(await sourceOf(bare.page), link)
      assert.equal(await bare.page.getByRole('textbox', { name: 'Puzzle link' }).count(), 0, 'the box is gone')
    })
  }

  it('opens with no answer check: not solved, and the clock runs', async (t) => {
    const bare = await openBare()
    t.after(() => bare.context.close())
    await pasteLink(bare, NURIKABE)
    assert.equal(await bare.page.evaluate(() => location.hash.includes('&a=')), false, 'the link carries no answer')
    assert.equal(await bare.page.evaluate(() => engine.getState().solved), false)
    await settleTo(() => bare.page.evaluate(() => engine.getTimer().seconds > 0 && !engine.getTimer().paused), true, 'the clock runs')
  })

  it('gives the same Penpa+ link when pasted again, and the progress made on the first comes back', async (t) => {
    const bare = await openBare()
    t.after(() => bare.context.close())
    await pasteLink(bare, NURIKABE)
    const first = await solveLinkOf(bare.page)
    await typeSevenAndSave(bare.page)
    await bare.page.goto(bare.page.url().split('#')[0])
    await bare.box.waitFor()
    await bare.box.fill(NURIKABE)
    await bare.open.click()
    await bare.page.getByRole('region', { name: 'Board' }).waitFor()
    await bare.page.evaluate(() => engine.ready)
    assert.equal(await solveLinkOf(bare.page), first)
    await settleTo(async () => (await typedDigits(bare.page)).includes('7'), true, 'the progress came back')
  })

  it('lists the imported puzzle in Unsolved puzzles once it is changed', async (t) => {
    const bare = await openBare()
    t.after(() => bare.context.close())
    await pasteLink(bare, NURIKABE)
    await typeSevenAndSave(bare.page)
    await bare.page.goto(bare.page.url().split('#')[0])
    await bare.box.waitFor()
    await bare.page.locator('.ui-unsolved[data-listed]').waitFor({ state: 'attached' })
    assert.deepEqual(await unsolvedRows(bare.page).locator('.ui-puzzle-title').allTextContents(), ['Nurikabe 5×5'])
  })

  it('titles a link by its own genre name and its columns × rows', async (t) => {
    const bare = await openBare()
    t.after(() => bare.context.close())
    await pasteLink(bare, 'https://puzz.link/p?nurikabe/6/4/1g2g3')
    assert.equal(await bare.page.evaluate(() => engine.getInfo().title), 'Nurikabe 6×4')
  })

  it('titles a sudoku link with its genre name, not Penpa+\'s tag for it', async (t) => {
    const bare = await openBare()
    t.after(() => bare.context.close())
    await pasteLink(bare, 'https://puzz.link/p?sudoku/9/9/')
    assert.equal(await bare.page.evaluate(() => engine.getInfo().title), 'Sudoku 9×9')
  })

  it('gives the same Penpa+ link whatever display size the page had', async (t) => {
    const first = await openBare()
    t.after(() => first.context.close())
    await pasteLink(first, NURIKABE)
    const second = await openBare()
    t.after(() => second.context.close())
    await second.page.evaluate(() => { UserSettings._displaysize = 52 })
    await pasteLink(second, NURIKABE)
    assert.equal(await solveLinkOf(second.page), await solveLinkOf(first.page))
  })

  it('clears the reason and the link of a failed import when the next text is no link', async (t) => {
    const bare = await openBare()
    t.after(() => bare.context.close())
    await pasteAndOpen(bare, 'https://puzz.link/p?nosuchgenre/5/5/x')
    await bare.error.getByRole('link').waitFor()
    await pasteAndOpen(bare, 'hello')
    await settleTo(() => bare.error.getByRole('link').count(), 0)
    assert.match(await bare.error.textContent(), /^That is not a puzzle link/)
  })

  it('leaves the focus in the box a solver goes back to after a refused link', async (t) => {
    const bare = await openBare()
    t.after(() => bare.context.close())
    await pasteAndOpen(bare, 'https://puzz.link/p?nurikabe')
    await bare.error.waitFor()
    await bare.box.focus()
    // A "nothing happened" check: a SweetAlert popup gives the focus back 100 ms after it closes.
    await new Promise((resolve) => setTimeout(resolve, 400))
    assert.equal(await bare.box.evaluate((node) => node.getRootNode().activeElement === node), true)
  })

  it('offers no link to open when the pasted address is not http or https', async (t) => {
    const bare = await openBare()
    t.after(() => bare.context.close())
    await pasteAndOpen(bare, 'javascript://puzz.link/p?nosuchgenre/5/5/x')
    await bare.error.waitFor()
    assert.match(await bare.error.textContent(), /nosuchgenre/)
    assert.equal(await bare.error.getByRole('link').count(), 0)
  })

  for (const [why, link, reason] of [
    ['a genre puzzlink.js cannot read', 'https://puzz.link/p?nosuchgenre/5/5/x', /nosuchgenre/],
    ['a sudoku of a size Penpa+ does not draw', 'https://puzz.link/p?sudoku/5/5/', /5x5/],
    ['a grid over the size limit', 'https://puzz.link/p?nurikabe/101/5/', /100/],
    ['a link cut off before its size', 'https://puzz.link/p?nurikabe', /could not be imported/],
    ['a link in angle brackets', '<https://puzz.link/p?nosuchgenre/5/5/x>', /nosuchgenre/]
  ]) {
    it(`keeps the box and shows the reason and the original link for ${why}`, async (t) => {
      const bare = await openBare()
      t.after(() => bare.context.close())
      await pasteAndOpen(bare, link)
      await bare.error.waitFor()
      assert.match(await bare.error.textContent(), reason)
      assert.doesNotMatch(await bare.error.textContent(), /board is unchanged/i, 'the Paste page has no board')
      const own = bare.error.getByRole('link', { name: /puzz\.link/ })
      if (link.startsWith('<')) {
        assert.equal(await own.count(), 0, 'text around a link is no address')
      } else {
        assert.equal(await own.getAttribute('href'), link)
        assert.equal(await own.getAttribute('target'), '_blank')
      }
      assert.equal(await bare.page.evaluate(() => location.hash), '')
      await pasteLink(bare, NURIKABE)
      assert.equal(await bare.page.evaluate(() => engine.getInfo().title), 'Nurikabe 5×5')
    })
  }
})

describe('the Paste page\'s Open, keys and wording', () => {
  it('leaves Open and Enter doing nothing while the box is empty, and enables Open on typing', async (t) => {
    const bare = await openBare()
    t.after(() => bare.context.close())
    assert.equal(await bare.open.isDisabled(), true)
    await bare.page.keyboard.press('Enter')
    await bare.box.fill('   ')
    await bare.page.keyboard.press('Enter')
    assert.equal(await bare.open.isDisabled(), true, 'spaces are not a link')
    assert.equal(await bare.error.isVisible(), false)
    await bare.box.fill('h')
    await settleTo(() => bare.open.isDisabled(), false)
  })

  it('names the sites once in the intro, the box Puzzle link, and asks for the whole link', async (t) => {
    const bare = await openBare()
    t.after(() => bare.context.close())
    assert.equal(await bare.page.locator('.ui-paste-note').textContent(), 'Paste a Penpa+, puzz.link, pzv.jp or pzprxs link to solve its puzzle here.')
    assert.equal(await bare.page.getByRole('textbox', { name: 'Puzzle link', exact: true }).count(), 1)
    await pasteAndOpen(bare, 'hello')
    assert.equal(await bare.error.textContent(), 'That is not a puzzle link. Paste the whole link, from https:// to the end.')
  })

  it('shows a failed puzz.link import without the exception, which goes to the console', async (t) => {
    const bare = await openBare()
    t.after(() => bare.context.close())
    const warnings = []
    bare.page.on('console', (message) => { if (message.type() === 'warning') warnings.push(message.text()) })
    await pasteAndOpen(bare, 'https://puzz.link/p?starbattle/10/10/')
    await bare.error.waitFor()
    assert.equal(await bare.error.innerText(), 'This puzz.link link could not be imported. It may be incomplete or damaged.\nIt may still open on puzz.link: open it on puzz.link.')
    await settleTo(() => warnings.some((text) => text.includes('TypeError')), true, 'the console has the error')
  })

  it('moves the focus by Tab and Shift+Tab through the box, Open, the other ways and each row with its Delete, and Enter and Space press them', async (t) => {
    const bare = await openBare()
    t.after(() => bare.context.close())
    await saveSetting(bare.page, 'welcomeSeen', true)
    for (const link of ['https://puzz.link/p?nurikabe/5/5/1g2g3', 'https://puzz.link/p?nurikabe/6/4/1g2g3']) {
      await pasteAndOpen(bare, link)
      await bare.page.getByRole('region', { name: 'Board' }).waitFor()
      await bare.page.evaluate(() => engine.ready)
      await setTool(bare.page, { mode: 'number', submode: '1' })
      await clickCell(bare.page, DIGIT_CELL)
      await bare.page.keyboard.press('7')
      await settleTo(() => bare.page.evaluate(() => engine.saveProgress()), true)
      await bare.page.goto(bare.page.url().split('#')[0])
      await bare.box.waitFor()
    }
    await bare.page.locator('.ui-unsolved .ui-puzzle-row').nth(1).waitFor()
    await bare.box.fill('hello')
    const focused = () => bare.page.evaluate(() => {
      const node = document.activeElement
      const host = node.closest('wa-input, wa-button') ?? node
      // A row's own button says its last change too, so it is read by its title alone.
      return host.id || (host.querySelector('.ui-puzzle-title') ?? host).textContent.replace(/\s+/g, ' ').trim()
    })
    await bare.box.focus()
    const seen = [await focused()]
    for (let i = 0; i < 7; i++) {
      await bare.page.keyboard.press('Tab')
      seen.push(await focused())
    }
    assert.deepEqual(seen, ['paste-link-input', 'Open', 'Try a sample puzzle', 'Set a puzzle', 'Nurikabe 6×4', 'Delete Nurikabe 6×4', 'Nurikabe 5×5', 'Delete Nurikabe 5×5'])
    await bare.page.keyboard.press('Shift+Tab')
    assert.equal(await focused(), 'Nurikabe 5×5')
    assert.equal(await bare.page.getByRole('button', { name: 'Delete Nurikabe 6×4', exact: true }).count(), 1, 'the name says which puzzle')

    await bare.page.getByRole('button', { name: 'Open', exact: true }).focus()
    await bare.page.keyboard.press('Space')
    await bare.error.waitFor()
    await bare.page.getByRole('button', { name: 'Delete Nurikabe 6×4' }).focus()
    await bare.page.keyboard.press('Enter')
    await settleTo(() => bare.page.locator('.ui-unsolved .ui-puzzle-row').count(), 1, 'Enter deleted the row')
    await bare.page.getByRole('button', { name: 'Undo delete of Nurikabe 6×4' }).focus()
    await bare.page.keyboard.press('Space')
    await settleTo(() => bare.page.locator('.ui-unsolved .ui-puzzle-row').count(), 2, 'Space put it back')
    const prevented = await bare.page.evaluate(() => new Promise((resolve) => {
      window.addEventListener('keydown', (event) => resolve(event.defaultPrevented), { once: true })
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    }))
    assert.equal(prevented, false, 'Escape is the browser\'s')
  })
})
