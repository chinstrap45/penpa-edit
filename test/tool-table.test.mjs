// The tool table (`docs/js/tool_table.js`) against `docs/index.html`'s menus, which stay the source of truth for what
// Penpa+ offers (#913): a menu entry the table lacks fails, and so does a row the menus lack. The page is read with its
// scripts off, so the menus are as the file writes them.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, describe, it } from 'node:test'
import vm from 'node:vm'
import { chromium } from 'playwright'

const source = (name) => readFileSync(new URL(`../docs/js/${name}`, import.meta.url), 'utf8')
// Copied out of the script's realm, so `deepStrictEqual` compares plain objects.
const read = (name, expression) => JSON.parse(vm.runInNewContext(`${source(name)}; JSON.stringify(${expression})`))

const table = read('tool_table.js', 'TOOL_TABLE')
function menusInPage () {
  const text = (node) => node.textContent.replace(/\s+/g, ' ').trim()
  const all = (selector) => [...document.querySelectorAll(selector)]
  const modes = Object.fromEntries(all('#mode_button input[name=mode]').map((radio) =>
    [radio.id.slice('mo_'.length), text(document.getElementById(`${radio.id}_lb`))]))
  const subs = Object.fromEntries(all('#submode_button > span[id^=mode_]').flatMap((box) => {
    const radios = [...box.querySelectorAll(`input[type=radio][id^="sub_${box.id.slice('mode_'.length)}"]`)]
    return radios.length
      ? [[box.id.slice('mode_'.length), radios.map((radio) => [radio.value, text(document.getElementById(`${radio.id}_lb`))])]]
      : []
  }))
  const styles = Object.fromEntries(all('#stylemode_button > span[id^=style_]').flatMap((box) => {
    const radios = [...box.querySelectorAll('input[type=radio][id^="st_"]')]
    return radios.length ? [[box.id.slice('style_'.length), radios.map((radio) => Number(radio.value))]] : []
  }))
  const composites = all('#mode_combi span[id^=combisub_]').map((node) =>
    ({ submode: node.id.slice('combisub_'.length), label: text(node) }))
  // A Shape group is the list entry whose own header is `ms<n>_<group>`; the header's words are the group's name.
  const shapes = all('#mode_symbol span[id^=ms_]').map((node) => {
    const outer = node.parentElement.parentElement.closest('li')
    const header = outer?.querySelector(':scope > span[id^=ms]')
    const group = header && /^ms\d+_(.*)$/.exec(header.id)?.[1]
    return {
      submode: node.id.slice('ms_'.length),
      label: text(node),
      group: group ?? null,
      heading: group ? text(header).split(' ').filter((word) => /\p{L}/u.test(word)).join(' ') : ''
    }
  })
  return { modes, subs, styles, composites, shapes }
}

describe("the tool table against index.html's menus", () => {
  let browser, menus
  before(async () => {
    browser = await chromium.launch()
    const context = await browser.newContext({ javaScriptEnabled: false })
    // The page is not fetched: nothing of it loads with scripts off, and its stylesheets are not menu data.
    const page = await context.newPage()
    await page.route('**/*', (route) => route.abort())
    await page.setContent(readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8'))
    menus = await page.evaluate(menusInPage)
  })
  after(async () => { await browser?.close() })

  it('has the modes of the Mode row, with their labels', () => {
    assert.deepEqual(Object.fromEntries(Object.entries(table.modes).map(([mode, { label }]) => [mode, label])), menus.modes)
  })

  it('has the sub-mode radios of each mode, in order, with their labels', () => {
    const subs = Object.fromEntries(Object.entries(table.modes).filter(([, row]) => row.subs)
      .map(([mode, row]) => [mode, row.subs.map(([submode, label]) => [submode, label])]))
    assert.deepEqual(subs, menus.subs)
  })

  it('has the style radios of each style box, in order', () => {
    assert.deepEqual(Object.fromEntries(Object.entries(table.styles).map(([box, rows]) => [box, rows.map(([style]) => style)])), menus.styles)
  })

  it('has the Composite menu, in order, with its labels', () => {
    const rows = table.composites.map(({ submode, label }) => ({ submode, label }))
    assert.deepEqual(rows, menus.composites)
  })

  it('has the Shape menu, in order, with its labels and each shape\'s group', () => {
    const rows = table.shapes.flatMap(({ group, rows }) => rows.map(([submode, label]) => ({ submode, label, group })))
    assert.deepEqual(rows, menus.shapes.map(({ submode, label, group }) => ({ submode, label, group })))
  })

  it("names each Shape group by its header's words", () => {
    const names = Object.fromEntries(table.shapes.flatMap(({ name, rows }) => rows.map(([submode]) => [submode, name])))
    // A header of glyphs alone has no words, so the table's name for it is its own.
    const headed = menus.shapes.filter((shape) => shape.heading)
    assert.deepEqual(headed.map(({ submode }) => [submode, names[submode]]), headed.map(({ submode, heading }) => [submode, heading]))
  })

  // The menus label most styles by a letter or not at all, so the names are written out here.
  it('names each style', () => {
    const names = Object.fromEntries(Object.entries(table.styles).map(([box, rows]) => [box, rows.map(([, name]) => name).join(', ')]))
    assert.deepEqual(names, {
      surface: 'dark grey, grey, light grey, black, green, blue, red, yellow, pink, orange, purple, brown',
      line: 'green, black, grey, red, blue, thin, dotted, fat dots, short, double',
      lineE: 'green, black, grey, red, blue, thicker, thin, dotted, fat dots, double',
      wall: 'green, black, grey, red, blue, thin, dotted, fat dots, grey dot',
      number: 'black, green, blue, grey, dark blue, red, white, outline, black on white circle, white on black circle, white on red circle, white background',
      sudoku: 'black, green, blue, grey, dark blue, red',
      symbol: 'behind lines, in front of lines',
      cage: 'dotted line, grey line, grey dots, solid line'
    })
  })
})
