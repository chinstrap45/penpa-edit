// The phone page's Try. Keep and Discard are in a strip under the board where the keys leave it room; elsewhere the bar takes the Try's
// colour, and Try opens them in a sheet.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el } = window.uiKit
  const { createTrialRun } = window.trial
  const TRIAL_RULE = 'Keep or discard all you do next'

  // `page` holds the sizes phone.css sets, `keys` is the room the strip and the keys share, and `button` is the bar's Try. While `isBoardHidden()`
  // every button is off.
  function mount (page, keys, button, isBoardHidden) {
    const run = createTrialRun({ historyLength: () => engine.getState().historyLength, undoTo: engine.undoTo, onChange: () => render() })
    const ONE = [['Keep', run.keep], ['Discard', run.discard]]
    const ALL = [['Keep all', run.keepAll], ['Discard all', run.discardAll]]

    function actButton ([name, act], look) {
      const node = el('button', { type: 'button', class: name.startsWith('Discard') ? `${look} is-discard` : look }, [name])
      node.addEventListener('click', act)
      return node
    }

    const depthLabel = el('span', { class: 'ph-trial-depth' })
    const ruleLine = () => el('span', { class: 'ph-trial-what' }, [TRIAL_RULE])
    const buttons = ONE.map((entry) => actButton(entry, 'ph-trial-act'))
    const label = el('span', { class: 'ph-trial-label' }, [depthLabel, ruleLine()])
    const strip = el('div', { class: 'ph-trial', role: 'group', 'aria-label': 'Trial', hidden: '' }, [label, ...buttons])
    keys.append(strip)

    const px = (name) => parseFloat(getComputedStyle(page).getPropertyValue(name))
    const hasRoom = () => keys.clientHeight - px('--ph-note') - px('--ph-hint') >= px('--ph-keys-min') + px('--ph-trial-strip')
    const isInBar = () => page.classList.contains('is-trial-in-bar')
    const title = () => `Trial ${run.depth}`

    function openPanel () {
      const rows = [...ONE, ...(run.depth > 1 ? ALL : []), ['Another Try', run.try]]
      window.phoneSheet.open(title(), [ruleLine(), ...rows.map(([name, act]) => actButton([name, () => {
        window.phoneSheet.close()
        act()
      }], 'ph-row'))])
    }

    function render () {
      const { solved } = engine.getTimer()
      // The time then has Try's place, and with it the way to Keep and Discard.
      if (solved && run.depth) {
        run.keepAll()
        return
      }
      const isOn = run.depth > 0
      const isStrip = isOn && hasRoom()
      const hadFocus = strip.contains(document.activeElement)
      page.classList.toggle('has-trial-strip', isStrip)
      page.classList.toggle('is-trial-in-bar', isOn && !isStrip)
      strip.hidden = !isStrip
      if (depthLabel.textContent !== title()) {
        depthLabel.textContent = title()
      }
      ;[button, ...buttons].forEach((node) => { node.disabled = isBoardHidden() })
      if (isInBar()) {
        button.setAttribute('aria-haspopup', 'dialog')
        button.setAttribute('aria-description', `${title()} is on`)
      } else {
        button.removeAttribute('aria-haspopup')
        button.removeAttribute('aria-description')
      }
      // A focused button that has just been hidden would leave the focus on the page.
      if (hadFocus && document.activeElement.closest('[hidden]')) {
        button.focus()
      }
    }

    button.addEventListener('click', () => isInBar() ? openPanel() : run.try())
    engine.on('timer', render)
    engine.on('change', () => {
      run.sync()
      render()
    })
    new ResizeObserver(render).observe(keys)
    render()
    return {
      render,
      clear () {
        run.clear()
        render()
      }
    }
  }

  window.phoneTry = { mount }
})()
