// The Help sheet, which the bar's ? button and the `?` key open: its tips, the welcome, and every keyboard shortcut.
// Its rows come from `window.uiKeys.describe`, which the files that own keys call, so no list is kept here.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, iconButton, onDeskReady } = window.uiKit

  const SHEET_KEY = '?'
  const HELP_ICON = '<circle cx="8" cy="8" r="6.3"/><path d="M6.1 6.2a2 2 0 1 1 2.6 1.9c-.5.2-.7.6-.7 1.1v.4"/><circle cx="8" cy="11.6" r=".4" fill="currentColor"/>'

  // Only what the welcome does not say.
  const SHARED_TIPS = [
    'Recent keeps your last tools.',
    'Mode lists every tool this grid has.'
  ]
  const SOLVE_TIPS = ['Penpa+ opens this puzzle in Penpa+, which keeps its own progress.']
  const SETTER_TIPS = [
    'Problem and Solution pick the layer you draw on; Show solution lays the answer over the puzzle.',
    'Share names the puzzle and copies its links; Test solve opens it on the solve page.',
    'Saved puzzles keeps every puzzle you change in this browser. Load opens an edit link or a puzz.link link as a new one.'
  ]

  window.uiKeys.describe('Page', [{ keys: SHEET_KEY, text: 'Show this sheet' }])

  // A row's `keys` lists its alternatives with commas, a keycap each.
  const rowNode = ({ keys, text, state }) => el('li', { class: 'ui-shortcut' }, [
    el('span', { class: 'ui-shortcut-keys' }, keys.split(', ').map((key) => el('kbd', {}, [key]))),
    el('span', { class: 'ui-shortcut-text' }, [text, ...(state ? [' ', el('span', { class: 'ui-tag' }, [state])] : [])])
  ])

  onDeskReady(() => {
    const dialog = el('wa-dialog', { label: 'Help', class: 'ui-help-sheet' })
    document.querySelector('.ui-root').append(dialog)
    const tips = [...SHARED_TIPS, ...(engine.isSetterPage ? SETTER_TIPS : SOLVE_TIPS)]

    function open () {
      const welcome = el('wa-button', { size: 's' }, ['Show the welcome'])
      welcome.addEventListener('click', () => {
        dialog.addEventListener('wa-after-hide', () => window.solveWelcome.start(), { once: true })
        dialog.open = false
      })
      dialog.replaceChildren(
        el('div', { class: 'ui-help-top' }, [el('ul', { class: 'ui-help-tips' }, tips.map((tip) => el('li', {}, [tip]))), welcome]),
        ...window.uiKeys.groups.map((group) => el('fieldset', { class: 'ui-settings-group' },
          [el('legend', {}, [group]), el('ul', { class: 'ui-shortcuts' }, window.uiKeys.rowsOf(group).map(rowNode))])))
      dialog.open = true
    }
    const button = iconButton(HELP_ICON, 'Help', open, SHEET_KEY).node
    button.setAttribute('data-button', 'help')
    window.shortcutSheet = { open, button }

    // Answers `?` on the board, where Penpa+ would open a sheet of its own (or type a ? in Number mode), with any modifier (Ctrl
    // and Alt lend one to a ? typed with AltGr, and Penpa+ ignores modifiers); a text field never gets here, so it types one.
    window.uiKeys.add((e) => {
      if (e.key !== SHEET_KEY) {
        return
      }
      if (e.type === 'keydown' && !e.repeat) {
        e.preventDefault()
        open()
      }
      return 'ui'
    })
  })
})()
