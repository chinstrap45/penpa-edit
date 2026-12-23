// While a Pinned chip is dragged over the card, a drop line shows where it will land: worked out by the rule the drop uses, so
// the line and the drop agree. Read mid-drag with the mouse held, the way a solver sees it. A drag that ends moves the chip, and the order survives a reload.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { setTheme, useBrowser, waitForDesk, waitForTool } from './page.mjs'
import { pinChips, pinChipTexts, pinnedCard, resizePinned, withPinnedPage, toolNamed } from './pin-card.mjs'
import { settleTo } from './settle.mjs'

const browser = useBrowser()
const pinsSaved = (page) => page.evaluate(() => {
  const key = Object.keys(localStorage).find((k) => k.startsWith('chinstrap.pins:'))
  return JSON.parse(localStorage.getItem(key)).pins.map((p) => `${p.mode}/${p.submode ?? ''}`)
})
const inPinnedPage = (body) => withPinnedPage(browser, body)

// At rest the strip holds no line at all, so the desk's card-move line is the only one on the page.
const line = (page) => pinnedCard(page).locator('.ui-pins .ui-drop-line')
const lineBox = async (page) => (await line(page).isVisible()) ? await line(page).boundingBox() : null
const centre = (box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 })

// Waits for the line, as the page draws it a dragover after the pointer moved, to satisfy `test` (given its box, or null when hidden).
const lineIs = (page, test, message) => settleTo(async () => test(await lineBox(page)), true, async () => `${message}: ${JSON.stringify(await lineBox(page))}`)

// Presses on the chip, moves to a point (twice, as a drag needs a first move to start) and leaves the mouse held.
async function dragOver (page, from, at) {
  const start = centre(await pinChips(page).nth(from).boundingBox())
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(start.x + 8, start.y + 8)
  await page.mouse.move(at.x, at.y, { steps: 4 })
}

describe('the drop line of a dragged Pinned chip', () => {
  it('stands between chips side by side, on the side of the half the pointer is in, and the drop agrees', inPinnedPage(async (page) => {
    const before = await pinChipTexts(page)
    const first = await pinChips(page).nth(0).boundingBox()
    const second = await pinChips(page).nth(1).boundingBox()
    assert.ok(second.x > first.x + first.width / 2, 'two chips share a row')
    // Third chip over the left half of the first: the line stands at the first chip's left edge, as tall as the chip.
    await dragOver(page, 2, { x: first.x + 4, y: first.y + first.height / 2 })
    const strip = await pinnedCard(page).locator('.ui-pins').boundingBox()
    await lineIs(page, (box) => box && box.height >= first.height - 2 && box.width <= 6 && box.x >= strip.x - 0.5 && box.x <= first.x + 3, 'an upright line at the first chip\'s left edge, inside the strip')
    // The right half of the first chip: the line moves into the gap between the first and the second.
    await page.mouse.move(first.x + first.width - 4, first.y + first.height / 2, { steps: 3 })
    await lineIs(page, (box) => box && box.x > first.x + first.width - 2 && box.x + box.width < second.x + 2, 'in the gap between the first and the second')
    await page.mouse.move(first.x + 4, first.y + first.height / 2, { steps: 3 })
    await lineIs(page, (box) => box && box.x < first.x + 4, 'back at the left edge')
    await page.mouse.up()
    await settleTo(() => pinChipTexts(page), [before[2], before[0], before[1]])
    await lineIs(page, (box) => box === null, 'the line goes with the drop')
  }))

  it('shows no line over the dragged chip itself, nor where a drop changes nothing, and goes when the drag leaves the card', inPinnedPage(async (page) => {
    const before = await pinChipTexts(page)
    const first = await pinChips(page).nth(0).boundingBox()
    const second = await pinChips(page).nth(1).boundingBox()
    await dragOver(page, 0, { x: second.x + second.width - 4, y: second.y + second.height / 2 })
    await lineIs(page, (box) => box !== null, 'after the chip that follows it is a move')
    // The left half of the second chip is the gap the first chip already stands in.
    await page.mouse.move(second.x + 4, second.y + second.height / 2, { steps: 3 })
    await lineIs(page, (box) => box === null, 'before the chip that follows it')
    await page.mouse.move(second.x + second.width - 4, second.y + second.height / 2, { steps: 3 })
    await lineIs(page, (box) => box !== null, 'a line again')
    await page.mouse.move(first.x + first.width / 2, first.y + first.height / 2, { steps: 3 })
    await lineIs(page, (box) => box === null, 'over its own place')
    await page.mouse.move(second.x + second.width - 4, second.y + second.height / 2, { steps: 3 })
    await lineIs(page, (box) => box !== null, 'a line a third time')
    // Straight up into the card's title bar, so no chip is crossed on the way out.
    await page.mouse.move(second.x + second.width - 4, second.y - 20, { steps: 6 })
    await lineIs(page, (box) => box === null, 'the pointer left the card')
    await page.mouse.up()
    assert.deepEqual(await pinChipTexts(page), before)
  }))

  it('goes over a gap between chips and over an empty slot, where a release drops nothing', inPinnedPage(async (page) => {
    const first = await pinChips(page).nth(0).boundingBox()
    const second = await pinChips(page).nth(1).boundingBox()
    const slot = await pinnedCard(page).locator('.ui-slot').first().boundingBox()
    await dragOver(page, 2, { x: first.x + 4, y: first.y + first.height / 2 })
    await lineIs(page, (box) => box !== null, 'a line over a chip')
    await page.mouse.move((first.x + first.width + second.x) / 2, first.y + first.height / 2, { steps: 3 })
    await lineIs(page, (box) => box === null, 'over the gap between chips')
    await page.mouse.move(first.x + 4, first.y + first.height / 2, { steps: 3 })
    await lineIs(page, (box) => box !== null, 'a line over a chip again')
    await page.mouse.move(slot.x + slot.width / 2, slot.y + slot.height / 2, { steps: 3 })
    await lineIs(page, (box) => box === null, 'over an empty slot')
    await page.mouse.up()
  }))

  it('goes when the chip is released off every chip, and the order stays', inPinnedPage(async (page) => {
    const before = await pinChipTexts(page)
    const first = await pinChips(page).nth(0).boundingBox()
    await dragOver(page, 2, { x: first.x + 4, y: first.y + first.height / 2 })
    await lineIs(page, (box) => box !== null, 'a line over a chip')
    await page.mouse.move(first.x + 4, first.y - 20, { steps: 4 })
    await page.mouse.up()
    await lineIs(page, (box) => box === null, 'the line goes with the drag')
    assert.deepEqual(await pinChipTexts(page), before)
  }))

  it('goes when the drag is cancelled with Escape over a chip, and the order stays', inPinnedPage(async (page) => {
    const before = await pinChipTexts(page)
    const first = await pinChips(page).nth(0).boundingBox()
    await dragOver(page, 2, { x: first.x + 4, y: first.y + first.height / 2 })
    await lineIs(page, (box) => box !== null, 'a line over a chip')
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await lineIs(page, (box) => box === null, 'the line goes with the cancelled drag')
    assert.deepEqual(await pinChipTexts(page), before)
  }))

  it('stands horizontal between chips that each have a row to themselves', inPinnedPage(async (page) => {
    await resizePinned(page, 150)
    await settleTo(async () => (await pinChips(page).nth(1).boundingBox()).y > (await pinChips(page).nth(0).boundingBox()).y, true)
    const before = await pinChipTexts(page)
    const first = await pinChips(page).nth(0).boundingBox()
    await dragOver(page, 2, { x: first.x + first.width / 2, y: first.y + 3 })
    await lineIs(page, (box) => box && box.width >= first.width - 2 && box.height <= 6 && box.y + box.height / 2 <= first.y, 'a flat line above the first chip')
    await page.mouse.move(first.x + first.width / 2, first.y + first.height - 3, { steps: 3 })
    await lineIs(page, (box) => box && box.y >= first.y + first.height - 1, 'below the first chip')
    await page.mouse.up()
    await settleTo(() => pinChipTexts(page), [before[0], before[2], before[1]])
  }))

  for (const theme of ['light', 'dark']) {
    it(`is drawn in the accent ring colour in ${theme}`, inPinnedPage(async (page) => {
      await setTheme(page, theme)
      const first = await pinChips(page).nth(0).boundingBox()
      await dragOver(page, 2, { x: first.x + 4, y: first.y + first.height / 2 })
      await lineIs(page, (box) => box !== null, 'a line')
      const [drawn, ring] = await line(page).evaluate((node) => {
        const probe = document.createElement('i')
        probe.style.background = 'var(--ui-accent-ring)'
        node.parentNode.append(probe)
        const ring = getComputedStyle(probe).backgroundColor
        probe.remove()
        return [getComputedStyle(node).backgroundColor, ring]
      })
      await page.mouse.up()
      assert.equal(drawn, ring)
    }))
  }
})

describe('dragging a chip', () => {
  it('moves it, Z selects the moved tool, and the order survives a reload', inPinnedPage(async (page) => {
    const before = await pinChipTexts(page)
    const third = pinChips(page).nth(2)
    const first = pinChips(page).nth(0)
    const box = await first.boundingBox()
    await third.dragTo(first, { targetPosition: { x: 2, y: box.height / 2 } })
    const after = [before[2], before[0], before[1]]
    await settleTo(() => pinChipTexts(page), after)
    await page.keyboard.press('KeyZ')
    await waitForTool(page, await toolNamed(page, before[2]))
    assert.equal((await pinsSaved(page)).length, 3)
    await page.reload()
    await waitForDesk(page)
    await settleTo(() => pinChipTexts(page), after)
  }))
})
