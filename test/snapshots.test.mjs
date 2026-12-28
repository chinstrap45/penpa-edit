// The puzzle list is upstream's (`test/public/example_urls.js`), and so is the snapshot's shape; the list is read from that file so an upstream
// merge that adds a puzzle adds its test here. A snapshot is never written: a missing file fails its test.
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { before, describe, it } from 'node:test'
import { openPenpa, useBrowser } from '../live/page.mjs'
import { SNAPSHOTS, cases, readSnapshot, snapshotName } from '../live/puzzlink-cases.mjs'

const browser = useBrowser()

describe('puzz.link import snapshots', () => {
  let page
  before(async () => { ({ page } = await openPenpa(browser())) })

  it('boots with no page error or console.error', () => {})

  it('reads a puzzle from example_urls.js for every snapshot file', () => {
    const files = readdirSync(SNAPSHOTS).filter((f) => f.startsWith('puzzlink_')).sort()
    assert.deepEqual(cases.map(({ name }) => snapshotName(name)).sort(), files)
  })

  for (const { name, url } of cases) {
    it(`${name} (${url})`, async () => {
      const actual = await page.evaluate(async (u) => {
        await import_url(u)
        const contents = { ...pu.pu_q }
        // Class instances, not data: upstream leaves them out of the snapshot.
        delete contents.command_undo
        delete contents.command_redo
        delete contents.command_replay
        return JSON.parse(JSON.stringify({
          contents,
          genre_tags: pu.user_tags,
          grid_size: [pu.nx0, pu.ny0],
          grid_type: pu.gridtype,
          mode: pu.mode,
          outside_spacing: pu.space
        }))
      }, url)
      assert.deepEqual(actual, readSnapshot(name))
    })
  }

  // Made-up boards for what no example of upstream's reaches (#1209).
  const readBoard = (path) => page.evaluate(async (url) => {
    await import_url(url)
    const cells = Object.fromEntries(pu.centerlist.map((id, i) => [id, i]))
    return {
      clues: Object.entries(pu.pu_q.number).map(([id, [text]]) => [cells[id] ?? 'no cell', text]),
      lines: Object.keys(pu.pu_q.lineE)
    }
  }, `https://puzz.link/p?${path}`)

  it('reads the borders after a Yajitatami clue in the last cell', async () => {
    const { clues, lines } = await readBoard('yajitatami/5/5/12w1400001234')
    const without = await readBoard('yajitatami/5/5/12x00001234')
    assert.deepEqual(clues.map(([cell]) => cell), [0, 24])
    assert.ok(lines.length > 0, 'the board has borders')
    assert.deepEqual(lines, without.lines)
  })

  it('puts Wafusuma numbers for cells in their cells', async () => {
    const { clues } = await readBoard('wafusuma/3/3/3q15m')
    assert.deepEqual(clues, [[0, 1], [1, 5], ['no cell', 3]])
  })
})
