// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { confirmDialog, el, iconButton, onDeskReady } = window.uiKit
  const { isWanted, setWanted, sizeControl, setLook, resetLook, pickerColour, lookStateName, BRIGHTNESS_CHOICES, getBrightness, setBrightness } = window.boardView
  const { BOARD_ROWS, CHECKING_ROWS, SOLVE_PROGRESS_ROW, PROGRESS_ROWS, BOARD_OPTIONS: ALL_BOARD_OPTIONS, BRIGHTNESS_LABEL, settingSection, clearProgressRow, settingsFileRow, newTabLink, credits, contactLine } = window.settingRows

  const GEAR_ICON = '<circle cx="8" cy="8" r="2.1"/><path d="M6.27 3.41 L6.58 1.66 L9.42 1.66 L9.73 3.41 L10.02 3.54 L11.48 2.51 L13.49 4.52 L12.46 5.98 L12.59 6.27 L14.34 6.58 L14.34 9.42 L12.59 9.73 L12.46 10.02 L13.49 11.48 L11.48 13.49 L10.02 12.46 L9.73 12.59 L9.42 14.34 L6.58 14.34 L6.27 12.59 L5.98 12.46 L4.52 13.49 L2.51 11.48 L3.54 10.02 L3.41 9.73 L1.66 9.42 L1.66 6.58 L3.41 6.27 L3.54 5.98 L2.51 4.52 L4.52 2.51 L5.98 3.54Z"/>'

  const SHORTCUTS_ROW = ['shortcuts_enabled', 'Z, X, C, V, B and N shortcuts']
  const SETTER_ROWS = [['mousemiddle_button', 'Middle mouse button', [[1, 'Does nothing'], [2, 'Switches Problem / Solution']]]]

  const SCRIPT_ENTRY_URL = 'https://chinstrap45.github.io/sudokupad-scripts/#penpa-redirect'

  const THEMES = [['system', 'Same as my system'], ['light', 'Light'], ['dark', 'Dark']]

  function sectionTabs (sections) {
    const tabs = sections.map(([title], i) => el('button', { type: 'button', role: 'tab', id: `ui-set-tab-${i}`, 'aria-controls': `ui-set-panel-${i}`, 'data-tab': title.toLowerCase() }, [title]))
    const panels = sections.map(([title, children], i) => el('div', { role: 'tabpanel', id: `ui-set-panel-${i}`, 'aria-labelledby': `ui-set-tab-${i}`, 'data-tab-panel': title.toLowerCase() }, children))
    const rail = el('div', { class: 'ui-set-rail', role: 'tablist', 'aria-label': 'Sections', 'aria-orientation': 'vertical' }, tabs)
    const pane = el('div', { class: 'ui-set-pane' }, panels)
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

  onDeskReady(({ root, corners, resetLayout }) => {
    const dialogs = []
    const make = {
      toggle (label, onChange) {
        const node = el('wa-switch', {}, [label])
        node.addEventListener('change', () => onChange(node.checked))
        return { node, show: (value) => { node.checked = value } }
      },
      select (label, choices, onChange) {
        const node = el('wa-select', { label, size: 's' }, choices.map(([value, text]) => el('wa-option', { value: String(value) }, [text])))
        node.addEventListener('change', () => onChange(choices.find(([value]) => String(value) === node.value)[0]))
        return { node, show: (value) => { node.value = String(value) } }
      },
      button (label, onPress, isDanger = false) {
        const node = el('wa-button', isDanger ? { size: 's', variant: 'danger', appearance: 'outlined' } : { size: 's' }, [label])
        node.addEventListener('click', onPress)
        return node
      },
      ask (question) {
        const dialog = confirmDialog(question)
        dialogs.push(dialog)
        return () => { dialog.open = true }
      }
    }

    function progressSection () {
      // The Setter page keeps no solve progress to switch off or clear.
      if (engine.isSetterPage) {
        return settingSection(PROGRESS_ROWS, make)
      }
      const settings = settingSection([SOLVE_PROGRESS_ROW, ...PROGRESS_ROWS], make)
      const clear = clearProgressRow(make)
      return {
        rows: [...settings.rows, clear.row],
        refresh: () => {
          settings.refresh()
          clear.refresh()
        }
      }
    }

    function setterSection () {
      const note = el('span', { class: 'ui-settings-note', role: 'status' })
      const ask = make.ask({
        label: 'Go back to the defaults?',
        text: 'This removes the settings saved in this browser, for this page and the solve page, the saved Tab set included. Puzzles, progress, pin presets, theme, layout and this page\'s other settings stay.',
        cancel: 'Cancel',
        confirm: 'Clear settings',
        onConfirm: () => {
          engine.clearSavedSettings()
          note.textContent = 'Saved settings cleared. The page starts from the defaults at its next load.'
        }
      })
      const button = make.button('Clear saved settings', ask, true)
      const settings = settingSection(SETTER_ROWS, make)
      return {
        rows: [...settings.rows, el('div', { class: 'ui-setting ui-setting-buttons' }, [button, note])],
        refresh: () => {
          settings.refresh()
          note.textContent = ''
        }
      }
    }

    function keyboardSection () {
      const settings = settingSection([SHORTCUTS_ROW], make)
      const sheetButton = make.button('Keyboard shortcuts', () => {
        dialog.open = false
        window.shortcutSheet.open()
      })
      return { rows: [...settings.rows, el('div', { class: 'ui-setting ui-setting-buttons' }, [sheetButton])], refresh: settings.refresh }
    }

    function pageSection () {
      const theme = el('wa-select', { label: 'Theme', size: 's', class: 'ui-theme-select' },
        THEMES.map(([value, text]) => el('wa-option', { value }, [text])))
      theme.addEventListener('change', () => {
        engine.setTheme(theme.value)
        colourFields.forEach(({ show }) => show())
      })

      const brightness = make.select(BRIGHTNESS_LABEL, BRIGHTNESS_CHOICES.map((percent) => [percent, `${percent}%`]), setBrightness)

      // The Setter page never crops (engine.setCropWanted).
      const BOARD_OPTIONS = ALL_BOARD_OPTIONS.filter(({ name }) => !(engine.isSetterPage && name === 'crop'))
      const optionSwitches = new Map(BOARD_OPTIONS.map(({ name, label }) => {
        const toggle = el('wa-switch', {}, [label])
        toggle.addEventListener('change', () => setWanted(name, toggle.checked))
        return [name, toggle]
      }))
      const subSettings = BOARD_OPTIONS.filter(({ under }) => under)
        .map(({ name, under }) => ({ under, row: el('div', { class: 'ui-sub-setting' }, [optionSwitches.get(name)]) }))

      const sizeField = () => {
        const label = 'Coordinate font size'
        const { slider, readout, show } = sizeControl(label)
        const reset = el('wa-button', { size: 's' }, ['Default', el('span', { class: 'ui-sr-only' }, [` ${label}`])])
        reset.addEventListener('click', () => {
          resetLook('size')
          show()
        })
        return { show, row: el('div', { class: 'ui-sub-setting ui-colour-field' }, [el('span', { class: 'ui-colour-label' }, [label]), slider, readout, reset]) }
      }
      const size = sizeField()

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
        colourField('Coordinate background colour (light theme)', 'band'),
        colourField('Highlight colour', 'highlight')
      ]
      subSettings.push(...[size.row, ...colourFields.map(({ row }) => row)].map((row) => ({ under: 'coordinates', row })))
      const showSubSettings = () => subSettings.forEach(({ under, row }) => { row.hidden = !optionSwitches.get(under).checked })
      const optionRows = BOARD_OPTIONS.filter(({ under }) => !under).map(({ name }) => {
        optionSwitches.get(name).addEventListener('change', showSubSettings)
        return el('div', { class: 'ui-setting' }, [optionSwitches.get(name), ...subSettings.filter(({ under }) => under === name).map(({ row }) => row)])
      })

      const resetLayoutButton = make.button('Reset layout', () => {
        dialog.open = false
        resetLayout()
      })
      const file = settingsFileRow(make)

      const refresh = () => {
        optionSwitches.forEach((toggle, name) => { toggle.checked = isWanted(name) })
        // On the switch's row: Web Awesome's switch takes `title` for its own input and never shows it on the switch.
        for (const { name, squareOnly } of BOARD_OPTIONS.filter((option) => option.squareOnly)) {
          const toggle = optionSwitches.get(name)
          toggle.disabled = !engine.hasSquareCells()
          toggle.parentElement.title = toggle.disabled ? squareOnly : ''
        }
        size.show()
        colourFields.forEach(({ show }) => show())
        showSubSettings()
        file.refresh()
        theme.value = engine.getThemeChoice()
        brightness.show(getBrightness())
      }
      const rows = [el('div', { class: 'ui-setting' }, [theme]),
        el('div', { class: 'ui-setting' }, [brightness.node]),
        ...optionRows,
        el('div', { class: 'ui-setting ui-setting-buttons' }, [resetLayoutButton]),
        file.row]
      const scrollToOption = (name) => {
        if (!optionSwitches.has(name)) {
          throw new Error(`Settings has no option named "${name}"`)
        }
        optionSwitches.get(name).scrollIntoView({ block: 'nearest' })
      }
      return { rows, refresh, scrollToOption }
    }

    function aboutSection () {
      const contact = el('div', { class: 'ui-settings-about ui-settings-contact' }, [
        contactLine(),
        el('p', {}, ['Opening Penpa+ links here: ', newTabLink(SCRIPT_ENTRY_URL, 'the Redirect script')])])
      return { rows: [credits(), contact], refresh: () => {} }
    }

    const page = pageSection()
    const sectionList = [
      ['Page', page],
      ['Board', settingSection(BOARD_ROWS, make)],
      ['Checking', settingSection(CHECKING_ROWS, make)],
      ['Progress', progressSection()],
      ...(engine.isSetterPage ? [['Setter', setterSection()]] : []),
      ['Keyboard', keyboardSection()],
      ['About', aboutSection()]]
    const sections = sectionTabs(sectionList.map(([title, { rows }]) => [title, rows]))
    const dialog = el('wa-dialog', { class: 'ui-settings', label: 'Settings', 'data-dialog': 'settings' }, [sections.node])
    // Done before the dialog opens, not on its `wa-show`, which can come after the visitor's first click.
    function openDialog ({ section, show } = {}) {
      sectionList.forEach(([, { refresh }]) => refresh())
      if (section) {
        sections.choose(section)
      } else {
        sections.chooseFirst()
      }
      dialog.open = true
      if (show !== undefined) {
        page.scrollToOption(show)
      }
    }
    window.uiSettings = { open: openDialog }

    const gear = iconButton(GEAR_ICON, 'Settings', () => openDialog()).node
    gear.setAttribute('data-button', 'settings')
    corners.right.append(window.shortcutSheet.button, gear)
    root.append(dialog, ...dialogs)
  })
})()
