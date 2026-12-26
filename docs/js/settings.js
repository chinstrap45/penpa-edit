/* Penpa+'s settings. */
/* global advancecontrol_onoff, infoMsg, panel_onoff, style_tag_cache, trans, tinycolor, Color, PenpaText */

// index.html's page alone has Penpa+'s controls; solve.html and edit.html are built without them (#923). The engine's files touch
// a control only through hasPenpaControls(), setControl or Puzzle.host, and what a control held that the engine reads lives on Puzzle or in the
// tool table.
// eslint-disable-next-line no-unused-vars -- read by the engine's other files
function hasPenpaControls () {
  return document.getElementById('tool-holder') !== null
}
function setControl (id, property, value) {
  const control = document.getElementById(id)
  if (control) {
    control[property] = value
  }
}
function setControlDisplay (id, display) {
  const control = document.getElementById(id)
  if (control) {
    control.style.display = display
  }
}

/* eslint-disable no-unused-vars */
const THEME_LIGHT = 1
const THEME_DARK = 2
const SUDOKU_CENTRE_AUTO = 1
const SUDOKU_CENTRE_LARGE = 2
const SUDOKU_CENTRE_SMALL = 3
const STAR_DOTS_HIGH = 1
const STAR_DOTS_LOW = 2
const STAR_DOTS_DISABLED = 3
/* eslint-enable no-unused-vars */
const CONFLICT_OFF_ALL = 3 // caneff: the one conflict_detection value that is saved

/**
 * Helper that attempts to parse the value as a boolean flag (true/false) to make the settings
 * code more concise.
 *
 * @param {any} value
 */
function parseBooleanish (value) {
  if (!value) { return false }

  if (typeof value === 'string') {
    if (value === 'true' || value === '1') { return true }
    if (value === 'false' || value === '0' || value === '') { return false }
  } else if (typeof value === 'number') {
    return value > 0
  }

  return Boolean(value)
}

const UserSettings = {
  // Do responsive layout for wider screens
  _responsive_mode: 1,
  set responsive_mode (newMode) {
    const modeInt = newMode ? parseInt(newMode, 10) : 1
    this._responsive_mode = modeInt

    const verb = (modeInt === 2 || modeInt === 3) ? 'add' : 'remove'
    const flipVerb = (modeInt === 3) ? 'add' : 'remove'
    const streamVerb = (modeInt === 4) ? 'add' : 'remove'
    const appContainer = document.getElementById('app-container')
    appContainer?.classList[verb]('responsive')
    appContainer?.classList[flipVerb]('responsive-flip')
    appContainer?.classList[streamVerb]('streaming-mode')
    setControl('responsive_settings_opt', 'value', modeInt)

    this.attemptSave('responsive_mode')
  },
  get responsive_mode () {
    return this._responsive_mode
  },

  // Toggle timer bar visibility
  _timerbar_status: 1,
  set timerbar_status (newValue) {
    const valueInt = newValue ? parseInt(newValue, 10) : 1
    this._timerbar_status = valueInt

    setControl('timer_bar_opt', 'value', valueInt)
    document.getElementById('stop_watch').style.display = (valueInt === 2) ? 'none' : 'block'
    this.attemptSave('timerbar_status')
  },
  get timerbar_status () {
    return this._timerbar_status
  },

  _auto_save_history: false,
  set auto_save_history (newValue) {
    this._auto_save_history = newValue === '1' || newValue === 'true' || newValue === true
    setControl('auto_save_history_opt', 'value', this._auto_save_history ? '1' : '0')
    this.attemptSave('auto_save_history')
  },
  get auto_save_history () {
    return this._auto_save_history
  },

  // Toggle mouse middle button settings
  _mousemiddle_button: 1,
  set mousemiddle_button (newValue) {
    const valueInt = newValue ? parseInt(newValue, 10) : 1
    this._mousemiddle_button = valueInt

    setControl('mousemiddle_settings_opt', 'value', valueInt)
    this.attemptSave('mousemiddle_button')
  },
  get mousemiddle_button () {
    return this._mousemiddle_button
  },

  // Toggle language
  _language: 'EN',
  set app_language (newValue) {
    this._language = newValue

    setControl('language_opt', 'value', newValue)
    trans()
    this.attemptSave('app_language')
  },
  get app_language () {
    return this._language
  },

  // Conflict detection
  _conflict_detection: 1,
  set conflict_detection (newValue) {
    const valueInt = newValue ? parseInt(newValue, 10) : 1
    this._conflict_detection = valueInt

    setControl('conflict_detection_opt', 'value', valueInt)

    this.attemptSave('conflict_detection')

    pu.redraw()
  },
  get conflict_detection () {
    return this._conflict_detection
  },
  get show_conflicts () {
    return this._conflict_detection > 1
  },

  // Check conflicts on pencil marks
  _check_pencil_marks: false,
  set check_pencil_marks (newValue) {
    this._check_pencil_marks = parseBooleanish(newValue)
    setControl('check_pencil_marks_opt', 'value', this._check_pencil_marks ? '1' : '0')
    if (window.pu) { pu.redraw() }
    this.attemptSave('check_pencil_marks')
  },
  get check_pencil_marks () {
    return this._check_pencil_marks
  },

  // Star Battle Dot handling
  _starbattle_dots: 1,
  set starbattle_dots (newValue) {
    const valueInt = newValue ? parseInt(newValue, 10) : 1
    this._starbattle_dots = valueInt

    setControl('starbattle_settings_opt', 'value', valueInt)
    this.attemptSave('starbattle_dots')
  },
  get starbattle_dots () {
    return this._starbattle_dots
  },

  // Surface Second Color handling
  _secondcolor: 2,
  set secondcolor (newValue) {
    const valueInt = newValue ? parseInt(newValue, 10) : 2
    this._secondcolor = valueInt

    setControl('secondcolor_settings_opt', 'value', valueInt)
    this.attemptSave('secondcolor')
  },
  get secondcolor () {
    return this._secondcolor
  },

  // Sudoku number size handling
  _sudoku_normal_size: 1,
  set sudoku_normal_size (newValue) {
    const valueInt = newValue ? parseInt(newValue, 10) : 1
    this._sudoku_normal_size = valueInt

    setControl('sudoku_settings_normal_opt', 'value', valueInt)
    this.attemptSave('sudoku_normal_size')
  },
  get sudoku_normal_size () {
    return this._sudoku_normal_size
  },
  get sudoku_normal_bottom () {
    return this._sudoku_normal_size === 2
  },

  _sudoku_centre_size: 1,
  set sudoku_centre_size (newValue) {
    const valueInt = newValue ? parseInt(newValue, 10) : 1
    this._sudoku_centre_size = valueInt

    setControl('sudoku_settings_opt', 'value', valueInt)
    this.attemptSave('sudoku_centre_size')
  },
  get sudoku_centre_size () {
    return this._sudoku_centre_size
  },

  _outline_text: false,
  set outline_text (newValue) {
    this._outline_text = parseBooleanish(newValue)
    setControl('outline_text_opt', 'value', this._outline_text ? '1' : '0')
    if (window.pu) { pu.redraw() }
    this.attemptSave('outline_text')
  },
  get outline_text () {
    return this._outline_text
  },

  _custom_colors_on: false,
  set custom_colors_on (newValue) {
    const stringValue = String(newValue)
    const valueInt = (stringValue === 'true' || stringValue === '2') ? 2 : 1

    this._custom_colors_on = (valueInt === 2)

    if (this._custom_colors_on) {
      // On
      const mode = pu.mode[pu.mode.qa].edit_mode
      pu.mode_set(mode) // Update mode UI, including custom color selector
    } else {
      // Off
      setControlDisplay('style_special', 'none')
    }
    setControl('custom_color_opt', 'value', valueInt)

    pu.redraw()
  },
  get custom_colors_on () {
    return this._custom_colors_on
  },

  // Setting to ignore all
  _ignore_line_style: false,
  set ignore_line_style (newValue) {
    this._ignore_line_style = parseBooleanish(newValue)
    setControl('ignore_line_style_opt', 'value', this._ignore_line_style ? '1' : '0')
    this.attemptSave('ignore_line_style')
  },
  get ignore_line_style () {
    return this._ignore_line_style
  },

  // This setting is for whether the user wants local storage to be used at all, ever
  _local_storage: true,
  set local_storage (newValue) {
    const valueString = String(newValue)
    const valueInt = (valueString === 'true' || valueString === '1') ? 1 : 4

    this._local_storage = (valueInt === 1)

    setControl('allow_local_storage', 'value', valueInt)
    this.attemptSave('local_storage')
  },
  get local_storage () {
    return this._local_storage
  },

  // This setting is for whether the current puzzle should be saved
  _save_current_puzzle: undefined,
  set save_current_puzzle (newValue) {
    this._save_current_puzzle = newValue
  },
  get save_current_puzzle () {
    // Check if we explicitly set this puzzle to not allow saving to local storage.
    if (this._save_current_puzzle !== undefined) {
      return this._save_current_puzzle
    }

    // Default to whether saving is turned on in general.
    return this._local_storage
  },

  _reload_button: 2,
  set reload_button (newValue) {
    const valueString = String(newValue)
    let valueInt = 2

    if (valueString === 'ON' || valueString === 'true' || valueString === '1') { valueInt = 1 }

    this._reload_button = valueInt

    setControl('reload_button', 'value', valueInt)
    this.attemptSave('reload_button')
  },
  get reload_button () {
    return this._reload_button === 1
  },

  _shortcuts_enabled: 1,
  set shortcuts_enabled (newValue) {
    this._shortcuts_enabled = newValue

    setControl('enable_shortcuts_opt', 'value', newValue ? 1 : 2)
  },
  get shortcuts_enabled () {
    return this._shortcuts_enabled
  },

  _gridtype: 'square',
  set gridtype (newValue) {
    newValue = newValue || 'square'
    this._gridtype = newValue

    setControl('gridtype', 'value', newValue)
  },
  get gridtype () {
    return this._gridtype
  },

  // caneff: the Tab set this browser's user chose, which the settings keep; a link's own set is not one (#920)
  chosen_tab_set: [],
  // caneff: the Tab set is the open puzzle's, on Puzzle (#920); this name reads and writes it there.
  set tab_settings (newValue) {
    pu.tab_set = newValue || []
  },
  get tab_settings () {
    return globalThis.pu?.tab_set ?? []
  },

  _color_theme: THEME_LIGHT,
  _theme_urls: {
    1: './css/light_theme.css',
    2: './css/dark_theme.css'
  },
  set color_theme (newValue) {
    const valueInt = newValue ? parseInt(newValue, 10) : THEME_LIGHT
    if (this._color_theme === valueInt) { return } // avoid loading the theme css repeatedly

    this._color_theme = valueInt

    let themeStylesheet = this._theme_urls[valueInt]
    if (!themeStylesheet) { themeStylesheet = this._theme_urls[THEME_LIGHT] }

    setControl('theme_mode_opt', 'value', valueInt)
    if (style_tag_cache.color_theme) {
      style_tag_cache.color_theme.href = themeStylesheet
    } else {
      console.error('Could not find color theme stylesheet to change.')
    }

    if (window.pu) {
      pu.set_redoundocolor()
      pu.redraw()
    }
  },
  get color_theme () {
    return this._color_theme
  },

  _displaysize: 38,
  set displaysize (newValue) {
    let valueInt = newValue ? parseInt(newValue, 10) : 38

    if (valueInt > 90) {
      valueInt = 90
      infoMsg(PenpaText.get('display_size_max'))
    }
    if (valueInt < 12) {
      valueInt = 12
      infoMsg(PenpaText.get('display_size_min'))
    }

    this._displaysize = valueInt

    setControl('nb_size3', 'value', valueInt)
    setControl('nb_size3_r', 'value', valueInt)
    if (window.pu) { redraw_grid() }
  },
  get displaysize () {
    return this._displaysize
  },

  _draw_edges: false,
  set draw_edges (newValue) {
    this._draw_edges = newValue
    setControl('edge_button', 'textContent', PenpaText.get(newValue ? 'on' : 'off'))

    if (window.pu) {
      if (!newValue) {
        pu.cursol = pu.centerlist[0]
      }
      pu.type = pu.type_set()
      pu.redraw()
    }
  },
  get draw_edges () {
    return this._draw_edges
  },

  _show_solution: true,
  set show_solution (newValue) {
    this._show_solution = newValue
    setControl('visibility_button', 'textContent', PenpaText.get(newValue ? 'on' : 'off'))

    if (window.pu) {
      pu.redraw()
    }
  },
  get show_solution () {
    return this._show_solution
  },

  _shorten_links: false,
  set shorten_links (newValue) {
    this._shorten_links = parseBooleanish(newValue) // caneff: upstream PR 229 parsed the value but never stored it
    setControl('shorten_links_dropdown', 'value', this._shorten_links ? 1 : 0)
    setControl('auto_shorten_chk', 'checked', this._shorten_links ? 'checked' : null)
    this.attemptSave('shorten_links')
  },
  get shorten_links () {
    return this._shorten_links
  },

  /** @private Stored value for warn_long_links setting. */
  _warn_long_links: true,
  /**
     * When enabled, warn the user that the generated link may be too long and cause "URI too long"
     * error when attempting to visit as normal. Infrequent/new Penpa users may not know that this
     * issue can happen and requires working around via the "Load" button.
     *
     * @param {boolean} newValue New value to set.
     */
  set warn_long_links (newValue) {
    this._warn_long_links = parseBooleanish(newValue)
    setControl('warn_long_links_dropdown', 'value', this._warn_long_links ? 1 : 0)
    setControl('warn_long_links_chk', 'checked', this._warn_long_links ? 'checked' : null)
    this.attemptSave('warn_long_links') // caneff: upstream PR 229 never saved this setting, so OFF was lost on reload
  },
  get warn_long_links () {
    return this._warn_long_links
  },

  _panel_shown: false,
  set panel_shown (newValue) {
    if (newValue === undefined) { newValue = false }
    this._panel_shown = newValue

    setControl('panel_button', 'value', newValue ? 1 : 2)
    setControl('quick_panel_toggle', 'textContent', newValue ? PenpaText.get('on') : PenpaText.get('off'))

    panel_onoff()
  },
  get panel_shown () {
    return this._panel_shown
  },

  _quick_panel_btn: true,
  set quick_panel_button (newValue) {
    if (newValue === undefined) { newValue = false }
    this._quick_panel_btn = newValue

    setControl('quick_panel_dropdown', 'value', newValue ? 1 : 2)
    for (const id of ['quick_panel_toggle', 'quick_panel_toggle_label']) {
      document.getElementById(id)?.classList[newValue ? 'remove' : 'add']('is_hidden')
    }

    this.attemptSave('quick_panel_button')
  },
  get quick_panel_button () {
    return this._quick_panel_btn
  },

  _resize_whitespace: false,
  set resize_whitespace (newValue) {
    this._resize_whitespace = newValue
    setControl('resize_whitespace_button', 'textContent', PenpaText.get(newValue ? 'on' : 'off'))
  },
  get resize_whitespace () {
    return this._resize_whitespace
  },

  can_save: [
    'auto_save_history',
    'check_pencil_marks',
    'app_language',
    'conflict_detection',
    'custom_colors_on',
    'ignore_line_style',
    'local_storage',
    'mousemiddle_button',
    'outline_text',
    'quick_panel_button',
    'reload_button',
    'responsive_mode',
    'secondcolor',
    'shorten_links',
    'starbattle_dots',
    'sudoku_centre_size',
    'sudoku_normal_size',
    'timerbar_status',
    'warn_long_links'
  ],
  gridtype_size: [
    'gridtype',
    'displaysize'
  ],

  clearSettings: function () {
    const store = settingsStore.read();
    [...this.can_save, ...this.gridtype_size, 'tab_settings', 'shortcuts_enabled'].forEach(function (setting) {
      delete store.settings[setting]
    })
    settingsStore.write(store)
    infoMsg(PenpaText.get('clear_settings_message'))
  },

  _settingsLoaded: false,

  // caneff: a setter's save, held back until the saved settings are in, so a page's defaults cannot replace them.
  attemptSave: function (name) {
    if (this._settingsLoaded) {
      this.save(name)
    }
  },

  // caneff: the one save path, into the fork's settings store (#914). One setting at a time, so another tab's choices stay.
  save: function (name) {
    const store = settingsStore.read()
    if ([...this.can_save, 'shortcuts_enabled'].includes(name)) {
      // "Off for this puzzle" lasts no longer than the puzzle, so only "off for all" is kept.
      store.settings[name] = name === 'conflict_detection' && this[name] !== CONFLICT_OFF_ALL ? undefined : this[name]
    }
    // As Penpa+ does, the open puzzle's grid type, cell size and Tab set go with every save.
    if (this._settingsLoaded) {
      this.gridtype_size.forEach((setting) => {
        store.settings[setting] = this[setting]
      })
      // caneff: the set chosen here, not the open link's (#920)
      store.settings.tab_settings = this.chosen_tab_set
    }
    settingsStore.write(store)
  },

  loadFromCookies: function (load = 'others') {
    // caneff: upstream's name; the values come from the settings store (#914).
    const saved = settingsStore.read().settings
    const restore = function (setting) {
      if (saved[setting] !== undefined) {
        UserSettings[setting] = saved[setting]
      }
    }
    if (load === 'others') {
      this.can_save.forEach(restore)

      if (saved.tab_settings !== undefined) {
        UserSettings.tab_settings = saved.tab_settings
        this.chosen_tab_set = saved.tab_settings
        if (UserSettings.tab_settings.length > 0) {
          // document.getElementById('advance_button').value = "1";
          advancecontrol_onoff('url')
        }
      }

      this._settingsLoaded = true
    } else {
      this.gridtype_size.forEach(restore)
    }
  }
}

// The settings the engine reads, by the field that stores each and the name Puzzle reads it by (#1002). A store into the field,
// by a setter or past it, hands the value to the open puzzle at once.
const ENGINE_SETTINGS = Object.freeze({
  _color_theme: 'color_theme',
  _conflict_detection: 'show_conflicts',
  _custom_colors_on: 'custom_colors_on',
  _displaysize: 'displaysize',
  _draw_edges: 'draw_edges',
  _ignore_line_style: 'ignore_line_style',
  _panel_shown: 'panel_shown',
  _secondcolor: 'secondcolor',
  _shortcuts_enabled: 'shortcuts_enabled',
  _shorten_links: 'shorten_links',
  _starbattle_dots: 'starbattle_dots',
  _sudoku_centre_size: 'sudoku_centre_size'
})
for (const [field, name] of Object.entries(ENGINE_SETTINGS)) {
  let value = UserSettings[field]
  Object.defineProperty(UserSettings, field, {
    get: () => value,
    set: (next) => {
      value = next
      if (window.pu) {
        window.pu[name] = UserSettings[name]
      }
    }
  })
}

// The colour a new shape takes, which Penpa+ keeps in its picker; a page with no picker keeps it here (#923).
let colourPicked = null
function pickColour (colour) {
  if (hasPenpaControls()) {
    $('#colorpicker_special').spectrum('set', colour)
  } else {
    colourPicked = tinycolor(colour)
  }
}

// The sub-mode and style rows of the tool in use, which only index.html has.
const MODE_ROWS = ['line', 'lineE', 'number', 'symbol', 'special', 'cage', 'move', 'combi', 'sudoku']
const STYLE_ROWS = ['surface', 'line', 'lineE', 'wall', 'number', 'symbol', 'special', 'cage', 'combi', 'sudoku']
function showModeRows (mode) {
  if (!hasPenpaControls()) return
  for (const name of MODE_ROWS) setControlDisplay('mode_' + name, 'none')
  for (const name of STYLE_ROWS) setControlDisplay('style_' + name, 'none')
  setControlDisplay('orientation_button', 'none')
  setControlDisplay('mode_' + mode, 'inline-block')
  setControlDisplay('style_' + (mode === 'multicolor' ? 'surface' : mode), 'inline-block')
}

// The cover a paused puzzle draws over the board; general.js gives these to Puzzle.
// eslint-disable-next-line no-unused-vars
const pauseCover = {
  reset_pause_layer () {
    const cover = document.getElementById('pause_canvas')
    const factor = this.resol * 4
    cover.style.width = (this.canvasx - factor).toString() + 'px'
    cover.style.height = (this.canvasy - factor).toString() + 'px'
    cover.width = this.resol * this.canvasx
    cover.height = this.resol * this.canvasy
  },
  show_pause_layer () {
    const cover = document.getElementById('pause_canvas')
    const ctx = cover.getContext('2d')
    this.reset_pause_layer()

    ctx.fillStyle = this.color_theme === THEME_LIGHT ? Color.BLUE : Color.WHITE
    const fontSize = 0.09 * cover.height // 9 % of the canvas height
    ctx.font = fontSize + 'px sans-serif'
    const lines = (PenpaText.get('pause_message') || 'Paused\nClick on "Start"\nor "F4"').split('\n')
    lines.forEach((line, j) => {
      ctx.fillText(line, cover.width / 2 - ctx.measureText(line).width / 2, (j + 1) * (cover.height / (lines.length + 1)))
    })
    cover.style.display = 'inline-block'
  },
  is_covered () {
    return document.getElementById('pause_canvas').style.display !== 'none'
  },
  hide_pause_layer () {
    const cover = document.getElementById('pause_canvas')
    const ctx = cover.getContext('2d')
    this.reset_pause_layer()
    ctx.fillStyle = Color.TRANSPARENTWHITE
    ctx.fillRect(0, 0, this.canvasx, this.canvasy)
    cover.style.display = 'none'
  }
}

// What this page supplies the engine: Puzzle.host.
// eslint-disable-next-line no-unused-vars -- general.js gives it to Puzzle
const puzzleHost = {
  handSettings (puzzle) {
    for (const name of Object.values(ENGINE_SETTINGS)) {
      puzzle[name] = UserSettings[name]
    }
  },
  connect (puzzle) {
    puzzle.canvas = document.getElementById('canvas')
    puzzle.ctx = puzzle.canvas.getContext('2d')
    puzzle.obj = document.getElementById('dvique')
    this.handSettings(puzzle)
    document.addEventListener('copy', (e) => puzzle.copy_handler(e))
    document.addEventListener('cut', (e) => puzzle.cut_handler(e))
    document.addEventListener('paste', (e) => puzzle.paste_handler(e))
  },
  newCanvas: () => document.createElement('canvas'),
  showPanel: (shown) => { UserSettings.panel_shown = shown },
  pickColour: (colour) => pickColour(colour),
  pickedColour: () => hasPenpaControls() ? $('#colorpicker_special').spectrum('get') : colourPicked,
  showModeRows,
  genreTags: () => $('#genre_tags_opt').select2('val'),
  // A page with no "Save Undo" box leaves the history out of an edit link, as the box starts (#923).
  keepsUndoOut: () => Boolean(document.getElementById('save_undo')?.checked)
}
