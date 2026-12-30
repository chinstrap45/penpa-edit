// Every mode, sub-mode and style Penpa+'s menus offer, as data, so the engine knows which choices exist without reading the page.
// `test/tool-menus.json`, Penpa+'s menus as its page wrote them, is the source of truth, and `test/tool-table.test.mjs` fails when the table and they differ, so a
// row is added or moved here and there together. The fork's own rows, those with `penStyles`, are not in Penpa+'s menus: the test leaves them out. Which rows a grid type offers is `penpa_modes`' (modes.js); the Bridge applies it.

// eslint-disable-next-line no-unused-vars -- a global the page's scripts read
const TOOL_TABLE = (() => {
  // Each style list as `[style, name]`, in the order of Penpa+'s radios. The name is ours: Penpa+'s labels are letters.
  const PATH_NAMES = { 3: 'green', 2: 'black', 5: 'grey', 8: 'red', 9: 'blue', 80: 'thin', 1: 'thin', 12: 'dotted', 13: 'fat dots', 17: 'fat dots', 40: 'short', 30: 'double', 21: 'thicker', 14: 'grey dot' }
  const path = (styles) => styles.map((style) => [style, PATH_NAMES[style]])
  const VALUE_NAMES = { 1: 'black', 2: 'green', 8: 'blue', 3: 'grey', 9: 'dark blue', 10: 'red', 4: 'white', 5: 'white background', 0: 'outline', 6: 'black on white circle', 7: 'white on black circle', 11: 'white on red circle' }
  const value = (styles) => styles.map((style) => [style, VALUE_NAMES[style]])

  const styles = {
    surface: [
      [1, 'dark grey'], [8, 'grey'], [3, 'light grey'], [4, 'black'], [2, 'green'], [5, 'blue'], [6, 'red'], [7, 'yellow'],
      [9, 'pink'], [10, 'orange'], [11, 'purple'], [12, 'brown']
    ],
    line: path([3, 2, 5, 8, 9, 80, 12, 13, 40, 30]),
    lineE: path([3, 2, 5, 8, 9, 21, 80, 12, 13, 30]),
    wall: path([3, 2, 5, 8, 9, 1, 12, 17, 14]),
    number: value([1, 2, 8, 3, 9, 10, 4, 0, 6, 7, 11, 5]),
    sudoku: value([1, 2, 8, 3, 9, 10]),
    symbol: [[1, 'behind lines'], [2, 'in front of lines']],
    cage: [[10, 'dotted line'], [7, 'grey line'], [15, 'grey dots'], [16, 'solid line']]
  }

  // A mode: `label` is its Penpa+ name, `styles` the style list its tools pick from, and `subs` its sub-mode radios as
  // `[sub-mode, label, name]`, `name` only where Penpa+'s label is an icon with no words.
  const modes = {
    surface: { label: 'Surface', styles: 'surface' },
    multicolor: { label: 'Multicolor', styles: 'surface' },
    line: { label: 'Line', styles: 'line', subs: [['1', 'Normal'], ['2', 'Diagonal'], ['3', 'Free'], ['5', 'Middle'], ['4', 'Helper (x)']] },
    lineE: { label: 'Edge', styles: 'lineE', subs: [['1', 'Normal'], ['2', 'Diagonal'], ['3', 'Free'], ['6', 'Middle'], ['4', 'Helper (x)'], ['5', 'Erase']] },
    wall: { label: 'Wall', styles: 'wall' },
    number: {
      label: 'Number',
      styles: 'number',
      subs: [
        ['1', 'Normal'], ['10', 'L'], ['6', 'M'], ['5', 'S'], ['7', 'Candidates'], ['3', '', 'quarter'], ['9', '', 'side'],
        ['4', 'Tapa'], ['2', 'Arrow'], ['8', 'Long'], ['11', 'Killer']
      ]
    },
    symbol: { label: 'Shape', styles: 'symbol' },
    special: {
      label: 'Special',
      subs: [
        ['thermo', 'Thermo'], ['nobulbthermo', 'No Bulb Thermo'], ['arrows', 'Sudoku Arrow'], ['direction', 'Arrow'],
        ['squareframe', 'Rectangle frame'], ['polygon', 'Polygon']
      ]
    },
    cage: { label: 'Cage', styles: 'cage', subs: [['1', 'Killer'], ['2', 'Free']] },
    combi: { label: 'Composite' },
    sudoku: { label: 'Sudoku', styles: 'sudoku', subs: [['1', 'Normal'], ['2', 'Corner'], ['3', 'Centre']] },
    board: { label: 'Box' },
    move: { label: 'Move', subs: [['1', 'All'], ['2', 'Numbers'], ['3', 'Shapes']] }
  }

  // `styles` is the style box Penpa+'s `subcombimode` shows for the tool. A tool with `penStyles` is a pen tool, ours and not
  // Penpa+'s: it offers those styles of its box, the first until another is chosen, and they are all solid or all dashed.
  const solidPenStyles = [3, 2, 5, 8, 9, 80, 40, 30]
  const composites = [
    { submode: 'blpo', label: 'Black / dot' },
    { submode: 'blwh', label: 'Yin-Yang' },
    { submode: 'shaka', label: 'Shakashaka' },
    { submode: 'linex', label: 'Line x', styles: 'line' },
    { submode: 'lineox', label: 'Line OX', styles: 'line' },
    { submode: 'linedir', label: 'Line x<>', styles: 'line' },
    { submode: 'pen', label: 'Draw', styles: 'line', penStyles: solidPenStyles },
    { submode: 'pendash', label: 'Draw dashed', styles: 'line', penStyles: [12, 13] },
    { submode: 'penarrow', label: 'Draw arrows', styles: 'line', penStyles: solidPenStyles },
    { submode: 'edgex', label: 'Edge x', styles: 'lineE' },
    { submode: 'edgexoi', label: 'Edge IO', styles: 'lineE' },
    { submode: 'yajilin', label: 'Yajilin', styles: 'line' },
    { submode: 'hashi', label: 'Hashi' },
    { submode: 'rassisillai', label: 'RassiSillai', styles: 'line' },
    { submode: 'edgesub', label: 'Edge/Aux line' },
    { submode: 'battleship', label: 'Battleship' },
    { submode: 'star', label: 'Star Battle' },
    { submode: 'tents', label: 'Tent', styles: 'line' },
    { submode: 'magnets', label: 'Magnets' },
    { submode: 'mines', label: 'Minesweeper' },
    { submode: 'akari', label: 'Akari' },
    { submode: 'arrowS', label: 'Arrows' },
    { submode: 'doublemines', label: 'DoubleMines' },
    { submode: 'numfl', label: 'Number flick' },
    { submode: 'alfl', label: 'Alphabet flick' }
  ]

  // The Shape menu in order, as runs of `[sub-mode, label]`. `name` heads the tool's name ("Fat Black"), and `group` is
  // the menu entry around the run, which a grid type can leave out (`penpa_modes`' `ms1`, `ms3` and `ms4`).
  const run = (name, group, rows) => ({ name, group, rows })
  const sized = (group, name, sizes) => run(name, group, sizes.split(' ').map((size) => [`${group}_${size}`, size === 'SS' ? 'XS' : size === 'LL' ? 'XL' : size]))
  const coloured = (group, name, ...colours) => run(name, group, colours.map(([suffix, label]) => [`${group}_${suffix}`, label]))
  const plain = (...rows) => run(null, null, rows)
  const BLACK_GREY_WHITE = [['B', 'Black'], ['G', 'Grey'], ['W', 'White']]

  const shapes = [
    sized('circle', 'Circle', 'L M S SS'),
    sized('square', 'Square', 'LL L M S SS'),
    sized('triup', 'Triangle up', 'L M S SS'),
    sized('tridown', 'Triangle down', 'L M S SS'),
    sized('triright', 'Triangle right', 'L M S SS'),
    sized('trileft', 'Triangle left', 'L M S SS'),
    sized('diamond', 'Diamond', 'L M S SS'),
    sized('hexpoint', 'Hexagon point', 'LL L M S SS'),
    sized('hexflat', 'Hexagon flat', 'LL L M S SS'),
    coloured('ox', '○ △ □ ×', ['B', 'Black'], ['E', 'Green'], ['G', 'Gray']),
    plain(['cross', 'Cross'], ['line', 'Lines'], ['frameline', 'Cage Lines']),
    coloured('bars', 'Bars', ['B', 'Black'], ['G', 'Gray'], ['W', 'White']),
    plain(['tri', '◢ ◣ ◤ ◥']),
    run('Math', 'math', [['math', 'Black'], ['math_G', 'Green']]),
    plain(['inequality', '＜ ＞ ^ v']),
    coloured('degital', 'Segment digits', ['B', 'Black'], ['E', 'Green'], ['G', 'Gray']),
    // Outside the Segment digits entry in the menu, but named with it.
    run('Segment digits', null, [['degital_f', 'Digital Frame']]),
    plain(['dice', '⚀ ⚂ ⚅'], ['pills', 'Pills']),
    coloured('arrow_B', 'Fat', ...BLACK_GREY_WHITE),
    coloured('arrow_N', 'Thin', ...BLACK_GREY_WHITE),
    coloured('arrow_tri', 'Triangular', ...BLACK_GREY_WHITE),
    coloured('arrow_fouredge', 'Four edge', ['B', 'Black'], ['G', 'Grey'], ['E', 'Green']),
    run('GP', 'arrow_GP', [['arrow_GP', 'Normal'], ['arrow_GP_C', 'With circle']]),
    plain(['arrow_Short', 'Short and fat'], ['arrow_S', 'Small'], ['arrow_cross', 'Cross'], ['arrow_eight', '8-way'], ['arrow_fourtip', 'Arrow tips']),
    coloured('battleship', 'Battleship', ...BLACK_GREY_WHITE, ['B+', 'Curvy Black'], ['G+', 'Curvy Grey'], ['W+', 'Curvy White']),
    plain(
      ['kakuro', 'Kakuro'], ['tents', '🌲 ▲ ≋ 🐟'], ['star', '✦ ☆ ★'], ['compass', 'Compass'], ['sudokuetc', 'Sudoku'],
      ['sudokumore', 'ArrowSums'], ['polyomino', 'Polyomino'], ['polyhex', 'Polyhex'], ['angleloop', 'Angle Loop'],
      ['firefly', 'Firefly'], ['sun_moon', '☼ 🌙 💡 💣'], ['pencils', 'Pencils'], ['slovak', 'Slovak Sums'], ['arc', 'Arc'],
      ['darts', 'Darts'], ['spans', 'Spans'], ['neighbors', 'Neighbors']
    )
  ]

  // What Penpa+ hides beyond the grid type's lists: `set_solvemode` hides these on a solve link, `set_contestmode` these
  // on a competitive one.
  const hidden = {
    solve: { modes: ['board'], subs: ['number2', 'number4', 'number11'] },
    contest: { modes: ['move'], subs: [] }
  }

  return { styles, modes, composites, shapes, hidden }
})()
