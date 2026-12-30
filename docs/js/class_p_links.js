// The engine's links: writing them and what an older one needs: methods of Puzzle, added by `addToPuzzle` (class_p.js).
/* eslint-disable camelcase, eqeqeq, no-redeclare, no-var */
/* global addToPuzzle, CELL_SIZE_MAX, HEADER_TEXT, PEN_STYLES */
// List of substitutions to make in the puzzle JSON data structure to compress/decompress
// it. Strings like "grid" get substituted with a string like zG (no quotes). The
// first entry is to escape every 'z' character in the puzzle data structure, so that
// e.g. a puzzle with zG written in a cell doesn't have that text replaced with "grid",
// which completely breaks the decompression by adding quotes and making the JSON invalid.
// Instead zG gets replaced by zZG when compressing, so any text entered into a puzzle
// can't spuriously trigger one of the other substitutions.
COMPRESS_SUB = [
  ['z', 'zZ'],
  ['"qa"', 'z9'],
  ['"pu_q"', 'zQ'],
  ['"pu_a"', 'zA'],
  ['"grid"', 'zG'],
  ['"edit_mode"', 'zM'],
  ['"surface"', 'zS'],
  ['"line"', 'zL'],
  ['"lineE"', 'zE'],
  ['"wall"', 'zW'],
  ['"cage"', 'zC'],
  ['"number"', 'zN'],
  ['"symbol"', 'zY'],
  ['"special"', 'zP'],
  ['"board"', 'zB'],
  ['"command_redo"', 'zR'],
  ['"command_undo"', 'zU'],
  ['"command_replay"', 'z8'],
  ['"numberS"', 'z1'],
  ['"freeline"', 'zF'],
  ['"freelineE"', 'z2'],
  ['"thermo"', 'zT'],
  ['"arrows"', 'z3'],
  ['"direction"', 'zD'],
  ['"squareframe"', 'z0'],
  ['"polygon"', 'z5'],
  ['"deletelineE"', 'z4'],
  ['"killercages"', 'z6'],
  ['"nobulbthermo"', 'z7'],
  ['"__a"', 'z_'],
  ['null', 'zO']
]

addToPuzzle(class {
  // Make various backwards compatibility patches to puzzle data after loading a puzzle in case
  // it uses outdated formats etc.
  load_compat_fixes () {
    for (const mode of ['pu_q', 'pu_a']) {
      // Add multicolor data
      if (this.mode[mode].multicolor === undefined) { this.mode[mode].multicolor = ['', 1] }
    }

    for (const mode of ['pu_q', 'pu_q_col', 'pu_a', 'pu_a_col']) {
      // Put freeline with the regular array since they are now using the same one
      if (this[mode].freeline !== undefined) {
        if (this[mode].freeline.constructor.length !== 0) {
          for (var line in this[mode].freeline) {
            const split = this.split_line('line', line)
            for (var subline of split) {
              if (this[mode].line[subline] === undefined) {
                this[mode].line[subline] = this[mode].freeline[line]
              }
            }
          }
          this[mode].freeline = {}
        }
      }

      if (this[mode].freelineE !== undefined) {
        if (this[mode].freelineE.constructor.length !== 0) {
          for (var line in this[mode].freelineE) {
            const split = this.split_line('lineE', line)
            for (var subline of split) {
              if (this[mode].lineE[subline] === undefined) {
                this[mode].lineE[subline] = this[mode].freelineE[line]
              }
            }
          }
          this[mode].freelineE = {}
        }
      }
    }

    this.redraw() // We updated the line and lineE arrays, so we need to display them again. Otherwise it starts blank
  }

  /// ////SAVE/////////

  __export_text_shared (multisolution, drawEdges = this.draw_edges) {
    // caneff: the size the puzzle came with, never a fitted one
    const size = Math.min(this.writes_drawn_size ? this.size : this.link_size, CELL_SIZE_MAX)
    // Scaled through the cell count, `canvasx / this.size`: Penpa+ reads the canvas size with parseInt, and scaling by
    // `size / this.size` can land a hair under a whole number (629.99... for 1225 px at 175 px a cell).
    const canvasx = this.canvasx / this.size * size
    const canvasy = this.canvasy / this.size * size
    let text = ''
    text = this.gridtype + ',' + this.nx.toString() + ',' + this.ny.toString() + ',' + size.toString() + ',' +
            this.theta.toString() + ',' + this.reflect.toString() + ',' + canvasx + ',' + canvasy + ',' + this.center_n + ',' + this.center_n0 + ',' +
            this.sudoku[0].toString() + ',' + this.sudoku[1].toString() + ',' + this.sudoku[2].toString() + ',' + this.sudoku[3].toString()

    // Puzzle title
    const titleinfo = this.share_info.title
    text += ',' + 'Title: ' + HEADER_TEXT.line.encode(titleinfo)

    // Puzzle author
    const authorinfo = this.share_info.author
    text += ',' + 'Author: ' + HEADER_TEXT.line.encode(authorinfo)

    // Puzzle Source
    text += ',' + HEADER_TEXT.line.encode(this.share_info.source) // caneff: a comma shifts the header, so Source is escaped too

    // Puzzle Rules
    const ruleinfo = this.share_info.rules
    text += ',' + HEADER_TEXT.rules.encode(ruleinfo)

    // Border button status
    const border_status = drawEdges ? 'ON' : 'OFF'
    text += ',' + border_status

    // Multi Solution status, it will be true only when generating solution checking
    text += ',' + multisolution

    // Background image
    text += ',' + encrypt_data(JSON.stringify(this.bg_image_data_at_size(size)))

    return text + '\n'
  }

  __export_list_tab_shared () {
    const list = []
    if (this.centerlist.length > 0) {
      list.push(this.centerlist[0])
      for (let i = 1; i < this.centerlist.length; i++) {
        list.push(this.centerlist[i] - this.centerlist[i - 1])
      }
    }
    let text = JSON.stringify(list) + '\n'

    // Copy the tab selector modes
    text += JSON.stringify(this.tab_set) + '\n'

    return text
  }

  // caneff: Penpa+'s site knows no pen tool, and a drag there throws with a tool it does not know, so what is written for it to
  // open names Line x with the pen's line style (#1277).
  __mode_for_link () {
    const named = (layer) => {
      const { combi } = this.mode[layer]
      return PEN_STYLES[combi[0]] ? { ...this.mode[layer], combi: ['linex', ...combi.slice(1)] } : this.mode[layer]
    }
    return { ...this.mode, pu_q: named('pu_q'), pu_a: named('pu_a') }
  }

  __export_version_shared (options = {}) {
    let text = ''

    text += JSON.stringify(options.comp ? 'comp' : 'x') + '\n'

    // Version
    text += JSON.stringify(this.version) + '\n'

    // Save submode/style/combi settings
    text += JSON.stringify(this.__mode_for_link()) + '\n'

    // Don't save theme setting in solving as solver might want his own theme, but having this placeholder to match the size with other url modes
    text += JSON.stringify('x') + '\n'

    // Custom Colors
    text += (this.custom_colors_on) ? '1\n' : '0\n'

    return text
  }

  __get_answer_settings (type) {
    type = type || '' // blank or "_or"

    // save answer check settings
    return Object.fromEntries(this.answer_check_boxes(type === '_or').map(id => [id, this.answer_check.has(id)]))
  }

  __export_solcheck_shared () {
    return JSON.stringify(this.__get_answer_settings()) + '\n'
  }

  __export_checker_shared () {
    let text = JSON.stringify(this.__get_answer_settings('_or')) + '\n'

    // Save genre tags
    text += JSON.stringify(this.user_tags)

    return text
  }

  maketext_baseurl () {
    // Replace a local page's address with the canonical github url, so links are still valid externally
    if (location.href.startsWith('http://localhost') || location.href.startsWith('file://')) {
      return 'https://chinstrap45.github.io/penpa-edit/'
    }
    return this.own_baseurl()
  }

  // caneff: this page's own address, without the link's data: what its address bar can take
  own_baseurl () {
    if (location.hash) {
      // This is to account for old links and new links together
      return location.href.split('#')[0]
    } else {
      return location.href.split('?')[0]
    }
  }

  __layer_without (layer, stacks) {
    const kept = stacks.map(name => this[layer][name].__a)
    stacks.forEach(name => { this[layer][name].__a = [] })
    const line = JSON.stringify(this[layer])
    stacks.forEach((name, i) => { this[layer][name].__a = kept[i] })
    return line
  }

  // caneff: the one writer of a link's puzzle data; each line is at the position load() reads it from.
  // `answer` is null for a solve link, else the stacks left out of the answer layers. `timer` is the solver's elapsed time,
  // whose line stands in for one of the dummies. A null `message` is written as false.
  __write_link ({ multi = false, answer = null, timer = null, comp = false, message = null, drawEdges = this.draw_edges }) {
    let text = this.__export_text_shared(multi, drawEdges)

    text += JSON.stringify(this.space) + '\n'
    const mode = this.__mode_for_link()
    if (answer) {
      text += JSON.stringify(mode) + '\n'
    } else {
      const edit_mode = mode.pu_a.edit_mode
      text += [mode.grid, edit_mode, mode.pu_a[edit_mode]].map(part => JSON.stringify(part)).join('~') + '\n'
    }

    // No need to save replay information in the link
    text += this.__layer_without('pu_q', Puzzle.HISTORY) + '\n'
    text += (answer ? this.__layer_without('pu_a', answer) : '') + '\n'

    text += this.__export_list_tab_shared()

    if (timer !== null) {
      text += timer + '\n'
    }
    text += this.__export_solcheck_shared()
    if (timer === null) {
      text += JSON.stringify('x') + '\n' // dummy to compensate the time saver
    }
    text += this.__export_version_shared({ comp })

    text += this.__layer_without('pu_q_col', Puzzle.HISTORY) + '\n'
    text += (answer ? this.__layer_without('pu_a_col', answer) : 'x') + '\n'

    text += this.__export_checker_shared()

    // Custom Answer Message
    text += '\n' + (message === null ? false : HEADER_TEXT.rules.encode(message))

    for (let i = 0; i < COMPRESS_SUB.length; i++) {
      text = text.split(COMPRESS_SUB[i][0]).join(COMPRESS_SUB[i][1])
    }

    return encrypt_data(text)
  }

  maketext () {
    const ba = this.__write_link({
      answer: [...Puzzle.HISTORY, 'command_replay'],
      message: this.mmode === 'solve' ? null : this.share_info.message
    })
    const url = this.maketext_baseurl()

    return url + '#m=edit&p=' + ba
  }

  maketext_duplicate () {
    const solving = this.mmode === 'solve'
    // Retain undo in solve mode
    const answer = solving ? ['command_redo'] : [...Puzzle.HISTORY, 'command_replay']
    const ba = this.__write_link({
      // if solution check exists, then read multisolution variable or else set to false
      multi: this.solution ? this.multisolution : false,
      answer,
      timer: solving ? sw_timer.getTimeValues().toString(['days', 'hours', 'minutes', 'seconds', 'secondTenths']) : null,
      comp: this.comp,
      message: this.share_info.message,
      drawEdges: this.link_draw_edges ?? this.draw_edges
    })
    const url = this.maketext_baseurl()

    let solution_clone
    // if solution exist then copy the solution as well
    if (this.solution) {
      if (this.multisolution) {
        solution_clone = JSON.stringify(this.solution)
      } else {
        solution_clone = this.solution
      }
      const ba_s = encrypt_data(solution_clone)
      return url + '#m=edit&p=' + ba + '&a=' + ba_s
    } else {
      return url + '#m=edit&p=' + ba
    }
  }

  maketext_solve (type = 'none') {
    // if solution check exists, then read multisolution variable or else set to false
    let multi = false
    if (type === 'answercheck') {
      this.checkall_status() // this will update the multisolution status
      multi = this.multisolution
    }

    const ba = this.__write_link({ multi, message: type === 'answercheck' ? this.share_info.message : null })
    const url = this.maketext_baseurl()

    return url + '#m=solve&p=' + ba
  }

  maketext_compsolve () {
    const ba = this.__write_link({ comp: true })
    const url = this.maketext_baseurl()

    return url + '#m=solve&p=' + ba
  }

  maketext_solve_solution () {
    const text_head = this.maketext_solve('answercheck')
    const text = JSON.stringify(this.make_solution())

    const ba = encrypt_data(text)
    return text_head + '&a=' + ba
  }

  maketext_replay () {
    const text_head = pu.maketext_solve()

    // encrypt the data
    let replay
    const replay_arr = [...pu.pu_a.command_replay.__a]
    try {
      replay = encrypt_data(JSON.stringify(replay_arr.reverse()))
    } catch (err) {
      replay = 'penpaerror'
    }
    if (replay == null || replay == '') {
      replay = 'penpaerror-replayisblank'
    }

    // puzzle info
    const puzzle_info = encrypt_data(JSON.stringify({
      sname: this.share_info.solver,
      stime: sw_timer.getTimeValues().toString(['days', 'hours', 'minutes', 'seconds', 'secondTenths'])
    }))

    return text_head + '&q=' + puzzle_info + '&r=' + replay
  }

  version_lt (major, minor, revision) {
    if (this.version[0] < major) return true
    if (this.version[0] > major) return false
    if (this.version[1] < minor) return true
    if (this.version[1] > minor) return false
    return this.version[2] < revision
  }

  version_ge (major, minor, revision) {
    return !this.version_lt(major, minor, revision)
  }

  version_gt (major, minor, revision) {
    if (this.version[0] > major) return true
    if (this.version[0] < major) return false
    if (this.version[1] > minor) return true
    if (this.version[1] < minor) return false
    return this.version[2] > revision
  }
})
