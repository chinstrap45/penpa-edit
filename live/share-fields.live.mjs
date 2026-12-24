// The Share fields (title, author, source, rules, message, solver name) live on Puzzle, not in Penpa+'s Share form (#915).
// Each of `SHARE_PLANTS` (`live/plants.mjs`) turns its scenario here red.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ANSWER_CELL, GIVEN_CELL, openPenpa, useBrowser } from './page.mjs'
import { plantSetup, SHARE_PLANTS } from './plants.mjs'

/* global get_filename_base, savetext_download */

const browser = useBrowser()

const FIELDS = { title: 'Lamps', author: 'Chris', source: 'https://example.test/lamps', rules: 'Place lamps.\nSecond line', message: 'Well done', solver: 'Solver S' }
const BOXES = ['saveinfotitle', 'saveinfoauthor', 'saveinfosource', 'saveinforules', 'custom_message', 'saveinfosolver']

// A 4x4 board with a given, a shaded cell of the answer under the answer check, and `fields` on the puzzle. The Share
// form's boxes hold other text, which no link may carry.
function writeLinkInPage ({ fields, boxes, method, given, answer }) {
  document.getElementById('nb_size1').value = 4
  document.getElementById('nb_size2').value = 4
  create_newboard()
  pu.pu_q.number[pu.centerlist[given]] = [1, 1, '1']
  pu.pu_a.surface[pu.centerlist[answer]] = 1
  Object.assign(pu.share_info, fields)
  for (const id of boxes) document.getElementById(id).value = 'from the form'
  document.getElementById('sol_surface').checked = true
  const url = pu[method]()
  return url.slice(url.indexOf('#'))
}

async function withPlanted (plant, query, act) {
  const { context, page } = await openPenpa(browser(), query, { served: true, setup: plant && await plantSetup(plant) })
  try {
    return await act(page)
  } finally {
    await context.close()
  }
}

const linkOf = (plant, method, fields = FIELDS) => withPlanted(plant, '', (page) =>
  page.evaluate(writeLinkInPage, { fields, boxes: BOXES, method, given: GIVEN_CELL, answer: ANSWER_CELL }))

const SCENARIOS = {
  'file name': (plant) => withPlanted(plant, '', async (page) => {
    const name = await page.evaluate((fields) => {
      Object.assign(pu.share_info, fields)
      return get_filename_base()
    }, FIELDS)
    assert.equal(name, 'penpa-Chris-Lamps')
  }),
  'desktop shortcut': (plant) => withPlanted(plant, '', async (page) => {
    const text = await page.evaluate(async (fields) => {
      Object.assign(pu.share_info, fields)
      let saved
      window.saveblob_download = (blob) => { saved = blob }
      document.getElementById('savetextname').value = 'x.desktop'
      document.getElementById('savetextarea').value = 'https://example.test/'
      savetext_download()
      return saved.text()
    }, FIELDS)
    assert.equal(text.match(/^Name=.*$/m)[0], 'Name=Lamps')
  }),
  'picture with text': (plant) => withPlanted(plant, '', async (page) => {
    const drawn = await page.evaluate((fields) => {
      Object.assign(pu.share_info, fields)
      document.getElementById('nb_title1').checked = true
      document.getElementById('nb_rules1').checked = true
      const texts = []
      CanvasRenderingContext2D.prototype.fillText = (text) => texts.push(text)
      pu.canvaswithinfo()
      return texts
    }, FIELDS)
    assert.deepEqual(drawn.slice(0, 3), ['Title: Lamps', 'Author: Chris', 'Place lamps.\nSecond line'])
  }),
  'a new board keeps them': (plant) => withPlanted(plant, '', async (page) => {
    const kept = await page.evaluate((fields) => {
      Object.assign(pu.share_info, fields)
      create_newboard()
      return pu.share_info
    }, FIELDS)
    assert.deepEqual(kept, FIELDS)
  }),
  'replay solver name': async (plant) => {
    const link = await linkOf(plant, 'maketext_replay')
    await withPlanted(plant, link, async (page) => {
      assert.match(await page.evaluate(() => document.getElementById('puzzletitle').textContent), /^Lamps \| Author: Chris \| Solver: Solver S \| /)
    })
  },
  'genre from title': async (plant) => {
    const link = await linkOf(plant, 'maketext', { ...FIELDS, title: 'Sudoku' })
    await withPlanted(plant, link, async (page) => {
      assert.deepEqual(await page.evaluate(() => pu.user_tags), ['classic'])
    })
  },
  'solved message': async (plant) => {
    const link = await linkOf(plant, 'maketext_solve_solution')
    await withPlanted(plant, link, async (page) => {
      const message = await page.evaluate((answer) => {
        pu.pu_a.surface[pu.centerlist[answer]] = 1
        return pu.check_solution().message
      }, ANSWER_CELL)
      assert.equal(message, FIELDS.message)
    })
  }
}

// The fields each kind of link carries: the solver name only in the replay link's `q`, which is not read back into the field.
const carried = (...keys) => Object.fromEntries(Object.keys(FIELDS).map((key) => [key, keys.includes(key) ? FIELDS[key] : '']))
const HEADER_KEYS = ['title', 'author', 'source', 'rules']
const LINK_KINDS = {
  edit: { method: 'maketext', fields: carried(...HEADER_KEYS, 'message') },
  solve: { method: 'maketext_solve_solution', fields: carried(...HEADER_KEYS, 'message') },
  clone: { method: 'maketext_duplicate', fields: carried(...HEADER_KEYS, 'message') },
  contest: { method: 'maketext_compsolve', fields: carried(...HEADER_KEYS) },
  replay: { method: 'maketext_replay', fields: carried(...HEADER_KEYS) }
}

describe('a link written from the Share fields on Puzzle', () => {
  for (const [kind, { method, fields }] of Object.entries(LINK_KINDS)) {
    it(`brings them back as fields, not into the form: ${kind}`, async () => {
      const link = await linkOf(null, method)
      await withPlanted(null, link, async (page) => {
        const read = await page.evaluate((boxes) => ({ fields: pu.share_info, boxes: boxes.map((id) => document.getElementById(id).value) }), BOXES)
        assert.deepEqual(read, { fields, boxes: BOXES.map(() => '') })
      })
    })
  }
})

describe('what else reads the Share fields', () => {
  for (const [name, run] of Object.entries(SCENARIOS)) {
    it(name, () => run(null))
  }
})

describe('a bug planted in a reader of the Share fields', () => {
  for (const plant of SHARE_PLANTS) {
    it(`${plant.id} turns "${plant.scenario}" red`, async () => {
      await assert.rejects(SCENARIOS[plant.scenario](plant), assert.AssertionError)
    })
  }
})
