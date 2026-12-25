// The two locators page.mjs gives a screenshot script for a Web Awesome dialog's text fields and footer buttons.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { footerButton, openPenpa, openSettings, showSection, useBrowser, waInput, waitForDesk, DESK_SIZE, chooseSetterItem } from './page.mjs'

const browser = useBrowser()

async function openDesk () {
  const { page } = await openPenpa(browser(), '', { edit: true, contextOptions: DESK_SIZE })
  await waitForDesk(page)
  return page
}

async function openNewGrid () {
  const page = await openDesk()
  await chooseSetterItem(page, 'New grid')
  return { page, dialog: page.locator('wa-dialog.ui-new-grid') }
}

describe('the dialog locators', () => {
  it('fills the wa-input with that label', async () => {
    const { dialog } = await openNewGrid()
    await waInput(dialog, 'Rows').fill('7')
    assert.equal(await dialog.locator('wa-input[label="Rows"]').evaluate((node) => node.value), '7')
  })

  it('clicks a dialog footer button by its name', async () => {
    const { page, dialog } = await openNewGrid()
    // The open host reads as hidden, so the wait is on the role.
    const shown = page.getByRole('dialog', { name: 'New grid' })
    await shown.waitFor()
    // Create, not the footer's first button, is the one that refuses this with a message and leaves the dialog open.
    await waInput(dialog, 'Columns').fill('0')
    await footerButton(dialog, 'Create').click()
    await dialog.getByRole('alert').waitFor()
    await footerButton(dialog, 'Close').click()
    await shown.waitFor({ state: 'hidden' })
  })

  it('takes a footer button by its whole name only', async () => {
    const { dialog } = await openNewGrid()
    await footerButton(dialog, 'Close').waitFor()
    assert.equal(await footerButton(dialog, 'Clos').count(), 0)
  })

  it('does not take a button in the dialog body for a footer one', async () => {
    const page = await openDesk()
    const settings = await openSettings(page)
    await showSection(page, 'Keyboard')
    assert.equal(await settings.getByRole('button', { name: 'Keyboard shortcuts' }).count(), 1)
    assert.equal(await footerButton(settings, 'Keyboard shortcuts').count(), 0)
  })
})
