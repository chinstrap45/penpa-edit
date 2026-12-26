import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { EDITS, EDIT_EDITS, buildEdit, buildSolve } from '../live/build-solve.mjs'

const read = (name) => readFileSync(new URL(`../docs/${name}`, import.meta.url), 'utf8')

describe('the solve page build', () => {
  it('reproduces the committed solve.html byte for byte (run node live/build-solve.mjs after an edit)', () => {
    assert.equal(buildSolve(read('index.html')), read('solve.html'))
  })

  it('reaches solve.html with a change made to index.html', () => {
    const changed = read('index.html').replace('<title>', '<title>upstream change ')
    assert.match(buildSolve(changed), /<title>upstream change /)
  })

  it('fails naming the edit when upstream moved its text, or when it occurs twice', () => {
    const { name, find } = EDITS[0]
    const eol = read('index.html').includes('\r\n') ? '\r\n' : '\n'
    const text = find.replaceAll('\n', eol)
    assert.throws(() => buildSolve(read('index.html').replace(text, '')), new RegExp(`"${name}" occurs 0 times`))
    assert.throws(() => buildSolve(read('index.html') + text), new RegExp(`"${name}" occurs 2 times`))
  })

  it('keeps the line ending of index.html in what it adds', () => {
    const lf = buildSolve(read('index.html').replaceAll('\r\n', '\n'))
    assert.doesNotMatch(lf, /\r/)
    assert.equal(lf.replaceAll('\n', '\r\n'), read('solve.html'))
  })
})

describe('the Setter page build', () => {
  it('reproduces the committed edit.html byte for byte (run node live/build-solve.mjs after an edit)', () => {
    assert.equal(buildEdit(read('index.html')), read('edit.html'))
  })

  it('reaches edit.html with a change made to index.html', () => {
    const changed = read('index.html').replace('<meta name="keywords" content="', '<meta name="keywords" content="upstream change ')
    assert.match(buildEdit(changed), /content="upstream change /)
  })

  it('fails naming the edit and EDIT_EDITS when the solve page holds its text twice', () => {
    const { name, find } = EDIT_EDITS.at(-1)
    const eol = read('index.html').includes('\r\n') ? '\r\n' : '\n'
    const twice = read('index.html') + find.replaceAll('\n', eol)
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

// What a link preview and a tab show: each built page names itself, not index.html's site root.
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

describe('the libraries and stylesheets left out of the built pages', () => {
  const DROPPED = ['select2.full.js', 'encoding.js', 'canvas2svg.js', 'vanillaSelectBox.js', 'gif.js',
    'font-awesome.min.css', 'vanillaSelectBox.css', 'spectrum.css', 'select2.css']
  const named = (html) => DROPPED.filter((file) => html.includes(`/${file}"`))

  it('index.html still loads them all, so the build is what leaves them out', () => {
    assert.deepEqual(named(read('index.html')), DROPPED)
  })

  for (const name of ['solve.html', 'edit.html']) {
    it(`${name} loads none of them`, () => {
      assert.deepEqual(named(read(name)), [])
    })

    it(`${name}'s stylesheet ids are the ones penpa_layer.js puts in its layer`, () => {
      const layer = read('js/penpa_layer.js')
      const themeId = layer.match(/THEME_LINK_ID = '([^']+)'/)[1]
      const layered = layer.match(/PENPA_STYLE_LINK_IDS = \[([^\]]*)\]/)[1]
      const linked = read(name).match(/style_sources_ids = \[([^\]]*)\]/)[1]
      const ids = (list) => list.match(/[A-Za-z_]+/g).map((id) => id === 'THEME_LINK_ID' ? themeId : id)
      assert.deepEqual(ids(layered), ids(linked))
    })
  }
})

// The controls of index.html's page, by id: none may be on a built page, bar the read-only boxes outside scripts read.
describe('the built pages and Penpa+\'s controls', () => {
  const controlIds = (html) => [...html.matchAll(/<(button|input|select|textarea)\b[^>]*?\sid="([^"]+)"/g)].map((match) => match[2])
  const READOUTS = ['saveinfotitle', 'saveinfoauthor', 'saveinforules']

  for (const name of ['solve.html', 'edit.html']) {
    it(`${name} holds none of them`, () => {
      assert.ok(controlIds(read('index.html')).length > 100, 'index.html has controls to leave out')
      assert.deepEqual(controlIds(read(name)).filter((id) => !READOUTS.includes(id)), [])
    })
  }

  it('the Bridge looks up no element of the page by itself', () => {
    assert.doesNotMatch(read('js/engine_bridge.js'), /getElementById|querySelector|\$\('#/)
  })
})
