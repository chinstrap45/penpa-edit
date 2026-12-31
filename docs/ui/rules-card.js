// parseRules needs no DOM: test/rules-card.test.mjs loads this file in Node.
(function () {
  'use strict'

  const { addTooltip, el, readSetting, clamp } = window.uiKit

  const TEXT_RANGE_PX = { min: 10, max: 20, step: 2 }
  const MARKER = /^(\s*(?:[-•*]|\d{1,2}[.)])\s+)([\s\S]*)$/
  const LINK_PATTERN = /https?:\/\/[^\s<>"]+/g
  const URL_TRAILING = /[.,;:!?\]'"]+$/
  const countOf = (text, char) => text.split(char).length - 1

  function trimUrl (url) {
    let trimmed = url
    for (let previous = ''; previous !== trimmed;) {
      previous = trimmed
      trimmed = trimmed.replace(URL_TRAILING, '')
      if (trimmed.endsWith(')') && countOf(trimmed, ')') > countOf(trimmed, '(')) {
        trimmed = trimmed.slice(0, -1)
      }
    }
    return trimmed
  }

  function splitLinks (text) {
    const parts = []
    let last = 0
    for (const match of text.matchAll(LINK_PATTERN)) {
      const url = trimUrl(match[0])
      parts.push({ text: text.slice(last, match.index) }, { url })
      last = match.index + url.length
    }
    parts.push({ text: text.slice(last) })
    return parts
  }

  const hasRules = (rules) => Boolean(rules?.trim())

  function parseRules (rules) {
    return rules.split('\n').map((text) => {
      const [, marker, rest] = text.match(MARKER) || []
      return marker === undefined ? { marker: null, parts: splitLinks(text) } : { marker, parts: splitLinks(rest) }
    })
  }

  // Every node is made with textContent and setAttribute, so the rules never become HTML.
  function appendParts (parent, parts) {
    for (const { text, url } of parts) {
      if (url === undefined) {
        parent.append(text)
      } else {
        const link = el('a', { href: url, target: '_blank', rel: 'noopener noreferrer' })
        link.textContent = url
        parent.append(link)
      }
    }
  }

  function show (body, rules) {
    body.replaceChildren(...parseRules(rules).map(({ marker, parts }) => {
      const line = el('div', { class: 'ui-rules-line' })
      if (marker === null) {
        appendParts(line, parts)
      } else {
        line.classList.add('ui-rules-item')
        const markerNode = el('span', { class: 'ui-rules-marker' })
        markerNode.textContent = marker
        const textNode = el('span', { class: 'ui-rules-item-text' })
        appendParts(textNode, parts)
        line.append(markerNode, textNode)
      }
      return line
    }))
  }

  // The Setter page's body: with no rules, the way to write them; else the rules, which open the same place.
  function showToWrite (body, rules) {
    if (!hasRules(rules)) {
      body.replaceChildren(el('button', { type: 'button', class: 'ui-rules-add' }, ['Add a title and rules']))
      return
    }
    show(body, rules)
    body.replaceChildren(el('div', { class: 'ui-rules-edit', tabindex: '0', title: 'Edit in Share' }, [...body.childNodes]))
  }

  // A card with no rules has nothing to fold. The solve page's has no body then either (`isBare`); the Setter page's holds
  // the way to write them.
  function fill (card, textButtons, rules) {
    const isEmpty = !hasRules(rules)
    card.cannotFold = isEmpty
    card.isBare = isEmpty && !engine.isSetterPage
    card.fold.node.hidden = isEmpty
    Object.values(textButtons).forEach((button) => { button.hidden = isEmpty })
    if (engine.isSetterPage) {
      showToWrite(card.body, rules)
    } else if (!isEmpty) {
      show(card.body, rules)
    }
  }

  // Draws the card again from what the puzzle now holds.
  function redraw (card, textButtons, info) {
    card.head.querySelector('.ui-heading').replaceWith(heading(info, Object.values(textButtons)))
    fill(card, textButtons, info.rules)
  }

  // Whether a right answer is announced, in the words of both pages.
  const answerCheckText = (checks) => (checks ? 'Answer check on' : 'No answer check')

  // `body` is on the page: the tooltip finds the line by its id.
  function addAnswerCheck (body, checks) {
    const line = el('div', { class: 'ui-answer-check' }, [answerCheckText(checks)])
    body.append(line)
    addTooltip(line, checks ? 'You\'ll be told when the puzzle is solved' : 'This link has no answer, so the page can\'t tell when it\'s solved')
  }

  // The puzzle's title and author head the card in place of its name. The title stays the page's one `h1` when it is not shown.
  function heading ({ title, author }, textButtons) {
    const name = title
      ? [el('h1', { class: 'ui-title' }, [title])]
      : [el('h1', { class: 'ui-title ui-sr-only' }, [Identity.untitled]), el('h2', {}, ['Rules'])]
    return el('div', { class: 'ui-heading' }, [...name,
      ...(author ? [el('span', { class: 'ui-author' }, [`by ${author}`])] : []),
      el('span', { class: 'ui-rules-text' }, textButtons)])
  }

  // The whole card's height with its body gone. The title wraps, so it depends on the width.
  function headHeight ({ node, head }, cardWidth) {
    const borders = node.offsetWidth - node.clientWidth
    head.style.width = `${cardWidth - borders}px`
    const needed = head.offsetHeight + borders
    head.style.width = ''
    return needed
  }

  function height (card, cardWidth) {
    const { node, body } = card
    const probe = el('div', { class: body.className })
    probe.append(...[...body.childNodes].map((child) => child.cloneNode(true)))
    probe.style.cssText = 'position:absolute;visibility:hidden;left:0;top:0;box-sizing:border-box;height:auto;max-height:none;' +
            `width:${cardWidth - (node.offsetWidth - body.offsetWidth)}px;font-size:${getComputedStyle(body).fontSize};`
    node.append(probe)
    const needed = probe.offsetHeight + headHeight(card, cardWidth)
    probe.remove()
    return needed
  }

  // The default lives in the stylesheet, so the buttons read it back from the page rather than from a constant.
  const textSize = (body) => parseFloat(getComputedStyle(body).getPropertyValue('--ui-rules-text'))

  function showTextSize ({ body }, { smaller, bigger }) {
    const { min, max } = TEXT_RANGE_PX
    const kept = readSetting('rulesText', (size) => Number.isFinite(size) && size >= min && size <= max, null, `a size from ${min} to ${max}`)
    body.style.setProperty('--ui-rules-text', kept === null ? '' : `${kept}px`)
    const shown = textSize(body)
    smaller.disabled = shown <= min
    bigger.disabled = shown >= max
  }

  function stepTextSize (card, buttons, steps) {
    const { min, max, step } = TEXT_RANGE_PX
    settingsStore.set('rulesText', clamp(textSize(card.body) + steps * step, min, max))
    showTextSize(card, buttons)
  }

  const forgetTextSize = () => settingsStore.set('rulesText', undefined)

  window.rulesCard = { parseRules, hasRules, heading, show, fill, redraw, answerCheckText, addAnswerCheck, height, showTextSize, stepTextSize, forgetTextSize }
})()
