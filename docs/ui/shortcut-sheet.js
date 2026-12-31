// The Help sheet, which the page's ? button and the `?` key open: every keyboard shortcut, its tips and the welcome.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, iconButton, onDeskReady } = window.uiKit

  const SHEET_KEY = '?'
  const HELP_ICON = '<circle cx="8" cy="8" r="6.3"/><path d="M6.1 6.2a2 2 0 1 1 2.6 1.9c-.5.2-.7.6-.7 1.1v.4"/><circle cx="8" cy="11.6" r=".4" fill="currentColor"/>'

  // Only what neither the welcome nor the cards say.
  const SHARED_TIPS = ['Cards move by their titles and fold by their arrows; all but Rules close with ×, and the Cards menu brings them back.']
  const SOLVE_TIPS = ['A puzzle opened in Penpa+ keeps its own progress there.']
  const SETTER_TIPS = [
    'Show Solution lays the answer over the puzzle.',
    'Share also names the puzzle; Test solve opens it on the solve page.',
    'Saved puzzles keeps every puzzle you change in this browser. Load opens an edit link or a puzz.link link as a new one.'
  ]

  window.uiKeys.describe('Page', [{ keys: SHEET_KEY, text: 'Show this sheet' }])

  // Commas in a row's `keys` separate its keycaps.
  const rowNode = ({ keys, text, state }) => el('li', { class: 'ui-shortcut' }, [
    el('span', { class: 'ui-shortcut-keys' }, keys.split(', ').map((key) => el('kbd', {}, [key]))),
    el('span', { class: 'ui-shortcut-text' }, [text, ...(state ? [' ', el('span', { class: 'ui-tag' }, [state])] : [])])
  ])

  onDeskReady(() => {
    const dialog = el('wa-dialog', { label: 'Help', class: 'ui-help-sheet' })
    document.querySelector('.ui-root').append(dialog)
    const tips = [...SHARED_TIPS, ...(engine.isSetterPage ? SETTER_TIPS : SOLVE_TIPS)]

    function open () {
      const welcome = el('button', { type: 'button', class: 'ui-help-welcome' }, ['Show the welcome'])
      welcome.addEventListener('click', () => {
        dialog.addEventListener('wa-after-hide', () => window.solveWelcome.start(), { once: true })
        dialog.open = false
      })
      dialog.replaceChildren(
        ...window.uiKeys.groups.map((group) => el('fieldset', { class: 'ui-settings-group' },
          [el('legend', {}, [group]), el('ul', { class: 'ui-shortcuts' }, window.uiKeys.rowsOf(group).map(rowNode))])),
        el('ul', { class: 'ui-help-tips' }, tips.map((tip) => el('li', {}, [tip]))),
        welcome)
      dialog.open = true
    }
    const button = iconButton(HELP_ICON, 'Help', open, SHEET_KEY).node
    button.setAttribute('data-button', 'help')
    window.shortcutSheet = { open, button }

    // Penpa+ would open a sheet of its own on `?` (or type one in Number mode). Any modifier counts: AltGr types `?` with Ctrl and Alt,
    // and Penpa+ ignores modifiers. A text field never gets here, so it types one.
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
