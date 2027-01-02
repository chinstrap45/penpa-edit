// The engine's undo history and erasing: methods of Puzzle, added by `addToPuzzle` (class_p.js).
/* eslint-disable camelcase, eqeqeq, no-redeclare, no-var */
/* global addToPuzzle, LIST_FEATURES, penpa_modes_map */
// caneff: the dictionary features that hold marks. `deletelineE` is apart: both layers keep it in `pu_q` (#1083).
const MARK_FEATURES = ['surface', 'number', 'numberS', 'symbol', 'line', 'lineE', 'wall', 'cage']

// caneff: a point's id is recorded as a number, an edge's "a,b" as the string, as the tools record them
const mark_key = (key) => (key.includes(',') ? key : Number(key))

addToPuzzle(class {
  undo (replay = false) {
    this.pen_heed_undo()
    this.stepHistory('undo', replay)
  }

  redo (replay = false) {
    this.stepHistory('redo', replay)
  }

  // Takes one step off the layer's undo or redo stack and puts its inverse on the other. The entries of one group are one step.
  // The undo stack holds a value as JSON text, the redo stack the value itself.
  stepHistory (direction, replay) {
    this.end_gesture({ for_history: true })
    const undoing = direction === 'undo'
    const qa = this.mode.qa
    const stacks = this[qa]
    const stacks_col = this[qa + '_col']
    const from = undoing ? 'command_undo' : 'command_redo'
    let group
    do {
      const a = stacks[from].pop() /* a[0]:list_name,a[1]:point_number,a[2]:value, a[4]: groupindex (optional) */
      const a_col = stacks_col[from].pop()
      if (group && !(a && a[4] == group)) { // the group is done
        if (a) stacks[from].push(a)
        if (a_col) stacks_col[from].push(a_col)
        break
      }
      group = a && a[4]
      if (a) this.stepEntry(undoing, a, a_col, replay)
    } while (group)
    this.redraw()
  }

  stepEntry (undoing, a, a_col, replay) {
    const qa = this.mode.qa
    const answer = qa !== 'pu_q'
    const [arr, num] = a
    const store = (answer && arr === 'deletelineE') ? 'pu_q' : qa // where the data lives; the history stays the layer's own
    const col = store + '_col'
    const stacks = this[qa]
    const stacks_col = this[qa + '_col']
    const to = undoing ? 'command_redo' : 'command_undo'
    const tail = a[4] === undefined ? [] : a.slice(4, a[5] === undefined ? 5 : 6) // counter and timestamp
    const push = (value, value_col) => {
      stacks[to].push([arr, num, value, store, ...tail])
      if (a_col) stacks_col[to].push([a_col[0], a_col[1], value_col, col, ...tail.slice(0, 1)])
    }
    // What the replay stack gets: the entry that was taken off, with the value it put on the board.
    const done = [...a]
    const done_col = a_col && [...a_col]

    if (num === -1 && LIST_FEATURES.includes(arr)) {
      if (undoing) {
        if (this[store][arr].length > 0) {
          push(this[store][arr].pop(), a_col && this[col][a_col[0]].pop())
        }
      } else {
        push(null, null)
        this[store][arr].push(a[2])
        if (a_col) this[col][a_col[0]].push(a_col[2])
      }
    } else if (arr === 'move') { // a[1]:point_from by feature, a[2]:point_to
      for (const i in num) {
        if (num[i] != a[2]) {
          // caneff: a replay holds an undone move as the move itself, so in a replay the item goes to the end it is not at (#1062)
          const back = replay ? this[store][i][num[i]] === undefined : undoing
          this.moveValue(this[store][i], ...(back ? [a[2], num[i]] : [num[i], a[2]]))
          if (a_col) {
            this.moveValue(this[col][i], ...(back ? [a_col[2], a_col[1][i]] : [a_col[1][i], a_col[2]]))
          }
        }
      }
      push(a[2], a_col && a_col[2])
    } else {
      const value = this[store][arr][num]
      const value_col = value && a_col ? this[col][a_col[0]][a_col[1]] : null
      if (!value) {
        push(null, null)
      } else if (undoing) {
        push(value, value_col)
      } else {
        push(JSON.stringify(value), a_col && JSON.stringify(value_col))
      }
      if (a[2]) {
        this[store][arr][num] = undoing ? JSON.parse(a[2]) : a[2]
        if (undoing) done[2] = JSON.parse(a[2])
        if (a_col) {
          if (!undoing) {
            this[col][a_col[0]][a_col[1]] = a_col[2]
          } else if (a_col[2]) {
            this[col][a_col[0]][a_col[1]] = JSON.parse(a_col[2])
            done_col[2] = JSON.parse(a_col[2])
          } else {
            this[col][a_col[0]][a_col[1]] = null
          }
        }
      } else {
        delete this[store][arr][num]
        if (a_col) delete this[col][a_col[0]][a_col[1]]
      }
    }

    if (answer && !replay) {
      done[5] = this.replayTimestamp()
      stacks.command_replay.push(done)
      if (a_col) {
        done_col[5] = done[5]
        stacks_col.command_replay.push(done_col)
      }
    }
  }

  moveValue (values, from, to) {
    values[to] = values[from]
    delete values[from]
  }

  // Milliseconds into the solve, for live replay; null past the replay's cutoff.
  replayTimestamp () {
    const timestamp = parseInt(sw_timer.getTotalTimeValues().toString(['secondTenths'])) * 100
    return timestamp > this.replaycutoff ? null : timestamp
  }

  // One edit: its undo entry, the change with its colour, and its replay entry. `group` is the undo step it joins, 0 for a step
  // of its own.
  editEntry (arr, num, group, change) {
    this.record(arr, num, group)
    change()
    this.record_replay(arr, num, group)
  }

  // A history entry `['name', point, value, store, ...]` with its points moved by `translate_fn`, for a resized board.
  translateEntry (a, translate_fn) {
    if (a.length < 4) return a
    // caneff: every value is replaced, never changed in place, since entries share it with each other and the board (#1065)
    if (a[0] === 'move') {
      // ['move', {number: 25}, 39, ...]
      a[1] = Object.fromEntries(Object.entries(a[1]).map(([feature, k]) => [feature, translate_fn(k)]))
      a[2] = translate_fn(a[2])
    } else if (LIST_FEATURES.includes(a[0])) {
      // ['arrows', -1, [216, ... ], ...] or ['thermo', 0, '[216, ...]', ...]; a colour is left alone
      const cells = (v) => Array.isArray(v) ? v.map((k) => translate_fn(k)) : v
      a[2] = typeof a[2] === 'string' && a[2].startsWith('[') ? JSON.stringify(cells(JSON.parse(a[2]))) : cells(a[2])
    } else if (typeof a[1] === 'string') {
      // ['line', '25,39', ... ]
      a[1] = a[1].split(',').map(translate_fn).join(',')
    } else {
      a[1] = translate_fn(a[1])
    }
    return a
  }

  record (arr, num, groupcounter = 0) {
    const pu_mode = this.mode.qa
    const answer = pu_mode !== 'pu_q'
    const stacks = this[pu_mode]
    const stacks_col = this[pu_mode + '_col']
    const group = (answer || groupcounter !== 0) ? [groupcounter] : []
    const timestamp = answer ? [null] : []
    const push = (a1, a2, a2_col, store, group_of_entry = group) => {
      stacks.command_undo.push([arr, a1, a2, store, ...group_of_entry, ...timestamp])
      stacks_col.command_undo.push([arr, a1, a2_col, store + '_col', ...group_of_entry])
    }
    if (num === -1 && LIST_FEATURES.includes(arr)) {
      // killer cages always have groupcounter passed
      push(num, null, null, pu_mode, (answer || arr === 'killercages') ? [groupcounter] : [])
    } else if (arr === 'move') {
      push(num[0], num[1], num[1], pu_mode) // num[0]:start_point num[1]:to_point
    } else {
      const store = (answer && arr === 'deletelineE') ? 'pu_q' : pu_mode // caneff: deletelineE lives in pu_q
      const value = this[store][arr][num]
      if (value) {
        const json = JSON.stringify(value) // Array is also recorded in JSON
        const color_json = (store === pu_mode && penpa_modes[this.gridtype].customcolor.includes(penpa_modes_map[arr])) ? JSON.stringify(this[store + '_col'][arr][num]) : json
        push(num, json, color_json, store)
      } else {
        push(num, null, null, store)
      }
    }
    if (this.pressed) this.joinPress(stacks.command_undo, stacks_col.command_undo)
    stacks.command_redo = new Stack()
    stacks_col.command_redo = new Stack()
  }

  // caneff: the undo entries of one press, drag and release share a group, so they are one undo step (#1067). A press's only
  // entry is left as it was, and the replay entries keep their own groups, so a replay shows a drag cell by cell.
  joinPress (...stacks) {
    const press = this.pressed
    press.entries.push(stacks.map((stack) => ({ stack, entry: stack.__a.at(-1) })))
    if (press.entries.length === 1) return
    press.group ??= ++this.undoredo_counter // here, not at a hover: replay entries carry the counter's ids
    // The second entry joins the first with it; after that the older ones are in the group.
    for (const held of press.entries.length === 2 ? press.entries.flat() : press.entries.at(-1)) {
      if (held.entry[4] === press.group) continue
      // caneff: a new entry, never a change in place, since a save tells a changed entry by identity (#978)
      const at = held.stack.__a.lastIndexOf(held.entry)
      held.entry = Object.assign([...held.entry], { 4: press.group })
      if (at !== -1) held.stack.__a[at] = held.entry
    }
  }

  // Whether the next Undo in the layer in use takes back the last press.
  press_is_newest_step () {
    const newest = this.press?.entries.at(-1)?.[0].entry
    return newest !== undefined && newest === this.layer.command_undo.__a.at(-1)
  }

  record_replay (arr, num, groupcounter = 0) {
    if (this.mode.qa === 'pu_a') {
      const timestamp = this.replayTimestamp()
      if (num === -1 && LIST_FEATURES.includes(arr)) {
        this.pu_a.command_replay.push([arr, num, null, this.mode.qa, groupcounter, timestamp])
        this.pu_a_col.command_replay.push([arr, num, null, this.mode.qa + '_col', groupcounter])
      } else if (arr === 'move') {
        this.pu_a.command_replay.push([arr, num[0], num[1], this.mode.qa, groupcounter, timestamp]) // num[0]:start_point num[1]:to_point
        this.pu_a_col.command_replay.push([arr, num[0], num[1], this.mode.qa + '_col', groupcounter]) // num[0]:start_point num[1]:to_point
      } else if (arr === 'deletelineE') {
        if (this.pu_q[arr][num]) {
          this.pu_a.command_replay.push([arr, num, JSON.stringify(this.pu_q[arr][num]), 'pu_q', groupcounter, timestamp]) // Array is also recorded in JSON
          this.pu_a_col.command_replay.push([arr, num, JSON.stringify(this.pu_q[arr][num]), 'pu_q_col', groupcounter]) // Array is also recorded in JSON
        } else {
          this.pu_a.command_replay.push([arr, num, null, 'pu_q', groupcounter, timestamp])
          this.pu_a_col.command_replay.push([arr, num, null, 'pu_q_col', groupcounter])
        }
      } else {
        if (this.pu_a[arr][num]) {
          this.pu_a.command_replay.push([arr, num, structuredClone(this.pu_a[arr][num]), this.mode.qa, groupcounter, timestamp]) // Array is also recorded in JSON
          if (penpa_modes[this.gridtype].customcolor.includes(penpa_modes_map[arr])) {
            this.pu_a_col.command_replay.push([arr, num, structuredClone(this.pu_a_col[arr][num]), this.mode.qa + '_col', groupcounter]) // Array is also recorded in JSON
          } else {
            this.pu_a_col.command_replay.push([arr, num, structuredClone(this.pu_a[arr][num]), this.mode.qa + '_col', groupcounter]) // Array is also recorded in JSON
          }
        } else {
          this.pu_a.command_replay.push([arr, num, null, this.mode.qa, groupcounter, timestamp])
          this.pu_a_col.command_replay.push([arr, num, null, this.mode.qa + '_col', groupcounter])
        }
      }
    }
  }

  set_value (prop, key, value, color_value = undefined) {
    this.editEntry(prop, key, this.undoredo_counter, () => {
      this[this.mode.qa][prop][key] = value
      // Set or delete the color value if given
      if (color_value === null) { delete this[this.mode.qa + '_col'][prop][key] } else if (color_value !== undefined) { this[this.mode.qa + '_col'][prop][key] = color_value }
    })
  }

  remove_value (prop, key, remove_color = false) {
    this.editEntry(prop, key, this.undoredo_counter, () => {
      delete this[this.mode.qa][prop][key]
      if (remove_color) { delete this[this.mode.qa + '_col'][prop][key] }
    })
  }

  set_surface (key, value, cc) {
    // Handle arrays of values for multicolor, treating empty arrays as a removal and
    // single element arrays into a single number for compatibility with the old single-color system
    if (Array.isArray(value)) {
      if (value.length === 1) {
        cc = (cc && cc[0] !== undefined) ? cc[0] : null
        this.set_value('surface', key, value[0], cc)
      } else if (value.length === 0) { this.remove_surface(key) } else {
        // Save space by removing custom color arrays with no entries
        if (cc && cc.every(x => x === null || x === undefined)) { cc = null }
        this.set_value('surface', key, value, cc)
      }
    } else { this.set_value('surface', key, value, cc) }
  }

  remove_surface (key) {
    this.remove_value('surface', key, true)
  }

  // caneff: erasing (#1083). A mark is `[feature, key]`: a dictionary feature's key, or a list feature's index. `givenErasures`
  // are the grid lines the link came with erased, which the Solution layer keeps the solver's own erasures among.
  layer_marks (givenErasures = null) {
    return [...[...MARK_FEATURES, ...LIST_FEATURES].flatMap((feature) => this.feature_marks(feature)), ...this.erased_edge_marks(givenErasures)]
  }

  // caneff: the marks the tool in use draws; none for Composite, Box and Move
  mode_marks (givenErasures = null) {
    const qa = this.mode.qa
    const mode = this.mode[qa].edit_mode
    const sub = this.mode[qa][mode][0]
    switch (mode) {
      case 'surface':
      case 'multicolor':
        return this.feature_marks('surface')
      case 'line':
      case 'lineE':
        if (mode === 'lineE' && sub === '5') return this.erased_edge_marks(givenErasures)
        // 98 is a helper x, which is erased apart from the lines
        return this.feature_marks(mode, (value) => (value === 98) === (sub === '4'))
      case 'wall':
      case 'symbol':
        return this.feature_marks(mode)
      case 'number':
        return this.feature_marks(sub === '3' || sub === '9' ? 'numberS' : 'number')
      case 'sudoku':
        if (sub === '3') return this.feature_marks('number', (value) => value[2] === '5' || value[2] === '6')
        return this.feature_marks(sub === '2' ? 'numberS' : 'number')
      case 'cage':
        return [...this.feature_marks('cage'), ...this.feature_marks('killercages')]
      case 'special':
        return this.feature_marks(sub)
      default:
        return []
    }
  }

  feature_marks (feature, keep = () => true) {
    const values = this[this.mode.qa][feature] ?? {}
    const list = LIST_FEATURES.includes(feature)
    return Object.keys(values)
      .filter((key) => (!list || values[key]?.length > 0) && keep(values[key]))
      .map((key) => [feature, mark_key(key)])
  }

  erased_edge_marks (givenErasures) {
    const erased = Object.keys(this.pu_q.deletelineE)
    if (this.mode.qa === 'pu_q') return erased.map((key) => ['deletelineE', mark_key(key)])
    if (!givenErasures) return []
    return erased.filter((key) => !givenErasures.includes(key)).map((key) => ['deletelineE', mark_key(key)])
  }

  // caneff: gives item `index` of a list feature the value `value`, as one undo step
  set_list_item (feature, index, value) {
    this.end_gesture()
    this.editEntry(feature, index, ++this.undoredo_counter, () => {
      this[this.mode.qa][feature][index] = value
    })
    this.redraw()
  }

  // caneff: one undo step. An erased list item stays as an empty one, as a click leaves a thermometer, so no index moves.
  erase_marks (marks) {
    this.end_gesture()
    // Ending a drag may have taken back the list item it was starting.
    marks = marks.filter(([feature, key]) => !LIST_FEATURES.includes(feature) || this[this.mode.qa][feature][key])
    if (marks.length === 0) return false
    const group = ++this.undoredo_counter
    for (const [feature, key] of marks) {
      const layer = feature === 'deletelineE' ? 'pu_q' : this.mode.qa
      this.editEntry(feature, key, group, () => {
        if (LIST_FEATURES.includes(feature)) this[layer][feature][key] = []
        else delete this[layer][feature][key]
        delete this[layer + '_col'][feature]?.[key]
      })
    }
    this.redraw()
    return true
  }
})
