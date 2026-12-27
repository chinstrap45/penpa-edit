// Recordings as files (GLOSSARY.md; the format is at the top of `live/replay.mjs`). It imports no browser library, so the expected-file gate
// (`.github/scripts/expected-gate.mjs`) loads no Playwright.
import { execFileSync } from 'node:child_process'
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readPenpaLink } from './penpa-link.mjs'

// The one spelling of where recordings live: `test/recordings.test.mjs` fails when another file spells it. It stays a
// `new URL('...', import.meta.url)` of a string, which `live/run-live.mjs` reads to count the directory among the engine side's inputs.
// `RECORDINGS_DIR` is the same place from the repository root, ending in a slash.
export const RECORDINGS = new URL('./recordings/', import.meta.url)
export const RECORDINGS_DIR = relative(fileURLToPath(new URL('../', import.meta.url)), fileURLToPath(RECORDINGS)) + '/'
export const STEPS_SUFFIX = '.steps.json'
export const EXPECTED_SUFFIX = '.expected.json'

const GIT_STATUS = { A: 'added', M: 'modified', D: 'deleted' }

// Every expected file that differs between `base` and `head`, in `cwd`'s git repository: the one answer to which expected files changed, so a
// move of the files moves every check that asks.
export function changedExpectedFiles (base, head, cwd = process.cwd()) {
  const lines = execFileSync('git', [
    '-c', 'core.quotePath=false', 'diff', '--name-status', '--no-renames', `${base}...${head}`, '--',
    `:(top,glob)${RECORDINGS_DIR}**/*${EXPECTED_SUFFIX}`
  ], { cwd, encoding: 'utf8', maxBuffer: 1 << 28 })
  return lines.split('\n').filter(Boolean).map((line) => {
    const [code, path] = line.split('\t')
    const status = GIT_STATUS[code]
    if (!status) throw new Error(`git diff gave status ${code} for ${path}`)
    return { id: path.slice(RECORDINGS_DIR.length, -EXPECTED_SUFFIX.length), path, status }
  })
}

// A recording's file text, laid out as `docs/js/recorder.js` writes one: the header and the final board on a line
// each, then one step per line.
export function recordingText ({ header, final, steps }) {
  return '{"header": ' + JSON.stringify(header) + ',\n"final": ' + JSON.stringify(final) +
    ',\n"steps": [\n' + steps.map((s) => JSON.stringify(s)).join(',\n') + '\n]}\n'
}

export async function writeRecording (id, recording, root = RECORDINGS) {
  const file = new URL(id + STEPS_SUFFIX, root)
  await mkdir(dirname(fileURLToPath(file)), { recursive: true })
  await writeFile(file, recordingText(recording))
  return fileURLToPath(file)
}

export async function listRecordings () {
  const files = await readdir(RECORDINGS, { recursive: true })
  return files.filter((f) => f.endsWith(STEPS_SUFFIX)).map((f) => f.slice(0, -STEPS_SUFFIX.length)).sort()
}

export async function readRecording (id, root = RECORDINGS) {
  return JSON.parse(await readFile(new URL(id + STEPS_SUFFIX, root), 'utf8'))
}

// An argument that is a whole id picks that recording alone; any other picks every id it starts.
export function selectIds (ids, args) {
  return ids.filter((id) => !args.length || args.some((a) => ids.includes(a) ? id === a : id.startsWith(a)))
}

// Writes a regenerated recording and returns null, or, where its steps differ from the file's and `overwrite` is not set, writes nothing and
// returns the report: a run must not swap a recording's steps for weaker ones with every test green.
export async function writeRegenerated (id, recording, { overwrite = false, root = RECORDINGS } = {}) {
  const before = await readRecording(id, root).catch((e) => {
    if (e.code !== 'ENOENT') throw e
    return null
  })
  if (before && !overwrite) {
    const old = before.steps.map((s) => JSON.stringify(s))
    const now = recording.steps.map((s) => JSON.stringify(s))
    const at = Array.from({ length: Math.max(old.length, now.length) }, (_, i) => i).find((i) => old[i] !== now[i])
    if (at !== undefined) return `${id}: the steps differ (${old.length} before, ${now.length} now, first at step ${at + 1}); not written, pass --overwrite to write them`
  }
  await writeRecording(id, recording, root)
  return null
}

export async function readExpectedFile (id, root = RECORDINGS) {
  try {
    return JSON.parse(await readFile(new URL(id + EXPECTED_SUFFIX, root), 'utf8'))
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
    return null
  }
}

// Each state comes back as the string `canonicalState` writes.
export async function readExpected (id, root = RECORDINGS) {
  const file = await readExpectedFile(id, root)
  if (!file) throw new Error(`${id} has no expected file: once the replay is right, run npm run recordings:approve -- ${id}`)
  return file.checkpoints.map(({ step, state }) => ({ step, state: state.join('\n') + '\n' }))
}

// A replay's checkpoints as the expected file holds them: each state one line per array entry, so a changed line reads
// as one line of the file's diff.
export function expectedFile (checkpoints) {
  return { checkpoints: checkpoints.map(({ step, state }) => ({ step, state: state.trimEnd().split('\n') })) }
}

export async function writeExpected (id, checkpoints, root = RECORDINGS) {
  await writeFile(new URL(id + EXPECTED_SUFFIX, root), JSON.stringify(expectedFile(checkpoints), null, 1) + '\n')
}

export const removeExpected = (id, root = RECORDINGS) => rm(new URL(id + EXPECTED_SUFFIX, root), { force: true })

// A setter's recording (GLOSSARY.md's Setter page) starts from an edit link, as the pages read one, so it replays on `edit.html`, not `solve.html`.
const penpaLink = readPenpaLink()
export const isSetterRecording = ({ header }) => penpaLink.isEditLink(header.source)

export function stepWords (step) {
  switch (step.kind) {
    case 'pointer':
      return `${step.button ? step.button + ' ' : ''}${step.action}${step.ctrl ? ' with Ctrl' : ''} at point ${step.num}`
    case 'key':
      return `${step.call}(${step.args.map((a) => JSON.stringify(a)).join(', ')})`
    case 'mode':
      return `${step.layer ? `layer ${step.layer}, ` : ''}mode ${step.mode}, sub-mode ${JSON.stringify(step.submode)}, style ${step.style}${step.orientation ? `, orientation ${step.orientation}` : ''}`
    case 'select':
      return `select ${step.cells}`
    default:
      return step.kind
  }
}

export function checkpointWords (steps, n) {
  return n === 0 ? 'the board the link loads' : stepWords(steps[n - 1])
}

// A canonical state as its lines' keys and values.
export function entries (state) {
  return new Map(state.split('\n').filter(Boolean).map((line) => {
    const at = line.indexOf(' = ')
    return [line.slice(0, at), line.slice(at + 3)]
  }))
}

// Every key whose value differs between two states, in the expected state's order, then the replay's new keys.
export function changedKeys (want, got) {
  return [...new Set([...want.keys(), ...got.keys()])].filter((k) => want.get(k) !== got.get(k))
}

// `want` and `got` are `entries` maps.
export function diffLine (key, want, got) {
  return `${key}: ${want.get(key) ?? 'absent'} → ${got.get(key) ?? 'absent'}`
}

// Lines a duplicate link drops by design, left out of the round trip's comparison: `maketext_duplicate` empties the
// redo stacks (class_p.js) and no link holds the selection.
const DUPLICATE_DROPS = /^(pu_a(_col)?\.command_redo\.length|selection) = .*$/

export function withoutDuplicateDrops (state) {
  return state.split('\n').filter((line) => !DUPLICATE_DROPS.test(line)).join('\n')
}

// The same for a setter's edit link: `maketext` leaves out both layers' undo and redo stacks (unless "save undo" is
// ticked) and the replay (class_p.js).
const EDIT_LINK_DROPS = /^(pu_[qa](_col)?\.command_(undo|redo|replay)(\.\w+)?|selection) = .*$/

export function withoutEditLinkDrops (state) {
  return state.split('\n').filter((line) => !EDIT_LINK_DROPS.test(line)).join('\n')
}
