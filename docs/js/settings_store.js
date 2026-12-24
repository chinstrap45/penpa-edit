// Every fork setting, in one localStorage key as `{ version, settings }`; a setting at its default is left out.
// Runs inline in the page head, so a setting is read before the first paint.
(function () {
  'use strict'

  // Not "penpa": Penpa+'s Clear all progress removes every key with that in its name (progress.js).
  const KEY = 'chinstrap-settings'
  const VERSION = 1
  // UPGRADES[n] turns a version n store's settings into version n + 1's.
  const UPGRADES = {}

  // A board coordinate label's font size in px at text scale 1.
  const LABEL_SIZES_PX = Array.from({ length: 17 }, (_, i) => 8 + i)
  // The saved label ink that follows the theme's page text colour.
  const PAGE_TEXT_INK = 'page-text'

  const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

  // `store` brought up to VERSION, or null when it is not a store this version reads.
  function upgrade (store) {
    if (!isObject(store) || !isObject(store.settings) || !Number.isInteger(store.version) || store.version < 1 || store.version > VERSION) {
      return null
    }
    let { settings } = store
    for (let version = store.version; version < VERSION; version++) {
      settings = UPGRADES[version](settings)
    }
    return { version: VERSION, settings }
  }

  // The last unreadable value warned about, so it is said once.
  let warned = null

  // The store as it is now, another tab's writes included. An unreadable one reads as empty, and the next write replaces it.
  function read () {
    const raw = localStorage.getItem(KEY)
    if (raw === null) {
      return { version: VERSION, settings: {} }
    }
    let store = null
    let why = 'it is not a settings store this page reads'
    try {
      store = upgrade(JSON.parse(raw))
    } catch (e) {
      if (!(e instanceof SyntaxError)) {
        throw e
      }
      why = e.message
    }
    if (store) {
      return store
    }
    if (warned !== raw) {
      warned = raw
      console.warn(`${KEY} is unreadable (${why}): every setting is at its default, and the next change replaces it.`)
    }
    return { version: VERSION, settings: {} }
  }

  const write = (store) => localStorage.setItem(KEY, JSON.stringify(store))

  const get = (name) => read().settings[name]

  // `undefined` puts the setting back to its default: JSON leaves it out.
  function set (name, value) {
    const store = read()
    store.settings[name] = value
    write(store)
  }

  // --- The keys each setting had before the store ---

  const CLOSEABLE_CARDS = ['rules', 'mouse', 'pins', 'mode', 'recent']
  const closedKey = (id) => `chinstrap-solve-${id}-closed-v1`
  const COORDINATES_KEY = 'chinstrap-solve-grid-numbers-v1'
  const LABELS_V1_KEY = 'chinstrap-solve-labels-all-sides-v1'
  const SIZE_PERCENT_KEY = 'chinstrap-solve-coordinates-size-v1'
  const SIZE_CONVERTED_KEY = 'chinstrap-solve-coordinates-size-converted-v1'
  const LOOK_MIGRATED_KEY = 'chinstrap-solve-coordinates-look-migrated-v1'
  // A size in percent was of a 19px label.
  const SIZE_PERCENT_BASE_PX = 19
  const SIZE_PERCENT_CHOICES = Array.from({ length: 21 }, (_, i) => 20 + i * 5)
  // Each switch: its key, the string it held, and what holding that string meant.
  const OLD_SWITCHES = {
    coordinates: [COORDINATES_KEY, '1', true],
    crop: ['chinstrap-solve-crop-blank-border-off-v1', '1', false],
    innerGridOnly: ['chinstrap-solve-number-grid-only-v1', 'all', false],
    farLabels: ['chinstrap-solve-labels-all-sides-v2', '1', true],
    selectionBand: ['chinstrap-solve-hover-band-v1', 'off', false],
    coordinatesBold: ['chinstrap-solve-coordinates-bold-v1', '1', true],
    cornerName: ['chinstrap-solve-coordinates-corner-name-v1', '1', true],
    letters: ['chinstrap-solve-coordinates-letters-v1', '1', true]
  }
  const OLD_JSON = {
    coordinatesSize: 'chinstrap-solve-coordinates-size-v2',
    coordinatesInk: 'chinstrap-solve-coordinates-ink-v1',
    coordinatesBand: 'chinstrap-solve-coordinates-band-v1',
    coordinatesHighlight: 'chinstrap-solve-coordinates-highlight-v1',
    boardBrightness: 'chinstrap-solve-board-brightness-v1',
    layout: 'chinstrap-solve-docked-v1',
    rulesText: 'chinstrap-solve-rules-text-v1',
    answerTicked: 'chinstrap-edit-answer-ticked-v1',
    pinPresets: 'chinstrap.pinPresets',
    pinPresetStars: 'chinstrap.pinPresetStars'
  }
  const THEME_KEY = 'chinstrap-solve-theme-v1'
  const WELCOME_KEY = 'chinstrap-solve-tour-v1'
  const OLD_KEYS = [
    ...Object.values(OLD_SWITCHES).map(([key]) => key), ...Object.values(OLD_JSON), ...CLOSEABLE_CARDS.map(closedKey),
    THEME_KEY, WELCOME_KEY, LABELS_V1_KEY, SIZE_PERCENT_KEY, SIZE_CONVERTED_KEY, LOOK_MIGRATED_KEY,
    // Read by nothing since the desk was docked.
    'chinstrap-solve-layout-v1', 'chinstrap-solve-pins-width-v1'
  ]

  function oldJson (key) {
    const raw = localStorage.getItem(key)
    if (raw === null) {
      return undefined
    }
    try {
      return JSON.parse(raw)
    } catch (e) {
      console.warn(`${key} is unreadable (${e.message}): its setting starts at the default.`)
      return undefined
    }
  }

  function fromOldKeys () {
    const old = (key) => localStorage.getItem(key)
    const settings = {}
    for (const [name, [key, held, meaning]] of Object.entries(OLD_SWITCHES)) {
      if (old(key) === held) {
        settings[name] = meaning
      }
    }
    for (const [name, key] of Object.entries(OLD_JSON)) {
      settings[name] = oldJson(key)
    }
    settings.theme = old(THEME_KEY) ?? undefined
    if (old(WELCOME_KEY) === 'seen') {
      settings.welcomeSeen = true
    }
    const closed = CLOSEABLE_CARDS.filter((id) => old(closedKey(id)) === '1')
    if (closed.length) {
      settings.closedCards = closed
    }
    if (old(SIZE_CONVERTED_KEY) === null) {
      const percent = oldJson(SIZE_PERCENT_KEY)
      if (SIZE_PERCENT_CHOICES.includes(percent)) {
        const px = Math.round(percent * SIZE_PERCENT_BASE_PX / 100)
        settings.coordinatesSize = Math.min(Math.max(px, LABEL_SIZES_PX[0]), LABEL_SIZES_PX.at(-1))
      } else if (percent !== undefined) {
        console.warn(`${SIZE_PERCENT_KEY} does not hold a label size in percent: the size starts at the default.`)
      }
    }
    // A browser that had the coordinates on before their look was adjustable keeps that look: 19px bold on all four sides.
    if (old(LOOK_MIGRATED_KEY) === null && old(COORDINATES_KEY) !== null) {
      settings.coordinatesSize ??= SIZE_PERCENT_BASE_PX
      settings.coordinatesInk ??= PAGE_TEXT_INK
      settings.coordinatesBand ??= '#e4e1d8'
      settings.coordinatesBold = true
      if (old(LABELS_V1_KEY) !== 'off') {
        settings.farLabels = true
      }
    }
    return settings
  }

  // --- Penpa+'s settings, which were cookies ---

  const asNumber = (text) => {
    const number = Number(text)
    return Number.isNaN(number) ? undefined : number
  }
  const asBoolean = (text) => !['false', '0', ''].includes(text)
  const asText = (text) => text
  // Each cookie: the setting it holds, and how its text reads. Penpa+'s `color_theme` and `outline_text` cookies were never
  // this fork's: its theme and outline are its own.
  const COOKIES = {
    auto_save_history: ['auto_save_history', asBoolean],
    check_pencil_marks: ['check_pencil_marks', asBoolean],
    app_language: ['app_language', asText],
    conflict_detection: ['conflict_detection', asNumber],
    custom_colors_on: ['custom_colors_on', asBoolean],
    ignore_line_style: ['ignore_line_style', asBoolean],
    local_storage: ['local_storage', asBoolean],
    mousemiddle_button: ['mousemiddle_button', asNumber],
    quick_panel_button: ['quick_panel_button', asBoolean],
    reload_button: ['reload_button', asBoolean],
    responsive_mode: ['responsive_mode', asNumber],
    secondcolor: ['secondcolor', asNumber],
    shorten_links: ['shorten_links', asBoolean],
    starbattle_dots: ['starbattle_dots', asNumber],
    sudoku_centre_size: ['sudoku_centre_size', asNumber],
    sudoku_normal_size: ['sudoku_normal_size', asNumber],
    timerbar_status: ['timerbar_status', asNumber],
    warn_long_links: ['warn_long_links', asBoolean],
    gridtype: ['gridtype', asText],
    displaysize: ['displaysize', asNumber],
    tab_settings: ['tab_settings', JSON.parse],
    shortcuts_enabled: ['shortcuts_enabled', asBoolean],
    chinstrap_outline_text: ['outline_text', asBoolean]
  }

  // The store's own value wins. The store is written before the cookies expire, so a write that fails loses nothing.
  function readCookiesIn () {
    const held = document.cookie.split('; ')
      .map((pair) => [pair.slice(0, pair.indexOf('=')), pair.slice(pair.indexOf('=') + 1)])
      .filter(([cookie]) => Object.hasOwn(COOKIES, cookie))
    if (!held.length) {
      return
    }
    const store = read()
    for (const [cookie, text] of held) {
      const [name, parse] = COOKIES[cookie]
      try {
        store.settings[name] ??= parse(text)
      } catch (e) {
        if (!(e instanceof SyntaxError)) {
          throw e
        }
        console.warn(`The ${cookie} cookie is unreadable (${e.message}): its setting starts at the default.`)
      }
    }
    write(store)
    held.forEach(([cookie]) => { document.cookie = `${cookie}=;path=/;SameSite=Lax;expires=Thu, 01 Jan 1970 00:00:00 GMT` })
  }

  window.settingsStore = { read, write, upgrade, get, set, VERSION, LABEL_SIZES_PX, PAGE_TEXT_INK }

  // Once: written before the old keys go, so a write that fails loses nothing.
  if (localStorage.getItem(KEY) === null) {
    write({ version: VERSION, settings: fromOldKeys() })
    OLD_KEYS.forEach((key) => localStorage.removeItem(key))
  }
  readCookiesIn()
})()
