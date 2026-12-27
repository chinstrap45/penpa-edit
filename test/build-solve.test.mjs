import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { EDIT_EDITS, buildEdit, buildSolve } from '../live/build-solve.mjs'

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

// The vendored files and stylesheets only Penpa+'s page loaded; spectrum.js stays, for its tinycolor.
const DROPPED = ['js/libs/select2.full.js', 'js/libs/select2_LICENSE.md', 'js/libs/encoding.js', 'js/libs/canvas2svg.js',
  'js/libs/vanillaSelectBox.js', 'js/libs/select_box_license.md', 'js/libs/gif.js', 'js/libs/gif.worker.js',
  'css/font-awesome.min.css', 'css/light_theme.css', 'css/dark_theme.css', 'css/base-structure.css', 'css/vanillaSelectBox.css',
  'css/spectrum.css', 'css/select2.css', 'fonts/fontawesome-webfont.woff2']

describe("the files only Penpa+'s page loaded", () => {
  it('are gone from docs/', () => {
    assert.deepEqual(DROPPED.filter((file) => existsSync(new URL(`../docs/${file}`, import.meta.url))), [])
  })

  for (const name of ['solve.html', 'edit.html', 'engine-test.html']) {
    it(`${name} loads none of them`, () => {
      assert.deepEqual(DROPPED.filter((file) => read(name).includes(`${file.split('/').at(-1)}"`)), [])
    })
  }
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

  it('loads the scripts solve.html lists, bar the Engine API', () => {
    const wanted = scripts(read('solve.html')).filter((file) => file !== './js/engine_bridge.js')
    assert.ok(wanted.length > 20, 'solve.html lists its scripts (the premise)')
    assert.deepEqual(scripts(read('engine-test.html')).sort(), wanted.sort())
  })
})

// The read-only boxes outside scripts read are the only form elements on a built page (GLOSSARY.md, Public names).
describe("the built pages and Penpa+'s controls", () => {
  const controlIds = (html) => [...html.matchAll(/<(button|input|select|textarea)\b[^>]*?\sid="([^"]+)"/g)].map((match) => match[2])
  const READOUTS = ['saveinfotitle', 'saveinfoauthor', 'saveinforules']

  for (const name of ['solve.html', 'edit.html']) {
    it(`${name} holds no other form element with an id`, () => {
      assert.deepEqual(controlIds(read(name)), READOUTS)
    })
  }

  it('the Bridge looks up no element of the page by itself', () => {
    assert.doesNotMatch(read('js/engine_bridge.js'), /getElementById|querySelector|\$\('#/)
  })
})
