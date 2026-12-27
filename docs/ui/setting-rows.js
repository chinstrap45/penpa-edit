// The rows of Settings that more than one page shows, made of the page's own controls. `make` is those:
// `toggle(label, onChange)` and `select(label, choices, onChange)`, each returning `{ node, show(value) }`; `button(label, onPress, isDanger)`,
// a node; and `ask(question)`, which returns what puts the question to the visitor.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el } = window.uiKit

  const CONFLICT_ON = 1
  const CONFLICT_OFF_THIS_PUZZLE = 2
  const CONFLICT_OFF_ALL = 3
  const CONFLICT_SETTING = 'conflict_detection'
  const PER_PUZZLE_TAG = 'This puzzle only'

  const HELP = {
    secondcolor: 'The colour Surface uses for its second shading style.',
    custom_colors_on: 'Adds a colour picker to the Special, Shape and Cage tools.',
    mousemiddle_button: 'A middle click on the page goes from the Problem layer to the Solution layer and back.',
    ignore_line_style: 'A line of any colour counts as the answer\'s green line when the puzzle is checked.',
    auto_save_history: 'Keeps the puzzle in the browser\'s history list each time it is saved.'
  }

  const capitalised = (text) => text.charAt(0).toUpperCase() + text.slice(1)

  const BOARD_ROWS = [
    ['sudoku_centre_size', 'Sudoku centre marks', [[1, 'Dynamic'], [2, 'Large'], [3, 'Small']]],
    ['sudoku_normal_size', 'Sudoku digits', [[1, 'Centred'], [2, 'Bottom']]],
    ['outline_text', 'Outline on text'],
    ['secondcolor', 'Surface second colour', engine.SURFACE_COLOURS.map(([style, name]) => [style, capitalised(name)])],
    ['custom_colors_on', 'Custom colours']
  ]
  const CHECKING_ROWS = [
    [CONFLICT_SETTING, 'Conflict detection', [[CONFLICT_ON, 'On'], [CONFLICT_OFF_THIS_PUZZLE, 'Off for this puzzle'],
      [CONFLICT_OFF_ALL, 'Off for every puzzle']]],
    ['check_pencil_marks', 'Check pencil marks'],
    ['ignore_line_style', 'Any colour matches a green line'],
    ['starbattle_dots', 'Star battle dots', [[1, 'High range'], [2, 'Low range'], [3, 'Off']]]
  ]
  const SOLVE_PROGRESS_ROW = ['local_storage', 'Save progress in this browser']
  const PROGRESS_ROWS = [
    ['auto_save_history', 'Save a copy to the browser history on every save'],
    ['reload_button', 'Ask before leaving the page']
  ]

  const BRIGHTNESS_LABEL = 'Board brightness in the dark theme'
  // Board view's options. One `under` another is hidden, not disabled, while that one is off; one with a `squareOnly` needs square cells,
  // and says so with it.
  const BOARD_OPTIONS = [
    { name: 'coordinates', label: 'Show board coordinates' },
    { name: 'innerGridOnly', label: 'Number the inner grid only', under: 'coordinates' },
    { name: 'farLabels', label: 'Labels on all four sides', under: 'coordinates' },
    { name: 'selectionBand', label: 'Highlight the selected row and column', under: 'coordinates' },
    { name: 'coordinatesBold', label: 'Bold coordinates', under: 'coordinates' },
    { name: 'cornerName', label: 'Name selected cells in the top-left corner', under: 'coordinates', squareOnly: 'Naming cells needs a grid of square cells.' },
    { name: 'letters', label: 'Letters (A, B…) for rows and columns before 1', under: 'coordinates', squareOnly: 'Letters need a grid of square cells.' },
    { name: 'crop', label: 'Crop a blank border' }
  ]

  function settingRow ([name, label, options], make) {
    const tag = name === CONFLICT_SETTING ? el('span', { class: 'ui-tag', hidden: '' }, [PER_PUZZLE_TAG]) : null
    const showTag = (value) => {
      if (tag) {
        tag.hidden = value !== CONFLICT_OFF_THIS_PUZZLE
      }
    }
    const save = (value) => {
      engine.setSetting(name, value)
      showTag(value)
    }
    const control = options ? make.select(label, options, save) : make.toggle(label, save)
    const help = HELP[name] ? [el('span', { class: 'ui-help' }, [HELP[name]])] : []
    return {
      name,
      node: el('div', { class: 'ui-setting' }, [control.node, ...(tag ? [tag] : []), ...help]),
      show (value) {
        control.show(value)
        showTag(value)
      }
    }
  }

  // A section is its rows and a `refresh` that shows their current values.
  function settingSection (settings, make) {
    const made = settings.map((setting) => settingRow(setting, make))
    return {
      rows: made.map(({ node }) => node),
      refresh: () => {
        const current = engine.getSettings()
        const applies = engine.getPuzzleSettings()
        made.forEach(({ name, node, show }) => {
          show(current[name])
          node.hidden = !applies.includes(name)
        })
      }
    }
  }

  const noteLine = () => el('span', { class: 'ui-settings-note', role: 'status' })

  function clearProgressRow (make) {
    const cleared = noteLine()
    const ask = make.ask({
      label: 'Clear this puzzle\'s saved progress?',
      text: 'This removes what this browser saved for this puzzle only, and stops saving it. Other puzzles keep theirs.',
      cancel: 'Cancel',
      confirm: 'Clear progress',
      onConfirm: async () => {
        await engine.clearSavedProgress()
        cleared.textContent = 'This puzzle\'s saved progress was cleared. It is not saved again until the page reloads.'
      }
    })
    return {
      row: el('div', { class: 'ui-setting ui-setting-buttons' }, [make.button('Clear this puzzle\'s saved progress', ask, true), cleared]),
      refresh: () => { cleared.textContent = '' }
    }
  }

  // Fixed, never `Identity.appOwner`: a file already saved must still import if the page's name changes.
  const FILE_TAG = 'Penpa (chinstrap45 fork) settings'
  // Over a newer version's store the file would hold this page's defaults, and the import would be of those.
  const NEWER_STORE = 'The settings saved in this browser are from a newer version of this page.'

  function readSettingsFile (text) {
    let file
    try {
      file = JSON.parse(text)
    } catch (e) {
      throw new Error('That file is not JSON, so it is not a settings file.')
    }
    if (file === null || typeof file !== 'object' || file.file !== FILE_TAG) {
      throw new Error('That file is not a settings file from this page.')
    }
    if (settingsStore.isNewer(file)) {
      throw new Error('That settings file is from a newer version of this page. Update the page, then import it again.')
    }
    const store = settingsStore.upgrade(file)
    if (!store) {
      throw new Error('That file is not a settings file this page can read.')
    }
    if (file.outlineText !== undefined && typeof file.outlineText !== 'boolean') {
      throw new Error('That settings file\'s outline setting is not true or false.')
    }
    // A file saved before the outline setting was the store's holds it beside `settings`.
    if (file.outlineText !== undefined) {
      store.settings.outline_text = file.outlineText
    }
    return store
  }

  function settingsFileRow (make) {
    const note = noteLine()
    const problem = el('p', { class: 'ui-form-problem', role: 'alert', hidden: '' })
    const showProblem = (message) => {
      note.textContent = ''
      problem.textContent = message
      problem.hidden = false
    }
    const exportButton = make.button('Export settings', () => {
      problem.hidden = true
      if (settingsStore.hasNewerStore()) {
        showProblem(`${NEWER_STORE} Reload to update the page, then export them.`)
        return
      }
      const { version, settings } = settingsStore.read()
      const body = JSON.stringify({ file: FILE_TAG, version, settings }, null, 2)
      const link = el('a', { href: URL.createObjectURL(new Blob([body], { type: 'application/json' })), download: `penpa-settings-${new Date().toLocaleDateString('en-CA')}.json` })
      link.click()
      URL.revokeObjectURL(link.href)
      note.textContent = 'Settings exported.'
    })
    const picker = el('input', { type: 'file', accept: '.json,application/json', hidden: '', 'aria-label': 'Settings file' })
    picker.addEventListener('change', async () => {
      const [file] = picker.files
      picker.value = ''
      problem.hidden = true
      if (!file) {
        return
      }
      try {
        const imported = readSettingsFile(await file.text())
        if (settingsStore.hasNewerStore()) {
          throw new Error(`${NEWER_STORE} They were not replaced: reload to update the page, then import again.`)
        }
        settingsStore.write(imported)
      } catch (e) {
        showProblem(e.message)
        return
      }
      location.reload()
    })
    return {
      row: el('div', { class: 'ui-setting' }, [
        el('div', { class: 'ui-setting-buttons' }, [exportButton, make.button('Import settings', () => picker.click()), picker, note]), problem]),
      refresh: () => {
        note.textContent = ''
        problem.hidden = true
      }
    }
  }

  const PENPA_URL = 'https://github.com/swaroopg92/penpa-edit'
  const PENPA_LICENCE_URL = `${PENPA_URL}/blob/master/LICENSE`
  const CREDITS_URL = `${PENPA_URL}/blob/master/CREDITS.md`
  const ORIGINAL_URL = 'https://github.com/opt-pan/penpa-edit'
  const ZWEGNER_URL = 'https://github.com/zwegner/penpa-edit'
  const FORK_URL = 'https://github.com/chinstrap45/penpa-edit'
  const DISCORD_URL = 'https://discord.com/users/184770560356646923'

  const newTabLink = (href, text) => el('a', { href, target: '_blank', rel: 'noopener noreferrer' }, [text])

  const credits = () => el('div', { class: 'ui-settings-about' }, [
    el('p', {}, [`${Identity.appOwner} is a fork of `, newTabLink(PENPA_URL, 'Penpa+'), ' by swaroopg92, with its own solve and setter pages. The puzzle engine is Penpa+\'s.']),
    el('p', {}, ['The original is ', newTabLink(ORIGINAL_URL, 'Penpa'), ' by Opt-Pan, which Penpa+ grew from through rjrudman\'s fork. Penpa+\'s ', newTabLink(CREDITS_URL, 'CREDITS.md'), ' names everyone else who built it.']),
    el('p', {}, ['Thanks to ', newTabLink(ZWEGNER_URL, 'Zach Wegner\'s Penpa+ copy'), ', which some of this fork\'s features come from, such as the Line + direction marks right-drag.']),
    el('p', {}, ['Penpa+ is under the ', newTabLink(PENPA_LICENCE_URL, 'MIT licence'), ':']),
    el('p', {}, ['Original Work/Project Initiator - Copyright (c) 2019 Opt-Pan']),
    el('p', {}, ['New Features/Upgrades - Copyright (c) 2020 Swaroop Guggilam']),
    el('p', {}, ['This fork\'s source: ', newTabLink(FORK_URL, 'chinstrap45/penpa-edit')]),
    el('p', {}, ['Built with the help of Claude (Anthropic\'s AI) as a coding assistant.'])])

  const contactLine = () => el('p', {}, ['Questions, bugs or suggestions? Message me on Discord: ', newTabLink(DISCORD_URL, '@ChinStrap')])

  window.settingRows = {
    BOARD_ROWS, CHECKING_ROWS, SOLVE_PROGRESS_ROW, PROGRESS_ROWS, BOARD_OPTIONS, BRIGHTNESS_LABEL, settingSection, clearProgressRow, settingsFileRow, newTabLink, credits, contactLine
  }
})()
