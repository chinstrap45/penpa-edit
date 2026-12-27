// The Mode card's Character picker for the Number tool: sets to click, the characters used lately and a box for any text.
// Reaches Penpa+ only through `engine` (test/ui-boundary.test.mjs fails otherwise).
(function () {
  'use strict'

  // The Panel's sets (class_panel.js) less its plain letters and digits, its blanks and its delete keys.
  const SETS = [
    ['Signs', '!?#$%&()[]+－×＊/÷＝∞^<>～|@;:,._'],
    ['Roman', 'ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩⅪⅫⅰⅱⅲⅳⅴⅵⅶⅷⅸⅹⅺⅻ'],
    ['Greek', 'ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩαβγδεζηθικλμνξοπρστυϕχψω'],
    ['Cyrillic', 'АБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ'],
    ['Accented', 'ÄÖÜäöüßÑñÉÀÈÙÂÊÎÔÛËÏÇŒÆéàèùâêîôûëïçœæ'],
    ['Chess', '♔♕♖♗♘♙♚♛♜♝♞♟☖☗歩角飛香桂銀金王玉と龍馬杏圭全成帥俥傌炮仕相兵將車砲士象卒'],
    ['Cards', '♤♡♢♧♠♥♦♣'],
    ['Hiragana', 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをんがぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽぁぃぅぇぉゃゅょっー。、「」'],
    ['Katakana', 'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲンガギグゲゴザジズゼゾダヂヅデドバビブベボパピプペポァィゥェォャュョッー。、「」'],
    ['Kanji', '黒白灰緑赤青黄水数独偶奇大中小上下左右同違長短縦横行列遠近高低以央最各交差方向一二三四五六七八九十壁領域部屋点線輪書含入出通切曲直進問丸角形例題解答正誤図計算言葉文字盤面矢印']
  ]
  const RECENT_SETTING = 'recentCharacters'
  const RECENT_MAX = 12

  window.characterPicker = { SETS, create, toggleButton }

  function toggleButton () {
    return window.uiKit.el('button', { type: 'button', class: 'ui-levelbtn ui-characters-toggle', 'aria-expanded': 'false' }, ['Characters…'])
  }

  // `{ node, show(isNumberTool) }`: the row for the Mode card, folded until its button is pressed.
  function create (card) {
    const { el } = window.uiKit
    const toggle = toggleButton()
    const panel = el('div', { role: 'group', 'aria-label': 'Characters', class: 'ui-characters', hidden: '' })
    const node = el('div', { class: 'ui-characters-row', hidden: '' }, [toggle, panel])
    window.floatList(toggle, panel, () => card, { onlyBelow: true })

    const readRecent = () => {
      const kept = settingsStore.get(RECENT_SETTING)
      return Array.isArray(kept) ? kept.filter((text) => typeof text === 'string').slice(0, RECENT_MAX) : []
    }

    // A mouse click hands the keyboard back to the board; a key press (`detail` 0) stays, to enter another.
    const handBack = (e) => {
      if (e.detail > 0) {
        e.currentTarget.blur()
      }
    }

    function enter (text) {
      if (engine.enterText(text) && [...text].length === 1) {
        settingsStore.set(RECENT_SETTING, [text, ...readRecent().filter((kept) => kept !== text)].slice(0, RECENT_MAX))
        renderRecent()
      }
    }

    function characterButton (text) {
      const button = el('button', { type: 'button', class: 'ui-charbtn', 'aria-label': text, title: text }, [text])
      button.addEventListener('click', (e) => {
        handBack(e)
        enter(text)
      })
      return button
    }

    const recent = el('div', { role: 'group', 'aria-label': 'Recently used', class: 'ui-styles' })
    const recentHead = el('div', { class: 'ui-sub' }, ['Recently used'])
    function renderRecent () {
      const texts = readRecent()
      const hadFocus = recent.contains(document.activeElement)
      recent.replaceChildren(...texts.map(characterButton))
      recent.hidden = recentHead.hidden = texts.length === 0
      // The one just used is first now.
      if (hadFocus) {
        recent.firstElementChild?.focus()
      }
    }

    const input = el('input', { type: 'text', class: 'ui-search', 'aria-label': 'Text to enter', placeholder: 'Type or paste…', spellcheck: 'false', autocomplete: 'off' })
    const form = el('form', { class: 'ui-characters-form' }, [input, el('button', { type: 'submit', class: 'ui-levelbtn' }, ['Enter'])])
    form.addEventListener('submit', (e) => {
      e.preventDefault()
      if (input.value !== '') {
        enter(input.value)
        input.value = ''
        document.activeElement?.blur()
      }
    })

    const grid = el('div', { class: 'ui-styles' })
    // The box and the set buttons stay in place above it.
    const scroller = el('div', { class: 'ui-characters-scroll' }, [recentHead, recent, grid])
    const tabs = el('div', { role: 'group', 'aria-label': 'Character set', class: 'ui-characters-sets' })
    function showSet (name, characters) {
      grid.setAttribute('role', 'group')
      grid.setAttribute('aria-label', name)
      grid.replaceChildren(...[...characters].map(characterButton))
      scroller.scrollTop = 0
      tabs.querySelectorAll('button').forEach((tab) => tab.setAttribute('aria-pressed', String(tab.textContent === name)))
    }
    SETS.forEach(([name, characters]) => {
      const tab = el('button', { type: 'button', class: 'ui-levelbtn' }, [name])
      tab.addEventListener('click', (e) => {
        handBack(e)
        showSet(name, characters)
      })
      tabs.append(tab)
    })
    panel.append(form, tabs, scroller)
    showSet(...SETS[0])

    function setOpen (open) {
      panel.hidden = !open
      toggle.setAttribute('aria-expanded', String(open))
      if (open) {
        renderRecent()
      }
    }
    function close () {
      setOpen(false)
      if (node.contains(document.activeElement)) {
        document.activeElement.blur()
      }
    }

    toggle.addEventListener('click', (e) => {
      if (panel.hidden) {
        handBack(e)
        setOpen(true)
      } else {
        close()
      }
    })
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        close()
      }
    })
    // Escape anywhere the board hears keys; in the box, the listener above.
    window.uiKeys.add((e) => {
      if (e.key === 'Escape' && e.type === 'keydown' && !panel.hidden) {
        close()
        return 'ui'
      }
    })

    return {
      node,
      show (isNumberTool) {
        node.hidden = !isNumberTool
        if (!isNumberTool && !panel.hidden) {
          close()
        }
      }
    }
  }
})()
