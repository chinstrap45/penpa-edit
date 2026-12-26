// The form state on Puzzle (answer check, background image, orientation, tab set) goes into each link and comes back from it.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { inEngine, loadEngine, openLink } from './engine-node.mjs'

const IMAGE_PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg=='
const BACKGROUND = { url: IMAGE_PIXEL, x: 3, y: 4, width: 20, height: 30, opacity: 50, threshold: 200, foreground: true, mask_white: true }
const AND_BOXES = ['sol_surface', 'sol_number', 'sol_ignoreborder']
const OR_BOXES = ['sol_or_surface', 'sol_or_square']
// Not in Penpa+'s list order: a link carries the set in the order the puzzle holds it.
const TAB_SET = ['Number Normal', 'Surface']

function writeLink ({ method, solving, fields: { boxes, background, orientation, tabs } }) {
  create_newboard(undefined, { ...newgrid_form(), size1: 4, size2: 4 })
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

const LINK_METHODS = { edit: 'maketext', solve: 'maketext_solve_solution', clone: 'maketext_duplicate', contest: 'maketext_compsolve', replay: 'maketext_replay' }
const ROUND_TRIP_KINDS = [...Object.keys(LINK_METHODS), 'solve clone']

// What the answer holds with each One answer box ticked alone, as `<place in the answer>/<parts of the entry>`, a symbol's entry with the letter of its kind.
function checkedByEachBox () {
  create_newboard(undefined, { ...newgrid_form(), size1: 6, size2: 6 })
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

const readCheck = () => {
  pu.checkall_status()
  return { ticked: [...pu.answer_check].sort(), several: pu.multisolution }
}
const readBackground = () => ({ ...pu.bg_image_data })
const readOrientation = () => pu.mode[pu.mode.qa].number[2]
const readTabs = () => pu.tab_set

async function roundTrip (kind, fields, read) {
  const solving = kind === 'solve clone'
  const link = inEngine(loadEngine(), writeLink, { method: LINK_METHODS[solving ? 'clone' : kind], solving, fields })
  return inEngine(await openLink(solving ? link + '&l=solvedup' : link), read)
}

describe('the form state on Puzzle', () => {
  it('one answer check round trip', async () => {
    for (const kind of ROUND_TRIP_KINDS) {
      assert.deepEqual(await roundTrip(kind, { boxes: AND_BOXES }, readCheck), { ticked: [...AND_BOXES].sort(), several: false }, kind)
    }
  })

  it('several answers check round trip', async () => {
    for (const kind of ROUND_TRIP_KINDS) {
      assert.deepEqual(await roundTrip(kind, { boxes: OR_BOXES }, readCheck), { ticked: [...OR_BOXES].sort(), several: true }, kind)
    }
  })

  it('a new board keeps the answer check', () => {
    assert.deepEqual(inEngine(loadEngine(), () => {
      pu.answer_check.add('sol_number')
      create_newboard()
      return [...pu.answer_check]
    }), ['sol_number'])
  })

  it('each One answer box checks its own layer', () => {
    assert.deepEqual(inEngine(loadEngine(), checkedByEachBox), CHECKED_BY_EACH_BOX)
  })

  it('a One answer box wins over a Several answers one', () => {
    assert.deepEqual(inEngine(loadEngine(), () => {
      pu.answer_check = new Set(['sol_surface', 'sol_or_number'])
      return { checkall: pu.checkall_status(), several: pu.multisolution }
    }), { checkall: false, several: false })
  })

  it('the check popup lists the ticked layers', () => {
    assert.deepEqual(inEngine(loadEngine(), () => {
      const of = (ids) => {
        pu.answer_check = new Set(ids)
        return pu.get_answercheck_settings().answercheck_opt
      }
      return { and: of(['sol_surface', 'sol_wall']), or: of(['sol_or_number']) }
    }), { and: ['shading', 'wall'], or: ['number'] })
  })

  it('background round trip', async () => {
    for (const kind of ROUND_TRIP_KINDS) {
      assert.deepEqual(await roundTrip(kind, { background: BACKGROUND }, readBackground), BACKGROUND, kind)
    }
  })

  // The solving links carry the mode of the layer they solve on, the edit and clone links every layer's.
  it('orientation round trip', async () => {
    for (const kind of ROUND_TRIP_KINDS) {
      assert.equal(await roundTrip(kind, { orientation: 'U' }, readOrientation), 'U', kind)
    }
  })

  it('an unknown orientation is refused', () => {
    assert.equal(inEngine(loadEngine(), () => {
      pu.mode_set('number')
      pu.set_orientation('L')
      pu.set_orientation('up')
      return pu.mode[pu.mode.qa].number[2]
    }), 'L')
  })

  it('tab set round trip', async () => {
    for (const kind of ROUND_TRIP_KINDS) {
      assert.deepEqual(await roundTrip(kind, { tabs: TAB_SET }, readTabs), TAB_SET, kind)
    }
  })

  it('a new board keeps the tab set', () => {
    assert.deepEqual(inEngine(loadEngine(), (tabs) => {
      pu.tab_set = tabs
      create_newboard()
      return pu.tab_set
    }, TAB_SET), TAB_SET)
  })
})
