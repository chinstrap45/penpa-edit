import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { appendFileSync, chmodSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { ENGINE, ENV, listedBy, PINS, scratchRepo, tree, UI } from './live-scratch.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const RUN = join(ROOT, 'live/run-narrowed.mjs')
const run = (dir, args, env = ENV) => spawnSync(process.execPath, [RUN, ...args], { cwd: dir, env, encoding: 'utf8' })
const listed = (dir, ...args) => listedBy(RUN, dir, ...args)

describe('node live/run-narrowed.mjs --list', () => {
  it('names no live file for a change to a docs/ui/ script alone: CI is the gate for it', () => {
    const { dir } = scratchRepo()
    writeFileSync(join(dir, 'docs/ui/pins.js'), '// two\n')
    const { lines, said } = listed(dir, '--changed', 'dev')
    assert.deepEqual(lines, ['npm run lint', 'npm test'])
    assert.match(said, /local run, 1 changed files: 0 changed live test files/)
  })

  it('names no live file for an edit to a script the page loads', () => {
    const { dir } = scratchRepo()
    writeFileSync(join(dir, 'docs/js/class_p.js'), '// two\n')
    assert.deepEqual(listed(dir, '--changed', 'dev').lines, ['npm run lint', 'npm test'])
  })

  it('names a changed live file, and the live files that import a changed live/ module', () => {
    const { dir, git } = scratchRepo()
    writeFileSync(join(dir, 'live/page.mjs'), 'void 1\n')
    writeFileSync(join(dir, PINS), "import './page.mjs'\n")
    git('add', '-A')
    git('commit', '-q', '-m', 'pins imports page')
    writeFileSync(join(dir, 'live/page.mjs'), 'void 2\n')
    assert.deepEqual(listed(dir, '--changed', 'dev').lines, ['npm run lint', 'npm test', PINS])
    git('checkout', '-q', '--', 'live/page.mjs')
    writeFileSync(join(dir, UI), '// two\n')
    assert.deepEqual(listed(dir, '--changed', 'dev').lines, ['npm run lint', 'npm test', UI])
  })

  it('runs the full set under --local when detection fails', () => {
    const { dir, git } = scratchRepo()
    writeFileSync(join(dir, PINS), "import './gone.mjs'\n")
    git('add', '-A')
    git('commit', '-q', '-m', 'pins imports a missing module')
    writeFileSync(join(dir, 'live/page.mjs'), 'void 2\n')
    const { lines, said } = listed(dir, '--changed', 'dev')
    assert.deepEqual(lines, ['npm run lint', 'npm test', ENGINE, PINS, UI])
    assert.match(said, /change detection failed/)
  })

  it('says what the local run is, counting the whole change', () => {
    const { dir } = scratchRepo()
    writeFileSync(join(dir, 'docs/js/class_p.js'), '// two\n')
    writeFileSync(join(dir, 'docs/ui/pins.js'), '// two\n')
    assert.match(listed(dir, '--changed', 'dev').said, /local run, 2 changed files: 0 changed live test files/)
  })

  it('fails, rather than listing the unit tests alone, when the live files cannot be listed', () => {
    const { dir } = scratchRepo()
    rmSync(join(dir, 'live'), { recursive: true })
    const out = run(dir, ['--list'])
    assert.notEqual(out.status, 0)
    assert.equal(out.stdout, '')
    assert.match(out.stderr, /listing the live files/)
  })
})

function runnableRepo () {
  const { dir, git } = scratchRepo()
  for (const file of [ENGINE, UI, PINS]) writeFileSync(join(dir, file), `import { appendFileSync } from 'node:fs'\nappendFileSync(process.env.RAN_LOG, '${file}\\n')\n`)
  git('add', '-A')
  git('commit', '-q', '-m', 'live files that record a run')
  // eslint-disable-next-line no-template-curly-in-string -- shell variables, not a template
  const bin = tree({ npm: '#!/bin/sh\necho "$@" >> "$FAKE_NPM_LOG"\nexit "${FAKE_NPM_STATUS:-0}"\n' })
  chmodSync(join(bin, 'npm'), 0o755)
  // The logs sit outside the repo: an untracked file in it would count as a changed file.
  const env = { ...ENV, PATH: `${bin}:${ENV.PATH}`, FAKE_NPM_LOG: join(bin, 'npm.log'), RAN_LOG: join(bin, 'ran.log') }
  return { dir, env, ran: () => (existsSync(env.RAN_LOG) ? readFileSync(env.RAN_LOG, 'utf8').split('\n').filter(Boolean) : []) }
}

describe('node live/run-narrowed.mjs', () => {
  it('runs the lint and the unit tests, then only the live files for the change', () => {
    const { dir, env, ran } = runnableRepo()
    appendFileSync(join(dir, PINS), 'void 2\n')
    const out = run(dir, ['--changed', 'dev'], env)
    assert.equal(out.status, 0, out.stdout + out.stderr)
    assert.equal(readFileSync(env.FAKE_NPM_LOG, 'utf8').trim(), 'run lint\ntest')
    assert.deepEqual(ran(), [PINS])
  })

  it('runs every live file with no --changed', () => {
    const { dir, env, ran } = runnableRepo()
    assert.equal(run(dir, [], env).status, 0)
    assert.deepEqual(ran().sort(), [ENGINE, PINS, UI])
  })

  it('runs no live file, and fails, when the unit tests fail', () => {
    const { dir, env, ran } = runnableRepo()
    const out = run(dir, [], { ...env, FAKE_NPM_STATUS: '3' })
    assert.equal(out.status, 3)
    assert.deepEqual(ran(), [])
  })

  it('says so, and fails, when npm cannot be started', () => {
    const { dir } = runnableRepo()
    const out = run(dir, [], { ...ENV, PATH: '/nonexistent' })
    assert.notEqual(out.status, 0)
    assert.match(out.stderr, /npm run lint: .*ENOENT/)
  })
})

describe('AGENTS.md', () => {
  const text = readFileSync(join(ROOT, 'AGENTS.md'), 'utf8')

  it('names the narrowed command on a Narrowed line, under a job-run memory cap', () => {
    assert.match(text, /^- \*\*Narrowed\*\*: `job-run --memory \d+G [^`]*-- node live\/run-narrowed\.mjs --changed origin\/dev`/m)
  })

  // job-run refuses to start without a name, so a command that omits it runs no suite. `$$` keeps two checkouts apart.
  it('names every job-run command it documents (#815)', () => {
    const commands = text.match(/`job-run [^`]*`/g)
    assert.equal(commands.length, 2)
    for (const command of commands) assert.match(command, / --name seam-penpa-\$\$ /)
  })

  it('spells the memory cap out on the Seam line, so it does not move with job-run\'s default (#813)', () => {
    assert.match(text, /^- \*\*Seam\*\*: [^\n]*job-run --memory \d+G/m)
  })
})
