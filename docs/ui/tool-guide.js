// What the tools are called, how they are grouped and what each does. Draws nothing and needs no desk; only `optionGroups` reads `engine`.
(function () {
  'use strict'

  const NOTHING = '—'
  const SECOND_COLOUR_DOT = '{2nd}'

  const TOOL_GROUPS = [
    ['shade', 'Shading and colour'],
    ['lines', 'Lines through cells'],
    ['edges', 'Edges and walls'],
    ['numbers', 'Numbers and letters'],
    ['symbols', 'Symbols and marks'],
    ['objects', 'Objects and cages'],
    ['move', 'Moving things']
  ]

  // 'mode/sub-mode' (a mode with none: 'mode/'; a Composite's sub-mode is its id, 'combi/akari') -> [group, plain name, description].
  const TOOL_WORDING = {
    'surface/': ['shade', 'Shade cells', 'Click paints the chosen colour, right click the right-click colour; drag paints many.'],
    'multicolor/': ['shade', 'Colour selected cells', 'Select cells, then type a digit or pick a colour.'],
    'line/1': ['lines', 'Line', 'Drag through cell centres.'],
    'line/2': ['lines', 'Diagonal line', 'Drag through centres, diagonals allowed.'],
    'line/3': ['lines', 'Free line', 'Drag point to point, any angle.'],
    'line/5': ['lines', 'Midpoint line', 'Drag through edge midpoints.'],
    'line/4': ['lines', 'Line helper ×', 'Click the edge between two cells: ×.'],
    'lineE/1': ['edges', 'Edge line', 'Drag along the grid lines.'],
    'lineE/2': ['edges', 'Diagonal edge line', 'Along grid lines and cell diagonals.'],
    'lineE/3': ['edges', 'Free edge line', 'Corner to corner, any angle.'],
    'lineE/6': ['edges', 'Midpoint edge line', 'Through midpoints.'],
    'lineE/4': ['edges', 'Edge helper ×', 'Click a grid line: ×.'],
    'lineE/5': ['edges', 'Clear grid lines', 'Drag to clear grid lines.'],
    'wall/': ['edges', 'Wall', 'Drag a wall segment.'],
    'number/1': ['numbers', 'Number', 'Select cells, then type.'],
    'number/10': ['numbers', 'Large number', 'Type a large number.'],
    'number/6': ['numbers', 'Medium number', 'Type a medium number.'],
    'number/5': ['numbers', 'Small number', 'Type a small number.'],
    'number/7': ['numbers', 'Candidates', 'Type candidate digits into a cell.'],
    'number/3': ['numbers', 'Quarter numbers', 'A number in a quarter of the cell (1/4).'],
    'number/9': ['numbers', 'Side numbers', 'A number on a side of the cell.'],
    'number/8': ['numbers', 'Long number', 'A long number across the cell.'],
    'sudoku/1': ['numbers', 'Digits', 'Select cells, type a digit. Shift: corner mark.'],
    'sudoku/2': ['numbers', 'Corner marks', 'Pencil marks in the corners.'],
    'sudoku/3': ['numbers', 'Centre marks', 'Pencil marks in the centre.'],
    'special/thermo': ['objects', 'Thermometer', 'Drag a thermometer through cells.'],
    'special/nobulbthermo': ['objects', 'Thermometer, no bulb', 'Drag a bulbless thermometer.'],
    'special/arrows': ['objects', 'Arrow with circle', 'Drag an arrow from a circled cell.'],
    'special/direction': ['objects', 'Arrow', 'Drag an arrow.'],
    'special/squareframe': ['objects', 'Rectangle frame', 'Drag a rectangle frame.'],
    'special/polygon': ['objects', 'Polygon', 'Click corner by corner to draw a polygon.'],
    'cage/1': ['objects', 'Cage', 'Drag a cage around cells.'],
    'cage/2': ['objects', 'Free cage lines', 'Drag cage lines along corners.'],
    'move/1': ['move', 'Move anything', 'Drag a number or shape elsewhere.'],
    'move/2': ['move', 'Move numbers', 'Drag a number elsewhere.'],
    'move/3': ['move', 'Move shapes', 'Drag a shape elsewhere.'],
    'combi/blpo': ['shade', 'Shade + dot', 'Left shades a cell, right puts a dot (unshaded).'],
    'combi/shaka': ['shade', 'Corner triangles + dot', 'Click places a dot; drag toward a corner, a half-cell triangle.'],
    'combi/linex': ['lines', 'Line + edge ×', 'Drag a line through cell centres; right on an edge: ×.'],
    'combi/lineox': ['lines', 'Line + cell ○ ×', 'Drag a line; click a cell: ○, again ×.'],
    'combi/linedir': ['lines', 'Line + direction marks', 'A line with marks that show its direction.'],
    'combi/pen': ['lines', 'Draw', 'Drag a line, or from a corner an edge line; click a cell, edge or corner: a mark; right: erase.'],
    'combi/pendash': ['lines', 'Draw dashed', 'Drag a dashed line, or from a corner an edge line; click a cell, edge or corner: a mark; right: erase.'],
    'combi/penarrow': ['lines', 'Draw arrows', 'Drag a line with arrowheads; click a cell, edge or corner: a mark; right: erase.'],
    'combi/yajilin': ['lines', 'Shade + line', 'Click shades a cell, drag draws a line; right: dot or edge ×.'],
    'combi/hashi': ['lines', 'Bridges', 'Drag between cells: a bridge, again: double.'],
    'combi/rassisillai': ['lines', 'Line + cell marks', 'Drag a line through cells; clicks mark cells.'],
    'combi/edgex': ['edges', 'Edges + ×', 'Drag along grid lines; right on an edge: ×.'],
    'combi/edgexoi': ['edges', 'Edges + inside / outside', 'Drag along grid lines; click a cell: inside / outside colour.'],
    'combi/edgesub': ['edges', 'Edges + helper line', 'Drag along grid lines; a second helper line.'],
    'combi/numfl': ['numbers', 'Numbers by flick', 'Drag from a cell in a direction to enter a number.'],
    'combi/alfl': ['numbers', 'Letters by flick', 'Drag from a cell in a direction to enter a letter.'],
    'combi/blwh': ['symbols', 'Black + white circles', 'Left: white ○, again black ●; right: black ●.'],
    'combi/star': ['symbols', 'Stars + ×', 'Left: star; right: ×; right on a corner: dot.'],
    'combi/akari': ['symbols', 'Bulbs + dots', 'Left: bulb; right: dot (no bulb); right on an edge: ×.'],
    'combi/battleship': ['symbols', 'Ship pieces + water', 'Left cycles ship pieces; drag points a ship end; right: water.'],
    'combi/tents': ['symbols', 'Tents + ×', 'Tents and crosses, each tent linked to its tree.'],
    'combi/mines': ['symbols', 'Mines + ×', 'Left: mine; right: ×.'],
    'combi/doublemines': ['symbols', 'One or two mines + ×', 'Left: 1 mine, again 2; right: ×.'],
    'combi/magnets': ['symbols', 'Magnet poles + −', 'Places + and − poles.'],
    'combi/arrowS': ['symbols', 'Arrows in cells', 'Places an arrow in a cell.']
  }

  const toolKey = (tool) => `${tool.mode}/${tool.submode ?? ''}`
  const toolOfKey = (key) => {
    const [mode, submode] = key.split('/')
    return { mode, submode: submode === '' ? null : submode, style: null }
  }
  const findTool = (tools, like) => tools.find((t) => toolKey(t) === toolKey(like))
  const toolRef = ({ mode, submode, style }) => ({ mode, submode, style: style ?? null })
  // The argument `engine.setTool` takes for a ref: a null style is left out, so the tool keeps the style it has.
  const toolCall = ({ mode, submode, style }) => ({ mode, submode, ...(style == null ? {} : { style }) })

  function describeTool (tool) {
    const known = TOOL_WORDING[toolKey(tool)]
    if (known) {
      return { group: known[0], plainName: known[1], description: known[2] }
    }
    if (tool.mode === 'symbol') {
      const plainName = capitalised(submodeLabel(tool))
      const use = tool.onOff
        ? 'shape at the cursor; digits switch its parts on and off.'
        : 'shape at the cursor; a digit or a picture picks its version.'
      const description = capitalised([SHAPE_NOTES[tool.submode], use].filter(Boolean).join(': '))
      return { group: 'symbols', plainName, description }
    }
    return { group: 'symbols', plainName: tool.name, description: '' }
  }

  // A symbol in sizes or colours is one entry with them under it (Chris, 2026-11-16).
  const sizes = (name, prefix, suffixes) => [name, suffixes.map((suffix) => `symbol/${prefix}_${suffix}`)]
  const blackGreyWhite = (name, prefix) => [name, ['B', 'G', 'W'].map((suffix) => `symbol/${prefix}_${suffix}`)]
  const alone = (...keys) => keys.map((key) => [null, [key]])
  const symbols = (...ids) => alone(...ids.map((id) => `symbol/${id}`))
  const combis = (...ids) => alone(...ids.map((id) => `combi/${id}`))
  const SYMBOL_SUBGROUPS = [
    ['Solving marks', combis('blwh', 'battleship', 'star', 'tents', 'magnets', 'mines', 'doublemines', 'akari')],
    ['Shapes', [
      sizes('Circle', 'circle', ['L', 'M', 'S', 'SS']), sizes('Square', 'square', ['LL', 'L', 'M', 'S', 'SS']),
      sizes('Diamond', 'diamond', ['L', 'M', 'S', 'SS']), sizes('Triangle up', 'triup', ['L', 'M', 'S', 'SS']),
      sizes('Triangle down', 'tridown', ['L', 'M', 'S', 'SS']), sizes('Triangle left', 'trileft', ['L', 'M', 'S', 'SS']),
      sizes('Triangle right', 'triright', ['L', 'M', 'S', 'SS']), sizes('Hexagon, point up', 'hexpoint', ['LL', 'L', 'M', 'S', 'SS']),
      sizes('Hexagon, flat', 'hexflat', ['LL', 'L', 'M', 'S', 'SS'])
    ]],
    ['Arrows', [
      blackGreyWhite('Arrow, fat', 'arrow_B'), blackGreyWhite('Arrow, thin', 'arrow_N'), blackGreyWhite('Arrow, triangle', 'arrow_tri'),
      ['Edge arrows', ['symbol/arrow_fouredge_B', 'symbol/arrow_fouredge_G', 'symbol/arrow_fouredge_E']],
      ...symbols('arrow_GP', 'arrow_GP_C', 'arrow_Short', 'arrow_S', 'arrow_cross', 'arrow_eight', 'arrow_fourtip'), ...combis('arrowS')
    ]],
    ['Signs and small marks', [
      ['○ △ □ ×', ['symbol/ox_B', 'symbol/ox_E', 'symbol/ox_G']],
      ...symbols('cross', 'line', 'frameline'),
      blackGreyWhite('Bars', 'bars'),
      ...symbols('tri'),
      ['Maths signs', ['symbol/math', 'symbol/math_G']],
      ...symbols('inequality'),
      ['Segment digits', ['symbol/degital_B', 'symbol/degital_E', 'symbol/degital_G', 'symbol/degital_f']]
    ]],
    ['Genre symbols', [
      ['Ship', ['symbol/battleship_B', 'symbol/battleship_G', 'symbol/battleship_W',
        'symbol/battleship_B+', 'symbol/battleship_G+', 'symbol/battleship_W+']],
      ...symbols('kakuro', 'tents', 'star', 'compass', 'sun_moon', 'dice', 'pills', 'polyomino', 'polyhex', 'firefly', 'pencils', 'slovak',
        'arc', 'darts', 'spans', 'neighbors', 'angleloop', 'sudokuetc', 'sudokumore')
    ]]
  ]

  const SYMBOL_PLACES = new Map()
  SYMBOL_SUBGROUPS.forEach(([subgroup, entries]) => entries.forEach(([entry, variants]) => variants.forEach((key) => {
    SYMBOL_PLACES.set(key, [subgroup, entry, SYMBOL_PLACES.size])
  })))
  const LAST_SUBGROUP = SYMBOL_SUBGROUPS[SYMBOL_SUBGROUPS.length - 1][0]

  function placeTool (tool) {
    const { group, plainName, description } = describeTool(tool)
    const label = chipLabel(tool)
    const place = SYMBOL_PLACES.get(toolKey(tool))
    if (place) {
      const [subgroup, entry, rank] = place
      return { group, trail: [subgroup, entry].filter(Boolean), label, plainName, description, rank }
    }
    if (group === 'symbols') {
      return { group, trail: [LAST_SUBGROUP], label, plainName, description, rank: SYMBOL_PLACES.size }
    }
    if (SELF_NAMING_MODES.includes(tool.mode) || !tool.submodeName) {
      return { group, trail: [], label, plainName, description, rank: 0 }
    }
    return { group, trail: [tool.modeName], label, plainName, description, rank: 0 }
  }

  // Loose matching ignores spaces and punctuation, and runs only when the exact one finds nothing: "linex" finds Penpa+'s "Line x", yet
  // "Helper (x)" is not widened to every "x". Fields are squashed alone and joined by a space, so a loose word cannot match across two.
  // A word of only symbols ("×") squashes to nothing and stays as typed.
  const squash = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
  const looseText = (fields) => fields.map(squash).join(' ')
  // What is searched and what is typed take the same spelling.
  const searchText = (text) => text.toLowerCase().replace(/center/g, 'centre')
  const searchWords = (text) => searchText(text.trim()).split(/\s+/).filter(Boolean)
  const looseWords = (text) => searchWords(text).map((word) => squash(word) || word)
  const matchesSearch = (haystack, words) => words.every((word) => haystack.includes(word))

  // The words are `research/mouse-card-wording-2026-11.md`, every row checked on the board. An effect says what appears on the board; a
  // click that cycles reads `A → B → clear`.
  const CYCLE_END = 'clear'
  const clearing = (noun) => `starting on ${noun}: clear it`
  const SQUARE_ONLY = { squareOnly: true }
  const REMOVE_DRAG = ['Ctrl/Shift+drag', 'from a selected cell: those cells leave the selection']
  const selectRows = (what, double) => [
    ['Ctrl/Shift+click', 'cell added to the selection, again: removed'],
    ['Alt+drag', 'rectangle of cells selected', SQUARE_ONLY],
    ['Double click', `every cell with the same ${what} selected${double ? `; ${double}` : ''}`]
  ]
  const selecting = (what, digit, { extra = [], after = [], double } = {}) => {
    const [click, ...rest] = selectRows(what, double)
    return { left: 'only that cell selected', right: NOTHING, drag: 'many cells selected', digit, more: [click, ...extra, ...rest, ...after] }
  }
  const line = (drag, noun = 'a line') => ({ left: NOTHING, right: NOTHING, drag: `${drag}; ${clearing(noun)}`, more: [] })
  const clearMany = (mark) => `${mark} on many cells; starting on a ${mark}: clear many`
  // Penpa+ starts the marking only when the press lands on an edge.
  const crossEdges = ['Right drag', 'from an edge: × on each edge it passes; starting on a ×: clear them']
  const AS_A_CLICK = 'as a click where it starts'
  const alsoClears = ', also clears dots on the cell\'s corners and edges'
  const cornerOrEdgeDot = 'corner or edge: green dot → clear'
  const mineRows = (left, drag = 'starting on a marked cell: clear many') => ({
    left: `${left}${alsoClears}`,
    right: `cell: × → ${CYCLE_END}; ${cornerOrEdgeDot}`,
    drag,
    more: [['Right drag', clearMany('×')]]
  })
  const penRows = (kind, other) => ({
    left: `cell: ○ → × → dot · → ${CYCLE_END}; edge: × → ○ → ${CYCLE_END}; corner: × → ○ → ${CYCLE_END}`,
    right: 'the mark there cleared; with no mark, the whole line or edge line of one kind and colour',
    drag: `from a corner: ${kind} edge line along grid lines; from anywhere else: ${kind} line through cell centres, diagonals too; ` +
      `starting on a ${kind} one: clear them; a ${other} or arrow one is replaced`,
    more: [['Right drag', 'every Draw mark, line and edge line it crosses cleared']]
  })
  const thermoRows = (click, drag) => ({ left: click, right: NOTHING, drag: `${drag}; drag back to undo a step`, more: [] })
  const move = (what) => ({ left: NOTHING, right: NOTHING, drag: `${what} you entered, moved to an empty cell`, more: [] })
  const ARROWS = ['↖', '↑', '↗', '←', '', '→', '↙', '↓', '↘']
  const flick = (centre, what, keys) => ({
    left: `${centre} in the cell → ${CYCLE_END}`,
    right: NOTHING,
    drag: `from a cell: ${what} by direction`,
    keypad: keys.map((key, i) => `${ARROWS[i]}${key}`),
    more: []
  })

  const ROWS = {
    'surface/': {
      left: `colour in the cell → ${CYCLE_END}`,
      right: `right-click colour${SECOND_COLOUR_DOT} in the cell → ${CYCLE_END}`,
      drag: 'colour on many cells; starting on a coloured cell: clear many',
      digit: 'pick that colour (0–9)',
      more: [['Right drag', `right-click colour${SECOND_COLOUR_DOT} on many cells; starting on one: clear many`],
        ['Alt+drag', 'colour in a rectangle; starting on the colour: clear it', SQUARE_ONLY],
        ['Alt+right drag', `right-click colour${SECOND_COLOUR_DOT} in a rectangle`, SQUARE_ONLY]]
    },
    'multicolor/': selecting('colour', 'that colour (0–9) added to the selected cells, again: removed', { extra: [REMOVE_DRAG] }),
    'combi/blpo': {
      left: `shade → dot · → ${CYCLE_END}`,
      right: `dot · → shade → ${CYCLE_END}`,
      drag: 'the first cell\'s change repeated on each cell (shade, dot or clear)',
      more: []
    },
    'combi/shaka': {
      left: `dot · → ${CYCLE_END}`,
      right: NOTHING,
      drag: `from a cell toward a corner: black triangle filling that corner's half → ${CYCLE_END} (same way)`,
      more: []
    },

    'line/1': line('line through cell centres'),
    'line/2': line('line through cell centres, diagonals too'),
    'line/3': line('straight line from one cell centre to another, any angle, drawn on release', 'the same line'),
    'line/5': line('line in half steps, cell centre to edge middle, so it can stop at an edge'),
    'line/4': { left: `× on the edge between two cells → ${CYCLE_END}`, right: NOTHING, drag: AS_A_CLICK, more: [] },
    'combi/linex': { left: NOTHING, right: `× on the edge → ${CYCLE_END}`, drag: `line through cell centres; ${clearing('a line')}`, more: [crossEdges] },
    'combi/lineox': {
      left: `○ in the cell → × → ${CYCLE_END}`,
      right: `× in the cell → ○ → ${CYCLE_END}`,
      drag: `line through cell centres; ${clearing('a line')}`,
      more: []
    },
    'combi/linedir': {
      left: NOTHING,
      right: `edge: × → arrowhead one way → the other way → ${CYCLE_END}`,
      drag: `line through cell centres; ${clearing('a line')}`,
      more: [['Right drag', 'through cell centres, from one or from an edge: line, and on each edge it crosses an arrowhead pointing the way of the drag; ' +
                'starting on a line with a same-way arrowhead: clear them; ' +
                `from a cell toward an edge: arrowhead on that edge pointing that way → ${CYCLE_END} (same way)`]]
    },
    'combi/pen': penRows('solid', 'dashed'),
    'combi/pendash': penRows('dashed', 'solid'),
    'combi/penarrow': {
      left: `cell: ○ → × → dot · → ${CYCLE_END}; edge: × → ○ → arrowhead one way → the other way → ${CYCLE_END}; corner: × → ○ → ${CYCLE_END}`,
      right: 'the mark there cleared; with no mark, the whole line of one kind and colour',
      drag: 'line through cell centres, no diagonals, with an arrowhead on each edge it crosses, pointing the way of the drag; ' +
        'starting on a line with an arrowhead: clear them; a solid or dashed line is replaced',
      more: [['Right drag', 'every Draw mark and line it crosses cleared']]
    },
    'combi/yajilin': {
      left: `shaded cell → ${CYCLE_END}`,
      right: `cell: dot · → ${CYCLE_END}; edge: × → ${CYCLE_END}`,
      drag: `line through cell centres; ${clearing('a line')}`,
      more: [['Right drag', clearMany('dot ·')]]
    },
    'combi/hashi': {
      left: `× in the cell → ${CYCLE_END}`,
      right: `× in the cell → ${CYCLE_END}`,
      drag: `bridge between cells → double → ${CYCLE_END}`,
      more: []
    },
    'combi/rassisillai': {
      left: `○ in the cell → ${CYCLE_END}`,
      right: `shaded cell → ${CYCLE_END}`,
      drag: `line through cell centres; ${clearing('a line')}`,
      more: [['Right drag', 'shading on many cells; starting on a shaded cell: clear many']]
    },

    'lineE/1': line('line along grid lines'),
    'lineE/2': line('line along grid lines, and across cells corner to corner'),
    'lineE/3': line('straight line from one corner to another, any angle, drawn on release', 'the same line'),
    'lineE/6': line('line along grid lines in half steps, corner to edge middle, so it can stop mid-edge'),
    'lineE/4': { left: `× on the grid line → ${CYCLE_END}`, right: NOTHING, drag: AS_A_CLICK, more: [] },
    'lineE/5': {
      left: NOTHING,
      right: NOTHING,
      drag: 'grid lines it runs along cleared; starting on a cleared one: grid lines restored',
      more: []
    },
    'wall/': line('from the middle of an edge, across cells: a straight wall through their centres; it does not turn within a drag', 'a wall'),
    'combi/edgex': {
      left: NOTHING,
      right: `× on the edge, if no edge line is there → ${CYCLE_END}`,
      drag: `line along grid lines; ${clearing('a line')}`,
      more: [crossEdges]
    },
    'combi/edgexoi': {
      left: `cell: yellow → right-click colour${SECOND_COLOUR_DOT} → ${CYCLE_END}`,
      right: `edge: × → ${CYCLE_END}; cell: right-click colour${SECOND_COLOUR_DOT} → yellow → ${CYCLE_END}`,
      drag: `line along grid lines; ${clearing('a line')}`,
      more: []
    },
    'combi/edgesub': {
      left: NOTHING,
      right: NOTHING,
      drag: `from a corner: line along grid lines; from a cell: grey helper line through cell centres; ${clearing('either')}`,
      more: []
    },

    'number/1': selecting('number', 'number in the selected cells'),
    'number/10': selecting('number', 'large number in the selected cells'),
    'number/6': selecting('number', 'medium number in the selected cells'),
    'number/5': selecting('number', 'small number in the selected cells'),
    'number/7': selecting('number', 'candidate in the selected cells, again: removed', { double: 'on candidates: only that cell selected' }),
    'number/8': selecting('number', 'digit added to the long number in the selected cells'),
    'number/3': {
      left: 'cursor on the nearest cell corner spot; cell selected',
      right: 'cursor on the nearest cell corner spot',
      drag: AS_A_CLICK,
      digit: 'number at the cursor',
      more: []
    },
    'number/9': {
      left: 'cursor on the nearest cell side spot; cell selected',
      right: 'cursor on the nearest cell side spot',
      drag: AS_A_CLICK,
      digit: 'number at the cursor',
      more: []
    },
    'sudoku/1': selecting('digit', 'digit in the selected cells', {
      extra: [REMOVE_DRAG],
      after: [
        ['Shift+digit', 'corner mark in the selected cells', SQUARE_ONLY], ['Ctrl+digit', 'centre mark in the selected cells']]
    }),
    'sudoku/2': selecting('digit', 'corner mark in the selected cells', { extra: [REMOVE_DRAG], double: 'on corner marks only: selection cleared' }),
    'sudoku/3': selecting('digit', 'centre mark in the selected cells', { extra: [REMOVE_DRAG] }),
    'combi/numfl': flick('5', 'a digit', ['1', '2', '3', '4', '5', '6', '7', '8', '9']),
    'combi/alfl': flick('E', 'a letter', ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'dash']),

    'combi/blwh': {
      left: `white ○ → black ● → ${CYCLE_END}`,
      right: `black ● → white ○ → ${CYCLE_END}`,
      drag: 'the first cell\'s change repeated on each cell',
      more: [['Given circles', 'left alone']]
    },
    'combi/star': {
      left: `star ★ → ${CYCLE_END}${alsoClears}; on a ×: clear`,
      right: `cell: × → ${CYCLE_END}; ${cornerOrEdgeDot}`,
      drag: 'starting on a marked cell: clear many',
      more: [['Right drag', clearMany('×')]]
    },
    'combi/akari': {
      left: `bulb 💡 → ${CYCLE_END}; on a dot: bulb`,
      right: `cell: dot · → ${CYCLE_END}; on a bulb: dot; edge: × → ${CYCLE_END}`,
      drag: `dashed helper line through cell centres; ${clearing('a line')}`,
      more: [['Right drag', clearMany('dot ·')]]
    },
    'combi/battleship': {
      left: `ship middle ■ → ● → · → water ≈ → ${CYCLE_END}; on a ship end: clear`,
      right: `water ≈ → ${CYCLE_END}`,
      drag: 'from an empty cell: ship end, its body toward where you drag (round side away); starting on · or ≈: that mark on each cell',
      more: [['Right drag', 'water on many cells; starting on water: clear many'], ['Given ship pieces', 'left alone']]
    },
    'combi/tents': {
      left: `tent ▲ → dot · → ${CYCLE_END}`,
      right: `cell: dot · → ▲ → ${CYCLE_END}; edge: × → ${CYCLE_END}`,
      drag: `line between cell centres, to link a tent to its tree; ${clearing('a line')}`,
      more: []
    },
    'combi/mines': mineRows(`mine 💣 → ${CYCLE_END}`),
    'combi/doublemines': mineRows(`mine 💣 → two 💣💣 → ${CYCLE_END}`, 'starting on 💣💣 or ×: clear many'),
    'combi/magnets': { left: `+ → − → shade → ${CYCLE_END}`, right: `shade → − → + → ${CYCLE_END}`, drag: AS_A_CLICK, more: [] },
    'combi/arrowS': { left: 'on an arrow: clear it', right: NOTHING, drag: 'from a cell: arrow pointing the way you drag (8 directions)', more: [] },

    'special/thermo': thermoRows('on the bulb: clear the thermometer', 'thermometer from the bulb cell through cells, diagonals too'),
    'special/nobulbthermo': thermoRows('on the first cell: clear the thermometer', 'thermometer through cells, diagonals too'),
    'special/arrows': thermoRows('on the circle: clear the arrow', 'arrow from the circled cell through cells, diagonals too'),
    'special/direction': thermoRows('on the tail cell: clear the arrow', 'arrow through cells, head at the last cell, diagonals too'),
    'special/squareframe': thermoRows('on the first cell: clear the frame', 'grey band through the cells, following the path (an L stays an L)'),
    'special/polygon': {
      left: 'corner at the nearest grid corner: the first click starts the polygon, each later click adds a corner',
      right: NOTHING,
      drag: AS_A_CLICK,
      more: [['Closing click', 'on the first or last corner: finishes the polygon (closed, filled shape either way)']]
    },
    'cage/1': {
      left: `free cell: 1-cell cage → ${CYCLE_END}; caged cell: clear its whole cage (a cage in another style: restyle it to this one → clear)`,
      right: NOTHING,
      drag: 'cage around the cells; nothing if any of them is already caged',
      more: []
    },
    'cage/2': line('cage line through points a quarter cell in from the corners', 'a cage line'),
    'move/1': move('a number or shape'),
    'move/2': move('a number'),
    'move/3': move('a shape')
  }

  // Which set a shape gets is the tool's `onOff`, Penpa+'s `onoff_symbolmode_list`.
  const SHAPE_ROWS = {
    versions: {
      left: `the chosen version → ${CYCLE_END}; on another version: the chosen version`,
      right: 'cursor on the cell',
      drag: AS_A_CLICK,
      digit: `the version with that digit at the cursor → ${CYCLE_END} (same digit)`,
      more: []
    },
    onOff: {
      left: 'cursor on the cell',
      right: 'cursor on the cell',
      drag: AS_A_CLICK,
      digit: 'the part with that digit added at the cursor, again: removed',
      more: []
    }
  }

  const SHAPE_NAMES = {
    cross: 'Cross arms',
    arrow_B_B: 'Arrow, fat black',
    arrow_B_G: 'Arrow, fat grey',
    arrow_B_W: 'Arrow, fat white',
    arrow_N_B: 'Arrow, thin black',
    arrow_N_G: 'Arrow, thin grey',
    arrow_N_W: 'Arrow, thin white',
    arrow_tri_B: 'Arrow, triangle black',
    arrow_tri_G: 'Arrow, triangle grey',
    arrow_tri_W: 'Arrow, triangle white',
    bars_B: 'Bars, black',
    bars_G: 'Bars, grey',
    bars_W: 'Bars, white',
    arrow_cross: 'Arrow cross',
    arrow_Short: 'Arrow, short and fat',
    arrow_S: 'Arrow, small',
    arrow_eight: 'Arrows, 8-way',
    arrow_fouredge_B: 'Edge arrows, black',
    arrow_fouredge_G: 'Edge arrows, grey',
    arrow_fouredge_E: 'Edge arrows, green',
    arrow_GP: 'Arrow, graphic',
    arrow_GP_C: 'Arrow, graphic, in a circle',
    degital_B: 'Segment digit, black',
    degital_G: 'Segment digit, grey',
    degital_E: 'Segment digit, green',
    degital_f: 'Segment digit, outline',
    ox_B: '○ △ □ ×, black',
    ox_G: '○ △ □ ×, grey',
    ox_E: '○ △ □ ×, green',
    math: 'Maths signs, black',
    math_G: 'Maths signs, green',
    inequality: 'Inequality signs',
    tri: 'Corner triangles',
    dice: 'Dice pips',
    tents: 'Trees, tents, water, fish',
    star: 'Stars',
    sun_moon: 'Sun, moon, bulb, bomb',
    line: 'Lines in a cell',
    frameline: 'Frame lines',
    kakuro: 'Kakuro clue box',
    'battleship_B+': 'Ship, curvy, black',
    'battleship_G+': 'Ship, curvy, grey',
    'battleship_W+': 'Ship, curvy, white',
    slovak: 'Slovak sums',
    angleloop: 'Angle loop'
  }

  const SHAPE_NOTES = Object.fromEntries(['B', 'G', 'W'].map((colour) => [`arrow_N_${colour}`, 'Notched arrow']))

  const submodeLabel = (tool) => (tool.mode === 'symbol' && SHAPE_NAMES[tool.submode]) || tool.submodeName

  function mouseRows (tool) {
    if (tool.mode === 'symbol') {
      return tool.onOff ? SHAPE_ROWS.onOff : SHAPE_ROWS.versions
    }
    return ROWS[toolKey(tool)] ?? { left: NOTHING, right: NOTHING, drag: NOTHING, more: [] }
  }

  const SELF_NAMING_MODES = ['combi', 'special', 'symbol']

  const capitalised = (text) => text.charAt(0).toUpperCase() + text.slice(1)

  // The one name a Recent chip may shorten, when the full name does not fit it (Chris, 2026-12-02; never Pinned, 2026-12-04).
  const SHORT_NAMES = { 'number/7': 'Candidates' }

  function nameParts (tool) {
    const short = SHORT_NAMES[toolKey(tool)]
    if (!tool.submodeName) {
      return { mode: null, name: tool.modeName, short }
    }
    if (SELF_NAMING_MODES.includes(tool.mode)) {
      return { mode: null, name: submodeLabel(tool), short }
    }
    return { mode: tool.modeName, name: capitalised(tool.submodeName), short }
  }

  function chipLabel (tool) {
    const { mode, name } = nameParts(tool)
    return mode ? `${mode} ${name}` : name
  }

  const tooltipAttrs = (tool) => {
    const plainName = TOOL_WORDING[toolKey(tool)]?.[1]
    return plainName ? { title: plainName } : {}
  }

  // `hidden`: the chip is shortened or cut. A tool with a short name always gets the full name, since its plain name reads like it.
  function chipTooltip (tool, hidden) {
    const plainName = tooltipAttrs(tool).title
    const label = chipLabel(tool)
    if (!hidden && !nameParts(tool).short) {
      return plainName ?? label
    }
    return plainName && plainName !== label ? `${plainName}: ${label}` : label
  }

  // The Penpa+ name loses the mode its branch shows, so the same text is never shown twice.
  function rowNames (tool, label, plainName, parent) {
    const same = (a, b) => a.toLowerCase() === b.toLowerCase()
    const { mode, name } = nameParts(tool)
    const penpaName = mode === parent.label ? name : label
    if (same(plainName, parent.label)) {
      return { shown: penpaName, penpa: '' }
    }
    return { shown: plainName, penpa: same(penpaName, plainName) ? '' : penpaName }
  }

  // The groups that hold a tool, each a tree with the tools as its leaves.
  function toolTree (tools) {
    const node = (parent, label, level, tool = null, place = null) => {
      const made = { key: parent ? `${parent.key}/${label}` : label, label, level, parent, children: [], tool, description: place?.description }
      if (tool) {
        const ancestors = []
        for (let at = parent; at; at = at.parent) {
          ancestors.push(at.label)
        }
        made.names = rowNames(tool, label, place.plainName, parent)
        // A radio's sub-mode value is a bare digit nobody saw in Penpa+, so it is no name.
        const names = [...tool.labels, tool.mode, /^\d*$/.test(tool.submode ?? '') ? null : tool.submode].filter(Boolean)
        // A search still finds a tool of the fork's own by the name it is stored under.
        made.oldNames = tool.isOurs ? [] : names
        // `submodeName` holds Shape header words that `labels` lacks ("Triangular"). It is never hinted as Penpa+'s: the bridge makes some up.
        const fields = [...ancestors, label, place.plainName, place.description, tool.modeName, tool.submodeName ?? '', ...names]
        // `text` and `looseText` leave out the group's title, the last of the ancestors, which `title` and `looseTitle` hold.
        const untitled = [...ancestors.slice(0, -1), ...fields.slice(ancestors.length)]
        made.text = untitled.join(' ').toLowerCase()
        made.looseText = looseText(untitled)
        made.title = ancestors.at(-1).toLowerCase()
        made.looseTitle = looseText([ancestors.at(-1)])
        made.shownNames = [label, place.plainName]
        // The mode's name is left out: every sub-mode shares it.
        made.hiddenNames = names.filter((name) => name !== tool.modeName && name !== tool.mode)
        made.subgroupNames = ancestors.slice(0, -1)
        made.groupName = ancestors.at(-1)
      }
      parent?.children.push(made)
      return made
    }
    const roots = TOOL_GROUPS.map(([id, title]) => ({ ...node(null, id, 1), label: title }))
    tools.map((tool) => ({ tool, place: placeTool(tool) })).sort((a, b) => a.place.rank - b.place.rank).forEach(({ tool, place }) => {
      const parent = place.trail.reduce((at, label) => at.children.find((c) => c.label === label && !c.tool) ?? node(at, label, at.level + 1),
        roots.find((root) => root.key === place.group))
      node(parent, place.label, parent.level + 1, tool, place)
    })
    return roots.filter((root) => root.children.length)
  }

  // The groups with Sudoku's own tools in one of their own, first, on a grid that has them.
  function toolTreeSudokuFirst (tools) {
    const roots = toolTree(tools)
    const holder = roots.find((root) => root.children.some(isSudoku))
    if (!holder) {
      return roots
    }
    const sudoku = holder.children.find(isSudoku)
    holder.children = holder.children.filter((child) => child !== sudoku)
    return [sudoku, ...roots.filter((root) => root.children.length)]
  }
  const isSudoku = ({ children }) => children.length > 0 && children.every(({ tool }) => tool?.mode === 'sudoku')

  const leavesOf = (node) => (node.tool ? [node] : node.children.flatMap(leavesOf))

  // A leaf for a page that shows the tool as `name`: a search finds it by that too, by `words`, and by "cross" for a × in a name, and its
  // plain name is one the row hides. `penpaName` is Penpa+'s name for it now, null where that is no other, and explains a match before the
  // older ones.
  function leafNamed (leaf, name, penpaName, words) {
    const crossNames = [name, ...leaf.shownNames].filter((shown) => shown.includes('×')).map((shown) => shown.replaceAll('×', 'cross'))
    const added = [name, ...crossNames, ...words]
    return {
      ...leaf,
      label: name,
      oldNames: [penpaName, ...leaf.oldNames].filter(Boolean),
      text: `${leaf.text} ${added.join(' ').toLowerCase()}`,
      looseText: `${leaf.looseText} ${looseText(added)}`,
      shownNames: [leaf.label, name],
      hiddenNames: [...leaf.shownNames, ...leaf.hiddenNames, ...crossNames]
    }
  }

  // The `leaves` a search finds, as a map to `{ score, oldName }`: the lowest score is the best match, and `oldName` is the Penpa+ name
  // that explains a match the tool's own label does not hold, null where it does. Null for a search with no word in it.
  function searchTools (leaves, text) {
    const words = searchWords(text)
    if (!words.length) {
      return null
    }
    const exact = matchesOf(leaves, words, false)
    return exact.size ? exact : matchesOf(leaves, looseWords(text), true)
  }

  function matchesOf (leaves, words, isLoose) {
    const asText = (names) => (isLoose ? looseText(names) : names.join(' ').toLowerCase())
    const holds = (names) => matchesSearch(asText(names), words)
    const typed = words.join(isLoose ? '' : ' ')
    const starts = (names) => names.some((name) => asText([name]).startsWith(typed))
    // A name the row shows beats one it hides, so "cage" picks Cage Killer before Frame lines (Penpa+'s "Cage Lines").
    function scoreOf ({ shownNames, hiddenNames, subgroupNames, groupName }) {
      const own = [...shownNames, ...hiddenNames]
      const tiers = [
        () => starts(shownNames),
        () => starts(hiddenNames),
        () => holds(shownNames),
        () => holds(own),
        () => holds([...own, ...subgroupNames]),
        () => holds([...own, ...subgroupNames, groupName])
      ]
      const tier = tiers.findIndex((isIn) => isIn())
      return tier < 0 ? tiers.length : tier
    }
    const oldNameOf = ({ label, oldNames }) => (holds([label]) ? null : oldNames.find((name) => holds([name])) ?? null)
    const textOf = (leaf) => (isLoose ? leaf.looseText : leaf.text)
    const titledTextOf = (leaf) => `${isLoose ? leaf.looseTitle : leaf.title} ${textOf(leaf)}`
    const matching = leaves.filter((leaf) => matchesSearch(titledTextOf(leaf), words))
    // A group's title brings in its other tools only while no tool's own name matches.
    const isNamed = matching.some((leaf) => holds([...leaf.shownNames, ...leaf.hiddenNames]))
    const found = isNamed ? matching.filter((leaf) => matchesSearch(textOf(leaf), words)) : matching
    return new Map(found
      .map((leaf) => [leaf, { score: scoreOf(leaf), oldName: oldNameOf(leaf) }]))
  }

  const ORIENTATION_NAMES = {
    R: 'right', UR: 'up and right', U: 'up', UL: 'up and left', L: 'left', DL: 'down and left', D: 'down', DR: 'down and right'
  }

  // The marks `engine.listMarks` lists.
  // The phone page's keypad shows these, and a phone has no right click: its `second-colour` is not named after one, as the
  // desk's right-click colour is.
  const MARK_NAMES = {
    star: 'Star',
    cross: '×',
    dot: 'Dot',
    'edge-cross': 'Edge ×',
    arrowhead: 'Arrowhead',
    circle: '○',
    shade: 'Shade',
    tent: 'Tent',
    bulb: 'Bulb',
    mine: 'Mine',
    'two-mines': 'Two mines',
    plus: '+',
    minus: '−',
    'white-circle': 'White circle',
    'black-circle': 'Black circle',
    'ship-middle': 'Ship middle',
    'ship-circle': 'Ship circle',
    water: 'Water',
    yellow: 'Yellow',
    'second-colour': 'Second colour',
    combo: 'All in turn'
  }

  // The groups of choices `tool` has on this board, in the order a page shows them. `noun` names one version; `isColour` is a
  // tool whose styles are its colours. A `colour` group is there for a tool that can take a colour of its own:
  // `engine.getToolColour()` is null while the solver has custom colours off.
  function optionGroups (tool) {
    const noun = tool.onOff ? 'Part' : 'Version'
    const isColour = tool.mode === 'surface' || tool.mode === 'multicolor'
    const orientations = tool.mode === 'number' ? engine.listOrientations() : []
    return [
      ...(tool.mode === 'symbol' ? [{ kind: 'versions', heading: `${noun}s`, noun, entries: engine.listVersions(tool.submode) }] : []),
      ...(tool.styles.length ? [{ kind: 'styles', heading: isColour ? 'Colour' : 'Style', isColour, entries: tool.styles }] : []),
      ...(engine.toolTakesColour(tool) ? [{ kind: 'colour', heading: 'Colour' }] : []),
      ...(orientations.length ? [{ kind: 'orientation', heading: 'Orientation', entries: orientations.map((direction) => ({ direction, name: ORIENTATION_NAMES[direction] })) }] : []),
      ...(tool.drawsOnEdges ? [{ kind: 'edges', heading: 'Draw on edges', entries: [{ value: true, name: 'On' }, { value: false, name: 'Off' }] }] : [])
    ]
  }

  window.toolGuide = { toolTree, toolTreeSudokuFirst, leavesOf, leafNamed, searchTools, optionGroups, MARK_NAMES, nameParts, chipTooltip, tooltipAttrs, NOTHING, AS_A_CLICK, SECOND_COLOUR_DOT, placeTool, searchText, searchWords, matchesSearch, mouseRows, toolKey, toolOfKey, findTool, toolRef, toolCall, chipLabel }
})()
