// The settings the engine reads are fields on Puzzle, handed over by Penpa+'s settings code, and the page supplies the listeners and
// the background image's canvas (#1002): each read takes a changed setting on the open board. Each of `SETTING_PLANTS`
// (`live/plants.mjs`) turns its row here red. Node cannot see it: the engine runs only in a page.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { openPenpa, serveDocs, useBrowser } from './page.mjs'
import { plantSetup, SETTING_PLANTS, withPlanted } from './plants.mjs'

const browser = useBrowser()

// Runs in the page: `T`, what the rows drive the board with.
function installInPage () {
  const CC = '#010203'
  const T = window.T = {
    CC,
    // The `[setting, value]` the next `board` changes, once its puzzle is open.
    pending: null,
    set (name, value) { UserSettings[name] = value },
    board (mode, type = 'square') {
      const form = type === 'sudoku' ? { sudoku: [0, 0, 0, 0], sudoku_size: 9 } : { size1: 6, size2: 6, sudoku: [0, 0, 0, 0] }
      create_newboard(type, { space: [0, 0, 0, 0], ...form })
      if (mode) pu.mode_set(mode)
      if (T.pending) T.set(...T.pending)
      T.pending = null
      return pu.centerlist[7]
    },
    mode: () => pu.mode[pu.mode.qa],
    sub (mode, submode, style) {
      T.mode().edit_mode = mode
      if (submode !== undefined) T.mode()[mode][0] = submode
      if (style !== undefined) T.mode()[mode][1] = style
    },
    pick () { $('#colorpicker_special').spectrum('set', CC) },
    // Whether a whole redraw by `draw` paints with `CC`.
    painted (draw = () => pu.redraw()) {
      const colours = new Set()
      const ctx = pu.ctx
      const originals = {}
      for (const [call, style] of [['fill', 'fillStyle'], ['stroke', 'strokeStyle'], ['fillText', 'fillStyle']]) {
        originals[call] = ctx[call]
        ctx[call] = function (...args) {
          colours.add(this[style])
          return originals[call].apply(this, args)
        }
      }
      try {
        pu.whole_draws_only = true
        draw()
      } finally {
        Object.assign(ctx, originals)
      }
      return colours.has(CC)
    },
    // Cage corners: `a`, `b` and `c` in three cells round one vertex, and `twin`, another corner of `a`'s cell.
    corners () {
      const isCorner = (p) => p?.neighbor?.length === 1 && p.surround?.length === 1
      const ids = Object.keys(pu.point).filter((k) => isCorner(pu.point[k])).map(Number)
      const cell = (k) => pu.point[k].neighbor[0]
      const at = Object.groupBy(ids, (k) => pu.point[k].surround[0])
      const inner = pu.centerlist[pu.centerlist.length >> 1]
      const vertex = Object.values(at).find((ks) => ks.length > 2 && ks.some((k) => cell(k) === inner))
      const a = vertex.find((k) => cell(k) === inner)
      const [b, c] = vertex.filter((k) => k !== a)
      return { a, b, c, twin: ids.find((k) => k !== a && cell(k) === inner) }
    },
    key: (i, j) => Math.min(i, j) + ',' + Math.max(i, j),
    // The point in the middle of an edge, where a cross goes.
    middle: () => Number(Object.keys(pu.point).find((k) => pu.point[k]?.type === 2 && pu.point[k].use === 1)),
    edge: () => Object.keys(pu.frame)[20],
    // Every `style` the board's context has when `act` calls its `call`.
    styles (call, style, act) {
      const original = pu.ctx[call]
      const seen = []
      pu.ctx[call] = function (...args) {
        seen.push(this[style])
        return original.apply(this, args)
      }
      try {
        act()
      } finally {
        pu.ctx[call] = original
      }
      return seen
    },
    // Every argument list `name` of pu is called with during `act`; it does nothing but record when `stub`.
    calls (name, act, stub = false) {
      const original = pu[name]
      const seen = []
      pu[name] = function (...args) {
        seen.push(args)
        return stub ? undefined : original.apply(this, args)
      }
      try {
        act()
      } finally {
        pu[name] = original
      }
      return seen
    }
  }
}

// A row: the setting, the two values it is tried at, and what the board does with it. The two answers must differ. The
// setting is changed once `T.board` has a puzzle open, or before `run` when `onNewPuzzle`.
const customColours = (run) => ({ setting: 'custom_colors_on', values: [1, 2], run })

// Draws `key` of `layer` with a colour of its own.
const drawn = (put) => customColours(`(() => { const c = T.board(); ${put}; return T.painted() })()`)

// One row per branch of `reset_selectedmode`: clears the tool, and answers whether the colour survived.
const reset = (mode, submode, key, value = 1) => customColours(`(() => {
  const c = T.board()
  T.sub('${mode}', ${JSON.stringify(submode)})
  pu.pu_q.${key} = { [c]: ${value} }
  pu.pu_q_col.${key} = { [c]: T.CC }
  pu.reset_selectedmode()
  return pu.pu_q_col.${key}?.[c] ?? null
})()`)

// `re_line` with the stroke in state `drawingMode`, over an edge that already has style `before`.
const reLine = (drawingMode, before) => customColours(`(() => {
  T.board('line')
  T.pick()
  const e = T.edge()
  pu.pu_q.line[e] = ${before}
  pu.pu_q_col.line[e] = '#000000'
  pu.drawing_mode = ${drawingMode}
  pu.re_line('line', e, 3)
  return pu.pu_q_col.line[e] ?? null
})()`)

// `re_lineX` or `re_lineEX`, over an edge holding `before`.
const cross = (method, array, before) => customColours(`(() => {
  T.board('line')
  T.pick()
  const e = T.middle()
  pu.pu_q.${array}[e] = ${before}
  pu.pu_q_col.${array}[e] = '#000000'
  pu.${method}(e)
  return pu.pu_q_col.${array}[e] ?? null
})()`)

// The document's `type` event is handled by the open puzzle's `handler`.
function pageEvent (type, handler) {
  return `(() => { T.board(); return T.calls('${handler}', () => document.dispatchEvent(new ClipboardEvent('${type}', { clipboardData: new DataTransfer() })), true).length > 0 })()`
}

const sudokuDigit = (values, text, key) => ({
  setting: 'sudoku_centre_size',
  values,
  run: `(() => {
    const c = T.board('sudoku', 'sudoku')
    T.sub('sudoku', '3')
    pu.selection = [c]
    if (${JSON.stringify(text)}) pu.pu_q.number[c] = [${JSON.stringify(text)}, 1, '5']
    pu.key_number('${key}')
    return pu.pu_q.number[c][2]
  })()`
})

const starDots = (mouseMode, ondownKey, values) => ({
  setting: 'starbattle_dots',
  values,
  run: `(() => {
    T.board('combi')
    T.sub('combi', 'star')
    pu.mouse_mode = '${mouseMode}'
    pu.ondown_key = '${ondownKey}'
    pu.mouse_click = 2
    const p = pu.point[pu.centerlist[7]]
    const stubbed = ['re_combi_star', 're_combi_star_downright', 're_combi_star_reduced']
    const originals = stubbed.map((name) => pu[name])
    stubbed.forEach((name) => { pu[name] = () => {} })
    try {
      return T.calls('coord_p_edgex_star', () => pu.mouse_combi(p.x, p.y, pu.centerlist[7]), true).map((args) => args[2])
    } finally {
      stubbed.forEach((name, i) => { pu[name] = originals[i] })
    }
  })()`
})

// A cage segment between the two corners `ends` names, in a colour of its own, drawn by `draw_cage`.
const cageRow = (type, ends) => customColours(`(() => {
  T.board(null, '${type}')
  const corners = T.corners()
  const [i, j] = ${JSON.stringify(ends)}.map((name) => corners[name])
  pu.pu_q.cage = { [T.key(i, j)]: 10 }
  pu.pu_q_col.cage = { [T.key(i, j)]: T.CC }
  return T.painted(() => pu.draw_cage('pu_q'))
})()`)

// How `process_for_drawing` groups `path`, whose first segment alone has a colour of its own.
const groupRow = (path, coloured) => customColours(`(() => {
  T.board(null, 'tri')
  const corners = T.corners()
  const ids = ${JSON.stringify(path)}.map((name) => corners[name])
  const keys = ids.slice(1).map((id, i) => T.key(ids[i], id))
  pu.pu_q.cage = Object.fromEntries(keys.map((key) => [key, 10]))
  pu.pu_q_col.cage = { [keys[${coloured}]]: T.CC }
  return pu.process_for_drawing([ids], 'pu_q')[1].length
})()`)

const ROWS = {
  'a new puzzle keeps the cell size it came with': {
    onNewPuzzle: true,
    setting: 'displaysize',
    values: [38, 50],
    run: '(() => { T.board(); return pu.link_size })()'
  },
  'the canvas is sized from the cell size': {
    setting: 'displaysize',
    values: [38, 50],
    run: '(() => { T.board(); pu.canvasxy_update(); return pu.canvasx })()'
  },
  'a shortened link from a local page names the fork': {
    setting: 'shorten_links',
    values: [false, true],
    base: 'http://localhost',
    run: '(() => { T.board(); return pu.maketext_baseurl() })()'
  },
  'the pause cover takes the theme': {
    setting: 'color_theme',
    values: [1, 2],
    run: '(() => { T.board(); pu.show_pause_layer(); return document.getElementById("pause_canvas").getContext("2d").fillStyle })()'
  },
  'entering a tool takes up its colour': customColours('(() => { T.board(); return T.calls("tool_colour", () => pu.mode_set("line")).length })()'),
  'a stylemode takes up its colour': customColours('(() => { T.board("line"); pu.custom_colors.st_line3 = T.CC; $("#colorpicker_special").spectrum("set", "#ffffff"); pu.set_custom_color("st_line3"); return $("#colorpicker_special").spectrum("get").toHexString() })()'),
  'a shape takes up its colour': customColours('(() => { T.board("symbol"); $("#colorpicker_special").spectrum("set", "#ffffff"); pu.custom_colors[pu.colour_key("symbol", "circle_L")] = T.CC; pu.subsymbolmode("circle_L"); return $("#colorpicker_special").spectrum("get").toHexString() })()'),
  'a composite mode takes up its colour': customColours('(() => { T.board("combi"); $("#colorpicker_special").spectrum("set", "#ffffff"); const original = window.pickColour; let picked = 0; window.pickColour = () => picked++; try { pu.subcombimode("tents") } finally { window.pickColour = original } return picked })()'),
  'clearing Surface clears its colours': reset('surface', '', 'surface'),
  'clearing Line clears its colours': reset('line', '3', 'line', 3),
  'clearing Line helper clears its colours': reset('line', '4', 'line', 98),
  'clearing Edge helper clears its colours': reset('lineE', '4', 'lineE', 98),
  'clearing Edge erase clears its colours': reset('lineE', '5', 'deletelineE'),
  'clearing Edge clears its colours': reset('lineE', '1', 'lineE', 3),
  'clearing Wall clears its colours': reset('wall', '', 'wall', 3),
  'clearing Shape clears its colours': reset('symbol', 'circle_L', 'symbol'),
  'clearing Cage clears its colours': reset('cage', '1', 'cage'),
  'clearing Special clears its colours': customColours('(() => { const c = T.board(); T.sub("special", "thermo"); pu.pu_q.thermo = [[c]]; pu.pu_q_col.thermo = [T.CC]; pu.reset_selectedmode(); return pu.pu_q_col.thermo.length })()'),
  'a link says the board draws on edges': {
    setting: 'draw_edges',
    values: [false, true],
    run: '(() => { T.board(); return pu.__export_text_shared(false).split("\\n")[0].split(",")[19] })()'
  },
  'a link says it has custom colours': customColours('(() => { T.board(); return pu.__export_version_shared() })()'),
  'the answer counts a black line when styles are ignored': {
    setting: 'ignore_line_style',
    values: [false, true],
    run: '(() => { T.board(); pu.pu_a.line = { [T.edge()]: 2 }; return pu.get_line_solution(false, false).length })()'
  },
  'the answer counts a black edge when styles are ignored': {
    setting: 'ignore_line_style',
    values: [false, true],
    run: '(() => { T.board(); pu.pu_a.lineE = { [T.edge()]: 2 }; return pu.get_edge_solution(false, false).length })()'
  },
  'Z types a letter only with the ZXCV shortcuts off': {
    setting: 'shortcuts_enabled',
    values: [true, false],
    run: '(() => { const c = T.board("sudoku", "sudoku"); T.sub("sudoku", "1"); pu.selection = [c]; pu.key_number("z"); return pu.pu_q.number[c]?.[0] ?? null })()'
  },
  'a typed Shape keeps its colour': customColours('(() => { const c = T.board("symbol"); pu.cursol = c; T.pick(); pu.key_number("1"); return pu.pu_q_col.symbol[c] ?? null })()'),
  'a short Sudoku pencil mark is small when set so': sudokuDigit([1, 3], '', '1'),
  'a long Sudoku pencil mark is small on Auto': sudokuDigit([2, 1], '12345', '6'),
  'Space on a Shape removes its colour': customColours('(() => { const c = T.board("symbol"); pu.cursol = c; pu.pu_q.symbol[c] = [1, "circle_L", 2]; pu.pu_q_col.symbol[c] = T.CC; pu.key_space(); return pu.pu_q_col.symbol[c] ?? null })()'),
  'an Alt drag from the second colour removes it': {
    setting: 'secondcolor',
    values: [3, 5],
    run: `(() => {
      const c = T.board('surface')
      pu.pu_q.surface[c] = 3
      pu.mouse_mode = 'down_right'
      pu.handle_rect_mousedown({ altKey: true, shiftKey: false }, false, c, { index: c })
      return pu.surface_remove
    })()`
  },
  'an Alt drag from the second colour fills with it': {
    setting: 'secondcolor',
    values: [3, 5],
    run: `(() => {
      const c = T.board('surface')
      pu.rect_surface_draw = true
      pu.rect_surface_secondary = true
      pu.surface_remove = false
      pu.selection = [c]
      pu.mouse_mode = 'up'
      pu.mouse_surface(0, 0, c)
      return pu.pu_q.surface[c]
    })()`
  },
  'a second tap paints the second colour': {
    setting: 'secondcolor',
    values: [3, 5],
    run: '(() => { const c = T.board("surface"); pu.pu_q.surface[c] = 1; T.sub("surface", undefined, 1); pu.re_surface(c); return pu.pu_q.surface[c] })()'
  },
  'a right click paints the second colour': {
    setting: 'secondcolor',
    values: [3, 5],
    run: '(() => { const c = T.board("surface"); pu.re_surfaceR(c); return pu.pu_q.surface[c] })()'
  },
  'a stroke over a Line erases its colour': reLine(100, 3),
  'a stretch over erased Lines erases their colour': reLine(0, 3),
  'a single stroke stores the Line\'s colour': reLine(100, 'undefined'),
  'a stretch stores the Line\'s colour': reLine(3, 'undefined'),
  'removing a Line cross removes its colour': cross('re_lineX', 'line', 98),
  'a Line cross takes its colour': cross('re_lineX', 'line', 'undefined'),
  'removing an Edge cross removes its colour': cross('re_lineEX', 'lineE', 98),
  'an Edge cross takes its colour': cross('re_lineEX', 'lineE', 'undefined'),
  'a shape click places the panel\'s choice': {
    setting: 'panel_shown',
    values: [false, true],
    run: '(() => { const c = T.board("symbol"); panel_pu.edit_num = 0; pu.mouse_mode = "down_left"; pu.mouse_symbol(0, 0, c); return pu.pu_q.symbol[c] ?? null })()'
  },
  'a Special stroke keeps its colour': customColours('(() => { const c = T.board(); T.pick(); pu.pu_q.thermo = [[c]]; pu.last = c; pu.re_special(c + 1, "thermo"); return pu.pu_q_col.thermo?.[0] ?? null })()'),
  'a Special stroke released where it began drops its colour': customColours('(() => { const c = T.board(); pu.pu_q.thermo = [[c]]; pu.pu_q_col.thermo = [T.CC]; pu.pu_q.command_undo.push(null); pu.pu_q_col.command_undo.push(null); pu.special_edit = null; pu.re_specialup(c, "thermo"); return pu.pu_q_col.thermo.length })()'),
  'a Special click on a start clears that one\'s colour': customColours('(() => { const c = T.board(); pu.pu_q.thermo = [[c, c + 1], [c]]; pu.pu_q_col.thermo = [T.CC, T.CC]; pu.pu_q.command_undo.push(null); pu.pu_q_col.command_undo.push(null); pu.special_edit = null; pu.re_specialup(c, "thermo"); return JSON.stringify(pu.pu_q_col.thermo[0]) })()'),
  'a dragged polygon keeps its colour': customColours('(() => { const c = T.board(); T.pick(); pu.pu_q.polygon = [[c, c]]; pu.drawing = true; pu.re_polygonmove(c + 1); return pu.pu_q_col.polygon?.[0] ?? null })()'),
  'Star Battle dots off, on a touch': starDots('down_left', 'touchstart', [1, 3]),
  'Star Battle dots low, on a touch': starDots('down_left', 'touchstart', [1, 2]),
  'Star Battle dots off, on a right click': starDots('down_right', 'mousedown', [1, 3]),
  'Star Battle dots low, on a right click': starDots('down_right', 'mousedown', [1, 2]),
  'a second-colour edge stroke paints it next': {
    setting: 'secondcolor',
    values: [3, 5],
    run: '(() => { const c = T.board("combi"); pu.pu_q.surface[c] = 7; pu.mouse_click_last = 0; pu.last = pu.first = c; pu.re_combi_edgexoi_up(c); return pu.pu_q.surface[c] ?? null })()'
  },
  'a right release paints the second colour first': {
    setting: 'secondcolor',
    values: [3, 5],
    run: '(() => { const c = T.board("combi"); pu.mouse_click_last = 2; pu.last = pu.first = c; pu.re_combi_edgexoi_up(c); return pu.pu_q.surface[c] })()'
  },
  'a polygon is drawn in its colour': drawn('pu.pu_q.polygon = [[c, c + 1, c + 7]]; pu.pu_q_col.polygon = [T.CC]'),
  'a shaded cell is drawn in its colour': drawn('pu.pu_q.surface[c] = 1; pu.pu_q_col.surface[c] = T.CC'),
  'an Alt drag is drawn in the tool\'s colour': customColours(`(() => {
    const c = T.board('surface')
    T.pick()
    pu.rect_surface_draw = true
    pu.surface_remove = false
    pu.selection = [c]
    return T.calls('get_surface_color', () => pu.draw_surface('pu_q')).length
  })()`),
  'an Alt drag is drawn in the second colour': {
    setting: 'secondcolor',
    values: [3, 5],
    run: `(() => {
      const c = T.board('surface')
      pu.rect_surface_draw = true
      pu.rect_surface_secondary = true
      pu.surface_remove = false
      pu.selection = [c]
      return [...new Set(T.styles('fill', 'fillStyle', () => pu.draw_surface('pu_q')))]
    })()`
  },
  'a Shape cursor is dark blue with the panel shown': {
    setting: 'panel_shown',
    values: [false, true],
    run: `(() => {
      pu.cursol = T.board('symbol')
      return T.styles('stroke', 'strokeStyle', () => pu.draw_cursol())
    })()`
  },
  'the cursor is a diamond on edges': {
    setting: 'draw_edges',
    values: [false, true],
    run: '(() => { const c = T.board("number"); T.sub("number", "2"); pu.cursol = c; return T.calls("draw_polygon", () => pu.draw_cursol(), true).map((args) => args.slice(3)) })()'
  },
  'a cage in one cell is drawn in its colour': cageRow('square', ['a', 'twin']),
  'a cage across cells is drawn in its colour': cageRow('square', ['a', 'b']),
  'a triangle cage in one cell is drawn in its colour': cageRow('tri', ['a', 'twin']),
  'a triangle cage across cells is drawn in its colour': cageRow('tri', ['a', 'b']),
  'an open cage is split where its colour changes': groupRow(['a', 'b', 'c'], 0),
  'a closed cage is split where its colour changes': groupRow(['twin', 'a', 'b', 'c', 'twin'], 1),
  'no conflict is shown with checking off': {
    setting: 'conflict_detection',
    values: [1, 3],
    run: `(() => {
      T.board(null, 'sudoku')
      pu.user_tags = ['classic']
      for (const c of pu.centerlist.slice(0, 2)) pu.pu_q.number[c] = ['1', 1, '1']
      pu.check_conflict('')
      return pu.conflict_cells.length
    })()`
  }
}

// What the page does for the engine, apart from the settings' values: each answers `true` when it did it.
const HOST_ROWS = {
  'a failed import\'s restored puzzle has the current settings': `(() => {
    T.board()
    T.set('panel_shown', false)
    // Its new board shows the panel before the link fails.
    import_puzzlink('https://puzz.link/p?hakoiri/6/6')
    return UserSettings.panel_shown === true && pu.panel_shown === true
  })()`,
  'a setting changed on the open board is on the puzzle at once': `(() => {
    T.board()
    const changes = { color_theme: 2, conflict_detection: 3, custom_colors_on: 2, displaysize: 50, draw_edges: true, ignore_line_style: true, panel_shown: true, secondcolor: 5, shortcuts_enabled: false, shorten_links: true, starbattle_dots: 3, sudoku_centre_size: 3 }
    const fieldOf = (name) => name === 'conflict_detection' ? 'show_conflicts' : name
    const behind = []
    const check = () => Object.keys(changes).forEach((name) => { if (pu[fieldOf(name)] !== UserSettings[fieldOf(name)]) behind.push(name) })
    for (const [name, value] of Object.entries(changes)) T.set(name, value)
    check()
    // As the Bridge writes a size past the setter.
    UserSettings._displaysize = 200
    check()
    return behind.length === 0
  })()`,
  'the first Shape tool shows the panel': '(() => { T.set("panel_shown", false); T.board(); pu.panelflag = false; pu.mode_set("symbol"); return UserSettings.panel_shown === true })()',
  'a touch on Number shows the panel': '(() => { T.board(); T.set("panel_shown", false); pu.ondown_key = "touchstart"; pu.mode_set("number"); return UserSettings.panel_shown === true })()',
  'a touch on another tool hides the panel': '(() => { T.board(); T.set("panel_shown", true); pu.ondown_key = "touchstart"; pu.mode_set("surface"); return UserSettings.panel_shown === false })()',
  'the page\'s copy reaches the puzzle': pageEvent('copy', 'copy_handler'),
  'the page\'s cut reaches the puzzle': pageEvent('cut', 'cut_handler'),
  'the page\'s paste reaches the puzzle': pageEvent('paste', 'paste_handler'),
  'a ticked Save Undo box keeps the history in an edit link': `(() => {
    T.board()
    pu.pu_q.command_undo.__a = ['kept']
    const box = document.getElementById('save_undo')
    const link = (ticked) => { box.checked = ticked; return pu.maketext() }
    const [without, withHistory] = [link(false), link(true)]
    box.checked = false
    return withHistory !== without
  })()`,
  'a background image is read through a canvas of the page\'s': `new Promise((resolve) => {
    T.board()
    const image = document.createElement('canvas')
    image.width = image.height = 4
    pu.bg_image_data.url = image.toDataURL()
    pu.update_bg_image_url(pu.bg_image_data.url)
    pu.bg_image.addEventListener('load', () => resolve(pu.bg_image_canvas instanceof HTMLCanvasElement && pu.bg_image_canvas !== pu.canvas))
  })`
}

// What `act` does on a page holding `T`, with `plant` in place of its file, served from `base` when one is given.
async function onPage (plant, base, act) {
  const run = async (page) => {
    await page.evaluate(installInPage)
    return act(page)
  }
  if (!base) return withPlanted(browser(), plant, '', run)
  const setup = async (context) => {
    await serveDocs(context, base)
    if (plant) await (await plantSetup(plant))(context)
  }
  const { context, page } = await openPenpa(browser(), '', { url: `${base}/`, setup })
  try {
    return await run(page)
  } finally {
    await context.close()
  }
}

async function answers (plant, name) {
  const row = ROWS[name]
  return onPage(plant, row.base, async (page) => {
    const seen = []
    for (const value of row.values) {
      seen.push(await page.evaluate(([setting, value, onNewPuzzle, run]) => {
        if (onNewPuzzle) window.T.set(setting, value)
        else window.T.pending = [setting, value]
        const answer = JSON.stringify(new Function(`return ${run}`)() ?? null) // eslint-disable-line no-new-func
        if (window.T.pending) throw new Error('the row opened no board, so its setting was never changed')
        return answer
      }, [row.setting, value, Boolean(row.onNewPuzzle), row.run]))
    }
    return seen
  })
}

const assertHosted = (plant, name) => onPage(plant, undefined, async (page) => {
  assert.equal(await page.evaluate((run) => new Function(`return ${run}`)(), HOST_ROWS[name]), true, name) // eslint-disable-line no-new-func
})

const assertTakesEffect = async (plant, name) => {
  const [first, second] = await answers(plant, name)
  assert.notEqual(first, second, `${name}: ${ROWS[name].setting} made no difference (${first.slice(0, 80)})`)
}

describe('a setting handed to Puzzle takes effect on the open board', { concurrency: 1 }, () => {
  for (const name of Object.keys(ROWS)) {
    it(name, () => assertTakesEffect(null, name))
  }
})

describe('the page supplies the engine', { concurrency: 1 }, () => {
  for (const name of Object.keys(HOST_ROWS)) {
    it(name, () => assertHosted(null, name))
  }
})

describe('a bug planted in a read of a handed setting', { concurrency: 1 }, () => {
  for (const plant of SETTING_PLANTS) {
    it(`${plant.id} turns "${plant.scenario}" red`, async () => {
      const check = Object.hasOwn(HOST_ROWS, plant.scenario) ? assertHosted : assertTakesEffect
      await assert.rejects(check(plant, plant.scenario), assert.AssertionError)
    })
  }
})
