import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { EDIT_EDITS, PHONE_EDITS, buildEdit, buildPhone, buildPhoneEdit, buildSolve } from '../live/build-solve.mjs'

const read = (name) => readFileSync(new URL(`../docs/${name}`, import.meta.url), 'utf8')
const template = readFileSync(new URL('../live/solve.template.html', import.meta.url), 'utf8')

describe('the solve page build', () => {
  it('reproduces the committed solve.html byte for byte (run node live/build-solve.mjs after an edit)', () => {
    assert.equal(buildSolve(template), read('solve.html'))
  })

  it('reaches solve.html with a change made to the template', () => {
    assert.match(buildSolve(template.replace('<title>', '<title>changed ')), /<title>changed /)
  })

  it('puts each shared script inline at its mark', () => {
    for (const file of ['js/dev_storage.js', 'js/solve_forward.js', 'js/settings_store.js']) {
      const first = read(file).split(/\r?\n/).find((line) => line.trim() !== '')
      assert.ok(buildSolve(template).includes(`        ${first}`), `${file} is inline`)
    }
  })

  it('fails naming the mark when the template lacks it, or holds it twice', () => {
    const mark = '{{js/solve_forward.js}}'
    const eol = template.includes('\r\n') ? '\r\n' : '\n'
    assert.throws(() => buildSolve(template.replace(mark + eol, '')), /\{\{js\/solve_forward\.js\}\} occurs 0 times/)
    assert.throws(() => buildSolve(template + mark + eol), /\{\{js\/solve_forward\.js\}\} occurs 2 times/)
  })

  it('keeps the line ending of the template in what it adds', () => {
    const lf = buildSolve(template.replaceAll('\r\n', '\n'))
    assert.doesNotMatch(lf, /\r/)
    assert.equal(lf.replaceAll('\n', '\r\n'), read('solve.html'))
  })
})

describe('the Setter page build', () => {
  it('reproduces the committed edit.html byte for byte (run node live/build-solve.mjs after an edit)', () => {
    assert.equal(buildEdit(template), read('edit.html'))
  })

  it('reaches edit.html with a change made to the template', () => {
    const changed = template.replace('<meta name="keywords" content="', '<meta name="keywords" content="changed ')
    assert.match(buildEdit(changed), /content="changed /)
  })

  it('fails naming the edit and EDIT_EDITS when the solve page holds its text twice', () => {
    const { name, find } = EDIT_EDITS.at(-1)
    const eol = template.includes('\r\n') ? '\r\n' : '\n'
    const twice = template + find.replaceAll('\n', eol)
    assert.throws(() => buildEdit(twice), new RegExp(`"${name}" occurs 2 times in solve\\.html, not once: port the change into EDIT_EDITS `))
  })

  it('loads the Setter page\'s own cards and dialogs, and solve.html does not', () => {
    assert.match(read('edit.html'), /"\.\/ui\/answer-check-card\.js"/)
    assert.doesNotMatch(read('solve.html'), /"\.\/ui\/answer-check-card\.js"/)
  })

  it('is the solve page with the Setter page\'s own parts, and no solve page text of its own', () => {
    assert.match(read('edit.html'), /setterPage: true/)
    assert.doesNotMatch(read('solve.html'), /setterPage/)
  })
})

describe('the phone page build', () => {
  it('reproduces the committed phone.html byte for byte (run node live/build-solve.mjs after an edit)', () => {
    assert.equal(buildPhone(template), read('phone.html'))
  })

  it('fails naming the edit and PHONE_EDITS when the solve page holds its text twice', () => {
    const { name, find } = PHONE_EDITS.at(-1)
    const eol = template.includes('\r\n') ? '\r\n' : '\n'
    assert.throws(() => buildPhone(template + find.replaceAll('\n', eol)), new RegExp(`"${name}" occurs 2 times in solve\\.html, not once: port the change into PHONE_EDITS `))
  })

  it('fails when the ./ui/ scripts of the solve page are not one run of lines', () => {
    assert.throws(() => buildPhone(template.replace('            "./ui/desk.js",', '            "./js/other.js",')), /the \.\/ui\/ scripts are 2 runs/)
  })

  it('takes a script added to the solve page\'s own UI without a change', () => {
    assert.equal(buildPhone(template.replace('            "./ui/desk.js",', '            "./ui/desk.js",\n            "./ui/new-card.js",')), read('phone.html'))
  })

  it('loads nothing of the desktop and forwards nobody', () => {
    const loaded = [...read('phone.html').matchAll(/"\.\/(ui\/[^"]+)"/g)].map((match) => match[1])
    assert.deepEqual(loaded, [
      'ui/phone.css', 'ui/ui-kit.js', 'ui/error-notice.js', 'ui/tool-guide.js', 'ui/style-pictures.js', 'ui/pin-list.js', 'ui/preset-list.js', 'ui/board-coordinates.js', 'ui/board-view.js',
      'ui/board-touch.js', 'ui/rules-card.js', 'ui/puzzle-actions.js', 'ui/setting-rows.js', 'ui/size-board.js', 'ui/vendor/lit/lit.iife.js', 'ui/engine-controller.js', 'ui/phone-back.js', 'ui/phone-sheet.js', 'ui/phone-rows.js', 'ui/phone-link.js', 'ui/phone-recent-puzzles.js', 'ui/phone-numbers.js', 'ui/vibration.js', 'ui/cell-picking.js', 'ui/tool-pictures.js', 'ui/keypad.js', 'ui/mode-column.js',
      'ui/preset-sheet.js', 'ui/tools-page.js', 'ui/trial.js', 'ui/phone-try.js',
      'ui/phone-solved.js', 'ui/phone-howto.js', 'ui/phone-settings.js', 'ui/phone-menu.js', 'ui/phone-bar.js', 'ui/phone-notes.js', 'ui/phone-screens.js', 'ui/phone-board.js', 'ui/phone.js'
    ])
    assert.doesNotMatch(read('phone.html'), /forwardPhone\(\);/)
  })

  it('loads Lit, as the phone Setter page does and no desktop page', () => {
    assert.deepEqual(['solve.html', 'edit.html'].filter((page) => read(page).includes('vendor/lit/')), [])
  })
})

describe('the phone Setter page build', () => {
  it('reproduces the committed phone-edit.html byte for byte (run node live/build-solve.mjs after an edit)', () => {
    assert.equal(buildPhoneEdit(template), read('phone-edit.html'))
  })

  it('is the Setter page, loads no desktop card and no Web Awesome, and forwards nobody', () => {
    const page = read('phone-edit.html')
    assert.match(page, /setterPage: true/)
    assert.match(page, /"\.\/js\/saved_puzzles\.js"/)
    assert.deepEqual([...page.matchAll(/"\.\/(ui\/[^"]*(?:desk|card-|cards|webawesome)[^"]*)"/g)].map((match) => match[1]), [])
    assert.doesNotMatch(page, /forwardPhone\(\);/)
    assert.doesNotMatch(page, /phone-manifest/)
  })

  it('is its own URL and title', () => {
    const page = read('phone-edit.html')
    assert.match(page, /<title>Setter - Penpa \(chinstrap45 fork\)<\/title>/)
    assert.match(page, /<meta property="og:url" content="https:\/\/chinstrap45\.github\.io\/penpa-edit\/phone-edit\.html">/)
  })
})

// What a link preview and a tab show: each built page names itself, not the site root.
describe('the address and title each built page names', () => {
  const FORK = 'https://chinstrap45.github.io/penpa-edit/'
  const head = (name) => {
    const html = read(name)
    const content = (attribute, value) => html.match(new RegExp(`<meta ${attribute}="${value}" content="([^"]*)">`))[1]
    return {
      title: html.match(/<title>(.*)<\/title>/)[1],
      ogUrl: content('property', 'og:url'),
      twitterUrl: content('property', 'twitter:url'),
      ogTitle: content('property', 'og:title'),
      twitterTitle: content('name', 'twitter:title'),
      description: content('name', 'description'),
      ogDescription: content('property', 'og:description'),
      twitterDescription: content('name', 'twitter:description')
    }
  }

  it('is solve.html\'s own URL, with the site\'s title and description, on the solve page', () => {
    const solve = head('solve.html')
    assert.equal(solve.ogUrl, `${FORK}solve.html`)
    assert.equal(solve.twitterUrl, `${FORK}solve.html`)
    assert.equal(solve.title, 'Penpa (chinstrap45 fork)')
    assert.equal(solve.ogTitle, solve.title)
    assert.equal(solve.twitterTitle, solve.title)
  })

  it('is phone.html\'s own URL and description, with the solve page\'s title, on the phone page', () => {
    const description = 'Web application to solve Sudokus and Puzzles.'
    assert.deepEqual(head('phone.html'), { ...head('solve.html'), ogUrl: `${FORK}phone.html`, twitterUrl: `${FORK}phone.html`, description, ogDescription: description, twitterDescription: description })
  })

  it('is edit.html\'s own URL, title and description on the Setter page, the title ending with the site name', () => {
    const edit = head('edit.html')
    assert.equal(edit.ogUrl, `${FORK}edit.html`)
    assert.equal(edit.twitterUrl, `${FORK}edit.html`)
    assert.equal(edit.title, 'Setter - Penpa (chinstrap45 fork)')
    assert.equal(edit.ogTitle, edit.title)
    assert.equal(edit.twitterTitle, edit.title)
    assert.notEqual(edit.description, head('solve.html').description)
    assert.equal(edit.ogDescription, edit.description)
    assert.equal(edit.twitterDescription, edit.description)
  })
})

describe('index.html', () => {
  it('is only the forward: no element in its body, and no script but solve_forward.js and its call', () => {
    const html = read('index.html')
    assert.match(html, /<body><\/body>/)
    assert.deepEqual([...html.matchAll(/<script\b[^>]*>.*?<\/script>/gs)].map((match) => match[0]),
      ['<script src="./js/solve_forward.js"></script>', '<script>forwardSolveLink();</script>'])
  })
})

describe("the live tests' engine page", () => {
  const scripts = (html) => [...html.matchAll(/^\s*"(\.\/(?:js\/|identity)[^"]*\.js)"/gm)].map((match) => match[1])

  it('loads the scripts solve.html lists, bar the Bridge', () => {
    const wanted = scripts(read('solve.html')).filter((file) => !/^\.\/js\/(engine_(bridge\w*|calls)|sudoku_text|picture_layout)\.js$/.test(file))
    assert.ok(wanted.length > 20, 'solve.html lists its scripts (the premise)')
    assert.deepEqual(scripts(read('engine-test.html')).sort(), wanted.sort())
  })
})

// The read-only boxes outside scripts read are the only form elements on a built page (GLOSSARY.md, Public names).
describe("the built pages and Penpa+'s controls", () => {
  const controlIds = (html) => [...html.matchAll(/<(button|input|select|textarea)\b[^>]*?\sid="([^"]+)"/g)].map((match) => match[2])
  const READOUTS = ['saveinfotitle', 'saveinfoauthor', 'saveinforules']

  for (const name of ['solve.html', 'edit.html', 'phone.html', 'phone-edit.html']) {
    it(`${name} holds no other form element with an id`, () => {
      assert.deepEqual(controlIds(read(name)), READOUTS)
    })
  }

  it('the Bridge looks up no element of the page by itself', () => {
    const bridge = readdirSync(new URL('../docs/js/', import.meta.url)).filter((name) => /^engine_(bridge\w*|calls)\.js$/.test(name))
    assert.ok(bridge.length > 1, 'the Bridge\'s files are read (the premise)')
    for (const name of bridge) {
      assert.doesNotMatch(read(`js/${name}`), /getElementById|querySelector|\$\('#/, name)
    }
  })
})
