// The tool table (`docs/js/tool_table.js`) against `tool-menus.json`, Penpa+'s menus: the source of truth for what Penpa+ offers.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import vm from 'node:vm'

const source = (name) => readFileSync(new URL(`../docs/js/${name}`, import.meta.url), 'utf8')
// Copied out of the script's realm, so `deepStrictEqual` compares plain objects.
const read = (name, expression) => JSON.parse(vm.runInNewContext(`${source(name)}; JSON.stringify(${expression})`))

const table = read('tool_table.js', 'TOOL_TABLE')
// Saved from Penpa+'s page as it went (#1076): the menus as its file wrote them.
const menus = JSON.parse(readFileSync(new URL('tool-menus.json', import.meta.url), 'utf8'))

describe("the tool table against Penpa+'s menus", () => {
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

  // The pen tools are ours, beside Penpa+'s.
  it('has the Composite menu, in order, with its labels', () => {
    const rows = table.composites.filter(({ penStyles }) => !penStyles).map(({ submode, label }) => ({ submode, label }))
    assert.deepEqual(rows, menus.composites)
  })

  it('gives each pen tool line styles of one kind, the dashed ones apart from the solid ones', () => {
    const [solid, dashed, arrows] = table.composites.filter(({ penStyles }) => penStyles).map(({ penStyles }) => penStyles)
    assert.deepEqual(arrows, solid)
    assert.deepEqual([...solid, ...dashed].sort((a, b) => a - b), menus.styles.line.toSorted((a, b) => a - b))
    assert.deepEqual(dashed, [12, 13])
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
