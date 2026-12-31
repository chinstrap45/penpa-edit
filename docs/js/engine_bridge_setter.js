// The Bridge's topic file for the Setter page's calls: the layer, Share fields, transforms, the background image and the answer check.
/* global engineParts */
(function () {
  'use strict'

  const { engine, addToEngine, SHARE_FIELDS, boardCanvas, requireSetterPage, inViewport, unionOf, pointBox, cellOrPointBox } = engineParts

  const LAYER_QA = { problem: 'pu_q', solution: 'pu_a' }

  // The symbol layers of the answer check but `square`, in the order `getDrawnLayers` lists them.
  const SYMBOL_LAYERS = ['circle', 'tri', 'arrow', 'math', 'battleship', 'tent', 'star', 'akari', 'mine']

  // A toggle's value is its key in `pu.bg_image_data`.
  // px are board units at `pu.link_size`: `draw_bg_image` scales them by `pu.size / pu.link_size`.
  const BACKGROUND_NUMBERS = {
    x: { label: 'From the left', unit: 'px', min: -Infinity, max: Infinity, blank: false },
    y: { label: 'From the top', unit: 'px', min: -Infinity, max: Infinity, blank: false },
    width: { label: 'Width', unit: 'px', min: 1, max: Infinity, blank: true },
    height: { label: 'Height', unit: 'px', min: 1, max: Infinity, blank: true },
    opacity: { label: 'Opacity', unit: '%', min: 0, max: 100, blank: false },
    threshold: { label: 'White above', min: 0, max: 255, blank: false }
  }
  const BACKGROUND_TOGGLES = { foreground: 'foreground', maskWhite: 'mask_white' }
  // What Penpa+'s dialog shows before an image is set: its boxes' own values, with both checkboxes clear.
  const NO_BACKGROUND = { url: '', x: 0, y: 0, width: null, height: null, opacity: 100, threshold: 240, foreground: false, maskWhite: false }
  const HOW_TO_COPY_ADDRESS = "On the host's page, right-click the picture and choose Copy image address, or use the host's direct link (it ends in .jpg, .png and so on)."
  const IMAGE_NOT_LOADED = `The image could not be loaded. The address is often a web page and not the picture itself. ${HOW_TO_COPY_ADDRESS} If it is the picture's own address, the site that holds the image must also let other pages use it.`
  const IMAGE_ADDRESS_IS_PAGE = `The image could not be loaded: that address is the host's web page, not the picture. ${HOW_TO_COPY_ADDRESS}`
  // A viewer page of a common image host: its picture lives on the host's `i.` address, which is not matched here.
  const IMAGE_VIEWER_HOSTS = /^(ibb\.co|imgur\.com|postimg\.cc)$/i
  const IMAGE_EXTENSION = /\.(jpe?g|png|gif|webp|avif|bmp|svg)$/i

  function imageNotLoadedMessage (url) {
    let address
    try {
      address = new URL(url)
    } catch (err) {
      return IMAGE_NOT_LOADED
    }
    const isViewerPage = IMAGE_VIEWER_HOSTS.test(address.hostname.replace(/^www\./i, '')) && !IMAGE_EXTENSION.test(address.pathname)
    return isViewerPage ? IMAGE_ADDRESS_IS_PAGE : IMAGE_NOT_LOADED
  }

  function backgroundRefusal (values) {
    for (const [key, { label, min, max, blank }] of Object.entries(BACKGROUND_NUMBERS)) {
      const value = values[key]
      if (!(blank && value === null) && !(Number.isInteger(value) && value >= min && value <= max)) {
        const range = Number.isFinite(max) ? ` from ${min} to ${max}` : Number.isFinite(min) ? ` of ${min} or more` : ''
        return `${label} is a whole number${range}${blank ? ', or blank' : ''}.`
      }
    }
    return null
  }

  const isImageReady = (image) => Boolean(image?.complete && image.naturalWidth > 0)

  // Penpa+'s transforms: `run` does one (a turn refits the board to the
  // window after it). The two that only move and fit the board have no `inverse` and are not undone.
  const TRANSFORMS = {
    rotateLeft: { label: 'Rotate left', inverse: 'rotateRight', run: () => { pu.rotate_left(); pu.rotate_size() } },
    rotateRight: { label: 'Rotate right', inverse: 'rotateLeft', run: () => { pu.rotate_right(); pu.rotate_size() } },
    flipHorizontal: { label: 'Flip left and right', inverse: 'flipHorizontal', run: () => pu.rotate_LR() },
    flipVertical: { label: 'Flip top and bottom', inverse: 'flipVertical', run: () => pu.rotate_UD() },
    center: { label: 'Move board to the middle', run: () => pu.rotate_center() },
    reset: { label: 'Reset the board\'s place and size', run: () => pu.rotate_reset() }
  }
  // How far the point rows and columns would have to move to put `center` in the canvas's middle, in pixels.
  const isOffMiddle = (center, width, height) =>
    Math.abs(pu.point[center].x - (width * 0.5 + 0.5)) > 0.01 || Math.abs(pu.point[center].y - (height * 0.5 + 0.5)) > 0.01
  // Whether each placing transform would change anything, asked as Penpa+'s `rotate_center` and `rotate_reset` decide it.
  const WOULD_MOVE = {
    center () {
      const { center_n: kept, width, height } = pu
      pu.search_center_pixel()
      const moves = isOffMiddle(pu.center_n, pu.canvasx, pu.canvasy)
      Object.assign(pu, { center_n: kept, width, height })
      return moves
    },
    reset: () => pu.width_c !== pu.width0 || pu.height_c !== pu.height0 || pu.center_n !== pu.center_n0 ||
      pu.canvasx !== pu.width0 * pu.displaysize || pu.canvasy !== pu.height0 * pu.displaysize ||
      isOffMiddle(pu.center_n0, pu.canvasx, pu.canvasy)
  }

  // The turns and flips made on this page and not yet undone, newest last. They are not in Penpa+'s undo, which never records them.
  const transformsDone = []

  // Saved puzzles hears only the changes PuzzleCalls reports as edits (saved_puzzles.js), and a turn or a flip is none, so it is told to keep the puzzle.
  function turnOrFlip (action) {
    boardCanvas()
    TRANSFORMS[action].run()
    SavedPuzzles.keep()
  }

  Object.assign(engineParts, {
    imageNotLoadedMessage
  })

  addToEngine('setter', {
    // The layer drawings land in and undo undoes: 'problem' (`pu.pu_q`, the givens) or 'solution' (`pu.pu_a`). Always 'solution' on
    // the solve page, as Penpa+'s solve mode sets.
    getLayer () {
      boardCanvas()
      return pu.mode.qa === 'pu_q' ? 'problem' : 'solution'
    },

    // Calls Penpa+'s `pu.mode_qa` and colours the board's frame as its F2 and F3 keys do.
    setLayer (layer) {
      boardCanvas()
      requireSetterPage('setLayer')
      if (!Object.hasOwn(LAYER_QA, layer)) {
        throw new RangeError(`engine.setLayer: the layer is 'problem' or 'solution', got ${String(layer)}`)
      }
      pu.mode_qa(LAYER_QA[layer])
      // The board's border shows the layer.
      pu.obj.style.borderColor = layer === 'problem' ? Color.BLACK_LIGHT : Color.GREEN_LIGHT
    },

    // The Setter page's Share fields, as values: `genres` are tags from `listGenres()`, and `message` is what a solver who finishes is told.
    getShareInfo () {
      boardCanvas()
      requireSetterPage('getShareInfo')
      return { ...engine.getInfo(), source: pu.share_info.source, genres: [...pu.user_tags], message: pu.share_info.message }
    },

    // Writes the fields `values` names (the keys of `getShareInfo()`'s result), leaving the others, and keeps the puzzle in Saved puzzles.
    // Writes the genre through Penpa+'s `set_genre_tags`.
    setShareInfo (values) {
      boardCanvas()
      requireSetterPage('setShareInfo')
      for (const [key, value] of Object.entries(values)) {
        if (key === 'genres') {
          set_genre_tags(value)
        } else if (SHARE_FIELDS.includes(key)) {
          pu.share_info[key] = value
        } else {
          throw new RangeError(`engine.setShareInfo: unknown field ${key}`)
        }
      }
      publish_share_text()
      return SavedPuzzles.keep()
    },

    // The Setter page's Transform actions, each `{ action, label, turns }` in Penpa+'s order; `turns` is whether it turns or flips the grid.
    listTransforms () {
      return Object.entries(TRANSFORMS).map(([action, { label, inverse }]) => ({ action, label, turns: inverse !== undefined }))
    },

    // Whether `transform(action)` would change anything: always for a turn or a flip.
    canTransform (action) {
      requireSetterPage('canTransform')
      boardCanvas()
      return WOULD_MOVE[action]?.() ?? true
    },

    // The Setter page's Transform: does `action` (a name `listTransforms` gives) as Penpa+'s Transform dialog's button does.
    // Calls Penpa+'s `rotate_*` on `pu`, which turn the drawn points and the `theta` and `reflect` its links write.
    transform (action) {
      requireSetterPage('transform')
      if (!Object.hasOwn(TRANSFORMS, action)) {
        throw new RangeError(`engine.transform: no action ${String(action)}; the actions are ${Object.keys(TRANSFORMS).join(', ')}`)
      }
      if (TRANSFORMS[action].inverse === undefined) {
        boardCanvas()
        TRANSFORMS[action].run()
        return
      }
      turnOrFlip(action)
      transformsDone.push(action)
    },

    // Puts back the last turn or flip `transform` made on this page and not yet undone. Returns whether there was one.
    // Calls Penpa+'s `rotate_*` on `pu`, as `transform` does.
    undoTransform () {
      requireSetterPage('undoTransform')
      if (transformsDone.length === 0) {
        return false
      }
      turnOrFlip(TRANSFORMS[transformsDone.pop()].inverse)
      return true
    },

    // The numbers of `getBackground()`'s result, each `{ key, label, unit, blank }`; a blank one may be null. One with no unit of its own gives its range.
    listBackgroundNumbers () {
      return Object.entries(BACKGROUND_NUMBERS).map(([key, { label, unit, min, max, blank }]) => ({ key, label, unit: unit ?? `${min} to ${max}`, blank }))
    },

    // The background image: `url` is '' with none set, `width` and `height` null for the image's own. Positions and sizes are in the
    // cell size the image was set or its link written at, which the board scales to its own. `maskWhite` clears each pixel above `threshold`.
    // Reads `pu.bg_image_data`, which Penpa+'s links write.
    getBackground () {
      boardCanvas()
      requireSetterPage('getBackground')
      const data = pu.bg_image_data
      if (!data.url) {
        return { ...NO_BACKGROUND }
      }
      return {
        url: data.url,
        ...Object.fromEntries(Object.keys(BACKGROUND_NUMBERS).map((key) => [key, data[key] ?? NO_BACKGROUND[key]])),
        ...Object.fromEntries(Object.entries(BACKGROUND_TOGGLES).map(([key, penpa]) => [key, Boolean(data[penpa])]))
      }
    },

    // Sets the keys of `getBackground()`'s result that `values` names; `url` '' takes the image away. Resolves `{ shown: true }` once
    // the board is drawn with it, or `{ shown: false, message }`: a refused number changes nothing, and an image that does not load
    // leaves its address in the puzzle, as Penpa+ keeps it.
    async setBackground (values) {
      boardCanvas()
      requireSetterPage('setBackground')
      const unknown = Object.keys(values).filter((key) => !Object.hasOwn(NO_BACKGROUND, key))
      if (unknown.length > 0) {
        throw new RangeError(`engine.setBackground: unknown field ${unknown.join(', ')}`)
      }
      const wanted = { ...engine.getBackground(), ...values }
      const message = backgroundRefusal(wanted)
      if (message !== null) {
        return { shown: false, message }
      }
      const sameImage = wanted.url === pu.bg_image_data.url && isImageReady(pu.bg_image)
      if (!sameImage) {
        // Penpa+ reads the image's pixels on every change and throws on one with none, so an image not loaded is let go first.
        if (pu.bg_image) {
          pu.bg_image.onload = null
          pu.bg_image = null
        }
        pu.bg_image_canvas = null
      }
      pu.update_bg_image_attrs({
        ...Object.fromEntries(Object.keys(BACKGROUND_NUMBERS).map((key) => [key, wanted[key] ?? ''])),
        ...Object.fromEntries(Object.entries(BACKGROUND_TOGGLES).map(([key, penpa]) => [penpa, wanted[key]]))
      })
      if (sameImage) {
        await SavedPuzzles.keep()
        return { shown: true }
      }
      pu.update_bg_image_url(wanted.url)
      // Takes the old image off the board while the new one loads.
      pu.redraw()
      const image = pu.bg_image
      const loaded = new Promise((resolve) => {
        image.addEventListener('load', () => resolve(true))
        image.addEventListener('error', () => resolve(false))
      })
      await SavedPuzzles.keep()
      return wanted.url === '' || await loaded ? { shown: true } : { shown: false, message: imageNotLoadedMessage(wanted.url) }
    },

    // Whether the Solution layer is drawn while the Problem layer is the one shown, which is Penpa+'s Visibility. A reload starts with it on.
    getSolutionShown () {
      boardCanvas()
      requireSetterPage('getSolutionShown')
      return UserSettings.show_solution
    },

    setSolutionShown (shown) {
      boardCanvas()
      requireSetterPage('setSolutionShown')
      if (typeof shown !== 'boolean') {
        throw new TypeError(`engine.setSolutionShown: true or false, got ${String(shown)}`)
      }
      UserSettings.show_solution = shown
    },

    // The genre tags a puzzle can carry, as `{ group, tags }` in Penpa+'s order.
    listGenres () {
      return penpa_tags.options_groups.map((group) => ({ group, tags: [...penpa_tags.options[group]] }))
    },

    // What the ticked answer-check boxes compare (`loopedge`, `number`, ...). Several answers' boxes count only where no One answer box
    // is ticked, as in the check itself, and a box that leaves givens out compares its layer too. None with no box ticked, where a check compares every layer and so names no one.
    getCheckedLayers () {
      boardCanvas()
      const oneAnswer = pu.answer_check_ticked(false)
      const kinds = (oneAnswer.length ? oneAnswer : pu.answer_check_ticked(true)).map(Puzzle.answer_box_kind)
      return [...new Set(kinds.map((kind) => ({ ignoreborder: 'loopedge', ignoreloopline: 'loopline' })[kind] ?? kind))]
    },

    // `ticked` is the id of each ticked box, as Penpa+'s answer check table names them (`sol_*` for One answer, `sol_or_*` for Several
    // answers); `several` is whether the check reads as Several answers, as Penpa+ decides it: no One answer box ticked and one
    // Several box ticked. Nothing ticked is no answer check. `bordersIgnored` is whether the puzzle's version is one whose One
    // answer check of plain edge styles leaves out border and given edges with `sol_ignoreborder` unticked too.
    getAnswerCheck () {
      boardCanvas()
      requireSetterPage('getAnswerCheck')
      pu.checkall_status()
      return {
        several: pu.multisolution,
        ticked: Puzzle.ANSWER_CHECK_BOXES.filter((id) => pu.answer_check.has(id)),
        bordersIgnored: pu.ignores_borders_unasked()
      }
    },

    setAnswerCheck ({ ticked }) {
      boardCanvas()
      requireSetterPage('setAnswerCheck')
      const unknown = ticked.filter((id) => !Puzzle.ANSWER_CHECK_BOXES.includes(id))
      if (unknown.length > 0) {
        throw new RangeError(`engine.setAnswerCheck: no such answer check box: ${unknown.join(', ')}`)
      }
      pu.answer_check = new Set(ticked)
      pu.checkall_status()
      return SavedPuzzles.keep()
    },

    // The Solution layer's marks the answer check skips, one box each in viewport px: a cell's, or the one round the ends of a
    // line or edge (flat for a straight one) or round a point.
    // A mark's key names its points in `pu.point`, one or two ids, with `E` after one written over an edge.
    getUncheckedMarks () {
      boardCanvas()
      requireSetterPage('getUncheckedMarks')
      return pu.unchecked_marks().map(([, key]) => {
        const ids = key.split(',').map((id) => parseInt(id, 10))
        // Two ids are the ends of a line, whose outline is round the line and not the cells it joins.
        return inViewport(unionOf(ids.map(ids.length === 2 ? pointBox : cellOrPointBox)))
      })
    },

    // The layers drawn on the Solution layer that an answer check can compare, as keys, in the order of `drawn` below.
    // Reads `pu.pu_a`, its symbols as `make_solution` collects them.
    getDrawnLayers () {
      boardCanvas()
      requireSetterPage('getDrawnLayers')
      const answer = pu.pu_a
      const filled = (entries) => Object.keys(entries ?? {}).length > 0
      const hasSymbol = (layer) => pu.get_symbol_solution((box) => box === layer, (id) => id).length > 0
      const drawn = {
        surface: filled(answer.surface),
        number: filled(answer.number),
        line: filled(answer.line),
        edge: filled(answer.lineE),
        wall: filled(answer.wall),
        square: pu.get_square_solution().length > 0,
        ...Object.fromEntries(SYMBOL_LAYERS.map((layer) => [layer, hasSymbol(layer)]))
      }
      return Object.keys(drawn).filter((layer) => drawn[layer])
    }
  })
})()
