// The phone page's menu, in groups. A row that opens a sheet leaves the menu under it.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { CHANGE_SIZE_TITLE, clockText, el } = window.uiKit
  const { RESTART_QUESTION, NOT_SAVED_QUESTION, openInPenpa } = window.puzzleActions
  const { boardView, phoneSheet, vibration } = window
  const { iconNode, buttonRow, switchRow, choiceRow, replayRows } = window.phoneRows

  const THEMES = [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']]

  function pickTheme (theme) {
    engine.setTheme(theme)
    window.solvePage.paintTheme()
  }

  // The sheets give up their history entries first, or going back over them would undo the navigation.
  const askNotSaved = () => phoneSheet.ask({
    ...NOT_SAVED_QUESTION,
    onConfirm: () => {
      phoneSheet.closeAll()
      window.phoneBack.leave(NOT_SAVED_QUESTION.onConfirm)
    }
  })

  function openSize () {
    const { nodes, show } = window.sizeBoard.createSizeBoard((children) => el('button', { type: 'button', class: 'ph-size-key' }, children))
    show()
    phoneSheet.open(CHANGE_SIZE_TITLE, nodes)
  }

  function clockRow () {
    const name = el('span', { class: 'ph-row-name' })
    const time = el('span', { class: 'ph-row-time' })
    const node = el('button', { type: 'button', class: 'ph-row' }, [name, ' ', time])
    let icon = null
    node.addEventListener('click', () => {
      if (engine.getTimer().covered) {
        engine.startTimer()
      } else {
        engine.pauseTimer()
      }
      phoneSheet.closeAll()
    })
    function draw () {
      const { seconds, covered, solved } = engine.getTimer()
      const [nextIcon, label] = solved ? ['solved', 'Solved in'] : covered ? ['resume', 'Resume the clock'] : ['pause', 'Pause the clock']
      if (nextIcon !== icon) {
        icon = nextIcon
        node.querySelector('.ph-row-icon')?.remove()
        node.prepend(iconNode(icon))
        name.textContent = label
      }
      node.disabled = solved
      time.textContent = clockText(seconds)
    }
    draw()
    return { node, draw }
  }

  // `openRules()` opens the rules, and `restart()` starts the puzzle again. Returns what opens the menu.
  function create ({ openRules, restart }) {
    let clock = null
    engine.on('timer', () => clock?.draw())

    const askRestart = () => phoneSheet.ask({
      ...RESTART_QUESTION,
      onConfirm: () => {
        phoneSheet.closeAll()
        restart()
      }
    })

    return function open () {
      clock = clockRow()
      const canResize = engine.getSizeChanges().unavailable === null
      const size = buttonRow(CHANGE_SIZE_TITLE, openSize, { icon: 'size' })
      const again = buttonRow('Restart', askRestart, { icon: 'restart', isDanger: true })
      // A paused board takes no change.
      size.disabled = again.disabled = engine.getTimer().covered
      phoneSheet.open('Menu', [
        [buttonRow('Rules', openRules, { icon: 'rules' }), clock.node],
        [
          choiceRow('Theme', THEMES, engine.getThemeChoice(), pickTheme, { icon: 'theme' }),
          ...(vibration.isOffered ? [choiceRow('Vibration', vibration.CHOICES, vibration.choice(), vibration.choose, { icon: 'vibration' })] : []),
          switchRow('Row and column numbers', boardView.isWanted('coordinates'), (isOn) => boardView.setWanted('coordinates', isOn), { icon: 'numbers' })
        ],
        [buttonRow(window.phoneLink.TITLE, window.phoneLink.open, { icon: 'paste' }), ...replayRows(), ...(canResize ? [size] : []), buttonRow('Open in Penpa+', () => openInPenpa(askNotSaved), { icon: 'open' })],
        [buttonRow('How to', window.phoneHowTo.open, { icon: 'howTo' }), buttonRow('Settings', window.phoneSettings.open, { icon: 'settings' })],
        [again]
      ].map((rows) => el('div', { class: 'ph-menu-group' }, rows)))
    }
  }

  window.phoneMenu = { create }
})()
