// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { dialogAsked, el, onDeskReady } = window.uiKit

  const BLUE = 'var(--ui-accent)'
  const LIGHT_BLUE = 'oklch(0.6 0.13 255)'
  const WHITE = 'oklch(1 0 0)'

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

  const ANSWERING = '<rect x="18" y="22" width="60" height="60" fill="var(--ui-pic-paper)" stroke="var(--ui-pic-ink)" stroke-width="2"/>' +
    '<path d="M48 22v60M18 52h60" stroke="var(--ui-pic-line)"/>' +
    '<text x="33" y="44" font-size="18" text-anchor="middle" fill="var(--ui-pic-ink)">4</text>' +
    `<text x="63" y="74" font-size="18" text-anchor="middle" fill="${LIGHT_BLUE}">7</text>` +
    '<rect x="98" y="24" width="64" height="24" rx="5" fill="var(--ui-pic-paper)" stroke="var(--ui-pic-line)"/>' +
    '<text x="130" y="40" font-size="12" font-weight="600" text-anchor="middle" fill="var(--ui-pic-ink)">Problem</text>' +
    `<rect x="98" y="56" width="64" height="24" rx="5" fill="${BLUE}"/>` +
    `<text x="130" y="72" font-size="12" font-weight="600" text-anchor="middle" fill="${WHITE}">Solution</text>`

  const row = (y, width, chosen) => `<rect x="34" y="${y}" width="${width}" height="6" rx="3" fill="var(--ui-pic-line)"/>` +
    `<path d="M139 ${y - 2}h5l-.8 4 2.3 2.6h-8l2.3-2.6zM141.5 ${y + 4.6}v4.4" fill="${chosen ? BLUE : 'none'}" stroke="${chosen ? BLUE : 'var(--ui-pic-ink)'}" stroke-width="1.2" stroke-linejoin="round"/>`

  const FINDING = '<rect x="20" y="10" width="140" height="84" rx="6" fill="var(--ui-pic-paper)" stroke="var(--ui-pic-line)"/>' +
    `<rect x="28" y="17" width="124" height="18" rx="4" fill="var(--ui-pic-paper)" stroke="${BLUE}" stroke-width="2"/>` +
    '<text x="35" y="30" font-size="11" fill="var(--ui-pic-ink)">Search tools\u2026</text>' +
    row(44, 52, true) + row(61, 74) + row(78, 40)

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
    [FINDING, 'Find a tool', 'Mode lists them all; pin the ones you use.']
  ]

  function column ([picture, heading, line]) {
    const node = el('div', { class: 'ui-welcome-column' }, [el('h3', {}, [heading]), el('p', {}, [line])])
    node.insertAdjacentHTML('afterbegin', `<svg viewBox="0 0 180 104" aria-hidden="true">${picture}</svg>`)
    return node
  }

  onDeskReady(() => {
    const root = document.querySelector('.ui-root')

    function start (onClosed = () => {}) {
      const dialog = el('wa-dialog', { class: 'ui-welcome', label: `Welcome to ${Identity.appOwner}` }, [
        el('div', { class: 'ui-welcome-columns' }, COLUMNS.map(column)),
        el('p', { class: 'ui-welcome-more' }, ['More tips and every shortcut: press ? or the ? button.']),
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
    // A dialog asked for across a reload is not covered; the welcome waits for the next visit.
    if (settingsStore.get('welcomeSeen') !== true && dialogAsked === null) {
      settingsStore.set('welcomeSeen', true)
      start(engine.holdClock())
    }
  })
})()
