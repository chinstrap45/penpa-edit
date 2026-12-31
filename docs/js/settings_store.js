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

  // A label's size, in percent of half a drawn cell.
  const LABEL_SIZE_RANGE = Object.freeze({ min: 20, max: 140, step: 5 })
  // A size saved in px or in the older percent was of a 19px label.
  const SIZE_BASE_PX = 19
  const PAGE_TEXT_INK = 'page-text'

  const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

  // A later version may change the shape, so its number alone tells.
  const isNewer = (value) => isObject(value) && Number.isInteger(value.version) && value.version > VERSION

  function percentOfPx (px) {
    const { min, max, step } = LABEL_SIZE_RANGE
    return Math.min(max, Math.max(min, Math.round(px * 100 / SIZE_BASE_PX / step) * step))
  }

  // `coordinatesSize` was the label size in px. It goes, so a px value copied in from another store is never read as a percent.
  // Not a step of `UPGRADES`: a page from before would refuse a store of a newer version whole.
  function convertSize ({ coordinatesSize: px, ...settings }) {
    if (Number.isFinite(px)) {
      settings.coordinatesLabelPercent ??= percentOfPx(px)
    } else if (px !== undefined) {
      console.warn('The setting coordinatesSize does not hold a label size in px: the size starts at the default.')
    }
    return settings
  }

  function upgrade (store) {
    if (!isObject(store) || !isObject(store.settings) || !Number.isInteger(store.version) || store.version < 1 || isNewer(store)) {
      return null
    }
    let { settings } = store
    for (let version = store.version; version < VERSION; version++) {
      settings = UPGRADES[version](settings)
    }
    return { version: VERSION, settings: convertSize(settings) }
  }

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

  const hasNewerStore = () => isNewer(stored().value)

  const emptyStore = () => ({ version: VERSION, settings: {} })
  // What this page holds in the store's place over a newer store, until it reloads: JSON, as storage would hold it.
  let held = JSON.stringify(emptyStore())
  // The settings the refused writes changed, until a write is taken: each name's value, `undefined` for one put back to its
  // default. `null` with no write refused since the last one taken.
  let unstored = null
  let warnedNewer = false
  let warned = null
  // Whether any write has been refused.
  let wasRefused = false
  let tellRefused = () => {}

  // `listener()` once: at the first write the browser refuses, or at once after one.
  function onRefused (listener) {
    tellRefused = listener
    if (wasRefused) {
      listener()
    }
  }

  // The store as it is now, another tab's writes included, with this page's refused changes over it. An unreadable one reads
  // as empty, and the next write replaces it.
  function read () {
    const store = readStored()
    for (const [name, value] of Object.entries(unstored ?? {})) {
      store.settings[name] = value
    }
    return store
  }

  function readStored () {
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

  // Throws when the browser refuses it, and holds nothing: for a whole store that is to be saved or not taken at all.
  function replace (store) {
    localStorage.setItem(KEY, JSON.stringify(store))
    unstored = null
  }

  // The names whose values differ between two stores' settings, each with its value in `after`.
  const changed = (before, after) => Object.fromEntries(Object.keys({ ...before, ...after })
    .filter((name) => JSON.stringify(before[name]) !== JSON.stringify(after[name]))
    .map((name) => [name, after[name]]))

  // False when the browser refused it: the page then holds the store, so the choice still applies.
  function write (store) {
    if (hasNewerStore()) {
      held = JSON.stringify(store)
      return true
    }
    try {
      replace(store)
      return true
    } catch (err) {
      if (!(err instanceof DOMException)) {
        throw err
      }
      console.warn(`${KEY} was not saved: ${err.message}`)
      unstored = changed(readStored().settings, store.settings)
      if (!wasRefused) {
        wasRefused = true
        tellRefused()
      }
      return false
    }
  }

  const get = (name) => read().settings[name]

  // `undefined` puts the setting back to its default: JSON leaves it out.
  function set (name, value) {
    const store = read()
    store.settings[name] = value
    write(store)
  }

  const CLOSEABLE_CARDS = ['rules', 'mouse', 'pins', 'mode', 'recent']
  const closedKey = (id) => `chinstrap-solve-${id}-closed-v1`
  const COORDINATES_KEY = 'chinstrap-solve-grid-numbers-v1'
  const LABELS_V1_KEY = 'chinstrap-solve-labels-all-sides-v1'
  const SIZE_PERCENT_KEY = 'chinstrap-solve-coordinates-size-v1'
  const SIZE_CONVERTED_KEY = 'chinstrap-solve-coordinates-size-converted-v1'
  const LOOK_MIGRATED_KEY = 'chinstrap-solve-coordinates-look-migrated-v1'
  // The sizes in px the old control could save.
  const OLD_SIZE_PX = { min: 8, max: 24 }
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
        const px = Math.round(percent * SIZE_BASE_PX / 100)
        settings.coordinatesSize = Math.min(Math.max(px, OLD_SIZE_PX.min), OLD_SIZE_PX.max)
      } else if (percent !== undefined) {
        console.warn(`${SIZE_PERCENT_KEY} does not hold a label size in percent: the size starts at the default.`)
      }
    }
    // A browser that had the coordinates on before their look was adjustable keeps that look: 19px bold on all four sides.
    if (old(LOOK_MIGRATED_KEY) === null && old(COORDINATES_KEY) !== null) {
      settings.coordinatesSize ??= SIZE_BASE_PX
      settings.coordinatesInk ??= PAGE_TEXT_INK
      settings.coordinatesBand ??= '#e4e1d8'
      settings.coordinatesBold = true
      if (old(LABELS_V1_KEY) !== 'off') {
        settings.farLabels = true
      }
    }
    return settings
  }

  const asBoolean = (text) => !['false', '0', ''].includes(text)
  const asText = (text) => text
  // How each cookie's text reads; JSON.parse throws on a number or list that is neither. Penpa+'s `color_theme` and
  // `outline_text` cookies were never this fork's: its theme and outline are its own.
  const COOKIES = {
    auto_save_history: asBoolean,
    check_pencil_marks: asBoolean,
    conflict_detection: JSON.parse,
    custom_colors_on: asBoolean,
    ignore_line_style: asBoolean,
    local_storage: asBoolean,
    mousemiddle_button: JSON.parse,
    reload_button: asBoolean,
    secondcolor: JSON.parse,
    starbattle_dots: JSON.parse,
    sudoku_centre_size: JSON.parse,
    sudoku_normal_size: JSON.parse,
    gridtype: asText,
    displaysize: JSON.parse,
    tab_settings: JSON.parse,
    shortcuts_enabled: asBoolean,
    chinstrap_outline_text: asBoolean
  }
  const SETTING_OF_COOKIE = { chinstrap_outline_text: 'outline_text' }

  // Both moves into the store, of these cookies and of the old keys below, go the same way. The store's own value wins.
  // The store is written before the old ones go, so a write that fails loses nothing. A newer version's store takes no
  // value, so they stay.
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
    if (!write(store)) {
      return
    }
    cookies.forEach(([cookie]) => { document.cookie = `${cookie}=;path=/;SameSite=Lax;expires=Thu, 01 Jan 1970 00:00:00 GMT` })
  }

  window.settingsStore = { read, write, replace, upgrade, get, set, onRefused, isNewer, hasNewerStore, VERSION, LABEL_SIZE_RANGE, PAGE_TEXT_INK }

  // For as long as an old key is left: a refused write keeps them all, and a later one can make the store without them.
  // A setting put back to its default since has no value in the store, so it takes the old one.
  function readOldKeysIn () {
    if (hasNewerStore() || !OLD_KEYS.some((key) => localStorage.getItem(key) !== null)) {
      return
    }
    const store = read()
    store.settings = convertSize({ ...fromOldKeys(), ...store.settings })
    if (write(store)) {
      OLD_KEYS.forEach((key) => localStorage.removeItem(key))
    }
  }

  // Written at once, so the size in px is converted one time.
  function writeConvertedSize () {
    const { value } = stored()
    const store = upgrade(value)
    if (store && value.settings.coordinatesSize !== undefined) {
      write(store)
    }
  }

  // A refused move of the old keys does not stop the cookies', which is smaller and may fit.
  try {
    readOldKeysIn()
  } finally {
    readCookiesIn()
  }
  writeConvertedSize()
})()
