// PROTOTYPE, throwaway (branch prototype/undo-flash-tool-preview). Never merge to master.
// Question: what should (2) the undo/redo flash and (4) the tool preview under the cursor look like on solve.html?
// Variants switch from the floating bar at the bottom; the choice is kept in localStorage, so the puzzle link is untouched.
// Reaches into Penpa+ globals (pu, Puzzle) directly, which the real UI may not do.
(function () {
  'use strict'

  const STORE = 'prototype-polish'
  // Round 2 (Chris: round 1 too much; preview dropped): three quiet flashes.
  const FLASH = {
    A: 'Hairline: a thin grey outline round what changed, gone in under half a second',
    B: 'Whisper: the selection band\'s faint ink over what changed',
    C: 'Labels: nothing on the board; the changed rows\' and columns\' labels blink (Board coordinates on)',
    off: 'Off'
  }
  const PREVIEW = {
    A: 'Dot: a ring on the point a click snaps to',
    B: 'Stroke: the segment a drag that way would draw',
    C: 'Target: the cell, edge or corner a click acts on',
    off: 'Off'
  }
  const state = Object.assign({ flash: 'A' }, JSON.parse(localStorage.getItem(STORE) || '{}'))
  if (!FLASH[state.flash]) state.flash = 'A'
  state.preview = 'off'
  const save = () => localStorage.setItem(STORE, JSON.stringify(state))

  const SVG_NS = 'http://www.w3.org/2000/svg'
  const svgEl = (name, attrs) => {
    const node = document.createElementNS(SVG_NS, name)
    Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v))
    return node
  }

  const style = document.createElement('style')
  style.textContent = `
    .proto-layer { position: fixed; inset: 0; width: 100vw; height: 100vh; pointer-events: none; z-index: 50; }
    @keyframes proto-fade { from { opacity: 1 } to { opacity: 0 } }
    .proto-flash { animation: proto-fade var(--proto-ms, 700ms) ease-out forwards; }
    .proto-bar { position: fixed; left: 12px; bottom: 12px; z-index: 1000;
      background: #111; color: #fff; font: 12px/1.3 system-ui, sans-serif; border-radius: 999px;
      box-shadow: 0 4px 16px rgba(0,0,0,.35); padding: 8px 10px; display: flex; flex-direction: column; gap: 6px; border-radius: 12px; }
    .proto-bar .proto-row { display: flex; gap: 6px; align-items: center; }
    .proto-bar button { background: #333; color: #fff; border: 0; border-radius: 999px; width: 22px; height: 22px; cursor: pointer; }
    .proto-bar button:hover { background: #555; }
    .proto-bar .proto-label { width: 190px; text-align: center; white-space: nowrap; }
    .proto-bar b { color: #ffcf5c; }
  `
  document.head.append(style)

  const layer = svgEl('svg', { class: 'proto-layer', 'aria-hidden': 'true' })
  const clip = svgEl('clipPath', { id: 'proto-clip' })
  const clipRect = svgEl('rect', {})
  clip.append(clipRect)
  const defs = svgEl('defs', {})
  defs.append(clip)
  const flashGroup = svgEl('g', { 'clip-path': 'url(#proto-clip)' })
  const previewGroup = svgEl('g', { 'clip-path': 'url(#proto-clip)' })
  layer.append(defs, flashGroup, previewGroup)

  // ---- Geometry: Penpa+ points are in the canvas's CSS px.
  const canvas = () => document.getElementById('canvas')
  function origin () {
    const c = canvas()
    const rect = c.getBoundingClientRect()
    const host = c.closest('.ui-card-board') || c.parentElement
    const box = host.getBoundingClientRect()
    clipRect.setAttribute('x', box.left)
    clipRect.setAttribute('y', box.top)
    clipRect.setAttribute('width', box.width)
    clipRect.setAttribute('height', box.height)
    return rect
  }
  const at = (id, o) => ({ x: o.left + pu.point[id].x, y: o.top + pu.point[id].y })
  const exists = (id) => pu.point[id] !== undefined

  // The shape a point stands for: a cell is the polygon of its corners, an edge the segment between its two ends, a
  // corner (or anything else) a dot.
  function shapeOf (id, o) {
    const p = pu.point[id]
    const ring = (p.surround || []).filter(exists).map((s) => at(s, o))
    if (p.type === 0 && ring.length >= 3) {
      return { kind: 'poly', pts: ring }
    }
    if (ring.length === 2 && p.type !== 0) {
      return { kind: 'seg', pts: ring }
    }
    const ends = edgeEnds(id)
    if (ends) {
      return { kind: 'seg', pts: ends.map((e) => at(e, o)) }
    }
    return { kind: 'dot', pts: [at(id, o)] }
  }

  // An edge point's two ends: the two corner points (type 1) half a cell from it, or null when it is not an edge.
  const endsCache = new Map()
  function edgeEnds (id) {
    if (endsCache.has(id)) return endsCache.get(id)
    const p = pu.point[id]
    let ends = null
    if (p.type === 2 || p.type === 3) {
      const near = []
      pu.point.forEach((q, i) => {
        if (q && q.type === 1 && Math.abs(Math.hypot(q.x - p.x, q.y - p.y) - pu.size / 2) < 1.5) near.push(i)
      })
      ends = near.length === 2 ? near : null
    }
    endsCache.set(id, ends)
    return ends
  }

  function draw (group, shape, colour, opts = {}) {
    const width = opts.width ?? Math.max(3, pu.size * 0.12)
    let node
    if (shape.kind === 'poly') {
      node = svgEl('polygon', { points: shape.pts.map((p) => `${p.x},${p.y}`).join(' '), fill: colour, stroke: opts.stroke ?? 'none', 'stroke-width': 2 })
    } else if (shape.kind === 'seg') {
      const [a, b] = shape.pts
      node = svgEl('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: colour, 'stroke-width': width, 'stroke-linecap': 'round' })
    } else {
      const [a] = shape.pts
      node = svgEl('circle', { cx: a.x, cy: a.y, r: opts.r ?? Math.max(4, pu.size * 0.14), fill: opts.hollow ? 'none' : colour, stroke: colour, 'stroke-width': opts.hollow ? 2.5 : 0 })
    }
    if (opts.dash) {
      node.setAttribute('stroke-dasharray', opts.dash)
    }
    group.append(node)
    return node
  }

  // ---- (2) Undo/redo flash: diff the solver's layers around Penpa+'s own undo and redo.
  const SKIP_LAYERS = new Set(['command_undo', 'command_redo', 'command_replay'])
  function snapshot () {
    const out = {}
    for (const book of [pu.pu_a, pu.pu_a_col]) {
      if (!book) continue
      for (const [layerName, value] of Object.entries(book)) {
        if (SKIP_LAYERS.has(layerName) || value === null || typeof value !== 'object') continue
        out[(book === pu.pu_a ? '' : 'col:') + layerName] = JSON.stringify(value)
      }
    }
    return out
  }

  // Every changed entry as { ids, added, removed }: `ids` the points its key or value names.
  function diff (before, after) {
    const changes = []
    for (const name of new Set([...Object.keys(before), ...Object.keys(after)])) {
      if (before[name] === after[name]) continue
      const a = JSON.parse(before[name] || '{}')
      const b = JSON.parse(after[name] || '{}')
      for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
        const va = JSON.stringify(a[key])
        const vb = JSON.stringify(b[key])
        if (va === vb) continue
        let ids = String(key).split(',').map(Number).filter((n) => Number.isInteger(n) && exists(n))
        const value = b[key] ?? a[key]
        if (Array.isArray(value) && value.every((n) => Number.isInteger(n) && exists(n)) && value.length > 1) {
          ids = value
        }
        if (ids.length) changes.push({ ids, added: a[key] === undefined, removed: b[key] === undefined })
      }
    }
    return changes
  }

  function changeShape (ids, o) {
    if (ids.length === 2) {
      return { kind: 'seg', pts: ids.map((id) => at(id, o)) }
    }
    if (ids.length > 2) {
      return { kind: 'poly', pts: ids.map((id) => at(id, o)) }
    }
    return shapeOf(ids[0], o)
  }

  function flash (changes) {
    if (state.flash === 'off' || !changes.length) return
    const o = origin()
    const group = svgEl('g', { class: 'proto-flash' })
    const ink = document.body.classList.contains('ui-dark') ? '255, 255, 255' : '17, 24, 39'
    if (state.flash === 'A') {
      group.style.setProperty('--proto-ms', '450ms')
      changes.forEach(({ ids }) => {
        const shape = changeShape(ids, o)
        if (shape.kind === 'poly') {
          draw(group, shape, 'none', { stroke: `rgba(${ink}, .4)` }).setAttribute('stroke-width', 1.5)
        } else {
          draw(group, shape, `rgba(${ink}, .3)`, { width: 2, r: pu.size * 0.25, hollow: true })
        }
      })
    } else if (state.flash === 'B') {
      group.style.setProperty('--proto-ms', '500ms')
      changes.forEach(({ ids }) => draw(group, changeShape(ids, o), `rgba(${ink}, .08)`, { width: Math.max(6, pu.size * 0.3), r: pu.size * 0.35 }))
    } else if (state.flash === 'C') {
      flashLabels(changes, o)
      lastFlash = changes
      return
    }
    flashGroup.append(group)
    group.addEventListener('animationend', () => group.remove())
    lastFlash = changes
  }
  let lastFlash = []

  // Blinks the coordinate labels whose column or row holds a changed point (the middle of a changed line or edge).
  function flashLabels (changes, o) {
    const spots = changes.map(({ ids }) => {
      const pts = ids.map((id) => at(id, o))
      return { x: pts.reduce((a, p) => a + p.x, 0) / pts.length, y: pts.reduce((a, p) => a + p.y, 0) / pts.length }
    })
    const half = pu.size / 2
    // The board redraws its labels a frame after a change, so the blink goes on the new ones.
    requestAnimationFrame(() => requestAnimationFrame(() => blinkLabels(spots, half)))
  }

  function blinkLabels (spots, half) {
    const ink = document.body.classList.contains('ui-dark') ? '255, 255, 255' : '17, 24, 39'
    const group = svgEl('g', { class: 'proto-flash' })
    group.style.setProperty('--proto-ms', '600ms')
    for (const node of document.querySelectorAll('.ui-grid-coordinate')) {
      const r = node.getBoundingClientRect()
      const isColumn = node.dataset.axis === 'column'
      const along = isColumn ? r.left + r.width / 2 : r.top + r.height / 2
      if (!spots.some((p) => Math.abs((isColumn ? p.x : p.y) - along) < half)) continue
      const w = isColumn ? half * 2 : Math.max(r.width + 10, half * 1.2)
      const h = isColumn ? Math.max(r.height + 8, half * 1.2) : half * 2
      const cx = r.left + r.width / 2
      const cy = r.top + r.height / 2
      group.append(svgEl('rect', { x: cx - w / 2, y: cy - h / 2, width: w, height: h, rx: 4, fill: `rgba(${ink}, .14)` }))
    }
    if (!group.childNodes.length) return
    layer.append(group)
    group.addEventListener('animationend', () => group.remove())
  }


  function wrap (name) {
    const original = Puzzle.prototype[name]
    Puzzle.prototype[name] = function (...args) {
      if (this !== window.pu || this.mode.qa !== 'pu_a') {
        return original.apply(this, args)
      }
      const before = snapshot()
      const result = original.apply(this, args)
      try {
        flash(diff(before, snapshot()))
      } catch (e) {
        console.warn('prototype flash', e)
      }
      return result
    }
  }
  wrap('undo')
  wrap('redo')

  // ---- (4) Tool preview: the point Penpa+'s coord_point would snap a press to (nearest point of a type in pu.type).
  let mouse = null
  let buttonsDown = false

  function snapped (x, y) {
    let best = -1
    let min = Infinity
    for (let i = 0; i < pu.point.length; i++) {
      const p = pu.point[i]
      if (p && pu.type.indexOf(p.type) !== -1) {
        const d = (x - p.x) ** 2 + (y - p.y) ** 2
        if (d < min) {
          min = d
          best = i
        }
      }
    }
    return best
  }

  // The same-type point next to `id` that lies most in the direction (dx, dy): where a drag that way would go.
  function neighbourToward (id, dx, dy) {
    const p = pu.point[id]
    const len = Math.hypot(dx, dy)
    if (len < 1) return -1
    let best = -1
    let bestScore = 0.5
    for (let i = 0; i < pu.point.length; i++) {
      const q = pu.point[i]
      if (!q || q.type !== p.type || i === id) continue
      const ex = q.x - p.x
      const ey = q.y - p.y
      const dist = Math.hypot(ex, ey)
      if (dist > pu.size * 1.05 || dist < 1) continue
      const score = (ex * dx + ey * dy) / (dist * len)
      if (score > bestScore) {
        bestScore = score
        best = i
      }
    }
    return best
  }

  // Shows only for tools whose presses land on more than cells: lines, edges, walls, marks on edges and corners.
  const pointsBeyondCells = () => pu.type.some((t) => t !== 0)

  function renderPreview () {
    previewGroup.replaceChildren()
    if (state.preview === 'off' || !mouse || buttonsDown || typeof pu === 'undefined' || !pointsBeyondCells()) return
    const o = origin()
    const x = mouse.x - o.left
    const y = mouse.y - o.top
    if (x < 0 || y < 0 || x > o.width || y > o.height) return
    const id = snapped(x, y)
    if (id < 0 || (window.engine?.isPointCropped?.(id))) return
    const ink = 'rgba(40, 110, 220, 0.75)'
    if (state.preview === 'A') {
      draw(previewGroup, { kind: 'dot', pts: [at(id, o)] }, ink, { hollow: true, r: Math.max(5, pu.size * 0.16) })
    } else if (state.preview === 'B') {
      const p = pu.point[id]
      if (p.type === 0 || p.type === 1) {
        const next = neighbourToward(id, x - p.x, y - p.y)
        draw(previewGroup, { kind: 'dot', pts: [at(id, o)] }, ink, { r: Math.max(3, pu.size * 0.07) })
        if (next >= 0) {
          draw(previewGroup, { kind: 'seg', pts: [at(id, o), at(next, o)] }, 'rgba(40, 110, 220, 0.45)', { width: Math.max(3, pu.size * 0.1), dash: '6 5' })
        }
      } else {
        // An edge point: a press there marks the edge (Line's ×, Edge's toggle); show a small ×.
        const c = at(id, o)
        const r = pu.size * 0.12
        previewGroup.append(svgEl('path', { d: `M${c.x - r},${c.y - r}L${c.x + r},${c.y + r}M${c.x + r},${c.y - r}L${c.x - r},${c.y + r}`, stroke: ink, 'stroke-width': 2.5, 'stroke-linecap': 'round' }))
      }
    } else if (state.preview === 'C') {
      const s = shapeOf(id, o)
      draw(previewGroup, s, s.kind === 'poly' ? 'rgba(40, 110, 220, 0.14)' : 'rgba(40, 110, 220, 0.55)', { width: Math.max(4, pu.size * 0.14), r: Math.max(5, pu.size * 0.16) })
    }
  }

  let queued = false
  function queuePreview () {
    if (queued) return
    queued = true
    requestAnimationFrame(() => {
      queued = false
      renderPreview()
    })
  }
  document.addEventListener('pointermove', (e) => {
    mouse = { x: e.clientX, y: e.clientY }
    buttonsDown = e.buttons !== 0
    queuePreview()
  }, true)
  document.addEventListener('pointerdown', () => { buttonsDown = true; queuePreview() }, true)
  document.addEventListener('pointerup', () => { buttonsDown = false; queuePreview() }, true)
  document.addEventListener('pointerleave', () => { mouse = null; queuePreview() })
  window.addEventListener('blur', () => { mouse = null; queuePreview() })
  document.addEventListener('wheel', queuePreview, { passive: true, capture: true })
  window.addEventListener('resize', queuePreview)

  // ---- The switcher bar.
  function row (key, table, title) {
    const keys = Object.keys(table)
    const label = document.createElement('span')
    label.className = 'proto-label'
    const show = () => {
      const [name] = table[state[key]].split(':')
      label.innerHTML = `<b>${title} ${state[key]}</b> · ${name}`
      label.title = table[state[key]]
    }
    const step = (delta) => {
      state[key] = keys[(keys.indexOf(state[key]) + delta + keys.length) % keys.length]
      save()
      show()
      queuePreview()
      if (key === 'flash' && lastFlash.length) flash(lastFlash)
    }
    const prev = document.createElement('button')
    prev.textContent = '‹'
    prev.title = `Previous ${title} variant`
    prev.dataset.proto = `${key}-prev`
    prev.addEventListener('click', () => { step(-1); prev.blur() })
    const next = document.createElement('button')
    next.textContent = '›'
    next.title = `Next ${title} variant`
    next.dataset.proto = `${key}-next`
    next.addEventListener('click', () => { step(1); next.blur() })
    show()
    const node = document.createElement('div')
    node.className = 'proto-row'
    node.append(prev, label, next)
    return node
  }

  function mountBar () {
    const bar = document.createElement('div')
    bar.className = 'proto-bar'
    bar.dataset.proto = 'bar'
    bar.append(row('flash', FLASH, 'Undo flash'))
    // Keep clicks on the bar away from Penpa+'s and the desk's handlers.
    for (const type of ['pointerdown', 'mousedown']) bar.addEventListener(type, (e) => e.stopPropagation())
    document.body.append(layer, bar)
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountBar)
  } else {
    mountBar()
  }
})()
