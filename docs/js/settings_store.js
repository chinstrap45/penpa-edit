// Every setting, in one localStorage key as `{ version, settings }`: the fork's own, a setting at its default left out, and
// Penpa+'s, under Penpa+'s names, as docs/js/settings.js saves them.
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

  // The stored text and what it parses to: null when nothing is stored, or it does not parse, which sets `why`.
  function stored () {
    const raw = localStorage.getItem(KEY)
    try {
      return { raw, value: JSON.parse(raw) }
    } catch (e) {
      if (!(e instanceof SyntaxError)) {
        throw e
      }
      return { raw, value: null, why: e.message }
    }
  }

  // A later version may change the shape, so its number alone tells.
  const isNewer = (value) => isObject(value) && Number.isInteger(value.version) && value.version > VERSION
  const hasNewerStore = () => isNewer(stored().value)

  const emptyStore = () => ({ version: VERSION, settings: {} })
  // Over a newer store, what this page holds in its place until it reloads: JSON, as storage would hold it.
  let held = JSON.stringify(emptyStore())
  let warnedNewer = false
  // The last unreadable value warned about, so it is said once.
  let warned = null

  // The store as it is now, another tab's writes included. An unreadable one reads as empty, and the next write replaces it.
  // A newer version's is left as it is.
  function read () {
    const { raw, value, why = 'it is not a settings store this page reads' } = stored()
    if (raw === null) {
      return emptyStore()
    }
    if (isNewer(value)) {
      if (!warnedNewer) {
        warnedNewer = true
        console.warn(`${KEY} is from a newer version of this page: it is left as it is, and a choice made here lasts until the page reloads.`)
      }
      return JSON.parse(held)
    }
    const store = upgrade(value)
    if (store) {
      return store
    }
    if (warned !== raw) {
      warned = raw
      console.warn(`${KEY} is unreadable (${why}): every setting is at its default, and the next change replaces it.`)
    }
    return emptyStore()
  }

  function write (store) {
    if (hasNewerStore()) {
      held = JSON.stringify(store)
    } else {
      localStorage.setItem(KEY, JSON.stringify(store))
    }
  }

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

  const asBoolean = (text) => !['false', '0', ''].includes(text)
  const asText = (text) => text
  // How each cookie's text reads; JSON.parse throws on a number or list that is neither. Penpa+'s `color_theme` and
  // `outline_text` cookies were never this fork's: its theme and outline are its own.
  const COOKIES = {
    auto_save_history: asBoolean,
    check_pencil_marks: asBoolean,
    app_language: asText,
    conflict_detection: JSON.parse,
    custom_colors_on: asBoolean,
    ignore_line_style: asBoolean,
    local_storage: asBoolean,
    mousemiddle_button: JSON.parse,
    quick_panel_button: asBoolean,
    reload_button: asBoolean,
    responsive_mode: JSON.parse,
    secondcolor: JSON.parse,
    shorten_links: asBoolean,
    starbattle_dots: JSON.parse,
    sudoku_centre_size: JSON.parse,
    sudoku_normal_size: JSON.parse,
    timerbar_status: JSON.parse,
    warn_long_links: asBoolean,
    gridtype: asText,
    displaysize: JSON.parse,
    tab_settings: JSON.parse,
    shortcuts_enabled: asBoolean,
    chinstrap_outline_text: asBoolean
  }
  // The one cookie whose setting is not named as it is.
  const SETTING_OF_COOKIE = { chinstrap_outline_text: 'outline_text' }

  // The store's own value wins. The store is written before the cookies expire, so a write that fails loses nothing.
  // A newer version's store takes no value, so the cookies stay.
  function readCookiesIn () {
    const cookies = document.cookie.split('; ')
      .map((pair) => [pair.slice(0, pair.indexOf('=')), pair.slice(pair.indexOf('=') + 1)])
      .filter(([cookie]) => Object.hasOwn(COOKIES, cookie))
    if (!cookies.length || hasNewerStore()) {
      return
    }
    const store = read()
    for (const [cookie, text] of cookies) {
      const name = SETTING_OF_COOKIE[cookie] ?? cookie
      try {
        store.settings[name] ??= COOKIES[cookie](text)
      } catch (e) {
        if (!(e instanceof SyntaxError)) {
          throw e
        }
        console.warn(`The ${cookie} cookie is unreadable (${e.message}): its setting starts at the default.`)
      }
    }
    write(store)
    cookies.forEach(([cookie]) => { document.cookie = `${cookie}=;path=/;SameSite=Lax;expires=Thu, 01 Jan 1970 00:00:00 GMT` })
  }

  window.settingsStore = { read, write, upgrade, get, set, hasNewerStore, VERSION, LABEL_SIZES_PX, PAGE_TEXT_INK }

  // Once: written before the old keys go, so a write that fails loses nothing.
  if (localStorage.getItem(KEY) === null) {
    write({ version: VERSION, settings: fromOldKeys() })
    OLD_KEYS.forEach((key) => localStorage.removeItem(key))
  }
  readCookiesIn()
})()
