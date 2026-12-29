// The keypad: twelve squares, three across. A tool that types has the digits or the letters in them, a Shape its versions and a tool with
// more than one mark its marks, with the tool's colours, sizes and styles behind `toggleChoices`; any other tool has its colours and styles
// there at once, and one with none of them says how it is used.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  const { el } = window.uiKit
  const { findTool, toolKey, optionGroups, placeTool, mouseRows, MARK_NAMES, NOTHING, AS_A_CLICK } = window.toolGuide
  const { toolPicture, toolName, wrapping, shapeSetsOf } = window.toolPictures
  const { styleSample, orientationPicture, edgeMarkPicture } = window.stylePictures

  const PHONE_ROWS = [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9']]
  const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']
  // The key after a tool's marks, as `engine.listMarks` names it.
  const ERASE_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 3.5h8v9h-8L1.5 8z"/><path d="M7.8 6.2l3.6 3.6M11.4 6.2L7.8 9.8"/></svg>'

  // Past four, Darts draws the lines out to that ring and not the rings, and 0 is the cross inside the innermost.
  const VERSION_NAMES = { darts: { 5: 'ring 5', 6: 'ring 6', 7: 'ring 7', 8: 'ring 8', 9: 'ring 9', 0: 'centre' } }

  // The desktop pages' words, said of a finger.
  const ofAFinger = (text) => text.replaceAll('Click', 'Tap').replaceAll('click', 'tap')

  function howToUse (tool) {
    const { left, drag } = mouseRows(tool)
    const lines = [['Tap', left], ['Drag', drag]].filter(([, text]) => ![NOTHING, AS_A_CLICK].includes(text))
    return el('div', { class: 'ph-use' }, [
      el('p', {}, [ofAFinger(placeTool(tool).description)]),
      ...lines.map(([act, text]) => el('p', {}, [el('b', {}, [`${act}: `]), ofAFinger(text)]))
    ])
  }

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

  // A key's picture with its name under it, for `squareKey` with the look NAMED.
  const NAMED = 'is-on-white has-name'
  function namedFace (picture, name) {
    // Several words break between them first, which a soft hyphen in one would not.
    const words = name.includes(' ') ? name : wrapping(name)
    const face = document.createDocumentFragment()
    face.append(el('span', { class: 'ph-key-picture' }, [picture]), el('span', { class: 'ph-key-name' }, [words]))
    return face
  }

  const isColours = ({ kind, entries }) => kind === 'colour' || (kind === 'styles' && entries.every(({ swatch }) => swatch))
  const wordOf = (group) => (isColours(group) ? 'colour' : group.heading.toLowerCase())

  // `onTurn` is called when the choices open or close, and `onText` with what a key has entered.
  function createKeypad (tools, onTurn, onText) {
    // It takes the focus of a key that goes away.
    const node = el('div', { class: 'ph-pad', role: 'group', 'aria-label': 'Keypad', tabindex: '-1' })
    const { setOf } = shapeSetsOf(tools)
    let tool = null
    let hasLetters = false
    let isChoosing = false
    let drawn = ''
    let drawnPictures = null

    const marksOf = () => (tool ? engine.listMarks(tool) : null)
    const versionsOf = (groups) => groups.find(({ kind }) => kind === 'versions') ?? null
    const ownGroups = () => (tool ? [...variantGroups(), ...optionGroups(tool)] : [])
    const choicesOf = (groups) => groups.filter(({ kind }) => kind !== 'versions' && (kind !== 'colour' || engine.getToolColour() !== null))
    // Whether the tool puts something in the keys other than its choices.
    const hasKeys = (groups) => engine.toolTakesText(tool) || versionsOf(groups) !== null || marksOf().length > 0
    // Draw on edges is a switch: one more key beside the choices, not a kind of choice.
    const kindsOf = (choices) => choices.filter(({ kind }) => kind !== 'edges')

    // The Shape set of the tool in use, each size or colour a tool of its own.
    function variantGroups () {
      const set = setOf(tool)
      return set ? [{ kind: 'variants', heading: set.isSized ? 'Size' : 'Colour', entries: set.variants }] : []
    }

    // Keeps the version chosen, so a black circle stays black in another size.
    function pickVariant (variant) {
      const version = engine.getVersion()
      // Set first, so the choices stay open as they do for a choice that changes no tool.
      tool = variant
      engine.setTool({ mode: variant.mode, submode: variant.submode })
      if (version !== null && engine.listVersions(variant.submode).some(({ digit }) => digit === version)) {
        engine.pickVersion(version)
      }
    }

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
        const name = VERSION_NAMES[tool.submode]?.[text]
        return version === undefined
          ? gap()
          : squareKey(name ? namedFace(pictureOf(version), name) : pictureOf(version), () => {
            engine.pickVersion(version.digit)
            draw()
          }, {
            label: name ? `${noun} ${text}, ${name}` : `${noun} ${text}`,
            look: name ? NAMED : 'is-on-white',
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
        const { mark } = entry
        const picture = entry.isCombo ? el('span', { class: 'ph-combo' }, single.map(markFace)) : markFace(entry)
        return squareKey(namedFace(picture, MARK_NAMES[mark]), () => {
          engine.pickMark(mark)
          draw()
        }, { label: MARK_NAMES[mark], look: NAMED, isPressed: String(mark === chosen) })
      })
    }

    function choiceKeys ({ kind, entries }, kinds) {
      const { mode, submode, style: styleNow } = engine.getTool()
      switch (kind) {
        case 'variants':
          return entries.map((variant) => squareKey(namedFace(toolPicture(variant.tool), variant.name), () => choose(kinds, () => pickVariant(variant.tool)),
            { label: toolName(variant.tool), isPressed: String(variant.tool === tool), look: NAMED }))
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

    // On edges stands after the last kind's keys, where a row of its own would have to be scrolled to.
    function choiceGroups (choices) {
      const kinds = kindsOf(choices)
      const edges = choices.filter((group) => !kinds.includes(group))
      return (kinds.length ? kinds : edges).map((group) => {
        const own = group === kinds.at(-1) ? [group, ...edges] : [group]
        const keys = el('div', { class: 'ph-choice-keys', role: 'group', 'aria-label': group.heading }, own.flatMap((each) => choiceKeys(each, kinds)))
        return el('div', {}, kinds.length > 1 ? [el('p', { class: 'ph-choice-heading' }, [group.heading]), keys] : [keys])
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
      const groups = ownGroups()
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
      const choices = choicesOf(groups)
      replaceKeys(!isAtKeys ? (tool && choices.length === 0 ? [howToUse(tool)] : choiceGroups(choices)) : takesText ? textKeys() : versions ? versionKeys(versions) : markKeys(marks))
    }

    return {
      node,
      draw,
      isChoosing: () => isChoosing,
      toggleChoices: () => turn(!isChoosing),
      // What a tap on the tool in use opens, in words; null where there is nothing more than the keypad shows.
      choicesBehind () {
        const groups = ownGroups()
        if (tool === null || !hasKeys(groups)) {
          return null
        }
        return [...new Set(kindsOf(choicesOf(groups)).map(wordOf))].join(' and ') || null
      }
    }
  }

  window.keypad = { createKeypad }
})()
