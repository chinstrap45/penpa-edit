// The solve UI's only door to Penpa+'s engine: the global `engine`. docs/ui/ never names `pu`, `UserSettings` or a legacy
// element id; this file does. It must load after general.js and before main.js's onload runs boot().
/* global fingerOnBoard, tapOnBoard, PROGRESS_SAVE_FAILED, readStoredProgress, progressUnread, CELL_SIZE_MAX, pageClock, dropFailedLink, CONFLICT_ON, CONFLICT_OFF_THIS_PUZZLE,
   CONFLICT_OFF_ALL, C2S -- progress_autosave.js, class_p.js, settings.js, general.js and libs/canvas2svg.js define them */
(function () {
  'use strict'

  // UserSettings.displaysize clamps to 12-CELL_SIZE_MAX with a popup (settings.js). The solve page draws up to `max`; a size over
  // CELL_SIZE_MAX is written past the setter.
  const CELL_SIZE_RANGE = Object.freeze({ min: 12, max: 240 })

  // Penpa+'s square-cell grids keep this many unused cells (`pu.point` ids) round the board on each side.
  const PENPA_MARGIN_CELLS = 2
  // The grid types whose cells lie in horizontal rows, one number per row. Chris's list: any other type keeps map-style bands.
  const ROW_NUMBERED_GRIDS = Object.freeze(['hex', 'tri', 'pyramid', 'truncated_square'])
  const ROW_TOLERANCE_PX = 0.5
  // A canvas pixel fainter or lighter than this is the board's paper.
  const INK_ALPHA = 20
  const PAPER_LEVEL = 235

  const FIT_TOLERANCE_PX = 0.5
  // A ring's depth is measured in px; a fraction of a cell this small is rounding.
  const CROP_CELL_SLACK = 0.01
  // A point on the frame line sits exactly half a cell past a ring cell's centre; this keeps it clickable against rounding.
  const FRAME_LINE_SLACK_PX = 1

  function withFields (target, fields, fn) {
    const saved = Object.fromEntries(Object.keys(fields).map((name) => [name, target[name]]))
    Object.assign(target, fields)
    try {
      return fn()
    } finally {
      Object.assign(target, saved)
    }
  }

  // Surface's colours as [style, name], in the order of Penpa+'s palette; `secondcolor` takes the same values.
  const SURFACE_COLOURS = Object.freeze(TOOL_TABLE.styles.surface.map((pair) => Object.freeze([...pair])))

  // The Penpa+ settings the solve UI shows. The numbers listed are the values of Penpa+'s own controls.
  const BOOLEAN = 'boolean'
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

  // The settings only some genres use. A puzzle with no genre tag shows them all: a tag a setter left off must not hide a
  // setting the puzzle uses.
  const untagged = () => pu.user_tags.length === 0
  const isSudoku = () => untagged() || pu.gridtype === 'sudoku' || pu.user_tags.some((tag) => penpa_tags.options.Sudoku.includes(tag))
  const SETTING_GENRES = {
    sudoku_centre_size: isSudoku,
    sudoku_normal_size: isSudoku,
    starbattle_dots: () => untagged() || pu.user_tags.includes('starbattle')
  }

  // The page opens with the link's own Draw on Edges value, and a flip lasts for the visit. The saved progress text holds the
  // option and boot() loads it in place of the link, so boot() puts the link's value back after the load.
  // The lines of a link's puzzle data `p`, decoded as general.js's load() does.
  function linkLines (p) {
    let text = decrypt_data(p)
    for (let i = COMPRESS_SUB.length - 1; i >= 0; i--) {
      text = text.split(COMPRESS_SUB[i][1]).join(COMPRESS_SUB[i][0])
    }
    return text.split('\n')
  }
  // The lines of a link's `p`; null for a link that carries no puzzle text.
  const linkPuzzleLines = (p) => (p === undefined || p.startsWith('http') ? null : linkLines(p))
  // Field 19 of the link's header; a link without the field (older links) is off.
  const drawEdgesOfLink = () => {
    const p = window.penpaLink.param(location.search + location.hash, 'p')
    const field = linkPuzzleLines(p)?.[0].split(',')[19]
    return field === 'ON' || field === '1'
  }
  // Penpa+ keeps conflict_detection 2 (off for this puzzle) in memory and turns it back on for each puzzle it loads, so a flag per
  // puzzle is stored and boot() puts the setting back. The key's prefix must not change: flags saved before still read.
  const CONFLICT_OFF_FLAG = '1'
  const conflictOffKey = () => `chinstrap.conflict-off:${engine.getOriginalPuzzleId()}`

  // The setters of these keep the new value but leave the board as it was drawn, so the bridge redraws it.
  const REDRAWN_SETTINGS = ['sudoku_normal_size']

  // ---- Outline on text: Penpa+ strokes every board text before filling it, and its Outline on text setting only makes the
  // stroke white, at whatever width the last style left (often 1 px, whatever the font size). So the bridge scales the
  // width to the font while a text is drawn; small text (corner and centre marks, candidates) needs the wider outline.
  const FULL_SIZE_OUTLINE_WIDTH_PER_FONT_PX = 0.06
  const SMALL_TEXT_OUTLINE_WIDTH_PER_FONT_PX = 0.1
  const FULL_SIZE_FONT_PER_CELL = 0.55
  // Penpa+'s style 0 is hollow text: a black stroke round a transparent fill, which a white stroke would hide.
  const HOLLOW_TEXT_STYLE = 0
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

  // Round joins keep a thick stroke from growing spikes at a glyph's corners. Both are put back after text(): Penpa+'s other
  // drawing (arrows, lines) relies on the width and join it set last.
  const penpaText = CanvasRenderingContext2D.prototype.text
  CanvasRenderingContext2D.prototype.text = function () {
    if (!UserSettings.outline_text || outlineWidth === null) {
      return penpaText.apply(this, arguments)
    }
    return withFields(this, { lineWidth: outlineWidth, lineJoin: 'round' }, () => penpaText.apply(this, arguments))
  }

  // ---- Line widths: Penpa+'s `set_line_style` gives most styles a fixed pixel width, right at its normal 38 px a cell and
  // hair-thin on a zoomed board, so on the board's own context the width grows with the cell past that size (the bridge's
  // swatch reads draw at sizes of their own). The grid and the outer frame grow half as much, so a zoomed
  // board's solving marks stand out from them (Chris, 2026-11-18).
  const PENPA_NORMAL_CELL_SIZE = 38
  // The styles whose width set_line_style already takes from `pu.size`: 13 (bold dash) and 17 (a wall's bold dash).
  const CELL_SIZED_LINE_STYLES = new Set([13, 17])
  const FRAME_GROWTH_SHARE = 0.5
  const lineGrowth = () => Math.max(1, pu.size / PENPA_NORMAL_CELL_SIZE)
  const penpaSetLineStyle = window.set_line_style
  window.set_line_style = function (ctx, type) {
    penpaSetLineStyle.apply(this, arguments)
    if (ctx === pu.ctx && !CELL_SIZED_LINE_STYLES.has(type)) {
      ctx.lineWidth *= 1 + (lineGrowth() - 1) * (pu.drawing_frame ? FRAME_GROWTH_SHARE : 1)
    }
  }

  let pointScale = 1
  const pointGrowth = () => lineGrowth() * pointScale

  // Every `draw_lattice` draws its grid points at a fixed radius, so the radius grows here as a solving mark's width does.
  for (const Grid of [Puzzle_square, Puzzle_hex, Puzzle_tri, Puzzle_pyramid, Puzzle_truncated_square, Puzzle_penrose_P3]) {
    const penpaDrawLattice = Grid.prototype.draw_lattice
    Grid.prototype.draw_lattice = function () {
      const { ctx } = this
      const penpaArc = ctx.arc
      const arc = (x, y, radius, ...rest) => penpaArc.call(ctx, x, y, radius * pointGrowth(), ...rest)
      return withFields(ctx, { arc }, () => penpaDrawLattice.apply(this, arguments))
    }
  }

  // How far a square grid's point reaches from its corner; 2.1 is the radius class_square.js draws it at.
  const squarePointReach = () => pu.mode.grid[1] === '1' && pu.grid_is_square() ? 2.1 * pointGrowth() : 0

  function requirePositiveNumber (call, name, value) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
      throw new TypeError(`engine.${call}: ${name} must be a positive number, got ${String(value)}`)
    }
    return value
  }

  const isPuzzleOpen = () => typeof pu !== 'undefined' && Boolean(pu.canvas)

  const noPuzzle = () => new Error('engine: no puzzle is open')

  function boardCanvas () {
    if (!isPuzzleOpen()) {
      throw noPuzzle()
    }
    return pu.canvas
  }

  // The tools that keep cells in `pu.selection`. `number_multi_enabled` is Penpa+'s test for Number's multi-cell
  // sub-modes; its corner and side marks ("3" and "9") also set it (`mouse_numberS`); Cage fills it only while a drag draws, so is left out.
  function isSelectingTool () {
    const mode = pu.mode[pu.mode.qa].edit_mode
    const submode = pu.mode[pu.mode.qa][mode][0]
    return selectsManyCells() || (mode === 'number' && ['3', '9'].includes(submode))
  }

  // The tools whose press Penpa+ gives to `mouse_sudoku`.
  function selectsManyCells () {
    return ['sudoku', 'multicolor'].includes(pu.mode[pu.mode.qa].edit_mode) || pu.number_multi_enabled()
  }

  // The [column, row] (as `pu.point[...].index`) of every cell point `id` touches: itself for a cell or a mark in it, two for an
  // edge, four for a corner. Each kind of point is placed from its cell's bottom right, as class_square.js's `create_point` does.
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

  const unionOf = (boxes) => ({
    left: Math.min(...boxes.map((box) => box.left)),
    top: Math.min(...boxes.map((box) => box.top)),
    right: Math.max(...boxes.map((box) => box.right)),
    bottom: Math.max(...boxes.map((box) => box.bottom))
  })

  function cellBox (id) {
    const corners = pu.point[id].surround.map((s) => pu.point[s])
    const xs = corners.map((p) => p.x)
    const ys = corners.map((p) => p.y)
    return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) }
  }

  // Penpa+ hit-tests a click as `e.pageX - canvas.offsetLeft` (main.js), right only while the canvas's offsetParent is
  // the page, so these give the real page position. Penpa+ also assumes 1 CSS px = 1 canvas px, so the board is never scaled
  // by CSS; setCellSize resizes it.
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

  // All are defined before the first frame by the script live/build-solve.mjs puts in solve.html's head.
  // `setterPage` is edit.html's: it keeps an edit link in Edit mode, with the solver's clock, solved state, saved progress and crop off.
  const { THEME_CHOICES, systemDark, themeChoice, shownTheme, hasPuzzleData, setterPage } = window.solvePage
  const THEMES = { light: THEME_LIGHT, dark: THEME_DARK }

  // Penpa+'s theme setter redraws the board; the choice itself is the store's `theme`.
  function applyTheme (theme) {
    UserSettings.color_theme = THEMES[theme]
  }

  function onUpstreamSite (link) {
    return window.penpaLink.upstreamAddress(link.slice(link.search(/[?#]/)))
  }

  // main.js's onload uses the canvas boot() makes, so solve.html boots an edit link (Penpa+ opens it in Edit mode) and then hands it,
  // as it is, to the Setter page. `replace`, so Back does not loop.
  function openOnSetterPage () {
    if (!window.penpaLink.isEditLink(location.search + location.hash)) {
      throw new Error('engine: the link did not open in solve mode')
    }
    location.replace(`edit.html${location.search}${location.hash}`)
  }

  // boot() and Penpa+'s Load URL read the solve progress saved under a link's `p` on any page, which would open an
  // edit link as that solve, so the Setter page finds none. The solve page reads its own entry (SolveProgress,
  // progress_autosave.js) and falls back to Penpa+'s.
  // The history of the entry boot() is loading, or undefined when it loads no entry of ours.
  let storedHistory
  let openedOnProgress = false
  if (setterPage) {
    PenpaProgress.tryLoad = async function () {}
  } else {
    const penpaTryLoad = PenpaProgress.tryLoad
    const readProgress = async function (hash) {
      const own = await SolveProgress.read(hash)
      if (typeof own?.link === 'string') {
        storedHistory = own.history ?? null
        return own.link
      }
      if (own !== null) {
        console.warn('engine: the saved progress is damaged, so Penpa+\'s own is read:', own)
      }
      if (await PenpaProgress.canSaveProgress()) {
        return penpaTryLoad.call(this, hash)
      }
      // Penpa+'s own reads nothing where its write test was refused.
      return readStoredProgress(async () => (await localforage.getItem(hash)) || localStorage.getItem(hash))
    }
    PenpaProgress.tryLoad = async function (hash) {
      const kept = await readProgress.call(this, hash)
      // Penpa+ opens the link itself when what was kept is no link.
      openedOnProgress = Boolean(kept?.includes('&p='))
      return kept
    }
    // Penpa+'s close-time save also makes the browser-history copy, which is not progress and stays. Only saveProgressNow writes progress here.
    PenpaProgress.save = async function () {
      if (UserSettings.auto_save_history) {
        duplicate(true)
      }
    }
  }

  // Resolves when boot() has loaded the link's puzzle; rejects with boot()'s error or the error of what follows it here. Never
  // settles for an edit link on solve.html (the page leaves for edit.html) or a page with no link.
  const { promise: ready, resolve: resolveBoot, reject: rejectBoot } = Promise.withResolvers()
  window.aroundBoot = function (boot) {
    if (!hasPuzzleData()) {
      document.body.classList.add('engine-no-puzzle')
      // Penpa+'s own handlers (a click anywhere, saving on unload) need its blank board, so boot() makes it as usual
      // and the CSS keeps it hidden. Nothing here waits on it: `ready` never settles.
      return boot()
    }
    if (!setterPage) {
      holdClockWhenSolved()
    }
    // Before the link loads, so its own override wins; a link in Penpa+'s first format loads no saved settings.
    UserSettings.outline_text = settingsStore.get('outline_text') ?? true
    const shortcuts = settingsStore.get('shortcuts_enabled')
    if (shortcuts !== undefined) {
      UserSettings.shortcuts_enabled = shortcuts
    }
    // Before the link loads, so a dark page does not open light; after, since a link's own view setting can set dark.
    applyTheme(shownTheme())
    const booting = boot()
    // From here `ready` settles; solve.html's own check at `pageshow` reads this.
    window.solvePage.bootStarted = true
    booting.then(() => {
      if (!setterPage && pu.mmode !== 'solve') {
        return openOnSetterPage()
      }
      applyTheme(shownTheme())
      pu.link_draw_edges = drawEdgesOfLink()
      if (UserSettings.draw_edges !== pu.link_draw_edges) {
        UserSettings.draw_edges = pu.link_draw_edges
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
  // ---- The solved state. Penpa+'s solve pauses the clock, which Pause and Resume would restart, so once latched
  // `sw_timer.start` does nothing until `restart()`. The UI hears once (`solved`, the first solve only); a puzzle that opens
  // already solved (a reload) is latched at the end of boot, with no event.
  // Set while the clock waits for a hidden page to be shown.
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
  const coverShows = () => pu.is_covered()
  let bootDone = false
  let solvedWhileBooting = false
  const solvedHandlers = new Set()

  // Kept per puzzle, so a reload of a board that was solved and then undone still opens with the clock stopped.
  const solvedKey = () => solvedMarkKey(engine.getOriginalPuzzleId())

  function latchSolved () {
    pageClock.solved = true
    localStorage.setItem(solvedKey(), '1')
    wakeTimerHandlers()
  }

  function unlatchSolved () {
    pageClock.solved = false
    localStorage.removeItem(solvedKey())
    wakeTimerHandlers()
  }

  // The UI hears of a solve 20 ms later, as it did from Penpa+'s popup: a dialog opened at once would be open over the board
  // for the rest of a replay, whose paused clock never reaches the timer.
  Puzzle.prototype.solved_notice = function (verdict) {
    if (bootDone) {
      const announce = !pageClock.solved
      latchSolved()
      if (announce) {
        const detail = { title: verdict.title, message: textOfHtml(verdict.message) }
        setTimeout(() => solvedHandlers.forEach((handler) => handler(detail)), 20)
      }
    } else {
      solvedWhileBooting = true
    }
  }

  const textOfHtml = (html) => (html ? new DOMParser().parseFromString(html, 'text/html').body.textContent.trim() : '')

  // A page that loads hidden gets no visibilitychange before it is first shown, so main.js's listener never pauses its clock:
  // the bridge pauses it at the end of boot and starts it on the first show.
  document.addEventListener('visibilitychange', () => {
    if (startOnShow && !document.hidden) {
      startOnShow = false
      if (!pageClock.solved && !coverShows()) {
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
      return pageClock.solved ? undefined : penpaStart.apply(this, arguments)
    }
  }

  // ---- Holds: in Sudoku mode Penpa+ lends Corner to a held Shift and Centre to a held Ctrl or Cmd, and gives the sub-mode
  // back on key-up. It keeps no record the bridge can read, and a key-up that never comes (the window lost focus) leaves its
  // counters stuck so the next hold does nothing. So the bridge keeps its own: each key it saw start a hold, with the tool before it.
  const HOLD_SUBMODES = { Shift: '2', Control: '3', Meta: '3' }
  const HOLD_KEYS = Object.keys(HOLD_SUBMODES)
  const holds = new Map()
  // Keys whose hold was ended early: their real key-up, and the auto-repeats of the key still down, never reach Penpa+.
  const releasedKeys = new Set()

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

  function endHolds () {
    for (const key of [...holds.keys()]) {
      holds.delete(key)
      releasedKeys.add(key)
      releaseSudokuHold(key)
    }
  }
  window.addEventListener('blur', endHolds)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      endHolds()
    }
  })

  // What the UI asks for a key before Penpa+'s handler (main.js onKeyDown, onKeyUp) gets it. Nothing stops propagation, so other
  // listeners (Web Awesome's) see every key.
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
    if (!HOLD_KEYS.includes(e.key)) {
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
  // main.js asks for one for keydown and one for keyup.
  const GATED_HANDLERS = 2
  let gatedHandlers = 0
  window.gateKeyHandler = (penpaListener) => {
    gatedHandlers++
    return gate(penpaListener)
  }
  const gate = (penpaListener) => function (e) {
    const caught = keyHandler !== null && keyHandler(e)
    if (endsHold(e)) {
      endHolds()
    } else if (!caught && !document.body.classList.contains('engine-no-puzzle')) {
      // With no puzzle there is no board for a key to act on, so the browser's own keys apply.
      return passToPenpa(penpaListener, this, e)
    }
  }

  // The PuzzleCalls hook (tool_calls.js) reports each call that redrew the board or changed the tool, replay included. It patches
  // the prototype, so a `pu` that load() replaces stays hooked.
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
  // `mouseevent` gets the point the tool snapped a press to. A press is marked while the tool selects no cells; every press clears
  // the mark first (the canvas's pointerdown comes before Penpa+'s mousedown), so one Penpa+ ignores, off every cell, leaves none.
  function markPress ({ name, args: [, , point], puzzle }) {
    if (name === 'mouseevent' && (puzzle.mouse_mode === 'down_left' || puzzle.mouse_mode === 'down_right') && !isSelectingTool()) {
      puzzle.last_press = point
      queueChange()
    }
  }
  PuzzleCalls.subscribe({
    before: markPress,
    after: (call) => { if (call.kinds.has('redraw') || call.kinds.has('tool')) queueChange() },
    replay: true
  })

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

  const PUBLIC_PART_IDS = ['timer', 'puzzleinfo', 'stop_watch', 'ruletext', 'puzzle-container', 'saveinfotitle', 'saveinforules']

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

  // ---- The tool catalog: what the link offers. A tool is a mode, a sub-mode and a style, each null where there is none.

  // The modes whose colour styles are pen strokes, so their swatch is the stroke colour of Penpa+'s `set_line_style`.
  const PEN_BOXES = new Set(['line', 'lineE', 'wall'])
  const COLOUR_STYLE_NAMES = new Set([...SURFACE_COLOURS.map(([, name]) => name), 'green', 'black', 'grey', 'red', 'blue', 'dark blue'])

  // The key that picks each Surface colour, which Penpa+'s `surfaceKeys` (main.js) deals out in a different order from the colours' own
  // numbers. Multicolor's keys pick the same colours.
  const SURFACE_KEY_OF_STYLE = { 1: '1', 8: '2', 3: '3', 4: '4', 2: '5', 5: '6', 6: '7', 7: '8', 9: '9', 10: '0', 11: '11', 12: '12' }

  function styleBoxOf (mode, submode) {
    const row = mode === 'combi' ? TOOL_TABLE.composites.find((c) => c.submode === submode) : TOOL_TABLE.modes[mode]
    return row?.styles ?? null
  }

  const SAMPLE_FONT_PX = 10

  // Reads the colour Penpa+'s own paint setter gives a style, on a scratch canvas.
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

  // Reads from a scratch canvas how Penpa+ paints a digit of a text style and the disc behind it, so the Mode card's
  // sample is the board's own drawing. The sample is a full-size digit, so its outline is read at that font size and scaled
  // down; `text()` strokes at `outlineWidth` when the outline is on, which `set_font_style` leaves in the module, not on the context.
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
    if (box === null) {
      return []
    }
    const own = mode === 'combi' ? TOOL_TABLE.composites.find((c) => c.submode === submode).penStyles : undefined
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

  const ENGINE_EVENTS = ['change', 'timer', 'solved', 'systemTheme', 'saveFailed']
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

  // The resize has happened whatever this does, so a store that refuses the write is reported, not thrown.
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

  // The sides `changeSize` takes, as the board is drawn. `penpa` is the side of Penpa+'s unturned board at each
  // `get_orientation` value (0 to 3): main.js's table for its Change Size buttons (`rt_addtop` and the rest).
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
  // As a share of the cell: a point nearer than this to the boundary between the outermost two lines of cells is on the
  // boundary, not the outermost line.
  const BOUNDARY_SLACK = 0.1
  // Canvas positions are compared to a hundredth of a pixel: a turned board puts cell centres at half pixels, give or take
  // a float's error.
  const POSITION_STEPS_PER_PX = 100

  const penpaSideOf = (side) => PENPA_SIDES[SIZE_SIDES[side].penpa[pu.get_orientation(side[0])]]

  const atPosition = (px) => Math.round(px * POSITION_STEPS_PER_PX) / POSITION_STEPS_PER_PX

  function * drawnCellIds () {
    for (let j = PENPA_MARGIN_CELLS; j < pu.ny0 - PENPA_MARGIN_CELLS; j++) {
      for (let i = PENPA_MARGIN_CELLS; i < pu.nx0 - PENPA_MARGIN_CELLS; i++) {
        yield i + j * pu.nx0
      }
    }
  }

  // The centres of the drawn cells' columns (`xs`) and rows (`ys`), in canvas px, ascending; blank rows and columns included.
  // Penpa+ draws the cells `i + j * nx0` inside PENPA_MARGIN_CELLS on each side, turned and flipped in place.
  function drawnLines () {
    const xs = new Set()
    const ys = new Set()
    for (const id of drawnCellIds()) {
      xs.add(atPosition(pu.point[id].x))
      ys.add(atPosition(pu.point[id].y))
    }
    const ascending = (set) => [...set].sort((a, b) => a - b)
    return { xs: ascending(xs), ys: ascending(ys) }
  }

  // Penpa+ keys an object feature of `pu.pu_q` or `pu.pu_a` by a point id or an "a,b" pair, and fills an array
  // feature with lists of point ids (a removed one leaves a hole), as its `translate_puzzle_elements` reads them.
  // Anything else throws, so content this cannot place never reads as an empty row.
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

  // How far in from the cells' outer edge, in canvas px, the blank ring on each side reaches: to the thick frame, or to an
  // entry of `layers` beyond it; 0 on a side with an outside-clue margin (`pu.space`). Hidden grid lines (`deletelineE`) are
  // not content: a setter hides a blank ring's lines.
  function blankRingInset (frame, layers) {
    const [spaceTop, spaceBottom, spaceLeft, spaceRight] = pu.space
    const { depth } = ringAround(frame, layers)
    return {
      left: spaceLeft > 0 ? 0 : Math.max(0, depth.left),
      top: spaceTop > 0 ? 0 : Math.max(0, depth.top),
      right: spaceRight > 0 ? 0 : Math.max(0, depth.right),
      bottom: spaceBottom > 0 ? 0 : Math.max(0, depth.bottom)
    }
  }

  // The first and last drawn cell's boxes, outside-clue margins and blank rings included.
  const cornerCells = () => [
    cellBox(PENPA_MARGIN_CELLS * pu.nx0 + PENPA_MARGIN_CELLS),
    cellBox((pu.ny0 - PENPA_MARGIN_CELLS) * pu.nx0 - PENPA_MARGIN_CELLS - 1)
  ]

  const cellOrPointBox = (id) => (pu.point[id].type === 0 ? cellBox(id) : pointBox(id))

  // A box in canvas px, in viewport px.
  function inViewport ({ left, top, right, bottom }) {
    const origin = boardCanvas().getBoundingClientRect()
    return { left: origin.left + left, top: origin.top + top, right: origin.left + right, bottom: origin.top + bottom }
  }

  // In canvas px: `box` round the thick frame and everything `layers` (`pu_q`, `pu_a`) draw beyond it, and `depth`, how far in from the grid's
  // edge it sits on each side.
  function ringAround (frame, layers) {
    const [first, last] = cornerCells()
    const held = layers.flatMap(({ deletelineE, ...entries }) => pointsUsed(entries)).map(cellOrPointBox)
    const box = unionOf([frame, ...held])
    return { box, depth: { left: box.left - first.left, top: box.top - first.top, right: last.right - box.right, bottom: last.bottom - box.bottom } }
  }

  const CROSS_STYLE = 98
  // How far the white ground of a solver's mark drawn over the page's labels reaches round its ink, and the turns it is stamped at.
  const MARK_GROUND_PX = 3
  const MARK_GROUND_STAMPS = 12
  // One sheet for every draw: a new one of the board's size each time would pile up.
  const markGround = document.createElement('canvas')

  // How far a point lies outside the thick frame, in canvas px; negative inside it.
  const beyondFrame = (frame, { x, y }) => Math.max(frame.left - x, x - frame.right, frame.top - y, y - frame.bottom)
  const isOnOrBeyondFrame = (frame, point) => beyondFrame(frame, point) >= -FRAME_LINE_SLACK_PX

  // The points of the givens' marks on or beyond the thick frame that take room there: a symbol, a number or an X on an edge, corner or
  // small-number point, which Penpa+ draws round it. Not a line, kept as an "a,b" pair, which lies along the frame, nor what is held in a
  // cell, nor an X on the frame itself, which the page shows over its labels (`drawFrameMarks`).
  function givenMarksOnFrame (frame) {
    const points = []
    for (const [name, feature] of Object.entries(pu.pu_q)) {
      if (!feature || name.startsWith('command_') || Array.isArray(feature)) {
        continue
      }
      for (const [key, value] of Object.entries(feature)) {
        if (key.includes(',')) {
          continue
        }
        const point = pu.point[key]
        const isCrossOnFrame = (name === 'line' || name === 'lineE') && value === CROSS_STYLE && beyondFrame(frame, point) <= FRAME_LINE_SLACK_PX
        if (point.type !== 0 && isOnOrBeyondFrame(frame, point) && !isCrossOnFrame) {
          points.push(point)
        }
      }
    }
    return points
  }

  // A canvas of the board's size, drawn on in the board's canvas px.
  function boardSizedContext (canvas, options) {
    canvas.width = pu.canvas.width
    canvas.height = pu.canvas.height
    const ctx = canvas.getContext('2d', options)
    ctx.scale(pu.resol, pu.resol)
    return ctx
  }

  // The thick frame a blank ring is measured round, or null on a grid that is not square or has none.
  const ringFrame = () => (pu.grid_is_square() ? thickFrameBox() : null)

  const cellWidth = () => {
    const cell = cellBox(PENPA_MARGIN_CELLS * pu.nx0 + PENPA_MARGIN_CELLS)
    return cell.right - cell.left
  }

  let isCropWanted = true
  let lastFit = null

  function blankRingDepth (layers) {
    if (!isCropWanted) {
      return 0
    }
    const frame = ringFrame()
    if (!frame) {
      return 0
    }
    const inset = blankRingInset(frame, layers)
    return Math.floor(Math.min(inset.left, inset.top, inset.right, inset.bottom) / cellWidth() + CROP_CELL_SLACK)
  }

  let croppedCells = 0
  let croppedPx = 0

  // How much of the blank half cell Penpa+ draws round a square grid stays in view, null for all of it; `trimmedPx` is what is hidden.
  let keptMarginPx = null
  let trimmedPx = 0
  // Between a grid point on the outer edge and the end of a trimmed margin.
  const POINT_AIR_PX = 8

  // Read off the givens alone, so nothing the solver draws moves the board.
  function hasGivenOnGridEdge (box) {
    const reaches = ({ x, y }) => x <= box.left || x >= box.right || y <= box.top || y >= box.bottom
    return [pu.pu_q.number, pu.pu_q.symbol].some((feature) => Object.keys(feature).some((id) => reaches(pu.point[id])))
  }

  function marginToTrim (canvas) {
    if (keptMarginPx === null || !pu.grid_is_square()) {
      return 0
    }
    const [first, last] = cornerCells()
    const box = {
      left: Math.min(first.left, last.left), top: Math.min(first.top, last.top), right: Math.max(first.right, last.right), bottom: Math.max(first.bottom, last.bottom)
    }
    if (hasGivenOnGridEdge(box)) {
      return 0
    }
    const { width, height } = canvas.getBoundingClientRect()
    const pointReach = squarePointReach()
    const kept = pointReach ? Math.max(keptMarginPx, pointReach + POINT_AIR_PX) : keptMarginPx
    // Whole pixels, so the canvas stays on the pixel grid.
    return Math.max(0, Math.floor(Math.min(box.left, box.top, width - box.right, height - box.bottom) - kept))
  }

  // Hides the blank ring and the trimmed margin: the canvas is moved and clipped inside the board's box and keeps its size and points, so a click still
  // finds its cell. Penpa+ resets the box whenever it resizes the canvas, so this runs again after each resize.
  function cropBlankRing () {
    const canvas = boardCanvas()
    const box = pu.obj
    croppedCells = blankRingDepth([pu.pu_q, pu.pu_a])
    // A grid that is not square has no cell to measure.
    croppedPx = croppedCells ? croppedCells * cellWidth() : 0
    trimmedPx = marginToTrim(canvas)
    const hiddenPx = croppedPx + trimmedPx
    const crop = `${hiddenPx}px`
    canvas.style.margin = hiddenPx ? `-${crop} 0 0 -${crop}` : ''
    canvas.style.clipPath = hiddenPx ? `inset(${crop})` : ''
    box.style.overflow = hiddenPx ? 'hidden' : ''
    const visible = visibleBoardSize(canvas)
    box.style.width = `${visible.width}px`
    box.style.height = `${visible.height}px`
  }

  function visibleBoardSize (canvas) {
    const r = canvas.getBoundingClientRect()
    const hiddenPx = croppedPx + trimmedPx
    return { width: r.width - 2 * hiddenPx, height: r.height - 2 * hiddenPx }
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
  // Also their keys in `pu.share_info`.
  const SHARE_FIELDS = ['title', 'author', 'source', 'rules', 'message']
  function requireSetterPage (call) {
    if (!setterPage) {
      throw new Error(`engine.${call}: only the Setter page has it`)
    }
  }

  // The symbol layers of the answer check but `square`, in the order `getDrawnLayers` lists them.
  const SYMBOL_LAYERS = ['circle', 'tri', 'arrow', 'math', 'battleship', 'tent', 'star', 'akari', 'mine']

  // import_url's own test for a puzz.link-style link.
  const PUZZLINK_URL = /\/puzz.link\/p\?|pzprxs\.vercel\.app\/p\?|\/pzv\.jp\/p(\.html)?\?/
  // The cell size an imported puzzle is built at, Penpa+'s default; the page refits it on opening.
  const PUZZLINK_CELL_SIZE = 38
  const NOT_A_LINK = 'That is not a puzzle link. Paste the whole link, from https:// to the end.'
  const DAMAGED_LINK = 'Part of this link is missing or damaged. Copy the whole link again.'
  const SOLVE_LINK = 'This is a solve link, which holds the puzzle for solving, not for editing. Paste an edit link, or a puzz.link link.'

  // Reads the link's data as `load()` begins to, so a link that fails there is refused before the open board is touched. A fault deeper
  // in the data only shows when the page boots on it.
  function linkDamage (data) {
    let header
    try {
      header = linkLines(window.penpaLink.param(data, 'p'))[0].split(',')
    } catch (error) {
      console.warn('engine: the link did not decode', error)
      return DAMAGED_LINK
    }
    // An old link's header starts with its columns (loadver1); a newer one's with its grid type.
    const [columns, rows] = /^\d/.test(header[0]) ? header : header.slice(1)
    return /^[1-9]\d*$/.test(columns) && /^[1-9]\d*$/.test(rows) ? null : DAMAGED_LINK
  }

  // "Nurikabe 10×10".
  function puzzlinkTitle (link) {
    const [genre, columns, rows] = puzzlinkHeader(link)
    return `${genre.charAt(0).toUpperCase()}${genre.slice(1)} ${columns}×${rows}`
  }

  // A failed import's message, for a page with no board to keep.
  const withoutBoardNote = (message) => message.replace(/\s*The board is unchanged\./, '')

  // Imports a puzz.link-style link into the open board: null when it did, else the message Penpa+ would show in its popup. The popup itself is
  // never opened: even closed at once, it takes the focus and gives it back 100 ms later, from the box the next link is being pasted into.
  function puzzlinkImportFailure (link) {
    let message = null
    const errorMsg = (html) => { message = new DOMParser().parseFromString(html, 'text/html').body.textContent }
    // The board is built at the display size, which is part of the link: a fixed one keeps the same link the same.
    const imported = withFields(window, { errorMsg }, () =>
      withFields(UserSettings, { _displaysize: PUZZLINK_CELL_SIZE }, () => import_puzzlink(link)))
    return imported ? null : message || 'Penpa+ could not import this puzz.link link.'
  }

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
    const refusal = window.penpaLink.isEditLink(data) ? linkDamage(data) : SOLVE_LINK
    if (refusal !== null) {
      return refusal
    }
    // Saved first, so the puzzle open now is not lost to the reload; the link then boots as a puzzle of its own, with a new id.
    await SavedPuzzles.whenWritten()
    window.penpaLink.openHere(data)
    return null
  }

  // The grid types New grid offers, with the fields of Penpa+'s own New grid dialog. A field is `{ key, label, kind: 'number' |
  // 'choice' | 'toggle', value }` plus `min`, `max` (and `step` where it need not be whole) or `options: [[value, label]]`.
  // `refusal` is the message for values the fields alone cannot refuse; `form` gives them as `make_class` takes them.
  const numberField = (key, label, value, min, max) => ({ key, label, kind: 'number', value, min, max })
  // The largest columns and rows `make_class` takes on a Square or Kakuro grid, and the largest side on any other (its `gridmax`), which is
  // also the most white space Penpa+'s boxes take.
  const SQUARE_SIDE_MAX = 100
  const SIDE_MAX = 20
  const sideField = (value) => numberField('side', 'Side', value, 1, SIDE_MAX)
  const spaceField = (key, label) => numberField(key, label, 0, 0, SIDE_MAX)
  const countField = (key, label) => numberField(key, label, 10, 1, SQUARE_SIDE_MAX)
  const sideType = (label, value) => ({ label, fields: [sideField(value)], refusal: () => null, form: (v) => ({ size1: v.side }) })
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
      form: (v) => ({ size1: v.columns, size2: v.rows, space: [v.spaceOver, v.spaceUnder, v.spaceLeft, v.spaceRight] })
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
      form: (v) => ({
        sudoku: [v.diagonalDown, v.outsideClues === 'all', v.outsideClues === 'topLeft', v.diagonalUp].map(Number),
        sudoku_size: v.size
      })
    },
    hex: {
      label: 'Hexagon',
      fields: [sideField(5), spaceField('space', 'White space on each side')],
      refusal: (v) => v.space >= v.side ? 'The white space has to be less than the side.' : null,
      form: (v) => ({ size1: v.side, space: [v.space] })
    },
    tri: {
      label: 'Triangle',
      fields: [sideField(6), spaceField('border', 'White space border'), spaceField('cutCorners', 'Cut corners')],
      refusal: borderRefusal,
      form: (v) => ({ size1: v.side, space: [v.border, v.cutCorners] })
    },
    pyramid: {
      label: 'Pyramid',
      fields: [sideField(6), spaceField('border', 'White space border')],
      refusal: borderRefusal,
      form: (v) => ({ size1: v.side, space: [v.border] })
    },
    iso: sideType('Cube', 5),
    kakuro: {
      label: 'Kakuro',
      fields: [countField('columns', 'Columns'), countField('rows', 'Rows')],
      refusal: () => null,
      form: (v) => ({ size1: v.columns, size2: v.rows, space: [0, 0, 0, 0] })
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
      form: (v) => ({ size1: v.side, size2: v.order, rotational: v.asymmetry, variation: v.seed })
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

  // A new Puzzle copies the last one's Share fields and answer check; a puzzle of its own starts without them.
  function resetPuzzleFields () {
    for (const key of SHARE_FIELDS) {
      pu.share_info[key] = ''
    }
    pu.answer_check.clear()
  }

  // A toggle's value is its key in `pu.bg_image_data`.
  // px are board units at `pu.link_size`: `draw_bg_image` scales them by `pu.size / pu.link_size`.
  const BACKGROUND_NUMBERS = {
    x: { label: 'From the left', unit: 'px', min: -Infinity, max: Infinity, blank: false },
    y: { label: 'From the top', unit: 'px', min: -Infinity, max: Infinity, blank: false },
    width: { label: 'Width', unit: 'px', min: 1, max: Infinity, blank: true },
    height: { label: 'Height', unit: 'px', min: 1, max: Infinity, blank: true },
    opacity: { label: 'Opacity', unit: '%', min: 0, max: 100, blank: false },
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

  // Penpa+'s transforms: `run` does one (a turn refits the board to the
  // window after it). The two that only move and fit the board have no `inverse` and are not undone.
  const TRANSFORMS = {
    rotateLeft: { label: 'Rotate left', inverse: 'rotateRight', run: () => { pu.rotate_left(); pu.rotate_size() } },
    rotateRight: { label: 'Rotate right', inverse: 'rotateLeft', run: () => { pu.rotate_right(); pu.rotate_size() } },
    flipHorizontal: { label: 'Flip left and right', inverse: 'flipHorizontal', run: () => pu.rotate_LR() },
    flipVertical: { label: 'Flip top and bottom', inverse: 'flipVertical', run: () => pu.rotate_UD() },
    center: { label: 'Move board to the middle', run: () => pu.rotate_center() },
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

  // ---- The saved picture (#1082): the board drawn again into a canvas or SVG of its own, so the page's board is never touched.
  // All lengths in CSS px.
  const PICTURE_STYLE = Object.freeze({ cropPadding: 4, margin: 12, minTextWidth: 360, titlePx: 20, textPx: 14, lineHeight: 1.35 })
  const PICTURE_FONT_FAMILY = 'sans-serif'
  // A pixel with a channel under this holds ink on the white picture.
  const WHITE_LEVEL = 250
  const SVG_NS = 'http://www.w3.org/2000/svg'
  const SVG_LIBRARY = 'js/libs/canvas2svg.js'
  const BLANK = 'The board is blank, so there is nothing to save.'

  let svgLibrary = null
  function loadSvgLibrary () {
    svgLibrary ??= new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = SVG_LIBRARY
      script.onload = () => resolve()
      script.onerror = () => {
        svgLibrary = null
        script.remove()
        reject(new Error('The part of the page that writes SVG did not load. Check your connection and try again.'))
      }
      document.head.append(script)
    })
    return svgLibrary
  }

  // What the page shows of the solver's place on the board, which no picture holds.
  const NOT_PICTURED = ['draw_selection', 'draw_cursol', 'draw_freecircle']

  // The whole board, drawn into `ctx` in place of the board's own context.
  // Swaps `pu.ctx` and no-ops Penpa+'s selection and cursor draws for one `PatchRedraw.paint`.
  function paintBoard (ctx, svg) {
    for (const name of NOT_PICTURED) {
      pu[name] = () => {}
    }
    try {
      withFields(pu, { ctx }, () => PatchRedraw.paint(pu, svg))
    } finally {
      for (const name of NOT_PICTURED) {
        delete pu[name]
      }
    }
  }

  // The box, in `canvas`'s pixels, round everything on it that is not white, or null when there is nothing.
  function inkBox (canvas) {
    const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height)
    let left = canvas.width
    let top = canvas.height
    let right = -1
    let bottom = -1
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] >= WHITE_LEVEL && data[i + 1] >= WHITE_LEVEL && data[i + 2] >= WHITE_LEVEL) {
        continue
      }
      const x = (i / 4) % canvas.width
      const y = Math.floor(i / 4 / canvas.width)
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
    }
    return right < 0 ? null : { left, top, right: right + 1, bottom: bottom + 1 }
  }

  function rasterBoard () {
    const canvas = document.createElement('canvas')
    paintBoard(boardSizedContext(canvas, { willReadFrequently: true }), false)
    return canvas
  }

  // The lines `text` takes at `width` in `ctx`'s font: its own line breaks kept, a word longer than a line broken.
  function wrapText (ctx, text, width) {
    const fits = (line) => ctx.measureText(line).width <= width
    return text.split('\n').flatMap((paragraph) => {
      const lines = []
      let line = ''
      for (const word of paragraph.split(/\s+/).filter(Boolean)) {
        const longer = line ? `${line} ${word}` : word
        if (fits(longer)) {
          line = longer
          continue
        }
        if (line) {
          lines.push(line)
        }
        line = ''
        for (const char of word) {
          if (line && !fits(line + char)) {
            lines.push(line)
            line = ''
          }
          line += char
        }
      }
      lines.push(line)
      return lines
    })
  }

  // Where each part of the picture goes: `board` is `region` (of the drawn board) placed, `lines` the text round it.
  function pictureLayout (region, { heading, rules }) {
    const { margin, minTextWidth, titlePx, textPx, lineHeight } = PICTURE_STYLE
    const info = engine.getInfo()
    const hasText = (heading && Boolean(info.title || info.author)) || (rules && Boolean(info.rules))
    const width = hasText ? Math.max(region.width, minTextWidth) : region.width
    const measure = document.createElement('canvas').getContext('2d')
    const lines = []
    let height = 0
    const addText = (text, size, { bold = false, centred = false } = {}) => {
      const font = { size, bold, centred }
      measure.font = canvasFont(font)
      for (const line of wrapText(measure, text, width - 2 * margin)) {
        height += size * lineHeight
        // The baseline, with the line's spare space split over and under the text.
        lines.push({ ...font, text: line, x: centred ? width / 2 : margin, y: height - size * (lineHeight - 1) })
      }
    }
    if (heading && (info.title || info.author)) {
      height += margin
      if (info.title) {
        addText(info.title, titlePx, { bold: true, centred: true })
      }
      if (info.author) {
        addText(`by ${info.author}`, textPx, { centred: true })
      }
      height += margin
    }
    const board = { x: (width - region.width) / 2, y: height }
    height += region.height
    if (rules && info.rules) {
      height += margin
      addText(info.rules.trim(), textPx)
      height += margin
    }
    return { width, height, board, lines }
  }

  const canvasFont = ({ size, bold }) => `${bold ? 'bold ' : ''}${size}px ${PICTURE_FONT_FAMILY}`

  function pngPicture (raster, region, layout) {
    const scale = pu.resol
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(layout.width * scale)
    canvas.height = Math.ceil(layout.height * scale)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = Color.WHITE
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    const source = [region.x, region.y, region.width, region.height].map((v) => Math.round(v * scale))
    ctx.drawImage(raster, ...source, Math.round(layout.board.x * scale), Math.round(layout.board.y * scale), source[2], source[3])
    ctx.scale(scale, scale)
    ctx.fillStyle = Color.BLACK
    for (const line of layout.lines) {
      ctx.font = canvasFont(line)
      ctx.textAlign = line.centred ? 'center' : 'left'
      ctx.fillText(line.text, line.x, line.y)
    }
    return new Promise((resolve, reject) => canvas.toBlob(
      (blob) => blob ? resolve(blob) : reject(new Error('This browser could not make a picture this large.')), 'image/png'))
  }

  function svgPicture (region, layout) {
    const context = new C2S(pu.canvasx, pu.canvasy)
    // The two drawing calls Penpa+ adds to a canvas context (libs/CanvasRenderingContext2D.ext.js).
    context.text = CanvasRenderingContext2D.prototype.text
    context.arrow = CanvasRenderingContext2D.prototype.arrow
    paintBoard(context, true)
    const node = (name, attributes) => {
      const made = document.createElementNS(SVG_NS, name)
      Object.entries(attributes).forEach(([key, value]) => made.setAttribute(key, value))
      return made
    }
    const { width, height } = layout
    const svg = node('svg', { width, height, viewBox: `0 0 ${width} ${height}` })
    const board = document.importNode(new DOMParser().parseFromString(context.getSerializedSvg(true), 'image/svg+xml').documentElement, true)
    const placed = { x: layout.board.x, y: layout.board.y, width: region.width, height: region.height, viewBox: `${region.x} ${region.y} ${region.width} ${region.height}` }
    Object.entries(placed).forEach(([key, value]) => board.setAttribute(key, value))
    svg.append(node('rect', { width, height, fill: Color.WHITE }), board)
    for (const line of layout.lines) {
      const text = node('text', {
        x: line.x,
        y: line.y,
        fill: Color.BLACK,
        'font-family': PICTURE_FONT_FAMILY,
        'font-size': line.size,
        'font-weight': line.bold ? 'bold' : 'normal',
        'text-anchor': line.centred ? 'middle' : 'start'
      })
      text.textContent = line.text
      svg.append(text)
    }
    return new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' })
  }

  async function boardPicture ({ format = 'png', crop = true, heading = false, rules = false } = {}) {
    boardCanvas()
    if (format !== 'png' && format !== 'svg') {
      throw new RangeError(`engine.getPicture: the format is 'png' or 'svg', got ${String(format)}`)
    }
    // Penpa+ draws no image it could not load, as when its site refuses the page a copy, so the picture would lack it.
    if (pu.bg_image_data.url && !pu.bg_image_canvas) {
      throw new Error(`${imageNotLoadedMessage(pu.bg_image_data.url)} The picture would lack it: remove the background image and try again.`)
    }
    if (format === 'svg') {
      await loadSvgLibrary()
    }
    // Drawn and read first for either format: it finds the grid, and a blank board is refused here.
    const raster = rasterBoard()
    const ink = inkBox(raster)
    if (!ink) {
      throw new Error(BLANK)
    }
    const scale = pu.resol
    const padding = Math.round(PICTURE_STYLE.cropPadding * scale)
    const box = crop
      ? { left: Math.max(0, ink.left - padding), top: Math.max(0, ink.top - padding), right: Math.min(raster.width, ink.right + padding), bottom: Math.min(raster.height, ink.bottom + padding) }
      : { left: 0, top: 0, right: raster.width, bottom: raster.height }
    const region = { x: box.left / scale, y: box.top / scale, width: (box.right - box.left) / scale, height: (box.bottom - box.top) / scale }
    const layout = pictureLayout(region, { heading, rules })
    return format === 'svg' ? svgPicture(region, layout) : pngPicture(raster, region, layout)
  }

  // ---- Sudoku text (#1084): a grid as a line of digits, or a block of rows, on the layer being edited.
  const SUDOKU_GRIDS = Object.freeze(['square', 'sudoku'])
  // The largest Sudoku an export writes.
  const SUDOKU_MAX_SIDE = 9
  // Submodes of a `number` entry that draw small marks, not the cell's digit.
  const SMALL_MARK_SUBMODES = new Set(['2', '4', '5', '6', '7', '10'])
  // Penpa+'s number colours for a given and a solver's digit.
  const SUDOKU_TEXT_COLOURS = Object.freeze({ pu_q: 1, pu_a: 9 })
  const EMPTY_CHARACTERS = new Set(['0', '.'])

  // The rows of cells `text` holds, '.' or '0' for an empty one. A line with tabs is a spreadsheet's row, where each field is
  // one cell and an empty one is empty. Lines of one character each are a spreadsheet's column, where an empty line is an empty
  // cell; any other line with nothing on it is left out.
  function textRows (lines) {
    const bare = lines.map((line) => line.replace(/\s/g, ''))
    if (lines.length > 1 && bare.every((line, i) => line.length <= 1 && !lines[i].includes('\t'))) {
      return bare.map((line) => [line || '.'])
    }
    return lines.flatMap((line, i) => {
      if (line.includes('\t')) {
        return [line.split('\t').map((field) => field.replace(/\s/g, '') || '.')]
      }
      return bare[i] ? [[...bare[i]]] : []
    })
  }

  function parseSudokuText (text) {
    const lines = text.split(/\r\n?|\n/)
    // The line break a copy ends with.
    while (lines.length && !lines.at(-1).trim() && !lines.at(-1).includes('\t')) {
      lines.pop()
    }
    const rows = textRows(lines)
    const cells = rows.flat()
    if (!cells.length) {
      return { message: 'There is nothing to import.' }
    }
    const wrong = [...cells.join('')].find((c) => !/^[A-Za-z0-9.]$/.test(c))
    if (wrong !== undefined) {
      return { message: `"${wrong}" is not a digit or a letter.` }
    }
    const long = cells.find((c) => c.length > 1)
    if (long !== undefined) {
      return { message: `A spreadsheet cell holds "${long}", more than one character.` }
    }
    // One tabbed line is a spreadsheet's row, not a grid written on one line.
    if (rows.length > 1 || lines.some((line) => line.includes('\t'))) {
      return { rows }
    }
    const side = Math.sqrt(cells.length)
    if (!Number.isInteger(side)) {
      return { message: `${cells.length} characters do not make a square. A single line needs 16, 36, 81 or another square number.` }
    }
    return { rows: Array.from({ length: side }, (_, i) => cells.slice(i * side, (i + 1) * side)) }
  }

  // The cell ids of the board as drawn, turned and flipped, as rows from the top, each from the left.
  function drawnCells () {
    const { xs, ys } = drawnLines()
    const cells = ys.map(() => Array(xs.length))
    for (const id of drawnCellIds()) {
      cells[ys.indexOf(atPosition(pu.point[id].y))][xs.indexOf(atPosition(pu.point[id].x))] = id
    }
    return cells
  }

  // Reads `pu.space`, the white space of Penpa+'s unturned board.
  const blankBorder = (side) => pu.space[penpaSideOf(side).space]

  // The cells inside the blank border from `row` and `column` (counted from 1, the first inside the border when left out), or
  // `{ message }` when there is no such cell.
  function sudokuArea ({ row = blankBorder('top') + 1, column = blankBorder('left') + 1 } = {}) {
    const cells = drawnCells()
    const inside = cells.slice(0, cells.length - blankBorder('bottom')).map((line) => line.slice(0, line.length - blankBorder('right')))
    if (!Number.isInteger(row) || !Number.isInteger(column) || row < 1 || column < 1 || row > inside.length || column > inside[0].length) {
      return { message: `The first row is a number from 1 to ${inside.length}, the first column from 1 to ${inside[0].length}.` }
    }
    return { row, column, cells: inside.slice(row - 1).map((line) => line.slice(column - 1)) }
  }

  function requireSudokuGrid (call) {
    boardCanvas()
    requireSetterPage(call)
    if (!SUDOKU_GRIDS.includes(pu.gridtype)) {
      throw new Error(`engine.${call}: only a Square or Sudoku grid reads as text`)
    }
  }

  // Returns how many digits were left out because their cell holds a given.
  // Writes `pu.pu_q.number` or `pu.pu_a.number` as `[digit, colour, submode]` entries of one undo group.
  function writeSudoku (rows, cells) {
    const layer = pu.mode.qa
    const group = ++pu.undoredo_counter
    let skipped = 0
    rows.forEach((line, r) => line.forEach((digit, c) => {
      const id = cells[r][c]
      if (EMPTY_CHARACTERS.has(digit)) {
        return
      }
      // A solver's digit never goes over a given; a given's small marks are no digit.
      const given = pu.pu_q.number[id]
      if (layer === 'pu_a' && given && !SMALL_MARK_SUBMODES.has(given[2])) {
        skipped++
        return
      }
      pu.record('number', id, group)
      delete pu[layer + '_col'].number[id]
      pu[layer].number[id] = [digit, SUDOKU_TEXT_COLOURS[layer], '1']
    }))
    return skipped
  }

  let linkErasures = { p: null, keys: null }
  // The erased grid lines of the link's puzzle text; null where it has none, or a resize has since moved the cells' ids.
  function linkErasedLines () {
    const p = window.penpaLink.param(location.search + location.hash, 'p')
    if (engine.getOriginalPuzzleId() !== engine.getPuzzleId()) {
      return null
    }
    if (linkErasures.p !== p) {
      const layer = linkPuzzleLines(p)?.[3]
      linkErasures = { p, keys: layer?.startsWith('{') ? Object.keys(JSON.parse(layer).deletelineE ?? {}) : null }
    }
    return linkErasures.keys
  }
  // The erased grid lines that are givens, among which the solve page keeps the solver's own, in `pu.pu_q`; null on the Setter
  // page, whose Solution layer takes none. A line the solver touched is what it was before the oldest undo entry; for one with no
  // entry (after a restart) the link says, since its address may by then hold a copy of the solve.
  // Reads `pu.pu_q.deletelineE` and Penpa+'s undo stack.
  function givenErasures () {
    if (setterPage || pu.mode.qa === 'pu_q') {
      return null
    }
    const erased = Object.keys(pu.pu_q.deletelineE)
    if (erased.length === 0) {
      return []
    }
    const wasErased = new Map()
    for (const [list, key, value] of pu.pu_a.command_undo.__a) {
      if (list === 'deletelineE' && !wasErased.has(String(key))) {
        wasErased.set(String(key), value !== null)
      }
    }
    const fromLink = linkErasedLines()
    return erased.filter((key) => wasErased.get(key) ?? fromLink?.includes(key) ?? true)
  }

  // `scope` is 'mode', what the tool in use draws, or 'layer', every mark on the layer being edited.
  function marksToErase (scope) {
    if (scope !== 'mode' && scope !== 'layer') {
      throw new RangeError(`engine: no erase scope "${String(scope)}"`)
    }
    boardCanvas()
    // `mode_marks` and `layer_marks` read Penpa+'s layer stores.
    return scope === 'mode' ? pu.mode_marks(givenErasures()) : pu.layer_marks(givenErasures())
  }

  const engine = {
    ready,

    // False when the page opened with no link: `ready` then never settles and no puzzle is loaded.
    hasPuzzle: hasPuzzleData(),

    // Whether the puzzle opened without the progress kept for it, which could not be read (progress_autosave.js).
    get progressUnread () { return progressUnread },

    // Whether the puzzle opened with progress kept for it, which holds the tool that was in use.
    get openedOnProgress () { return openedOnProgress },

    // True on edit.html: no clock, no solved state, no saved progress, and both layers drawable.
    isSetterPage: Boolean(setterPage),

    // The Setter page's Saved puzzles (saved_puzzles.js), null on the solve page: `list()` is `{ id, title, changed }` newest first,
    // `open(id, { discard })` reloads the page on one, or resolves why an unsaved change kept it from doing so, `thumbnail(id)` resolves its thumbnail or null, `onChange(fn)` and `onNotice(fn)` hear a
    // changed list and a message to show. A getter, since saved_puzzles.js loads after this file.
    get savedPuzzles () { return setterPage ? SavedPuzzles : null },
    // The puzzles this browser holds solve progress for (progress_autosave.js), null on the Setter page. `list()` resolves the Unsolved
    // puzzles, `{ hash, data, title, author, changed, size, seconds }` newest first, and `recent()` the Recent puzzles, the solved ones too,
    // each with `solved`. `thumbnail(hash)` resolves an unsolved one's thumbnail or null, `remove(hash)` the function that puts the entry back.
    get unsolvedPuzzles () { return setterPage ? null : UnsolvedPuzzles },

    // The layer drawings land in and undo undoes: 'problem' (`pu.pu_q`, the givens) or 'solution' (`pu.pu_a`). Always 'solution' on
    // the solve page, as Penpa+'s solve mode sets.
    getLayer () {
      boardCanvas()
      return pu.mode.qa === 'pu_q' ? 'problem' : 'solution'
    },

    // Calls Penpa+'s `pu.mode_qa` and colours the board's frame as its F2 and F3 keys do.
    setLayer (layer) {
      boardCanvas()
      requireSetterPage('setLayer')
      if (!Object.hasOwn(LAYER_QA, layer)) {
        throw new RangeError(`engine.setLayer: the layer is 'problem' or 'solution', got ${String(layer)}`)
      }
      pu.mode_qa(LAYER_QA[layer])
      // The border colour F2 and F3 give each layer (main.js checkFunctionKeys).
      pu.obj.style.borderColor = layer === 'problem' ? Color.BLACK_LIGHT : Color.GREEN_LIGHT
    },

    // The Setter page's Share fields, as values: `genres` are tags from `listGenres()`, and `message` is what a solver who finishes is told.
    getShareInfo () {
      boardCanvas()
      requireSetterPage('getShareInfo')
      return { ...engine.getInfo(), source: pu.share_info.source, genres: [...pu.user_tags], message: pu.share_info.message }
    },

    // Writes the fields `values` names (the keys of `getShareInfo()`'s result), leaving the others, and keeps the puzzle in Saved puzzles.
    // Writes the genre through Penpa+'s `set_genre_tags`.
    setShareInfo (values) {
      boardCanvas()
      requireSetterPage('setShareInfo')
      for (const [key, value] of Object.entries(values)) {
        if (key === 'genres') {
          set_genre_tags(value)
        } else if (SHARE_FIELDS.includes(key)) {
          pu.share_info[key] = value
        } else {
          throw new RangeError(`engine.setShareInfo: unknown field ${key}`)
        }
      }
      publish_share_text()
      return SavedPuzzles.keep()
    },

    // Opens the puzzle a Penpa+ edit link or a puzz.link link holds as a new Saved puzzles entry, and reloads the page on it.
    // Resolves `{ loaded: false, message }` and leaves the open puzzle for a link it cannot read.
    // Decodes with Penpa+'s `decrypt_data` and imports puzz.link with its `import_puzzlink`, reading its popup's message.
    async loadLink (text) {
      boardCanvas()
      requireSetterPage('loadLink')
      const refusal = await loadLinkOf(text.trim())
      if (refusal === null) {
        return { loaded: true }
      }
      // The Paste page has no board to keep.
      return { loaded: false, message: document.body.classList.contains('engine-no-puzzle') ? withoutBoardNote(refusal) : refusal }
    },

    notALinkMessage: NOT_A_LINK,
    damagedLinkMessage: DAMAGED_LINK,

    isPuzzlink (text) {
      return PUZZLINK_URL.test(text)
    },

    // The Paste page's import of a trimmed link `isPuzzlink` accepted: `{ data }`, the `#` data of its Penpa+ solve link (titled by
    // genre and size, Source the link, no answer check, the same for the same link), or `{ message }`. The open board stays either way.
    // Imports with Penpa+'s `import_puzzlink`, reading its popup's message, and writes the link with `pu.maketext_solve()`.
    importPuzzlink (link) {
      const putBack = keep_open_board()
      const failure = puzzlinkImportFailure(link)
      if (failure !== null) {
        // The Paste page has no board to keep.
        return { message: withoutBoardNote(failure) }
      }
      try {
        pu.share_info.title = puzzlinkTitle(link)
        const solve = pu.maketext_solve()
        return { data: solve.slice(solve.indexOf('#')) }
      } finally {
        putBack()
      }
    },

    // The `#` data the page opens a pasted link of any kind the Paste page takes on, `{ data }`, or `{ message }` for one it cannot read.
    // The open board stays either way.
    readLink (text) {
      if (engine.isPuzzlink(text)) {
        return engine.importPuzzlink(text)
      }
      const data = window.penpaLink.puzzleDataOfLink(text)
      const message = data === null ? NOT_A_LINK : linkDamage(data)
      return message === null ? { data } : { message }
    },

    // See GRID_TYPES for a field's shape.
    listGridTypes () {
      return Object.entries(GRID_TYPES).map(([type, { label, fields }]) => ({ type, label, fields: fields.map((field) => ({ ...field })) }))
    },

    // Makes a grid of `type` from `values` (the `key`s of that type's fields; one left out takes the field's value) and opens it as a
    // new Saved puzzles entry, reloading the page on it. Resolves `{ created: false, message }` and leaves the open puzzle for
    // values it refuses, and `{ created: false, unsaved }`, the reason, for an open puzzle with an unsaved change unless `discard`.
    // Calls Penpa+'s `create_newboard`, then reloads on the link that makes.
    async newGrid (type, values = {}, { discard = false } = {}) {
      boardCanvas()
      requireSetterPage('newGrid')
      if (!Object.hasOwn(GRID_TYPES, type)) {
        throw new RangeError(`engine.newGrid: no grid type ${String(type)}`)
      }
      const { fields, refusal, form } = GRID_TYPES[type]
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
      const unsaved = await SavedPuzzles.unsavedReason(discard)
      if (unsaved !== null) {
        return { created: false, unsaved }
      }
      UserSettings.gridtype = type
      resetPuzzleFields()
      const before = pu
      // A grid made here has Penpa+'s own cell size, which every link of it writes; the reload refits the board to the window.
      withFields(UserSettings, { _displaysize: PENPA_NORMAL_CELL_SIZE }, () => create_newboard(type, form(given)))
      if (pu === before) {
        throw new Error(`engine.newGrid: Penpa+ made no ${type} grid from ${JSON.stringify(given)}`)
      }
      pu.checkall_status()
      return await SavedPuzzles.openAsNew() ? { created: true } : { created: false, message: 'The grid was made, but could not be kept in Saved puzzles.' }
    },

    // The Setter page's Transform actions, each `{ action, label, turns }` in Penpa+'s order; `turns` is whether it turns or flips the grid.
    listTransforms () {
      return Object.entries(TRANSFORMS).map(([action, { label, inverse }]) => ({ action, label, turns: inverse !== undefined }))
    },

    // The Setter page's Transform: does `action` (a name `listTransforms` gives) as Penpa+'s Transform dialog's button does.
    // Calls Penpa+'s `rotate_*` on `pu`, which turn the drawn points and the `theta` and `reflect` its links write.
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
    // Calls Penpa+'s `rotate_*` on `pu`, as `transform` does.
    undoTransform () {
      requireSetterPage('undoTransform')
      if (transformsDone.length === 0) {
        return false
      }
      turnOrFlip(TRANSFORMS[transformsDone.pop()].inverse)
      return true
    },

    // The numbers of `getBackground()`'s result, each `{ key, label, unit, blank }`; a blank one may be null. One with no unit of its own gives its range.
    listBackgroundNumbers () {
      return Object.entries(BACKGROUND_NUMBERS).map(([key, { label, unit, min, max, blank }]) => ({ key, label, unit: unit ?? `${min} to ${max}`, blank }))
    },

    // The background image: `url` is '' with none set, `width` and `height` null for the image's own. Positions and sizes are in the
    // cell size the image was set or its link written at, which the board scales to its own. `maskWhite` clears each pixel above `threshold`.
    // Reads `pu.bg_image_data`, which Penpa+'s links write.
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

    // Sets the keys of `getBackground()`'s result that `values` names; `url` '' takes the image away. Resolves `{ shown: true }` once
    // the board is drawn with it, or `{ shown: false, message }`: a refused number changes nothing, and an image that does not load
    // leaves its address in the puzzle, as Penpa+ keeps it.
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
      pu.update_bg_image_attrs({
        ...Object.fromEntries(Object.keys(BACKGROUND_NUMBERS).map((key) => [key, wanted[key] ?? ''])),
        ...Object.fromEntries(Object.entries(BACKGROUND_TOGGLES).map(([key, penpa]) => [penpa, wanted[key]]))
      })
      if (sameImage) {
        await SavedPuzzles.keep()
        return { shown: true }
      }
      pu.update_bg_image_url(wanted.url)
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
    listGenres () {
      return penpa_tags.options_groups.map((group) => ({ group, tags: [...penpa_tags.options[group]] }))
    },

    // The five links the Setter page writes, in Penpa+'s format, as full addresses. The solve and contest links name `solve.html`;
    // the replay link names upstream's site (see getReplayLink). The solve link carries the answer check when one is set.
    // Calls Penpa+'s `maketext*` on `pu`.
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
    // Calls Penpa+'s `pu.maketext_replay()`, which writes its failure into the link instead of throwing.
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
    getCloneLink () {
      boardCanvas()
      const link = pu.maketext_duplicate() + '&l=solvedup'
      // From the `#`: a stray query kept in the address (`?fbclid=`) would be read by upstream's page as the whole link.
      return link.slice(link.indexOf('#'))
    },

    // What the ticked answer-check boxes compare (`loopedge`, `number`, ...). Several answers' boxes count only where no One answer box
    // is ticked, as in the check itself, and a box that leaves givens out compares its layer too. None with no box ticked, where a check compares every layer and so names no one.
    getCheckedLayers () {
      boardCanvas()
      const oneAnswer = pu.answer_check_ticked(false)
      const kinds = (oneAnswer.length ? oneAnswer : pu.answer_check_ticked(true)).map(Puzzle.answer_box_kind)
      return [...new Set(kinds.map((kind) => ({ ignoreborder: 'loopedge', ignoreloopline: 'loopline' })[kind] ?? kind))]
    },

    // `ticked` is the id of each ticked box, as Penpa+'s answer check table names them (`sol_*` for One answer, `sol_or_*` for Several
    // answers); `several` is whether the check reads as Several answers, as Penpa+ decides it: no One answer box ticked and one
    // Several box ticked. Nothing ticked is no answer check. `bordersIgnored` is whether the puzzle's version is one whose One
    // answer check of plain edge styles leaves out border and given edges with `sol_ignoreborder` unticked too.
    getAnswerCheck () {
      boardCanvas()
      requireSetterPage('getAnswerCheck')
      pu.checkall_status()
      return {
        several: pu.multisolution,
        ticked: Puzzle.ANSWER_CHECK_BOXES.filter((id) => pu.answer_check.has(id)),
        bordersIgnored: pu.ignores_borders_unasked()
      }
    },

    setAnswerCheck ({ ticked }) {
      boardCanvas()
      requireSetterPage('setAnswerCheck')
      const unknown = ticked.filter((id) => !Puzzle.ANSWER_CHECK_BOXES.includes(id))
      if (unknown.length > 0) {
        throw new RangeError(`engine.setAnswerCheck: no such answer check box: ${unknown.join(', ')}`)
      }
      pu.answer_check = new Set(ticked)
      pu.checkall_status()
      return SavedPuzzles.keep()
    },

    // The Solution layer's marks the answer check skips, one box each in viewport px: a cell's, or the one round the ends of a
    // line or edge (flat for a straight one) or round a point.
    // A mark's key names its points in `pu.point`, one or two ids, with `E` after one written over an edge.
    getUncheckedMarks () {
      boardCanvas()
      requireSetterPage('getUncheckedMarks')
      return pu.unchecked_marks().map(([, key]) => {
        const ids = key.split(',').map((id) => parseInt(id, 10))
        // Two ids are the ends of a line, whose outline is round the line and not the cells it joins.
        return inViewport(unionOf(ids.map(ids.length === 2 ? pointBox : cellOrPointBox)))
      })
    },

    // The layers drawn on the Solution layer that an answer check can compare, as keys, in the order of `drawn` below.
    // Reads `pu.pu_a`, its symbols as `make_solution` collects them.
    getDrawnLayers () {
      boardCanvas()
      requireSetterPage('getDrawnLayers')
      const answer = pu.pu_a
      const filled = (entries) => Object.keys(entries ?? {}).length > 0
      const hasSymbol = (layer) => pu.get_symbol_solution((box) => box === layer, (id) => id).length > 0
      const drawn = {
        surface: filled(answer.surface),
        number: filled(answer.number),
        line: filled(answer.line),
        edge: filled(answer.lineE),
        wall: filled(answer.wall),
        square: pu.get_square_solution().length > 0,
        ...Object.fromEntries(SYMBOL_LAYERS.map((layer) => [layer, hasSymbol(layer)]))
      }
      return Object.keys(drawn).filter((layer) => drawn[layer])
    },

    // The page's theme, 'light' or 'dark': read without a puzzle open, which `getSettings` needs.
    getShownTheme () {
      return shownTheme()
    },

    // 'light', 'dark', or 'system', which a page with no saved choice has.
    getThemeChoice () {
      return themeChoice()
    },

    // The state the UI draws from; read it when `change` fires. `held` is true while a held Shift or Ctrl lends a tool, `solved`
    // while the board matches the author's answer, `croppedCells` is how deep the blank ring is cropped on each side.
    // `historyLength` counts undo entries: one undo can take back several (one move's group), so compare two readings and
    // never count undos with it.
    getState () {
      boardCanvas()
      // The solver's undo and redo stacks, where Penpa+ keeps them.
      const entries = pu[pu.mode.qa]
      return {
        tool: engine.getTool(),
        // Penpa+'s answer check keeps its verdict in `sol_flag`.
        solved: pu.sol_flag === 1,
        cellSize: UserSettings.displaysize,
        croppedCells,
        // Penpa+'s popups are SweetAlert2's.
        penpaDialogOpen: Swal.isVisible(),
        held: isHeld(),
        canUndo: entries.command_undo.__a.length > 0,
        canRedo: entries.command_redo.__a.length > 0,
        historyLength: entries.command_undo.__a.length
      }
    },

    hasAnswerCheck () {
      boardCanvas()
      // `solution` is what `check_solution` reads. An OR check skips an empty category, so one with none filled
      // can never be solved, though Penpa+'s title still says its answer checking is enabled.
      return pu.multisolution ? Array.from(pu.solution).some((category) => category.length > 0) : Boolean(pu.solution)
    },

    // `change` runs `handler()` at most once per frame after the state may have changed; `timer` on every tick of the clock and
    // whenever it starts, pauses, resets or becomes solved; `solved` runs `handler({ title, message })` (the setter's words, as
    // text) on the first solve since the last restart or cleared progress, not for a puzzle that opened solved nor a redo back
    // into the solved state; `systemTheme` when the system changes `getShownTheme()`, with or without a puzzle open; `saveFailed`
    // runs `handler(error)` for each save of a solve's progress that did not happen.
    on (event, handler) {
      if (!ENGINE_EVENTS.includes(event)) {
        throw new RangeError(`engine.on: no event "${String(event)}"; the events are ${ENGINE_EVENTS.join(', ')}`)
      }
      if (typeof handler !== 'function') {
        throw new TypeError('engine.on: handler must be a function')
      }
      if (event === 'saveFailed') {
        // progress_autosave.js raises it with the error of a save that did not happen.
        window.addEventListener(PROGRESS_SAVE_FAILED, ({ detail }) => handler(detail))
      } else if (event === 'systemTheme') {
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

    // Ends a held Shift or Ctrl: the tool before the hold comes back, and the key's real key-up then changes nothing.
    releaseHolds () {
      boardCanvas()
      endHolds()
    },

    // The tool each key lends while held in Sudoku, `tool` from `listTools()`. A grid without that tool gets no row, as it gets no hold.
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

    // Undoes until the history holds `historyLength` entries or fewer, and returns the length it lands on: one undo takes back a
    // whole group, so a length inside a group lands below it; one taken from `getState` is a group's edge and lands exactly.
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

    canErase (scope) {
      return marksToErase(scope).length > 0
    },

    // Never erases a given on the solve page. Returns false, changing nothing, where there is nothing to erase or the solver's
    // pause covers the board.
    erase (scope) {
      const marks = marksToErase(scope)
      if (engine.getTimer().covered) {
        return false
      }
      return pu.erase_marks(marks)
    },

    // Clears the solver's entries (never the givens) and the undo history; the clock restarts from zero, running, and a paused board is uncovered.
    restart () {
      boardCanvas()
      pu.stop_picking()
      pu.reset_board()
      // A polygon stays open between its corners, and the next one would be added to an array now empty.
      pu.drawing = false
      pu.selection = []
      pu.redraw()
      unlatchSolved()
      sw_timer.reset()
      startSolveTimer()
    },

    // `covered` is true while the solver's own pause (the Pause button or F4) has Penpa+'s pause layer up; a solve also pauses the
    // clock, with no layer. `solved` is true from the first solve (or opening solved) until `restart()`: the clock then never runs.
    getTimer () {
      boardCanvas()
      return {
        seconds: sw_timer.getTotalTimeValues().secondTenths / 10,
        paused: sw_timer.isPaused(),
        solved: pageClock.solved,
        // Read from Penpa+'s pause layer, which pausing and starting show and hide.
        covered: coverShows()
      }
    },

    // Covers the board with Penpa+'s pause layer; does nothing while it is up or the puzzle is solved.
    pauseTimer () {
      boardCanvas()
      if (!pageClock.solved && !engine.getTimer().covered) {
        pageClock.solverPausing = true
        try {
          pauseSolveTimer()
        } finally {
          pageClock.solverPausing = false
        }
      }
    },

    // A solved puzzle's clock stays stopped, so the timer handlers are woken here: no `started` event does it.
    startTimer () {
      boardCanvas()
      startSolveTimer()
      wakeTimerHandlers()
    },

    // Holds a fresh clock at zero, stopped and uncovered; the returned function lets it run. A clock that resumed a time
    // already spent, is solved or is paused by the solver is left alone.
    holdClock () {
      boardCanvas()
      if (clockResumed || pageClock.solved || coverShows()) {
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

    setTheme (choice) {
      if (!THEME_CHOICES.includes(choice)) {
        throw new RangeError(`engine.setTheme: theme must be one of ${THEME_CHOICES.join(', ')}, got ${String(choice)}`)
      }
      boardCanvas()
      settingsStore.set('theme', choice === 'system' ? undefined : choice)
      applyTheme(shownTheme())
    },

    // The front door for keys. `handler(event)` runs for every keydown and keyup before Penpa+'s handlers and answers
    // 'ui' or 'browser' (Penpa+ never sees the event, and the bridge does not touch its default) or nothing (Penpa+ gets it).
    onKey (handler) {
      if (typeof handler !== 'function') {
        throw new TypeError('engine.onKey: handler must be a function')
      }
      if (gatedHandlers !== GATED_HANDLERS) {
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

    // Every tool the link offers, in the order of Penpa+'s mode list. `labels` are the English names Penpa+'s own menus give it.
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
      return PenpaText.modes.EN.map((name, i) => ({
        name, label: PenpaText.modes[UserSettings.app_language][i], chosen: pu.tab_set.includes(name)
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

    // Removes the Penpa+ settings this browser saved, as Penpa+'s "Saved Settings: Clear cookies" does. The open page keeps its values; the next load starts from the defaults.
    clearSavedSettings () {
      boardCanvas()
      requireSetterPage('clearSavedSettings')
      UserSettings.clearSettings(true)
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

    // Every setting of the fixed list by name: a boolean, or the number Penpa+'s own control holds. `theme` is read here too,
    // but set with `setTheme`.
    getSettings () {
      boardCanvas()
      const listed = Object.fromEntries(Object.entries(SETTINGS).map(([name, allowed]) =>
        [name, allowed === BOOLEAN ? Boolean(UserSettings[name]) : UserSettings[name]]))
      return { ...listed, theme: UserSettings.color_theme === THEME_DARK ? 'dark' : 'light' }
    },

    getPuzzleSettings () {
      boardCanvas()
      return Object.keys(SETTINGS).filter((name) => SETTING_GENRES[name]?.() ?? true)
    },

    // Saves the setting in the settings store, but for draw_edges, which a link sets and nothing saves. conflict_detection 2 is
    // kept per puzzle (see CONFLICT_OFF_FLAG).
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
      UserSettings.save(name)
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

    // Resolves true once the write has finished, or false, writing nothing, when Penpa+ would not save it (`saveProgressNow`,
    // progress_autosave.js).
    async saveProgress () {
      boardCanvas()
      return saveProgressNow()
    },

    // For a page whose own question the solver has just answered, so that the browser does not ask about the same changes.
    agreeToLoseUnsaved () { agreeToLoseUnsaved() },

    // Removes this puzzle's saved progress and stops Penpa+ saving it again until the page reloads, as Penpa+'s "Clear this
    // puzzle" does. A puzzle with no link data was never saved.
    // PenpaProgress.clearPuzzle does not wait for localforage's removal, so this waits for it itself.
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
      // A polygon stays open between clicks, so `drawing` outlives the click that set it and the new tool would read it.
      // Ending it is what Penpa+'s closing click does: the vertex that follows the pointer goes, then `drawing`.
      const now = pu.mode[pu.mode.qa]
      const isOtherTool = now.edit_mode !== mode || rememberedSubmode(now[mode]?.[0]) !== submode
      if (isOtherTool) {
        pu.stop_picking()
      }
      if (pu.drawing && isOtherTool) {
        if (now.edit_mode === 'special' && now.special[0] === 'polygon') {
          pu[pu.mode.qa].polygon.slice(-1)[0]?.pop()
        }
        pu.drawing = false
        pu.last = -1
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
    },

    mount (container) {
      if (!(container instanceof HTMLElement)) {
        throw new TypeError('engine.mount: container must be an element')
      }
      const canvas = boardCanvas()
      container.appendChild(pu.obj)
      canvas.addEventListener('pointerdown', (event) => {
        // Penpa+ ignores the middle button, so it is no press.
        if (event.button !== 1 && pu.last_press !== null) {
          pu.last_press = null
          queueChange()
        }
      })
      fixPointerOffset(canvas)
      document.body.classList.add('engine-mounted')
    },

    // A finger that drags on the board, at places in the viewport: `pressBoard`, any number of `dragBoard`, then `releaseBoard`, or
    // `takeBackPress`, which leaves the board, the history and the selection as they were before the press. The layer drawn on, and
    // whether the press lands on a cell, an edge or a corner, are the open tool's. Returns false, pressing nothing, while the
    // solver's pause covers the board.
    pressBoard ({ x, y }) {
      boardCanvas()
      if (engine.getTimer().covered) {
        return false
      }
      fingerOnBoard('down_left', x + window.scrollX, y + window.scrollY)
      return true
    },

    // A finger lifted where it landed, by the Tap rule (GLOSSARY.md). Returns false, marking nothing, while the solver's pause covers
    // the board.
    tapBoard ({ x, y }) {
      boardCanvas()
      if (engine.getTimer().covered) {
        return false
      }
      tapOnBoard(x + window.scrollX, y + window.scrollY)
      return true
    },

    // The board is drawn once however many places the finger passed.
    dragBoard (places) {
      boardCanvas()
      let isStale = false
      pu.redraw = () => { isStale = true }
      try {
        places.forEach(({ x, y }) => fingerOnBoard('move', x + window.scrollX, y + window.scrollY))
      } finally {
        delete pu.redraw // Puzzle's own shows again
      }
      if (isStale) {
        pu.redraw()
      }
    },

    releaseBoard ({ x, y }) {
      boardCanvas()
      fingerOnBoard('up', x + window.scrollX, y + window.scrollY)
    },

    takeBackPress () {
      boardCanvas()
      pu.take_back_finger()
    },

    // Picking: each press adds its cell to the selection or takes it out, and a drag does the same to every cell it touches. It
    // starts with a press at a place in the viewport, whose cell joins the selection, and ends with the cells still selected on
    // `stopPicking`, an entry, an erase, another tool, or the release that leaves no cell selected. `takeBackPress` takes back
    // its start too. Returns false, starting nothing, off every cell, while the solver's pause covers the board, and in a tool
    // that `canPickCells` refuses.
    startPicking ({ x, y }) {
      boardCanvas()
      if (engine.getTimer().covered || !selectsManyCells()) {
        return false
      }
      fingerOnBoard('hold', x + window.scrollX, y + window.scrollY)
      return pu.picks_cells
    },

    stopPicking () {
      boardCanvas()
      pu.stop_picking()
    },

    isPicking () {
      boardCanvas()
      return pu.picks_cells
    },

    // How many cells are selected, in a tool that selects them (edges and corners too, in a puzzle that has them on).
    countSelected () {
      boardCanvas()
      return isSelectingTool() ? pu.selection.length : 0
    },

    canPickCells () {
      boardCanvas()
      return selectsManyCells()
    },

    // Whether two places in the viewport have the same cell nearest them.
    isSameCell (a, b) {
      const { left, top } = boardCanvas().getBoundingClientRect()
      const cells = pu.point.filter((point) => point?.type === 0)
      const nearest = ({ x, y }) => cells.reduce(([least, at], cell) => {
        const far = (left + cell.x - x) ** 2 + (top + cell.y - y) ** 2
        return far < least ? [far, cell] : [least, at]
      }, [Infinity, null])[1]
      return nearest(a) === nearest(b)
    },

    ignoreChangesIn (node) {
      if (!(node instanceof Node)) {
        throw new TypeError('engine.ignoreChangesIn: node must be a DOM node')
      }
      uiNodes.add(node)
    },

    // Gives each of Penpa+'s own parts of the page `data-part` with its id as the name, so an outside reader keeps the name when
    // the id changes (GLOSSARY.md, Public names). A part this page lacks is skipped; live/public-names.live.mjs counts them.
    namePublicParts () {
      name_public_parts(PUBLIC_PART_IDS)
    },

    CELL_SIZE_RANGE,

    SURFACE_COLOURS,

    setCellSize (px) {
      if (!Number.isInteger(px) || px < CELL_SIZE_RANGE.min || px > CELL_SIZE_RANGE.max) {
        throw new RangeError(`engine.setCellSize: px must be a whole number from ${CELL_SIZE_RANGE.min} to ${CELL_SIZE_RANGE.max}, got ${String(px)}`)
      }
      boardCanvas()
      if (px <= CELL_SIZE_MAX) {
        UserSettings.displaysize = px
      } else {
        // The setter clamps with a message, so a larger size is stored in its `_displaysize` and the grid redrawn as
        // the setter does. The setter's other step, copying the size into the hidden `nb_size3` inputs, is skipped.
        UserSettings._displaysize = px
        redraw_grid()
      }
      cropBlankRing()
    },

    setCropWanted (wanted) {
      boardCanvas()
      isCropWanted = Boolean(wanted) && !setterPage
      cropBlankRing()
    },

    // Trims the blank half cell round a square grid to `px`, or to a grid point's reach and some air if that is more; a grid with a given on its outer edge keeps it all.
    setMarginKept (px) {
      requirePositiveNumber('setMarginKept', 'px', px)
      boardCanvas()
      keptMarginPx = px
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

    // The whole canvas, a cropped ring and margin included, in viewport px, and how many pixels it holds.
    getCanvasBox () {
      const canvas = boardCanvas()
      const { left, top, width, height } = canvas.getBoundingClientRect()
      return { left, top, width, height, pixels: canvas.width * canvas.height }
    },

    // The cursor's cell and its box in viewport px; null when the cursor is on an edge or a corner, or names no point (a board with
    // no cells).
    // The cursor is `pu.cursol`, a point id, and the canvas is drawn 1 CSS px per canvas px (see fixPointerOffset).
    getFocusRect () {
      boardCanvas()
      const cell = pu.point[pu.cursol]
      if (!cell || cell.type !== 0) {
        return null
      }
      return { cell: pu.cursol, ...inViewport(cellBox(pu.cursol)) }
    },

    // Whether the grid's cells are squares in rows and columns (square, sudoku and kakuro grids): only there does Penpa+
    // draw an Alt-drag rectangle or offer Sudoku's corner marks.
    hasSquareCells () {
      boardCanvas()
      return pu.grid_is_square()
    },

    // The x of each column's centre, left to right, and the y of each row's, top to bottom, in viewport px, for a square-cell grid;
    // null for any other (`getGridArea` serves those). Outside-clue margins are not rows or columns, a cell taken out of the grid
    // leaves its row and column in place, and a blank ring `cropBlankRing` has hidden is left out. With `framedOnly`, only those
    // inside the thick frame; all of them when no thick frame is drawn.
    // The grid's cells are `pu.point` ids `row * pu.nx0 + column`, inside PENPA_MARGIN_CELLS and `pu.space` on each side,
    // as `reset_frame` lays it out. `pu.centerlist` is read only for a cell beyond that range, which Box mode put back into the
    // blank space and the saved list keeps: the range grows to hold it. Box mode reorders and thins the list inside the range,
    // so a cell there is not read.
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

    // How large the grid points are drawn, against the size that grows with the cell.
    setPointScale (scale) {
      requirePositiveNumber('setPointScale', 'scale', scale)
      boardCanvas()
      pointScale = scale
      pu.redraw()
      cropBlankRing()
    },

    // In canvas px, 0 with no points drawn.
    getPointReach () {
      boardCanvas()
      return squarePointReach()
    },

    // How far in from the shown board's edge the puzzle as given (the thick frame, or a given beyond it) sits, in canvas px, the smallest of
    // the four sides; 0 on a grid with no such frame. It is at least Penpa+'s own margin of half a cell, unless a given reaches into that: a
    // mark on the frame takes half a cell round its point, whatever its drawn size, but for an X, which takes nothing. Nothing the solver
    // draws changes it. An outside-clue margin counts as blank here, though `cropBlankRing` keeps it; a blank ring the crop leaves in
    // view, for a solver's entry in it, does not.
    getFrameGap () {
      const frame = ringFrame()
      if (!frame) {
        return 0
      }
      const { box } = ringAround(frame, [pu.pu_q])
      const { width, height } = boardCanvas().getBoundingClientRect()
      const marks = givenMarksOnFrame(frame)
      const reach = cellWidth() / 2
      const [left, top, right, bottom] = [
        Math.min(box.left, ...marks.map(({ x }) => x - reach)), Math.min(box.top, ...marks.map(({ y }) => y - reach)),
        Math.max(box.right, ...marks.map(({ x }) => x + reach)), Math.max(box.bottom, ...marks.map(({ y }) => y + reach))
      ]
      const uncroppedPx = Math.max(0, blankRingDepth([pu.pu_q]) - croppedCells) * cellWidth()
      return Math.max(0, Math.min(left, top, width - right, height - bottom) - croppedPx - uncroppedPx)
    },

    // Draws again on `canvas`, made the board's size and otherwise clear, what a page's own layer over the canvas would hide: each X on or
    // beyond the thick frame, and each number and symbol of the solver's there, which may be black, on a white ground close round it.
    // Returns whether there is any.
    drawFrameMarks (canvas) {
      boardCanvas()
      const frame = ringFrame()
      if (!frame) {
        return false
      }
      const outside = (feature, isKept = () => true) =>
        Object.fromEntries(Object.entries(feature).filter(([key, value]) => !key.includes(',') && isKept(value) && isOnOrBeyondFrame(frame, pu.point[key])))
      const isCross = (value) => value === CROSS_STYLE
      // As Penpa+'s `draw` chooses them.
      const layers = pu.mode.qa === 'pu_q' && !UserSettings.show_solution ? ['pu_q'] : ['pu_q', 'pu_a']
      const crosses = Object.fromEntries(layers.map((layer) => [layer, { line: outside(pu[layer].line, isCross), lineE: outside(pu[layer].lineE, isCross) }]))
      const { number, numberS, symbol } = pu.pu_a
      const marks = layers.includes('pu_a') ? { number: outside(number), numberS: outside(numberS), symbol: outside(symbol) } : {}
      const holdsAny = (features) => Object.values(features).some((feature) => Object.keys(feature).length > 0)
      if (!holdsAny(marks) && !Object.values(crosses).some(holdsAny)) {
        return false
      }
      const ctx = boardSizedContext(canvas)
      if (holdsAny(marks)) {
        withFields(pu, { ctx, pu_a: marks }, () => {
          pu.draw_symbol('pu_a', 1)
          pu.draw_number_circle('pu_a')
          pu.draw_symbol('pu_a', 2)
          pu.draw_number('pu_a')
        })
        const { width, height } = boardCanvas().getBoundingClientRect()
        const ground = boardSizedContext(markGround)
        ground.drawImage(canvas, 0, 0, width, height)
        ground.globalCompositeOperation = 'source-in'
        ground.fillStyle = Color.WHITE
        ground.fillRect(0, 0, width, height)
        ctx.globalCompositeOperation = 'destination-over'
        for (let i = 0; i < MARK_GROUND_STAMPS; i++) {
          const turn = 2 * Math.PI * i / MARK_GROUND_STAMPS
          ctx.drawImage(markGround, MARK_GROUND_PX * Math.cos(turn), MARK_GROUND_PX * Math.sin(turn), width, height)
        }
        ctx.globalCompositeOperation = 'source-over'
      }
      withFields(pu, { ctx, ...crosses }, () => layers.forEach((layer) => pu.draw_line(layer)))
      return true
    },

    // The rows and columns the board marks, as `getGridAxes` gives them, each once: those the selection touches in a tool that
    // selects cells, else those of the cell (or the cells round the edge or corner) the last press snapped to. `cells` are the
    // marked cells, as the viewport px of each one's column and row. Null for a grid that is not square.
    getMarkedAxes () {
      const canvas = boardCanvas()
      if (!pu.grid_is_square()) {
        return null
      }
      const origin = canvas.getBoundingClientRect()
      const ids = isSelectingTool() ? pu.selection : pu.last_press !== null ? [pu.last_press] : []
      const cells = ids.flatMap(cellsTouching)
      const marked = (at, from) => [...new Set(cells.map(([column, row]) => at(pu.point[row * pu.nx0 + column])))].sort((a, b) => a - b).map((v) => from + v)
      const own = [...new Map(cells.map(([column, row]) => [`${column},${row}`, { column: origin.left + pu.point[row * pu.nx0 + column].x, row: origin.top + pu.point[row * pu.nx0 + column].y }])).values()]
      return { columns: marked((p) => p.x, origin.left), rows: marked((p) => p.y, origin.top), cells: own }
    },

    // The grid's bounding box in viewport px, from the boxes of its cells (no margins), for the reference band grid of a grid that is
    // not square. `cellWidth` is the side of a square of the mean cell's area, since `pu.size` is a cell's width on some grid types only.
    // It reads `pu.centerlist`, so a cell Box mode has taken out of the list at the grid's edge shrinks the box.
    getGridArea () {
      boardCanvas()
      const { left, top, right, bottom } = inViewport(unionOf(pu.centerlist.map(cellBox)))
      const cellArea = (id) => {
        const corners = pu.point[id].surround.map((s) => pu.point[s])
        const twiceArea = corners.reduce((sum, p, i) => { const q = corners[(i + 1) % corners.length]; return sum + p.x * q.y - q.x * p.y }, 0)
        return Math.abs(twiceArea) / 2
      }
      const meanArea = pu.centerlist.reduce((sum, id) => sum + cellArea(id), 0) / pu.centerlist.length
      return { left, top, right, bottom, cellWidth: Math.sqrt(meanArea) }
    },

    // The y, in viewport px, of the first canvas row at or above the grid's top that holds drawn ink, such as the outer half of a
    // thick border line or a clue outside the grid; the grid's top with none. A transparent or near-white pixel is paper.
    getGridInkTop () {
      const area = engine.getGridArea()
      const canvas = boardCanvas()
      const origin = canvas.getBoundingClientRect()
      // Penpa+ draws at the screen's pixel ratio.
      const scale = canvas.width / origin.width
      const left = Math.max(0, Math.round((area.left - origin.left) * scale))
      const width = Math.round((area.right - area.left) * scale)
      const height = Math.round((area.top - origin.top) * scale)
      if (width <= 0 || height <= 0) {
        return area.top
      }
      const { data } = canvas.getContext('2d').getImageData(left, 0, width, height)
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] > INK_ALPHA && Math.min(data[i], data[i + 1], data[i + 2]) < PAPER_LEVEL) {
          return origin.top + Math.floor(i / 4 / width) / scale
        }
      }
      return area.top
    },

    // The y of each row of a ROW_NUMBERED_GRIDS grid, in viewport px, top to bottom; null for any other grid (`getGridArea` and
    // `getGridAxes` serve those). A cell's y is the middle of its box: an up and a down triangle of one row differ in their
    // centroids, not in their boxes.
    // It reads `pu.centerlist`, so a row whose every cell Box mode has taken out of the list is missing.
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

    // `reserved()` is the px the page takes out of the box's width, and out of its height, round a board at the size drawn now;
    // it grows with the size.
    fitBoard (w, h, reserved = () => 0) {
      requirePositiveNumber('fitBoard', 'w', w)
      requirePositiveNumber('fitBoard', 'h', h)
      const canvas = boardCanvas()
      const fits = () => {
        const r = visibleBoardSize(canvas)
        const taken = reserved()
        return r.width + taken <= w + FIT_TOLERANCE_PX && r.height + taken <= h + FIT_TOLERANCE_PX
      }
      cropBlankRing()
      const drawn = visibleBoardSize(canvas)
      if (!drawn.width || !drawn.height) {
        throw new Error('engine.fitBoard: the board is not drawn')
      }
      // Every size tried below is a draw of the board, so a fit of the same board into the same box as the last one tries none.
      const fitOf = (size) => [w, h, reserved(), UserSettings.displaysize, size.width, size.height, pu.gridtype, pu.nx, pu.ny].join()
      if (fitOf(drawn) === lastFit) {
        return UserSettings.displaysize
      }
      // `pu.size` is the cell size the canvas is drawn at, which `UserSettings.displaysize` need not be.
      const taken = reserved()
      let px = Math.floor(Math.min(w / ((drawn.width + taken) / pu.size), h / ((drawn.height + taken) / pu.size)))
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
      lastFit = fitOf(visibleBoardSize(canvas))
      return px
    },

    // `columns` and `rows` count blank ones too. `add` and `remove` are null when `changeSize` allows them, else why not;
    // `unavailable` says why no side can change (the grid is not square), and `columns` and `rows` are null then.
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

    // What the board measures: `{ columns, rows }`, or `{ grid, side }` with the grid type's name where it has no columns and rows.
    getBoardSize () {
      const { columns, rows } = engine.getSizeChanges()
      return columns === null ? { grid: GRID_TYPES[pu.gridtype].label, side: pu.nx } : { columns, rows }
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
      // Penpa+'s Change Size buttons call `resize_top` and its siblings; 'white' makes the row blank board outside
      // the grid (`pu.space`), and a removal takes only such a row.
      const before = engine.getOriginalPuzzleId()
      pu[penpaSideOf(side).resize](change, 'white')
      rememberOriginalPuzzleId(before)
    },

    // A key for the open puzzle that the solver's progress never changes, so a history copy of its link (which carries the
    // progress) has the same key. Two puzzles that differ only in the grid lines the setter erased share one key.
    // Erased grid lines are left out, since Penpa+ keeps the solver's erasures among the givens.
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

    // Plain text, as the link carries it.
    getInfo () {
      boardCanvas()
      const { title, author, rules } = pu.share_info
      return { title, author, rules }
    },

    // The board as a picture, on white: a Blob of the `format`, 'png' or 'svg'. `crop` cuts it to what is drawn, and `heading`
    // (the title and author) and `rules` add that text to it. Rejects, with a message for the page to show, when it cannot.
    getPicture (options) {
      return boardPicture(options)
    },

    hasBackgroundImage () {
      boardCanvas()
      return Boolean(pu.bg_image_data.url)
    },

    // Whether the grid reads as Sudoku text: a Square or Sudoku one.
    hasSudokuText () {
      boardCanvas()
      requireSetterPage('hasSudokuText')
      return SUDOKU_GRIDS.includes(pu.gridtype)
    },

    // The first row and column inside the blank border, counted from 1 as the board is drawn.
    getSudokuStart () {
      requireSudokuGrid('getSudokuStart')
      return { row: blankBorder('top') + 1, column: blankBorder('left') + 1 }
    },

    // Puts the digits of `text` on the layer being edited, from `start` (`getSudokuStart`'s when left out), as one undo step.
    // `skipped` counts the cells left for their given. A refused text changes nothing.
    importSudokuText (text, start) {
      requireSudokuGrid('importSudokuText')
      const { rows, message } = parseSudokuText(text)
      if (message) {
        return { imported: false, message }
      }
      const area = sudokuArea(start)
      if (area.message) {
        return { imported: false, message: area.message }
      }
      const width = Math.max(...rows.map((line) => line.length))
      if (rows.length > area.cells.length || width > area.cells[0].length) {
        return { imported: false, message: `The grid is too small: the text needs ${rows.length} rows and ${width} columns from row ${area.row}, column ${area.column}.` }
      }
      const skipped = writeSudoku(rows, area.cells)
      pu.redraw()
      SavedPuzzles.keep()
      return { imported: true, skipped }
    },

    // The digits of the layer being edited as one line, 0 for an empty cell: the largest square, to 9x9, from `start`.
    exportSudokuText (start) {
      requireSudokuGrid('exportSudokuText')
      const area = sudokuArea(start)
      if (area.message) {
        return { message: area.message }
      }
      const side = Math.min(SUDOKU_MAX_SIDE, area.cells.length, area.cells[0].length)
      const layer = pu[pu.mode.qa]
      const digits = area.cells.slice(0, side).flatMap((line) => line.slice(0, side)).map((id) => {
        const entry = layer.number[id]
        const value = !entry || SMALL_MARK_SUBMODES.has(entry[2]) ? '' : String(entry[0])
        // Penpa+ writes 0 for a clue that is no digit or letter, such as "?".
        return /^[A-Za-z0-9]+$/.test(value) ? value : '0'
      })
      if (digits.some((digit) => digit.length > 1)) {
        return { message: 'A cell holds more than one character, so the grid does not fit a line.' }
      }
      return { text: digits.join(''), side, row: area.row, column: area.column }
    }
  }

  window.engine = engine
})()
