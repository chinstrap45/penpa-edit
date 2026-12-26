// Repaints only the patches of a large board that changed since it was last drawn (#987, research/large-board-redraw-2026-12.md).
// What was drawn is kept per canvas: each layer of `pu_q`, `pu_a` and their `_col` twins, `frame`, the selection, the cursor and
// the conflict cells, plus a signature of whatever affects the whole picture. A patch is the ordinary draw, clipped, over copies
// of the keyed layers that hold only what is near a patch.
// A layer the square grids' `draw()` starts to read goes on KEYED or LISTS; a shape drawn past one cell goes into `reachOf`.
const PatchRedraw = (function () {
  // A board of at most this many cells is drawn whole.
  const MAX_WHOLE_CELLS = 400
  // More patches than this, more changes than this, or patches over this share of the canvas cost more than a whole draw.
  const MAX_PATCHES = 6
  const MAX_CHANGES = 200
  const MAX_PATCHED_SHARE = 0.5
  // How far, in cells, what is drawn for an entry reaches from its points; the shapes drawn over several cells reach farther.
  const REACH = 1
  const FRAME_SHAPES = { sudokuetc: 3, sudokumore: 3 }

  const SIDES = ['pu_q', 'pu_a']
  // Kept by key, one or two point ids: a copy can leave entries out.
  const KEYED = ['surface', 'number', 'numberS', 'symbol', 'line', 'lineE', 'wall', 'cage', 'deletelineE']
  // Lists, whose colours are matched by position: always drawn whole.
  const LISTS = ['thermo', 'nobulbthermo', 'arrows', 'direction', 'squareframe', 'polygon']

  const drawn = new WeakMap()
  let fontsLoaded = 0
  document.fonts.addEventListener('loadingdone', () => { fontsLoaded++ })

  // Everything that changes the look of more than the entries that changed. `mode` holds the tool and the layer.
  function signature (pu) {
    const corner = (id) => [pu.point[id]?.x, pu.point[id]?.y]
    return JSON.stringify([
      pu.canvas.width, pu.canvas.height, pu.size, pu.theta, pu.reflect, pu.gridtype, pu.nx0, pu.ny0,
      pu.centerlist, corner(pu.centerlist[0]), corner(pu.centerlist[pu.centerlist.length - 1]),
      pu.mode, UserSettings, pu.custom_colors, pu.number_multi_enabled(), pu.selection_fill, fontsLoaded,
      pu.bg_image_data, pu.link_size, pu.bg_image?.width
    ])
  }

  const stamp = (value, colour) =>
    colour === undefined && typeof value !== 'object' ? value : JSON.stringify([value, colour])
  const unstamp = (s) => typeof s === 'string' && s[0] === '[' ? JSON.parse(s)[0] : s

  // Every entry the draw reads, as one value that differs when the entry does, by layer and key.
  function picture (pu) {
    const layers = new Map()
    const add = (name, entries) => layers.set(name, new Map(entries))
    for (const side of SIDES) {
      const main = pu[side]
      const colours = pu[side + '_col']
      for (const layer of KEYED) {
        const keys = new Set([...Object.keys(main[layer]), ...Object.keys(colours[layer] ?? {})])
        add(side + '.' + layer, Array.from(keys, (key) => [key, stamp(main[layer][key], colours[layer]?.[key])]))
      }
      for (const layer of LISTS) {
        add(side + '.' + layer, (main[layer] ?? []).map((value, i) => [String(i), JSON.stringify([value, colours[layer]?.[i]])]))
      }
    }
    add('frame', Object.entries(pu.frame).map(([key, value]) => [key, stamp(value)]))
    // A rectangle of surface being dragged draws the selection's cells as shaded or as removed.
    const rectangle = `${pu.rect_surface_draw}|${pu.surface_remove}|${pu.rect_surface_secondary}`
    add('selection', pu.selection.map((id) => [String(id), rectangle]))
    add('conflict', pu.conflict_cells.map((id) => [String(id), 1]))
    // A cell's values are listed for its whole row and column, and only colour a solver's mark in the cell.
    const marked = new Set([...Object.keys(pu.pu_a.number), ...Object.keys(pu.pu_a.numberS).map((id) => String(pu.point[id]?.index[2]))])
    add('conflictValue', Object.keys(pu.conflict_cell_values).filter((id) => marked.has(id))
      .map((id) => [id, JSON.stringify(pu.conflict_cell_values[id])]))
    add('cursor', [['at', `${pu.cursol},${pu.cursolS}`]])
    add('freeline', [['at', `${pu.freelinecircle_g},${pu.drawing}`]])
    return layers
  }

  // Of a shape entry, `[value, name, ...]`. A `darts` spoke ends `(2 * value - 1) / √2` cells out, whatever digit was typed.
  const reachOf = (entry) => {
    const [value, name] = entry ?? []
    if (name === 'darts' && typeof value === 'number') return Math.max(REACH, Math.ceil(Math.SQRT1_2 * (2 * value - 1)) + 1)
    return FRAME_SHAPES[name] ?? REACH
  }
  const isLongText = (entry) => entry?.[2] === '8'

  // The points an entry is drawn at, and the extra reach it has, from its layer, its key and one of its stamps.
  function placeOf (name, key, s) {
    if (name === 'cursor' || name === 'freeline') return { points: String(s).split(',').map(Number), reach: REACH }
    const layer = name.slice(name.indexOf('.') + 1)
    if (LISTS.includes(layer)) {
      const [value] = JSON.parse(s)
      return { points: Array.isArray(value) ? value.flat().filter((v) => typeof v === 'number') : [], reach: REACH }
    }
    return {
      points: pointsOf(key),
      reach: layer === 'symbol' ? reachOf(unstamp(s)) : REACH
    }
  }

  // The box, in canvas units, of everything drawn for `points`; null with none of them on the board.
  function boxOf (pu, points, reach = REACH) {
    const margin = reach * pu.size
    let box = null
    for (const id of points) {
      const p = pu.point[id]
      if (!p) continue
      box = box
        ? [Math.min(box[0], p.x - margin), Math.min(box[1], p.y - margin), Math.max(box[2], p.x + margin), Math.max(box[3], p.y + margin)]
        : [p.x - margin, p.y - margin, p.x + margin, p.y + margin]
    }
    return box
  }

  const overlaps = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3]

  // The points a layer's key names: one, or a line's two ends. `parseInt` reads the `E` of an entry written over another as its point.
  const pointsOf = (key) => key.split(',').map((part) => parseInt(part, 10))

  const nearAny = (pu, key, boxes) => {
    const box = boxOf(pu, pointsOf(key))
    return box !== null && boxes.some((patch) => overlaps(box, patch))
  }

  // The boxes to repaint, in device pixels and merged where they touch, or null to draw the whole board.
  function patchesOf (pu, before, after, scale) {
    let changes = 0
    const patches = []
    for (const [name, now] of after) {
      const then = before.get(name)
      const keys = new Set([...then.keys(), ...now.keys()])
      for (const key of keys) {
        const [was, is] = [then.get(key), now.get(key)]
        if (was === is) continue
        if (++changes > MAX_CHANGES) return null
        if (name.endsWith('.number') && (isLongText(unstamp(was)) || isLongText(unstamp(is)))) return null
        for (const s of [was, is]) {
          if (s === undefined) continue
          const { points, reach } = placeOf(name, key, s)
          const box = boxOf(pu, points, reach)
          if (!box) continue
          let patch = [
            Math.max(0, Math.floor(box[0] * scale)), Math.max(0, Math.floor(box[1] * scale)),
            Math.min(pu.canvas.width, Math.ceil(box[2] * scale)), Math.min(pu.canvas.height, Math.ceil(box[3] * scale))
          ]
          for (let i = patches.findIndex((p) => overlaps(p, patch)); i !== -1; i = patches.findIndex((p) => overlaps(p, patch))) {
            const [other] = patches.splice(i, 1)
            patch = [Math.min(patch[0], other[0]), Math.min(patch[1], other[1]), Math.max(patch[2], other[2]), Math.max(patch[3], other[3])]
          }
          patches.push(patch)
        }
      }
    }
    const area = patches.reduce((sum, p) => sum + (p[2] - p[0]) * (p[3] - p[1]), 0)
    if (patches.length > MAX_PATCHES || area > MAX_PATCHED_SHARE * pu.canvas.width * pu.canvas.height) return null
    return patches
  }

  // The keyed layers of one side and its colours, holding only the entries whose drawing can show in a patch.
  function nearCopies (pu, side, boxes) {
    const main = { ...pu[side] }
    const colours = { ...pu[side + '_col'] }
    for (const layer of KEYED) {
      const values = pu[side][layer]
      const near = (key) => {
        // A far-reaching shape is kept wherever it is: it shows far from its point, and a `sudokumore` sum also changes how the
        // arrows that start in it are drawn.
        if (layer === 'symbol' && reachOf(values[key]) > REACH) return true
        if (layer === 'number' && isLongText(values[key])) return true
        return nearAny(pu, key, boxes)
      }
      // In the layer's own order, which is the order it is drawn in.
      const copy = (from) => {
        const to = {}
        for (const key in from) if (near(key)) to[key] = from[key]
        return to
      }
      main[layer] = copy(values)
      if (colours[layer]) colours[layer] = copy(pu[side + '_col'][layer])
    }
    return [main, colours]
  }

  function whole (pu, svgcall) {
    pu.flushcanvas(svgcall)
    if (!pu.bg_image_data.foreground) pu.draw_bg_image()
    pu.draw()
    if (pu.bg_image_data.foreground) pu.draw_bg_image()
  }

  function paintPatches (pu, patches, scale) {
    const boxes = patches.map((patch) => patch.map((v) => v / scale))
    const real = { pu_q: pu.pu_q, pu_q_col: pu.pu_q_col, pu_a: pu.pu_a, pu_a_col: pu.pu_a_col, frame: pu.frame }
    try {
      for (const side of SIDES) {
        const [main, colours] = nearCopies(pu, side, boxes)
        pu[side] = main
        pu[side + '_col'] = colours
      }
      pu.frame = Object.fromEntries(Object.entries(real.frame).filter(([key]) => nearAny(pu, key, boxes)))
      // Each patch is clipped on its own: one clip of many pieces changes the edge smoothing on far more pixels.
      for (const [left, top, right, bottom] of patches) {
        const transform = pu.ctx.getTransform()
        pu.ctx.save()
        pu.ctx.setTransform(1, 0, 0, 1, 0, 0)
        pu.ctx.beginPath()
        pu.ctx.rect(left, top, right - left, bottom - top)
        pu.ctx.clip()
        pu.ctx.setTransform(transform)
        try {
          whole(pu, false)
        } finally {
          pu.ctx.restore()
        }
      }
    } finally {
      Object.assign(pu, real)
    }
  }

  // Brings the canvas up to date and says how: 'whole', 'patch' or 'none'.
  function paint (pu, svgcall) {
    // A saved SVG draws with another context, which leaves the canvas as it was.
    if (svgcall || pu.ctx !== pu.canvas.getContext('2d')) {
      whole(pu, svgcall)
      return 'whole'
    }
    const last = drawn.get(pu.canvas)
    // Kept again only once the draw is through, so one that throws is followed by a whole one.
    drawn.delete(pu.canvas)
    // The other grids' draws have not been compared patch by patch.
    if (pu.whole_draws_only || !(pu instanceof Puzzle_square) || pu.centerlist.length <= MAX_WHOLE_CELLS) {
      whole(pu, false)
      return 'whole'
    }
    const now = { pu, signature: signature(pu), image: pu.bg_image, imageCanvas: pu.bg_image_canvas, picture: picture(pu) }
    const scale = pu.ctx.getTransform().a
    const same = last && ['pu', 'signature', 'image', 'imageCanvas'].every((part) => last[part] === now[part])
    const patches = same ? patchesOf(pu, last.picture, now.picture, scale) : null
    if (!patches) whole(pu, false)
    else if (patches.length) paintPatches(pu, patches, scale)
    drawn.set(pu.canvas, now)
    if (!patches) return 'whole'
    return patches.length ? 'patch' : 'none'
  }

  // For a canvas whose pixels no longer hold what was last drawn.
  function forget (canvas) {
    drawn.delete(canvas)
  }

  return { MAX_WHOLE_CELLS, reachOf, paint, forget }
})()
window.PatchRedraw = PatchRedraw
