// The picture of each tool and of each group of tools, and the names short enough to stand under one, for the phone page.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el } = window.uiKit
  const { toolKey, placeTool } = window.toolGuide

  // Every picture is drawn on this square.
  const UNITS = 24
  const svg = (inner) => `<svg viewBox="0 0 ${UNITS} ${UNITS}">${inner}</svg>`
  const letters = (text, x, y, size) => `<text x="${x}" y="${y}" font-size="${size}" font-weight="700" text-anchor="middle" fill="currentColor" stroke="none" font-family="system-ui,sans-serif">${text}</text>`
  const cross = (x, y, r = 2.6) => `<path d="M${x - r} ${y - r}l${2 * r} ${2 * r}M${x + r} ${y - r}l${-2 * r} ${2 * r}"/>`
  const heavy = (d) => `<path d="${d}" stroke-width="3.4"/>`
  const BOX = '<rect x="3" y="3" width="18" height="18" rx="2" stroke-width="1.5"/>'
  const CELLS = '<path d="M2 2h20v20H2zM12 2v20M2 12h20" stroke-width="1" opacity=".45"/>'
  const MOVES = '<path d="M17 11v12M11 17h12M15 13l2-2 2 2M15 21l2 2 2-2M13 15l-2 2 2 2M21 15l2 2-2 2" stroke-width="1.5"/>'

  // What the tool draws, on a corner of a grid (four cells) or in one cell. A tool that places symbols is in none of these.
  const DRAWINGS = {
    'surface/': `${BOX}<rect x="6" y="6" width="12" height="12" rx="1" fill="currentColor" stroke="none"/>`,
    'multicolor/': `${BOX}<path d="M12 3v18M3 12h18" stroke-width="1.5"/><path d="M4 4h7v7H4zM13 13h7v7h-7z" fill="currentColor" stroke="none"/>`,
    'combi/blpo': '<rect x="3" y="6" width="10" height="12" rx="1" fill="currentColor"/><circle cx="18.5" cy="12" r="2" fill="currentColor" stroke="none"/>',
    'combi/shaka': `${BOX}<path d="M4 20V8l12 12z" fill="currentColor"/><circle cx="16" cy="8" r="1.8" fill="currentColor" stroke="none"/>`,
    'line/1': `${CELLS}<path d="M7 7h10v10"/>`,
    'line/2': `${CELLS}<path d="M7 7l10 10"/>`,
    'line/3': `${CELLS}<path d="M7 17L22 5"/>`,
    'line/5': `${CELLS}<path d="M12 7l-5 5 5 5 5-5"/>`,
    'line/4': `${CELLS}<path d="M7 7v10"/>${cross(12, 7)}`,
    'combi/linex': `${CELLS}<path d="M7 7v10h10"/>${cross(17, 12)}`,
    'combi/lineox': `<path d="M3 20h9v-9"/><circle cx="6.5" cy="7" r="3.5"/>${cross(19, 7, 3)}`,
    'combi/linedir': '<path d="M3 18h12V5M7 14.5l4 3.5-4 3.5M11.5 11L15 7l3.5 4"/>',
    'combi/yajilin': '<rect x="3" y="3" width="8" height="8" rx="1" fill="currentColor"/><path d="M4 19h15V6"/>',
    'combi/hashi': '<circle cx="5" cy="12" r="3"/><circle cx="19" cy="12" r="3"/><path d="M8.5 10.5h7M8.5 13.5h7" stroke-width="1.5"/>',
    'combi/rassisillai': '<path d="M12 4v9h9"/><circle cx="5.5" cy="6.5" r="3"/><rect x="3" y="14" width="7" height="7" fill="currentColor"/>',
    'lineE/1': CELLS + heavy('M12 2v10h10'),
    'lineE/2': CELLS + heavy('M2 2l10 10h10'),
    'lineE/3': CELLS + heavy('M2 12L22 2'),
    'lineE/6': CELLS + heavy('M7 2v10l5 5h10'),
    'lineE/4': `${CELLS}${heavy('M2 12h8')}${cross(17, 12, 3)}`,
    'lineE/5': '<path d="M2 2h20v20H2z" stroke-width="1.5"/><path d="M12 4v16M4 12h16" stroke-dasharray=".1 4"/>',
    'wall/': '<path d="M4 12h16" stroke-width="5"/>',
    'combi/edgex': `${BOX}<path d="M9.5 9.5l5 5M14.5 9.5l-5 5"/>`,
    'combi/edgexoi': `${CELLS}<path d="M2 2h10v20H2z" fill="currentColor" fill-opacity=".3" stroke="none"/>${heavy('M12 2v20')}`,
    'combi/edgesub': `${heavy('M6 3v18')}<path d="M17 3v18" stroke-dasharray="3 3.5"/>`,
    'number/10': BOX + letters('7', 12, 19.5, 21),
    'number/6': BOX + letters('7', 12, 17, 13),
    'number/5': BOX + letters('7', 12, 15, 8.5),
    'number/7': BOX + letters('1', 7, 9.5, 7) + letters('5', 12, 14.5, 7) + letters('9', 17, 19.5, 7),
    'number/3': `${BOX}<path d="M12 3v18M3 12h18" stroke-width="1" opacity=".6"/>${letters('3', 7.5, 11, 9)}${letters('4', 16.5, 20, 9)}`,
    'number/9': BOX + letters('3', 12, 10, 8) + letters('4', 18, 15, 8),
    'number/8': BOX + letters('1234', 12, 14.5, 6),
    'number/1': letters('12', 12, 17.5, 16),
    'sudoku/1': BOX + letters('5', 12, 17.5, 15),
    'sudoku/2': BOX + letters('1', 7, 10.5, 8) + letters('2', 17, 10.5, 8),
    'sudoku/3': BOX + letters('123', 12, 15, 8),
    'combi/numfl': `${letters('1', 6, 17, 14)}<path d="M12 12h9M18 9l3 3-3 3"/>`,
    'combi/alfl': `${letters('A', 6, 17, 13)}<path d="M13 12h8M18 9l3 3-3 3"/>`,
    'special/thermo': '<circle cx="6" cy="18" r="4" fill="currentColor"/><path d="M6 18V6h14" stroke-width="4"/>',
    'special/nobulbthermo': '<path d="M5 20V6h15" stroke-width="4"/>',
    'special/arrows': '<circle cx="6.5" cy="17.5" r="4"/><path d="M9.5 14.5L20 4M13.5 4H20v6.5"/>',
    'special/direction': '<path d="M4 20L20 4M12 4h8v8"/>',
    'special/squareframe': '<rect x="3" y="6" width="18" height="12" stroke-width="3"/>',
    'special/polygon': '<path d="M12 3l9 7-4 11H6L3 9z"/>',
    'cage/2': '<path d="M4 4v16h16" stroke-dasharray="3 3.5"/>',
    'cage/1': '<rect x="3" y="3" width="18" height="18" rx="2" stroke-dasharray="3 3"/>',
    'move/2': letters('1', 6, 11, 12) + MOVES,
    'move/3': `<circle cx="6" cy="6" r="4"/>${MOVES}`,
    'move/1': '<path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>'
  }

  // The symbols a solving mark places: name, version, the middle of its cell, and the cell's side.
  const MARKS = {
    'combi/blwh': [['circle_M', 1, 7, 7, 15], ['circle_M', 2, 17, 17, 15]],
    'combi/battleship': [['battleship_B', 3, 7, 12, 13], ['battleship_B', 5, 18, 12, 13]],
    'combi/star': [['star', 2, 8, 8, 15], ['ox_B', 4, 17, 17, 12]],
    'combi/tents': [['tents', 2, 9, 9, 18], ['ox_B', 4, 18, 18, 10]],
    'combi/magnets': [['math', 2, 7, 7, 28], ['math', 3, 17, 17, 28]],
    'combi/mines': [['sun_moon', 4, 9, 9, 17], ['ox_B', 4, 18, 18, 10]],
    'combi/doublemines': [['sun_moon', 4, 7, 7, 13], ['sun_moon', 4, 17, 17, 13]],
    'combi/akari': [['sun_moon', 3, 9, 9, 17], ['circle_SS', 2, 19, 18, 14]],
    'combi/arrowS': [['arrow_S', 5, 7, 7, 15], ['arrow_S', 3, 17, 17, 15]]
  }
  // The version that shows best what a symbol is, where that is not the first.
  const BEST_VERSION = { battleship: 3, sun_moon: 2, math: 8, ox: 9, line: 7, frameline: 4, darts: 2, angleloop: 3, pills: 5, slovak: 4 }
  // Where the middle of a symbol's cell goes and how large the cell is, for one that reaches past it or is small in it.
  const PLACED = { darts: [12, 12, 5], sudokuetc: [12, 12, 34], sudokumore: [6, 12, 12], arrow_GP_C: [13, 12, 13], math: [12, 12, 30], inequality: [12, 12, 30], angleloop: [12, 12, 30] }
  const IN_THE_MIDDLE = [12, 12, 22]
  const bySymbol = (map, { submode }) => map[submode] ?? map[submode.split('_')[0]]

  // By the key of a group in the tool tree.
  const GROUPS = {
    'numbers/Sudoku': '<path d="M3 3h18v18H3z"/><path d="M9 3v18M15 3v18M3 9h18M3 15h18" stroke-width="1.2"/>',
    shade: DRAWINGS['surface/'],
    lines: '<path d="M4 19V9h9V4h7"/>',
    edges: '<rect x="4" y="4" width="16" height="16" stroke-width="1" stroke-dasharray="2 2.5"/><path d="M4 4v16h16" stroke-width="3"/>',
    numbers: DRAWINGS['number/1'],
    symbols: '<circle cx="8" cy="8" r="4.5"/><path d="M13 20l4-8 4 8z"/>',
    objects: DRAWINGS['cage/1'],
    move: DRAWINGS['move/1']
  }

  const image = ({ picture, pale }) => `<img${pale ? ' class="is-pale"' : ''} src="${picture}" alt="">`
  const drawnBySymbols = (symbols) => engine.drawSymbols(symbols.map(([symbol, version, x, y, cell]) => ({ symbol, version, x: x / UNITS, y: y / UNITS, cell: cell / UNITS })))

  // A grid that is not square may draw nothing for the version chosen here, and then the first it draws stands for the symbol.
  function drawnSymbol (tool) {
    const place = bySymbol(PLACED, tool) ?? IN_THE_MIDDLE
    const drawnAs = (version) => drawnBySymbols([[tool.submode, version, ...place]])
    return drawnAs(bySymbol(BEST_VERSION, tool)) ?? drawnAs(engine.listVersions(tool.submode)[0]?.digit)
  }

  function pictureOf (html) {
    const node = el('span', { class: 'ph-picture', 'aria-hidden': 'true' })
    node.innerHTML = html
    return node
  }

  function drawnTool (tool) {
    const key = toolKey(tool)
    const symbols = tool.mode === 'symbol' ? drawnSymbol(tool) : MARKS[key] ? drawnBySymbols(MARKS[key]) : null
    return symbols ? image(symbols) : svg(DRAWINGS[key] ?? GROUPS[placeTool(tool).group])
  }

  const toolPicture = (tool) => pictureOf(drawnTool(tool))
  const groupPicture = ({ key }) => pictureOf(svg(GROUPS[key]))

  // Where the plain name is too long for a tile's lines.
  const TILE_NAMES = {
    'multicolor/': 'Colour cells',
    'line/4': 'Line helper',
    'lineE/4': 'Edge helper',
    'combi/shaka': 'Corner triangles',
    'combi/linex': 'Line + ×',
    'combi/lineox': 'Line + ○ ×',
    'combi/linedir': 'Line + arrows',
    'combi/rassisillai': 'Line + marks',
    'lineE/2': 'Diagonal edge',
    'lineE/3': 'Free edge',
    'lineE/6': 'Midpoint edge',
    'lineE/5': 'Clear edges',
    'combi/edgexoi': 'Edges + inside',
    'combi/edgesub': 'Edges + helper',
    'combi/numfl': 'Flick numbers',
    'combi/alfl': 'Flick letters',
    'special/thermo': 'Thermo',
    'special/nobulbthermo': 'Thermo, no bulb',
    'special/arrows': 'Circle arrow',
    'special/squareframe': 'Frame',
    'cage/2': 'Free cage',
    'move/1': 'Move all',
    'combi/blwh': 'Circles ○ ●',
    'combi/battleship': 'Ships',
    'combi/magnets': 'Magnets',
    'combi/doublemines': 'Two mines',
    'combi/arrowS': 'Cell arrows',
    'symbol/tri': 'Corner shapes',
    'symbol/inequality': 'Inequality',
    'symbol/arrow_GP': 'Graphic arrow',
    'symbol/arrow_GP_C': 'Arrow in circle',
    'symbol/arrow_Short': 'Short arrow',
    'symbol/arrow_S': 'Small arrow',
    'symbol/arrow_eight': '8-way arrows',
    'symbol/kakuro': 'Kakuro clue',
    'symbol/tents': 'Trees, tents',
    'symbol/sudokumore': 'Arrow sums',
    'symbol/sun_moon': 'Sun, moon, bulb'
  }
  // Where a tile's name is too long for a mode's square.
  const SHORT_NAMES = {
    'surface/': 'Shade',
    'multicolor/': 'Colours',
    'sudoku/2': 'Corner',
    'sudoku/3': 'Centre',
    'number/7': 'Cands',
    'line/2': 'Diagonal',
    'lineE/1': 'Edges',
    'combi/linex': 'Line\u00a0×',
    'combi/blpo': 'Shade\u00a0•',
    'combi/yajilin': 'Yajilin',
    'combi/edgex': 'Edges\u00a0×',
    'combi/star': 'Stars',
    'combi/akari': 'Bulbs',
    'combi/tents': 'Tents'
  }

  const SYLLABLES = Object.fromEntries(['di-ag-o-nal', 'mid-dle', 'mid-point', 'nor-mal', 'quar-ter', 'tri-an-gle', 'tri-an-gles', 'di-a-mond', 'hexa-gon', 'in-equal-i-ty', 'poly-omi-no',
    'neigh-bors', 'com-pass', 'poly-gon', 'poly-hex', 'mag-nets', 'num-ber', 'num-bers', 'seg-ment', 'graph-ic', 'cor-ner', 'cir-cle', 'cir-cles', 'ar-row', 'ar-rows', 'let-ters',
    'help-er', 'in-side', 'col-our', 'can-di-dates', 'ther-mo', 'dig-its', 'kak-uro', 'sym-bol', 'bat-tle-ship'].map((parts) => [parts.replaceAll('-', ''), parts]))
  // The words that may be too wide, with a soft hyphen where a dictionary breaks them: CSS says where one may show.
  const hyphenated = (name) => name.replace(/[A-Za-z]+/g, (word) => {
    let from = 0
    return (SYLLABLES[word.toLowerCase()] ?? word).split('-').map((part) => {
      const start = from
      from += part.length
      return word.slice(start, from)
    }).join('\u00ad')
  })

  const tileNameOf = (tool) => TILE_NAMES[toolKey(tool)] ?? placeTool(tool).plainName
  const tileName = (tool) => hyphenated(tileNameOf(tool))
  const shortName = (tool) => hyphenated(SHORT_NAMES[toolKey(tool)] ?? tileNameOf(tool))

  window.toolPictures = { toolPicture, groupPicture, tileName, shortName }
})()
