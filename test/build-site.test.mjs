import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { tree } from './live-scratch.mjs'

const BUILDER = fileURLToPath(new URL('../live/build-site.mjs', import.meta.url))
const REPO = fileURLToPath(new URL('..', import.meta.url))
const NOINDEX = '<meta name="robots" content="noindex">'

const scratch = mkdtempSync(join(tmpdir(), 'build-site-'))
after(() => rmSync(scratch, { recursive: true, force: true }))

function build (main, dev) {
  const out = join(mkdtempSync(join(scratch, 'out-')), 'site')
  const run = spawnSync(process.execPath, [BUILDER, main, dev, out], { encoding: 'utf8' })
  return { ...run, read: (path) => readFileSync(join(out, path), 'utf8'), has: (path) => existsSync(join(out, path)) }
}

const page = (name) => `<!DOCTYPE html>\n<html>\n  <head>\n    <title>${name}</title>\n  </head>\n  <body><header>${name}</header></body>\n</html>\n`
const sample = (name) => tree({
  'docs/index.html': page(name),
  'docs/ui/inner.html': page(name),
  'docs/js/a.js': `// ${name}\n`,
  'docs/engine-test.html': page(name),
  'docs/phone-manifest.json': JSON.stringify({ name: 'An app', short_name: 'App', start_url: 'phone.html' })
})

describe('the site builder', () => {
  const built = build(sample('prod'), sample('dev'))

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

  it('makes no Redirect script, which has its home in sudokupad-scripts', () => {
    assert.equal(built.has('dev/penpa-redirect.user.js'), false)
  })

  it('refuses a dev page with no <head> to mark noindex, naming it', () => {
    const dev = tree({ 'docs/bare.html': '<p>bare</p>\n' })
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
    assert.equal(run.has('dev/penpa-redirect.user.js'), false)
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
    assert.match(readFileSync(join(cwd, '_site/dev/index.html'), 'utf8'), /noindex/)
  })
})
