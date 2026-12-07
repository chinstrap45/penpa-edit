// A plain wa-dialog, so Web Awesome closes it on Escape and keys.js keeps that Escape from the board. Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, onDeskReady } = window.uiKit

  // The key of the tour this dialog replaced, kept so a visitor who has seen that is not welcomed.
  const WELCOME_KEY = 'chinstrap-solve-tour-v1'
  const WELCOME_SEEN = 'seen'

  const BLUE = 'var(--ui-accent)'
  const LIGHT_BLUE = 'oklch(0.6 0.13 255)'
  const WHITE = 'oklch(1 0 0)'

  // A pinned tool's chip: its colour down the left edge under its key, the chosen one ringed in that colour.
  const chip = (x, y, colour, key, chosen) => `<rect x="${x}" y="${y}" width="72" height="24" rx="5" fill="var(--ui-pic-paper)" stroke="${chosen ? colour : 'var(--ui-pic-line)'}" stroke-width="${chosen ? 2 : 1}"/>` +
    `<path d="M${x + 5} ${y}h15v24h-15a5 5 0 0 1-5-5v-14a5 5 0 0 1 5-5z" fill="${colour}"/>` +
    `<text x="${x + 10}" y="${y + 16}" font-size="11" font-weight="700" text-anchor="middle" fill="${WHITE}">${key}</text>` +
    `<rect x="${x + 28}" y="${y + 9}" width="34" height="6" rx="3" fill="var(--ui-pic-line)"/>`

  const PINNING = chip(14, 24, BLUE, 'Z', true) + chip(94, 24, 'oklch(0.52 0.15 320)', 'X') +
    chip(14, 56, 'oklch(0.55 0.12 145)', 'C') + chip(94, 56, 'oklch(0.58 0.13 45)', 'V')

  const GUESSING = '<rect x="18" y="22" width="60" height="60" fill="var(--ui-pic-paper)" stroke="var(--ui-pic-ink)" stroke-width="2"/>' +
    '<path d="M48 22v60M18 52h60" stroke="var(--ui-pic-line)"/>' +
    '<text x="33" y="44" font-size="18" text-anchor="middle" fill="var(--ui-pic-ink)">4</text>' +
    `<text x="63" y="74" font-size="18" text-anchor="middle" fill="${LIGHT_BLUE}">7?</text>` +
    `<rect x="98" y="24" width="64" height="24" rx="5" fill="${BLUE}"/>` +
    `<text x="130" y="40" font-size="12" font-weight="600" text-anchor="middle" fill="${WHITE}">Keep</text>` +
    '<rect x="98" y="56" width="64" height="24" rx="5" fill="var(--ui-pic-paper)" stroke="var(--ui-pic-line)"/>' +
    '<text x="130" y="72" font-size="12" font-weight="600" text-anchor="middle" fill="var(--ui-pic-ink)">Discard</text>'

  // The Setter page's layer switch on Solution, over a grid with an answer digit in it.
  const ANSWERING = '<rect x="18" y="22" width="60" height="60" fill="var(--ui-pic-paper)" stroke="var(--ui-pic-ink)" stroke-width="2"/>' +
    '<path d="M48 22v60M18 52h60" stroke="var(--ui-pic-line)"/>' +
    '<text x="33" y="44" font-size="18" text-anchor="middle" fill="var(--ui-pic-ink)">4</text>' +
    `<text x="63" y="74" font-size="18" text-anchor="middle" fill="${LIGHT_BLUE}">7</text>` +
    '<rect x="98" y="24" width="64" height="24" rx="5" fill="var(--ui-pic-paper)" stroke="var(--ui-pic-line)"/>' +
    '<text x="130" y="40" font-size="12" font-weight="600" text-anchor="middle" fill="var(--ui-pic-ink)">Problem</text>' +
    `<rect x="98" y="56" width="64" height="24" rx="5" fill="${BLUE}"/>` +
    `<text x="130" y="72" font-size="12" font-weight="600" text-anchor="middle" fill="${WHITE}">Solution</text>`

  // Three columns of cards, the right column's lower card dashed as closed, the cursor on its ×.
  const ARRANGING = '<rect x="14" y="16" width="40" height="72" rx="5" fill="var(--ui-pic-paper)" stroke="var(--ui-pic-line)"/>' +
    '<rect x="60" y="16" width="60" height="72" rx="5" fill="var(--ui-pic-paper)" stroke="var(--ui-pic-line)"/>' +
    '<rect x="126" y="16" width="40" height="32" rx="5" fill="var(--ui-pic-paper)" stroke="var(--ui-pic-line)"/>' +
    `<rect x="126" y="54" width="40" height="34" rx="5" fill="none" stroke="${LIGHT_BLUE}" stroke-width="2" stroke-dasharray="3 3"/>` +
    '<path d="M154 59l6 6M160 59l-6 6" stroke="var(--ui-pic-ink)" stroke-width="1.5"/>' +
    '<path d="M157 63l0 15 4-4 3 6 3-1.5-3-6 5-.5z" fill="var(--ui-pic-ink)" stroke="var(--ui-pic-paper)"/>'

  const SOLVER = {
    second: [GUESSING, 'Try a guess', 'Press Try, then keep or discard everything you entered since.'],
    close: 'Start solving'
  }
  const SETTER = {
    second: [ANSWERING, 'Draw the answer', 'Switch to Solution to draw the answer. Share copies the puzzle\'s links.'],
    close: 'Start setting'
  }
  const { second, close } = engine.isSetterPage ? SETTER : SOLVER

  const COLUMNS = [
    [PINNING, 'Pin your tools', 'Press Z, X, C, V, B or N to pick one. Tab or the mouse wheel steps through them all.'],
    second,
    [ARRANGING, 'Make it yours', 'The cards sit in three columns. Drag a title to move a card and the bars to resize; fold one with its arrow, close it with ×, and the Cards menu brings it back.']
  ]

  function column ([picture, heading, line]) {
    const node = el('div', { class: 'ui-welcome-column' }, [el('h3', {}, [heading]), el('p', {}, [line])])
    node.insertAdjacentHTML('afterbegin', `<svg viewBox="0 0 180 104" aria-hidden="true">${picture}</svg>`)
    return node
  }

  onDeskReady(() => {
    const root = document.querySelector('.ui-root')

    // Built afresh and removed on wa-after-hide, the end of its closing animation, when `onClosed` runs.
    function start (onClosed = () => {}) {
      const dialog = el('wa-dialog', { class: 'ui-welcome', label: 'Welcome to Penpa (chinstrap45 fork)' }, [
        el('div', { class: 'ui-welcome-columns' }, COLUMNS.map(column)),
        el('p', { class: 'ui-welcome-more' }, ['More tips are in Settings, under Help.']),
        el('wa-button', { slot: 'footer', variant: 'brand', 'data-dialog': 'close' }, [close])])
      dialog.addEventListener('wa-after-hide', (e) => {
        if (e.target === dialog) {
          dialog.remove()
          onClosed()
        }
      })
      root.append(dialog)
      dialog.open = true
    }

    window.solveWelcome = { start }
    if (localStorage.getItem(WELCOME_KEY) !== WELCOME_SEEN) {
      localStorage.setItem(WELCOME_KEY, WELCOME_SEEN)
      start(engine.holdClock())
    }
  })
})()
