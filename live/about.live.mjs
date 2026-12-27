import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { LAPTOP, AKARI_SOLVE, openPenpa, openSolvePage, useBrowser, openSettings, setTheme, showSection, waitForDesk, SITE_NAME } from './page.mjs'

const browser = useBrowser()

const PENPA_URL = 'https://github.com/swaroopg92/penpa-edit'
const PENPA_LICENCE_URL = `${PENPA_URL}/blob/master/LICENSE`
const FORK_URL = 'https://github.com/chinstrap45/penpa-edit'
const FORK_LINK_TEXT = 'chinstrap45/penpa-edit'
const ORIGINAL_URL = 'https://github.com/opt-pan/penpa-edit'
const CREDITS_URL = `${PENPA_URL}/blob/master/CREDITS.md`
const ZWEGNER_URL = 'https://github.com/zwegner/penpa-edit'
// Shift+Tab presses from a freshly opened dialog that are enough to leave it, whatever holds focus first.
const FIRST_TAB_STOPS_TO_LEAVE = 4

async function open (theme) {
  const opened = await openSolvePage(browser(), AKARI_SOLVE, { served: true, contextOptions: { viewport: LAPTOP } })
  await setTheme(opened.page, theme)
  return opened
}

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

  it('leaves the focus where it is on Ctrl+Tab', async (t) => {
    const { context, page } = await open('light')
    t.after(() => context.close())
    await openSettings(page)
    await showSection(page, 'About')
    const link = page.getByRole('link', { name: 'CREDITS.md' })
    await link.focus()
    for (const chord of ['Control+Tab', 'Control+Shift+Tab']) {
      await page.keyboard.press(chord)
      await page.evaluate(() => new Promise((resolve) => setTimeout(resolve)))
      assert.equal(await page.evaluate(() => document.activeElement.textContent), 'CREDITS.md', chord)
    }
  })
})
