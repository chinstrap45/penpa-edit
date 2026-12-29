// The pin presets and the favourites among them. Draws nothing and needs no desk.
(function () {
  'use strict'

  const { readSetting } = window.uiKit
  const { toolOfKey, searchWords, matchesSearch } = window.toolGuide

  const FAVOURITES = 'Favourites'
  const YOUR_PRESETS = 'Your presets'
  const THIS_PUZZLE = 'This puzzle'

  const SUDOKU = ['sudoku/1', 'sudoku/2', 'sudoku/3', 'surface/']

  // [genreGroup, name, tools as 'mode/submode' ('mode/' for a mode with none)], groups in the order the list shows them. Genres solved
  // with the same tools share one row, whose name lists them. No two rows hold the same tools, and no tool in a row stores only what
  // another in it stores (research/pin-presets-audit-2026-12.md). A preset holds a solver's tools, not the ones a setter draws clues with.
  const BUILT_IN = [
    ['Number placement', 'Sudoku, Kakuro, Skyscrapers', SUDOKU],
    ['Number placement', 'Sudoku with lines and marks', [...SUDOKU, 'combi/linex']],
    ['Loops and paths', 'Masyu, Anglers, Hotaru beam, Pencils, Paths with walls', ['combi/linex', 'surface/']],
    ['Loops and paths', 'Slitherlink', ['combi/edgexoi']],
    ['Loops and paths', 'Yajilin', ['combi/yajilin']],
    ['Loops and paths', 'Hashi', ['combi/hashi']],
    ['Shading', 'Nurikabe, Heyawake, LITS, Tapa, Kurotto, Statue park, Nonogram', ['combi/blpo', 'surface/']],
    ['Shading', 'Yin-Yang', ['combi/blwh', 'surface/']],
    ['Regions', 'Fillomino, Pentominous', ['number/1', 'number/7', 'combi/edgex', 'surface/']],
    ['Objects and placement', 'Star battle', ['combi/star', 'surface/']],
    ['Objects and placement', 'Tents', ['combi/tents', 'surface/']],
    ['Objects and placement', 'Battleships', ['combi/battleship', 'surface/']],
    ['Objects and placement', 'Akari', ['combi/akari', 'surface/']],
    ['Objects and placement', 'Minesweeper', ['combi/mines', 'surface/']]
  ]
  const GENRE_GROUPS = [...new Set(BUILT_IN.map(([genreGroup]) => genreGroup))]

  const PUZZLE_DEFAULTS = { key: 'puzzle-defaults', name: 'Puzzle defaults', note: 'the pins this puzzle\'s link opens with', isPuzzleDefaults: true }

  const isListOf = (isValid) => (stored) => Array.isArray(stored) && stored.every(isValid)
  const savedPresets = () => readSetting('pinPresets', isListOf((p) => typeof p?.name === 'string' && Array.isArray(p.tools)), [], 'saved presets')
  let tellWrite = () => {}
  // `listener(isStored)` after each write, refused or not.
  const onWrite = (listener) => { tellWrite = listener }
  // One write for the settings it takes, so a refusal leaves all of them as they were.
  function write (settings) {
    const store = settingsStore.read()
    Object.assign(store.settings, settings)
    try {
      settingsStore.write(store)
    } catch (err) {
      if (!(err instanceof DOMException)) {
        throw err
      }
      console.warn('presets could not be saved:', err)
      tellWrite(false)
      return false
    }
    tellWrite(true)
    return true
  }
  // A star on a built-in preset this page no longer lists is left out, so the next write drops it from storage.
  const starredKeys = () => readSetting('pinPresetStars', isListOf((key) => typeof key === 'string'), [], 'favourites')
    .filter((key) => !key.startsWith(BUILT_IN_PREFIX) || BUILT_IN.some(([, name]) => builtInKey(name) === key))
  const BUILT_IN_PREFIX = 'built-in:'
  const builtInKey = (name) => `${BUILT_IN_PREFIX}${name}`
  const savedKey = (name) => `saved:${name}`

  function allPresets () {
    return [
      ...BUILT_IN.map(([group, name, keys]) => ({ key: builtInKey(name), group, name, tools: keys.map(toolOfKey), saved: false })),
      ...savedPresets().map((p) => ({ key: savedKey(p.name), group: YOUR_PRESETS, name: p.name, tools: p.tools, saved: true }))
    ]
  }

  const isStarred = (preset) => starredKeys().includes(preset.key)

  function toggleStar ({ key }) {
    const starred = starredKeys()
    write({ pinPresetStars: starred.includes(key) ? starred.filter((k) => k !== key) : [...starred, key] })
  }

  // Each preset is in one group: a favourite leaves its own. A group may hold none.
  function presetGroups () {
    const presets = allPresets()
    const starred = new Set(starredKeys())
    const unstarred = (group) => presets.filter((p) => p.group === group && !starred.has(p.key))
    return [
      { title: THIS_PUZZLE, presets: [PUZZLE_DEFAULTS] },
      { title: FAVOURITES, presets: presets.filter((p) => starred.has(p.key)) },
      ...[...GENRE_GROUPS, YOUR_PRESETS].map((title) => ({ title, presets: unstarred(title) }))
    ]
  }

  // What a search matches. A preset's note stays out, or a partial genre name ("pen", "li") would match it.
  const presetText = (preset) => (preset.isPuzzleDefaults ? `${preset.name} reset` : `${preset.name} ${preset.group}`).toLowerCase()

  function searchPresets (text) {
    const words = searchWords(text)
    return words.length ? presetGroups().flatMap(({ presets }) => presets).filter((preset) => matchesSearch(presetText(preset), words)) : []
  }

  // `pins` is a list `pin-list.js` made, whose changes take the same `offerUndo`.
  function loadPreset (pins, preset, offerUndo) {
    if (preset.isPuzzleDefaults) {
      pins.reseed(offerUndo)
    } else {
      pins.replace(preset.tools, offerUndo)
    }
  }

  function savedWith (preset, index) {
    const others = savedPresets().filter((p) => p.name !== preset.name)
    others.splice(index, 0, preset)
    return others
  }

  // Null when refused. `putBack` restores the preset of that name it replaced, and is null when there was none.
  function savePreset (name, tools) {
    const all = savedPresets()
    const index = all.findIndex((p) => p.name === name)
    if (!write({ pinPresets: [...all.filter((p) => p.name !== name), { name, tools }] })) {
      return null
    }
    return { putBack: index < 0 ? null : () => write({ pinPresets: savedWith(all[index], index) }) }
  }

  // Returns the function that puts the preset back, its star with it.
  function deletePreset (name) {
    const all = savedPresets()
    const index = all.findIndex((p) => p.name === name)
    const key = savedKey(name)
    const starred = starredKeys()
    const others = all.filter((p) => p.name !== name)
    if (!write({ pinPresets: others.length ? others : undefined, pinPresetStars: starred.filter((k) => k !== key) })) {
      return null
    }
    return () => write({ pinPresets: savedWith(all[index], index), ...(starred.includes(key) && { pinPresetStars: [...starredKeys(), key] }) })
  }

  window.presetList = { BUILT_IN, presetGroups, presetText, searchPresets, loadPreset, savePreset, deletePreset, isStarred, toggleStar, onWrite }
})()
