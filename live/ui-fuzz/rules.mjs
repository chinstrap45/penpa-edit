// What must always be true on the solve page in a UI fuzz run, as pure functions over page snapshots. The engine
// (`engine.mjs`) checks every rule after every action and once more after the last; a broken rule fails the run as a
// crash does. Not a check itself.
//
// A rule is `{ name, check({ now, before, action, opened, history }) }`: `now` is the snapshot after the action and `before`
// the one before it; `action` is the step's `{ kind, arg }` (`actions.mjs`), null for the check after the last step; `opened`
// is the snapshot read before the first step, null once a reload has run; `history` is the kinds of the steps run so far, in
// order, this one last. It returns one readable line per violation; none means
// the rule holds. A snapshot (`page-state.mjs`) holds:
//   window            the window's { width, height }
//   cards             one { name, shown, rect: { x, y, width, height }, heading: { text, lines }, background } per card,
//                     `lines` the rows the heading's text takes and `background` the card's computed colour
//   boardLabel        the Board card's tool label as { text, lines }
//   toolName          the name the solve page gives the engine's current tool
//   boardScroll       the Board card body's { width, clientWidth, height, clientHeight }: scroll sizes and visible sizes
//   pins, recent      the Pinned and Recent chips in order, each { shortcut, label, current }, `shortcut` null with no key
//   undoLine          whether the Pinned card shows the line that offers to undo a preset load, save or delete, or an unpin
//   tool              the engine's { mode, submode, style }
//   shortcutsEnabled  whether the pin keys are on (the engine's `shortcuts_enabled` setting)
//   theme             'light' or 'dark'
//   dialogs           one { label, background } per dialog on the page, open or closed, `background` its panel's computed
//                     colour: a step closes the dialogs it opens before the snapshot, and a closed panel's colour is the one it
//                     opens with
//   canUndo           whether the solver has something to undo
//   board             the solver's entries as text, the undo, redo and replay stacks left out
//   errors            the page errors and `console.error` lines so far, which the engine reads as crash signals (`engine.mjs`)

// The keys the first pins show, in order (`SHORTCUT_SLOT_BY_CODE` in docs/ui/pins.js).
export const PIN_KEYS = ['Z', 'X', 'C', 'V']
const RECENT_CARD = 'Recent'
const MODE_CARD = 'Mode'
const PINNED_CARD = 'Pinned'
// The mode in which a pin key types a letter instead (pins.js).
const NUMBER_MODE = 'number'
// Layout sizes are fractional pixels; this much of an overlap or an overhang is rounding, not a broken layout.
const SLACK_PX = 1
// A colour this light or lighter (WCAG relative luminance, 0 black to 1 white) is drawn in the light theme; darker is dark.
// The solve page's light cards are about 0.95 and its dark ones under 0.03.
const LIGHT_MIN_LUMINANCE = 0.4

const shownCards = (page) => page.cards.filter((c) => c.shown)
const box = ({ x, y, width, height }) => `${x},${y} ${width}x${height}`

function overlaps (page) {
  const cards = shownCards(page)
  return cards.flatMap((a, i) => cards.slice(i + 1).flatMap((b) => {
    const w = Math.min(a.rect.x + a.rect.width, b.rect.x + b.rect.width) - Math.max(a.rect.x, b.rect.x)
    const h = Math.min(a.rect.y + a.rect.height, b.rect.y + b.rect.height) - Math.max(a.rect.y, b.rect.y)
    return w > SLACK_PX && h > SLACK_PX ? [`${a.name} and ${b.name} overlap by ${Math.round(w)}x${Math.round(h)} px`] : []
  }))
}

// The WCAG relative luminance (0 black to 1 white) of a computed colour: null when it is fully transparent, undefined when
// it is not one read here. Chromium computes a colour as `rgb()` or `rgba()`, as `color(srgb r g b)` (a `color-mix()`), or
// as the `oklch()` or `oklab()` the stylesheet wrote.
function luminance (colour) {
  const match = /^([a-z]+)\((.*)\)$/.exec(colour.trim())
  if (!match) return undefined
  const [, fn, inner] = match
  const [channels, alpha] = inner.split('/')
  const parts = channels.trim().split(/[\s,]+/)
  const num = (part, scale) => part.endsWith('%') ? Number(part.slice(0, -1)) / 100 * scale : Number(part)
  const opacity = alpha !== undefined ? num(alpha.trim(), 1) : fn.startsWith('rgb') && parts.length === 4 ? num(parts[3], 1) : 1
  if (opacity === 0) return null
  const fromRgb = (rgb) => {
    const [r, g, b] = rgb.map((c) => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  if (fn === 'rgb' || fn === 'rgba') return fromRgb(parts.slice(0, 3).map((p) => num(p, 255) / 255))
  if (fn === 'color' && parts[0] === 'srgb') return fromRgb(parts.slice(1, 4).map((p) => num(p, 1)))
  // Oklab's lightness is near the cube root of luminance for a grey; the solve page's backgrounds are near grey.
  if (fn === 'oklch' || fn === 'oklab') return num(parts[0], 1) ** 3
  return undefined
}
function themeOf (colour) {
  const y = luminance(colour)
  return y == null || Number.isNaN(y) ? null : y >= LIGHT_MIN_LUMINANCE ? 'light' : 'dark'
}
function offTheme (what, colour, theme) {
  const drawn = themeOf(colour)
  if (drawn === theme) return null
  return drawn ? `${what} is ${colour} in the ${theme} theme` : `${what} is ${colour}, which reads as neither light nor dark, in the ${theme} theme`
}

export const RULES = [
  {
    name: 'cards-do-not-overlap',
    check: ({ now }) => overlaps(now)
  },
  {
    name: 'cards-inside-window',
    check: ({ now }) => shownCards(now).filter(({ rect }) => rect.x < -SLACK_PX || rect.y < -SLACK_PX ||
      rect.x + rect.width > now.window.width + SLACK_PX || rect.y + rect.height > now.window.height + SLACK_PX)
      .map((c) => `${c.name} (${box(c.rect)}) is not inside the ${now.window.width}x${now.window.height} window`)
  },
  {
    // The fuzz has no zoom action, so the board is always at Fit: an action that zooms needs this rule to skip after it.
    name: 'board-fits-card',
    check: ({ now }) => {
      const { width, clientWidth, height, clientHeight } = now.boardScroll
      return width > clientWidth + SLACK_PX || height > clientHeight + SLACK_PX
        ? [`the board at Fit scrolls its card: ${width}x${height} px in ${clientWidth}x${clientHeight} px`]
        : []
    }
  },
  {
    name: 'headings-on-one-line',
    check: ({ now }) => [
      ...(now.boardLabel.lines > 1 ? [`the Board label "${now.boardLabel.text}" takes ${now.boardLabel.lines} lines`] : []),
      ...shownCards(now).filter((c) => c.heading.lines > 1).map((c) => `the ${c.name} heading takes ${c.heading.lines} lines`)
    ]
  },
  {
    name: 'recent-lists-no-pin',
    check: ({ now }) => {
      const pinned = new Set(now.pins.map((p) => p.label))
      return now.recent.filter((r) => pinned.has(r.label)).map((r) => `Recent lists ${r.label}, which is pinned`)
    }
  },
  {
    name: 'pin-keys-select-their-pin',
    check: ({ now, before, action }) => {
      const keyOf = (i) => (now.shortcutsEnabled ? PIN_KEYS[i] ?? null : null)
      const labels = now.pins.flatMap((p, i) => p.shortcut === keyOf(i)
        ? []
        : [`pin ${i + 1} (${p.label}) shows ${p.shortcut ? `key ${p.shortcut}` : 'no key'}, not ${keyOf(i) ?? 'none'}`])
      if (action?.kind !== 'pin key' || before.tool.mode === NUMBER_MODE || !before.shortcutsEnabled) return labels
      const key = action.arg.toUpperCase()
      const target = before.pins.find((p) => p.shortcut === key)
      if (!target || now.pins.some((p) => p.label === target.label && p.current)) return labels
      const current = now.pins.find((p) => p.current)
      return [...labels, `pressing ${key} left ${current ? `${current.label} current` : 'no pin current'}, not the pin it labels, ${target.label}`]
    }
  },
  {
    name: 'board-label-names-tool',
    check: ({ now }) => now.boardLabel.text === now.toolName ? [] : [`the Board label reads "${now.boardLabel.text}" but the tool is ${now.toolName}`]
  },
  {
    name: 'undo-to-start',
    check: ({ now, opened }) => !opened || opened.canUndo || now.canUndo || now.board === opened.board
      ? []
      : ['nothing is left to undo but the board is not as the page opened it']
  },
  {
    name: 'reload-keeps-layout-and-pins',
    check: ({ now, before, action }) => {
      if (action?.kind !== 'reload') return []
      // A card whose content lasts the visit only may change height on a reload: Recent comes and goes with its chips, and
      // Pinned loses its undo line (`undoLine`). A reload can bring back another tool than the one in use, and the Mode card's
      // height follows the tool, as it does Recent's coming or going under it. Each card below in the column moves by exactly
      // as much, and the column's bottom card still ends where the column ended.
      const toolChanged = before.tool.mode !== now.tool.mode || before.tool.submode !== now.tool.submode
      const recentShown = (page) => page.cards.some((c) => c.name === RECENT_CARD && c.shown)
      const mayChange = { [PINNED_CARD]: before.undoLine, [MODE_CARD]: toolChanged || recentShown(before) !== recentShown(now) }
      const sameColumn = (a, b) => Math.abs(a.rect.x - b.rect.x) <= SLACK_PX
      const bottomOf = ({ rect }) => rect.y + rect.height
      const columnOf = (page, card) => shownCards(page).filter((other) => sameColumn(card, other))
      const moved = before.cards.flatMap((was) => {
        const is = now.cards.find((c) => c.name === was.name)
        // Recent's history lasts the visit: a reload leaves it nothing but the current tool to list, which hides it, and can
        // bring back another tool than the one in use.
        const recentFollowsChips = was.name === RECENT_CARD && is && (is.shown ? toolChanged && now.recent.length > 0 : now.recent.every((r) => r.current))
        if (recentFollowsChips && is.shown !== was.shown) return []
        if (!is || is.shown !== was.shown) return [`the reload ${was.shown ? 'closed' : 'opened'} ${was.name}`]
        if (!was.shown) return []
        const grownAbove = columnOf(before, was).filter((c) => c.rect.y < was.rect.y).reduce((sum, c) => {
          const after = now.cards.find((other) => other.name === c.name)
          return sum + (after?.shown ? after.rect.height - c.rect.height : 0)
        }, 0)
        const isBottom = columnOf(now, is).every((c) => c.rect.y <= is.rect.y)
        const y = was.rect.y + grownAbove
        const height = isBottom
          ? Math.max(...columnOf(before, was).map(bottomOf)) - y
          : mayChange[was.name] ? is.rect.height : was.rect.height
        const expected = { ...was.rect, y, height }
        const differs = (want) => ['x', 'y', 'width', 'height'].some((side) => Math.abs(is.rect[side] - want[side]) > SLACK_PX)
        return differs(expected) && differs(was.rect) ? [`the reload moved ${was.name} from ${box(was.rect)} to ${box(is.rect)}`] : []
      })
      const pins = (page) => page.pins.map((p) => p.label).join(', ')
      return [...moved, ...(pins(now) === pins(before) ? [] : [`the reload changed the pins from ${pins(before)} to ${pins(now)}`])]
    }
  },
  {
    name: 'theme-reaches-everything',
    check: ({ now }) => [
      ...shownCards(now).map((c) => offTheme(`the ${c.name} card`, c.background, now.theme)),
      ...now.dialogs.map((d) => offTheme(`the ${d.label} dialog`, d.background, now.theme))
    ].filter((line) => line !== null)
  }
]

export const ruleViolations = (context) => RULES.flatMap((r) => r.check(context).map((line) => `${r.name}: ${line}`))
