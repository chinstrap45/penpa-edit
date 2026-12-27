import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { tree } from './live-scratch.mjs'
import { FORK_URL, REDIRECT_SCRIPT, UPSTREAM_URL, ZWEGNER_URL } from './redirect-urls.mjs'

const BUILDER = fileURLToPath(new URL('../live/build-site.mjs', import.meta.url))
const REPO = fileURLToPath(new URL('..', import.meta.url))
const DEV_URL = FORK_URL + 'dev/'
const DEV_SCRIPT_URL = DEV_URL + 'penpa-redirect.user.js'
const USERSCRIPT = readFileSync(REDIRECT_SCRIPT, 'utf8')
const NOINDEX = '<meta name="robots" content="noindex">'

const scratch = mkdtempSync(join(tmpdir(), 'build-site-'))
after(() => rmSync(scratch, { recursive: true, force: true }))

function build (main, dev) {
  const out = join(mkdtempSync(join(scratch, 'out-')), 'site')
  const run = spawnSync(process.execPath, [BUILDER, main, dev, out], { encoding: 'utf8' })
  return { ...run, read: (path) => readFileSync(join(out, path), 'utf8'), has: (path) => existsSync(join(out, path)) }
}

const page = (name) => `<!DOCTYPE html>\n<html>\n  <head>\n    <title>${name}</title>\n  </head>\n  <body><header>${name}</header></body>\n</html>\n`
const sample = (name, userscript = USERSCRIPT) => tree({
  'docs/index.html': page(name),
  'docs/ui/inner.html': page(name),
  'docs/js/a.js': `// ${name}\n`,
  'docs/engine-test.html': page(name),
  'docs/phone-manifest.json': JSON.stringify({ name: 'An app', short_name: 'App', start_url: 'phone.html' }),
  'userscript/penpa-redirect.user.js': userscript
})

const headerOf = (text, key) => [...text.matchAll(new RegExp(`^// @${key}\\s+(.*)$`, 'gm'))].map(([, value]) => value)

describe('the site builder', () => {
  const built = build(sample('prod', 'not read'), sample('dev'))

  it('puts main\'s docs at the root and dev\'s under /dev/', () => {
    assert.equal(built.status, 0, built.stderr)
    assert.equal(built.read('index.html'), page('prod'))
    assert.equal(built.read('ui/inner.html'), page('prod'))
    assert.equal(built.read('js/a.js'), '// prod\n')
    assert.equal(built.read('dev/js/a.js'), '// dev\n')
  })

  it('leaves the live tests\' engine page out of both sites', () => {
    assert.deepEqual(['engine-test.html', 'dev/engine-test.html'].filter(built.has), [])
  })

  it('marks every dev page noindex, and no prod page', () => {
    for (const path of ['dev/index.html', 'dev/ui/inner.html']) {
      assert.equal(built.read(path), page('dev').replace('<head>', `<head>${NOINDEX}`), path)
    }
    assert.doesNotMatch(built.read('index.html') + built.read('ui/inner.html'), /noindex/)
  })

  it('marks the dev phone app in both its names, and leaves the rest of its manifest and prod\'s alone', () => {
    const names = (path) => JSON.parse(built.read(path))
    assert.deepEqual(names('dev/phone-manifest.json'), { name: 'An app (dev)', short_name: 'App dev', start_url: 'phone.html' })
    assert.deepEqual(names('phone-manifest.json'), { name: 'An app', short_name: 'App', start_url: 'phone.html' })
  })

  it('makes the dev userscript copy with its own name and update address, keeping @namespace and @version', () => {
    const copy = built.read('dev/penpa-redirect.user.js')
    assert.deepEqual(headerOf(copy, 'name'), [headerOf(USERSCRIPT, 'name')[0] + ' (dev)'])
    assert.deepEqual(headerOf(copy, 'updateURL'), [DEV_SCRIPT_URL])
    assert.deepEqual(headerOf(copy, 'downloadURL'), [DEV_SCRIPT_URL])
    assert.deepEqual(headerOf(copy, 'namespace'), headerOf(USERSCRIPT, 'namespace'))
    assert.deepEqual(headerOf(copy, 'version'), headerOf(USERSCRIPT, 'version'))
    assert.deepEqual(headerOf(copy, 'match'), [...headerOf(USERSCRIPT, 'match'), FORK_URL + '*'])
    assert.deepEqual(headerOf(copy, 'exclude'), [DEV_URL + '*'])
  })

  const redirectOf = (href) => {
    let target = null
    vm.runInNewContext(built.read('dev/penpa-redirect.user.js'), { location: { href, replace: (url) => { target = url } } })
    return target
  }

  it('sends Swaroop, Zach Wegner and fork prod links to the same path under /dev/, data unchanged', () => {
    for (const from of [UPSTREAM_URL, ZWEGNER_URL, FORK_URL]) {
      assert.equal(redirectOf(from + 'index.html#m=solve&p=abc%2Fdef'), DEV_URL + 'solve.html#m=solve&p=abc%2Fdef', from)
      assert.equal(redirectOf(from + '?m=solve&p=abc'), DEV_URL + 'solve.html?m=solve&p=abc', from)
      assert.equal(redirectOf(from + 'edit.html?x=1#m=edit&p=a%2Bb'), DEV_URL + 'edit.html?x=1#m=edit&p=a%2Bb', from)
      assert.equal(redirectOf(from), DEV_URL, from)
    }
  })

  it('leaves a /dev/ address alone', () => {
    for (const tail of ['', 'solve.html#m=solve&p=abc', 'index.html?m=edit&p=abc']) {
      assert.equal(redirectOf(DEV_URL + tail), null, tail)
    }
    assert.equal(redirectOf(FORK_URL + 'dev'), null)
    assert.equal(redirectOf(FORK_URL + 'dev?m=solve&p=abc'), null)
  })

  it('refuses a userscript without exactly one of each line it rewrites, naming the line', () => {
    const lines = {
      '@name': /^\/\/ @name .*\n/m,
      '@updateURL': /^\/\/ @updateURL .*\n/m,
      '@downloadURL': /^\/\/ @downloadURL .*\n/m,
      PENPA_URLS: /^ {2}const PENPA_URLS =.*\n/m,
      FORK_URL: /^ {2}const FORK_URL =.*\n/m,
      'const penpa': /^ {2}const penpa =.*\n/m
    }
    for (const [name, line] of Object.entries(lines)) {
      for (const broken of [USERSCRIPT.replace(line, ''), USERSCRIPT.replace(line, '$&$&')]) {
        const run = build(sample('prod'), sample('dev', broken))
        assert.notEqual(run.status, 0, name)
        assert.match(run.stderr, new RegExp(name), name)
      }
    }
  })

  it('refuses a dev page with no <head> to mark noindex, naming it', () => {
    const dev = tree({ 'docs/bare.html': '<p>bare</p>\n', 'userscript/penpa-redirect.user.js': USERSCRIPT })
    const run = build(sample('prod'), dev)
    assert.notEqual(run.status, 0)
    assert.match(run.stderr, /bare\.html: no <head>/)
  })

  it('builds from the repo\'s own tree', () => {
    const run = build(REPO, REPO)
    assert.equal(run.status, 0, run.stderr)
    assert.equal(run.read('solve.html'), readFileSync(join(REPO, 'docs/solve.html'), 'utf8'))
    for (const name of ['index.html', 'solve.html', 'edit.html', 'phone.html', 'gallery.html']) {
      assert.match(run.read(`dev/${name}`), /<meta name="robots" content="noindex">/, name)
    }
    assert.deepEqual(headerOf(run.read('dev/penpa-redirect.user.js'), 'updateURL'), [DEV_SCRIPT_URL])
  })
})

describe('the Pages workflow', () => {
  const workflow = () => readFileSync(join(REPO, '.github/workflows/pages.yml'), 'utf8')

  it('runs on a push to main or dev and by hand, and deploys with Actions', () => {
    assert.match(workflow(), /^on:\n {2}push:\n {4}branches: \[main, dev\]\n {2}workflow_dispatch:\n/m)
    assert.match(workflow(), /uses: actions\/upload-pages-artifact@v\d+\n {8}with:\n {10}path: _site\n/)
    assert.match(workflow(), /uses: actions\/deploy-pages@v\d+\n/)
    assert.match(workflow(), /^ {2}pages: write\n {2}id-token: write\n/m)
  })

  it('checks out both branches and builds them with dev\'s live/build-site.mjs', () => {
    const checkouts = [...workflow().matchAll(/uses: actions\/checkout@v\d+\n {8}with:\n {10}ref: (\S+)\n {10}path: (\S+)\n/g)]
    assert.deepEqual(checkouts.map(([, ref, path]) => [ref, path]), [['main', 'prod'], ['dev', 'dev']])
    const command = workflow().match(/^ +- run: (node .*)$/m)[1]
    const cwd = mkdtempSync(join(scratch, 'run-'))
    for (const name of ['prod', 'dev']) symlinkSync(REPO, join(cwd, name))
    const run = spawnSync('bash', ['-c', command], { cwd, encoding: 'utf8' })
    assert.equal(run.status, 0, run.stderr)
    assert.match(readFileSync(join(cwd, '_site/dev/penpa-redirect.user.js'), 'utf8'), /\(dev\)/)
  })
})
