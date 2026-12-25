import fc from 'fast-check'
// The UI fuzz's rules (`live/ui-fuzz/rules.mjs`) on hand-made snapshots: each rule fires on a bad page and holds on a
// good one, without a browser. Also its unpin action (`live/ui-fuzz/actions.mjs`) on a fake page.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { KINDS, UNPIN_SELECTOR } from '../live/ui-fuzz/actions.mjs'
import { RULES, ruleViolations } from '../live/ui-fuzz/rules.mjs'

const LIGHT = 'rgb(251, 250, 247)'
const DARK = 'rgb(34, 37, 44)'
const COLUMN_OF = { Rules: 'left', Mouse: 'left', Pinned: 'right', Mode: 'right', Recent: 'right' }
const card = (name, x, y, width, height, extra = {}) => ({ name, column: COLUMN_OF[name] ?? null, folded: false, shown: true, rect: { x, y, width, height }, heading: { text: name, lines: 1 }, background: LIGHT, ...extra })
// A side column from y 72 to 888, as the quiet page's are; `scrollHeight` past 816 makes it one that scrolls.
const column = (x, width, extra = {}) => ({ rect: { x, y: 72, width, height: 816 }, scrollTop: 0, scrollHeight: 816, clientHeight: 816, ...extra })
const pin = (shortcut, label, current = false) => ({ shortcut, label, current })

// A snapshot of a quiet solve page at 1400x900, as `page-state.mjs` reads one: each field a test leaves alone holds.
function quietPage (overrides = {}) {
  return {
    window: { width: 1400, height: 900 },
    cards: [card('Board', 290, 72, 700, 816), card('Rules', 15, 72, 260, 61), card('Mouse', 15, 143, 260, 745), card('Pinned', 1005, 72, 380, 816)],
    columns: { left: column(15, 260), right: column(1005, 380) },
    boardLabel: { text: 'Normal', lines: 1 },
    toolName: 'Sudoku Normal',
    toolWord: 'Normal',
    boardScroll: { width: 698, clientWidth: 698, height: 786, clientHeight: 786 },
    pins: [pin('Z', 'Surface'), pin('X', 'Sudoku Normal', true)],
    recent: [],
    undoLine: false,
    tool: { mode: 'sudoku', submode: '1', style: 9 },
    shortcutsEnabled: true,
    theme: 'light',
    dialogs: [],
    canUndo: false,
    board: '[{"number":{}}]',
    errors: [],
    ...overrides
  }
}

const rule = (name) => RULES.find((r) => r.name === name)
const check = (name, now, { before = {}, action = null, opened = {}, history = [] } = {}) =>
  rule(name).check({ now: quietPage(now), before: quietPage(before), action, opened: opened && quietPage(opened), history })
const action = (kind, arg) => ({ kind, arg })

describe('the UI fuzz rules', () => {
  it('the rule names are unique', () => {
    const names = RULES.map((r) => r.name)
    assert.equal(new Set(names).size, names.length)
  })

  it('a quiet page breaks none, and a violation is reported with its rule name', () => {
    assert.deepEqual(ruleViolations({ now: quietPage(), before: quietPage(), action: null, opened: quietPage(), history: [] }), [])
    assert.deepEqual(ruleViolations({ now: quietPage({ toolName: 'Surface', toolWord: 'Surface' }), before: quietPage(), action: null, opened: quietPage(), history: [] }),
      ['board-label-names-tool: the Board label reads "Normal" but the tool is Surface'])
  })

  describe('cards-do-not-overlap', () => {
    it('holds for cards that only touch', () => {
      assert.deepEqual(check('cards-do-not-overlap', { cards: [card('Board', 0, 0, 100, 100), card('Mode', 100, 0, 50, 100)] }), [])
    })
    it('fails for two cards that overlap', () => {
      assert.deepEqual(check('cards-do-not-overlap', { cards: [card('Board', 0, 0, 100, 100), card('Mode', 80, 50, 50, 100)] }),
        ['Board and Mode overlap by 20x50 px'])
    })
    it('leaves a closed card out', () => {
      assert.deepEqual(check('cards-do-not-overlap', { cards: [card('Board', 0, 0, 100, 100), card('Mouse', 50, 50, 100, 100, { shown: false })] }), [])
    })
  })

  describe('cards-inside-window', () => {
    it('holds for a card flush with the window\'s edges', () => {
      assert.deepEqual(check('cards-inside-window', { cards: [card('Board', 0, 0, 1400, 900)] }), [])
    })
    it('fails for a card past any of the window\'s edges', () => {
      for (const [x, y, width, height] of [[1005, 72, 420, 96], [-5, 72, 260, 96], [15, -5, 260, 96], [15, 820, 260, 96]]) {
        assert.deepEqual(check('cards-inside-window', { cards: [card('Pinned', x, y, width, height)] }),
          [`Pinned (${x},${y} ${width}x${height}) is not inside the 1400x900 window`])
      }
    })
    it('holds for a card over an edge by no more than rounding', () => {
      assert.deepEqual(check('cards-inside-window', { cards: [card('Pinned', -0.5, -0.5, 1400.5, 900.5)] }), [])
    })
    it('leaves a closed card out', () => {
      assert.deepEqual(check('cards-inside-window', { cards: [card('Mouse', -50, 0, 100, 100, { shown: false })] }), [])
    })
    it('lets a card of a column that scrolls lie past the column\'s visible top or bottom, but not past the window\'s side', () => {
      const scrolled = { columns: { left: column(15, 260, { scrollTop: 5, scrollHeight: 821 }) } }
      assert.deepEqual(check('cards-inside-window', { ...scrolled, cards: [card('Rules', 15, -40, 260, 96), card('Mouse', 15, 890, 260, 96)] }), [])
      assert.deepEqual(check('cards-inside-window', { ...scrolled, cards: [card('Mouse', -50, 890, 260, 96)] }),
        ['Mouse (-50,890 260x96) is not inside the 1400x900 window'])
    })
    it('fails for a card past the window\'s bottom in a column that does not scroll', () => {
      assert.deepEqual(check('cards-inside-window', { cards: [card('Mouse', 15, 890, 260, 96)] }),
        ['Mouse (15,890 260x96) is not inside the 1400x900 window'])
    })
  })

  describe('columns-filled', () => {
    const left = (cards, extra) => check('columns-filled', { cards, columns: { left: column(15, 260, extra) } })
    const rules = (y, height, extra) => card('Rules', 15, y, 260, height, extra)
    const mouse = (y, height, extra) => card('Mouse', 15, y, 260, height, extra)
    it('holds for cards one gap apart from the column\'s top to its bottom, in whatever order the snapshot lists them', () => {
      assert.deepEqual(left([rules(72, 61), mouse(143, 745)]), [])
      assert.deepEqual(left([mouse(72, 745), rules(827, 61)]), [])
    })
    it('holds within rounding', () => {
      assert.deepEqual(left([rules(72.5, 61), mouse(143, 744.5)]), [])
    })
    it('fails for a gap above, between or below the cards, naming the column', () => {
      assert.deepEqual(left([rules(102, 61), mouse(173, 715)]), ['the left column has a 30 px gap above Rules'])
      assert.deepEqual(left([rules(72, 61), mouse(183, 705)]), ['the left column has a 40 px gap above Mouse'])
      assert.deepEqual(left([rules(72, 61), mouse(143, 700)]), ['the left column has a 45 px gap below Mouse'])
    })
    it('fails for two cards closer than their gap, and for a card over another', () => {
      assert.deepEqual(left([rules(72, 61), mouse(133, 755)]), ['the left column has a 10 px overlap above Mouse'])
      assert.deepEqual(left([rules(72, 200), mouse(143, 745)]), ['the left column has a 139 px overlap above Mouse'])
    })
    it('names the right column too', () => {
      assert.deepEqual(check('columns-filled', { cards: [card('Pinned', 1005, 72, 380, 96)] }), ['the right column has a 720 px gap below Pinned'])
    })
    it('asks no bottom of a column whose shown cards are all folded, and leaves a closed card out', () => {
      assert.deepEqual(left([rules(72, 28, { folded: true }), mouse(110, 28, { folded: true })]), [])
      assert.deepEqual(left([rules(72, 816), mouse(0, 0, { shown: false })]), [])
    })
    it('fails for a column whose bottom unfolded card stops short with a folded card under it', () => {
      assert.deepEqual(left([rules(72, 100), mouse(182, 28, { folded: true })]), ['the left column has a 678 px gap below Mouse'])
    })
    it('reads a column that scrolls by its scrolled content', () => {
      const scrolled = { scrollTop: 5, scrollHeight: 900 }
      assert.deepEqual(left([rules(67, 61), mouse(138, 829)], scrolled), [])
      assert.deepEqual(left([rules(67, 61), mouse(158, 809)], scrolled), ['the left column has a 20 px gap above Mouse'])
      assert.deepEqual(left([rules(67, 61), mouse(118, 849)], scrolled), ['the left column has a 20 px overlap above Mouse'])
    })
  })

  describe('board-fits-card', () => {
    it('holds when the board fills its card without scrolling', () => {
      assert.deepEqual(check('board-fits-card', {}), [])
    })
    it('fails when the Board card scrolls', () => {
      assert.deepEqual(check('board-fits-card', { boardScroll: { width: 698, clientWidth: 698, height: 820, clientHeight: 786 } }),
        ['the board at Fit scrolls its card: 698x820 px in 698x786 px'])
    })
  })

  describe('headings-on-one-line', () => {
    it('holds when the Board label and every heading take one line', () => {
      assert.deepEqual(check('headings-on-one-line', {}), [])
    })
    it('fails for a Board label on two lines', () => {
      assert.deepEqual(check('headings-on-one-line', { boardLabel: { text: 'Sudoku Normal', lines: 2 } }),
        ['the Board label "Sudoku Normal" takes 2 lines'])
    })
    it('holds for the Board, which has no heading', () => {
      assert.deepEqual(check('headings-on-one-line', { cards: [card('Board', 0, 0, 10, 10, { heading: null })] }), [])
    })
    it('fails for a card heading on two lines, and leaves a closed card out', () => {
      const cards = [card('Pinned', 0, 0, 10, 10, { heading: { text: 'Pinned', lines: 2 } }), card('Mouse', 0, 0, 10, 10, { shown: false, heading: { text: 'Mouse', lines: 0 } })]
      assert.deepEqual(check('headings-on-one-line', { cards }), ['the Pinned heading takes 2 lines'])
    })
  })

  describe('recent-lists-no-pin', () => {
    it('holds when Recent and the pins share no tool', () => {
      assert.deepEqual(check('recent-lists-no-pin', { recent: [pin(null, 'Line Normal')] }), [])
    })
    it('fails when Recent lists a pinned tool', () => {
      assert.deepEqual(check('recent-lists-no-pin', { recent: [pin(null, 'Line Normal'), pin(null, 'Surface')] }),
        ['Recent lists Surface, which is pinned'])
    })
  })

  describe('pin-keys-select-their-pin', () => {
    it('holds for keys Z X C V B N on the first six pins and none after', () => {
      const pins = [pin('Z', 'a'), pin('X', 'b'), pin('C', 'c'), pin('V', 'd'), pin('B', 'e'), pin('N', 'f'), pin(null, 'g')]
      assert.deepEqual(check('pin-keys-select-their-pin', { pins }), [])
    })
    it('fails for a pin labelled with the wrong key', () => {
      assert.deepEqual(check('pin-keys-select-their-pin', { pins: [pin('X', 'Surface'), pin('Z', 'Sudoku Normal', true)] }),
        ['pin 1 (Surface) shows key X, not Z', 'pin 2 (Sudoku Normal) shows key Z, not X'])
    })
    it('with the shortcuts off, holds for pins with no key and fails for one that shows a key', () => {
      assert.deepEqual(check('pin-keys-select-their-pin', { shortcutsEnabled: false, pins: [pin(null, 'a'), pin(null, 'b')] }), [])
      assert.deepEqual(check('pin-keys-select-their-pin', { shortcutsEnabled: false, pins: [pin('Z', 'a')] }), ['pin 1 (a) shows key Z, not none'])
    })
    it('holds when pressing a pin\'s key makes that pin current', () => {
      assert.deepEqual(check('pin-keys-select-their-pin', { pins: [pin('Z', 'Surface', true), pin('X', 'Sudoku Normal')] }, { action: action('pin key', 'z') }), [])
    })
    it('fails when pressing a pin\'s key leaves another pin current', () => {
      assert.deepEqual(check('pin-keys-select-their-pin', {}, { action: action('pin key', 'z') }),
        ['pressing Z left Sudoku Normal current, not the pin it labels, Surface'])
    })
    it('asks nothing of a key no pin shows, a key pressed in Number mode, or one pressed with the shortcuts off', () => {
      assert.deepEqual(check('pin-keys-select-their-pin', {}, { action: action('pin key', 'c') }), [])
      assert.deepEqual(check('pin-keys-select-their-pin', {}, { action: action('pin key', 'z'), before: { tool: { mode: 'number', submode: '1', style: 1 } } }), [])
      assert.deepEqual(check('pin-keys-select-their-pin', {}, { action: action('pin key', 'z'), before: { shortcutsEnabled: false } }), [])
    })
  })

  describe('board-label-names-tool', () => {
    it('holds when the label names the engine\'s tool', () => {
      assert.deepEqual(check('board-label-names-tool', {}), [])
    })
    it('fails when the label names another tool', () => {
      assert.deepEqual(check('board-label-names-tool', { boardLabel: { text: 'Surface', lines: 1 } }),
        ['the Board label reads "Surface" but the tool is Sudoku Normal'])
    })
  })

  describe('undo-to-start', () => {
    it('holds while there is something to undo, whatever the board holds', () => {
      assert.deepEqual(check('undo-to-start', { canUndo: true, board: '[{"number":{"5":1}}]' }), [])
    })
    it('holds when nothing is left to undo and the board is as it opened', () => {
      assert.deepEqual(check('undo-to-start', {}), [])
    })
    it('fails when nothing is left to undo and the board is not as it opened', () => {
      assert.deepEqual(check('undo-to-start', { board: '[{"number":{"5":1}}]' }),
        ['nothing is left to undo but the board is not as the page opened it'])
    })
    it('asks nothing after a reload, or of a page that opened with something to undo', () => {
      assert.deepEqual(check('undo-to-start', { board: '[{"number":{"5":1}}]' }, { opened: null }), [])
      assert.deepEqual(check('undo-to-start', { board: '[{"number":{"5":1}}]' }, { opened: { canUndo: true } }), [])
    })
  })

  describe('reload-keeps-layout-and-pins', () => {
    it('holds when a reload leaves the cards and pins as they were', () => {
      assert.deepEqual(check('reload-keeps-layout-and-pins', {}, { action: action('reload') }), [])
    })
    it('holds when a reload changes a card by under a pixel', () => {
      const cards = quietPage().cards.map((c) => c.name === 'Rules' ? card('Rules', 15, 72, 260, 60.890625) : c)
      assert.deepEqual(check('reload-keeps-layout-and-pins', { cards }, { action: action('reload') }), [])
    })
    it('fails when a reload moves a card', () => {
      const cards = quietPage().cards.map((c) => c.name === 'Pinned' ? card('Pinned', 1005, 300, 380, 816) : c)
      assert.deepEqual(check('reload-keeps-layout-and-pins', { cards }, { action: action('reload') }),
        ['the reload moved Pinned from 1005,72 380x816 to 1005,300 380x816'])
    })
    const withRecent = (shown) => [card('Recent', 1005, 326, 380, 136, { shown })]
    const reloaded = (was, is, extra = {}) => check('reload-keeps-layout-and-pins', { cards: withRecent(is.length > 0), recent: is, ...extra },
      { action: action('reload'), before: { cards: withRecent(was.length > 0), recent: was } })
    const LINE = [pin(null, 'Line > Normal')]
    it('holds when a reload leaves Recent nothing but the current tool and hides it, and fails when it hides one with another', () => {
      assert.deepEqual(reloaded(LINE, []), [])
      const currentOnly = { cards: withRecent(false), recent: [pin(null, 'Line > Normal', true)] }
      assert.deepEqual(check('reload-keeps-layout-and-pins', currentOnly, { action: action('reload'), before: { cards: withRecent(true), recent: LINE } }), [])
      const hidden = { cards: withRecent(false), recent: LINE }
      assert.deepEqual(check('reload-keeps-layout-and-pins', hidden, { action: action('reload'), before: { cards: withRecent(true), recent: LINE } }),
        ['the reload closed Recent'])
    })
    it('holds when a reload on another tool brings Recent, and fails on the same tool', () => {
      assert.deepEqual(reloaded([], LINE, { tool: { mode: 'line', submode: '1', style: 5 } }), [])
      assert.deepEqual(reloaded([], LINE), ['the reload opened Recent'])
    })
    describe('when Pinned showed a preset\'s undo line, which a reload drops', () => {
      // Mode is the column's bottom card, so it ends at 900 whatever is above it.
      const stack = (pinnedHeight, modeY, modeHeight = 900 - modeY) => [card('Pinned', 1006, 72, 380, pinnedHeight), card('Mode', 1006, modeY, 380, modeHeight)]
      const before = { undoLine: true, cards: stack(124, 206) }
      const reload = (cards, was = before) => check('reload-keeps-layout-and-pins', { cards }, { action: action('reload'), before: was })
      it('holds when Pinned gets shorter and the bottom card moves up by as much, still ending where it did', () => {
        assert.deepEqual(reload(stack(96, 178)), [])
      })
      it('holds when a card under Pinned has the same rectangle after the reload as before', () => {
        assert.deepEqual(reload(stack(96, 206)), [])
      })
      it('fails when a card under Pinned moves by another amount', () => {
        assert.deepEqual(reload(stack(96, 190)), ['the reload moved Mode from 1006,206 380x694 to 1006,190 380x710'])
      })
      it('fails when the bottom card ends short of where the column ended', () => {
        assert.deepEqual(reload(stack(96, 178, 694)), ['the reload moved Mode from 1006,206 380x694 to 1006,178 380x694'])
      })
      it('fails when Pinned changes height with no undo line shown', () => {
        assert.deepEqual(reload(stack(96, 178), { cards: before.cards }),
          ['the reload moved Pinned from 1006,72 380x124 to 1006,72 380x96'])
      })
    })
    describe('when the reload changes the tool (#263), which sets the Mode card\'s height (#252)', () => {
      const LINE = { mode: 'lineE', submode: '3', style: 3 }
      const SURFACE = { mode: 'surface', submode: null, style: 1 }
      const stack = (modeHeight, recentY) => [card('Pinned', 969, 72, 380, 120), card('Mode', 969, 202, 380, modeHeight), card('Recent', 969, recentY, 380, 900 - recentY)]
      const before = { tool: LINE, cards: stack(138, 350) }
      it('holds when Mode changes height and the cards under it move by as much', () => {
        assert.deepEqual(check('reload-keeps-layout-and-pins', { tool: SURFACE, cards: stack(169, 381) }, { action: action('reload'), before }), [])
      })
      it('fails when a card under Mode moves by another amount', () => {
        assert.deepEqual(check('reload-keeps-layout-and-pins', { tool: SURFACE, cards: stack(169, 400) }, { action: action('reload'), before }),
          ['the reload moved Recent from 969,350 380x550 to 969,400 380x500'])
      })
      it('fails when Mode changes height and the tool did not change', () => {
        assert.deepEqual(check('reload-keeps-layout-and-pins', { tool: LINE, cards: stack(169, 381) }, { action: action('reload'), before }),
          ['the reload moved Mode from 969,202 380x138 to 969,202 380x169'])
      })
    })
    it('holds when a column that scrolls comes back unscrolled, its cards where they were in it', () => {
      const cards = (y) => [card('Rules', 15, y, 260, 80), card('Mouse', 15, y + 90, 260, 740)]
      const before = { cards: cards(67), columns: { left: column(15, 260, { scrollTop: 5, scrollHeight: 830 }) } }
      const now = { cards: cards(72), columns: { left: column(15, 260, { scrollHeight: 830 }) } }
      assert.deepEqual(check('reload-keeps-layout-and-pins', now, { action: action('reload'), before }), [])
    })
    describe('when Recent was moved above other cards, and the reload takes it away', () => {
      const LINE_TOOL = [pin(null, 'Line > Normal')]
      const before = { recent: LINE_TOOL, cards: [card('Recent', 15, 72, 260, 90, { column: 'left' }), card('Rules', 15, 172, 260, 200), card('Mouse', 15, 382, 260, 506)] }
      const reload = (cards) => check('reload-keeps-layout-and-pins', { cards, recent: [] }, { action: action('reload'), before })
      const gone = card('Recent', 0, 0, 0, 0, { column: 'left', shown: false })
      it('holds when the cards under it move up into its room, a reading card taking more height', () => {
        assert.deepEqual(reload([gone, card('Rules', 15, 72, 260, 240), card('Mouse', 15, 322, 260, 566)]), [])
      })
      it('fails when a card under it moves by another amount', () => {
        assert.deepEqual(reload([gone, card('Rules', 15, 72, 260, 240), card('Mouse', 15, 350, 260, 538)]),
          ['the reload moved Mouse from 15,382 260x506 to 15,350 260x538'])
      })
    })
    it('holds when Recent, alone in its column, goes and the Board takes its width', () => {
      const before = { recent: [pin(null, 'Line > Normal')], cards: [card('Board', 15, 72, 700, 816), card('Recent', 729, 72, 380, 816)], columns: { right: column(729, 380) } }
      const now = { recent: [], cards: [card('Board', 15, 72, 1094, 816), card('Recent', 0, 0, 0, 0, { shown: false })], columns: {} }
      assert.deepEqual(check('reload-keeps-layout-and-pins', now, { action: action('reload'), before }), [])
    })
    it('fails when a reload moves a folded card under the bottom card', () => {
      const cards = (y) => [card('Rules', 15, 72, 260, 778), card('Mouse', 15, y, 260, 28, { folded: true })]
      assert.deepEqual(check('reload-keeps-layout-and-pins', { cards: cards(860) }, { action: action('reload'), before: { cards: cards(860) } }), [])
      assert.deepEqual(check('reload-keeps-layout-and-pins', { cards: cards(830) }, { action: action('reload'), before: { cards: cards(860) } }),
        ['the reload moved Mouse from 15,860 260x28 to 15,830 260x28'])
    })
    it('fails when a reload drops a pin', () => {
      assert.deepEqual(check('reload-keeps-layout-and-pins', { pins: [pin('Z', 'Surface')] }, { action: action('reload') }),
        ['the reload changed the pins from Surface, Sudoku Normal to Surface'])
    })
    it('asks nothing of a step that is not a reload', () => {
      assert.deepEqual(check('reload-keeps-layout-and-pins', { pins: [] }, { action: action('click') }), [])
    })
  })

  describe('theme-reaches-everything', () => {
    it('holds when every card and dialog is drawn in the theme', () => {
      assert.deepEqual(check('theme-reaches-everything', { dialogs: [{ label: 'Settings', background: 'rgb(255, 255, 255)' }] }), [])
      const dark = quietPage().cards.map((c) => ({ ...c, background: DARK }))
      assert.deepEqual(check('theme-reaches-everything', { theme: 'dark', cards: dark, dialogs: [{ label: 'Settings', background: 'rgb(27, 29, 38)' }] }), [])
    })
    it('fails for a card left light in the dark theme', () => {
      const cards = quietPage().cards.map((c) => c.name === 'Pinned' ? c : { ...c, background: DARK })
      assert.deepEqual(check('theme-reaches-everything', { theme: 'dark', cards }), [`the Pinned card is ${LIGHT} in the dark theme`])
    })
    it('fails for a dialog left dark in the light theme', () => {
      assert.deepEqual(check('theme-reaches-everything', { dialogs: [{ label: 'Settings', background: 'rgb(27, 29, 38)' }] }),
        ['the Settings dialog is rgb(27, 29, 38) in the light theme'])
    })
    it('reads oklch(), oklab() and color(srgb) backgrounds by their lightness', () => {
      const dialogs = (background) => ({ dialogs: [{ label: 'Settings', background }] })
      for (const light of ['oklch(0.97 0.01 90)', 'oklab(0.97 0 0)', 'color(srgb 0.98 0.98 0.97)', 'rgba(251, 250, 247, 0.9)']) {
        assert.deepEqual(check('theme-reaches-everything', dialogs(light)), [], light)
        assert.deepEqual(check('theme-reaches-everything', { theme: 'dark', cards: [], ...dialogs(light) }), [`the Settings dialog is ${light} in the dark theme`], light)
      }
      for (const dark of ['oklch(0.25 0.02 260)', 'oklab(25% 0 0)', 'color(srgb 0.13 0.15 0.17)']) {
        assert.deepEqual(check('theme-reaches-everything', dialogs(dark)), [`the Settings dialog is ${dark} in the light theme`], dark)
      }
    })
    it('fails for a transparent background, or one it cannot read, in either theme', () => {
      for (const theme of ['light', 'dark']) {
        for (const colour of ['rgba(0, 0, 0, 0)', 'oklch(0.97 0.01 90 / 0)', 'lab(97 0 0)']) {
          assert.deepEqual(check('theme-reaches-everything', { theme, cards: [], dialogs: [{ label: 'Settings', background: colour }] }),
            [`the Settings dialog is ${colour}, which reads as neither light nor dark, in the ${theme} theme`], colour)
        }
      }
    })
  })
})

describe('the unpin action (#295)', () => {
  function fakePage (chips) {
    const log = { looked: [], clicked: 0 }
    const chipButtons = { count: async () => chips, nth: () => { log.clicked++; throw new Error('clicked a chip') } }
    const region = {
      isVisible: async () => true,
      locator: (selector) => { log.looked.push(selector); return selector === UNPIN_SELECTOR ? chipButtons : { count: async () => 0 } },
      getByRole: (role, { name }) => {
        if (name === 'Unfold the Pinned card') return { isVisible: async () => false }
        log.looked.push(`${role} ${name}`)
        return { count: async () => 1, nth: () => { log.clicked++; throw new Error('clicked Unpin all') } }
      }
    }
    return { page: { getByRole: () => region }, log }
  }
  const unpin = KINDS.find((k) => k.kind === 'unpin')

  it('does nothing on a page with no pin, though "Unpin all" is there', async () => {
    const { page, log } = fakePage(0)
    assert.equal(await unpin.run(page, 0), 'no pin')
    assert.equal(log.clicked, 0)
  })
  it('looks only at the pins\' own buttons, never at "Unpin all"', async () => {
    const { page, log } = fakePage(2)
    await assert.rejects(unpin.run(page, 1), /clicked a chip/)
    assert.deepEqual(log.looked, [UNPIN_SELECTOR])
  })
})

describe('the actions inside a closable card (#342)', () => {
  const INSIDE = {
    Mode: ['mode pick', 'mode search', 'pin toggle'],
    Pinned: ['unpin', 'pin pick', 'pin drag', 'preset load', 'preset save', 'preset star', 'preset delete'],
    Recent: ['recent pick', 'recent pin']
  }
  // A page where only the card `closedName` is closed, and nothing but asking whether a card is open works: a step that
  // looks for a control, or asks the engine, before checking its card throws, as a wait for a missing control would.
  const pageWithClosed = (closedName) => ({
    evaluate: async () => { throw new Error('asked the page before checking the card') },
    getByRole: (role, { name }) => {
      if (role !== 'region') throw new Error(`looked for a ${role} before checking the card`)
      return { isVisible: async () => name !== closedName }
    }
  })

  // A page where every card is open and `foldedName` is folded: only its Unfold button shows, and nothing else answers.
  const pageWithFolded = (foldedName) => ({
    evaluate: async () => { throw new Error('asked the page before checking the card') },
    getByRole: () => ({
      isVisible: async () => true,
      getByRole: (role, { name }) => {
        if (role !== 'button' || name !== `Unfold the ${foldedName} card`) throw new Error(`looked for the ${role} ${name} before checking the card`)
        return { isVisible: async () => true }
      }
    })
  })

  for (const [name, kinds] of Object.entries(INSIDE)) {
    for (const kind of kinds) {
      it(`${kind} skips, touching nothing else, when the ${name} card is closed and the others are open`, async () => {
        const action = KINDS.find((k) => k.kind === kind)
        // An argument of the shape the kind draws, so the skip is the check's and not a failure to unpack one.
        assert.equal(await action.run(pageWithClosed(name), fc.sample(action.arg, 1)[0]), 'card closed')
      })
      it(`${kind} skips, touching nothing else, when the ${name} card is folded`, async () => {
        const action = KINDS.find((k) => k.kind === kind)
        assert.equal(await action.run(pageWithFolded(name), fc.sample(action.arg, 1)[0]), 'card folded')
      })
    }
  }
})
