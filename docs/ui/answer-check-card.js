// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el, onDeskReady, readSetting } = window.uiKit

  // Penpa+ reads an option's box as the layer's own check too. `idle`: the option changes nothing, so it is not shown.
  const option = (name, and, or, idle = () => false) => ({ name, and, or, idle })
  const layer = (key, name, options = [], boxName = key) => ({ key, name, and: `sol_${boxName}`, or: `sol_or_${boxName}`, options })
  const LAYERS = [
    layer('surface', 'Shading', [option('Match exact colours', 'sol_surface_exact', 'sol_or_surface_exact')]),
    layer('number', 'Numbers'),
    layer('line', 'Lines', [
      option('Match exact line styles', 'sol_loopline_exact', 'sol_or_loopline_exact'),
      option('Ignore line segments given in the puzzle', 'sol_ignoreloopline', null)
    ], 'loopline'),
    layer('edge', 'Edges', [
      option('Match exact edge styles', 'sol_loopedge_exact', 'sol_or_loopedge_exact'),
      // Penpa+ compares exact styles before it looks at this box.
      option('Ignore edges on the grid border and givens', 'sol_ignoreborder', null,
        (check) => check.bordersIgnored || check.ticked.includes('sol_loopedge_exact'))
    ], 'loopedge'),
    ...[['wall', 'Walls'], ['square', 'Squares'], ['circle', 'Circles'], ['tri', 'Corner triangles'], ['arrow', 'Arrows'],
      ['math', 'Maths signs'], ['battleship', 'Battleships'], ['tent', 'Tents'], ['star', 'Stars'], ['akari', 'Lightbulbs'], ['mine', 'Mines']]
      .map(([key, name]) => layer(key, name))
  ]

  // Far past the Saved puzzles list, so a puzzle still listed is not forgotten.
  const TICKED_KEPT = 1000

  const DRAWN_WARNING = 'Drawn but not checked: solvers can leave it out.'
  // Penpa+ skips an empty list with Several answers.
  const EMPTY_WARNINGS = {
    one: 'Checked but nothing drawn: every solve must leave it empty.',
    several: 'Checked but nothing drawn: with Several answers this tick does nothing.'
  }
  const HINTS = {
    one: 'A solve must match the answer on the Solution layer.',
    several: 'A solve passes when any one ticked layer matches, not all of them. Symbols count by cell, whatever the variant ' +
      '(maths signs keep theirs). Given lines and edges are ignored. A “Match exact” option adds another way to pass; it does not make ' +
      'the check stricter.'
  }

  const column = (several) => (several ? 'or' : 'and')
  const idsOf = (layer) => [layer, ...layer.options]

  const isOn = (layer, ticked, several) => {
    const col = column(several)
    return ticked.has(layer[col]) || layer.options.some((option) => ticked.has(option[col]))
  }

  // The warning on a layer drawn and not checked, or checked with nothing drawn; null on any other.
  const warningOf = (layer, ticked, drawn, several) => {
    const isDrawn = drawn.includes(layer.key)
    if (isDrawn === isOn(layer, ticked, several)) {
      return null
    }
    return isDrawn ? DRAWN_WARNING : EMPTY_WARNINGS[several ? 'several' : 'one']
  }

  const drawnIds = (drawn, several) => new Set(LAYERS.filter((layer) => drawn.includes(layer.key)).map((layer) => layer[column(several)]))

  function carry (ticked, fromSeveral, toSeveral) {
    const [from, to] = [column(fromSeveral), column(toSeveral)]
    const next = new Set()
    LAYERS.forEach((layer) => {
      const carried = idsOf(layer).filter((item) => ticked.has(item[from]) && item[to]).map((item) => item[to])
      // A checked layer stays checked where none of its ticked boxes has a counterpart.
      if (carried.length === 0 && isOn(layer, ticked, fromSeveral)) {
        carried.push(layer[to])
      }
      carried.forEach((id) => next.add(id))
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
    // Whether the skipped marks are outlined on the board.
    let isShowing = false

    const readOutlines = () => engine.getUncheckedMarks()
    const signatureOf = () => JSON.stringify([engine.getDrawnLayers(), engine.getAnswerCheck(), engine.getUncheckedMarks().length])

    const apply = (ticked) => engine.setAnswerCheck({ ticked: [...ticked] })

    // Once per puzzle, so a setter's own unticking survives a reload.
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
      // Not pruned to this tab's Saved puzzles list, which another tab's puzzles are missing from.
      settingsStore.set('answerTicked', [...done, id].slice(-TICKED_KEPT))
    }

    function box (id, ticked, onChange) {
      const input = el('input', { type: 'checkbox', id: `ui-answer-${id}`, 'data-place': id })
      input.checked = ticked.has(id)
      input.addEventListener('change', () => onChange(input.checked))
      return input
    }

    function row (layer, { check, ticked, drawn }) {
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
        layer.options.filter((option) => option[col] && !option.idle(check)).forEach((option) => {
          const input = box(option[col], ticked, (checked) => {
            const next = new Set(ticked)
            checked ? next.add(option[col]) : next.delete(option[col])
            if (!isOn(layer, next, several)) {
              next.add(layer[col])
            }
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

    function uncheckedLine (count) {
      const button = el('button', { type: 'button', class: 'ui-answer-show', 'aria-pressed': String(isShowing), 'data-place': 'show' }, ['Show'])
      button.addEventListener('click', () => {
        isShowing = !isShowing
        render()
      })
      const text = count === 1 ? "1 mark on the Solution layer isn't checked" : `${count} marks on the Solution layer aren't checked`
      return el('div', { class: 'ui-answer-unchecked' }, [el('span', {}, [text]), button])
    }

    function render () {
      const check = engine.getAnswerCheck()
      const drawn = engine.getDrawnLayers()
      if (check.ticked.length > 0) {
        several = check.several
      }
      const ticked = new Set(check.ticked)
      const state = { check, ticked, drawn }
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
      drawnSignature = signatureOf()
      const unchecked = engine.getUncheckedMarks().length
      window.boardView.showOutlines(isShowing ? readOutlines : null)
      card.body.replaceChildren(
        el('div', { class: 'ui-answer-switch', role: 'group', 'aria-label': 'How many answers' }, [switchButton('One answer', false), switchButton('Several answers', true)]),
        el('p', { class: 'ui-answer-hint' }, [several ? HINTS.several : HINTS.one]),
        el('div', { class: 'ui-answer-status' }, [el('span', {}, [status]), ...(drawn.length ? [tick] : [])]),
        ...(unchecked ? [uncheckedLine(unchecked)] : []),
        list
      )
      // Drawn afresh, so a keyboard user's place is put back.
      if (focused !== undefined) {
        [...card.body.querySelectorAll('[data-place]')].find((node) => node.dataset.place === focused)?.focus()
      }
    }

    const show = () => {
      // A closed card has no button to switch the outline off with.
      if (card.node.hidden) {
        window.boardView.showOutlines(null)
        drawnSignature = ''
        return
      }
      tickOnce()
      if (signatureOf() !== drawnSignature) {
        render()
      }
    }

    new MutationObserver(show).observe(card.node, { attributes: true, attributeFilter: ['hidden'] })
    engine.on('change', show)
    show()
  })
})()
