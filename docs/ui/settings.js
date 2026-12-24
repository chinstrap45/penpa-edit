// The Settings dialog. The Bridge keeps conflict detection off for this puzzle only, per puzzle. Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { confirmDialog, el, iconButton, onDeskReady } = window.uiKit
  const { isWanted, setWanted, SIZE_CHOICES, SIZE_HINT, getLook, setLook, resetLook, pickerColour, lookStateName, BRIGHTNESS_CHOICES, getBrightness, setBrightness } = window.boardView

  const CONFLICT_ON = 1
  const CONFLICT_OFF_THIS_PUZZLE = 2
  const CONFLICT_OFF_ALL = 3
  const CONFLICT_SETTING = 'conflict_detection'
  const PER_PUZZLE_TAG = 'This puzzle only'

  const GEAR_ICON = '<circle cx="8" cy="8" r="2.1"/><path d="M6.27 3.41 L6.58 1.66 L9.42 1.66 L9.73 3.41 L10.02 3.54 L11.48 2.51 L13.49 4.52 L12.46 5.98 L12.59 6.27 L14.34 6.58 L14.34 9.42 L12.59 9.73 L12.46 10.02 L13.49 11.48 L11.48 13.49 L10.02 12.46 L9.73 12.59 L9.42 14.34 L6.58 14.34 L6.27 12.59 L5.98 12.46 L4.52 13.49 L2.51 11.48 L3.54 10.02 L3.41 9.73 L1.66 9.42 L1.66 6.58 L3.41 6.27 L3.54 5.98 L2.51 4.52 L4.52 2.51 L5.98 3.54Z"/>'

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
  // The Setter page keeps no solve progress to switch off or clear.
  const SOLVE_PROGRESS_ROW = ['local_storage', 'Save progress in this browser']
  const PROGRESS_ROWS = [
    ['auto_save_history', 'Save a copy to the browser history on every save'],
    ['reload_button', 'Ask before leaving the page']
  ]
  const SHORTCUTS_ROW = ['shortcuts_enabled', 'Z, X, C, V, B and N shortcuts']
  // The Setter page's own section.
  const SETTER_ROWS = [['mousemiddle_button', 'Middle mouse button', [[1, 'Does nothing'], [2, 'Switches Problem / Solution']]]]

  // Saying only what differs from Penpa+'s page (Chris, 2026-11-23).
  const SHARED_TIPS = [
    'The cards sit in three columns. Drag a title to move a card and the bars to resize; fold one with its arrow, close it with ×, and the Cards menu brings it back.',
    'Pin tools in Pinned. Z X C V B N pick the first six; Tab, Shift+Tab or the mouse wheel anywhere without a scroll bar steps through them. Recent keeps your last tools.',
    'Mode lists every tool this grid has.'
  ]
  const SOLVE_TIPS = [
    'Try starts a trial. Keep or Discard it later.',
    'Penpa+ opens this puzzle in Penpa+, which keeps its own progress.'
  ]
  const SETTER_TIPS = [
    'Problem and Solution pick the layer you draw on; Show solution lays the answer over the puzzle.',
    'Share names the puzzle and copies its links; Test solve opens it on the solve page.',
    'Saved puzzles keeps every puzzle you change in this browser. Load opens an edit link or a puzz.link link as a new one.'
  ]

  const PENPA_URL = 'https://github.com/swaroopg92/penpa-edit'
  const PENPA_LICENCE_URL = `${PENPA_URL}/blob/master/LICENSE`
  const CREDITS_URL = `${PENPA_URL}/blob/master/CREDITS.md`
  const ORIGINAL_URL = 'https://github.com/opt-pan/penpa-edit'
  const ZWEGNER_URL = 'https://github.com/zwegner/penpa-edit'
  const FORK_URL = 'https://github.com/chinstrap45/penpa-edit'
  const DISCORD_URL = 'https://discord.com/users/184770560356646923'
  const SCRIPT_ENTRY_URL = 'https://chinstrap45.github.io/sudokupad-scripts/#penpa-redirect'

  const newTabLink = (href, text) => el('a', { href, target: '_blank', rel: 'noopener noreferrer' }, [text])

  // The Settings file (#845): the store's `{ version, settings }` and a field naming it.
  const FILE_TAG = 'Penpa (chinstrap45 fork) settings'

  // Fixed, never `Identity.appOwner`: a file already saved must still import if the page's name changes.
  // The store a Settings file holds, brought up to this version's; an Error whose message says why when it is not one.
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
    if (Number.isInteger(file.version) && file.version > settingsStore.VERSION) {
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

  const THEMES = [['system', 'Same as my system'], ['light', 'Light'], ['dark', 'Dark']]

  function sectionTabs (sections) {
    const tabs = sections.map(([title], i) => el('button', { type: 'button', role: 'tab', id: `ui-set-tab-${i}`, 'aria-controls': `ui-set-panel-${i}`, 'data-tab': title.toLowerCase() }, [title]))
    const panels = sections.map(([title, children], i) => el('div', { role: 'tabpanel', id: `ui-set-panel-${i}`, 'aria-labelledby': `ui-set-tab-${i}`, 'data-tab-panel': title.toLowerCase() }, children))
    const rail = el('div', { class: 'ui-set-rail', role: 'tablist', 'aria-label': 'Sections', 'aria-orientation': 'vertical' }, tabs)
    const pane = el('div', { class: 'ui-set-pane' }, panels)
    // A section that is not there is a caller's mistake, never a quiet move to another tab.
    function indexOfSection (title) {
      const index = sections.findIndex(([name]) => name === title)
      if (index < 0) {
        throw new Error(`Settings has no section named "${title}"`)
      }
      return index
    }

    function choose (index) {
      tabs.forEach((tab, i) => {
        tab.setAttribute('aria-selected', String(i === index))
        tab.tabIndex = i === index ? 0 : -1
        panels[i].hidden = i !== index
      })
      pane.scrollTop = 0
    }
    tabs.forEach((tab, i) => tab.addEventListener('click', () => choose(i)))
    rail.addEventListener('keydown', (e) => {
      const step = { ArrowUp: -1, ArrowDown: 1 }[e.key]
      if (!step) {
        return
      }
      e.preventDefault()
      const next = (tabs.indexOf(e.target) + step + tabs.length) % tabs.length
      choose(next)
      tabs[next].focus()
    })
    return { node: el('div', { class: 'ui-set' }, [rail, pane]), chooseFirst: () => choose(0), choose: (title) => choose(indexOfSection(title)) }
  }

  onDeskReady(({ bar, resetLayout }) => {
    const controls = new Map()
    const settingRows = new Map()
    const tag = el('span', { class: 'ui-tag', hidden: '' }, [PER_PUZZLE_TAG])
    const cleared = el('span', { class: 'ui-settings-note', role: 'status' })

    function save (name, value) {
      engine.setSetting(name, value)
      if (name === CONFLICT_SETTING) {
        tag.hidden = value !== CONFLICT_OFF_THIS_PUZZLE
      }
    }

    const helpLine = (name) => (HELP[name] ? [el('span', { class: 'ui-help' }, [HELP[name]])] : [])

    function control ([name, label, options]) {
      const row = (children) => {
        const node = el('div', { class: 'ui-setting' }, [...children, ...helpLine(name)])
        settingRows.set(name, node)
        return node
      }
      if (!options) {
        const toggle = el('wa-switch', {}, [label])
        toggle.addEventListener('change', () => save(name, toggle.checked))
        controls.set(name, (value) => { toggle.checked = value })
        return row([toggle])
      }
      const select = el('wa-select', { label, size: 's' },
        options.map(([value, text]) => el('wa-option', { value: String(value) }, [text])))
      select.addEventListener('change', () => save(name, Number(select.value)))
      controls.set(name, (value) => { select.value = String(value) })
      return row(name === CONFLICT_SETTING ? [select, tag] : [select])
    }

    const clear = el('wa-button', { size: 's', variant: 'danger', appearance: 'outlined' }, ['Clear this puzzle\'s saved progress'])
    const clearDialog = confirmDialog({
      label: 'Clear this puzzle\'s saved progress?',
      text: 'This removes what this browser saved for this puzzle only, and stops saving it. Other puzzles keep theirs.',
      cancel: 'Cancel',
      confirm: 'Clear progress',
      onConfirm: async () => {
        await engine.clearSavedProgress()
        cleared.textContent = 'This puzzle\'s saved progress was cleared. It is not saved again until the page reloads.'
      }
    })
    clear.addEventListener('click', () => { clearDialog.open = true })

    const clearRow = el('div', { class: 'ui-setting ui-setting-buttons' }, [clear, cleared])

    // The Setter page's section: its own settings, and Penpa+'s "Clear cookies" for the saved ones.
    function setterSection () {
      const note = el('span', { class: 'ui-settings-note', role: 'status' })
      const button = el('wa-button', { size: 's', variant: 'danger', appearance: 'outlined' }, ['Clear saved settings'])
      const confirm = confirmDialog({
        label: 'Go back to the defaults?',
        text: 'This removes the settings saved in this browser, for this page and the solve page, the saved Tab set included. Puzzles, progress, pin presets, theme, layout and this page\'s other settings stay.',
        cancel: 'Cancel',
        confirm: 'Clear settings',
        onConfirm: () => {
          engine.clearSavedSettings()
          note.textContent = 'Saved settings cleared. The page starts from the defaults at its next load.'
        }
      })
      button.addEventListener('click', () => { confirm.open = true })
      const rows = [...SETTER_ROWS.map(control), el('div', { class: 'ui-setting ui-setting-buttons' }, [button, note])]
      return { rows, confirm, reset: () => { note.textContent = '' } }
    }
    const setter = engine.isSetterPage ? setterSection() : null

    const sheetButton = el('wa-button', { size: 's' }, ['Keyboard shortcuts'])
    sheetButton.addEventListener('click', () => {
      dialog.open = false
      window.shortcutSheet.open()
    })
    const welcomeButton = el('wa-button', { size: 's' }, ['Show the welcome'])
    welcomeButton.addEventListener('click', () => {
      dialog.addEventListener('wa-after-hide', () => window.solveWelcome.start(), { once: true })
      dialog.open = false
    })

    const theme = el('wa-select', { label: 'Theme', size: 's', class: 'ui-theme-select' },
      THEMES.map(([value, text]) => el('wa-option', { value }, [text])))
    theme.addEventListener('change', () => {
      engine.setTheme(theme.value)
      colourFields.forEach(({ show }) => show())
    })

    const brightness = el('wa-select', { label: 'Board brightness in the dark theme', size: 's' },
      BRIGHTNESS_CHOICES.map((percent) => el('wa-option', { value: String(percent) }, [`${percent}%`])))
    brightness.addEventListener('change', () => setBrightness(Number(brightness.value)))

    // The board's display options, one switch each, saved as it changes. An option `under` another is a sub-setting of it,
    // hidden, not disabled, while that one is off: a switch that cannot be used has nothing to offer.
    const ALL_BOARD_OPTIONS = [
      { name: 'coordinates', label: 'Show board coordinates' },
      { name: 'innerGridOnly', label: 'Number the inner grid only', under: 'coordinates' },
      { name: 'farLabels', label: 'Labels on all four sides', under: 'coordinates' },
      { name: 'selectionBand', label: 'Highlight the selected row and column', under: 'coordinates' },
      { name: 'coordinatesBold', label: 'Bold coordinates', under: 'coordinates' },
      { name: 'cornerName', label: 'Name selected cells in the top-left corner', under: 'coordinates' },
      { name: 'letters', label: 'Letters (A, B…) for rows and columns before 1', under: 'coordinates' },
      { name: 'crop', label: 'Crop a blank border' }
    ]
    // The Setter page never crops (engine.setCropWanted).
    const BOARD_OPTIONS = ALL_BOARD_OPTIONS.filter(({ name }) => !(engine.isSetterPage && name === 'crop'))
    const optionSwitches = new Map(BOARD_OPTIONS.map(({ name, label }) => {
      const toggle = el('wa-switch', {}, [label])
      toggle.addEventListener('change', () => setWanted(name, toggle.checked))
      return [name, toggle]
    }))
    const subSettings = BOARD_OPTIONS.filter(({ under }) => under)
      .map(({ name, under }) => ({ under, row: el('div', { class: 'ui-sub-setting' }, [optionSwitches.get(name)]) }))

    const sizeSelect = el('wa-select', { label: 'Coordinate font size', title: SIZE_HINT, size: 's' },
      SIZE_CHOICES.map((px) => el('wa-option', { value: String(px) }, [`${px} px`])))
    sizeSelect.addEventListener('change', () => setLook('size', Number(sizeSelect.value)))

    // A colour field says which of its states is in force: unset, a colour, or (the ink only) the page's text colour.
    const colourField = (label, lookName) => {
      const picker = el('input', { type: 'color', 'aria-label': label })
      const state = el('span', { class: 'ui-colour-state' })
      const reset = el('wa-button', { size: 's' }, ['Default', el('span', { class: 'ui-sr-only' }, [` ${label}`])])
      const show = () => {
        picker.value = pickerColour(lookName)
        state.textContent = lookStateName(lookName)
      }
      picker.addEventListener('input', () => {
        setLook(lookName, picker.value)
        show()
      })
      reset.addEventListener('click', () => {
        resetLook(lookName)
        show()
      })
      return { show, row: el('div', { class: 'ui-sub-setting ui-colour-field' }, [el('span', { class: 'ui-colour-label' }, [label]), state, picker, reset]) }
    }
    const colourFields = [
      colourField('Coordinate colour', 'ink'),
      colourField('Coordinate band colour (light theme)', 'band'),
      colourField('Highlight colour', 'highlight')
    ]
    subSettings.push(...[el('div', { class: 'ui-sub-setting' }, [sizeSelect]), ...colourFields.map(({ row }) => row)].map((row) => ({ under: 'coordinates', row })))
    const showSubSettings = () => subSettings.forEach(({ under, row }) => { row.hidden = !optionSwitches.get(under).checked })
    const optionRows = BOARD_OPTIONS.filter(({ under }) => !under).map(({ name }) => {
      optionSwitches.get(name).addEventListener('change', showSubSettings)
      return el('div', { class: 'ui-setting' }, [optionSwitches.get(name), ...subSettings.filter(({ under }) => under === name).map(({ row }) => row)])
    })

    const resetLayoutButton = el('wa-button', { size: 's' }, ['Reset layout'])
    resetLayoutButton.addEventListener('click', () => {
      dialog.open = false
      resetLayout()
    })

    const fileNote = el('span', { class: 'ui-settings-note', role: 'status' })
    const exportButton = el('wa-button', { size: 's' }, ['Export settings'])
    exportButton.addEventListener('click', () => {
      const { version, settings } = settingsStore.read()
      const body = JSON.stringify({ file: FILE_TAG, version, settings }, null, 2)
      const link = el('a', { href: URL.createObjectURL(new Blob([body], { type: 'application/json' })), download: `penpa-settings-${new Date().toLocaleDateString('en-CA')}.json` })
      link.click()
      URL.revokeObjectURL(link.href)
      fileNote.textContent = 'Settings exported.'
    })
    const picker = el('input', { type: 'file', accept: '.json,application/json', hidden: '', 'aria-label': 'Settings file' })
    picker.addEventListener('change', async () => {
      const [file] = picker.files
      picker.value = ''
      fileProblem.hidden = true
      if (!file) {
        return
      }
      try {
        settingsStore.write(readSettingsFile(await file.text()))
      } catch (e) {
        fileProblem.textContent = e.message
        fileProblem.hidden = false
        return
      }
      location.reload()
    })
    const importButton = el('wa-button', { size: 's' }, ['Import settings'])
    importButton.addEventListener('click', () => picker.click())
    const fileProblem = el('p', { class: 'ui-form-problem', role: 'alert', hidden: '' })
    const fileRow = el('div', { class: 'ui-setting' }, [el('div', { class: 'ui-setting-buttons' }, [exportButton, importButton, picker, fileNote]), fileProblem])

    const keyboardRows = [control(SHORTCUTS_ROW),
      el('div', { class: 'ui-setting ui-setting-buttons' }, [sheetButton])]

    const helpRows = [el('div', { class: 'ui-setting ui-setting-buttons' }, [welcomeButton]),
      el('ul', { class: 'ui-set-tips' }, [...SHARED_TIPS, ...(engine.isSetterPage ? SETTER_TIPS : SOLVE_TIPS)].map((tip) => el('li', {}, [tip])))]

    const pageRows = [el('div', { class: 'ui-setting' }, [theme]),
      el('div', { class: 'ui-setting' }, [brightness]),
      ...optionRows,
      el('div', { class: 'ui-setting ui-setting-buttons' }, [resetLayoutButton]),
      fileRow]

    const about = el('div', { class: 'ui-settings-about' }, [
      el('p', {}, [`${Identity.appOwner} is a fork of `, newTabLink(PENPA_URL, 'Penpa+'), ' by swaroopg92, with its own solve and setter pages. The puzzle engine is Penpa+\'s.']),
      el('p', {}, ['The original is ', newTabLink(ORIGINAL_URL, 'Penpa'), ' by Opt-Pan, which Penpa+ grew from through rjrudman\'s fork. Penpa+\'s ', newTabLink(CREDITS_URL, 'CREDITS.md'), ' names everyone else who built it.']),
      el('p', {}, ['Thanks to ', newTabLink(ZWEGNER_URL, 'Zach Wegner\'s Penpa+ copy'), ', which some of this fork\'s features come from, such as the Line + direction marks right-drag.']),
      el('p', {}, ['Penpa+ is under the ', newTabLink(PENPA_LICENCE_URL, 'MIT licence'), ':']),
      el('p', {}, ['Original Work/Project Initiator - Copyright (c) 2019 Opt-Pan']),
      el('p', {}, ['New Features/Upgrades - Copyright (c) 2020 Swaroop Guggilam']),
      el('p', {}, ['This fork\'s source: ', newTabLink(FORK_URL, 'chinstrap45/penpa-edit')]),
      el('p', {}, ['Built with the help of Claude (Anthropic\'s AI) as a coding assistant.'])])

    const contact = el('div', { class: 'ui-settings-about ui-settings-contact' }, [
      el('p', {}, ['Questions, bugs or suggestions? Message me on Discord: ', newTabLink(DISCORD_URL, '@ChinStrap')]),
      el('p', {}, ['Opening Penpa+ links here: ', newTabLink(SCRIPT_ENTRY_URL, 'the Redirect script')])])

    const progressRows = engine.isSetterPage
      ? PROGRESS_ROWS.map(control)
      : [control(SOLVE_PROGRESS_ROW), ...PROGRESS_ROWS.map(control), clearRow]
    const sections = sectionTabs([
      ['Page', pageRows],
      ['Board', BOARD_ROWS.map(control)],
      ['Checking', CHECKING_ROWS.map(control)],
      ['Progress', progressRows],
      ...(setter ? [['Setter', setter.rows]] : []),
      ['Keyboard', keyboardRows],
      ['Help', helpRows],
      ['About', [about, contact]]])
    const dialog = el('wa-dialog', { class: 'ui-settings', label: 'Settings', 'data-dialog': 'settings' }, [sections.node])
    // Done before the dialog opens, not on its `wa-show`, which can come after the visitor's first click.
    // On the section named `section`, and with the row of the option `show` in view.
    function openDialog ({ section, show } = {}) {
      const current = engine.getSettings()
      controls.forEach((show, name) => show(current[name]))
      const applies = engine.getPuzzleSettings()
      settingRows.forEach((row, name) => { row.hidden = !applies.includes(name) })
      optionSwitches.forEach((toggle, name) => { toggle.checked = isWanted(name) })
      // On the switch's row: Web Awesome's switch takes `title` for its own input and never shows it on the switch.
      for (const [name, why] of [['cornerName', 'Naming cells needs a grid of square cells.'], ['letters', 'Letters need a grid of square cells.']]) {
        const toggle = optionSwitches.get(name)
        toggle.disabled = !engine.hasSquareCells()
        toggle.parentElement.title = toggle.disabled ? why : ''
      }
      sizeSelect.value = String(getLook('size'))
      colourFields.forEach(({ show }) => show())
      showSubSettings()
      tag.hidden = current[CONFLICT_SETTING] !== CONFLICT_OFF_THIS_PUZZLE
      cleared.textContent = ''
      fileNote.textContent = ''
      fileProblem.hidden = true
      setter?.reset()
      theme.value = engine.getThemeChoice()
      brightness.value = String(getBrightness())
      if (section) {
        sections.choose(section)
      } else {
        sections.chooseFirst()
      }
      dialog.open = true
      if (show !== undefined) {
        if (!optionSwitches.has(show)) {
          throw new Error(`Settings has no option named "${show}"`)
        }
        optionSwitches.get(show).scrollIntoView({ block: 'nearest' })
      }
    }
    window.uiSettings = { open: openDialog }

    const gear = iconButton(GEAR_ICON, 'Settings', () => openDialog()).node
    gear.setAttribute('data-button', 'settings')
    bar.append(gear)
    document.querySelector('.ui-root').append(dialog, clearDialog, ...(setter ? [setter.confirm] : []))
  })
})()
