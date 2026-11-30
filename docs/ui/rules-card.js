// The Rules card: parsing a puzzle's rules text, showing it, its text-size buttons and its height. parseRules needs no DOM:
// test/rules-card.test.mjs loads this file in Node.
(function () {
  'use strict'

  const { el, readStored, clamp } = window.uiKit

  const TEXT_KEY = 'chinstrap-solve-rules-text-v1'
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

  // `[{ text }]` or `[{ url }]` per piece: a link is its trimmed URL, and what the trimming left off stays text.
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

  // One `{ marker, parts }` per line; `marker` is the list marker with its spacing, or null for a plain line.
  function parseRules (rules) {
    return rules.split('\n').map((text) => {
      const [, marker, rest] = text.match(MARKER) || []
      return marker === undefined ? { marker: null, parts: splitLinks(text) } : { marker, parts: splitLinks(rest) }
    })
  }

  const isEmpty = (rulesCard) => rulesCard.querySelector('.ui-body').classList.contains('ui-rules-empty')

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
    body.classList.toggle('ui-rules-empty', !hasRules(rules))
    if (!hasRules(rules)) {
      body.textContent = 'No rules in this link.'
      return
    }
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

  // The height the card needs at `cardWidth`, measured on a hidden copy of its text.
  function height ({ node, body }, cardWidth) {
    const probe = el('div', { class: body.className })
    probe.append(...[...body.childNodes].map((child) => child.cloneNode(true)))
    probe.style.cssText = 'position:absolute;visibility:hidden;left:0;top:0;box-sizing:border-box;height:auto;max-height:none;' +
            `width:${cardWidth - (node.offsetWidth - body.offsetWidth)}px;font-size:${getComputedStyle(body).fontSize};`
    node.append(probe)
    const needed = probe.offsetHeight + node.offsetHeight - body.offsetHeight
    probe.remove()
    return needed
  }

  // The default lives in the stylesheet, so the buttons read it back from the page rather than from a constant.
  const textSize = (body) => parseFloat(getComputedStyle(body).getPropertyValue('--ui-rules-text'))

  function showTextSize ({ node, body }, { smaller, bigger }) {
    const { min, max } = TEXT_RANGE_PX
    const kept = readStored(TEXT_KEY, (size) => Number.isFinite(size) && size >= min && size <= max, null, `a size from ${min} to ${max}`)
    body.style.setProperty('--ui-rules-text', kept === null ? '' : `${kept}px`)
    const shown = textSize(body)
    // Hidden, not just disabled: a link with no rules has no text to size, and a disabled button fails the contrast check.
    smaller.parentElement.hidden = isEmpty(node)
    smaller.disabled = shown <= min
    bigger.disabled = shown >= max
  }

  function stepTextSize (card, buttons, steps) {
    const { min, max, step } = TEXT_RANGE_PX
    localStorage.setItem(TEXT_KEY, String(clamp(textSize(card.body) + steps * step, min, max)))
    showTextSize(card, buttons)
  }

  const forgetTextSize = () => localStorage.removeItem(TEXT_KEY)

  window.rulesCard = { parseRules, show, isEmpty, height, showTextSize, stepTextSize, forgetTextSize }
})()
