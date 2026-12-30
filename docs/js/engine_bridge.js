// The solve UI's only door to Penpa+'s engine: the global `engine`. docs/ui/ never names `pu`, `UserSettings` or a legacy
// element id; this file does. It must load after general.js and before main.js's onload runs boot().
/* global PROGRESS_SAVE_FAILED, readStoredProgress, progressUnread, dropFailedLink, CONFLICT_ON, CONFLICT_OFF_THIS_PUZZLE,
   CONFLICT_OFF_ALL, engineCalls -- progress_autosave.js, class_p.js, settings.js, general.js and engine_calls.js define them */
(function () {
  'use strict'

  const { engine, addToEngine } = engineCalls(
    ['bridge', 'ink', 'clock', 'tools', 'board', 'grid', 'setter', 'links', 'picture', 'sudoku'],
    (whole) => {
      window.engine = whole
      // Only with a whole Bridge: without it boot() runs plain, and still makes the blank board Penpa+'s handlers need.
      window.aroundBoot = aroundBoot
    })
  // What the topic files (engine_bridge_*.js, loaded straight after this one) take from each other. A name of a later file is
  // read off it when a call runs.
  const engineParts = window.engineParts = { engine, addToEngine, bootState: { done: false, solvedWhileBooting: false } }
  const { bootState } = engineParts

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

  // All are defined before the first frame by the script live/build-solve.mjs puts in solve.html's head.
  // `setterPage` is edit.html's: it keeps an edit link in Edit mode, with the solver's clock, solved state, saved progress and crop off.
  const { THEME_CHOICES, systemDark, themeChoice, shownTheme, hasPuzzleData, setterPage } = window.solvePage
  const THEMES = { light: THEME_LIGHT, dark: THEME_DARK }

  // Penpa+'s theme setter redraws the board; the choice itself is the store's `theme`.
  function applyTheme (theme) {
    UserSettings.color_theme = THEMES[theme]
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
  function aroundBoot (boot) {
    if (!hasPuzzleData()) {
      document.body.classList.add('engine-no-puzzle')
      // Penpa+'s own handlers (a click anywhere, saving on unload) need its blank board, so boot() makes it as usual
      // and the CSS keeps it hidden. Nothing here waits on it: `ready` never settles.
      return boot()
    }
    if (!setterPage) {
      engineParts.holdClockWhenSolved()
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
      bootState.done = true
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
      if (bootState.solvedWhileBooting || localStorage.getItem(engineParts.solvedKey())) {
        engineParts.latchSolved()
        sw_timer.pause()
      }
      engineParts.waitForShowIfHidden()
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
        engineParts.cropBlankRing()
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

  const ENGINE_EVENTS = ['change', 'timer', 'solved', 'systemTheme', 'saveFailed']
  const systemThemeHandlers = new Set()
  systemDark.addEventListener('change', () => {
    if (themeChoice() !== 'system') {
      return
    }
    // Before boot() is done there is no board to draw, and boot() applies the theme itself.
    if (bootState.done) {
      applyTheme(shownTheme())
    }
    systemThemeHandlers.forEach((handler) => handler())
  })

  // Also their keys in `pu.share_info`.
  const SHARE_FIELDS = ['title', 'author', 'source', 'rules', 'message']
  function requireSetterPage (call) {
    if (!setterPage) {
      throw new Error(`engine.${call}: only the Setter page has it`)
    }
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

  Object.assign(engineParts, {
    SURFACE_COLOURS,
    SHARE_FIELDS,
    setterPage,
    withFields,
    requirePositiveNumber,
    noPuzzle,
    boardCanvas,
    isSelectingTool,
    selectsManyCells,
    queueChange,
    requireSetterPage,
    linkLines
  })

  addToEngine('bridge', {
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
        croppedCells: engineParts.croppedCells(),
        // Penpa+'s popups are SweetAlert2's.
        penpaDialogOpen: Swal.isVisible(),
        held: engineParts.isHeld(),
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
        engineParts.solvedHandlers.add(handler)
      } else if (event === 'timer') {
        boardCanvas()
        if (!engineParts.timerHandlers.size) {
          engineParts.TIMER_EVENTS.forEach((name) => sw_timer.addEventListener(name, engineParts.wakeTimerHandlers))
        }
        engineParts.timerHandlers.add(handler)
      } else {
        changeHandlers.add(handler)
      }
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

    setTheme (choice) {
      if (!THEME_CHOICES.includes(choice)) {
        throw new RangeError(`engine.setTheme: theme must be one of ${THEME_CHOICES.join(', ')}, got ${String(choice)}`)
      }
      boardCanvas()
      settingsStore.set('theme', choice === 'system' ? undefined : choice)
      applyTheme(shownTheme())
    },

    // Removes the Penpa+ settings this browser saved, as Penpa+'s "Saved Settings: Clear cookies" does. The open page keeps its values; the next load starts from the defaults.
    clearSavedSettings () {
      boardCanvas()
      requireSetterPage('clearSavedSettings')
      UserSettings.clearSettings(true)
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
      localStorage.removeItem(engineParts.solvedKey())
      const hash = PenpaProgress.getHash(pu.url)
      await SolveProgress.remove(hash)
      await UnsolvedPuzzles.forget(hash)
      await PenpaProgress.clearPuzzle(hash)
      if (await PenpaProgress.canSaveProgress()) {
        await localforage.removeItem(hash)
      }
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

    SURFACE_COLOURS,

    // Plain text, as the link carries it.
    getInfo () {
      boardCanvas()
      const { title, author, rules } = pu.share_info
      return { title, author, rules }
    }
  })
})()
