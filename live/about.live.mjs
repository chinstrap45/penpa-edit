// The solve page credits Penpa+: the top bar's Penpa+ text button (the one mention there) and an About section at the
// end of Settings with the credits (Penpa+, Opt-Pan's original, CREDITS.md, Zach Wegner's copy), Penpa+'s MIT lines, this fork's
// repository and the Claude note, on the solve page and the Setter page. The top bar is read at 1366x768 in both themes.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { AKARI_SOLVE, openPenpa, openSolvePage, useBrowser, openSettings, setTheme, showSection, waitForDesk, SITE_NAME } from './page.mjs'
import { BAR_PADDING_PX } from './desk-layout.mjs'

const browser = useBrowser()

const LAPTOP = { width: 1366, height: 768 }
const PENPA_URL = 'https://github.com/swaroopg92/penpa-edit'
const PENPA_LICENCE_URL = `${PENPA_URL}/blob/master/LICENSE`
const FORK_URL = 'https://github.com/chinstrap45/penpa-edit'
const FORK_LINK_TEXT = 'chinstrap45/penpa-edit'
const ORIGINAL_URL = 'https://github.com/opt-pan/penpa-edit'
const CREDITS_URL = `${PENPA_URL}/blob/master/CREDITS.md`
const ZWEGNER_URL = 'https://zwegner.github.io/penpa-edit/'
// Shift+Tab presses from a freshly opened dialog that are enough to leave it, whatever holds focus first.
const FIRST_TAB_STOPS_TO_LEAVE = 4

async function open (theme) {
  const opened = await openSolvePage(browser(), AKARI_SOLVE, { served: true, contextOptions: { viewport: LAPTOP } })
  await setTheme(opened.page, theme)
  return opened
}

function barBoxes () {
  const bar = document.querySelector('.ui-bar')
  const heading = bar.querySelector('.ui-heading')
  const rect = (node) => { const r = node.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom } }
  const controls = [...bar.children].filter((n) => n !== heading && !n.matches('.ui-spacer') && n.offsetWidth > 0)
  return {
    title: rect(heading.querySelector('.ui-title')),
    controls: controls.map((node) => ({ ...rect(node), text: node.textContent.trim() })),
    compact: bar.classList.contains('is-compact'),
    barLeft: bar.getBoundingClientRect().left
  }
}

describe('the top bar at 1366x768', () => {
  for (const theme of ['light', 'dark']) {
    it(`names Penpa+ once, in its text button, with the title at the left end and no control cut or crowded in the ${theme} theme`, async (t) => {
      const { context, page } = await open(theme)
      t.after(() => context.close())
      const bar = page.locator('.ui-bar')
      assert.equal(await bar.getByText('Penpa+', { exact: true }).count(), 1, 'one visible mention of Penpa+')
      assert.equal(await bar.getByRole('link').count(), 0, 'and no credit link')
      const boxes = await page.evaluate(barBoxes)
      assert.equal(boxes.title.left, boxes.barLeft + BAR_PADDING_PX, 'the title is at the bar\'s padding')
      assert.equal(boxes.compact, false, 'no button shrinks')
      for (const control of boxes.controls) {
        assert.equal(boxes.title.right <= control.left || boxes.title.left >= control.right, true, `the title clears ${control.text || 'a button'}: ${JSON.stringify([boxes.title, control])}`)
      }
    })
  }
})

async function assertCredits (credits) {
  assert.deepEqual(await credits.locator('p').allTextContents(), [
    `${SITE_NAME} is a fork of Penpa+ by swaroopg92, with its own solve and setter pages. The puzzle engine is Penpa+'s.`,
    'The original is Penpa by Opt-Pan, which Penpa+ grew from through rjrudman\'s fork. Penpa+\'s CREDITS.md names everyone else who built it.',
    'Thanks to Zach Wegner\'s Penpa+ copy, which some of this fork\'s features come from, such as the Line + direction marks right-drag.',
    'Penpa+ is under the MIT licence:',
    'Original Work/Project Initiator - Copyright (c) 2019 Opt-Pan',
    'New Features/Upgrades - Copyright (c) 2020 Swaroop Guggilam',
    `This fork's source: ${FORK_LINK_TEXT}`,
    'Built with the help of Claude (Anthropic\'s AI) as a coding assistant.'
  ])
  const links = await credits.getByRole('link').evaluateAll((nodes) => nodes.map((n) => [n.textContent, n.href, n.target]))
  assert.deepEqual(links, [
    ['Penpa+', PENPA_URL, '_blank'],
    ['Penpa', ORIGINAL_URL, '_blank'],
    ['CREDITS.md', CREDITS_URL, '_blank'],
    ['Zach Wegner\'s Penpa+ copy', ZWEGNER_URL, '_blank'],
    ['MIT licence', PENPA_LICENCE_URL, '_blank'],
    [FORK_LINK_TEXT, FORK_URL, '_blank']
  ])
}

describe('the About section in Settings', () => {
  it('is the last section, and holds the credits, the MIT lines, the repositories and the Claude note', async (t) => {
    const { context, page } = await open('light')
    t.after(() => context.close())
    await openSettings(page)
    assert.equal(await page.getByRole('tab').last().textContent(), 'About', 'About is the last section')
    const about = await showSection(page, 'About')
    const credits = about.locator('.ui-settings-about').first()
    await assertCredits(credits)
  })

  it('credits the same on the Setter page', async (t) => {
    const { context, page } = await openPenpa(browser(), '', { edit: true, contextOptions: { viewport: LAPTOP } })
    t.after(() => context.close())
    await waitForDesk(page)
    await openSettings(page)
    await assertCredits((await showSection(page, 'About')).locator('.ui-settings-about').first())
  })

  it('says "desk" nowhere a solver reads it: not in Settings, not in a tooltip', async (t) => {
    const { context, page } = await open('light')
    t.after(() => context.close())
    await openSettings(page)
    const inPage = await (await showSection(page, 'Page')).getByRole('switch', { name: 'Show board coordinates' }).count()
    assert.equal(inPage, 1, 'Show board coordinates is in the Page section')
    // The words a control shows are text and attributes alike: Web Awesome's select takes its label and placeholder as attributes.
    const shown = await page.evaluate(() => [...document.querySelectorAll('wa-dialog[open] *, wa-tooltip')]
      .flatMap((node) => [node.textContent, ...['label', 'placeholder', 'hint', 'help-text', 'aria-label', 'title'].map((name) => node.getAttribute(name))])
      .join('\n'))
    assert.doesNotMatch(shown, /\bdesk\b/i)
  })

  it('brings Shift+Tab that leaves the dialog back inside it, reaching an About link', async (t) => {
    const { context, page } = await open('light')
    t.after(() => context.close())
    await openSettings(page)
    await showSection(page, 'About')
    // A press that leaves the dialog is answered in a timeout, which the next macrotask of the page follows.
    const afterTimeouts = () => page.evaluate(() => new Promise((resolve) => setTimeout(resolve)))
    const reached = []
    for (let press = 0; press < FIRST_TAB_STOPS_TO_LEAVE && !reached.includes(FORK_LINK_TEXT); press++) {
      await page.keyboard.press('Shift+Tab')
      await afterTimeouts()
      reached.push(await page.evaluate(() => document.activeElement?.textContent.slice(0, 40)))
    }
    assert.equal(reached.includes(FORK_LINK_TEXT), true, `Shift+Tab reached ${JSON.stringify(reached)}`)
  })
})
