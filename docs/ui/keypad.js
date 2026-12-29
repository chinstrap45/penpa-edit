// The keypad: twelve squares, three across. A tool that types has the digits or the letters in them, a Shape its versions and a tool with
// more than one mark its marks, with the tool's colours and styles behind `toggleChoices`; any other tool has its colours and styles there at once.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el } = window.uiKit
  const { findTool, toolKey, optionGroups, MARK_NAMES } = window.toolGuide
  const { styleSample, orientationPicture, edgeMarkPicture } = window.stylePictures

  const PHONE_ROWS = [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9']]
  const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']
  // The key after a tool's marks, as `engine.listMarks` names it.
  const ERASE_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 3.5h8v9h-8L1.5 8z"/><path d="M7.8 6.2l3.6 3.6M11.4 6.2L7.8 9.8"/></svg>'

  function squareKey (content, onPress, { label, isPressed, look } = {}) {
    const key = el('button', { type: 'button', class: look ? `ph-key ${look}` : 'ph-key', 'aria-label': label, 'aria-pressed': isPressed })
    if (content instanceof Node) {
      key.append(content)
    } else {
      key.innerHTML = content
    }
    key.addEventListener('click', onPress)
    return key
  }

  const pictureOf = ({ picture, faint }) => el('img', { src: picture, alt: '', class: faint ? 'is-faint' : undefined })

  const isColours = ({ kind, entries }) => kind === 'colour' || (kind === 'styles' && entries.every(({ swatch }) => swatch))
  const wordOf = (group) => (isColours(group) ? 'colour' : group.heading.toLowerCase())

  // `onTurn` is called when the choices open or close, and `onText` with what a key has entered.
  function createKeypad (tools, onTurn, onText) {
    // It takes the focus of a key that goes away.
    const node = el('div', { class: 'ph-pad', role: 'group', 'aria-label': 'Keypad', tabindex: '-1' })
    let tool = null
    let hasLetters = false
    let isChoosing = false
    let drawn = ''
    let drawnPictures = null

    const marksOf = () => (tool ? engine.listMarks(tool) : null)
    const versionsOf = (groups) => groups.find(({ kind }) => kind === 'versions') ?? null
    const choicesOf = (groups) => groups.filter(({ kind }) => kind !== 'versions' && (kind !== 'colour' || engine.getToolColour() !== null))
    // Whether the tool puts something in the keys other than its choices.
    const hasKeys = (groups) => engine.toolTakesText(tool) || versionsOf(groups) !== null || marksOf().length > 0
    // Draw on edges is a switch: one more key beside the choices, not a kind of choice.
    const kindsOf = (choices) => choices.filter(({ kind }) => kind !== 'edges')

    function turn (toChoices) {
      isChoosing = toChoices
      draw()
      onTurn()
    }

    function choose (kinds, act) {
      act()
      if (isChoosing && kinds.length === 1) {
        turn(false)
      } else {
        draw()
      }
    }

    const eraseKey = () => squareKey(ERASE_ICON, () => engine.clearCells(), { label: 'Erase', look: 'is-soft' })
    const textKey = (text) => squareKey(text, () => {
      if (engine.enterText(text)) {
        onText(text)
      }
    })

    function swapKey (text, label) {
      return squareKey(text, () => {
        hasLetters = !hasLetters
        draw()
      }, { label, look: 'is-soft is-swap' })
    }

    const phoneKeys = (keyOf, corner) => [...PHONE_ROWS.flat().map(keyOf), corner, keyOf('0'), eraseKey()]

    function textKeys () {
      return hasLetters
        ? [...LETTERS.map(textKey), swapKey('123', '123, number keys'), eraseKey()]
        : phoneKeys(textKey, swapKey('abc', 'abc, letters'))
    }

    function versionKeys ({ noun, entries }) {
      const chosen = engine.getVersion()
      const gap = () => el('span')
      return phoneKeys((text) => {
        const version = entries.find(({ digit }) => digit === Number(text))
        return version === undefined
          ? gap()
          : squareKey(pictureOf(version), () => {
            engine.pickVersion(version.digit)
            draw()
          }, {
            label: `${noun} ${text}`,
            look: 'is-on-white',
            // A part's key acts on the cell at the cursor, so it has no pressed state.
            isPressed: tool.onOff ? undefined : String(version.digit === chosen)
          })
      }, gap())
    }

    function markFace ({ mark, picture, faint, swatch }) {
      if (picture) {
        return pictureOf({ picture, faint })
      }
      const face = el('span', { class: 'ph-mark' })
      face.style.background = swatch ?? ''
      face.innerHTML = swatch ? '' : edgeMarkPicture(mark)
      return face
    }

    function markKeys (marks) {
      const chosen = engine.getMark()
      const single = marks.filter(({ isCombo }) => !isCombo)
      return marks.map((entry) => {
        const { mark, swatch } = entry
        const face = entry.isCombo ? el('span', { class: 'ph-combo' }, single.map(markFace)) : swatch ? '' : markFace(entry)
        const key = squareKey(face, () => {
          engine.pickMark(mark)
          draw()
        }, { label: MARK_NAMES[mark], look: swatch ? 'is-swatch' : 'is-on-white', isPressed: String(mark === chosen) })
        key.style.background = swatch ?? ''
        return key
      })
    }

    function choiceKeys ({ kind, entries }, kinds) {
      const { mode, submode, style: styleNow } = engine.getTool()
      switch (kind) {
        case 'styles':
          return entries.map(({ style, name, swatch, sample }) => {
            const pick = () => mode === 'multicolor' ? engine.colourSelection(style) : engine.setTool({ mode, submode, style })
            const look = swatch ? 'is-swatch' : sample ? 'is-on-white' : undefined
            const key = squareKey(swatch ? '' : styleSample(name, null, sample, null), () => choose(kinds, pick), { label: name, isPressed: String(style === styleNow), look })
            key.style.background = swatch ?? ''
            return key
          })
        case 'orientation':
          return entries.map(({ direction, name }) => squareKey(orientationPicture(direction), () => choose(kinds, () => engine.setOrientation(direction)),
            { label: name, isPressed: String(direction === engine.getOrientation()) }))
        case 'edges': {
          const isOn = engine.getSettings().draw_edges
          return [squareKey('On edges', () => choose([], () => engine.setSetting('draw_edges', !isOn)), { label: 'Draw on edges', isPressed: String(isOn), look: 'is-soft' })]
        }
        case 'colour': {
          const picker = el('input', { type: 'color', class: 'ph-key is-swatch', 'aria-label': 'Colour', value: engine.getToolColour() })
          picker.addEventListener('input', () => engine.setToolColour(picker.value))
          picker.addEventListener('change', () => choose(kinds, () => {}))
          return [picker]
        }
      }
      throw new RangeError(`keypad: no keys for the option group ${kind}`)
    }

    function choiceGroups (choices) {
      const kinds = kindsOf(choices)
      return choices.map((group) => {
        const keys = el('div', { class: 'ph-choice-keys', role: 'group', 'aria-label': group.heading }, choiceKeys(group, kinds))
        return el('div', {}, kinds.length > 1 && group.kind !== 'edges' ? [el('p', { class: 'ph-choice-heading' }, [group.heading]), keys] : [keys])
      })
    }

    const nameOf = (key) => key.matches('.is-swap') ? 'swap' : key.getAttribute('aria-label') ?? key.textContent

    function replaceKeys (keys) {
      const focused = node.contains(document.activeElement) ? document.activeElement : null
      const { scrollTop } = node
      node.replaceChildren(...keys)
      node.scrollTop = scrollTop
      if (focused) {
        const same = [...node.querySelectorAll('button, input')].find((key) => nameOf(key) === nameOf(focused))
        ;(same ?? node).focus({ preventScroll: true })
      }
    }

    // Drawn again only when what it shows has changed, or a key would go from under the finger that is on it.
    function draw () {
      const now = findTool(tools, engine.getTool()) ?? null
      if (now !== tool) {
        tool = now
        isChoosing = false
      }
      const groups = tool ? optionGroups(tool) : []
      const takesText = tool !== null && engine.toolTakesText(tool)
      hasLetters &&= takesText
      const versions = versionsOf(groups)
      const marks = marksOf()
      const pictures = versions?.entries ?? marks
      const signature = JSON.stringify([tool && toolKey(tool), hasLetters, isChoosing, engine.getTool().style, engine.getVersion(), engine.getMark(), engine.getOrientation(),
        engine.getSettings().draw_edges, engine.getToolColour() !== null])
      if (signature === drawn && pictures === drawnPictures) {
        return
      }
      drawn = signature
      drawnPictures = pictures
      const isAtKeys = !isChoosing && tool !== null && hasKeys(groups)
      node.classList.toggle('is-letters', isAtKeys && hasLetters)
      node.classList.toggle('is-choices', !isAtKeys)
      replaceKeys(!isAtKeys ? choiceGroups(choicesOf(groups)) : takesText ? textKeys() : versions ? versionKeys(versions) : markKeys(marks))
    }

    return {
      node,
      draw,
      isChoosing: () => isChoosing,
      toggleChoices: () => turn(!isChoosing),
      // What a tap on the tool in use opens, in words; null where there is nothing more than the keypad shows.
      choicesBehind () {
        const groups = tool ? optionGroups(tool) : []
        if (tool === null || !hasKeys(groups)) {
          return null
        }
        return kindsOf(choicesOf(groups)).map(wordOf).join(' and ') || null
      }
    }
  }

  window.keypad = { createKeypad }
})()
