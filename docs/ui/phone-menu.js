// The phone page's menu, in groups. A row that opens a sheet leaves the menu under it.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { CHANGE_SIZE_TITLE, clockText, el } = window.uiKit
  const { RESTART_QUESTION, NOT_SAVED_QUESTION, openInPenpa } = window.puzzleActions
  const { boardView, phoneSheet } = window
  const { templates, replayRows } = window.phoneRows
  const { LitElement, html } = window.lit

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

  class PhoneSize extends LitElement {
    constructor () {
      super()
      const { nodes, show } = window.sizeBoard.createSizeBoard((children) => el('button', { type: 'button', class: 'ph-size-key' }, children))
      // The size board redraws itself at each press.
      show()
      this.board = nodes
    }

    createRenderRoot () { return this }

    render () { return this.board }
  }
  customElements.define('ph-size', PhoneSize)

  const openSize = () => phoneSheet.open(CHANGE_SIZE_TITLE, [el('ph-size')])

  class PhoneMenu extends LitElement {
    constructor () {
      super()
      window.engineController(this, 'timer')
      // Its own for as long as the menu is open, so what the copying said stays across updates.
      this.replay = replayRows()
      this.canResize = engine.getSizeChanges().unavailable === null
    }

    createRenderRoot () { return this }

    pressClock () {
      if (engine.getTimer().covered) {
        engine.startTimer()
      } else {
        engine.pauseTimer()
      }
      phoneSheet.closeAll()
    }

    clockRow () {
      const { seconds, covered, solved } = engine.getTimer()
      const [icon, label] = solved ? ['solved', 'Solved in'] : covered ? ['resume', 'Resume the clock'] : ['pause', 'Pause the clock']
      return html`<button type="button" class="ph-row" ?disabled=${solved} @click=${this.pressClock}>${templates.icon(icon)}<span class="ph-row-name">${label}</span> <span class="ph-row-time">${clockText(seconds)}</span></button>`
    }

    render () {
      const { button } = templates
      // A paused board takes no change.
      const isDisabled = engine.getTimer().covered
      return [
        [button('Rules', this.openRules, { icon: 'rules' }), this.clockRow()],
        [
          templates.choice('Theme', THEMES, engine.getThemeChoice(), pickTheme, { icon: 'theme' }),
          templates.switch(window.phoneNumbers.TITLE, boardView.isWanted('coordinates'), (isOn) => boardView.setWanted('coordinates', isOn), { icon: 'numbers' })
        ],
        [
          button(window.phoneLink.TITLE, window.phoneLink.open, { icon: 'paste' }), button(window.phoneRecent.TITLE, window.phoneRecent.open, { icon: 'recent' }), ...this.replay,
          ...(this.canResize ? [button(CHANGE_SIZE_TITLE, openSize, { icon: 'size', isDisabled })] : []), button('Open in Penpa+', () => openInPenpa(askNotSaved), { icon: 'open' })
        ],
        [button('How to', window.phoneHowTo.open, { icon: 'howTo' }), button('Settings', window.phoneSettings.open, { icon: 'settings' })],
        [button('Restart', this.askRestart, { icon: 'restart', isDanger: true, isDisabled })]
      ].map((rows) => html`<div class="ph-menu-group">${rows}</div>`)
    }
  }
  customElements.define('ph-menu', PhoneMenu)

  // `openRules()` opens the rules, and `restart()` starts the puzzle again. Returns what opens the menu.
  function create ({ openRules, restart }) {
    const askRestart = () => phoneSheet.ask({
      ...RESTART_QUESTION,
      onConfirm: () => {
        phoneSheet.closeAll()
        restart()
      }
    })

    return function open () {
      const menu = el('ph-menu')
      Object.assign(menu, { openRules, askRestart })
      phoneSheet.open('Menu', [menu])
    }
  }

  window.phoneMenu = { create }
})()
