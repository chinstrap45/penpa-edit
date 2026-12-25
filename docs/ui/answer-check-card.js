// The Setter page's Answer check card (#726, prototype variant B of #723): one list of the layers an answer check can compare, a One answer /
// Several answers switch, the layers drawn on the Solution layer first and ticked once for each puzzle, a ticked layer's options
// under it, a warning on a layer drawn but not ticked or ticked with nothing drawn, a status line above the list, the list folded under "All layers"
// (opened by itself when a new warning appears), and "Tick drawn layers" once a layer is drawn. `LAYERS` is the table of
// Penpa+'s answer check boxes (`and` for One answer, `or` for Several answers; null where Penpa+ has none); `engine.getAnswerCheck` and
// `engine.setAnswerCheck` read and write them. Only edit.html loads this file. Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, onDeskReady, readSetting } = window.uiKit

  // The Saved puzzles ids of the puzzles whose drawn layers were ticked once already, so a setter's own unticking is kept through a reload.

  // `implies` marks an option whose box Penpa+ reads as the layer's own check, so ticking it alone checks the layer.
  const option = (name, and, or, implies = false) => ({ name, and, or, implies })
  // `boxName` is the name Penpa+'s boxes carry (`sol_<boxName>`, `sol_or_<boxName>`), the layer's key unless it says otherwise.
  const layer = (key, name, options = [], boxName = key) => ({ key, name, and: `sol_${boxName}`, or: `sol_or_${boxName}`, options })
  const LAYERS = [
    layer('surface', 'Shading', [option('Match exact colours', 'sol_surface_exact', 'sol_or_surface_exact', true)]),
    layer('number', 'Numbers'),
    layer('line', 'Lines', [
      option('Match exact line styles', 'sol_loopline_exact', 'sol_or_loopline_exact', true),
      option('Ignore line segments given in the puzzle', 'sol_ignoreloopline', null)
    ], 'loopline'),
    layer('edge', 'Edges', [
      option('Match exact edge styles', 'sol_loopedge_exact', 'sol_or_loopedge_exact', true),
      option('Ignore edges on the grid border and givens', 'sol_ignoreborder', null)
    ], 'loopedge'),
    ...[['wall', 'Walls'], ['square', 'Squares'], ['circle', 'Circles'], ['tri', 'Corner triangles'], ['arrow', 'Arrows'],
      ['math', 'Maths signs'], ['battleship', 'Battleships'], ['tent', 'Tents'], ['star', 'Stars'], ['akari', 'Lightbulbs'], ['mine', 'Mines']]
      .map(([key, name]) => layer(key, name))
  ]

  const DRAWN_WARNING = 'Drawn but not checked: solvers can leave it out.'
  const EMPTY_WARNING = 'Checked but nothing drawn: every solve must leave it empty.'
  const HINTS = {
    one: 'A solve must match the answer on the Solution layer.',
    several: 'A solve that matches any of the answers you enter passes.'
  }

  const column = (several) => (several ? 'or' : 'and')
  const idsOf = (layer) => [layer, ...layer.options]

  // Whether `layer` is checked in `ticked` (a Set of box ids) of one column: its own box, or an option that Penpa+ reads as the check.
  const isOn = (layer, ticked, several) => {
    const col = column(several)
    return ticked.has(layer[col]) || layer.options.some((option) => option.implies && option[col] && ticked.has(option[col]))
  }

  // The warning on a layer drawn and not checked, or checked with nothing drawn; null on any other.
  const warningOf = (layer, ticked, drawn, several) => {
    const isDrawn = drawn.includes(layer.key)
    if (isDrawn === isOn(layer, ticked, several)) {
      return null
    }
    return isDrawn ? DRAWN_WARNING : EMPTY_WARNING
  }

  // The ids that tick each drawn layer, in the column of `several`.
  const drawnIds = (drawn, several) => new Set(LAYERS.filter((layer) => drawn.includes(layer.key)).map((layer) => layer[column(several)]))

  // Moving between columns carries each tick across, where the other column has the box, and drops it where it has none.
  function carry (ticked, fromSeveral, toSeveral) {
    const [from, to] = [column(fromSeveral), column(toSeveral)]
    const next = new Set()
    LAYERS.flatMap(idsOf).forEach((item) => {
      if (ticked.has(item[from]) && item[to]) {
        next.add(item[to])
      }
    })
    return next
  }

  onDeskReady(({ cards }) => {
    const card = cards.answer
    // What the switch shows while nothing is ticked, since Penpa+ then has no column to read it from.
    let several = false
    let drawnSignature = ''
    // The layer list stays as the setter left it, except that a warning not there at the last drawing opens it.
    let isListOpen = false
    let warned = new Set()

    const apply = (ticked) => engine.setAnswerCheck({ ticked: [...ticked] })

    // The first time the card shows a puzzle with something drawn and no answer check, the drawn layers are ticked; a puzzle that has a check
    // keeps it. Either settles the puzzle, whose ticks are the setter's from then on.
    function tickOnce () {
      const id = engine.savedPuzzles.currentId()
      const done = readSetting('answerTicked', (stored) => Array.isArray(stored), [], 'a list of Saved puzzles ids')
      if (done.includes(id)) {
        return
      }
      const drawn = engine.getDrawnLayers()
      const hasCheck = engine.getAnswerCheck().ticked.length > 0
      if (drawn.length === 0 && !hasCheck) {
        return
      }
      if (!hasCheck) {
        apply(drawnIds(drawn, several))
      }
      const listed = new Set(engine.savedPuzzles.list().map((entry) => entry.id))
      settingsStore.set('answerTicked', [...done.filter((kept) => listed.has(kept)), id])
    }

    function box (id, ticked, onChange) {
      const input = el('input', { type: 'checkbox', id: `ui-answer-${id}`, 'data-place': id })
      input.checked = ticked.has(id)
      input.addEventListener('change', () => onChange(input.checked))
      return input
    }

    function row (layer, { ticked, drawn }) {
      const on = isOn(layer, ticked, several)
      const col = column(several)
      const isDrawn = drawn.includes(layer.key)
      const toggle = (checked) => {
        const next = new Set(ticked)
        idsOf(layer).forEach((item) => next.delete(item[col]))
        if (checked) {
          next.add(layer[col])
        }
        apply(next)
        render()
      }
      const main = box(layer[col], new Set(on ? [layer[col]] : []), toggle)
      const items = [el('li', { class: `ui-answer-row${isDrawn ? ' is-drawn' : ''}` }, [
        main,
        el('label', { for: main.id }, [layer.name]),
        ...(isDrawn ? [el('span', { class: 'ui-answer-drawn', title: 'You drew this on the Solution layer' }, ['drawn'])] : [])
      ])]
      if (on) {
        layer.options.filter((option) => option[col]).forEach((option) => {
          const input = box(option[col], ticked, (checked) => {
            const next = new Set(ticked)
            checked ? next.add(option[col]) : next.delete(option[col])
            apply(next)
            render()
          })
          items.push(el('li', { class: 'ui-answer-option' }, [input, ' ', el('label', { for: input.id }, [option.name])]))
        })
      }
      const warning = warningOf(layer, ticked, drawn, several)
      if (warning) {
        items.push(el('li', { class: 'ui-answer-option ui-answer-warn' }, [warning]))
      }
      return items
    }

    function switchButton (label, toSeveral) {
      const button = el('button', { type: 'button', 'aria-pressed': String(several === toSeveral), 'data-place': label }, [label])
      button.addEventListener('click', () => {
        if (several === toSeveral) {
          return
        }
        const next = carry(new Set(engine.getAnswerCheck().ticked), several, toSeveral)
        several = toSeveral
        apply(next)
        render()
      })
      return button
    }

    function render () {
      const check = engine.getAnswerCheck()
      const drawn = engine.getDrawnLayers()
      if (check.ticked.length > 0) {
        several = check.several
      }
      const ticked = new Set(check.ticked)
      const state = { ticked, drawn }
      const used = LAYERS.filter((layer) => drawn.includes(layer.key) || isOn(layer, ticked, several))
      const rest = LAYERS.filter((layer) => !used.includes(layer))
      const count = LAYERS.filter((layer) => isOn(layer, ticked, several)).length
      const otherLayers = used.length === 0 || rest.length === 0 ? [] : [el('div', { class: 'ui-answer-sep' }, ['Other layers'])]
      const tick = el('button', { type: 'button', class: 'ui-answer-tick', 'data-place': 'tick' }, ['Tick drawn layers'])
      tick.addEventListener('click', () => {
        apply(drawnIds(engine.getDrawnLayers(), several))
        render()
      })
      let status = count ? `Checks ${count} layer${count > 1 ? 's' : ''}.` : 'No answer check.'
      if (!count && drawn.length === 0) {
        status += ' Nothing drawn on the Solution layer yet.'
      }
      const warnings = LAYERS.map((layer) => [layer.key, warningOf(layer, ticked, drawn, several)])
        .filter(([, warning]) => warning).map((pair) => pair.join())
      if (warnings.some((warning) => !warned.has(warning))) {
        isListOpen = true
      }
      warned = new Set(warnings)
      const summary = el('summary', { class: 'ui-answer-sep', 'data-place': 'layers' }, [`All layers (${LAYERS.length})`])
      const list = el('details', { class: 'ui-answer-layers' }, [
        summary,
        el('ul', { class: 'ui-answer-list' }, used.flatMap((layer) => row(layer, state))),
        ...otherLayers,
        el('ul', { class: 'ui-answer-list' }, rest.flatMap((layer) => row(layer, state)))
      ])
      list.open = isListOpen
      // A click, not `toggle`, which `list.open` above fires too. The list is still as it was here.
      summary.addEventListener('click', () => {
        isListOpen = !list.open
      })
      const focused = document.activeElement?.dataset?.place
      drawnSignature = JSON.stringify([drawn, check])
      card.body.replaceChildren(
        el('div', { class: 'ui-answer-switch', role: 'group', 'aria-label': 'How many answers' }, [switchButton('One answer', false), switchButton('Several answers', true)]),
        el('p', { class: 'ui-answer-hint' }, [several ? HINTS.several : HINTS.one]),
        el('div', { class: 'ui-answer-status' }, [el('span', {}, [status]), ...(drawn.length ? [tick] : [])]),
        list
      )
      // The list is drawn afresh, so a keyboard user's place is put back.
      if (focused !== undefined) {
        [...card.body.querySelectorAll('[data-place]')].find((node) => node.dataset.place === focused)?.focus()
      }
    }

    const show = () => {
      if (card.node.hidden) {
        return
      }
      tickOnce()
      if (JSON.stringify([engine.getDrawnLayers(), engine.getAnswerCheck()]) !== drawnSignature) {
        render()
      }
    }

    new MutationObserver(show).observe(card.node, { attributes: true, attributeFilter: ['hidden'] })
    engine.on('change', show)
    show()
  })
})()
