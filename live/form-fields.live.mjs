// The answer check, the background image, Number's orientation and the Tab set live on Puzzle, not in Penpa+'s forms (#916, #918,
// #919, #920). Each of `FIELD_PLANTS` (`live/plants.mjs`) turns its scenario here red.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { useBrowser, waitForSettingsLoaded } from './page.mjs'
import { FIELD_PLANTS, withPlanted } from './plants.mjs'

const browser = useBrowser()

const IMAGE_PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg=='
const BACKGROUND = { url: IMAGE_PIXEL, x: 3, y: 4, width: 20, height: 30, opacity: 50, threshold: 200, foreground: true, mask_white: true }
const AND_BOXES = ['sol_surface', 'sol_number', 'sol_ignoreborder']
const OR_BOXES = ['sol_or_surface', 'sol_or_square']
// Not in Penpa+'s list order: a link carries the set in the order the puzzle holds it.
const TAB_SET = ['Number Normal', 'Surface']
const LINK_KINDS = { edit: 'maketext', solve: 'maketext_solve_solution', clone: 'maketext_duplicate', contest: 'maketext_compsolve', replay: 'maketext_replay' }

const onPage = (plant, query, act, options) => withPlanted(browser(), plant, query, act, options)

const onSetterPage = (plant, act) => onPage(plant, '', async (page) => {
  await page.evaluate(() => engine.ready)
  return act(page)
}, { edit: true })

// Runs in the page: a 4x4 board with a given and an answer, `fields` set on the puzzle, and the link `method` writes of it,
// written as a solve page writes it if `solving`.
function writeLinkInPage ({ method, solving, fields: { boxes, background, orientation, tabs } }) {
  document.getElementById('nb_size1').value = 4
  document.getElementById('nb_size2').value = 4
  create_newboard()
  pu.pu_q.number[pu.centerlist[0]] = [1, 1, '1']
  pu.pu_a.surface[pu.centerlist[1]] = 1
  if (boxes) boxes.forEach((id) => pu.answer_check.add(id))
  if (background) {
    pu.update_bg_image_attrs(background)
    pu.update_bg_image_url(background.url)
  }
  if (tabs) pu.tab_set = tabs
  if (orientation) {
    for (const qa of ['pu_q', 'pu_a']) {
      pu.mode_qa(qa)
      pu.mode_set('number')
      pu.set_orientation(orientation)
    }
    pu.mode_qa('pu_q')
  }
  if (solving) pu.mmode = 'solve'
  const url = pu[method]()
  pu.mmode = 'edit'
  return url.slice(url.indexOf('#'))
}

const linkOf = (plant, method, fields, solving) => onPage(plant, '', (page) => page.evaluate(writeLinkInPage, { method, solving, fields }))

// Runs in the page: one mark of every layer on the Solution layer, then what the answer holds with each One answer box ticked alone,
// as `<place in the answer>/<parts of the entry>`, a symbol's entry with the letter of its kind.
function checkedByEachBox () {
  document.getElementById('nb_size1').value = 6
  document.getElementById('nb_size2').value = 6
  create_newboard()
  const cell = (i) => pu.centerlist[i]
  pu.pu_a.surface[cell(0)] = 1
  pu.pu_a.line[`${cell(1)},${cell(2)}`] = 3
  pu.pu_a.lineE[`${pu.point[cell(14)].surround[1]},${pu.point[cell(14)].surround[2]}`] = 3
  pu.pu_a.wall[`${cell(3)},${cell(4)}`] = 3
  pu.pu_a.number[cell(5)] = ['7', 2, '1']
  const symbols = [[2, 'square_LL'], [1, 'circle_M'], [1, 'tri'], [1, 'arrow_S'], [2, 'math'], [1, 'battleship_B'], [2, 'tents'], [2, 'star'], [3, 'sun_moon'], [4, 'sun_moon']]
  symbols.forEach(([value, name], i) => { pu.pu_a.symbol[cell(20 + i)] = [value, name, 2] })
  return Object.fromEntries(Puzzle.ANSWER_CHECK_BOXES.filter((id) => !id.startsWith('sol_or_')).map((id) => {
    pu.answer_check = new Set([id])
    return [id, pu.make_solution().flatMap((entries, place) => entries.map((entry) => {
      const parts = String(entry).split(',')
      return `${place}/${parts.length}${place === 5 ? parts[1].slice(-1) : ''}`
    }))]
  }))
}

const CHECKED_BY_EACH_BOX = {
  sol_surface_exact: ['0/2'],
  sol_surface: ['0/1'],
  sol_number: ['4/2'],
  sol_loopline_exact: ['1/3'],
  sol_loopline: ['1/3'],
  sol_ignoreloopline: ['1/3'],
  sol_loopedge_exact: ['2/3'],
  sol_loopedge: ['2/3'],
  sol_ignoreborder: ['2/3'],
  sol_wall: ['3/2'],
  sol_square: ['0/1'],
  sol_circle: ['5/2A'],
  sol_tri: ['5/2B'],
  sol_arrow: ['5/2C'],
  sol_math: ['5/2G'],
  sol_battleship: ['5/2D'],
  sol_tent: ['5/2F'],
  sol_star: ['5/2E'],
  sol_akari: ['5/2H'],
  sol_mine: ['5/2I']
}

// The field `read` returns, on the page the link of `kind` opens. A solve clone is the clone a solve page writes, marked `solvedup`.
async function roundTrip (plant, kind, fields, read, arg) {
  const solving = kind === 'solve clone'
  const link = await linkOf(plant, LINK_KINDS[solving ? 'clone' : kind], fields, solving)
  return onPage(plant, solving ? link + '&l=solvedup' : link, (page) => page.evaluate(read, arg))
}

const readCheck = () => {
  pu.checkall_status()
  return { ticked: [...pu.answer_check].sort(), several: pu.multisolution, formTicked: document.querySelectorAll('#answersetting input:checked').length }
}
const readBackground = () => ({ data: { ...pu.bg_image_data }, formUrl: document.getElementById('bg_image_url').value })
const readOrientation = () => ({ direction: pu.mode[pu.mode.qa].number[2], radio: document.querySelector('#orientation_button input:checked').id })
const readTabs = () => pu.tab_set

const SCENARIOS = {
  'one answer check round trip': async (plant) => {
    for (const kind of ['edit', 'solve', 'clone', 'contest', 'replay', 'solve clone']) {
      const read = await roundTrip(plant, kind, { boxes: AND_BOXES }, readCheck)
      assert.deepEqual(read, { ticked: [...AND_BOXES].sort(), several: false, formTicked: 0 }, kind)
    }
  },
  'several answers check round trip': async (plant) => {
    for (const kind of ['edit', 'solve', 'clone', 'contest', 'replay', 'solve clone']) {
      const read = await roundTrip(plant, kind, { boxes: OR_BOXES }, readCheck)
      assert.deepEqual(read, { ticked: [...OR_BOXES].sort(), several: true, formTicked: 0 }, kind)
    }
  },
  'a new board keeps the answer check': (plant) => onPage(plant, '', async (page) => {
    const kept = await page.evaluate(() => {
      pu.answer_check.add('sol_number')
      create_newboard()
      return [...pu.answer_check]
    })
    assert.deepEqual(kept, ['sol_number'])
  }),
  'a puzzle of its own starts unchecked': (plant) => onSetterPage(plant, async (page) => {
    await page.evaluate(() => {
      pu.answer_check.add('sol_number')
      return engine.newGrid('square', { columns: 5, rows: 5 })
    })
    await page.waitForFunction(() => typeof pu !== 'undefined' && pu.nx === 5 && window.engine?.hasPuzzle)
    assert.deepEqual(await page.evaluate(() => engine.getAnswerCheck().ticked), [])
  }),
  'each One answer box checks its own layer': (plant) => onPage(plant, '', async (page) => {
    assert.deepEqual(await page.evaluate(checkedByEachBox), CHECKED_BY_EACH_BOX)
  }),
  'a One answer box wins over a Several answers one': (plant) => onPage(plant, '', async (page) => {
    const read = await page.evaluate(() => {
      pu.answer_check = new Set(['sol_surface', 'sol_or_number'])
      return { checkall: pu.checkall_status(), several: pu.multisolution }
    })
    assert.deepEqual(read, { checkall: false, several: false })
  }),
  'an unknown box is refused': (plant) => onSetterPage(plant, async (page) => {
    const read = await page.evaluate(() => {
      pu.answer_check.add('sol_number')
      let refused = false
      try { engine.setAnswerCheck({ ticked: ['sol_nothing'] }) } catch (err) { refused = err instanceof RangeError }
      return { refused, ticked: [...pu.answer_check] }
    })
    assert.deepEqual(read, { refused: true, ticked: ['sol_number'] })
  }),
  'the check popup lists the ticked layers': (plant) => onPage(plant, '', async (page) => {
    const listed = await page.evaluate(() => {
      const of = (ids) => {
        pu.answer_check = new Set(ids)
        return pu.get_answercheck_settings().answercheck_opt
      }
      return { and: of(['sol_surface', 'sol_wall']), or: of(['sol_or_number']) }
    })
    assert.deepEqual(listed, { and: ['shading', 'wall'], or: ['number'] })
  }),
  'background round trip': async (plant) => {
    for (const kind of ['edit', 'solve', 'clone', 'contest', 'replay', 'solve clone']) {
      const read = await roundTrip(plant, kind, { background: BACKGROUND }, readBackground)
      assert.deepEqual(read, { data: BACKGROUND, formUrl: '' }, kind)
    }
  },
  'the Edit Background form writes the puzzle': (plant) => onPage(plant, '', async (page) => {
    const data = await page.evaluate(async (background) => {
      for (const [key, value] of Object.entries(background)) {
        const box = document.getElementById(`bg_image_${key}`)
        if (box.type === 'checkbox') box.checked = value
        else box.value = value
      }
      document.getElementById('bg_image_url').dispatchEvent(new Event('change'))
      // Penpa+ reads the image's pixels at every other change, so it waits for the image.
      if (await pu.bg_image.decode().then(() => true, () => false)) {
        document.getElementById('bg_image_x').dispatchEvent(new Event('change'))
      }
      return { ...pu.bg_image_data }
    }, BACKGROUND)
    assert.deepEqual(data, BACKGROUND)
  }),
  // The solving links carry the mode of the layer they solve on, the edit and clone links every layer's.
  'orientation round trip': async (plant) => {
    for (const kind of ['edit', 'solve', 'clone', 'contest', 'replay', 'solve clone']) {
      const read = await roundTrip(plant, kind, { orientation: 'U' }, readOrientation)
      assert.deepEqual(read, { direction: 'U', radio: 'rot_R' }, kind)
    }
  },
  'an unknown orientation is refused': (plant) => onPage(plant, '', async (page) => {
    const direction = await page.evaluate(() => {
      pu.mode_set('number')
      pu.set_orientation('L')
      pu.set_orientation('up')
      return pu.mode[pu.mode.qa].number[2]
    })
    assert.equal(direction, 'L')
  }),
  'tab set round trip': async (plant) => {
    for (const kind of ['edit', 'solve', 'clone', 'contest', 'replay', 'solve clone']) {
      assert.deepEqual(await roundTrip(plant, kind, { tabs: TAB_SET }, readTabs), TAB_SET, kind)
    }
  },
  'a link with a tab set hides the other tools': async (plant) => {
    const link = await linkOf(null, 'maketext', { tabs: TAB_SET })
    await onPage(plant, link, async (page) => {
      assert.deepEqual(await page.evaluate(() => ['mo_wall_lb', 'mo_surface_lb'].map((id) => document.getElementById(id).classList.contains('is_hidden'))), [true, false])
    })
  },
  'a link\'s tab set is not saved as the setter\'s own': async (plant) => {
    const link = await linkOf(null, 'maketext', { tabs: TAB_SET })
    await onPage(plant, link, async (page) => {
      await waitForSettingsLoaded(page)
      const saved = await page.evaluate(() => {
        UserSettings.save('mousemiddle_button')
        return settingsStore.read().settings.tab_settings
      })
      assert.deepEqual(saved, [])
    })
  },
  'a new board keeps the tab set': (plant) => onPage(plant, '', async (page) => {
    const kept = await page.evaluate((tabs) => {
      pu.tab_set = tabs
      create_newboard()
      return pu.tab_set
    }, TAB_SET)
    assert.deepEqual(kept, TAB_SET)
  }),
  // On Penpa+'s page: its Tab settings box writes the set, and the Tab key goes through it.
  'the Tab settings box and the Tab key use the puzzle\'s set': (plant) => onPage(plant, '', async (page) => {
    const chosen = await page.evaluate(() => {
      const select = document.getElementById('mode_choices')
      for (const option of select.options) option.selected = ['Surface', 'Wall'].includes(option.value)
      select.onchange()
      return pu.tab_set
    })
    assert.deepEqual(chosen, ['Surface', 'Wall'])
    const modes = []
    for (let press = 0; press < 2; press++) {
      await page.keyboard.press('Tab')
      modes.push(await page.evaluate(() => pu.mode[pu.mode.qa].edit_mode))
    }
    assert.deepEqual(modes, ['wall', 'surface'])
  })
}

describe('the form state on Puzzle', () => {
  for (const [name, run] of Object.entries(SCENARIOS)) {
    it(name, () => run(null))
  }
})

describe('a bug planted in a reader of that state', () => {
  for (const plant of FIELD_PLANTS) {
    it(`${plant.id} turns "${plant.scenario}" red`, async () => {
      await assert.rejects(SCENARIOS[plant.scenario](plant), assert.AssertionError)
    })
  }
})
