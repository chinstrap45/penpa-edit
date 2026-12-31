// Closing check of spec #1302, run once and then removed. It does not see: tablets, a real phone, a phone's screen on any
// page but the phone page's, what TESTING.md's links exercise that no test opens, `npm run soak`, a real GitHub Actions run of
// the nightly workflows (the issue scripts run here against a stub `gh`), or the deployed Pages site.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, globSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { siteFiles } from '../live/check-live.mjs'
import { chooseLiveFiles, engineInputs, fuzzInputs, LIVE_GLOB } from '../live/run-live.mjs'
import { stubGh } from './stub-gh.mjs'

const REPO = fileURLToPath(new URL('..', import.meta.url))
const read = (path) => readFileSync(join(REPO, path), 'utf8')
const BASE = execFileSync('git', ['merge-base', 'origin/dev', 'HEAD'], { cwd: REPO, encoding: 'utf8' }).trim()

describe('spec #1302 end to end', () => {
  it('nightly reports: one Blocked by section when filed, a green soak only comments', () => {
    const soak = (status, listOutput) => {
      const { dir, env, calls } = stubGh({ listOutput })
      writeFileSync(join(dir, 'log'), 'soak output\n')
      const run = spawnSync('bash', [join(REPO, '.github/scripts/soak-issue.sh'), join(dir, 'log'), 'url', status], { env })
      assert.equal(run.status, 0)
      return calls().filter(([, verb]) => verb !== 'list')
    }
    assert.equal(soak('failure', '')[0].at(-1).match(/^## Blocked by$/gm).length, 1)
    assert.deepEqual(soak('success', ''), [])
    assert.match(soak('success', '3\tNightly soak failed\n')[0].at(-1), /green again/)
  })

  it('selection: a change no live test reads runs no live file', () => {
    const all = globSync(LIVE_GLOB, { cwd: REPO }).sort()
    const choose = (path) => chooseLiveFiles([path], all, engineInputs(REPO, all), fuzzInputs(REPO, all), new Map()).files
    for (const path of ['.gitattributes', '.claude/settings.json', '.github/scripts/soak-issue.sh', '.github/workflows/pages.yml']) {
      assert.deepEqual(choose(path), [], path)
    }
    assert.ok(choose('.github/workflows/ci.yml').length > 100)
    assert.ok(choose('.github/scripts/fetch-upstream.sh').length > 100)
  })

  it('check:live: every built file but .md is listed', async () => {
    const out = join(mkdtempSync(join(tmpdir(), 'spec-')), 'site')
    execFileSync('node', ['live/build-site.mjs', REPO, REPO, out], { cwd: REPO })
    const files = await siteFiles(pathToFileURL(`${out}/`))
    for (const file of ['gallery.html', 'gallery.js', 'phone-icons/icon-512.png']) assert.ok(files.includes(file), file)
    assert.ok(!files.some((file) => file.endsWith('.md')))
  })

  it('tests: stand-in files gone, Pick tests in their own file, every live file timed', () => {
    for (const gone of ['smoke', 'sweeps-typical', 'board-coordinates-typical']) assert.ok(!existsSync(join(REPO, `live/${gone}.live.mjs`)), gone)
    assert.match(read('live/board-coordinates-pick.live.mjs'), /describe\('Pick range/)
    assert.doesNotMatch(read('live/board-coordinates-inner.live.mjs'), /describe\('Pick/)
    assert.deepEqual(Object.keys(JSON.parse(read('live/file-seconds.json'))).sort(), globSync(LIVE_GLOB, { cwd: REPO }).sort())
  })

  it('cleanup: fewer lines of test clean-up', () => {
    const count = (rev) => spawnSync('git', ['grep', '-hE', 't\\.after\\(.*close\\(\\)', rev, '--', 'live'], { cwd: REPO, encoding: 'utf8' }).stdout.split('\n').length
    assert.ok(count(BASE) - count('HEAD') > 300, `${count(BASE)} -> ${count('HEAD')}`)
  })

  it('docs: AGENTS.md is 600 words shorter, its labels read, no puzzle link or dead code left', () => {
    const words = (text) => text.split(/\s+/).filter(Boolean).length
    const before = execFileSync('git', ['show', `${BASE}:AGENTS.md`], { cwd: REPO, encoding: 'utf8' })
    assert.ok(words(before) - words(read('AGENTS.md')) >= 600)
    for (const label of ['Seam', 'Narrowed', 'Deploy', 'CI', 'Blind to', 'Prod branch']) assert.ok(read('AGENTS.md').includes(`**${label}**`), label)
    assert.doesNotMatch(read('research/lmd-penpa-sample-links.md'), /penpa-edit\/[#?]|tinyurl\.com\/\w|[?&#]p=[A-Za-z0-9+\/%]{8}/)
    assert.doesNotMatch(read('docs/identity.js'), /addUsageButtons/)
    assert.ok(!existsSync(join(REPO, 'research/iphone-simulator-1142.png')))
  })
})
