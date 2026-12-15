// The two locators page.mjs gives a screenshot script for what Playwright's own role and label queries miss in a Web Awesome dialog.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { barButton, footerButton, openPenpa, openSettings, showSection, useBrowser, waInput, waitForDesk, DESK_SIZE } from './page.mjs'

const browser = useBrowser()

async function openDesk () {
  const { page } = await openPenpa(browser(), '', { edit: true, contextOptions: DESK_SIZE })
  await waitForDesk(page)
  return page
}

async function openNewGrid () {
  const page = await openDesk()
  await barButton(page, 'New grid').click()
  return { page, dialog: page.locator('wa-dialog.ui-new-grid') }
}

describe('the dialog locators', () => {
  it('fills the wa-input with that label', async () => {
    const { dialog } = await openNewGrid()
    await waInput(dialog, 'Columns').fill('7')
    assert.equal(await dialog.locator('wa-input[label="Columns"]').evaluate((node) => node.value), '7')
  })

  it('clicks a dialog footer button by its name', async () => {
    const { dialog } = await openNewGrid()
    await footerButton(dialog, 'Close').click()
    await dialog.waitFor({ state: 'hidden' })
  })

  it('does not take a button in the dialog body for a footer one', async () => {
    const page = await openDesk()
    const settings = await openSettings(page)
    await showSection(page, 'Help')
    assert.equal(await settings.getByRole('button', { name: 'Keyboard shortcuts' }).count(), 1)
    assert.equal(await footerButton(settings, 'Keyboard shortcuts').count(), 0)
  })
})
