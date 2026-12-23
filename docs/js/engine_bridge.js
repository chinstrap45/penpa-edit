// The solve UI's only door to Penpa+'s engine: the global `engine`. The UI files (docs/ui/) never name `pu`,
// `UserSettings` or a legacy element id; this file does, once, and each call that has to read Penpa+'s internals
// says why (MVP gap). It must load after general.js and before main.js's onload runs boot().
(function () {
  'use strict'

  // UserSettings.displaysize clamps to 12-90 and pops a message up when it does (settings.js). The solve page draws up to
  // `max`, so a small board can fill a large Board card; a size over PENPA_CELL_SIZE_MAX is written past the setter and never
  // leaves the page (see exportAtPenpaSize). A call outside the range throws.
  const PENPA_CELL_SIZE_MAX = 90
  const CELL_SIZE_RANGE = Object.freeze({ min: 12, max: 240 })

  // The translucent grey a selected cell is filled with on this page: it darkens the white board a little and has no hue, so it
  // never reads like the conflict pink. Penpa+ paints the board white in both themes.
  // MVP gap: draw_selection fills with `Puzzle.prototype.selection_fill` when it is set (a caneff: line in class_p.js).
  Puzzle.prototype.selection_fill = 'rgba(110, 110, 110, 0.05)'

  // Penpa+'s square-cell grids keep this many unused cells (`pu.point` ids) round the board on each side.
  const PENPA_MARGIN_CELLS = 2
  // The grid types whose cells lie in horizontal rows, one number per row. Chris's list: a type not here (`snub_square`,
  // `cairo_pentagonal`, `iso`, `tetrakis_square`, `rhombitrihexagonal`, `deltoidal_trihexagonal`, ...) keeps map-style bands.
  const ROW_NUMBERED_GRIDS = Object.freeze(['hex', 'tri', 'pyramid', 'truncated_square'])
  const ROW_TOLERANCE_PX = 0.5

  const FIT_TOLERANCE_PX = 0.5
  // A ring's depth in cells is measured in px, so a fraction this small is rounding, not part of a cell.
  const CROP_CELL_SLACK = 0.01
  // A point on the frame line sits exactly half a cell past a ring cell's centre; this keeps it clickable against rounding.
  const FRAME_LINE_SLACK_PX = 1

  // Runs `fn` with `fields` set on `target`, then puts each back to what it was, whether `fn` returns or throws.
  function withFields (target, fields, fn) {
    const saved = Object.fromEntries(Object.keys(fields).map((name) => [name, target[name]]))
    Object.assign(target, fields)
    try {
      return fn()
    } finally {
      Object.assign(target, saved)
    }
  }

  // ---- The selection and cursor outlines: blue over a white hairline, with no glow, since red means a cell that breaks a rule.
  const SELECTION_COLOUR = 'oklch(0.55 0.13 255)'
  const HAIRLINE_COLOUR = 'oklch(1 0 0)'
  // The hairline's stroke width in blue stroke widths: what shows past the blue is the rim on each side, and it grows with the cell.
  const HAIRLINE_WIDTH_PER_SELECTION_WIDTH = 1.37
  // MVP gap: draw_selection and draw_cursol stroke every outline on `pu.ctx`, in red except draw_cursol's dark blue for a Shape
  // with the panel shown, which keeps its stroke.
  for (const name of ['draw_selection', 'draw_cursol']) {
    const penpaDraw = Puzzle.prototype[name]
    Puzzle.prototype[name] = function () {
      const penpaStroke = this.ctx.stroke
      function strokeSelection (...path) {
        if (this.strokeStyle === Color.BLUE_DARK_VERY) {
          return penpaStroke.apply(this, path)
        }
        for (const pass of [
          { strokeStyle: HAIRLINE_COLOUR, lineWidth: this.lineWidth * HAIRLINE_WIDTH_PER_SELECTION_WIDTH },
          { strokeStyle: SELECTION_COLOUR }
        ]) {
          withFields(this, { ...pass, shadowColor: Color.TRANSPARENTBLACK }, () => penpaStroke.apply(this, path))
        }
      }
      return withFields(this.ctx, { stroke: strokeSelection }, () => penpaDraw.apply(this, arguments))
    }
  }

  // What index.html reads back is a puzzle link and the `displaysize` cookie. A link is written at the cell size the puzzle came
  // with (`link_size`, #883), never the size the board is fitted to; the cookie at the fitted size, at most PENPA_CELL_SIZE_MAX,
  // since index.html clamps a larger size with its max-size message. It sizes the board's canvas from `canvasx / size`.
  // MVP gap: this assumes every link and the stored progress text come out of Puzzle.__export_text_shared and the cookie out of
  // UserSettings.attemptSave; a new way out of the page would carry the fitted size.
  function exportAtPenpaSize () {
    const original = Puzzle.prototype.__export_text_shared
    Puzzle.prototype.__export_text_shared = function (...args) {
      const real = { size: this.size, canvasx: this.canvasx, canvasy: this.canvasy }
      // The size the puzzle came with, whatever the board is fitted or zoomed to (#883).
      const size = Math.min(this.link_size, PENPA_CELL_SIZE_MAX)
      // Scaled through the cell count, `canvasx / size`: index.html reads the canvas size with parseInt, and scaling by
      // `size / real.size` can land a hair under a whole number (629.99... for 1225 px at 175 px a cell).
      return withFields(this, { size, canvasx: real.canvasx / real.size * size, canvasy: real.canvasy / real.size * size },
        () => original.apply(this, args))
    }
    const originalSave = UserSettings.attemptSave
    UserSettings.attemptSave = function (...args) {
      return withFields(this, { _displaysize: Math.min(this._displaysize, PENPA_CELL_SIZE_MAX) },
        () => originalSave.apply(this, args))
    }
  }
  exportAtPenpaSize()

  // Surface's colours as [style, name], in the order of Penpa+'s palette; `secondcolor` takes the same values.
  const SURFACE_COLOURS = Object.freeze([
    [1, 'dark grey'], [8, 'grey'], [3, 'light grey'], [4, 'black'], [2, 'green'], [5, 'blue'], [6, 'red'], [7, 'yellow'],
    [9, 'pink'], [10, 'orange'], [11, 'purple'], [12, 'brown']
  ].map((pair) => Object.freeze(pair)))

  // The Penpa+ settings the solve UI shows, by name. A boolean setting takes `true` or `false`; the others take one of the
  // whole numbers listed, which are the values of Penpa+'s own controls.
  const BOOLEAN = 'boolean'
  const CONFLICT_ON = 1
  const CONFLICT_OFF_THIS_PUZZLE = 2
  const CONFLICT_OFF_ALL = 3
  const SETTINGS = {
    sudoku_centre_size: [1, 2, 3],
    sudoku_normal_size: [1, 2],
    outline_text: BOOLEAN,
    secondcolor: SURFACE_COLOURS.map(([style]) => style),
    custom_colors_on: BOOLEAN,
    conflict_detection: [CONFLICT_ON, CONFLICT_OFF_THIS_PUZZLE, CONFLICT_OFF_ALL],
    check_pencil_marks: BOOLEAN,
    ignore_line_style: BOOLEAN,
    starbattle_dots: [1, 2, 3],
    local_storage: BOOLEAN,
    auto_save_history: BOOLEAN,
    reload_button: BOOLEAN,
    shortcuts_enabled: BOOLEAN,
    draw_edges: BOOLEAN,
    // Penpa+ hides this one in Solve mode, so only the Setter page lists it: 2 makes a middle click switch Problem and Solution.
    ...(window.solvePage.setterPage ? { mousemiddle_button: [1, 2] } : {})
  }

  // The settings that only some puzzles use, by the genre tags that make them apply. Sudoku's tags are Penpa+'s own "Sudoku"
  // group of genre tags, and a Sudoku grid applies whatever its tags.
  // A puzzle with no genre tag shows them all: its genre is not known, and a tag a setter left off must not hide a setting it uses.
  const untagged = () => pu.user_tags.length === 0
  const isSudoku = () => untagged() || pu.gridtype === 'sudoku' || pu.user_tags.some((tag) => penpa_tags.options.Sudoku.includes(tag))
  const SETTING_GENRES = {
    sudoku_centre_size: isSudoku,
    sudoku_normal_size: isSudoku,
    starbattle_dots: () => untagged() || pu.user_tags.includes('starbattle')
  }

  // MVP gap: most setters save their own cookie, but custom_colors_on's does not, and shortcuts_enabled is in no cookie
  // list at all. Its cookie is read back before boot() runs, so a link's own override (an `alphabet` puzzle turns the
  // shortcuts off) still wins.
  const SHORTCUTS_COOKIE = 'shortcuts_enabled'
  // The outline's own cookie: Penpa+'s `outline_text` cookie is shared with Penpa+'s page, which keeps it off by default.
  const OUTLINE_COOKIE = 'chinstrap_outline_text'
  const SETTING_SAVERS = {
    custom_colors_on: () => UserSettings.attemptSave(),
    shortcuts_enabled: (on) => setCookie(SHORTCUTS_COOKIE, on ? '1' : '0', UserSettings._expDate),
    outline_text: (on) => setCookie(OUTLINE_COOKIE, on ? '1' : '0', UserSettings._expDate)
  }
  // The page opens with the link's own Draw on Edges value, and a flip lasts for the visit. Penpa+ writes the option into the
  // saved progress text, which boot() loads in place of the link, so a flip made on index.html comes back with its entry:
  // boot() puts the link's value back after the load, and every save writes that value, not the flipped one.
  let linkDrawEdges = null
  // The lines of a link's puzzle data `p`, decoded as general.js's load() does.
  function linkLines (p) {
    let text = decrypt_data(p)
    for (let i = COMPRESS_SUB.length - 1; i >= 0; i--) {
      text = text.split(COMPRESS_SUB[i][1]).join(COMPRESS_SUB[i][0])
    }
    return text.split('\n')
  }
  // Field 19 of the link's header; a link without the field (older links) is off.
  const drawEdgesOfLink = () => {
    const p = window.penpaLink.param(location.search + location.hash, 'p')
    if (p === undefined || p.startsWith('http')) {
      return false
    }
    const field = linkLines(p)[0].split(',')[19]
    return field === 'ON' || field === '1'
  }
  const penpaMakeTextDuplicate = Puzzle.prototype.maketext_duplicate
  Puzzle.prototype.maketext_duplicate = function () {
    return withFields(UserSettings, linkDrawEdges === null ? {} : { _draw_edges: linkDrawEdges },
      () => penpaMakeTextDuplicate.apply(this, arguments))
  }

  // conflict_detection 2 is "off for this puzzle". Penpa+ keeps it in memory and turns it back on for each puzzle it loads, so this
  // browser keeps a flag per puzzle and boot() puts the setting back. The key's prefix stays as it is, so a flag saved before still reads.
  const CONFLICT_OFF_FLAG = '1'
  const conflictOffKey = () => `chinstrap.conflict-off:${engine.getOriginalPuzzleId()}`

  // MVP gap: the setters of these keep the new value but leave the board as it was drawn, so the bridge redraws it.
  const REDRAWN_SETTINGS = ['sudoku_normal_size']

  // ---- Outline on text: Penpa+ strokes every board text before filling it, and its Outline on text setting only makes the
  // stroke white, at whatever width the last style left (often 1 px, whatever the font size). So the bridge scales the
  // width to the font and rounds the joins while a text is drawn. The setting is on until the visitor turns it off, and,
  // like the theme, is kept out of the cookies Penpa+'s own page shares.
  // A full-size digit takes the thinner outline; smaller text (corner and centre marks, candidates) needs the wider one.
  const FULL_SIZE_OUTLINE_WIDTH_PER_FONT_PX = 0.06
  const SMALL_TEXT_OUTLINE_WIDTH_PER_FONT_PX = 0.1
  // The font size, as a share of the cell, from which a text is a full-size digit.
  const FULL_SIZE_FONT_PER_CELL = 0.55
  // Penpa+'s style 0 is hollow text: a black stroke round a transparent fill, which a white stroke would hide.
  const HOLLOW_TEXT_STYLE = 0
  UserSettings.can_save = UserSettings.can_save.filter((name) => name !== 'outline_text')

  // The width the next text() strokes at, set by the style it follows; null for a text that keeps Penpa+'s own.
  let outlineWidth = null
  const penpaSetFontStyle = window.set_font_style
  window.set_font_style = function (ctx, size, type) {
    penpaSetFontStyle.apply(this, arguments)
    outlineWidth = null
    if (!UserSettings.outline_text) {
      return
    }
    if (type === HOLLOW_TEXT_STYLE) {
      ctx.strokeStyle = Color.BLACK
    } else {
      const fontPx = parseFloat(size)
      const fullSize = fontPx >= pu.size * FULL_SIZE_FONT_PER_CELL
      outlineWidth = fontPx * (fullSize ? FULL_SIZE_OUTLINE_WIDTH_PER_FONT_PX : SMALL_TEXT_OUTLINE_WIDTH_PER_FONT_PX)
    }
  }

  // Only text() takes the width and the round joins (they keep a thick stroke from growing spikes at a glyph's corners), and
  // gives back the context's own: Penpa+'s other drawing (arrows, lines) relies on the width and join it set last or the default.
  const penpaText = CanvasRenderingContext2D.prototype.text
  CanvasRenderingContext2D.prototype.text = function () {
    if (!UserSettings.outline_text || outlineWidth === null) {
      return penpaText.apply(this, arguments)
    }
    return withFields(this, { lineWidth: outlineWidth, lineJoin: 'round' }, () => penpaText.apply(this, arguments))
  }

  // ---- Line widths: Penpa+'s `set_line_style` gives most styles a fixed pixel width, right at its normal 38 px a cell and
  // hair-thin on a zoomed board, so on the board's own context the width grows with the cell past that size. Only the
  // board: the bridge's swatch reads and Penpa+'s panel draw at sizes of their own. The grid and the outer frame grow half
  // as much as the rest, so a zoomed board's solving marks stand out from them (Chris, 2026-11-18).
  const PENPA_NORMAL_CELL_SIZE = 38
  // The styles whose width set_line_style already takes from `pu.size`: 13 (bold dash) and 17 (a wall's bold dash).
  const CELL_SIZED_LINE_STYLES = new Set([13, 17])
  const FRAME_GROWTH_SHARE = 0.5
  // True while Penpa+ draws the grid and the outer frame: its draw_frame and draw_frameBold, which no grid class overrides.
  let drawingFrame = false
  for (const name of ['draw_frame', 'draw_frameBold']) {
    const penpaDraw = Puzzle.prototype[name]
    Puzzle.prototype[name] = function () {
      drawingFrame = true
      try {
        return penpaDraw.apply(this, arguments)
      } finally {
        drawingFrame = false
      }
    }
  }
  const penpaSetLineStyle = window.set_line_style
  window.set_line_style = function (ctx, type) {
    penpaSetLineStyle.apply(this, arguments)
    if (ctx === pu.ctx && !CELL_SIZED_LINE_STYLES.has(type)) {
      const growth = Math.max(1, pu.size / PENPA_NORMAL_CELL_SIZE) - 1
      ctx.lineWidth *= 1 + growth * (drawingFrame ? FRAME_GROWTH_SHARE : 1)
    }
  }

  function requirePositiveNumber (call, name, value) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
      throw new TypeError(`engine.${call}: ${name} must be a positive number, got ${String(value)}`)
    }
    return value
  }

  const isPuzzleOpen = () => Boolean(document.getElementById('canvas')) && typeof pu !== 'undefined'

  function boardCanvas () {
    const canvas = document.getElementById('canvas')
    if (!isPuzzleOpen()) {
      throw new Error('engine: no puzzle is open')
    }
    return canvas
  }

  // The point a press last landed on (as the tool snapped it) and the puzzle it was on, or null: the labels mark it while
  // the tool selects no cells. A press in a tool that selects, a press that lands on no point of the board, or a new puzzle, leaves none.
  let lastPress = null

  // MVP gap: the tools that keep cells in `pu.selection`. `number_multi_enabled` is Penpa+'s test for Number's sub-modes that select
  // by the multi-cell rule; Number's corner and side marks ("3" and "9") also set `pu.selection` (`mouse_numberS`), and Cage fills it only
  // while a drag draws, so it is left out.
  function isSelectingTool () {
    const mode = pu.mode[pu.mode.qa].edit_mode
    const submode = pu.mode[pu.mode.qa][mode][0]
    return mode === 'sudoku' || mode === 'multicolor' || pu.number_multi_enabled() || (mode === 'number' && ['3', '9'].includes(submode))
  }

  // The [column, row] of every cell of the grid that point `id` touches, as `pu.point[...].index` numbers them: a cell, or a mark
  // inside it, is itself; an edge is the two cells it lies between; a corner is the four round it. Each of the three kinds of
  // point is placed from its cell's bottom right, as class_square.js's `create_point` does.
  function cellsTouching (id) {
    const point = pu.point[id]
    if (!point || !point.index) {
      return []
    }
    const [column, row] = point.index
    const reach = { 1: [[0, 0], [1, 0], [0, 1], [1, 1]], 2: [[0, 0], [0, 1]], 3: [[0, 0], [1, 0]] }[point.type] || [[0, 0]]
    return reach.map(([across, down]) => [column + across, row + down]).filter(([c, r]) => c < pu.nx0 && r < pu.ny0)
  }

  // The box, in canvas px, round the thick frame edges Penpa+ draws (`pu.frame` value 2, not deleted), or null when there are none.
  function thickFrameBox () {
    const ends = Object.keys(pu.frame).filter((edge) => pu.frame[edge] === 2 && !pu.pu_q.deletelineE[edge]).flatMap((edge) => edge.split(',').map((id) => pu.point[id]))
    if (ends.length === 0) {
      return null
    }
    const xs = ends.map((p) => p.x)
    const ys = ends.map((p) => p.y)
    return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }
  }

  function cellBox (id) {
    const corners = pu.point[id].surround.map((s) => pu.point[s])
    const xs = corners.map((p) => p.x)
    const ys = corners.map((p) => p.y)
    return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) }
  }

  // MVP gap: Penpa+ hit-tests a click as `e.pageX - canvas.offsetLeft` (main.js), which is right only while the canvas's
  // offsetParent is the page. The real page position makes it right wherever the board sits. Penpa+ also assumes
  // 1 CSS px = 1 canvas px, so the board is never scaled by CSS; setCellSize resizes it.
  function fixPointerOffset (canvas) {
    Object.defineProperty(canvas, 'offsetLeft', {
      configurable: true,
      get: () => canvas.getBoundingClientRect().left + window.scrollX
    })
    Object.defineProperty(canvas, 'offsetTop', {
      configurable: true,
      get: () => canvas.getBoundingClientRect().top + window.scrollY
    })
  }

  // MVP gap: Penpa+'s toolbars live in the page the board lives in. They are hidden, not removed, so main.js and
  // general.js keep finding their ids. Penpa+'s `.modal` dialogs stay usable, above the UI's layers and below
  // SweetAlert2's popups (1060).
  const chromeStyle = document.createElement('style')
  chromeStyle.textContent =
        'body.engine-mounted #header, body.engine-mounted #app-container, body.engine-no-puzzle #header, body.engine-no-puzzle #app-container { visibility: hidden; height: 0; overflow: hidden; }\n' +
        'body.engine-mounted #app-container .modal { visibility: visible; z-index: 1000; }\n' +
        'body.engine-mounted #float-key { display: none !important; }\n'
  document.head.appendChild(chromeStyle)

  // All are defined before the first frame by the script live/build-solve.mjs puts in solve.html's head.
  // `setterPage` is edit.html's: it keeps an edit link in Edit mode, with the solver's clock, solved state, saved progress and crop off.
  const { THEME_CHOICES, systemDark, themeChoice, shownTheme, hasPuzzleData, setterPage } = window.solvePage
  const THEMES = { light: THEME_LIGHT, dark: THEME_DARK }

  // MVP gap: Penpa+ keeps its theme in its `color_theme` cookie, which Penpa+'s own page shares. Taken off the list of
  // settings Penpa+ reads from and writes to its cookies, the solve page neither follows nor changes Penpa+'s theme;
  // Penpa+'s setter still swaps its stylesheet and redraws the board.
  UserSettings.can_save = UserSettings.can_save.filter((name) => name !== 'color_theme')
  function applyTheme (theme) {
    UserSettings.color_theme = THEMES[theme]
  }

  // `link`'s puzzle data on upstream's page, marked so the Redirect script leaves it there.
  function onUpstreamSite (link) {
    return window.penpaLink.upstreamAddress(link.slice(link.search(/[?#]/)))
  }

  // MVP gap: main.js's onload uses the canvas boot() makes, so solve.html boots an edit link (Penpa+ opens it in Edit mode) and then hands it,
  // as it is, to the Setter page. `replace`, so Back does not loop.
  function openOnSetterPage () {
    if (!window.penpaLink.isEditLink(location.search + location.hash)) {
      throw new Error('engine: the link did not open in solve mode')
    }
    location.replace(`edit.html${location.search}${location.hash}`)
  }

  // MVP gap: boot() and Penpa+'s Load URL read the solve progress saved under a link's `p` on any page, which would open an
  // edit link as that solve. The Setter page has no solve progress, so it finds none. The solve page reads its own entry
  // (SolveProgress, progress_autosave.js): boot() loads its link, and its history goes back after boot. With none of ours,
  // Penpa+'s entry is read.
  // The history of the entry boot() is loading, or undefined when it loads no entry of ours.
  let storedHistory
  if (setterPage) {
    PenpaProgress.tryLoad = async function () {}
  } else {
    const penpaTryLoad = PenpaProgress.tryLoad
    PenpaProgress.tryLoad = async function (hash) {
      const own = await SolveProgress.read(hash)
      if (typeof own?.link === 'string') {
        storedHistory = own.history ?? null
        return own.link
      }
      if (own !== null) {
        console.warn('engine: the saved progress is damaged, so Penpa+\'s own is read:', own)
      }
      return penpaTryLoad.call(this, hash)
    }
    // Penpa+'s close-time save also makes the browser-history copy, which is not progress and stays. Only saveProgressNow writes progress here.
    PenpaProgress.save = async function () {
      if (UserSettings.auto_save_history) {
        duplicate(true)
      }
    }
  }

  // solve.html never uses Penpa Lite, so every tool the grid supports is offered whatever the link's Tab set. Penpa+ looks
  // the function up by its global name when it runs, so replacing it here keeps the Tab set for the pins and the Tab cycle
  // (`tabSet`) and leaves Penpa+'s files as they are.
  window.advancecontrol_off = function () {}

  // Resolves when boot() has loaded the link's puzzle in solve mode; rejects with boot()'s error, or with the error of
  // what follows it here. An edit link on solve.html never resolves: the page leaves for edit.html. A page with no link never resolves either.
  const { promise: ready, resolve: resolveBoot, reject: rejectBoot } = Promise.withResolvers()
  // The UI answers a rejected `ready` with its paste page, so no popup and none of Penpa+'s page may stay.
  function dropFailedLink (error) {
    console.warn('engine: the link did not load', error)
    const popup = Swal.getPopup()
    if (popup) {
      // With no closing animation the popup, raised in this same task, is gone before it is ever painted.
      popup.style.animation = 'none'
      Swal.close()
    }
    document.body.classList.add('engine-no-puzzle')
  }
  // MVP gap: main.js hands boot()'s error to this global, which shows it in a popup and then makes the blank board
  // Penpa+'s own handlers need.
  const penpaBootFailed = window.bootFailed
  window.bootFailed = function (error) {
    try {
      penpaBootFailed(error)
    } finally {
      dropFailedLink(error)
    }
  }
  const penpaBoot = window.boot
  const bootPage = function () {
    if (!hasPuzzleData()) {
      document.body.classList.add('engine-no-puzzle')
      // Penpa+'s own handlers (a click anywhere, saving on unload) need its blank board, so boot() makes it as usual
      // and the CSS keeps it hidden. Nothing here waits on it: `ready` never settles.
      return penpaBoot.apply(this, arguments)
    }
    if (!setterPage) {
      holdClockWhenSolved()
    }
    UserSettings.outline_text = getCookie(OUTLINE_COOKIE) !== '0'
    const savedShortcuts = getCookie(SHORTCUTS_COOKIE)
    if (savedShortcuts !== null) {
      UserSettings.shortcuts_enabled = savedShortcuts === '1'
    }
    // Before the link loads, so a dark page does not open light; after, since a link's own view setting can set dark.
    applyTheme(shownTheme())
    const booting = penpaBoot.apply(this, arguments)
    // From here `ready` settles; solve.html's own check at `pageshow` reads this.
    window.solvePage.bootStarted = true
    booting.then(() => {
      if (!setterPage && pu.mmode !== 'solve') {
        return openOnSetterPage()
      }
      applyTheme(shownTheme())
      linkDrawEdges = drawEdgesOfLink()
      if (UserSettings.draw_edges !== linkDrawEdges) {
        UserSettings.draw_edges = linkDrawEdges
      }
      bootDone = true
      if (setterPage) {
        SavedPuzzles.afterLoad()
        return resolveBoot()
      }
      if (storedHistory !== undefined) {
        try {
          PuzzleHistory.restore(storedHistory, SolveProgress.stacks)
        } catch (err) {
          console.warn('engine: could not restore the undo history:', err)
        }
      }
      saveProgressOnLeave()
      if (localStorage.getItem(conflictOffKey()) === CONFLICT_OFF_FLAG && UserSettings.conflict_detection === CONFLICT_ON) {
        UserSettings.conflict_detection = CONFLICT_OFF_THIS_PUZZLE
      }
      // The clock was started by the restore of the saved progress, with a time that is the solve time.
      if (solvedWhileBooting || localStorage.getItem(solvedKey())) {
        latchSolved()
        sw_timer.pause()
      }
      waitForShowIfHidden()
      resolveBoot()
    }, rejectBoot).catch((error) => {
      // A throw with the puzzle already in solve mode is a bug in what follows boot(), not a damaged link.
      if (pu.mmode === 'solve') {
        console.error(error)
      }
      dropFailedLink(error)
      rejectBoot(error)
    })
    return booting
  }
  window.boot = bootPage
  // The Setter page's puzzle may come from its Saved puzzles, which boot() reads from the address, so that is settled before main.js's onload
  // runs boot() and uses the canvas it makes. The page is booting from the start of onload, as solve.html's check at `pageshow` asks.
  if (setterPage) {
    const penpaOnload = window.onload
    window.onload = async function () {
      window.solvePage.bootStarted = true
      await SavedPuzzles.beforeBoot()
      return penpaOnload.apply(this, arguments)
    }
  }

  // ---- The solved state. Penpa+ shows its SweetAlert2 popup (fireworks, its own fonts) on every solve and pauses the
  // clock, which Pause and Resume then restart. The solve page keeps the popup out, tells the UI once (`solved` event, the
  // first solve only) and holds the clock stopped for good: once latched, `sw_timer.start` does nothing until `restart()`.
  // A puzzle that opens already solved (a reload) is latched at the end of boot, with no event.
  // MVP gap: wraps Puzzle.check_solution, whose popup is a `Swal.fire` call 20 ms later, and the timer's start on the page.
  let latched = false
  // Set at the end of a boot that found the tab hidden: the clock waits for the first show.
  let startOnShow = false
  // Set during boot when Penpa+ starts the clock at a time already spent: saved progress, or a link that carries a time.
  let clockResumed = false
  // Counting tenths, as Penpa+'s own start does.
  const startClock = () => sw_timer.start({ precision: 'secondTenths' })
  function waitForShowIfHidden () {
    if (document.hidden && sw_timer.isRunning()) {
      sw_timer.pause()
      startOnShow = true
    }
  }
  const coverShows = () => document.getElementById('pause_canvas').style.display !== 'none'
  let bootDone = false
  let solvedWhileBooting = false
  // Set when a solve just happened: the next success popup is that solve's, and `announce` says whether the UI is told.
  let solvePopupDue = false
  let announce = false
  const solvedHandlers = new Set()

  // Kept per puzzle, so a reload of a board that was solved and then undone still opens with the clock stopped.
  const solvedKey = () => solvedMarkKey(engine.getOriginalPuzzleId())

  function latchSolved () {
    latched = true
    localStorage.setItem(solvedKey(), '1')
    wakeTimerHandlers()
  }

  function unlatchSolved () {
    latched = false
    localStorage.removeItem(solvedKey())
    wakeTimerHandlers()
  }

  const penpaCheckSolution = Puzzle.prototype.check_solution
  Puzzle.prototype.check_solution = function () {
    const before = this.sol_flag
    const result = penpaCheckSolution.apply(this, arguments)
    if (before === 0 && this.sol_flag === 1) {
      solvePopupDue = true
      if (bootDone) {
        announce = !latched
        latchSolved()
      } else {
        solvedWhileBooting = true
      }
    }
    return result
  }

  // The text of the popup's HTML, which Penpa+ builds from the setter's sanitized message.
  const textOfHtml = (html) => (html ? new DOMParser().parseFromString(html, 'text/html').body.textContent.trim() : '')

  const penpaFire = Swal.fire
  Swal.fire = function (options) {
    if (solvePopupDue && options && options.icon === 'success') {
      solvePopupDue = false
      if (announce) {
        announce = false
        const detail = { title: textOfHtml(options.title), message: textOfHtml(options.html) }
        solvedHandlers.forEach((handler) => handler(detail))
      }
      return Promise.resolve({ isConfirmed: true })
    }
    return penpaFire.apply(this, arguments)
  }

  // Penpa+ covers the board whenever it redraws the grid with a paused clock (general.js redraw_grid, which the desk's fit and
  // zoom call), and a solved clock is paused: so a solved board would be covered by its first resize. A solved board is never
  // covered (`pauseTimer` does nothing then).
  // A tab that is hidden is paused by main.js's own listener, which on return restarts the clock only while no cover shows. So a
  // redraw while hidden raises no cover of its own: only the solver's pause (`engine.pauseTimer`) does.
  const penpaShowPauseLayer = Puzzle.prototype.show_pause_layer
  let solverPausing = false
  Puzzle.prototype.show_pause_layer = function () {
    const redrawWhileHidden = document.hidden && !solverPausing && !coverShows()
    if (!latched && !redrawWhileHidden) {
      return penpaShowPauseLayer.apply(this, arguments)
    }
  }

  // A page that loads hidden gets no visibilitychange before it is first shown, so main.js's listener never pauses its clock:
  // the bridge pauses it at the end of boot and starts it on the first show.
  document.addEventListener('visibilitychange', () => {
    if (startOnShow && !document.hidden) {
      startOnShow = false
      if (!latched && !coverShows()) {
        startClock()
      }
    }
  })

  function holdClockWhenSolved () {
    const penpaStart = sw_timer.start
    sw_timer.start = function (options) {
      if (!bootDone && Object.values(options?.startValues ?? {}).some((value) => value > 0)) {
        clockResumed = true
      }
      return latched ? undefined : penpaStart.apply(this, arguments)
    }
  }

  // ---- Holds: in Sudoku mode Penpa+ lends Corner to a held Shift and Centre to a held Ctrl, and gives the sub-mode back on
  // the key's key-up. Penpa+ keeps no record the bridge can read, and a key-up that never comes (the window lost focus)
  // leaves its counters stuck so the next hold does nothing. So the bridge keeps its own: each key it saw start a hold,
  // with the tool before it.
  // The sub-mode of Sudoku each hold key lends: Shift Corner, Ctrl and Cmd Centre.
  const HOLD_SUBMODES = { Shift: '2', Control: '3', Meta: '3' }
  const HOLD_KEYS = Object.keys(HOLD_SUBMODES)
  const holds = new Map()
  // Keys whose hold was ended early: their real key-up, and the auto-repeats of the key still down, never reach Penpa+.
  const releasedKeys = new Set()
  let releasing = false

  // Penpa+'s own condition for starting a hold (main.js onKeyDown): the first press, in Sudoku mode, with no other modifier.
  function startsHold (e) {
    const otherModifier = e.key === 'Shift' ? e.ctrlKey || e.metaKey || e.altKey : e.shiftKey || e.altKey
    return HOLD_KEYS.includes(e.key) && !e.repeat && !otherModifier && pu.mode[pu.mode.qa].edit_mode === 'sudoku'
  }

  // The tool a key lends, from `listTools()`; none on a grid without it (hex has no Corner), which then gets no hold from the
  // key: Penpa+ would put itself on a tool `listTools()` does not list.
  function heldTool (key) {
    return toolCatalog().find((t) => t.mode === 'sudoku' && t.submode === HOLD_SUBMODES[key])
  }

  // MVP gap: main.js's onKeyUp is the only way to end a hold, so the end is a synthetic key-up straight to it. That key-up
  // stamps a Shift's release with Date.now(), and any key-down within 15 ms of the stamp turns Corner on in whatever mode
  // is then current (main.js onKeyDown reads a quick release-and-type as Shift still held). A release the bridge makes is
  // no such thing, so its stamp is main.js's own "long ago".
  const LONG_AGO_MS = -1e5
  function endHolds () {
    for (const key of [...holds.keys()]) {
      holds.delete(key)
      releasedKeys.add(key)
      releasing = true
      const now = Date.now
      Date.now = () => LONG_AGO_MS
      try {
        document.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }))
      } finally {
        Date.now = now
        releasing = false
      }
    }
  }
  window.addEventListener('blur', endHolds)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      endHolds()
    }
  })

  // MVP gap: main.js adds its key handlers on `document` from inside its onload, as closure-local functions that cannot be
  // removed afterwards. This file runs before that onload, so it wraps `document.addEventListener` until both are
  // added and puts the gate around them. Nothing stops propagation, so other listeners (Web Awesome's) see every key.
  const PENPA_KEY_HANDLERS = { keydown: 'onKeyDown', keyup: 'onKeyUp' }
  const gatedKeyTypes = new Set()
  let keyHandler = null
  // A hold ends on its key's key-up wherever focus is: the UI may answer for that key-up, and Penpa+ ignores one aimed
  // at a text field.
  function endsHold (e) {
    return e.type === 'keyup' && holds.has(e.key)
  }
  // Runs Penpa+'s handler for a key the gate let through, keeping the holds' record.
  function passToPenpa (penpaListener, self, e) {
    if (e.type === 'keyup') {
      holds.delete(e.key)
    }
    if (!HOLD_KEYS.includes(e.key) || releasing) {
      return penpaListener.call(self, e)
    }
    if (releasedKeys.has(e.key)) {
      if (e.type === 'keydown' && !e.repeat) {
        releasedKeys.delete(e.key)
      } else {
        return
      }
    }
    if (e.type === 'keydown' && startsHold(e)) {
      if (!heldTool(e.key)) {
        releasedKeys.add(e.key)
        return
      }
      holds.set(e.key, engine.getTool())
    }
    return penpaListener.call(self, e)
  }
  document.addEventListener = function (type, listener, options) {
    if (type in PENPA_KEY_HANDLERS && PENPA_KEY_HANDLERS[type] === listener?.name && !gatedKeyTypes.has(type)) {
      const penpaListener = listener
      gatedKeyTypes.add(type)
      listener = function (e) {
        const caught = !releasing && keyHandler !== null && keyHandler(e)
        if (endsHold(e)) {
          endHolds()
        } else if (!caught) {
          return passToPenpa(penpaListener, this, e)
        }
      }
      if (gatedKeyTypes.size === Object.keys(PENPA_KEY_HANDLERS).length) {
        delete document.addEventListener
      }
    }
    return EventTarget.prototype.addEventListener.call(this, type, listener, options)
  }

  // The Puzzle calls that change what the UI shows come from the PuzzleCalls hook (tool_calls.js), replay included: a call that
  // redrew the board or changed the tool. A press that did neither (the pointer moving over the board) changes nothing. The hook
  // patches the prototype, so a `pu` that load() replaces stays hooked.
  const changeHandlers = new Set()
  let changeQueued = false
  function queueChange () {
    if (changeQueued) {
      return
    }
    changeQueued = true
    requestAnimationFrame(() => {
      changeQueued = false
      // A redraw resets the crop, and a solver's entry can make a ring blank or not, so it is cropped again before anyone reads it.
      if (isPuzzleOpen()) {
        cropBlankRing()
      }
      changeHandlers.forEach((handler) => handler())
    })
  }
  PuzzleCalls.subscribe({ after: (call) => { if (call.kinds.has('redraw') || call.kinds.has('tool')) queueChange() }, replay: true })

  // MVP gap: `mouseevent` gets the point the tool snapped a press to, as `num`. Every press clears the mark first (the canvas's
  // pointerdown comes before Penpa+'s mousedown), so a press Penpa+ ignores, off every cell, leaves none.
  const penpaMouseevent = Puzzle.prototype.mouseevent
  Puzzle.prototype.mouseevent = function (x, y, num) {
    if ((this.mouse_mode === 'down_left' || this.mouse_mode === 'down_right') && !isSelectingTool()) {
      lastPress = { puzzle: this, id: num }
      queueChange()
    }
    return penpaMouseevent.apply(this, arguments)
  }

  // MVP gap: a resize rebuilds `pu.point` for the new size and translates the cursor and selection with it; the press is moved the same way.
  const penpaTranslate = Puzzle.prototype.translate_puzzle_elements
  Puzzle.prototype.translate_puzzle_elements = function (translate) {
    if (lastPress?.puzzle === this) {
      lastPress.id = translate(lastPress.id)
    }
    return penpaTranslate.apply(this, arguments)
  }

  // MVP gap: Penpa+'s first landing on Shape mode switches `UserSettings.panel_shown` on, and the solve page has no control
  // for it, so picking a tool restores the setting as it was.
  const penpaModeSet = Puzzle.prototype.mode_set
  Puzzle.prototype.mode_set = function () {
    const panelShown = UserSettings.panel_shown
    try {
      return penpaModeSet.apply(this, arguments)
    } finally {
      if (UserSettings.panel_shown !== panelShown) {
        UserSettings.panel_shown = panelShown
      }
    }
  }

  // MVP gap: Penpa+'s left click with a Shape tool places the panel's selected variant (the first, as the hidden panel
  // is never clicked) only while `panel_shown` is on, and otherwise just moves the cursor. The raw field is set, not the
  // setter, so no panel or toggle on the page changes.
  const penpaMouseSymbol = Puzzle.prototype.mouse_symbol
  Puzzle.prototype.mouse_symbol = function () {
    return withFields(UserSettings, { _panel_shown: true }, () => penpaMouseSymbol.apply(this, arguments))
  }

  // MVP gap: Penpa+'s popups are SweetAlert2's container (the Congratulations popup, its alerts) and its `.modal` elements,
  // shown by setting `style.display`. The watcher only wakes the `change` event; getState reads the live elements.
  function penpaDialogOpen () {
    return document.querySelector('.swal2-container') !== null ||
            [...document.querySelectorAll('.modal')].some((m) => m.style.display && m.style.display !== 'none')
  }
  const PUBLIC_PART_IDS = ['header', 'timer', 'tool-container', 'tool-holder', 'puzzleinfo', 'stop_watch', 'ruletext', 'float-key', 'puzzle-container', 'saveinfotitle', 'saveinforules']

  // The nodes `ignoreChangesIn` was given: the UI redraws there on `change`, which would wake the next one every frame.
  // The board `mount` moves into one goes unwatched with it: what the board shows changes through the hooked
  // Puzzle methods above.
  const uiNodes = new Set()
  const isPenpaPageChange = (record) => ![...uiNodes].some((node) => node.contains(record.target))
  new MutationObserver((records) => {
    if (records.some(isPenpaPageChange)) {
      queueChange()
    }
  }).observe(document.documentElement, {
    childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class']
  })

  // ---- The tool catalog: what the link offers, read once from Penpa+'s mode radios and menus. A tool is a mode, a
  // sub-mode (null where the mode has none) and a style (null where the tool has none).

  // Style names, as the colours of Penpa+'s own style labels show them.
  const PATH_STYLE = {
    3: 'green',
    2: 'black',
    5: 'grey',
    8: 'red',
    9: 'blue',
    80: 'thin',
    1: 'thin',
    12: 'dotted',
    13: 'fat dots',
    17: 'fat dots',
    40: 'short',
    30: 'double',
    21: 'thicker',
    14: 'grey dot'
  }
  const VALUE_STYLE = {
    1: 'black',
    2: 'green',
    8: 'blue',
    3: 'grey',
    9: 'dark blue',
    10: 'red',
    4: 'white',
    5: 'white background',
    0: 'outline',
    6: 'black on white circle',
    7: 'white on black circle',
    11: 'white on red circle'
  }
  const SURFACE_STYLE = Object.fromEntries(SURFACE_COLOURS)
  const STYLE_NAMES = {
    line: PATH_STYLE,
    lineE: PATH_STYLE,
    wall: PATH_STYLE,
    number: VALUE_STYLE,
    sudoku: VALUE_STYLE,
    surface: SURFACE_STYLE,
    symbol: { 1: 'behind lines', 2: 'in front of lines' },
    cage: { 10: 'dotted line', 7: 'grey line', 15: 'grey dots', 16: 'solid line' }
  }
  // The modes whose colour styles are pen strokes, so their swatch is the stroke colour of Penpa+'s `set_line_style`.
  const PEN_BOXES = new Set(['line', 'lineE', 'wall'])
  const COLOUR_STYLE_NAMES = new Set([...Object.values(SURFACE_STYLE), 'green', 'black', 'grey', 'red', 'blue', 'dark blue'])

  // The key that picks each Surface colour, which Penpa+'s `surfaceKeys` (main.js) deals out in a different order from the colours' own
  // numbers. Multicolor's keys pick the same colours.
  const SURFACE_KEY_OF_STYLE = { 1: '1', 8: '2', 3: '3', 4: '4', 2: '5', 5: '6', 6: '7', 7: '8', 9: '9', 10: '0', 11: '11', 12: '12' }

  // The sub-modes whose Penpa+ label is an icon, so it has no text to read.
  const ICON_SUBMODE_NAMES = { number: { 3: 'quarter', 9: 'side' } }
  // The Shape groups whose Penpa+ header is a row of glyphs, so it has no text to read.
  const GLYPH_GROUP_NAMES = {
    circle: 'Circle',
    square: 'Square',
    triup: 'Triangle up',
    tridown: 'Triangle down',
    triright: 'Triangle right',
    trileft: 'Triangle left',
    diamond: 'Diamond',
    ox: '○ △ □ ×',
    degital: 'Segment digits'
  }
  // The Composite tools that show Penpa+'s line / edge style box (subcombimode in class_p.js).
  const COMPOSITE_LINE_STYLE = ['linex', 'lineox', 'linedir', 'yajilin', 'rassisillai', 'tents']
  const COMPOSITE_EDGE_STYLE = ['edgex', 'edgexoi']

  // MVP gap: Penpa+ hides what a grid type or a mode of the solve page leaves out by `display: none` on the element or an
  // ancestor, or by the class `is_hidden`. `container` is the mode's own box, whose display follows the current mode.
  function hiddenInPenpa (node, container) {
    for (let n = node; n && n !== container; n = n.parentElement) {
      if (n.classList.contains('is_hidden') || n.style.display === 'none') {
        return true
      }
    }
    return false
  }

  function textOf (node) {
    return node ? node.textContent.replace(/\s+/g, ' ').trim() : ''
  }

  // The style box whose radios a tool picks from, or null when it has none. Multicolor uses Surface's swatches.
  function styleBoxOf (mode, submode) {
    if (mode === 'combi') {
      return COMPOSITE_LINE_STYLE.includes(submode) ? 'line' : COMPOSITE_EDGE_STYLE.includes(submode) ? 'lineE' : null
    }
    return mode === 'multicolor' ? 'surface' : mode
  }

  const SAMPLE_FONT_PX = 10

  // MVP gap: reads the colour Penpa+'s own paint setter gives colour style `style` of style box `box`, on a scratch canvas.
  // A legacy label's background is no source: its colour is a variable of the theme stylesheet, undefined while a theme
  // switch reloads it, and a checked label has a grey ground of its own.
  function colourOf (box, style) {
    const scratch = document.createElement('canvas').getContext('2d')
    if (PEN_BOXES.has(box)) {
      set_line_style(scratch, style)
      return scratch.strokeStyle
    }
    if (box === 'surface') {
      set_surface_style(scratch, style)
    } else {
      set_font_style(scratch, SAMPLE_FONT_PX, style)
    }
    return scratch.fillStyle
  }

  // The disc Penpa+ draws behind a digit of each text style that has one: the `set_circle_style` number class_square.js draws it
  // with, or null for a style that is only listed here to get a sample.
  const TEXT_STYLE_DISC = { 0: null, 6: 1, 7: 2, 11: 11 }

  // MVP gap: calls Penpa+'s `set_font_style` and `set_circle_style` on a scratch canvas to read how it paints a digit of text
  // style `style` and the disc behind it, so the Mode card's sample is the board's own drawing. The sample is a full-size
  // digit, so its outline is read at that font size and scaled down; `text()` strokes at `outlineWidth` when the outline is
  // on, which `set_font_style` leaves in the module, not on the context.
  function textSampleOf (style) {
    const scratch = document.createElement('canvas').getContext('2d')
    const paint = () => ({ fill: scratch.fillStyle, stroke: scratch.strokeStyle, lineWidth: scratch.lineWidth })
    const fullSizePx = pu.size * FULL_SIZE_FONT_PER_CELL
    set_font_style(scratch, fullSizePx, style)
    const lineWidth = outlineWidth === null ? scratch.lineWidth : outlineWidth * SAMPLE_FONT_PX / fullSizePx
    const text = { ...paint(), lineWidth }
    const discStyle = TEXT_STYLE_DISC[style]
    if (discStyle === null) {
      return { fontSize: SAMPLE_FONT_PX, text, disc: null }
    }
    set_circle_style(scratch, discStyle)
    return { fontSize: SAMPLE_FONT_PX, text, disc: paint() }
  }

  function stylesOf (mode, submode) {
    const box = styleBoxOf(mode, submode)
    const container = box && document.getElementById(`style_${box}`)
    if (!container) {
      return []
    }
    return [...container.querySelectorAll('input[type=radio][id^="st_"]')].flatMap((radio) => {
      const label = document.getElementById(`${radio.id}_lb`)
      if (!label || hiddenInPenpa(label, container)) {
        return []
      }
      const name = STYLE_NAMES[box]?.[radio.value] ?? `style ${radio.value}`
      const style = parseInt(radio.value, 10)
      const swatch = COLOUR_STYLE_NAMES.has(name) ? colourOf(box, style) : null
      const sample = box === 'number' && style in TEXT_STYLE_DISC ? textSampleOf(style) : null
      return [{ style, name, swatch, sample, key: box === 'surface' ? SURFACE_KEY_OF_STYLE[style] ?? null : null }]
    })
  }

  // The Shape menu's shapes this grid type offers, each with the label Penpa+ shows and the group it sits in.
  function shapeTools () {
    const menu = document.getElementById('mode_symbol')
    const tools = []
    let group = ''
    let groupName = ''
    menu.querySelectorAll('[id^="ms"]').forEach((node) => {
      if (/^ms\d+$/.test(node.id)) {
        group = ''
      } else if (/^ms\d+_/.test(node.id)) {
        group = node.id.replace(/^ms\d+_/, '')
        // A header's name is its words; Penpa+ adds glyph samples to some ("Bars ▮ ▯") and gives others only glyphs.
        const headerWords = textOf(node).split(' ').filter((word) => /\p{L}/u.test(word)).join(' ')
        groupName = headerWords || GLYPH_GROUP_NAMES[group] || group.replace(/_/g, ' ')
      } else if (node.id.startsWith('ms_') && !hiddenInPenpa(node, menu)) {
        const name = node.id.slice(3)
        const size = textOf(node)
        const inGroup = group && (name === group || name.startsWith(`${group}_`))
        const submodeName = inGroup ? `${groupName} ${size}` : size || name
        tools.push({ submode: name, submodeName, labels: [size, name].filter(Boolean) })
      }
    })
    return tools
  }

  function compositeTools () {
    const menu = document.getElementById('mode_combi')
    return penpa_modes[pu.gridtype].combisub.flatMap((name) => {
      const node = document.getElementById(`combisub_${name}`)
      if (!node || hiddenInPenpa(node, menu)) {
        return []
      }
      return [{ submode: name, submodeName: textOf(node), labels: [textOf(node)] }]
    })
  }

  function radioTools (mode) {
    const container = document.getElementById(`mode_${mode}`)
    if (!container) {
      return []
    }
    return [...container.querySelectorAll(`input[type=radio][id^="sub_${mode}"]`)].flatMap((radio) => {
      const label = document.getElementById(`${radio.id}_lb`)
      if (!label || hiddenInPenpa(label, container) || !penpa_modes[pu.gridtype].sub.includes(radio.id.slice(4))) {
        return []
      }
      return [{ submode: radio.value, submodeName: textOf(label) || ICON_SUBMODE_NAMES[mode]?.[radio.value], labels: [textOf(label)] }]
    })
  }

  // Whether Penpa+'s Draw on Edges option changes where this tool draws: its own `type_set` answers differently with the option on and off.
  // MVP gap: `type_set` reads only the mode record of `this` for the modes that matter here, so a record naming the tool stands in for putting Penpa+ on it.
  function drawsOnEdgesOf (mode, submode) {
    const stoodIn = { mode: { qa: 'pu_a', pu_a: { edit_mode: mode, [mode]: [submode] } } }
    const typesWith = (draw) => withFields(UserSettings, { _draw_edges: draw }, () => JSON.stringify(pu.type_set.call(stoodIn)))
    return typesWith(true) !== typesWith(false)
  }

  function buildCatalog () {
    return penpa_modes[pu.gridtype].mode.flatMap((mode) => {
      const modeLabel = document.getElementById(`mo_${mode}_lb`)
      if (!modeLabel || hiddenInPenpa(modeLabel, null)) {
        return []
      }
      const subTools = mode === 'symbol' ? shapeTools() : mode === 'combi' ? compositeTools() : radioTools(mode)
      const modeName = mode_names[mode] ?? mode
      const own = [{ submode: null, submodeName: null, labels: [] }]
      return (subTools.length || mode === 'symbol' || mode === 'combi' ? subTools : own).map((sub) => ({
        mode,
        modeName,
        submode: sub.submode,
        submodeName: sub.submodeName,
        name: [modeName, sub.submodeName].filter(Boolean).join(' · '),
        labels: [textOf(modeLabel), ...sub.labels],
        // MVP gap: whether a Shape's digits switch its parts on and off is Penpa+'s `onoff_symbolmode_list`, one per grid type.
        onOff: mode === 'symbol' && Boolean(pu.onoff_symbolmode_list[sub.submode]),
        drawsOnEdges: drawsOnEdgesOf(mode, sub.submode),
        styles: stylesOf(mode, sub.submode)
      }))
    })
  }

  let catalog = null
  function toolCatalog () {
    boardCanvas()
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

  const ENGINE_EVENTS = ['change', 'timer', 'solved', 'systemTheme']
  const systemThemeHandlers = new Set()
  systemDark.addEventListener('change', () => {
    if (themeChoice() !== 'system') {
      return
    }
    // Before boot() is done there is no board to draw, and boot() applies the theme itself.
    if (bootDone) {
      applyTheme(shownTheme())
    }
    systemThemeHandlers.forEach((handler) => handler())
  })

  // easytimer's events that change the clock's reading or whether it runs. `secondsUpdated` is Penpa+'s own once-a-second tick.
  const TIMER_EVENTS = ['secondsUpdated', 'started', 'paused', 'stopped', 'reset']
  const timerHandlers = new Set()
  function wakeTimerHandlers () {
    timerHandlers.forEach((handler) => handler())
  }

  // MVP gap: Penpa+'s pause and start closures live in main.js's onload and are reached only through their buttons, which
  // also show and hide Penpa+'s own pause layer.
  function pressTimerButton (id) {
    document.getElementById(id).click()
  }

  function isHeld () {
    const now = engine.getTool()
    return [...holds.values()].some((before) => before.mode !== now.mode || before.submode !== now.submode)
  }

  const NOT_SQUARE = 'Only a grid of square cells can change size.'

  // A resize moves the puzzle id, so this browser keeps, for each id a resize made, the id the puzzle had before it. Always
  // the first id: a second resize maps its new id to the same original.
  const ORIGINAL_IDS_KEY = 'chinstrap-original-puzzle-ids-v1'

  function readOriginalIds () {
    try {
      return JSON.parse(localStorage.getItem(ORIGINAL_IDS_KEY)) ?? {}
    } catch (e) {
      // Only the link between a resized puzzle and its saved state is lost, and the next resize writes a fresh map.
      console.warn(`${ORIGINAL_IDS_KEY} is unreadable (${e.message}); resized puzzles are kept under their new ids.`)
      return {}
    }
  }

  // Run after the board is resized, with the original id the puzzle had before. The resize has happened whatever this does,
  // so a store that refuses the write is reported, not thrown.
  function rememberOriginalPuzzleId (original) {
    const now = engine.getPuzzleId()
    if (now === original) {
      return
    }
    try {
      localStorage.setItem(ORIGINAL_IDS_KEY, JSON.stringify({ ...readOriginalIds(), [now]: original }))
    } catch (e) {
      console.error(`Add or remove rows and columns: could not remember the original puzzle id (${e.message}); the pins, settings and layout kept for this puzzle are not found for the resized one.`)
    }
  }

  // The sides `changeSize` takes, as the board is drawn: what the outermost line of cells there is, the axis it lies across,
  // which way is outward on that axis, and the side of Penpa+'s unturned board it is at each `get_orientation` value (0 to
  // 3), main.js's table for its Change Size buttons (`rt_addtop` and the rest).
  const SIZE_SIDES = Object.freeze({
    top: { line: 'row', axis: 'y', outward: -1, penpa: ['b', 'l', 't', 'r'] },
    bottom: { line: 'row', axis: 'y', outward: 1, penpa: ['t', 'r', 'b', 'l'] },
    left: { line: 'column', axis: 'x', outward: -1, penpa: ['r', 'b', 'l', 't'] },
    right: { line: 'column', axis: 'x', outward: 1, penpa: ['l', 't', 'r', 'b'] }
  })
  // Penpa+'s unturned sides: the method that resizes each, its index in `pu.space`, and the count of lines across it.
  const PENPA_SIDES = Object.freeze({
    t: { resize: 'resize_top', space: 0, count: 'ny' },
    b: { resize: 'resize_bottom', space: 1, count: 'ny' },
    l: { resize: 'resize_left', space: 2, count: 'nx' },
    r: { resize: 'resize_right', space: 3, count: 'nx' }
  })
  // A point this far inside the line between the outermost two lines of cells, as a share of the cell size, is on the
  // outermost line; one nearer is on that boundary and stays.
  const BOUNDARY_SLACK = 0.1
  // Canvas positions are compared to a hundredth of a pixel: a turned board puts cell centres at half pixels, give or take
  // a float's error.
  const POSITION_STEPS_PER_PX = 100

  const penpaSideOf = (side) => PENPA_SIDES[SIZE_SIDES[side].penpa[pu.get_orientation(side[0])]]

  // The centres of the drawn cells' columns (`xs`) and rows (`ys`), in canvas px, ascending; blank rows and columns included.
  // MVP gap: Penpa+ draws the cells `i + j * nx0` inside PENPA_MARGIN_CELLS on each side, turned and flipped in place.
  function drawnLines () {
    const at = (px) => Math.round(px * POSITION_STEPS_PER_PX) / POSITION_STEPS_PER_PX
    const xs = new Set()
    const ys = new Set()
    for (let j = PENPA_MARGIN_CELLS; j < pu.ny0 - PENPA_MARGIN_CELLS; j++) {
      for (let i = PENPA_MARGIN_CELLS; i < pu.nx0 - PENPA_MARGIN_CELLS; i++) {
        const cell = pu.point[i + j * pu.nx0]
        xs.add(at(cell.x))
        ys.add(at(cell.y))
      }
    }
    const ascending = (set) => [...set].sort((a, b) => a - b)
    return { xs: ascending(xs), ys: ascending(ys) }
  }

  // MVP gap: Penpa+ keys an object feature of `pu.pu_q` or `pu.pu_a` by a point id or a "a,b" pair of them, and fills an array
  // feature with lists of point ids (a removed one leaves a hole), as its `translate_puzzle_elements` reads them; the undo
  // logs are left out. Anything else throws, so content this cannot place never reads as an empty row.
  function pointsUsed (entries) {
    const ids = []
    Object.entries(entries).forEach(([name, feature]) => {
      if (name.startsWith('command_') || !feature) {
        return
      }
      if (Array.isArray(feature)) {
        feature.forEach((item) => {
          if (Array.isArray(item)) {
            ids.push(...item)
          } else if (item != null) {
            throw new Error(`engine: ${name} holds ${JSON.stringify(item)}, not a list of points`)
          }
        })
      } else {
        Object.keys(feature).forEach((key) => ids.push(...key.split(',')))
      }
    })
    return ids.map((id) => {
      if (!pu.point[Number(id)]) {
        throw new Error(`engine: an entry is on ${JSON.stringify(id)}, which is not a point of the board`)
      }
      return Number(id)
    })
  }

  const pointBox = (id) => ({ left: pu.point[id].x, right: pu.point[id].x, top: pu.point[id].y, bottom: pu.point[id].y })

  // How far in from the cells' outer edge, in canvas px, the blank ring on each side reaches: the thick frame's own distance, unless
  // the side has an outside-clue margin (`pu.space`) or a given or a solver's entry lies beyond the frame, which stop the ring there.
  // The canvas's blank margin is not counted, so a frame at the grid's edge gives 0 on every side. Hidden grid lines (`deletelineE`)
  // are not content: a setter hides a blank ring's lines.
  function blankRingInset (frame) {
    const [spaceTop, spaceBottom, spaceLeft, spaceRight] = pu.space
    const first = cellBox(PENPA_MARGIN_CELLS * pu.nx0 + PENPA_MARGIN_CELLS)
    const last = cellBox((pu.ny0 - PENPA_MARGIN_CELLS) * pu.nx0 - PENPA_MARGIN_CELLS - 1)
    const { deletelineE, ...givens } = pu.pu_q
    const { deletelineE: erasedLines, ...entries } = pu.pu_a
    const held = [...pointsUsed(givens), ...pointsUsed(entries)].map((id) => (pu.point[id].type === 0 ? cellBox(id) : pointBox(id)))
    const outer = {
      left: Math.min(frame.left, ...held.map((b) => b.left)),
      top: Math.min(frame.top, ...held.map((b) => b.top)),
      right: Math.max(frame.right, ...held.map((b) => b.right)),
      bottom: Math.max(frame.bottom, ...held.map((b) => b.bottom))
    }
    return {
      left: spaceLeft > 0 ? 0 : Math.max(0, outer.left - first.left),
      top: spaceTop > 0 ? 0 : Math.max(0, outer.top - first.top),
      right: spaceRight > 0 ? 0 : Math.max(0, last.right - outer.right),
      bottom: spaceBottom > 0 ? 0 : Math.max(0, last.bottom - outer.bottom)
    }
  }

  const cellWidth = () => {
    const cell = cellBox(PENPA_MARGIN_CELLS * pu.nx0 + PENPA_MARGIN_CELLS)
    return cell.right - cell.left
  }

  let isCropWanted = true

  // How many whole cells of blank ring the board can lose from every side: the smallest depth any side has, 0 on a grid that is not
  // square or has no thick frame.
  function blankRingDepth () {
    if (!isCropWanted) {
      return 0
    }
    const frame = pu.grid_is_square() ? thickFrameBox() : null
    if (!frame) {
      return 0
    }
    const inset = blankRingInset(frame)
    return Math.floor(Math.min(inset.left, inset.top, inset.right, inset.bottom) / cellWidth() + CROP_CELL_SLACK)
  }

  // How many cells deep, and how many px, the board is cropped on each side now.
  let croppedCells = 0
  let croppedPx = 0

  // Hides the blank ring round the board: the board's box is made as big as what is left, and the canvas is moved and clipped inside
  // it. The canvas keeps its size, its points and its place in the page, so a click still finds its cell. Penpa+ resets the box
  // whenever it resizes the canvas, so this is made again after each resize.
  function cropBlankRing () {
    const canvas = boardCanvas()
    const box = document.getElementById('dvique')
    croppedCells = blankRingDepth()
    // A grid that is not square has no cell to measure, and is never cropped.
    croppedPx = croppedCells ? croppedCells * cellWidth() : 0
    const crop = `${croppedPx}px`
    canvas.style.margin = croppedPx ? `-${crop} 0 0 -${crop}` : ''
    canvas.style.clipPath = croppedPx ? `inset(${crop})` : ''
    box.style.overflow = croppedPx ? 'hidden' : ''
    const visible = visibleBoardSize(canvas)
    box.style.width = `${visible.width}px`
    box.style.height = `${visible.height}px`
  }

  function visibleBoardSize (canvas) {
    const r = canvas.getBoundingClientRect()
    return { width: r.width - 2 * croppedPx, height: r.height - 2 * croppedPx }
  }

  function isOnOutermostLine (id, side, drawn) {
    const { axis, outward } = SIZE_SIDES[side]
    const lines = axis === 'x' ? drawn.xs : drawn.ys
    const [outer, inner] = outward < 0 ? [lines[0], lines[1]] : [lines.at(-1), lines.at(-2)]
    const boundary = (outer + inner) / 2
    const slack = Math.abs(outer - inner) * BOUNDARY_SLACK
    return (pu.point[id][axis] - boundary) * outward > slack
  }

  function sizeChangeRefusal (side, change) {
    const { line } = SIZE_SIDES[side]
    const penpaSide = penpaSideOf(side)
    if (change > 0) {
      const max = pu.gridmax.square
      return pu[penpaSide.count] + 1 > max ? `The board has ${max} ${line}s, the most Penpa+ allows.` : null
    }
    if (pu.space[penpaSide.space] === 0) {
      return `The ${side} ${line} is part of the grid.`
    }
    const drawn = drawnLines()
    const holds = (entries) => pointsUsed(entries).some((id) => isOnOutermostLine(id, side, drawn))
    if (holds(pu.pu_q)) {
      return `The ${side} ${line} holds a given.`
    }
    if (holds(pu.pu_a)) {
      return `The ${side} ${line} holds an entry.`
    }
    return null
  }

  const LAYER_QA = { problem: 'pu_q', solution: 'pu_a' }
  // The puzzle's text fields, by the Bridge's names, with the box of Penpa+'s Share form each is kept in, where load() puts it.
  const SHARE_FIELDS = { title: 'saveinfotitle', author: 'saveinfoauthor', source: 'saveinfosource', rules: 'saveinforules', message: 'custom_message' }
  const shareField = (key) => document.getElementById(SHARE_FIELDS[key]).value

  function requireSetterPage (call) {
    if (!setterPage) {
      throw new Error(`engine.${call}: only the Setter page has it`)
    }
  }

  // Each symbol layer of the answer check: the shapes of `pu.pu_a.symbol` that `make_solution` compares and the variants of them it counts.
  const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i)
  const SYMBOL_LAYERS = {
    square: [['square_LL'], [2]],
    circle: [['circle_M'], range(1, 2)],
    tri: [['tri'], range(1, 4)],
    arrow: [['arrow_S'], range(1, 8)],
    math: [['math', 'math_G'], [2, 3]],
    battleship: [['battleship_B', 'battleship_B+'], range(1, 6)],
    tent: [['tents'], [2]],
    star: [['star'], range(1, 3)],
    akari: [['sun_moon'], [3]],
    mine: [['sun_moon'], [4, 5]]
  }

  // The checkboxes of Penpa+'s answer check table, One answer's and Several answers'.
  const answerCheckBoxes = () => [...document.querySelectorAll('#answersetting .solcheck, #answersetting .solcheck_or')]

  // import_url's own test for a puzz.link-style link.
  const PUZZLINK_URL = /\/puzz.link\/p\?|pzprxs\.vercel\.app\/p\?|\/pzv\.jp\/p(\.html)?\?/
  // The cell size an imported puzzle is built at, Penpa+'s default; the page refits it on opening.
  const PUZZLINK_CELL_SIZE = 38
  const NOT_A_LINK = 'That is not a Penpa+ or puzz.link link. Paste the whole link, from https:// to the end.'
  const DAMAGED_LINK = 'Part of this link is missing or damaged, so Penpa+ cannot read the puzzle in it.'
  const SOLVE_LINK = 'This is a solve link, which holds the puzzle for solving, not for editing. Paste an edit link, or a puzz.link link.'

  // The message of the error popup Penpa+ has just raised, the popup closed: the Load dialog shows the message in its place. A line break
  // (`<br>`, which puzzlink_import.js puts before the detail) stays a line break.
  function takePenpaError () {
    const container = Swal.getHtmlContainer()
    const text = container && [...container.childNodes].map((node) => node.nodeName === 'BR' ? '\n' : node.textContent).join('')
    const popup = Swal.getPopup()
    if (popup) {
      // With no closing animation the popup, raised in this same task, is gone before it is ever painted.
      popup.style.animation = 'none'
      Swal.close()
    }
    return text
  }

  // MVP gap: reads the link's data as `load()` begins to, so a link that fails there is refused before the open board is touched. A fault deeper
  // in the data only shows when the page boots on it, and stays owed.
  function penpaLinkRefusal (data) {
    if (!window.penpaLink.isEditLink(data)) {
      return SOLVE_LINK
    }
    let header
    try {
      header = linkLines(window.penpaLink.param(data, 'p'))[0].split(',')
    } catch (error) {
      console.warn('engine.loadLink: the link did not decode', error)
      return DAMAGED_LINK
    }
    // An old link's header starts with its columns (loadver1); a newer one's with its grid type.
    const [columns, rows] = /^\d/.test(header[0]) ? header : header.slice(1)
    return /^[1-9]\d*$/.test(columns) && /^[1-9]\d*$/.test(rows) ? null : DAMAGED_LINK
  }

  // The title of an imported puzzle (#648): the link's genre and size, "Nurikabe 10×10". The fields are the ones puzzlink_import.js reads: a
  // `v:` variant field and a `b` flag before the size are dropped.
  function puzzlinkTitle (link) {
    const fields = link.split('?')[1].split('/')
    for (const flag of ['v:', 'b']) {
      if (fields[1] === flag) {
        fields.splice(1, 1)
      }
    }
    const [genre, columns, rows] = fields
    return `${genre.charAt(0).toUpperCase()}${genre.slice(1)} ${columns}×${rows}`
  }

  // Imports a puzz.link-style link into the open board: null when it did, else the message of Penpa+'s popup.
  function puzzlinkImportFailure (link) {
    return import_puzzlink(link) ? null : takePenpaError() || 'Penpa+ could not import this puzz.link link.'
  }

  // Opens the puzzle `text` holds, or returns what is wrong with it and leaves the open puzzle.
  async function loadLinkOf (text) {
    if (PUZZLINK_URL.test(text)) {
      // The open puzzle's last change is kept first, since the import replaces it on this page.
      await SavedPuzzles.whenWritten()
      const failure = puzzlinkImportFailure(text)
      if (failure !== null) {
        return failure
      }
      return await SavedPuzzles.openAsNew() ? null : 'The puzzle opened, but could not be kept in Saved puzzles.'
    }
    const data = window.penpaLink.puzzleDataOfLink(text)
    if (data === null) {
      return NOT_A_LINK
    }
    const refusal = penpaLinkRefusal(data)
    if (refusal !== null) {
      return refusal
    }
    // Saved first, so the puzzle open now is not lost to the reload; the link then boots as a puzzle of its own, with a new id.
    await SavedPuzzles.whenWritten()
    // A broken query would be read before the new `#` data, so the query goes.
    history.pushState(null, '', location.pathname + data)
    location.reload()
    return null
  }

  // The grid types the Setter page's New grid offers, with the fields of Penpa+'s own New grid dialog each takes (`nb_*`, general.js `make_class`).
  // A field is `{ key, label, kind: 'number' | 'choice' | 'toggle', value }`, plus `min` and `max` (and `step` for a number that need not be whole) or
  // `options: [[value, label]]`. A type is
  // `{ label, fields, refusal(values), write(values) }`: `refusal` is the message for values the fields alone cannot refuse, `write` puts them in Penpa+'s boxes.
  const numberField = (key, label, value, min, max) => ({ key, label, kind: 'number', value, min, max })
  const SUDOKU_SIZE_BOXES = { 8: 'nb_sudoku6', 6: 'nb_sudoku5', 4: 'nb_sudoku8' }
  const SUDOKU_CLUE_BOXES = { all: 'nb_sudoku2', topLeft: 'nb_sudoku3' }
  // The largest columns and rows `make_class` takes on a Square or Kakuro grid, and the largest side on any other (its `gridmax`), which is
  // also the most white space Penpa+'s boxes take.
  const SQUARE_SIDE_MAX = 100
  const SIDE_MAX = 20
  const sideField = (value) => numberField('side', 'Side', value, 1, SIDE_MAX)
  const spaceField = (key, label) => numberField(key, label, 0, 0, SIDE_MAX)
  const countField = (key, label) => numberField(key, label, 10, 1, SQUARE_SIDE_MAX)
  // A grid whose only field is its side: the Cube and the six uniform tilings.
  const sideType = (label, value) => ({ label, fields: [sideField(value)], refusal: () => null, write: (v) => writeBoxes({ nb_size1: v.side }) })
  // The Triangle and the Pyramid take a border of less than a third of the side.
  const borderRefusal = (v) => v.border * 3 >= v.side ? 'The white space border has to be less than a third of the side.' : null
  const GRID_TYPES = {
    square: {
      label: 'Square',
      fields: [
        countField('columns', 'Columns'),
        countField('rows', 'Rows'),
        spaceField('spaceOver', 'White space above'),
        spaceField('spaceUnder', 'White space below'),
        spaceField('spaceLeft', 'White space on the left'),
        spaceField('spaceRight', 'White space on the right')
      ],
      refusal: (v) => (v.spaceOver + v.spaceUnder >= v.rows || v.spaceLeft + v.spaceRight >= v.columns)
        ? 'The white space has to leave at least one row and one column of the grid.'
        : null,
      write: (v) => writeBoxes({ nb_size1: v.columns, nb_size2: v.rows, nb_space1: v.spaceOver, nb_space2: v.spaceUnder, nb_space3: v.spaceLeft, nb_space4: v.spaceRight })
    },
    sudoku: {
      label: 'Sudoku',
      fields: [
        { key: 'size', label: 'Size', kind: 'choice', value: 9, options: [[9, '9\u00d79'], [8, '8\u00d78'], [6, '6\u00d76'], [4, '4\u00d74']] },
        { key: 'outsideClues', label: 'Outside clues', kind: 'choice', value: 'none', options: [['none', 'None'], ['all', 'On every side'], ['topLeft', 'Top and left only']] },
        { key: 'diagonalDown', label: 'Diagonal from top left to bottom right', kind: 'toggle', value: false },
        { key: 'diagonalUp', label: 'Diagonal from top right to bottom left', kind: 'toggle', value: false }
      ],
      refusal: () => null,
      write: (v) => writeBoxes({
        nb_sudoku1: v.diagonalDown,
        nb_sudoku4: v.diagonalUp,
        ...Object.fromEntries(Object.entries(SUDOKU_CLUE_BOXES).map(([clues, box]) => [box, v.outsideClues === clues])),
        ...Object.fromEntries(Object.entries(SUDOKU_SIZE_BOXES).map(([size, box]) => [box, v.size === Number(size)]))
      })
    },
    hex: {
      label: 'Hexagon',
      fields: [sideField(5), spaceField('space', 'White space on each side')],
      refusal: (v) => v.space >= v.side ? 'The white space has to be less than the side.' : null,
      write: (v) => writeBoxes({ nb_size1: v.side, nb_space1: v.space })
    },
    tri: {
      label: 'Triangle',
      fields: [sideField(6), spaceField('border', 'White space border'), spaceField('cutCorners', 'Cut corners')],
      refusal: borderRefusal,
      write: (v) => writeBoxes({ nb_size1: v.side, nb_space1: v.border, nb_space2: v.cutCorners })
    },
    pyramid: {
      label: 'Pyramid',
      fields: [sideField(6), spaceField('border', 'White space border')],
      refusal: borderRefusal,
      write: (v) => writeBoxes({ nb_size1: v.side, nb_space1: v.border })
    },
    iso: sideType('Cube', 5),
    kakuro: {
      label: 'Kakuro',
      fields: [countField('columns', 'Columns'), countField('rows', 'Rows')],
      refusal: () => null,
      // Puzzle_kakuro reads the white space boxes too, which would hold the last grid's.
      write: (v) => writeBoxes({ nb_size1: v.columns, nb_size2: v.rows, nb_space1: 0, nb_space2: 0, nb_space3: 0, nb_space4: 0 })
    },
    tetrakis_square: sideType('Tetrakis square', 4),
    truncated_square: sideType('Truncated square', 4),
    snub_square: sideType('Snub square', 4),
    cairo_pentagonal: sideType('Cairo pentagonal', 4),
    rhombitrihexagonal: sideType('Rhombitrihexagonal', 4),
    deltoidal_trihexagonal: sideType('Deltoidal trihexagonal', 4),
    penrose_P3: {
      label: 'Penrose P3',
      fields: [
        sideField(4),
        numberField('order', 'Order', 5, 3, 30),
        numberField('asymmetry', 'Rotational asymmetry', 0, 0, 29),
        { ...numberField('seed', 'Tiling seed', 0.1, 0.001, 0.999), step: 0.001 }
      ],
      refusal: (v) => v.asymmetry >= v.order ? 'Rotational asymmetry has to be less than the order.' : null,
      write: (v) => writeBoxes({ nb_size1: v.side, nb_size2: v.order, nb_penrose1: v.asymmetry, nb_penrose2: v.seed })
    }
  }

  // Penpa+'s New grid boxes, by id: a checkbox takes a boolean, the rest a value.
  function writeBoxes (values) {
    for (const [id, value] of Object.entries(values)) {
      const box = document.getElementById(id)
      if (typeof value === 'boolean') {
        box.checked = value
      } else {
        box.value = value
      }
    }
  }

  const fieldRefusal = (field, value) => {
    if (field.kind === 'number') {
      const whole = field.step === undefined
      return (whole ? Number.isInteger(value) : Number.isFinite(value)) && value >= field.min && value <= field.max
        ? null
        : `${field.label} is a ${whole ? 'whole ' : ''}number from ${field.min} to ${field.max}.`
    }
    if (field.kind === 'choice') {
      return field.options.some(([option]) => option === value) ? null : `${field.label} is not one of its choices.`
    }
    return typeof value === 'boolean' ? null : `${field.label} is on or off.`
  }

  // Penpa+ keeps these fields across a new board, since it is the same document; a puzzle of its own starts without the last one's.
  function resetPuzzleFields () {
    for (const id of Object.values(SHARE_FIELDS)) {
      document.getElementById(id).value = ''
    }
    answerCheckBoxes().forEach((box) => { box.checked = false })
  }

  // The Setter page's background image, by the Bridge's names, with the box of Penpa+'s Edit Background dialog each is written to.
  const BACKGROUND_NUMBERS = {
    x: { label: 'From the left', min: -Infinity, max: Infinity, blank: false },
    y: { label: 'From the top', min: -Infinity, max: Infinity, blank: false },
    width: { label: 'Width', min: 1, max: Infinity, blank: true },
    height: { label: 'Height', min: 1, max: Infinity, blank: true },
    opacity: { label: 'Opacity', min: 0, max: 100, blank: false },
    threshold: { label: 'White above', min: 0, max: 255, blank: false }
  }
  const BACKGROUND_TOGGLES = { foreground: 'foreground', maskWhite: 'mask_white' }
  // What Penpa+'s dialog shows before an image is set: its boxes' own values, with both checkboxes clear.
  const NO_BACKGROUND = { url: '', x: 0, y: 0, width: null, height: null, opacity: 100, threshold: 240, foreground: false, maskWhite: false }
  const HOW_TO_COPY_ADDRESS = "On the host's page, right-click the picture and choose Copy image address, or use the host's direct link (it ends in .jpg, .png and so on)."
  const IMAGE_NOT_LOADED = `The image could not be loaded. The address is often a web page and not the picture itself. ${HOW_TO_COPY_ADDRESS} If it is the picture's own address, the site that holds the image must also let other pages use it.`
  const IMAGE_ADDRESS_IS_PAGE = `The image could not be loaded: that address is the host's web page, not the picture. ${HOW_TO_COPY_ADDRESS}`
  // A viewer page of a common image host: its picture lives on the host's `i.` address, which is not matched here.
  const IMAGE_VIEWER_HOSTS = /^(ibb\.co|imgur\.com|postimg\.cc)$/i
  const IMAGE_EXTENSION = /\.(jpe?g|png|gif|webp|avif|bmp|svg)$/i

  function imageNotLoadedMessage (url) {
    let address
    try {
      address = new URL(url)
    } catch (err) {
      return IMAGE_NOT_LOADED
    }
    const isViewerPage = IMAGE_VIEWER_HOSTS.test(address.hostname.replace(/^www\./i, '')) && !IMAGE_EXTENSION.test(address.pathname)
    return isViewerPage ? IMAGE_ADDRESS_IS_PAGE : IMAGE_NOT_LOADED
  }

  function backgroundRefusal (values) {
    for (const [key, { label, min, max, blank }] of Object.entries(BACKGROUND_NUMBERS)) {
      const value = values[key]
      if (!(blank && value === null) && !(Number.isInteger(value) && value >= min && value <= max)) {
        const range = Number.isFinite(max) ? ` from ${min} to ${max}` : Number.isFinite(min) ? ` of ${min} or more` : ''
        return `${label} is a whole number${range}${blank ? ', or blank' : ''}.`
      }
    }
    return null
  }

  const isImageReady = (image) => Boolean(image?.complete && image.naturalWidth > 0)

  // The Setter page's Transform: what Penpa+'s Transform dialog (`#rotation`, general.js `rotation`) does, by the name the Bridge gives each button. `run` is what
  // main.js's click handler of that button calls; a turn refits the board to the window after it. `inverse` is the action that puts a turn or a flip back.
  // `rotate_reset` and `rotate_center` only move and fit the board, so they have none and are not undone.
  const TRANSFORMS = {
    rotateLeft: { label: 'Rotate left', inverse: 'rotateRight', run: () => { pu.rotate_left(); pu.rotate_size() } },
    rotateRight: { label: 'Rotate right', inverse: 'rotateLeft', run: () => { pu.rotate_right(); pu.rotate_size() } },
    flipHorizontal: { label: 'Flip left and right', inverse: 'flipHorizontal', run: () => pu.rotate_LR() },
    flipVertical: { label: 'Flip top and bottom', inverse: 'flipVertical', run: () => pu.rotate_UD() },
    center: { label: 'Move board to the middle', run: () => pu.rotate_center() },
    fit: { label: 'Fit window to board', run: () => pu.rotate_size() },
    reset: { label: 'Reset the board\'s place and size', run: () => pu.rotate_reset() }
  }
  // The turns and flips made on this page and not yet undone, newest last. They are not in Penpa+'s undo, which never records them.
  const transformsDone = []

  // Saved puzzles hears only the changes PuzzleCalls reports as edits (saved_puzzles.js), and a turn or a flip is none, so it is told to keep the puzzle.
  function turnOrFlip (action) {
    boardCanvas()
    TRANSFORMS[action].run()
    SavedPuzzles.keep()
  }

  const engine = {
    ready,

    // False when the page opened with no link: `ready` then never settles and no puzzle is loaded.
    hasPuzzle: hasPuzzleData(),

    // True on edit.html, the Setter page: no clock, no solved state, no saved progress, and both layers drawable.
    isSetterPage: Boolean(setterPage),

    // The Setter page's Saved puzzles (saved_puzzles.js): `list()` is `{ id, title, changed }` newest first, `open(id)` reloads the page on one,
    // `remove(id)` deletes one, `thumbnail(id)` resolves its thumbnail or null, `onChange(fn)` and `onNotice(fn)` hear a changed list and a message to show. Null on the solve page.
    // Read when asked, since saved_puzzles.js loads after this file.
    get savedPuzzles () { return setterPage ? SavedPuzzles : null },
    // The Paste page's Unsolved puzzles (progress_autosave.js): `list()` resolves `{ hash, data, title, author, changed }` newest first, `thumbnail(hash)` resolves
    // its thumbnail or null, `remove(hash)` resolves the function that puts the entry back. Null on the Setter page, which keeps no solve progress.
    get unsolvedPuzzles () { return setterPage ? null : UnsolvedPuzzles },

    // The layer drawings land in and undo undoes: 'problem' (`pu.pu_q`, what the solver is given) or 'solution' (`pu.pu_a`, the
    // answer). Only the Setter page switches it; on the solve page it is always 'solution', as Penpa+'s solve mode sets.
    // MVP gap: reads `pu.mode.qa`.
    getLayer () {
      boardCanvas()
      return pu.mode.qa === 'pu_q' ? 'problem' : 'solution'
    },

    // MVP gap: calls Penpa+'s `pu.mode_qa` and colours the board's frame as its F2 and F3 keys do.
    setLayer (layer) {
      boardCanvas()
      requireSetterPage('setLayer')
      if (!Object.hasOwn(LAYER_QA, layer)) {
        throw new RangeError(`engine.setLayer: the layer is 'problem' or 'solution', got ${String(layer)}`)
      }
      pu.mode_qa(LAYER_QA[layer])
      // The border colour F2 and F3 give each layer (main.js checkFunctionKeys).
      document.getElementById('dvique').style.borderColor = layer === 'problem' ? Color.BLACK_LIGHT : Color.GREEN_LIGHT
    },

    // The Setter page's Share fields, as values: `genres` are tags from `listGenres()`, and `message` is what a solver who finishes is told.
    // MVP gap: read from the fields where load() puts them.
    getShareInfo () {
      boardCanvas()
      requireSetterPage('getShareInfo')
      return { ...engine.getInfo(), source: shareField('source'), genres: [...pu.user_tags], message: shareField('message') }
    },

    // Writes the fields `values` names (the keys of `getShareInfo()`'s result), leaving the others, and keeps the puzzle in Saved puzzles.
    // MVP gap: writes the fields where load() puts them, and the genre through Penpa+'s `set_genre_tags`.
    setShareInfo (values) {
      boardCanvas()
      requireSetterPage('setShareInfo')
      for (const [key, value] of Object.entries(values)) {
        if (key === 'genres') {
          set_genre_tags(value)
        } else if (Object.hasOwn(SHARE_FIELDS, key)) {
          document.getElementById(SHARE_FIELDS[key]).value = value
        } else {
          throw new RangeError(`engine.setShareInfo: unknown field ${key}`)
        }
      }
      return SavedPuzzles.keep()
    },

    // The Setter page's Load: opens the puzzle a Penpa+ edit link or a puzz.link link holds, as a new Saved puzzles entry, and reloads the page on it.
    // Resolves `{ loaded: false, message }` and leaves the open puzzle for a link it cannot read.
    // MVP gap: decodes the link with Penpa+'s `decrypt_data` and imports puzz.link with its `import_puzzlink`, reading the message of its popup.
    async loadLink (text) {
      boardCanvas()
      requireSetterPage('loadLink')
      const refusal = await loadLinkOf(text.trim())
      return refusal === null ? { loaded: true } : { loaded: false, message: refusal }
    },

    notALinkMessage: NOT_A_LINK,

    isPuzzlink (text) {
      return PUZZLINK_URL.test(text)
    },

    // The Paste page's import (#648) of a link `isPuzzlink` accepted, trimmed: `{ data }`, the `#` data of its Penpa+ solve link (titled by genre and size,
    // Source the link, no answer check, the same for the same link), or `{ message }` with the page as it was.
    // MVP gap: imports with Penpa+'s `import_puzzlink`, reading the message of its popup, and writes the link with `pu.maketext_solve()`.
    importPuzzlink (link) {
      // The board is built at the display size, which is part of the link: a fixed one keeps the same link the same.
      const failure = withFields(UserSettings, { _displaysize: PUZZLINK_CELL_SIZE }, () => puzzlinkImportFailure(link))
      if (failure !== null) {
        // The Paste page has no board to keep.
        return { message: failure.replace(/\s*The board is unchanged\./, '') }
      }
      document.getElementById(SHARE_FIELDS.title).value = puzzlinkTitle(link)
      const solve = pu.maketext_solve()
      return { data: solve.slice(solve.indexOf('#')) }
    },

    // The grid types New grid offers, each `{ type, label, fields }`; see GRID_TYPES for a field.
    listGridTypes () {
      return Object.entries(GRID_TYPES).map(([type, { label, fields }]) => ({ type, label, fields: fields.map((field) => ({ ...field })) }))
    },

    // The Setter page's New grid: makes a grid of `type` the way Penpa+'s New grid dialog does, from `values` (the `key`s of that type's fields; one left out
    // takes the field's value), and opens it as a new Saved puzzles entry, so the open puzzle stays as its own, reloading the page on it.
    // Resolves `{ created: false, message }` and leaves the open puzzle for values it refuses.
    // MVP gap: writes the boxes of Penpa+'s New grid dialog and calls `create_newboard()`, then reloads on the link that makes.
    async newGrid (type, values = {}) {
      boardCanvas()
      requireSetterPage('newGrid')
      if (!Object.hasOwn(GRID_TYPES, type)) {
        throw new RangeError(`engine.newGrid: no grid type ${String(type)}`)
      }
      const { fields, refusal, write } = GRID_TYPES[type]
      const unknown = Object.keys(values).filter((key) => !fields.some((field) => field.key === key))
      if (unknown.length > 0) {
        throw new RangeError(`engine.newGrid: ${type} has no field ${unknown.join(', ')}`)
      }
      const given = Object.fromEntries(fields.map((field) => [field.key, Object.hasOwn(values, field.key) ? values[field.key] : field.value]))
      const message = fields.map((field) => fieldRefusal(field, given[field.key])).find((text) => text !== null) ?? refusal(given)
      if (message !== null) {
        return { created: false, message }
      }
      // Saved first, so the puzzle open now is kept as it is when the new one takes the page.
      await SavedPuzzles.whenWritten()
      UserSettings.gridtype = type
      write(given)
      resetPuzzleFields()
      const before = pu
      // A grid made here has Penpa+'s own cell size, which every link of it writes (#883); the reload refits the board to the window.
      withFields(UserSettings, { _displaysize: PENPA_NORMAL_CELL_SIZE }, () => create_newboard())
      if (pu === before) {
        throw new Error(`engine.newGrid: Penpa+ made no ${type} grid from ${JSON.stringify(given)}`)
      }
      pu.checkall_status()
      return await SavedPuzzles.openAsNew() ? { created: true } : { created: false, message: 'The grid was made, but could not be kept in Saved puzzles.' }
    },

    // The Setter page's Transform actions, each `{ action, label }` in Penpa+'s order.
    listTransforms () {
      return Object.entries(TRANSFORMS).map(([action, { label }]) => ({ action, label }))
    },

    // The Setter page's Transform: does `action` (a name `listTransforms` gives) as Penpa+'s Transform dialog's button does.
    // MVP gap: calls Penpa+'s `rotate_*` on `pu`, which turn the drawn points and the `theta` and `reflect` its links write.
    transform (action) {
      requireSetterPage('transform')
      if (!Object.hasOwn(TRANSFORMS, action)) {
        throw new RangeError(`engine.transform: no action ${String(action)}; the actions are ${Object.keys(TRANSFORMS).join(', ')}`)
      }
      if (TRANSFORMS[action].inverse === undefined) {
        boardCanvas()
        TRANSFORMS[action].run()
        return
      }
      turnOrFlip(action)
      transformsDone.push(action)
    },

    // Puts back the last turn or flip `transform` made on this page and not yet undone. Returns whether there was one.
    // MVP gap: calls Penpa+'s `rotate_*` on `pu`, as `transform` does.
    undoTransform () {
      requireSetterPage('undoTransform')
      if (transformsDone.length === 0) {
        return false
      }
      turnOrFlip(TRANSFORMS[transformsDone.pop()].inverse)
      return true
    },

    // The Setter page's background image: `{ url, x, y, width, height, opacity, threshold, foreground, maskWhite }`, `url` '' with none set and
    // `width` and `height` null for the image's own. Positions and sizes are in the cell size the image was set or its link written at, which the board scales to its own (#874). `maskWhite` clears each pixel above `threshold`.
    // MVP gap: reads `pu.bg_image_data`, which Penpa+'s links write.
    getBackground () {
      boardCanvas()
      requireSetterPage('getBackground')
      const data = pu.bg_image_data
      if (!data.url) {
        return { ...NO_BACKGROUND }
      }
      return {
        url: data.url,
        ...Object.fromEntries(Object.keys(BACKGROUND_NUMBERS).map((key) => [key, data[key] ?? NO_BACKGROUND[key]])),
        ...Object.fromEntries(Object.entries(BACKGROUND_TOGGLES).map(([key, penpa]) => [key, Boolean(data[penpa])]))
      }
    },

    // Sets the keys of `getBackground()`'s result that `values` names, leaving the others, and keeps the puzzle in Saved puzzles; `url` '' takes the
    // image away. Resolves `{ shown: true }` once the board is drawn with it, or `{ shown: false, message }`: for a refused number nothing changes,
    // and for an image that does not load the address stays in the puzzle, as Penpa+ keeps it.
    // MVP gap: writes the boxes of Penpa+'s Edit Background dialog and calls what their `change` events call.
    async setBackground (values) {
      boardCanvas()
      requireSetterPage('setBackground')
      const unknown = Object.keys(values).filter((key) => !Object.hasOwn(NO_BACKGROUND, key))
      if (unknown.length > 0) {
        throw new RangeError(`engine.setBackground: unknown field ${unknown.join(', ')}`)
      }
      const wanted = { ...engine.getBackground(), ...values }
      const message = backgroundRefusal(wanted)
      if (message !== null) {
        return { shown: false, message }
      }
      const sameImage = wanted.url === pu.bg_image_data.url && isImageReady(pu.bg_image)
      if (!sameImage) {
        // Penpa+ reads the image's pixels on every change and throws on one with none, so an image not loaded is let go first.
        if (pu.bg_image) {
          pu.bg_image.onload = null
          pu.bg_image = null
        }
        pu.bg_image_canvas = null
      }
      writeBoxes({
        bg_image_url: wanted.url,
        ...Object.fromEntries(Object.keys(BACKGROUND_NUMBERS).map((key) => [`bg_image_${key}`, wanted[key] ?? ''])),
        ...Object.fromEntries(Object.entries(BACKGROUND_TOGGLES).map(([key, penpa]) => [`bg_image_${penpa}`, wanted[key]]))
      })
      pu.update_bg_image_attrs()
      if (sameImage) {
        await SavedPuzzles.keep()
        return { shown: true }
      }
      pu.update_bg_image_url()
      // Takes the old image off the board while the new one loads.
      pu.redraw()
      const image = pu.bg_image
      const loaded = new Promise((resolve) => {
        image.addEventListener('load', () => resolve(true))
        image.addEventListener('error', () => resolve(false))
      })
      await SavedPuzzles.keep()
      return wanted.url === '' || await loaded ? { shown: true } : { shown: false, message: imageNotLoadedMessage(wanted.url) }
    },

    // Whether the Solution layer is drawn while the Problem layer is the one shown, which is Penpa+'s Visibility. A reload starts with it on.
    // MVP gap: reads and writes `UserSettings.show_solution`.
    getSolutionShown () {
      boardCanvas()
      requireSetterPage('getSolutionShown')
      return UserSettings.show_solution
    },

    setSolutionShown (shown) {
      boardCanvas()
      requireSetterPage('setSolutionShown')
      if (typeof shown !== 'boolean') {
        throw new TypeError(`engine.setSolutionShown: true or false, got ${String(shown)}`)
      }
      UserSettings.show_solution = shown
    },

    // The genre tags a puzzle can carry, as `{ group, tags }` in Penpa+'s order.
    // MVP gap: reads Penpa+'s `penpa_tags`.
    listGenres () {
      return penpa_tags.options_groups.map((group) => ({ group, tags: [...penpa_tags.options[group]] }))
    },

    // The five links the Setter page writes, in Penpa+'s format (so Penpa+'s own page opens each), as full addresses. The solve, contest
    // and replay links name `solve.html`, the page a solver is sent to. The solve link carries the answer check when one is set.
    // MVP gap: calls Penpa+'s `maketext*` on `pu`.
    getLinks () {
      boardCanvas()
      requireSetterPage('getLinks')
      const forSolvePage = (link) => link.replace(/edit\.html(?=#)/, 'solve.html')
      const answerCheckSet = !pu.checkall_status()
      return {
        edit: pu.maketext(),
        solve: forSolvePage(answerCheckSet ? pu.maketext_solve_solution() : pu.maketext_solve()),
        clone: pu.maketext_duplicate(),
        contest: forSolvePage(pu.maketext_compsolve()),
        replay: onUpstreamSite(pu.maketext_replay())
      }
    },

    // Penpa+'s replay link of the solve so far. It names upstream's site, since solve.html hides Penpa+'s replay player and the fork serves
    // no Penpa+ page of its own, with the mark the Redirect script leaves alone.
    // MVP gap: calls Penpa+'s `pu.maketext_replay()`, which writes its failure into the link instead of throwing.
    getReplayLink () {
      boardCanvas()
      const link = pu.maketext_replay()
      if (link.includes('&r=penpaerror')) {
        throw new Error('engine.getReplayLink: Penpa+ could not encode the replay')
      }
      return onUpstreamSite(link)
    },

    // Penpa+'s link of the solve so far, as its Clone button writes it in solve mode (the puzzle, the solver's entries and the history, `l=solvedup`),
    // from its `#`: the caller names the page.
    // MVP gap: calls Penpa+'s `pu.maketext_duplicate()`.
    getCloneLink () {
      boardCanvas()
      const link = pu.maketext_duplicate() + '&l=solvedup'
      // From the `#`: a stray query kept in the address (`?fbclid=`) would be read by upstream's page as the whole link.
      return link.slice(link.indexOf('#'))
    },

    // The Setter page's answer check, as Penpa+ keeps it: `ticked` is the id of each box of its answer check table that is ticked (`sol_*` for
    // One answer, `sol_or_*` for Several answers) and `several` is whether the check reads as Several answers, as Penpa+ decides it: no
    // One answer box ticked and one Several box ticked. Nothing ticked is no answer check, and then `several` is false.
    // MVP gap: reads the checkboxes of Penpa+'s `#answersetting` and `pu.checkall_status()`, which settles `pu.multisolution`.
    getAnswerCheck () {
      boardCanvas()
      requireSetterPage('getAnswerCheck')
      pu.checkall_status()
      return { several: pu.multisolution, ticked: answerCheckBoxes().filter((box) => box.checked).map((box) => box.id) }
    },

    // Ticks exactly the boxes named in `ticked` (ids as `getAnswerCheck()` gives them) and unticks the rest, as a link's load does, and keeps
    // the puzzle in Saved puzzles. An id Penpa+ has no box for is refused before anything changes.
    // MVP gap: writes the checkboxes of Penpa+'s `#answersetting`, then `pu.checkall_status()` to settle `pu.multisolution`.
    setAnswerCheck ({ ticked }) {
      boardCanvas()
      requireSetterPage('setAnswerCheck')
      const boxes = answerCheckBoxes()
      const unknown = ticked.filter((id) => !boxes.some((box) => box.id === id))
      if (unknown.length > 0) {
        throw new RangeError(`engine.setAnswerCheck: no such answer check box: ${unknown.join(', ')}`)
      }
      boxes.forEach((box) => { box.checked = ticked.includes(box.id) })
      pu.checkall_status()
      return SavedPuzzles.keep()
    },

    // The layers drawn on the Solution layer that an answer check can compare, as keys: shading `surface`, `number`, `line`, `edge`, `wall`,
    // and the symbols `square`, `circle`, `tri`, `arrow`, `math`, `battleship`, `tent`, `star`, `akari`, `mine`; in that order.
    // MVP gap: reads `pu.pu_a`, the variants of each symbol being the ones `make_solution` compares.
    getDrawnLayers () {
      boardCanvas()
      requireSetterPage('getDrawnLayers')
      const answer = pu.pu_a
      const filled = (entries) => Object.keys(entries ?? {}).length > 0
      const symbols = Object.values(answer.symbol ?? {})
      const hasSymbol = (shapes, variants) => symbols.some(([variant, shape]) => shapes.includes(shape) && variants.includes(variant))
      const drawn = {
        surface: filled(answer.surface),
        number: filled(answer.number),
        line: filled(answer.line),
        edge: filled(answer.lineE),
        wall: filled(answer.wall),
        ...Object.fromEntries(Object.entries(SYMBOL_LAYERS).map(([layer, [shapes, variants]]) => [layer, hasSymbol(shapes, variants)]))
      }
      return Object.keys(drawn).filter((layer) => drawn[layer])
    },

    // The page's theme, 'light' or 'dark': read without a puzzle open, which `getSettings` needs.
    getShownTheme () {
      return shownTheme()
    },

    // The theme chosen: 'light', 'dark', or 'system' for "Same as my system", which a page with no saved choice has.
    getThemeChoice () {
      return themeChoice()
    },

    // The state the UI draws from. Read it when `change` fires. `tool` is `getTool()`'s, `held` is true while a held Shift
    // or Ctrl lends a tool, `solved` while the board matches the author's answer, `cellSize` is the board's pixels
    // per cell, and `croppedCells` is how many cells deep the board's blank ring is cropped on each side. `historyLength` is how many entries the undo history holds: it grows with an entry, falls with an undo,
    // rises with a redo and is 0 after `restart()`. One undo can take back several entries (one move's group), so compare
    // two readings; never count undos with it.
    getState () {
      boardCanvas()
      // MVP gap: the solver's undo and redo stacks, where Penpa+ keeps them.
      const entries = pu[pu.mode.qa]
      return {
        tool: engine.getTool(),
        // MVP gap: Penpa+'s answer check keeps its verdict in `sol_flag`.
        solved: pu.sol_flag === 1,
        cellSize: UserSettings.displaysize,
        croppedCells,
        penpaDialogOpen: penpaDialogOpen(),
        held: isHeld(),
        canUndo: entries.command_undo.__a.length > 0,
        canRedo: entries.command_redo.__a.length > 0,
        historyLength: entries.command_undo.__a.length
      }
    },

    // Whether the link carries an answer that Penpa+ compares the board with, so that solving it is announced.
    hasAnswerCheck () {
      boardCanvas()
      // MVP gap: `solution` is what `check_solution` reads. An OR check skips an empty category, so one with none filled
      // can never be solved, though Penpa+'s title still says its answer checking is enabled.
      return pu.multisolution ? Array.from(pu.solution).some((category) => category.length > 0) : Boolean(pu.solution)
    },

    // `change` runs `handler()` at most once per frame after the state may have changed; `timer` runs it on every tick of
    // the clock and whenever it starts, pauses, resets or becomes solved. Read `getTimer()` then; `solved` runs
    // `handler({ title, message })` (the setter's words, as text) when the puzzle is solved and was not solved since it
    // was last restarted or its progress cleared: not for a puzzle that opened solved, nor a redo back into the solved state;
    // `systemTheme` runs `handler()` when the system changes `getShownTheme()`, with or without a puzzle open.
    on (event, handler) {
      if (!ENGINE_EVENTS.includes(event)) {
        throw new RangeError(`engine.on: no event "${String(event)}"; the events are ${ENGINE_EVENTS.join(', ')}`)
      }
      if (typeof handler !== 'function') {
        throw new TypeError('engine.on: handler must be a function')
      }
      if (event === 'systemTheme') {
        systemThemeHandlers.add(handler)
      } else if (event === 'solved') {
        solvedHandlers.add(handler)
      } else if (event === 'timer') {
        boardCanvas()
        if (!timerHandlers.size) {
          TIMER_EVENTS.forEach((name) => sw_timer.addEventListener(name, wakeTimerHandlers))
        }
        timerHandlers.add(handler)
      } else {
        changeHandlers.add(handler)
      }
    },

    // Ends a held Shift or Ctrl: the tool before the hold comes back, and the key's real key-up changes nothing. Nothing
    // happens when no hold is on.
    releaseHolds () {
      boardCanvas()
      endHolds()
    },

    // The tool each key lends while held in Sudoku, as `{ key: 'Shift' | 'Ctrl', tool }` with `tool` from `listTools()`: Shift
    // Corner, Ctrl Centre. A grid without that tool gets no row, as it gets no hold.
    holdTools () {
      return [['Shift', 'Shift'], ['Ctrl', 'Control']].map(([label, key]) => ({ key: label, tool: heldTool(key) })).filter((row) => row.tool)
    },

    undo () {
      boardCanvas()
      if (!engine.getState().canUndo) {
        return false
      }
      pu.undo()
      return true
    },

    // Undoes until the history holds `historyLength` entries or fewer, and returns the length it lands on. One undo takes back a
    // whole group of entries the caller cannot see, so a length inside a group lands below it; a length taken from `getState`
    // is always a group's edge, and lands exactly. Each step goes to the redo stack as a plain undo's does.
    undoTo (historyLength) {
      boardCanvas()
      while (engine.getState().historyLength > historyLength && engine.undo()) {
        // each undo shortens the history, so the loop ends
      }
      return engine.getState().historyLength
    },

    redo () {
      boardCanvas()
      if (!engine.getState().canRedo) {
        return false
      }
      pu.redo()
      return true
    },

    // Clears the solver's entries (never the givens), the selection and the undo history, then restarts the clock from
    // zero, running, and the puzzle is unsolved again. A paused board is uncovered.
    restart () {
      boardCanvas()
      pu.reset_board()
      pu.selection = []
      pu.redraw()
      unlatchSolved()
      sw_timer.reset()
      pressTimerButton('sw_start')
    },

    // The clock: whole and fractional `seconds` elapsed, and whether it is `paused`. `covered` is true while the solver's
    // own pause (the Pause button or F4) has Penpa+'s pause layer up; a solve also pauses the clock, with no layer.
    // `solved` is true from the puzzle's first solve (or its opening solved) until `restart()`: the clock then never runs.
    getTimer () {
      boardCanvas()
      return {
        seconds: sw_timer.getTotalTimeValues().secondTenths / 10,
        paused: sw_timer.isPaused(),
        solved: latched,
        // MVP gap: read from Penpa+'s pause layer, which its Pause and Start buttons show and hide.
        covered: coverShows()
      }
    },

    // Pauses the clock and covers Penpa+'s own board with its pause layer; nothing happens when the layer is already up or the
    // puzzle is solved (its clock is stopped for good).
    pauseTimer () {
      boardCanvas()
      if (!latched && !engine.getTimer().covered) {
        solverPausing = true
        try {
          pressTimerButton('sw_pause')
        } finally {
          solverPausing = false
        }
      }
    },

    // Resumes the clock and uncovers the board. A solved puzzle's clock stays stopped, so the timer handlers are woken here:
    // no `started` event does it.
    startTimer () {
      boardCanvas()
      pressTimerButton('sw_start')
      wakeTimerHandlers()
    },

    // Holds a fresh clock at zero, stopped and uncovered; the returned function lets it run. A clock that resumed a time
    // already spent, is solved or is paused by the solver is left alone.
    holdClock () {
      boardCanvas()
      if (clockResumed || latched || coverShows()) {
        return () => {}
      }
      // Penpa+ restarts the clock it paused for a hidden tab as the tab shows again.
      const stopAgain = () => sw_timer.stop()
      sw_timer.addEventListener('started', stopAgain)
      sw_timer.stop()
      return () => {
        sw_timer.removeEventListener('started', stopAgain)
        if (!coverShows()) {
          startClock()
          waitForShowIfHidden()
        }
      }
    },

    // A choice as `getThemeChoice` names it: it sets the page's theme and the board's, and is kept in the settings store for
    // the next visit.
    setTheme (choice) {
      if (!THEME_CHOICES.includes(choice)) {
        throw new RangeError(`engine.setTheme: theme must be one of ${THEME_CHOICES.join(', ')}, got ${String(choice)}`)
      }
      boardCanvas()
      settingsStore.set('theme', choice)
      applyTheme(shownTheme())
    },

    // The front door for keys. `handler(event)` runs for every keydown and keyup before Penpa+'s handlers and answers
    // 'ui' or 'browser' (Penpa+ never sees the event, and the bridge does not touch its default) or nothing (Penpa+ gets it).
    onKey (handler) {
      if (typeof handler !== 'function') {
        throw new TypeError('engine.onKey: handler must be a function')
      }
      if (gatedKeyTypes.size !== Object.keys(PENPA_KEY_HANDLERS).length) {
        throw new Error('engine.onKey: the gate missed main.js\'s key handlers, so it would do nothing')
      }
      if (keyHandler) {
        throw new Error('engine.onKey: a key handler is already set')
      }
      keyHandler = (e) => {
        const answer = handler(e)
        if (answer !== undefined && answer !== 'ui' && answer !== 'browser') {
          throw new RangeError(`engine.onKey: the handler answered ${String(answer)}; it must answer 'ui', 'browser' or nothing`)
        }
        return answer !== undefined
      }
    },

    // Every tool the link offers, in the order of Penpa+'s mode list. `labels` are the names Penpa+'s own menus give it,
    // `onOff` whether a Shape's digits switch its parts on and off, `drawsOnEdges` whether Penpa+'s Draw on Edges option changes where it draws,
    // `styles` its colours and line looks with a display name, the swatch colour (null where the style is no colour), the `key` that picks a Surface
    // or Multicolor colour (null elsewhere) and, for Number's text styles drawn as outline or on a disc, a `sample` of how Penpa+ paints the digit and its disc.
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

    // The directions Number mode writes in that the link's grid offers, in the order of Penpa+'s Orientation buttons: `R` is
    // the usual left to right, and the rest turn the text (`U` up, `UL` up and left, `DL` down and left, and so on).
    listOrientations () {
      const offered = penpa_modes[pu.gridtype].rot
      return [...document.querySelectorAll('#orientation_button input[name=orientation_button]')]
        .map((radio) => radio.value).filter((direction) => offered.includes(direction))
    },

    // The direction Number mode writes in, or null while the tool is not Number or the grid offers no direction. `R` is
    // what Penpa+'s `mode_set` falls back to while none has been picked.
    getOrientation () {
      const mode = pu.mode[pu.mode.qa].edit_mode
      return mode === 'number' && engine.listOrientations().length ? pu.mode[pu.mode.qa].number[2] || 'R' : null
    },

    // Sets the direction Number mode writes in, which only Number has: another tool, or a direction `listOrientations()`
    // does not list, throws and changes nothing.
    setOrientation (direction) {
      if (pu.mode[pu.mode.qa].edit_mode !== 'number') {
        throw new Error(`engine.setOrientation: the tool is ${pu.mode[pu.mode.qa].edit_mode}, not number`)
      }
      if (!engine.listOrientations().includes(direction)) {
        throw new RangeError(`engine.setOrientation: no direction ${JSON.stringify(direction)}; the grid offers ${engine.listOrientations().join(', ')}`)
      }
      pu.set_orientation(direction)
    },

    // Whether a tool's Mode card needs a colour control of its own (#866): its mode takes custom colours in this grid and none of its
    // styles is a colour swatch, which every Special tool, Shape and Cage style is.
    toolTakesColour (tool) {
      const entry = toolCatalog().find((t) => t.mode === tool.mode && t.submode === (tool.submode ?? null))
      return Boolean(entry) && penpa_modes[pu.gridtype].customcolor.includes(tool.mode) && entry.styles.every((s) => s.swatch === null)
    },

    // The colour the tool in use gives its next shape, as `#rrggbb`: the one picked for this tool or else its default, and never
    // another tool's. Null while custom colours are off, since the board then draws every shape in its own colour, and for a tool
    // that `toolTakesColour` leaves out or that has no default colour.
    getToolColour () {
      boardCanvas()
      const tool = engine.getTool()
      if (!UserSettings.custom_colors_on || !engine.toolTakesColour(tool)) {
        return null
      }
      const colour = pu.tool_colour()
      return colour ? tinycolor(colour).toHexString() : null
    },

    // Sets the colour the tool in use gives its next shape (`#rrggbb`), kept for that tool alone.
    setToolColour (colour) {
      if (engine.getToolColour() === null) {
        throw new Error('engine.setToolColour: the tool in use takes no colour of its own, or custom colours are off')
      }
      const parsed = tinycolor(colour)
      if (typeof colour !== 'string' || !parsed.isValid()) {
        throw new RangeError(`engine.setToolColour: ${JSON.stringify(colour)} is not a colour`)
      }
      // MVP gap: Penpa+ reads the colour a new shape gets from its colour picker, so the pick goes through it.
      $('#colorpicker_special').spectrum('set', parsed.toRgbString())
      pu.update_customcolor(parsed.toRgbString())
    },

    // The Setter page's Tab set choices, every mode Penpa+'s Tab settings list, in its order: `name` is what a link carries, `label`
    // what to show, `chosen` whether the open puzzle's links carry it.
    getTabChoices () {
      boardCanvas()
      requireSetterPage('getTabChoices')
      return PenpaText.modes.EN.map((name, i) => ({
        name, label: PenpaText.modes[UserSettings.app_language][i], chosen: UserSettings.tab_settings.includes(name)
      }))
    },

    // Makes `names` (`name`s of `getTabChoices()`) the Tab set the links carry, in Penpa+'s order, and keeps the puzzle in Saved puzzles.
    // An empty list is no Tab set. The setter's own tools stay as they are (`advancecontrol_off` above).
    // MVP gap: writes `UserSettings.tab_settings` and the options of Penpa+'s `#mode_choices`, which its cookie is saved from.
    setTabSet (names) {
      boardCanvas()
      requireSetterPage('setTabSet')
      const unknown = names.filter((name) => !PenpaText.modes.EN.includes(name))
      if (unknown.length > 0) {
        throw new RangeError(`engine.setTabSet: no such mode: ${unknown.join(', ')}`)
      }
      for (const option of document.getElementById('mode_choices').options) {
        option.selected = names.includes(option.value)
      }
      UserSettings.tab_settings = PenpaText.modes.EN.filter((name) => names.includes(name))
      return SavedPuzzles.keep()
    },

    // Removes the settings this browser saved, as Penpa+'s "Saved Settings: Clear cookies" does, plus the two this page saves in cookies
    // of its own. The open page keeps its values; the next load starts from the defaults.
    // MVP gap: `clearSettings` reports with Penpa+'s popup, which is left out here.
    clearSavedSettings () {
      boardCanvas()
      requireSetterPage('clearSavedSettings')
      withFields(window, { infoMsg: () => {} }, () => UserSettings.clearSettings())
      deleteCookie(SHORTCUTS_COOKIE)
      deleteCookie(OUTLINE_COOKIE)
    },

    // The link's Tab set, in the order the link gives it, as tools of `listTools()` without a style. Penpa+ names a mode
    // with no sub-mode of its own in the set (Shape, Special, Composite); it is the sub-mode Penpa+ remembers for the
    // mode, else the first listed. A name the link's grid does not offer is left out, and so is a repeat.
    tabSet () {
      const catalog = toolCatalog()
      const seen = new Set()
      return UserSettings.tab_settings.flatMap((name) => {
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

    // Every setting of the fixed list by name: a boolean, or the number Penpa+'s own control holds. `theme` is read here too,
    // but set with `setTheme`.
    getSettings () {
      boardCanvas()
      const listed = Object.fromEntries(Object.entries(SETTINGS).map(([name, allowed]) =>
        [name, allowed === BOOLEAN ? Boolean(UserSettings[name]) : UserSettings[name]]))
      return { ...listed, theme: UserSettings.color_theme === THEME_DARK ? 'dark' : 'light' }
    },

    // The settings of the fixed list the open puzzle uses: every one, less the genre ones its genre tags rule out.
    getPuzzleSettings () {
      boardCanvas()
      return Object.keys(SETTINGS).filter((name) => SETTING_GENRES[name]?.() ?? true)
    },

    // Changes one setting and saves it where Penpa+ saves it, but for draw_edges, which a link sets and nothing saves. An unknown name or a value the setting does not take throws and
    // changes nothing. conflict_detection 2 is "off for this puzzle": Penpa+ keeps it in memory only and turns it back on for
    // the next puzzle it loads, so the Bridge keeps it per puzzle.
    setSetting (name, value) {
      boardCanvas()
      if (!Object.hasOwn(SETTINGS, name)) {
        throw new RangeError(`engine.setSetting: no setting "${String(name)}"; the settings are ${Object.keys(SETTINGS).join(', ')}`)
      }
      const allowed = SETTINGS[name]
      if (allowed === BOOLEAN && typeof value !== 'boolean') {
        throw new TypeError(`engine.setSetting: ${name} takes true or false, got ${String(value)}`)
      }
      if (allowed !== BOOLEAN && !allowed.includes(value)) {
        throw new RangeError(`engine.setSetting: ${name} takes one of ${allowed.join(', ')}, got ${JSON.stringify(value)}`)
      }
      UserSettings[name] = value
      SETTING_SAVERS[name]?.(value)
      if (name === 'conflict_detection') {
        if (value === CONFLICT_OFF_THIS_PUZZLE) {
          localStorage.setItem(conflictOffKey(), CONFLICT_OFF_FLAG)
        } else {
          localStorage.removeItem(conflictOffKey())
        }
      }
      if (REDRAWN_SETTINGS.includes(name)) {
        pu.redraw()
      }
      // Most settings redraw nothing of Penpa+'s, and the UI draws from some of them.
      queueChange()
    },

    // Writes the open puzzle's progress to the store boot() reads it back from, and resolves true once the write
    // has finished, or false, writing nothing, when Penpa+ would not save it (`saveProgressNow`, progress_autosave.js).
    async saveProgress () {
      boardCanvas()
      return saveProgressNow()
    },

    // Removes this puzzle's saved progress, and stops Penpa+ saving it again until the page reloads, as Penpa+'s "Clear this
    // puzzle" does. A puzzle with no link data was never saved, so there is nothing to clear.
    // MVP gap: PenpaProgress.clearPuzzle does not wait for localforage's removal, so this waits for it itself.
    async clearSavedProgress () {
      boardCanvas()
      if (!pu.url) {
        return
      }
      UserSettings.save_current_puzzle = false
      localStorage.removeItem(solvedKey())
      const hash = PenpaProgress.getHash(pu.url)
      await SolveProgress.remove(hash)
      await UnsolvedPuzzles.forget(hash)
      await PenpaProgress.clearPuzzle(hash)
      if (await PenpaProgress.canSaveProgress()) {
        await localforage.removeItem(hash)
      }
    },

    // Applies a tool. A sub-mode or style left out stays as Penpa+ remembers it for the mode; one given must be in
    // `listTools()` (`submode: null` for a mode with none), or the call throws and changes nothing. A held Shift or Ctrl
    // ends first, and a style only picks the colour: it never colours a cell (`colourSelection` does).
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
      // A polygon stays open between clicks, so `drawing` outlives the click that set it and the new tool would read it (#492).
      // Ending it is what Penpa+'s closing click does: the vertex that follows the pointer goes, then `drawing`.
      const now = pu.mode[pu.mode.qa]
      if (pu.drawing && (now.edit_mode !== mode || rememberedSubmode(now[mode]?.[0]) !== submode)) {
        if (now.edit_mode === 'special' && now.special[0] === 'polygon') {
          pu[pu.mode.qa].polygon.slice(-1)[0]?.pop()
        }
        pu.drawing = false
        pu.last = -1
      }
      if (pu.mode[pu.mode.qa].edit_mode !== mode) {
        pu.mode_set(mode)
      }
      if (submode !== null) {
        if (mode === 'symbol') {
          pu.subsymbolmode(submode)
        } else if (mode === 'combi') {
          pu.subcombimode(submode)
        } else {
          pu.submode_check(`sub_${mode}${submode}`)
        }
      }
      if (typeof style === 'number') {
        const box = styleBoxOf(mode, submode)
        pu.stylemode_check(`st_${box}${style}`)
      }
    },

    // Multicolor's swatch press: adds colour `style` to the selected cells, or takes it off when they all have it, and
    // makes it the colour in use. Throws when the tool is not Multicolor or the style is not one of its colours. While
    // the solver's pause covers the board it changes nothing and returns false; otherwise it returns true.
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
      pu.stylemode_check(`st_surface${style}`)
      pu.key_number(String(style))
      return true
    },

    // Moves the board into `container`, fixes click hit-testing and hides Penpa+'s own chrome.
    mount (container) {
      if (!(container instanceof HTMLElement)) {
        throw new TypeError('engine.mount: container must be an element')
      }
      const canvas = boardCanvas()
      container.appendChild(document.getElementById('dvique'))
      canvas.addEventListener('pointerdown', (event) => {
        // Penpa+ ignores the middle button, so it is no press.
        if (event.button !== 1 && lastPress) {
          lastPress = null
          queueChange()
        }
      })
      fixPointerOffset(canvas)
      document.body.classList.add('engine-mounted')
    },

    // Marks `node` as the UI's: what changes in it no longer wakes the `change` event, so the UI can redraw there on `change`.
    ignoreChangesIn (node) {
      if (!(node instanceof Node)) {
        throw new TypeError('engine.ignoreChangesIn: node must be a DOM node')
      }
      uiNodes.add(node)
    },

    // Gives each of Penpa+'s own parts of the page `data-part` with its id as the name, so an outside reader keeps the name when
    // the id changes (GLOSSARY.md, Public names). A part this page lacks is skipped; live/public-names.live.mjs counts them.
    namePublicParts () {
      PUBLIC_PART_IDS.forEach((id) => document.getElementById(id)?.setAttribute('data-part', id))
    },

    CELL_SIZE_RANGE,

    // Surface's colours as [style, name], in the order of its palette: the values `secondcolor` takes, with their names.
    SURFACE_COLOURS,

    setCellSize (px) {
      if (!Number.isInteger(px) || px < CELL_SIZE_RANGE.min || px > CELL_SIZE_RANGE.max) {
        throw new RangeError(`engine.setCellSize: px must be a whole number from ${CELL_SIZE_RANGE.min} to ${CELL_SIZE_RANGE.max}, got ${String(px)}`)
      }
      boardCanvas()
      if (px <= PENPA_CELL_SIZE_MAX) {
        UserSettings.displaysize = px
      } else {
        // MVP gap: the setter clamps with a message, so a larger size is stored in its `_displaysize` and the grid redrawn as
        // the setter does. The setter's other step, copying the size into the hidden `nb_size3` inputs, is skipped.
        UserSettings._displaysize = px
        redraw_grid()
      }
      cropBlankRing()
    },

    // Turns the cropping of a blank ring on or off (on at first) and applies it now. The crop is made again after every redraw.
    setCropWanted (wanted) {
      boardCanvas()
      isCropWanted = Boolean(wanted) && !setterPage
      cropBlankRing()
    },

    // Whether a point lies in a cropped ring cell, or in the half-cell the crop leaves visible of one: a click there is the board's
    // white margin, which Penpa+'s nearest-point search would otherwise send to the hidden cell. The canvas is drawn 1 CSS px per canvas px.
    isPointCropped (id) {
      if (!croppedPx) {
        return false
      }
      const reach = croppedPx + cellWidth() / 2 - FRAME_LINE_SLACK_PX
      const { x, y } = pu.point[id]
      const { width, height } = boardCanvas().getBoundingClientRect()
      return x < reach || y < reach || x > width - reach || y > height - reach
    },

    // The cursor's cell: its number as `cell`, and where it lies on the page as `{ left, top, right, bottom }` in viewport px.
    // Null when the cursor is not on a cell: it is on an edge or a corner, or names no point (a board with no cells).
    // MVP gap: the cursor is `pu.cursol`, a point id, and the canvas is drawn 1 CSS px per canvas px (see fixPointerOffset).
    getFocusRect () {
      const canvas = boardCanvas()
      const cell = pu.point[pu.cursol]
      if (!cell || cell.type !== 0) {
        return null
      }
      const box = cellBox(pu.cursol)
      const origin = canvas.getBoundingClientRect()
      return {
        cell: pu.cursol,
        left: origin.left + box.left,
        top: origin.top + box.top,
        right: origin.left + box.right,
        bottom: origin.top + box.bottom
      }
    },

    // Whether the grid's cells are squares in rows and columns (square, sudoku and kakuro grids): only there does Penpa+
    // draw an Alt-drag rectangle or offer Sudoku's corner marks.
    hasSquareCells () {
      boardCanvas()
      return pu.grid_is_square()
    },

    // Where the rows and columns of a square-cell grid lie, in viewport px: the x of each column's centre, left to right, and
    // the y of each row's, top to bottom. The outside-clue margins are not rows or columns, and a cell taken out of the grid
    // leaves its row and column in place. With `framedOnly`, only the rows and columns inside the thick frame: the cells a
    // puzzle keeps outside it for its clues are left out, and the whole canvas's axes come back when no thick frame is drawn.
    // The rows and columns of a blank ring that `cropBlankRing` has hidden are left out.
    // Null for any other grid type (`getGridArea` serves those).
    // MVP gap: the grid's cells are `pu.point` ids `row * pu.nx0 + column`, the grid proper being inside PENPA_MARGIN_CELLS and
    // `pu.space` on each side, as `reset_frame` lays it out. `pu.centerlist` is read only for a cell beyond that range, which Box
    // mode put back into the blank space and the saved list keeps (#702): the range grows to hold it. Box mode reorders and thins
    // the list inside the range, so a cell there is not read, and a taken-out cell leaves its row and column. The thick frame is
    // the `pu.frame` edges of value 2 that `draw_frameBold` draws, read as the box round their end points.
    getGridAxes ({ framedOnly = false } = {}) {
      const origin = boardCanvas().getBoundingClientRect()
      if (!pu.grid_is_square()) {
        return null
      }
      const [top, bottom, left, right] = pu.space
      const placed = pu.centerlist.map((id) => ({ row: Math.floor(id / pu.nx0), column: id % pu.nx0 }))
      const firstRow = Math.min(PENPA_MARGIN_CELLS + top, ...placed.map((c) => c.row))
      const firstColumn = Math.min(PENPA_MARGIN_CELLS + left, ...placed.map((c) => c.column))
      const span = (count, at) => Array.from({ length: count }, (_, k) => at(k))
      const frame = framedOnly ? thickFrameBox() : null
      const inside = (v, from, to) => !frame || (v > from && v < to)
      const columnCount = Math.max(pu.nx0 - PENPA_MARGIN_CELLS - right, ...placed.map((c) => c.column + 1)) - firstColumn
      const rowCount = Math.max(pu.ny0 - PENPA_MARGIN_CELLS - bottom, ...placed.map((c) => c.row + 1)) - firstRow
      const kept = (list, count) => list.slice(croppedCells, count - croppedCells)
      return {
        columns: kept(span(columnCount, (k) => pu.point[firstRow * pu.nx0 + firstColumn + k].x), columnCount)
          .filter((x) => inside(x, frame?.left, frame?.right)).map((x) => origin.left + x),
        rows: kept(span(rowCount, (k) => pu.point[(firstRow + k) * pu.nx0 + firstColumn].y), rowCount)
          .filter((y) => inside(y, frame?.top, frame?.bottom)).map((y) => origin.top + y)
      }
    },

    // Where the rows and columns the board marks lie, in viewport px, as `getGridAxes` gives them, each once: those the selection
    // touches in a tool that selects cells, else those of the cell, or the cells round the edge or corner, the last press snapped to.
    // `cells` are the marked cells themselves, each once, as the viewport px of its column and of its row.
    // Null for a grid that is not square.
    getMarkedAxes () {
      const canvas = boardCanvas()
      if (!pu.grid_is_square()) {
        return null
      }
      const origin = canvas.getBoundingClientRect()
      const ids = isSelectingTool() ? pu.selection : lastPress?.puzzle === pu ? [lastPress.id] : []
      const cells = ids.flatMap(cellsTouching)
      const marked = (at, from) => [...new Set(cells.map(([column, row]) => at(pu.point[row * pu.nx0 + column])))].sort((a, b) => a - b).map((v) => from + v)
      const own = [...new Map(cells.map(([column, row]) => [`${column},${row}`, { column: origin.left + pu.point[row * pu.nx0 + column].x, row: origin.top + pu.point[row * pu.nx0 + column].y }])).values()]
      return { columns: marked((p) => p.x, origin.left), rows: marked((p) => p.y, origin.top), cells: own }
    },

    // The grid's bounding box in viewport px, from the boxes of its cells, and the width of one cell in the same px: the area a
    // reference band grid covers on a grid that is not square. Outside-clue margins and the canvas's own margin are not in it.
    // A cell's width is the side of a square of the mean cell's area, since `pu.size` is the width of a cell on some grid types only.
    // MVP gap: it reads `pu.centerlist`, so a cell Box mode has taken out of the list at the grid's edge shrinks the box.
    getGridArea () {
      const origin = boardCanvas().getBoundingClientRect()
      const boxes = pu.centerlist.map(cellBox)
      const cellArea = (id) => {
        const corners = pu.point[id].surround.map((s) => pu.point[s])
        const twiceArea = corners.reduce((sum, p, i) => { const q = corners[(i + 1) % corners.length]; return sum + p.x * q.y - q.x * p.y }, 0)
        return Math.abs(twiceArea) / 2
      }
      const meanArea = pu.centerlist.reduce((sum, id) => sum + cellArea(id), 0) / pu.centerlist.length
      return {
        left: origin.left + Math.min(...boxes.map((b) => b.left)),
        top: origin.top + Math.min(...boxes.map((b) => b.top)),
        right: origin.left + Math.max(...boxes.map((b) => b.right)),
        bottom: origin.top + Math.max(...boxes.map((b) => b.bottom)),
        cellWidth: Math.sqrt(meanArea)
      }
    },

    // The y of each row of a grid built of horizontal rows of cells, in viewport px, top to bottom: the cells whose centres share
    // one y (within ROW_TOLERANCE_PX) are one row, a cell's y being the middle of its box: an up and a down triangle of one row differ in their
    // centroids, not in their boxes. Null for a grid type not in ROW_NUMBERED_GRIDS, whose cells do not line up in rows
    // (`getGridArea` serves those), and for a square-cell grid, which `getGridAxes` serves.
    // MVP gap: it reads `pu.centerlist`, so a row whose every cell Box mode has taken out of the list is missing.
    getGridRows () {
      const origin = boardCanvas().getBoundingClientRect()
      if (!ROW_NUMBERED_GRIDS.includes(pu.gridtype)) {
        return null
      }
      const ys = pu.centerlist.map((id) => { const box = cellBox(id); return (box.top + box.bottom) / 2 }).sort((a, b) => a - b)
      const rows = []
      ys.forEach((y) => {
        if (rows.length === 0 || y - rows[rows.length - 1] > ROW_TOLERANCE_PX) {
          rows.push(y)
        }
      })
      return rows.map((y) => origin.top + y)
    },

    fitBoard (w, h) {
      requirePositiveNumber('fitBoard', 'w', w)
      requirePositiveNumber('fitBoard', 'h', h)
      const canvas = boardCanvas()
      const fits = () => {
        const r = visibleBoardSize(canvas)
        return r.width <= w + FIT_TOLERANCE_PX && r.height <= h + FIT_TOLERANCE_PX
      }
      cropBlankRing()
      const drawn = visibleBoardSize(canvas)
      if (!drawn.width || !drawn.height) {
        throw new Error('engine.fitBoard: the board is not drawn')
      }
      // The canvas holds fixed margins besides the cells, so this estimate runs a little small; the loops settle it.
      const perCell = UserSettings.displaysize
      let px = Math.floor(Math.min(w / (drawn.width / perCell), h / (drawn.height / perCell)))
      px = Math.min(CELL_SIZE_RANGE.max, Math.max(CELL_SIZE_RANGE.min, px))
      engine.setCellSize(px)
      while (px > CELL_SIZE_RANGE.min && !fits()) {
        engine.setCellSize(--px)
      }
      while (px < CELL_SIZE_RANGE.max) {
        engine.setCellSize(px + 1)
        if (!fits()) {
          engine.setCellSize(px)
          break
        }
        px++
      }
      return px
    },

    // The board's size, blank rows and columns included, and what `changeSize` allows on each side: `add` and `remove` are
    // null when allowed, else why not. `unavailable` says why no side can change (the grid is not square), else is null;
    // `columns` and `rows` are null then.
    getSizeChanges () {
      boardCanvas()
      const unavailable = pu.grid_is_square() ? null : NOT_SQUARE
      const sides = {}
      Object.keys(SIZE_SIDES).forEach((side) => {
        sides[side] = { add: unavailable ?? sizeChangeRefusal(side, 1), remove: unavailable ?? sizeChangeRefusal(side, -1) }
      })
      const drawn = unavailable ? null : drawnLines()
      return { unavailable, columns: drawn ? drawn.xs.length : null, rows: drawn ? drawn.ys.length : null, sides }
    },

    changeSize (side, change) {
      if (!Object.hasOwn(SIZE_SIDES, side)) {
        throw new RangeError(`engine.changeSize: no side ${JSON.stringify(side)}; the sides are ${Object.keys(SIZE_SIDES).join(', ')}`)
      }
      if (change !== 1 && change !== -1) {
        throw new RangeError(`engine.changeSize: change must be 1 or -1, got ${String(change)}`)
      }
      boardCanvas()
      const reason = pu.grid_is_square() ? sizeChangeRefusal(side, change) : NOT_SQUARE
      if (reason) {
        throw new Error(`engine.changeSize: ${reason}`)
      }
      // MVP gap: Penpa+'s Change Size buttons call `resize_top` and its siblings; 'white' makes the row blank board outside
      // the grid (`pu.space`), and a removal takes only such a row.
      const before = engine.getOriginalPuzzleId()
      pu[penpaSideOf(side).resize](change, 'white')
      rememberOriginalPuzzleId(before)
    },

    // A key for the open puzzle that the solver's progress never changes, so a history copy of its link (which carries the
    // progress) has the same key. Two puzzles that differ only in the grid lines the setter erased share one key.
    // MVP gap: an MD5 of the grid and the givens, read where Penpa+ keeps them. The undo logs are left out, and so are
    // the erased grid lines, since Penpa+ keeps the solver's erasures among the givens.
    getPuzzleId () {
      boardCanvas()
      // eslint-disable-next-line camelcase -- Penpa+'s own key names
      const { command_undo, command_redo, command_replay, deletelineE, ...givens } = pu.pu_q
      return md5(JSON.stringify([pu.gridtype, pu.nx, pu.ny, pu.space, givens]))
    },

    // The id the puzzle had before any `changeSize`: this browser keys everything it keeps per puzzle on it. Only this
    // browser knows it, so a link opened elsewhere after a resize has the new id.
    getOriginalPuzzleId () {
      const id = engine.getPuzzleId()
      return readOriginalIds()[id] ?? id
    },

    // The puzzle's text as the link carries it: Title, Author and Rules, plain text.
    // MVP gap: read from the Share form's fields, where load() puts them.
    getInfo () {
      boardCanvas()
      return { title: shareField('title'), author: shareField('author'), rules: shareField('rules') }
    }
  }

  window.engine = engine
})()
