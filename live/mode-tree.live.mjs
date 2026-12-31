import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { afterChange, currentTool, openSolvePage, setTool, useBrowser } from './page.mjs'
import { settleTo } from './settle.mjs'
import { newBoardSolveLink } from './boards.mjs'

const browser = useBrowser()

describe('the Mode card tree', () => {
  let opened
  before(async () => { opened = await openSolvePage(browser(), await newBoardSolveLink(browser())) })
  after(async () => { await opened?.context.close() })

  const mode = () => opened.page.getByRole('region', { name: 'Mode' })
  const search = () => mode().getByRole('combobox', { name: 'Tool' })
  const tree = () => mode().getByRole('tree', { name: 'Tools' })
  const item = (name, level) => tree().getByRole('treeitem', { name, exact: true, ...(level ? { level } : {}) })
  const openTo = (name) => mode().getByRole('button', { name, exact: true }).click()

  const outline = () => tree().locator('[role=treeitem]').evaluateAll((rows) => rows.map((row) => ({
    name: [...row.querySelectorAll('.ui-tname, .ui-tpenpa')].map((part) => part.textContent).join(' '),
    level: Number(row.getAttribute('aria-level')),
    expanded: row.getAttribute('aria-expanded'),
    hidden: row.closest('[hidden]') !== null
  })))
  const visibleNames = async () => (await outline()).filter((row) => !row.hidden).map((row) => row.name)

  // The picker's open state outlives one opening, so the folds of an earlier test are cleared first.
  async function reopen (tool = { mode: 'surface' }) {
    await opened.page.keyboard.press('Escape')
    await search().click()
    await openTo('Groups')
    await opened.page.keyboard.press('Escape')
    await setTool(opened.page, tool)
    await search().click()
  }

  it('shows groups, modes and sub-modes as a tree, every engine tool a leaf', async () => {
    await reopen()
    await openTo('Everything')
    const rows = await outline()
    const tools = await opened.page.evaluate(() => engine.listTools().length)
    const leaves = rows.filter((row) => row.expanded === null)
    assert.equal(leaves.length, tools, 'one leaf per tool')
    assert.deepEqual(rows.filter((row) => row.level === 1).map((row) => row.name), [
      'Shading and colour', 'Lines through cells', 'Edges and walls', 'Numbers and letters', 'Symbols and marks', 'Objects and cages', 'Moving things'
    ])
    for (const row of rows.filter((r) => r.expanded !== null)) assert.equal(row.expanded, 'true', `${row.name} is open after Open to Everything`)
    const levelsOf = (from, to) => rows.slice(rows.findIndex((r) => r.name === from), rows.findIndex((r) => r.name === to)).map((r) => r.level)
    assert.equal(Math.max(...levelsOf('Symbols and marks', 'Objects and cages')), 4, 'Symbols and marks is four levels deep')
    assert.equal(Math.max(...levelsOf('Shading and colour', 'Symbols and marks')), 3, 'the groups before it keep three')
    assert.equal(Math.max(...levelsOf('Objects and cages', 'Moving things')), 3, 'the groups after it keep three')
    await opened.page.keyboard.press('Escape')
  })

  it('fades its last row only while it can scroll further (#940)', async () => {
    await reopen()
    const list = mode().locator('.ui-list')
    const fade = () => list.evaluate((node) => getComputedStyle(node, '::after').content)
    assert.equal(await fade(), 'none', 'the folded tree fits')
    await openTo('Everything')
    await settleTo(fade, '""', 'the whole tree scrolls')
    await list.evaluate((node) => { node.scrollTop = node.scrollHeight })
    await settleTo(fade, 'none', 'at the foot there is nothing more')
    await opened.page.keyboard.press('Escape')
  })

  it('opens the current tool\'s branch and nothing else', async () => {
    await reopen({ mode: 'line', submode: '2' })
    assert.equal(await item('Lines through cells').getAttribute('aria-expanded'), 'true')
    assert.equal(await item('Line', 2).getAttribute('aria-expanded'), 'true')
    assert.equal(await item('Diagonal line (Diagonal)').getAttribute('aria-selected'), 'true')
    assert.equal(await item('Edges and walls').getAttribute('aria-expanded'), 'false')
    assert.equal(await item('Shading and colour').getAttribute('aria-expanded'), 'false')
    assert.deepEqual((await outline()).filter((row) => row.expanded === 'true').map((row) => row.name), ['Lines through cells', 'Line'])
    await opened.page.keyboard.press('Escape')
  })

  it('opens and closes a group and a mode on a click', async () => {
    await reopen()
    await item('Edges and walls').click()
    assert.equal(await item('Edges and walls').getAttribute('aria-expanded'), 'true')
    await item('Edge', 2).click()
    assert.equal(await item('Edge', 2).getAttribute('aria-expanded'), 'true')
    assert.equal((await visibleNames()).includes('Clear grid lines (Erase)'), true, 'the Edge mode shows its sub-modes')
    await item('Edge', 2).click()
    assert.equal(await item('Edge', 2).getAttribute('aria-expanded'), 'false')
    assert.equal((await visibleNames()).includes('Clear grid lines (Erase)'), false)
    await item('Edges and walls').click()
    assert.equal(await item('Edges and walls').getAttribute('aria-expanded'), 'false')
    assert.equal((await currentTool(opened.page)).mode, 'surface', 'folding picks nothing')
    await opened.page.keyboard.press('Escape')
  })

  it('opens and closes with Right and Left, and moves with Up, Down, Home and Left to the parent', async () => {
    const { page } = opened
    const focused = () => page.evaluate(() => [...document.activeElement.querySelectorAll('.ui-tname, .ui-tpenpa')].map((part) => part.textContent).join(' '))
    await reopen()
    await search().press('ArrowDown')
    assert.equal(await focused(), 'Shade cells (Surface)', 'Down from the field enters the tree at the current tool')
    await page.keyboard.press('Home')
    assert.equal(await focused(), 'Shading and colour')
    await page.keyboard.press('ArrowLeft')
    assert.equal(await item('Shading and colour').getAttribute('aria-expanded'), 'false')
    await page.keyboard.press('ArrowDown')
    assert.equal(await focused(), 'Lines through cells')
    await page.keyboard.press('ArrowRight')
    assert.equal(await item('Lines through cells').getAttribute('aria-expanded'), 'true')
    await page.keyboard.press('ArrowRight')
    assert.equal(await focused(), 'Line', 'Right on an open group enters it')
    await page.keyboard.press('ArrowRight')
    assert.equal(await item('Line', 2).getAttribute('aria-expanded'), 'true')
    await page.keyboard.press('ArrowLeft')
    assert.equal(await item('Line', 2).getAttribute('aria-expanded'), 'false')
    await page.keyboard.press('ArrowLeft')
    assert.equal(await focused(), 'Lines through cells', 'Left on a closed mode goes to its group')
    await page.keyboard.press('ArrowLeft')
    assert.equal(await item('Lines through cells').getAttribute('aria-expanded'), 'false')
    await page.keyboard.press('ArrowUp')
    assert.equal(await focused(), 'Shading and colour')
    await page.keyboard.press('Escape')
  })

  it('folds the whole tree to a level with the Open to buttons', async () => {
    await reopen()
    await openTo('Groups')
    assert.equal((await outline()).filter((r) => r.expanded === 'true').length, 0)
    assert.equal((await visibleNames()).length, 7, 'seven groups show')
    await openTo('Modes')
    const rows = await outline()
    assert.equal(rows.filter((r) => r.level === 1 && r.expanded !== 'true').length, 0, 'every group is open')
    const modesShown = await visibleNames()
    assert.ok(modesShown.includes('Line'), `Line shows: ${modesShown}`)
    assert.equal(modesShown.includes('Diagonal line (Diagonal)'), false, 'its sub-modes stay folded')
    assert.ok(modesShown.includes('Shapes') && modesShown.includes('Circle') && modesShown.includes('Bulbs + dots (Akari)'), `Symbols and marks shows its subgroups and their symbols: ${modesShown}`)
    assert.equal(modesShown.includes('Circle XS'), false, 'the sizes stay folded')
    await openTo('Everything')
    assert.ok((await visibleNames()).includes('Circle XS'), 'Everything shows the sizes')
    await opened.page.keyboard.press('Escape')
  })

  it('filters to matching leaves with their ancestors open, and clearing restores the open state', async () => {
    const { page } = opened
    await reopen({ mode: 'number', submode: '1' })
    await item('Edges and walls').click()
    const before = await outline()
    await search().fill('Diagonal')
    const names = await visibleNames()
    assert.deepEqual(['Lines through cells', 'Line', 'Diagonal line (Diagonal)', 'Edges and walls', 'Edge', 'Diagonal edge line (Diagonal)'].filter((n) => !names.includes(n)), [], `ancestors and leaves show: ${names}`)
    assert.equal(names.includes('Wall'), false, 'a non-matching sibling is hidden')
    assert.equal(names.includes('Numbers and letters'), false, 'a group with no match is hidden')
    assert.equal(await item('Line', 2).getAttribute('aria-expanded'), 'true')
    assert.equal(await tree().getByRole('treeitem', { name: /\(Diagonal\)$/ }).count(), 2, 'Line and Edge each have one')
    await search().fill('')
    assert.deepEqual(await outline(), before, 'the open and closed branches come back as before')
    await search().fill('zzzz')
    assert.equal(await tree().getByRole('treeitem').count(), 0, 'nothing matches')
    assert.equal(await mode().getByText('No tool matches.').count(), 1)
    await page.keyboard.press('Escape')
  })

  it('shows a group\'s other tools only when no tool\'s own name matches the search', async () => {
    await reopen()
    const found = () => tree().locator('[role=treeitem]:not([aria-expanded])').evaluateAll((rows) => rows.filter((row) => !row.closest('[hidden]')).map((row) => row.querySelector('.ui-tname').textContent).sort())
    await search().fill('cage')
    assert.deepEqual(await found(), ['Frame lines', 'Free cage lines', 'Killer'])
    await search().fill('objects and cages')
    assert.equal((await found()).includes('Thermometer'), true, 'no tool is named so, so the group lists its tools')
    await opened.page.keyboard.press('Escape')
  })

  it('keeps a click on a branch from changing the open state while a search holds the tree open, and the Open to row steps aside', async () => {
    const { page } = opened
    await reopen()
    await search().fill('Diagonal')
    await item('Lines through cells').click()
    assert.equal(await item('Lines through cells').getAttribute('aria-expanded'), 'true', 'a search keeps its matches open')
    for (const name of ['Groups', 'Modes', 'Everything']) {
      assert.equal(await mode().getByRole('button', { name, exact: true }).isVisible(), false, `${name} steps aside for the search`)
    }
    await search().fill('')
    assert.equal(await item('Lines through cells').getAttribute('aria-expanded'), 'false', 'the click during the search folded nothing, opened nothing')
    await page.keyboard.press('Escape')
  })

  it('keeps the focus in the search field when a row is pressed with the mouse', async () => {
    await reopen()
    await item('Lines through cells').click()
    assert.equal(await opened.page.evaluate(() => document.activeElement.getAttribute('role')), 'combobox')
    await opened.page.keyboard.press('Escape')
  })

  it('picks the best match with Enter in the field, and nothing from an empty one', async () => {
    await reopen()
    await search().fill('Helper (x)')
    await search().press('Enter')
    assert.deepEqual([(await currentTool(opened.page)).mode, (await currentTool(opened.page)).submode], ['line', '4'], 'Line comes before Edge')
    await reopen({ mode: 'number', submode: '7' })
    await search().press('Enter')
    assert.equal((await currentTool(opened.page)).mode, 'number', 'an empty field picks nothing')
    await opened.page.keyboard.press('Escape')
  })

  it('finds a tool by what Penpa+ calls it and by its description, and a symbol by its size', async () => {
    await reopen()
    await search().fill('Black / dot')
    assert.deepEqual(await visibleNames(), ['Shading and colour', 'Shade + dot (Black / dot)'])
    await search().fill('circle xs')
    assert.equal((await visibleNames()).includes('Circle XS'), true)
    await search().fill('genre kakuro')
    assert.equal((await visibleNames()).includes('Kakuro clue box'), true, 'a group or subgroup name finds the tools under it')
    await opened.page.keyboard.press('Escape')
  })

  it('finds a renamed symbol by its old words, its new name and Penpa+\'s own name', async () => {
    const row = (submode) => tree().locator(`[role=treeitem][data-submode="${submode}"]:visible`)
    const renamed = {
      arrow_B_B: ['Arrow, fat black', 'fat black'],
      arrow_N_G: ['Arrow, thin grey', 'thin grey'],
      arrow_tri_W: ['Arrow, triangle white', 'triangular white'],
      bars_G: ['Bars, grey', 'bars gray']
    }
    await reopen()
    for (const [submode, [name, oldWords]] of Object.entries(renamed)) {
      for (const text of [oldWords, name.toLowerCase(), submode]) {
        await search().fill(text)
        // Some new words also sit on the row's branches, so the row is held to its own name too.
        assert.deepEqual(await row(submode).locator('.ui-tname').allTextContents(), [name], `"${text}" finds ${submode}`)
      }
    }
    await opened.page.keyboard.press('Escape')
  })

  it('finds the thin arrows, and no other tool, by "notched"', async () => {
    await reopen()
    await search().fill('notched')
    assert.deepEqual(await tree().locator('[role=treeitem][data-mode]:visible .ui-tname').allTextContents(), ['Arrow, thin black', 'Arrow, thin grey', 'Arrow, thin white'])
    assert.equal(await tree().locator('[role=treeitem][data-submode=arrow_N_G]:visible').getAttribute('title'), 'Notched arrow: shape at the cursor; a digit or a picture picks its version.')
    await opened.page.keyboard.press('Escape')
  })

  it('finds a symbol by words its sub-mode name holds, and credits no hint to Penpa+ for words that may be ours', async () => {
    await reopen()
    await search().fill('segment digits black')
    const row = tree().locator('[role=treeitem][data-submode="degital_B"]:visible')
    assert.equal(await row.count(), 1)
    assert.equal(await row.locator('.ui-tmatch').isVisible(), false)
    const submodeName = await opened.page.evaluate(() => engine.listTools().find((tool) => tool.submode === 'degital_B').submodeName)
    assert.match(submodeName, /^Segment digits /, 'the group has one name, in the engine\'s list too')
    await opened.page.keyboard.press('Escape')
  })

  it('lists Surface as "Shade cells (Surface)", finds it by "shade" as well as by "Surface", and Enter picks it', async () => {
    await reopen({ mode: 'line', submode: '1' })
    for (const typed of ['shade', 'Surface']) {
      await search().fill(typed)
      assert.equal(await item('Shade cells (Surface)').count(), 1, `"${typed}" finds Surface under its plain name and Penpa+'s`)
      assert.equal(await tree().locator('[role=treeitem][data-mode=surface]:visible').locator('.ui-tname, .ui-tpenpa').allTextContents().then((parts) => parts.join(' ')), 'Shade cells (Surface)')
    }
    for (const typed of ['shade', 'Shade cells']) {
      await reopen({ mode: 'line', submode: '1' })
      await search().fill(typed)
      await search().press('Enter')
      assert.equal((await currentTool(opened.page)).mode, 'surface', `Enter on "${typed}" picks Surface`)
    }
    await opened.page.keyboard.press('Escape')
  })

  it('finds the row under Line, which reads without "Line", by the full name "line normal"', async () => {
    await reopen()
    await search().fill('line normal')
    const row = tree().locator('[role=treeitem][data-mode=line][data-submode="1"]:visible')
    assert.equal(await row.count(), 1)
    assert.equal(await row.locator('.ui-tname').textContent(), 'Normal', 'the plain name "Line" is the branch\'s own, so the row shows only Normal')
    assert.equal(await row.locator('.ui-tpenpa').count(), 0)
    await opened.page.keyboard.press('Escape')
  })

  it('ranks a match on a tool\'s own label above a match on its description, and "center" and "pencil" find tools', async () => {
    const picked = async (typed) => {
      await reopen()
      await search().fill(typed)
      await search().press('Enter')
      const tool = await currentTool(opened.page)
      return [tool.mode, tool.submode]
    }
    assert.deepEqual(await picked('sudoku corner'), ['sudoku', '2'], '"sudoku corner" picks Sudoku Corner marks')
    assert.deepEqual(await picked('centre'), ['sudoku', '3'], '"centre" picks Sudoku Centre marks, not a tool that only mentions centres')
    assert.deepEqual(await picked('center'), ['sudoku', '3'], '"center" is "centre"')
    await reopen()
    await search().fill('pencil')
    const found = await tree().locator('[role=treeitem][data-mode=sudoku]:visible').evaluateAll((rows) => rows.map((row) => row.getAttribute('data-submode')))
    assert.deepEqual(found, ['2', '3'], '"pencil" finds both pencil-mark tools')
    await opened.page.keyboard.press('Escape')
  })

  it('highlights the row Enter picks while a search is typed, and the current tool is only bold', async () => {
    await reopen({ mode: 'line', submode: '1' })
    await search().fill('e')
    const best = tree().locator('[role=treeitem].ui-tbest')
    assert.equal(await best.count(), 1, 'exactly one row is highlighted')
    assert.equal(await search().getAttribute('aria-activedescendant'), await best.getAttribute('id'), 'the field names the highlighted row')
    const expected = [await best.getAttribute('data-mode'), await best.getAttribute('data-submode')]
    await search().press('Enter')
    const tool = await currentTool(opened.page)
    assert.deepEqual([tool.mode, tool.submode ?? ''], expected, 'Enter picks the highlighted row')
    const look = (row) => row.evaluate((r) => ({ fill: getComputedStyle(r).backgroundColor, weight: getComputedStyle(r).fontWeight }))
    const current = tree().locator('[role=treeitem][aria-selected=true]')
    await reopen({ mode: 'line', submode: '2' })
    await search().fill('line')
    assert.notEqual(await current.getAttribute('data-submode'), await best.getAttribute('data-submode'), 'the current tool is not the highlighted one here')
    assert.deepEqual(await look(current), { fill: 'rgba(0, 0, 0, 0)', weight: '700' }, 'the current tool is bold with no fill while searching')
    await reopen({ mode: 'line', submode: '1' })
    await search().fill('sudoku corner')
    assert.equal(await best.getAttribute('data-submode'), '2', 'the highlight is the best match, not the tree\'s first')
    await search().press('Enter')
    assert.equal((await currentTool(opened.page)).submode, '2', 'Enter follows the highlight')
    await reopen({ mode: 'line', submode: '1' })
    assert.equal(await tree().locator('.ui-tbest').count(), 0, 'no highlight without a search')
    await search().fill('e')
    await opened.page.keyboard.press('Escape')
    assert.equal(await search().getAttribute('aria-activedescendant'), null, 'a closed list is not pointed at')
  })

  const shownLeaves = () => tree().locator('[role=treeitem][data-mode]:visible')
  const toolKeyOf = (row) => row.evaluate((r) => [r.dataset.mode, r.dataset.submode])
  const highlighted = () => tree().locator('[role=treeitem].ui-tbest')
  const highlightedName = () => highlighted().getAttribute('aria-label')
  // A row looks lit by a fill or a drawn outline; the current tool's bold alone does not count.
  const litRows = () => tree().locator('[role=treeitem]:visible').evaluateAll((rows) => rows.filter((row) => {
    const style = getComputedStyle(row)
    return style.backgroundColor !== 'rgba(0, 0, 0, 0)' || style.outlineStyle !== 'none'
  }).map((row) => row.id))
  const assertOneLit = async (message) => {
    const id = await search().getAttribute('aria-activedescendant')
    assert.deepEqual(await litRows(), [id], message)
  }

  it('puts the best match for the typed text first, own name before subgroup and group, and Enter picks it', async () => {
    for (const [typed, first, tool] of [
      ['cage', 'Killer', ['cage', '1']],
      ['killer', 'Killer', ['cage', '1']],
      ['thermo', 'Thermometer (Thermo)', ['special', 'thermo']],
      ['arrow', 'Arrow, fat black', ['symbol', 'arrow_B_B']],
      ['line', 'Normal', ['line', '1']]
    ]) {
      await reopen()
      await search().fill(typed)
      assert.equal(await highlightedName(), first, `"${typed}" highlights`)
      assert.deepEqual(await toolKeyOf(shownLeaves().first()), tool, `"${typed}" lists it first`)
      await search().press('Enter')
      const now = await currentTool(opened.page)
      assert.deepEqual([now.mode, now.submode ?? ''], tool, `Enter on "${typed}"`)
    }
  })

  it('orders the rows by the match, moving a group up with its best tool, and restores the tree when cleared', async () => {
    await reopen()
    await openTo('Everything')
    const unsearched = await outline()
    await search().fill('cage')
    const names = await visibleNames()
    assert.deepEqual(names.slice(0, 3), ['Objects and cages', 'Cage', 'Killer'])
    assert.equal(names.indexOf('Free cage lines (Free)') < names.indexOf('Frame lines'), true, `a shown name before a hidden one: ${names}`)
    assert.equal(names.indexOf('Objects and cages') < names.indexOf('Symbols and marks'), true, `a group moves up with its best tool: ${names}`)
    await search().fill('symbols')
    assert.deepEqual((await visibleNames()).slice(0, 2), ['Symbols and marks', 'Genre symbols'], 'a subgroup\'s match comes before the group\'s alone')
    await search().fill('symbol')
    assert.deepEqual((await visibleNames()).slice(0, 2), ['Symbols and marks', 'Genre symbols'], 'a mode name every sub-mode shares is no tool\'s own name')
    await search().fill('age lines')
    assert.equal(await highlightedName(), 'Free cage lines (Free)', 'a shown name holding the text beats a hidden Penpa+ name holding it')
    await search().fill('')
    assert.deepEqual(await outline(), unsearched)
    await opened.page.keyboard.press('Escape')
  })

  it('moves the one highlight from tool to tool with the arrows, and Enter picks it', async () => {
    await reopen()
    await search().fill('thermo')
    await assertOneLit('after typing')
    await search().press('ArrowDown')
    assert.equal(await highlightedName(), 'Thermometer, no bulb (No Bulb Thermo)')
    await assertOneLit('after Down')
    await search().press('ArrowDown')
    assert.equal(await highlightedName(), 'Thermometer, no bulb (No Bulb Thermo)', 'Down stops at the last tool')
    await search().press('ArrowUp')
    await search().press('ArrowUp')
    assert.equal(await highlightedName(), 'Thermometer (Thermo)', 'Up stops at the first tool')
    await search().press('ArrowDown')
    await search().press('Enter')
    assert.equal((await currentTool(opened.page)).submode, 'nobulbthermo')
  })

  it('skips headings with the arrows', async () => {
    await reopen()
    await search().fill('diagonal')
    const rows = await shownLeaves().evaluateAll((all) => all.map((row) => row.id))
    assert.deepEqual(await shownLeaves().evaluateAll((all) => all.map((row) => row.dataset.mode)), ['line', 'lineE'], 'two tools with headings between them')
    const walked = [await search().getAttribute('aria-activedescendant')]
    for (let i = 1; i < rows.length; i++) {
      await search().press('ArrowDown')
      walked.push(await search().getAttribute('aria-activedescendant'))
    }
    assert.deepEqual(walked, rows, 'with the focus in the field')
    await search().press('Tab')
    const walkedBack = [await search().getAttribute('aria-activedescendant')]
    for (let i = 1; i < rows.length; i++) {
      await opened.page.keyboard.press('ArrowUp')
      walkedBack.push(await search().getAttribute('aria-activedescendant'))
    }
    assert.deepEqual(walkedBack, [...rows].reverse(), 'with the focus in the tree')
    for (const key of ['ArrowLeft', 'ArrowRight']) {
      await opened.page.keyboard.press(key)
      assert.equal(await opened.page.evaluate(() => document.activeElement.id), rows[0], `${key} leaves the focus on the tool`)
    }
    await opened.page.keyboard.press('Escape')
  })

  it('shows one highlight under the pointer and with the focus moved into the tree', async () => {
    await reopen()
    await search().fill('thermo')
    await item('Thermometer, no bulb (No Bulb Thermo)').hover()
    await assertOneLit('under the pointer')
    await search().press('Tab')
    await assertOneLit('focus in the tree')
    await opened.page.keyboard.press('ArrowDown')
    assert.equal(await highlightedName(), 'Thermometer, no bulb (No Bulb Thermo)')
    assert.equal(await opened.page.evaluate(() => document.activeElement.classList.contains('ui-tbest')), true, 'the focus goes with the highlight')
    await assertOneLit('after Down in the tree')
    await opened.page.keyboard.press('Enter')
    assert.equal((await currentTool(opened.page)).submode, 'nobulbthermo')
  })

  it('pins the highlighted row with Shift+Enter in the field, and picks nothing', async () => {
    await reopen()
    await search().fill('thermo')
    await search().press('ArrowDown')
    const pinned = () => highlighted().getByRole('button', { name: /^(Pin|Unpin)/ }).getAttribute('aria-pressed')
    assert.equal(await pinned(), 'false')
    await search().press('Shift+Enter')
    assert.equal(await pinned(), 'true')
    assert.equal(await search().getAttribute('aria-expanded'), 'true', 'the list stays open')
    assert.equal((await currentTool(opened.page)).mode, 'surface')
    await search().press('Shift+Enter')
    assert.equal(await pinned(), 'false')
    await opened.page.keyboard.down('Shift')
    await opened.page.keyboard.down('Enter')
    await opened.page.keyboard.down('Enter')
    await opened.page.keyboard.up('Enter')
    await opened.page.keyboard.up('Shift')
    assert.equal(await pinned(), 'true', 'a held key pins once')
    await search().press('Shift+Enter')
    await opened.page.keyboard.press('Escape')
  })

  it('scrolls the list back to the best match when a search is typed', async () => {
    await reopen()
    await openTo('Everything')
    await opened.page.keyboard.press('Escape')
    await setTool(opened.page, { mode: 'special', submode: 'thermo' })
    await search().click()
    const scrolled = () => mode().locator('.ui-list').evaluate((list) => list.scrollTop)
    assert.equal(await scrolled() > 0, true, 'the list opens scrolled to a tool far down')
    await search().fill('e')
    assert.equal(await scrolled(), 0)
    await opened.page.keyboard.press('Escape')
  })

  it('highlights nothing when the focus moves into an unsearched tree', async () => {
    await reopen()
    await search().press('ArrowDown')
    assert.equal(await tree().locator('.ui-tbest').count(), 0)
    assert.equal(await search().getAttribute('aria-activedescendant'), null)
    await opened.page.keyboard.press('Escape')
  })

  it('sends a letter typed in the tree back to the search field', async () => {
    await reopen()
    await search().fill('e')
    await search().press('ArrowDown')
    await opened.page.keyboard.press('Backspace')
    assert.equal(await search().inputValue(), '', 'Backspace in the tree edits the field')
    await search().fill('e')
    await search().press('ArrowDown')
    await opened.page.keyboard.type('x')
    assert.equal(await search().inputValue(), 'ex')
    await opened.page.keyboard.press('Escape')
  })

  it('hides the Open to row while a search is typed', async () => {
    await reopen()
    assert.equal(await mode().getByRole('button', { name: 'Modes', exact: true }).isVisible(), true)
    await search().fill('line')
    assert.equal(await mode().getByRole('button', { name: 'Modes', exact: true }).isVisible(), false)
    await search().fill('')
    assert.equal(await mode().getByRole('button', { name: 'Modes', exact: true }).isVisible(), true)
    await opened.page.keyboard.press('Escape')
  })

  const lineX = 'Line + edge × (Line x)'
  const edgeSub = () => tree().locator('[role=treeitem][data-submode=edgesub]:visible')

  it('finds a tool by an old Penpa+ name typed with other spacing and case', async () => {
    await reopen()
    for (const typed of ['linex', 'line x', 'Line X', 'LineX']) {
      await search().fill(typed)
      assert.equal(await item(lineX).count(), 1, `"${typed}" finds the Line x composite tool`)
    }
    await opened.page.keyboard.press('Escape')
  })

  it('says which old name matched, and adds no hint when the row\'s own label holds the typed name', async () => {
    await reopen()
    const hint = item(lineX).locator('.ui-tmatch')
    await search().fill('linex')
    assert.equal(await hint.textContent(), 'Penpa+: linex', 'the row says which old name matched, here the internal one')
    await search().fill('line x')
    assert.equal(await hint.isVisible(), false, 'the row\'s own label holds the typed name, so it needs no hint')
    await opened.page.keyboard.press('Escape')
  })

  it('finds a label typed without its separators, with no hint', async () => {
    await reopen()
    await search().fill('edgeauxline')
    assert.equal(await edgeSub().count(), 1, 'a loose match finds the label')
    assert.equal(await edgeSub().locator('.ui-tmatch').isVisible(), false, 'its own label holds it')
    await opened.page.keyboard.press('Escape')
  })

  it('finds a tool by the plain name of what Penpa+ labels otherwise', async () => {
    await reopen()
    await search().fill('shade')
    assert.equal(await tree().locator('[role=treeitem][data-submode=blpo]:visible').count(), 1, '"shade" still finds the tool Penpa+ labels Black / dot')
    await search().fill('bridges')
    assert.equal(await tree().locator('[role=treeitem][data-submode=hashi]:visible').count(), 1, 'the plain name "Bridges" finds the tool Penpa+ labels Hashi')
    await opened.page.keyboard.press('Escape')
  })

  it('ignores punctuation inside a typed word', async () => {
    await reopen()
    await search().fill('c(o)m-bi')
    assert.equal(await item(lineX).count(), 1, 'punctuation inside a typed word is ignored')
    await opened.page.keyboard.press('Escape')
  })

  it('finds the sub-modes of an internal mode name', async () => {
    await reopen()
    await search().fill('combi')
    assert.equal(await item(lineX).count(), 1, 'the internal mode name finds its sub-modes')
    await opened.page.keyboard.press('Escape')
  })

  it('finds a sub-mode label without its space and brackets', async () => {
    await reopen()
    await search().fill('helperx')
    await search().press('Enter')
    assert.deepEqual([(await currentTool(opened.page)).mode, (await currentTool(opened.page)).submode], ['line', '4'], 'the sub-mode label "Helper (x)" is found without its space and brackets')
  })

  it('finds a tool by an internal sub-mode name, and hints it', async () => {
    await reopen()
    await search().fill('edgesub')
    assert.equal(await edgeSub().count(), 1, 'an internal sub-mode name (label "Edge/Aux line") finds its tool')
    assert.equal(await edgeSub().locator('.ui-tmatch').textContent(), 'Penpa+: edgesub')
    await opened.page.keyboard.press('Escape')
  })

  it('does not match a word across two names', async () => {
    await reopen()
    await search().fill('compositelinex')
    assert.equal(await tree().getByRole('treeitem').count(), 0, 'a word does not match across two names')
    await opened.page.keyboard.press('Escape')
  })

  it('does not take a radio\'s bare digit value for a name', async () => {
    await reopen()
    await search().fill('3')
    assert.equal(await tree().getByRole('treeitem').count(), 0, 'a radio\'s bare digit value is not a name')
    await opened.page.keyboard.press('Escape')
  })

  it('searches a word of symbols as typed', async () => {
    await reopen()
    await search().fill('×')
    assert.equal(await item(lineX).count(), 1, 'a word of symbols still searches as typed')
    const shown = await tree().locator('[role=treeitem][data-mode]').evaluateAll((rows) => rows.filter((row) => !row.closest('[hidden]')).length)
    assert.equal(shown < 40, true, 'a word of symbols filters instead of showing every tool')
    await opened.page.keyboard.press('Escape')
  })

  it('shows no match hint when the row already shows the match, or when nothing is searched', async () => {
    await reopen()
    await search().fill('Diagonal')
    assert.equal(await tree().locator('.ui-tmatch:not([hidden])').count(), 0, 'a match the row already shows adds no hint')
    await search().fill('')
    assert.equal(await tree().locator('.ui-tmatch:not([hidden])').count(), 0, 'no hint without a search')
    await opened.page.keyboard.press('Escape')
  })

  it('picks a leaf with a click, sets the tool and returns focus to the board', async () => {
    const { page } = opened
    await reopen()
    await item('Lines through cells').click()
    await item('Line', 2).click()
    await item('Free line (Free)').click()
    assert.equal((await currentTool(page)).submode, '3')
    await settleTo(() => page.evaluate(() => document.activeElement === document.body), true)
    assert.equal(await search().getAttribute('aria-expanded'), 'false')
    assert.equal(await search().inputValue(), 'Line Free', 'the field names the tool again')
  })

  it('picks with the keyboard: Enter on a row, and Enter in the field picks the best match', async () => {
    const { page } = opened
    await reopen()
    await search().fill('Diagonal line')
    await search().press('Enter')
    assert.equal((await currentTool(page)).submode, '2')
    await reopen({ mode: 'surface' })
    await search().press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    assert.equal((await currentTool(page)).mode, 'multicolor', 'Down from Shade cells, then Enter, picks Colour selected cells')
  })

  it('leaves its rows in place when the engine changes, so a click lands', async () => {
    const { page } = opened
    await reopen()
    await item('Lines through cells').click()
    await item('Line', 2).click()
    await item('Lines through cells').evaluate((row) => { row.dataset.kept = 'yes' })
    await setTool(page, { mode: 'line', submode: '3' })
    await afterChange(page)
    await afterChange(page)
    assert.equal(await item('Free line (Free)').getAttribute('aria-selected'), 'true', 'the tree followed the change')
    assert.equal(await item('Lines through cells').getAttribute('data-kept'), 'yes')
    await page.keyboard.press('Escape')
  })

  it('marks the tool set from outside as selected', async () => {
    await setTool(opened.page, { mode: 'number', submode: '7' })
    await search().click()
    assert.equal(await item('Candidates').getAttribute('aria-selected'), 'true')
    assert.equal(await item('Normal').first().getAttribute('aria-selected'), 'false')
    await opened.page.keyboard.press('Escape')
  })
})

describe('Symbols and marks in the tree', () => {
  let opened
  before(async () => { opened = await openSolvePage(browser(), await newBoardSolveLink(browser())) })
  after(async () => { await opened?.context.close() })

  const mode = () => opened.page.getByRole('region', { name: 'Mode' })
  const tree = () => mode().getByRole('tree', { name: 'Tools' })
  const childrenOf = (name) => tree().locator('[role=treeitem]').evaluateAll((rows, parent) => {
    const names = rows.map((row) => ({ name: [...row.querySelectorAll('.ui-tname, .ui-tpenpa')].map((part) => part.textContent).join(' '), level: Number(row.getAttribute('aria-level')) }))
    const at = names.findIndex((row) => row.name === parent)
    const out = []
    for (const row of names.slice(at + 1)) {
      if (row.level <= names[at].level) break
      if (row.level === names[at].level + 1) out.push(row.name)
    }
    return out
  }, name)

  before(async () => {
    await mode().getByRole('combobox', { name: 'Tool' }).click()
    await mode().getByRole('button', { name: 'Everything', exact: true }).click()
  })

  it('has the five subgroups in order', async () => {
    assert.deepEqual(await childrenOf('Symbols and marks'), ['Solving marks', 'Shapes', 'Arrows', 'Signs and small marks', 'Genre symbols'])
  })

  it('files each subgroup\'s symbols, with sizes and colours a level below', async () => {
    assert.deepEqual(await childrenOf('Solving marks'), [
      'Black + white circles (Yin-Yang)', 'Ship pieces + water (Battleship)', 'Stars + × (Star Battle)', 'Tents + × (Tent)', 'Magnet poles + − (Magnets)',
      'Mines + × (Minesweeper)', 'One or two mines + × (DoubleMines)', 'Bulbs + dots (Akari)'
    ])
    assert.deepEqual(await childrenOf('Shapes'), [
      'Circle', 'Square', 'Diamond', 'Triangle up', 'Triangle down', 'Triangle left', 'Triangle right', 'Hexagon, point up', 'Hexagon, flat'
    ])
    assert.deepEqual(await childrenOf('Circle'), ['Circle L', 'Circle M', 'Circle S', 'Circle XS'])
    assert.deepEqual(await childrenOf('Square'), ['Square XL', 'Square L', 'Square M', 'Square S', 'Square XS'])
    assert.deepEqual(await childrenOf('Arrows'), [
      'Arrow, fat', 'Arrow, thin', 'Arrow, triangle', 'Edge arrows', 'Arrow, graphic', 'Arrow, graphic, in a circle', 'Arrow, short and fat',
      'Arrow, small', 'Arrow cross', 'Arrows, 8-way', 'Arrow tips', 'Arrows in cells (Arrows)'
    ])
    assert.deepEqual(await childrenOf('Arrow, fat'), ['Arrow, fat black', 'Arrow, fat grey', 'Arrow, fat white'])
    assert.deepEqual(await childrenOf('Edge arrows'), ['Edge arrows, black', 'Edge arrows, grey', 'Edge arrows, green'])
    assert.deepEqual(await childrenOf('Signs and small marks'), [
      '○ △ □ ×', 'Cross arms', 'Lines in a cell', 'Frame lines', 'Bars', 'Corner triangles', 'Maths signs', 'Inequality signs', 'Segment digits'
    ])
    assert.deepEqual(await childrenOf('Segment digits'), ['Segment digit, black', 'Segment digit, green', 'Segment digit, grey', 'Segment digit, outline'])
    assert.deepEqual(await childrenOf('Ship'), ['Battleship Black', 'Battleship Grey', 'Battleship White', 'Ship, curvy, black', 'Ship, curvy, grey', 'Ship, curvy, white'])
    assert.deepEqual((await childrenOf('Genre symbols')).slice(0, 3), ['Ship', 'Kakuro clue box', 'Trees, tents, water, fish'])
  })

  it('picks a size from the fourth level', async () => {
    const sizes = tree().getByRole('treeitem', { level: 4 })
    await sizes.filter({ hasText: /^Circle XS$/ }).first().click()
    assert.deepEqual((await currentTool(opened.page)).submode, 'circle_SS')
  })
})

describe('the tree on a board with pins', () => {
  let opened
  before(async () => { opened = await openSolvePage(browser(), await newBoardSolveLink(browser(), ['Line Normal', 'Sudoku Corner'])) })
  after(async () => { await opened?.context.close() })

  it('keeps its keys from the board: Enter on a row picks that row, not the next pin', async () => {
    const { page } = opened
    const search = page.getByRole('region', { name: 'Mode' }).getByRole('combobox', { name: 'Tool' })
    await setTool(page, { mode: 'surface' })
    await search.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await settleTo(async () => (await currentTool(page)).mode, 'multicolor')
  })
})
