// The Bridge's topic file for the tool catalog, the pictures of what a tool places, and the tool in use.
/* global DRAG_KINDS, engineParts */
(function () {
  'use strict'

  const {
    engine, addToEngine, SURFACE_COLOURS, TEXT_STYLE_DISC, colourOf, textSampleOf, holds, endHolds, noPuzzle, queueChange, requireSetterPage,
    withFields, boardCanvas
  } = engineParts

  // ---- A Shape's versions, each drawn by the engine's own symbol drawing.

  const PICTURE_CELL = 36
  // Room round the cell for the shapes that draw on its edges.
  const PICTURE_SIDE = PICTURE_CELL * 1.2
  const FAR_SIDE = PICTURE_CELL * 14
  const FAINT_ABOVE = 235
  const versionLists = new Map()

  // The colour a digit would be entered in, as `key_number` picks it: none for the shape's own.
  function shapeColour (submode) {
    const colour = UserSettings.custom_colors_on && pu.get_customcolor()
    return colour && !tinycolor.equals(colour, CustomColor.default_symbol_color(submode)) ? colour : undefined
  }

  // The shape drawn alone, its cell `size` px, in the middle of a canvas `side` px square: `reach` is how far from the middle
  // it draws, in canvas px (-1: nothing), and `faint` says it is all white or nearly.
  function drawAlone (side, size, submode, value, colour) {
    // `size` sets the drawing's scale. The cell named is any real one: some grids read its number of sides, and throw without a cell.
    return drawSquare(side, (ctx) => withFields(pu, { size }, () => pu.draw_symbol_select_ccolor(ctx, side / 2, side / 2, value, submode, pu.center_n, colour)))
  }

  function drawSquare (side, draw) {
    const canvas = document.createElement('canvas')
    const width = canvas.width = canvas.height = Math.round(side * pu.resol)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    ctx.scale(pu.resol, pu.resol)
    draw(ctx)
    const { data } = ctx.getImageData(0, 0, width, width)
    let reach = -1
    let faint = true
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3]) {
        const x = (i / 4) % width
        const y = Math.floor(i / 4 / width)
        reach = Math.max(reach, Math.abs(x + 0.5 - width / 2), Math.abs(y + 0.5 - width / 2))
        faint &&= data[i] > FAINT_ABOVE && data[i + 1] > FAINT_ABOVE && data[i + 2] > FAINT_ABOVE
      }
    }
    return { canvas, data, reach, faint }
  }

  // `{ picture, faint }`, the picture a data URL, or null where the version draws nothing. A drawing that reaches past the
  // picture (Darts' rings) is drawn at a smaller size, which keeps its lines as thick.
  function versionPicture (submode, value, colour) {
    const half = PICTURE_SIDE * pu.resol / 2
    let drawn = drawAlone(PICTURE_SIDE, PICTURE_CELL, submode, value, colour)
    // Nothing inside the picture, or ink on its edge: measured again on a wide canvas.
    if (drawn.reach < 0 || drawn.reach >= drawn.canvas.width / 2 - 1) {
      const { reach } = drawAlone(FAR_SIDE, PICTURE_CELL, submode, value, colour)
      if (reach > half) {
        drawn = drawAlone(PICTURE_SIDE, PICTURE_CELL * half / reach, submode, value, colour)
      }
    }
    return drawn.reach < 0 ? null : { picture: drawn.canvas.toDataURL(), faint: drawn.faint }
  }

  // The same array until something a picture shows changes, so a caller can tell by identity.
  function versionsOf (submode) {
    const colour = shapeColour(submode)
    const key = [pu.gridtype, submode, colour, pu.theta, pu.reflect, pu.resol].join('/')
    if (!versionLists.has(key)) {
      const parts = pu.onoff_symbolmode_list[submode]
      const digits = Array.from({ length: parts || 10 }, (_, i) => (i + 1) % 10)
      const list = digits.flatMap((digit) => {
        const value = parts ? Array.from({ length: parts }, (_, i) => Number(i === digit - 1)) : digit
        const drawn = versionPicture(submode, value, colour)
        return drawn ? [Object.freeze({ digit, ...drawn })] : []
      })
      versionLists.set(key, Object.freeze(list))
    }
    return versionLists.get(key)
  }

  // A mark as small as a dot is drawn up to three times its size: on a key it is all there is to see.
  const LEAST_REACH = 0.3
  const MOST_ZOOM = 3
  function markPicture (shape, version) {
    const drawnAt = (zoom) => drawAlone(PICTURE_SIDE, PICTURE_CELL * zoom, shape, version)
    const { canvas: { width }, reach } = drawnAt(1)
    const { canvas, faint } = drawnAt(Math.min(MOST_ZOOM, Math.max(1, LEAST_REACH * width / 2 / reach)))
    return { picture: canvas.toDataURL(), faint }
  }

  // The same array until something a picture shows changes, as for versions.
  function marksOf (submode) {
    const key = ['marks', pu.gridtype, submode, pu.secondcolor, pu.theta, pu.reflect, pu.resol].join('/')
    if (!versionLists.has(key)) {
      const marks = pu.finger_marks(submode).map(({ mark, at, feature, value }) => {
        const [version, shape] = [value].flat()
        const drawn = !['cell', 'any'].includes(at) ? null : feature === 'surface' ? { swatch: colourOf('surface', value) } : markPicture(shape, version)
        return Object.freeze({ mark, ...drawn })
      })
      versionLists.set(key, Object.freeze(marks.length ? [...marks, Object.freeze({ mark: Puzzle.COMBO, isCombo: true })] : marks))
    }
    return versionLists.get(key)
  }

  // The luminance over which an ink has less than 3:1 on white, WCAG's least for a graphic.
  const PALE_ABOVE = 0.3
  const SOLID_ALPHA = 128
  function isPale (data) {
    for (let i = 0; i < data.length; i += 4) {
      const [r, g, b] = [data[i], data[i + 1], data[i + 2]].map((v) => (v / 255) ** 2.2)
      if (data[i + 3] >= SOLID_ALPHA && 0.2126 * r + 0.7152 * g + 0.0722 * b <= PALE_ABOVE) {
        return false
      }
    }
    return true
  }

  const symbolPictures = new Map()
  function symbolsPicture (symbols) {
    const key = JSON.stringify([symbols, pu.gridtype, pu.theta, pu.reflect, pu.resol])
    if (!symbolPictures.has(key)) {
      const { canvas, data, reach } = drawSquare(PICTURE_SIDE, (ctx) => symbols.forEach(({ symbol, version = 1, x, y, cell }) => {
        const parts = pu.onoff_symbolmode_list[symbol]
        withFields(pu, { size: cell * PICTURE_SIDE }, () =>
          pu.draw_symbol_select_ccolor(ctx, x * PICTURE_SIDE, y * PICTURE_SIDE, parts ? Array(parts).fill(1) : version, symbol, pu.center_n))
      }))
      symbolPictures.set(key, reach < 0 ? null : Object.freeze({ picture: canvas.toDataURL(), pale: isPale(data) }))
    }
    return symbolPictures.get(key)
  }

  // ---- The tool catalog: what the link offers. A tool is a mode, a sub-mode and a style, each null where there is none.

  const COLOUR_STYLE_NAMES = new Set([...SURFACE_COLOURS.map(([, name]) => name), 'green', 'black', 'grey', 'red', 'blue', 'dark blue'])

  // The key that picks each Surface colour, which Penpa+'s `surfaceKeys` (main_keys.js) deals out in a different order from the colours' own
  // numbers. Multicolor's keys pick the same colours.
  const SURFACE_KEY_OF_STYLE = { 1: '1', 8: '2', 3: '3', 4: '4', 2: '5', 5: '6', 6: '7', 7: '8', 9: '9', 10: '0', 11: '11', 12: '12' }

  function styleBoxOf (mode, submode) {
    const row = mode === 'combi' ? TOOL_TABLE.composites.find((c) => c.submode === submode) : TOOL_TABLE.modes[mode]
    return row?.styles ?? null
  }

  function penStylesOf (mode, submode) {
    return mode === 'combi' ? TOOL_TABLE.composites.find((c) => c.submode === submode).penStyles : undefined
  }

  function stylesOf (mode, submode) {
    const box = styleBoxOf(mode, submode)
    if (box === null) {
      return []
    }
    const own = penStylesOf(mode, submode)
    return TOOL_TABLE.styles[box].filter(([style]) => own?.includes(style) ?? true).map(([style, name]) => {
      const swatch = COLOUR_STYLE_NAMES.has(name) ? colourOf(box, style) : null
      const sample = box === 'number' && style in TEXT_STYLE_DISC ? textSampleOf(style) : null
      return { style, name, swatch, sample, key: box === 'surface' ? SURFACE_KEY_OF_STYLE[style] ?? null : null }
    })
  }

  // Only what the square grid's `penpa_modes` list names can be left out by another grid type.
  function gridOffers (list, id) {
    return !penpa_modes.square[list].includes(id) || penpa_modes[pu.gridtype][list].includes(id)
  }

  function shapeTools () {
    return TOOL_TABLE.shapes.filter(({ group }) => ['ms1', 'ms3', 'ms4'].every((list) => gridOffers(list, group)))
      .flatMap(({ name, rows }) => rows.filter(([submode]) => gridOffers('ms', submode))
        .map(([submode, label]) => ({ submode, submodeName: name ? `${name} ${label}` : label, labels: [label, submode] })))
  }

  function compositeTools () {
    return penpa_modes[pu.gridtype].combisub.map((name) => {
      const { label } = TOOL_TABLE.composites.find((c) => c.submode === name)
      return { submode: name, submodeName: label, labels: [label] }
    })
  }

  function radioTools (mode, hidden) {
    return (TOOL_TABLE.modes[mode].subs ?? []).flatMap(([submode, label, name]) => {
      const id = `${mode}${submode}`
      if (!penpa_modes[pu.gridtype].sub.includes(id) || hidden.some((h) => h.subs.includes(id))) {
        return []
      }
      return [{ submode, submodeName: name ?? label, labels: [label] }]
    })
  }

  // Whether Draw on Edges changes where this tool draws: Penpa+'s `type_set` answers differently with the option on and off.
  // `type_set` reads only the mode record of `this` for the modes that matter here, so a record naming the tool stands in for putting Penpa+ on it.
  function drawsOnEdgesOf (mode, submode) {
    const stoodIn = { mode: { qa: 'pu_a', pu_a: { edit_mode: mode, [mode]: [submode] } } }
    const typesWith = (draw) => withFields(UserSettings, { _draw_edges: draw }, () => JSON.stringify(pu.type_set.call(stoodIn)))
    return typesWith(true) !== typesWith(false)
  }

  function buildCatalog () {
    const hidden = [pu.mmode === 'solve' && TOOL_TABLE.hidden.solve, pu.comp && TOOL_TABLE.hidden.contest].filter(Boolean)
    return penpa_modes[pu.gridtype].mode.filter((mode) => !hidden.some((h) => h.modes.includes(mode))).flatMap((mode) => {
      const subTools = mode === 'symbol' ? shapeTools() : mode === 'combi' ? compositeTools() : radioTools(mode, hidden)
      const modeName = mode_names[mode] ?? mode
      const own = [{ submode: null, submodeName: null, labels: [] }]
      return (subTools.length || mode === 'symbol' || mode === 'combi' ? subTools : own).map((sub) => ({
        mode,
        modeName,
        submode: sub.submode,
        submodeName: sub.submodeName,
        name: [modeName, sub.submodeName].filter(Boolean).join(' · '),
        labels: [TOOL_TABLE.modes[mode].label, ...sub.labels],
        isOurs: penStylesOf(mode, sub.submode) !== undefined,
        // Whether a Shape's digits switch its parts on and off is Penpa+'s `onoff_symbolmode_list`, one per grid type.
        onOff: mode === 'symbol' && Boolean(pu.onoff_symbolmode_list[sub.submode]),
        drawsOnEdges: drawsOnEdgesOf(mode, sub.submode),
        styles: stylesOf(mode, sub.submode)
      }))
    })
  }

  let catalog = null
  function toolCatalog () {
    if (typeof pu === 'undefined') {
      throw noPuzzle()
    }
    catalog ??= buildCatalog()
    return catalog
  }

  // Penpa+ stores a mode with no sub-mode as "" and a missing one as undefined.
  function rememberedSubmode (value) {
    return value === undefined || value === '' ? null : String(value)
  }

  function requireTool (mode, submode) {
    const ofMode = toolCatalog().filter((t) => t.mode === mode)
    if (!ofMode.length) {
      throw new RangeError(`engine.setTool: no mode "${String(mode)}"; the link offers ${[...new Set(toolCatalog().map((t) => t.mode))].join(', ')}`)
    }
    const tool = ofMode.find((t) => t.submode === submode)
    if (!tool) {
      throw new RangeError(`engine.setTool: mode "${mode}" has no sub-mode ${JSON.stringify(submode)}`)
    }
    return tool
  }

  // The modes whose typed keys write what was typed.
  const TEXT_MODES = ['number', 'sudoku']
  const DELETE_KEY_CODE = 46

  Object.assign(engineParts, {
    toolCatalog
  })

  addToEngine('tools', {
    // Every tool the link offers, in the order of Penpa+'s mode list. `labels` are the English names Penpa+'s own menus give it,
    // or, where `isOurs`, the fork's own names for a tool Penpa+ lacks.
    // A style has a display name, a `swatch` (null where the style is no colour), the `key` that picks a Surface or Multicolor
    // colour (null elsewhere) and, for Number's text styles drawn as outline or on a disc, a `sample` of how Penpa+ paints them.
    listTools () {
      return structuredClone(toolCatalog())
    },

    // The tool in use: Penpa+'s current mode with that mode's sub-mode and style.
    getTool () {
      const mode = pu.mode[pu.mode.qa].edit_mode
      const [submode, style] = pu.mode[pu.mode.qa][mode]
      const listed = toolCatalog().find((t) => t.mode === mode && t.submode === rememberedSubmode(submode))
      // A key or a script can put Penpa+ in a mode the catalogue leaves out; it is still the tool in use.
      const current = listed?.styles.find((s) => s.style === Number(style))
      return { mode, submode: rememberedSubmode(submode), style: current ? current.style : null }
    },

    // What each digit draws with Shape `submode`, in the style and colour a digit would use: `{ digit, picture, faint }`,
    // the picture a data URL, `faint` where it is too near white to read on white. A digit that draws nothing is left out. On a shape built from parts, a digit's picture is its part.
    listVersions (submode) {
      boardCanvas()
      requireTool('symbol', submode)
      return versionsOf(submode)
    },

    // Penpa+'s own drawing of one or more symbols in one square: `{ picture, pale }`, the picture a data URL, `pale` where no ink
    // in it reads on white. `version` is the first where it is left out, and a symbol built from parts has them all; null
    // where the board's grid draws nothing for them. `x` and `y` are the middle of the symbol's cell and `cell` its side, in
    // parts of the square's side.
    drawSymbols (symbols) {
      boardCanvas()
      return symbolsPicture(symbols)
    },

    // The digit a board click places with the tool in use; null where a click places none.
    getVersion () {
      const { mode, submode } = engine.getTool()
      return mode !== 'symbol' || pu.onoff_symbolmode_list[submode] ? null : Puzzle.chosenVersion(submode)
    },

    // With a Shape tool: chooses the version a click places, or, on a shape built from parts, switches that part at the
    // cursor as its digit does. Returns false, changing nothing, while the solver's pause covers the board.
    pickVersion (digit) {
      boardCanvas()
      if (engine.getTimer().covered) {
        return false
      }
      const { mode, submode } = engine.getTool()
      if (mode !== 'symbol') {
        throw new Error(`engine.pickVersion: the tool is ${mode}, not symbol`)
      }
      if (!versionsOf(submode).some((version) => version.digit === digit)) {
        throw new RangeError(`engine.pickVersion: ${submode} has no version ${JSON.stringify(digit)}`)
      }
      if (pu.onoff_symbolmode_list[submode]) {
        pu.key_number(String(digit))
      } else {
        pu.choose_version(submode, digit)
        queueChange()
      }
      return true
    },

    // The marks a finger chooses from with the tool, none for one with a single mark or no Composite: `{ mark, picture, faint }`, the
    // picture as in `listVersions`, or `{ mark, swatch }` for a shade; a mark that lies on an edge or a corner has neither.
    // Last is `combo`, with which repeated taps go through the marks.
    listMarks ({ mode, submode }) {
      boardCanvas()
      requireTool(mode, submode)
      return marksOf(mode === 'combi' ? submode : null)
    },

    // The mark a finger places with the tool in use; null where it has none to choose from.
    getMark: () => pu.chosen_finger_mark(),

    // Chooses the mark a finger places with the tool in use, which keeps it while the page is open.
    pickMark (mark) {
      boardCanvas()
      const { mode, submode } = engine.getTool()
      if (!engine.listMarks({ mode, submode }).some((listed) => listed.mark === mark)) {
        throw new RangeError(`engine.pickMark: ${mode} ${submode} has no mark ${JSON.stringify(mark)}`)
      }
      pu.choose_finger_mark(submode, mark)
      queueChange()
    },

    // What a finger's drag draws with Draw and Draw dashed, `both`, `lines` or `edges`, while one of them is in use; null with any other tool.
    getDragKind: () => pu.line_tool()?.or_edges ? Puzzle.dragKind : null,

    // For both tools, whichever is in use, and kept while the page is open.
    setDragKind (kind) {
      if (!Object.values(DRAG_KINDS).includes(kind)) {
        throw new RangeError(`engine.setDragKind: no kind ${JSON.stringify(kind)}`)
      }
      Puzzle.dragKind = kind
    },

    toolTakesText: ({ mode }) => TEXT_MODES.includes(mode),

    // Enters `text` as the tool in use enters a typed letter, at the cursor or in every selected cell.
    // Returns false, changing nothing, while the solver's pause covers the board, or where the sub-mode takes none of `text`.
    enterText (text) {
      boardCanvas()
      if (typeof text !== 'string' || text === '') {
        throw new TypeError('engine.enterText: text must be a non-empty string')
      }
      if (engine.getTimer().covered) {
        return false
      }
      const { mode, submode } = engine.getTool()
      if (!TEXT_MODES.includes(mode)) {
        throw new Error(`engine.enterText: the tool is ${mode}, not ${TEXT_MODES.join(' or ')}`)
      }
      // Normal and Arrow replace what a cell holds, so they take the text whole; the others add to it, a character at a time
      // as typing does, which keeps their length limits.
      const letters = mode === 'number' && ['1', '2'].includes(submode) ? [text] : [...text]
      // Candidates holds the digits 1 to 9 alone.
      if (mode === 'number' && submode === '7' && !letters.some((letter) => /^[1-9]$/.test(letter))) {
        return false
      }
      // `true`: Sudoku takes z, x, c and v as text, though typed they are shortcuts.
      letters.forEach((letter) => pu.key_number(letter, true))
      pu.stop_picking()
      return true
    },

    // What the Delete key does: clears the selected cells, or a Shape at the cursor. Returns false, changing nothing, while the
    // solver's pause covers the board.
    clearCells () {
      boardCanvas()
      if (engine.getTimer().covered) {
        return false
      }
      pu.key_space(DELETE_KEY_CODE)
      pu.stop_picking()
      return true
    },

    // The directions Number mode writes in that the grid offers: `R` is the usual left to right, and the rest turn the text (`U` up,
    // `UL` up and left, and so on).
    listOrientations () {
      const offered = penpa_modes[pu.gridtype].rot
      return Puzzle.ORIENTATIONS.filter((direction) => offered.includes(direction))
    },

    // Null while the tool is not Number or the grid offers no direction. `R` is what Penpa+'s `mode_set` falls back to while none is picked.
    getOrientation () {
      const mode = pu.mode[pu.mode.qa].edit_mode
      return mode === 'number' && engine.listOrientations().length ? pu.mode[pu.mode.qa].number[2] || 'R' : null
    },

    setOrientation (direction) {
      if (pu.mode[pu.mode.qa].edit_mode !== 'number') {
        throw new Error(`engine.setOrientation: the tool is ${pu.mode[pu.mode.qa].edit_mode}, not number`)
      }
      if (!engine.listOrientations().includes(direction)) {
        throw new RangeError(`engine.setOrientation: no direction ${JSON.stringify(direction)}; the grid offers ${engine.listOrientations().join(', ')}`)
      }
      pu.set_orientation(direction)
    },

    // Whether a tool's Mode card needs a colour control of its own: its mode takes custom colours in this grid and none of its
    // styles is a colour swatch (Special tools, Shapes and Cages).
    toolTakesColour (tool) {
      const entry = toolCatalog().find((t) => t.mode === tool.mode && t.submode === (tool.submode ?? null))
      return Boolean(entry) && penpa_modes[pu.gridtype].customcolor.includes(tool.mode) && entry.styles.every((s) => s.swatch === null)
    },

    // The colour the tool in use gives its next shape, as `#rrggbb`: its own pick or default, never another tool's. Null while custom
    // colours are off (the board then draws every shape in its own colour) and for a tool with no default colour.
    getToolColour () {
      boardCanvas()
      const tool = engine.getTool()
      if (!UserSettings.custom_colors_on || !engine.toolTakesColour(tool)) {
        return null
      }
      const colour = pu.tool_colour()
      return colour ? tinycolor(colour).toHexString() : null
    },

    setToolColour (colour) {
      if (engine.getToolColour() === null) {
        throw new Error('engine.setToolColour: the tool in use takes no colour of its own, or custom colours are off')
      }
      const parsed = tinycolor(colour)
      if (typeof colour !== 'string' || !parsed.isValid()) {
        throw new RangeError(`engine.setToolColour: ${JSON.stringify(colour)} is not a colour`)
      }
      pickColour(parsed.toRgbString())
      pu.update_customcolor(parsed.toRgbString())
      // No redraw, so the UI's control hears of the colour from here.
      queueChange()
    },

    // Every mode Penpa+'s Tab settings list, in its order: `name` is what a link carries, `label` what to show.
    getTabChoices () {
      boardCanvas()
      requireSetterPage('getTabChoices')
      return PenpaText.modes.EN.map((name) => ({
        name, label: name, chosen: pu.tab_set.includes(name)
      }))
    },

    // An empty list is no Tab set. The setter's own tools stay as they are.
    setTabSet (names) {
      boardCanvas()
      requireSetterPage('setTabSet')
      const unknown = names.filter((name) => !PenpaText.modes.EN.includes(name))
      if (unknown.length > 0) {
        throw new RangeError(`engine.setTabSet: no such mode: ${unknown.join(', ')}`)
      }
      pu.tab_set = PenpaText.modes.EN.filter((name) => names.includes(name))
      UserSettings.chosen_tab_set = pu.tab_set
      return SavedPuzzles.keep()
    },

    // The link's Tab set, in the order the link gives it, as tools of `listTools()` without a style. Penpa+ names a mode
    // with no sub-mode of its own in the set (Shape, Special, Composite); it is the sub-mode Penpa+ remembers for the
    // mode, else the first listed. A name the link's grid does not offer is left out, and so is a repeat.
    tabSet () {
      const catalog = toolCatalog()
      const seen = new Set()
      return pu.tab_set.flatMap((name) => {
        const target = PenpaText.modes.mapping[PenpaText.modes.EN.indexOf(name)]
        const ofMode = catalog.filter((t) => t.mode === target)
        const tool = catalog.find((t) => `sub_${t.mode}${t.submode}` === target) ??
                    ofMode.find((t) => t.submode === rememberedSubmode(pu.mode[pu.mode.qa][target]?.[0])) ?? ofMode[0]
        const key = tool && `${tool.mode}/${tool.submode}`
        if (!tool || seen.has(key)) {
          return []
        }
        seen.add(key)
        return [{ mode: tool.mode, submode: tool.submode }]
      })
    },

    // A sub-mode or style left out stays as Penpa+ remembers it for the mode; one given must be in `listTools()` (`submode: null` for a
    // mode with none). A held Shift or Ctrl ends first, and a style only picks the colour: it never colours a cell (`colourSelection` does).
    setTool (tool) {
      if (typeof tool !== 'object' || tool === null) {
        throw new TypeError('engine.setTool: tool must be an object like { mode, submode, style }')
      }
      const { mode, style } = tool
      // A hold has lent Penpa+'s remembered sub-mode; the one before it is what the hold gives back.
      const beforeHold = holds.values().next().value
      const remembered = beforeHold?.mode === mode
        ? beforeHold.submode
        : rememberedSubmode(pu.mode[pu.mode.qa][mode]?.[0])
      const submode = tool.submode !== undefined ? tool.submode : remembered
      const entry = requireTool(mode, submode)
      if (style !== undefined && style !== null && !entry.styles.some((s) => s.style === style)) {
        throw new RangeError(`engine.setTool: ${entry.name} has no style ${JSON.stringify(style)}`)
      }
      if (style === null && tool.style !== undefined && entry.styles.length) {
        throw new RangeError(`engine.setTool: ${entry.name} needs one of its styles, not null`)
      }
      // While still in Sudoku, the only mode whose key-up Penpa+ resets its hold counters in.
      endHolds()
      const now = pu.mode[pu.mode.qa]
      const isOtherTool = now.edit_mode !== mode || rememberedSubmode(now[mode]?.[0]) !== submode
      if (isOtherTool) {
        pu.stop_picking()
        pu.end_gesture()
      }
      // Every call below skips its redraw, so a switch draws the board once, at the end.
      const switched = pu.mode[pu.mode.qa].edit_mode !== mode
      if (switched) {
        pu.mode_set(mode, 'new', true)
      }
      if (submode !== null) {
        if (mode === 'symbol') {
          pu.subsymbolmode(submode, true)
        } else if (mode === 'combi') {
          pu.subcombimode(submode, true)
        } else {
          pu.submode_check(mode, submode, true)
        }
      }
      if (typeof style === 'number') {
        pu.stylemode_check(styleBoxOf(mode, submode), style)
      }
      if (switched || submode !== null) {
        pu.redraw()
      }
    },

    // Multicolor's swatch press: adds colour `style` to the selected cells, or takes it off when they all have it, and makes it the
    // colour in use. Returns false, changing nothing, while the solver's pause covers the board.
    colourSelection (style) {
      boardCanvas()
      if (engine.getTimer().covered) {
        return false
      }
      const tool = engine.getTool()
      if (tool.mode !== 'multicolor') {
        throw new Error(`engine.colourSelection: the tool is ${tool.mode}, not multicolor`)
      }
      const colours = stylesOf('multicolor', null)
      if (!colours.some((s) => s.style === style)) {
        throw new RangeError(`engine.colourSelection: Multicolor has no colour ${JSON.stringify(style)}`)
      }
      pu.stylemode_check('surface', style)
      pu.key_number(String(style))
      pu.stop_picking()
      return true
    }
  })
})()
