(function () {
  'use strict'

  const { el, floatingNotice, noticeStack, onDeskReady, undoBar, STAR_PATH, TRASH_PATH } = window.uiKit
  const { toolKey } = window.toolGuide
  const { presetGroups, loadPreset, savePreset, deletePreset, isStarred, toggleStar, onWrite } = window.presetList

  const SAVE_LABEL = 'Save pins…'
  const STAR_KEY = 'Enter'
  const DELETE_KEY = 'Delete'

  const ICON_ATTRS = 'width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"'

  const icon = (inner) => `<svg ${ICON_ATTRS}>${inner}</svg>`

  function entryButton (cls, label, key, svg, onClick) {
    const chord = `Shift+${key}`
    // Not in the Tab order: Tab leaves the field, which closes the list; the chord is the keyboard's way to it.
    const button = el('button', {
      type: 'button', class: `ui-entry-btn ${cls}`, 'aria-label': label, title: `${label} (${chord})`, 'aria-keyshortcuts': chord, tabindex: '-1'
    })
    button.innerHTML = svg
    button.addEventListener('click', onClick)
    return button
  }

  onDeskReady(({ root, cards }) => {
    // Said at each refused change, since each is one the solver asked for, until a later one is stored.
    let failure = null
    onWrite((isStored) => {
      if (isStored) {
        if (failure) {
          failure.node.hidden = true
        }
        return
      }
      if (!failure) {
        failure = floatingNotice()
        noticeStack(root).append(failure.node)
      }
      failure.show('Your presets cannot be saved: this browser\'s storage is full or blocked.')
    })

    const nameInput = el('wa-input', { class: 'ui-preset-name', label: 'Preset name', placeholder: 'Name this pin set', size: 's' })
    const saveName = el('wa-button', { variant: 'brand', size: 's' }, ['Save'])
    const cancelName = el('wa-button', { appearance: 'plain', variant: 'neutral', size: 's' }, ['Cancel'])
    const nameForm = el('div', { class: 'ui-preset-row ui-preset-name-row', hidden: '' }, [nameInput, saveName, cancelName])
    // A text button, so saving your own pins is not mistaken for saving the preset in the field.
    const save = el('wa-button', { class: 'ui-preset-save', appearance: 'outlined', variant: 'neutral', size: 's' }, [SAVE_LABEL])
    save.addEventListener('click', openForm)
    const pickRow = el('div', { class: 'ui-preset-row' }, [save])

    // The name form takes the preset row's place, so the card keeps its height.
    function showForm (shown) {
      nameForm.hidden = !shown
      pickRow.hidden = shown
    }

    const nameIsEmpty = () => !(nameInput.value ?? '').trim()
    // Each save button is off while it has nothing to save.
    function showSavable () {
      const noPins = window.pinList.list.length === 0
      save.disabled = noPins
      saveName.disabled = noPins || nameIsEmpty()
    }
    nameInput.addEventListener('input', showSavable)
    window.pinList.list.onChange(showSavable)

    function openForm () {
      showForm(true)
      nameInput.value = ''
      showSavable()
      nameInput.focus()
    }

    // A hidden control can keep the focus, so it is blurred and the next key goes to the board.
    function closeForm () {
      showForm(false)
      if (nameForm.contains(document.activeElement)) {
        document.activeElement.blur()
      }
    }

    function saveFromForm () {
      const name = nameInput.value.trim()
      if (saveName.disabled) {
        return
      }
      const saved = savePreset(name, window.pinList.list.snapshot())
      // Refused: the form stays, with its name, to try again.
      if (!saved) {
        return
      }
      // An undo for an earlier delete would put the older preset of that name over this one.
      undoRow.clear()
      if (saved.putBack) {
        showUndo(`Replaced “${name}”.`, `Undo replace of ${name}`, () => {
          saved.putBack()
          picker.redraw()
        })
      }
      closeForm()
    }

    showSavable()
    saveName.addEventListener('click', saveFromForm)
    cancelName.addEventListener('click', closeForm)
    nameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault()
        saveFromForm()
      }
    })
    // stopPropagation keeps Escape from the handlers that treat it as a board key.
    nameForm.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        closeForm()
      }
    })
    const undoRow = undoBar()
    // Whether the line is a delete's, which goes when the list closes and so cannot be reached by Tab: Ctrl+Z in the preset field undoes it.
    let clearOnListClose = false

    // Whether the line is Unpin all's, which would be stale once something is pinned again.
    let clearOnPin = false

    function showUndo (message, label, action, { untilListCloses = false, untilPinned = false } = {}) {
      undoRow.show(message, label, action)
      // Only a delete's line is of use while the list is open; any other would hide the list's first row.
      undoRow.node.classList.toggle('is-over-list', untilListCloses)
      clearOnListClose = untilListCloses
      clearOnPin = untilPinned
    }
    window.pinList.list.onChange(() => {
      if (clearOnPin && window.pinList.list.length) {
        clearOnPin = false
        undoRow.clear()
      }
    })

    function star (preset) {
      toggleStar(preset)
      picker.redraw()
    }

    function deleteSaved ({ name }) {
      const undoDelete = deletePreset(name)
      if (undoDelete) {
        showUndo(`Deleted “${name}”.`, `Undo delete of ${name}`, () => {
          undoDelete()
          picker.redraw()
        }, { untilListCloses: true })
      }
      picker.redraw()
    }

    // A preset's note stays out of the haystack, or a partial genre name ("pen", "li") would match it and Enter would load it.
    const entryOf = (preset) => ({
      key: preset.key,
      preset,
      haystack: (preset.isPuzzleDefaults ? `${preset.name} reset` : `${preset.name} ${preset.group}`).toLowerCase(),
      attrs: preset.isPuzzleDefaults ? undefined : { 'data-tools': preset.tools.map(toolKey).join(',') }
    })
    const groups = () => presetGroups().map(({ title, presets }) => ({ title, entries: presets.map(entryOf) }))

    const picker = window.combobox.create({
      idPrefix: 'preset',
      label: 'Pin presets',
      listLabel: 'Presets',
      placeholder: 'Load a preset…',
      noMatch: 'No preset matches.',
      listSpan: () => picker.node.parentElement,
      groups,
      renderEntry: ({ preset }) => preset.isPuzzleDefaults
        ? [preset.name, ' ', el('span', { class: 'ui-entry-note', 'aria-hidden': 'true' }, [preset.note])]
        : [preset.name],
      rowButtons: ({ preset }) => {
        if (preset.isPuzzleDefaults) {
          return []
        }
        const starButton = entryButton('ui-entry-star', `Favourite ${preset.name}`, STAR_KEY, icon(STAR_PATH), () => star(preset))
        starButton.setAttribute('aria-pressed', String(isStarred(preset)))
        return preset.saved
          ? [starButton, entryButton('ui-entry-delete', `Delete preset ${preset.name}`, DELETE_KEY, icon(TRASH_PATH), () => deleteSaved(preset))]
          : [starButton]
      },
      onPick: ({ preset }) => {
        loadPreset(window.pinList.list, preset, (undo) => showUndo(`Loaded “${preset.name}”.`, `Undo load of ${preset.name}`, undo))
      },
      onClose: () => {
        if (clearOnListClose) {
          undoRow.clear()
        }
      },
      onKey: (e, entry) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && clearOnListClose && undoRow.undo()) {
          return true
        }
        if (!e.shiftKey) {
          return false
        }
        // With nothing highlighted Shift+Enter does nothing, rather than picking the first match.
        if (e.key === STAR_KEY) {
          if (entry && !entry.preset.isPuzzleDefaults) {
            star(entry.preset)
          }
          return true
        }
        if (e.key === DELETE_KEY && entry?.preset.saved) {
          deleteSaved(entry.preset)
          return true
        }
        return false
      }
    })

    pickRow.prepend(picker.node)
    cards.pins.body.append(pickRow, nameForm, undoRow.node)

    window.pinBoard.offerUndoWith(showUndo)
  })
})()
