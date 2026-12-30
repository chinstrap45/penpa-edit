// The Bridge's topic file for New grid: the grid types, their fields and the field checks.
/* global engineParts */
(function () {
  'use strict'

  const { addToEngine, SHARE_FIELDS, PENPA_NORMAL_CELL_SIZE, requireSetterPage, boardCanvas, withFields } = engineParts

  // The grid types New grid offers, with the fields of Penpa+'s own New grid dialog. A field is `{ key, label, kind: 'number' |
  // 'choice' | 'toggle', value }` plus `min`, `max` (and `step` where it need not be whole) or `options: [[value, label]]`.
  // `refusal` is the message for values the fields alone cannot refuse; `form` gives them as `make_class` takes them.
  const numberField = (key, label, value, min, max) => ({ key, label, kind: 'number', value, min, max })
  // The largest columns and rows `make_class` takes on a Square or Kakuro grid, and the largest side on any other (its `gridmax`), which is
  // also the most white space Penpa+'s boxes take.
  const SQUARE_SIDE_MAX = 100
  const SIDE_MAX = 20
  const sideField = (value) => numberField('side', 'Side', value, 1, SIDE_MAX)
  const spaceField = (key, label) => numberField(key, label, 0, 0, SIDE_MAX)
  const countField = (key, label) => numberField(key, label, 10, 1, SQUARE_SIDE_MAX)
  const sideType = (label, value) => ({ label, fields: [sideField(value)], refusal: () => null, form: (v) => ({ size1: v.side }) })
  const borderRefusal = (v) => v.border * 3 >= v.side ? 'The white space border has to be less than a third of the side.' : null
  const GRID_TYPES = {
    square: {
      label: 'Square',
      fields: [
        countField('columns', 'Columns'),
        countField('rows', 'Rows'),
        spaceField('spaceOver', 'White space above'),
        spaceField('spaceUnder', 'White space below'),
        spaceField('spaceLeft', 'White space on the left'),
        spaceField('spaceRight', 'White space on the right')
      ],
      refusal: (v) => (v.spaceOver + v.spaceUnder >= v.rows || v.spaceLeft + v.spaceRight >= v.columns)
        ? 'The white space has to leave at least one row and one column of the grid.'
        : null,
      form: (v) => ({ size1: v.columns, size2: v.rows, space: [v.spaceOver, v.spaceUnder, v.spaceLeft, v.spaceRight] })
    },
    sudoku: {
      label: 'Sudoku',
      fields: [
        { key: 'size', label: 'Size', kind: 'choice', value: 9, options: [[9, '9\u00d79'], [8, '8\u00d78'], [6, '6\u00d76'], [4, '4\u00d74']] },
        { key: 'outsideClues', label: 'Outside clues', kind: 'choice', value: 'none', options: [['none', 'None'], ['all', 'On every side'], ['topLeft', 'Top and left only']] },
        { key: 'diagonalDown', label: 'Diagonal from top left to bottom right', kind: 'toggle', value: false },
        { key: 'diagonalUp', label: 'Diagonal from top right to bottom left', kind: 'toggle', value: false }
      ],
      refusal: () => null,
      form: (v) => ({
        sudoku: [v.diagonalDown, v.outsideClues === 'all', v.outsideClues === 'topLeft', v.diagonalUp].map(Number),
        sudoku_size: v.size
      })
    },
    hex: {
      label: 'Hexagon',
      fields: [sideField(5), spaceField('space', 'White space on each side')],
      refusal: (v) => v.space >= v.side ? 'The white space has to be less than the side.' : null,
      form: (v) => ({ size1: v.side, space: [v.space] })
    },
    tri: {
      label: 'Triangle',
      fields: [sideField(6), spaceField('border', 'White space border'), spaceField('cutCorners', 'Cut corners')],
      refusal: borderRefusal,
      form: (v) => ({ size1: v.side, space: [v.border, v.cutCorners] })
    },
    pyramid: {
      label: 'Pyramid',
      fields: [sideField(6), spaceField('border', 'White space border')],
      refusal: borderRefusal,
      form: (v) => ({ size1: v.side, space: [v.border] })
    },
    iso: sideType('Cube', 5),
    kakuro: {
      label: 'Kakuro',
      fields: [countField('columns', 'Columns'), countField('rows', 'Rows')],
      refusal: () => null,
      form: (v) => ({ size1: v.columns, size2: v.rows, space: [0, 0, 0, 0] })
    },
    tetrakis_square: sideType('Tetrakis square', 4),
    truncated_square: sideType('Truncated square', 4),
    snub_square: sideType('Snub square', 4),
    cairo_pentagonal: sideType('Cairo pentagonal', 4),
    rhombitrihexagonal: sideType('Rhombitrihexagonal', 4),
    deltoidal_trihexagonal: sideType('Deltoidal trihexagonal', 4),
    penrose_P3: {
      label: 'Penrose P3',
      fields: [
        sideField(4),
        numberField('order', 'Order', 5, 3, 30),
        numberField('asymmetry', 'Rotational asymmetry', 0, 0, 29),
        { ...numberField('seed', 'Tiling seed', 0.1, 0.001, 0.999), step: 0.001 }
      ],
      refusal: (v) => v.asymmetry >= v.order ? 'Rotational asymmetry has to be less than the order.' : null,
      form: (v) => ({ size1: v.side, size2: v.order, rotational: v.asymmetry, variation: v.seed })
    }
  }

  const fieldRefusal = (field, value) => {
    if (field.kind === 'number') {
      const whole = field.step === undefined
      return (whole ? Number.isInteger(value) : Number.isFinite(value)) && value >= field.min && value <= field.max
        ? null
        : `${field.label} is a ${whole ? 'whole ' : ''}number from ${field.min} to ${field.max}.`
    }
    if (field.kind === 'choice') {
      return field.options.some(([option]) => option === value) ? null : `${field.label} is not one of its choices.`
    }
    return typeof value === 'boolean' ? null : `${field.label} is on or off.`
  }

  // A new Puzzle copies the last one's Share fields and answer check; a puzzle of its own starts without them.
  function resetPuzzleFields () {
    for (const key of SHARE_FIELDS) {
      pu.share_info[key] = ''
    }
    pu.answer_check.clear()
  }

  Object.assign(engineParts, {
    GRID_TYPES
  })

  addToEngine('grid', {
    // See GRID_TYPES for a field's shape.
    listGridTypes () {
      return Object.entries(GRID_TYPES).map(([type, { label, fields }]) => ({ type, label, fields: fields.map((field) => ({ ...field })) }))
    },

    // Makes a grid of `type` from `values` (the `key`s of that type's fields; one left out takes the field's value) and opens it as a
    // new Saved puzzles entry, reloading the page on it. Resolves `{ created: false, message }` and leaves the open puzzle for
    // values it refuses, and `{ created: false, unsaved }`, the reason, for an open puzzle with an unsaved change unless `discard`.
    // Calls Penpa+'s `create_newboard`, then reloads on the link that makes.
    async newGrid (type, values = {}, { discard = false } = {}) {
      boardCanvas()
      requireSetterPage('newGrid')
      if (!Object.hasOwn(GRID_TYPES, type)) {
        throw new RangeError(`engine.newGrid: no grid type ${String(type)}`)
      }
      const { fields, refusal, form } = GRID_TYPES[type]
      const unknown = Object.keys(values).filter((key) => !fields.some((field) => field.key === key))
      if (unknown.length > 0) {
        throw new RangeError(`engine.newGrid: ${type} has no field ${unknown.join(', ')}`)
      }
      const given = Object.fromEntries(fields.map((field) => [field.key, Object.hasOwn(values, field.key) ? values[field.key] : field.value]))
      const message = fields.map((field) => fieldRefusal(field, given[field.key])).find((text) => text !== null) ?? refusal(given)
      if (message !== null) {
        return { created: false, message }
      }
      // Saved first, so the puzzle open now is kept as it is when the new one takes the page.
      const unsaved = await SavedPuzzles.unsavedReason(discard)
      if (unsaved !== null) {
        return { created: false, unsaved }
      }
      UserSettings.gridtype = type
      resetPuzzleFields()
      const before = pu
      // A grid made here has Penpa+'s own cell size, which every link of it writes; the reload refits the board to the window.
      withFields(UserSettings, { _displaysize: PENPA_NORMAL_CELL_SIZE }, () => create_newboard(type, form(given)))
      if (pu === before) {
        throw new Error(`engine.newGrid: Penpa+ made no ${type} grid from ${JSON.stringify(given)}`)
      }
      pu.checkall_status()
      return await SavedPuzzles.openAsNew() ? { created: true } : { created: false, message: 'The grid was made, but could not be kept in Saved puzzles.' }
    }
  })
})()
