// The editor's map: one box per step of the story, one row with a dot for each way out of it, and the lines between them.
// Drag the background to move around, the wheel to zoom, a box to move it, a way out to connect it.
// It only draws and reports: every change to the campaign is made by the callbacks.
import { h, btn, img } from './editor-dom.js'

export const BOX_W = 250
const HEAD = 70, ROW = 30, FOOT = 8
const GAP_X = 96, GAP_Y = 46
const PER_ROW = 5, BAND_GAP = 120   // a long story wraps into rows of columns, read like text
export const ZOOM_MIN = 0.15, ZOOM_MAX = 1.6
export const TYPE_LABEL = { fight: 'Fight', scene: 'Choice scene', room: 'Room', puzzle: 'Puzzle', branch: 'Auto branch', end: 'Ending' }
const SVG = 'http://www.w3.org/2000/svg'
export const boxHeight = outs => HEAD + (outs.length ? outs.length * ROW + FOOT : 6)

// ---------- tidy up ----------
// Columns by distance from the start, loops ignored; a long single chain wraps into rows so it stays readable.
export function layout(nodes, start, outsOf) {
  const ids = Object.keys(nodes)
  const next = id => outsOf(nodes[id]).map(o => o.out?.to).filter(to => to && to !== id && Object.hasOwn(nodes, to))
  const back = new Set(), state = {}, order = []
  const visit = first => {
    const stack = [[first, next(first), 0]]
    state[first] = 1
    while (stack.length) {
      const top = stack[stack.length - 1], [id, list, i] = top
      if (i >= list.length) { state[id] = 2; order.push(id); stack.pop(); continue }
      top[2]++
      const to = list[i]
      if (state[to] === 1) back.add(id + '>' + to)
      else if (!state[to]) { state[to] = 1; stack.push([to, next(to), 0]) }
    }
  }
  if (Object.hasOwn(nodes, start)) visit(start)
  const reached = order.length
  for (const id of ids) if (!state[id]) visit(id)
  const topo = [...order.slice(0, reached).reverse(), ...order.slice(reached).reverse()]
  const depth = {}
  for (const id of topo) {
    depth[id] ||= 0
    for (const to of next(id)) if (!back.has(id + '>' + to)) depth[to] = Math.max(depth[to] || 0, depth[id] + 1)
  }
  const cols = []
  for (const id of topo) (cols[depth[id]] ||= []).push(id)
  const filled = cols.filter(Boolean)
  const pos = {}
  const height = id => boxHeight(outsOf(nodes[id]))
  // order within a column: next to the boxes that lead there
  const rank = {}
  filled.forEach((col, c) => {
    if (c) {
      const want = {}
      col.forEach((id, i) => {
        const from = []
        for (const p of filled[c - 1]) outsOf(nodes[p]).forEach((o, k) => { if (o.out?.to === id) from.push(rank[p] + k / 20) })
        want[id] = from.length ? from.reduce((a, b) => a + b, 0) / from.length : i + 0.5
      })
      col.sort((a, b) => want[a] - want[b])
    }
    col.forEach((id, i) => { rank[id] = i })
  })
  const colH = col => col.reduce((n, id) => n + height(id) + GAP_Y, -GAP_Y)
  const per = filled.length > PER_ROW + 1 ? PER_ROW : filled.length || 1
  let top = 0
  for (let at = 0; at < filled.length; at += per) {
    const row = filled.slice(at, at + per)
    const tallest = Math.max(...row.map(colH))
    row.forEach((col, c) => {
      let y = top + (tallest - colH(col)) / 2
      for (const id of col) { pos[id] = { x: c * (BOX_W + GAP_X), y: Math.round(y / 10) * 10 }; y += height(id) + GAP_Y }
    })
    top += tallest + BAND_GAP
  }
  return pos
}

// ---------- the view ----------
// opts: model() -> { nodes, start, selected, marks: {id: 'error'|'warn'} }, outs(node), describe(id) -> {title, sub, pic, face, flags},
//       outText(node, o) -> {text, kind}, onSelect(id|null), onMoved(id, x, y), onConnect(id, key, to), onUnlink(id, key),
//       onNew(type, {x, y}, from|null), onOutMenu(id, key, point)
export function createMap(parent, opts) {
  const el = h('div', 'ce-map', parent)
  el.tabIndex = 0; el.setAttribute('aria-label', 'Story map. Drag to move around, use the wheel to zoom.')
  const world = h('div', 'ce-world', el)
  const svg = document.createElementNS(SVG, 'svg'); svg.classList.add('ce-lines-svg'); world.append(svg)
  const boxes = h('div', 'ce-boxes', world)
  const tip = h('div', 'ce-tip', el); tip.hidden = true
  const empty = h('div', 'ce-empty', el, 'No boxes yet. Use the + buttons above, or double-click here.'); empty.hidden = true
  const view = { x: 40, y: 40, z: 1 }
  let nodes = {}, start = '', edges = [], drag = null, menu = null, moveTimer = 0
  const boxOf = new Map()
  const listen = new AbortController(), signal = listen.signal

  function apply() {
    world.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.z})`
    el.style.backgroundPosition = `${view.x}px ${view.y}px`
    el.style.backgroundSize = `${40 * view.z}px ${40 * view.z}px`
    el.classList.toggle('far', view.z < 0.62)
    el.style.setProperty('--far', String(Math.min(2.4, Math.max(1, 0.72 / view.z))))
    opts.onView?.(view)
  }
  const toWorld = (cx, cy) => { const r = el.getBoundingClientRect(); return { x: (cx - r.left - view.x) / view.z, y: (cy - r.top - view.y) / view.z } }
  function zoomTo(z, cx, cy) {
    const r = el.getBoundingClientRect()
    if (cx === undefined) { cx = r.left + r.width / 2; cy = r.top + r.height / 2 }
    const at = toWorld(cx, cy)
    view.z = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z))
    view.x = cx - r.left - at.x * view.z; view.y = cy - r.top - at.y * view.z
    closeMenu(); apply()
  }
  function fit({ min = ZOOM_MIN, focus } = {}) {
    const list = Object.values(nodes)
    const w = el.clientWidth, hgt = el.clientHeight - (el.clientHeight > 400 ? 70 : 0)   // the key and zoom buttons sit along the bottom
    if (!list.length || !w) { view.x = 40; view.y = 40; view.z = 1; return apply() }
    const x0 = Math.min(...list.map(n => n.x)), y0 = Math.min(...list.map(n => n.y))
    const x1 = Math.max(...list.map(n => n.x + BOX_W)), y1 = Math.max(...list.map(n => n.y + boxHeight(opts.outs(n))))
    const pad = 50
    const z = Math.max(min, Math.min(1, (w - pad * 2) / (x1 - x0), (hgt - pad * 2) / (y1 - y0)))
    view.z = z
    view.x = (w - (x1 - x0) * z) / 2 - x0 * z; view.y = (hgt - (y1 - y0) * z) / 2 - y0 * z
    // too big to show whole at a readable size: show the beginning
    if ((x1 - x0) * z > w - 20) { const f = nodes[focus] || list[0]; view.x = Math.max(pad - x0 * z, Math.min(pad - f.x * z, pad - x0 * z)) }
    if ((y1 - y0) * z > hgt - 20) { const f = nodes[focus] || list[0]; view.y = hgt / 3 - f.y * z }
    apply()
  }
  function show(id, { zoom } = {}) {
    const n = nodes[id]
    if (!n || !el.clientWidth) return
    if (zoom) view.z = zoom
    const hgt = boxHeight(opts.outs(n))
    view.x = el.clientWidth / 2 - (n.x + BOX_W / 2) * view.z
    view.y = el.clientHeight / 2 - (n.y + hgt / 2) * view.z
    apply()
    const box = boxOf.get(id)
    if (box) { box.classList.remove('flash'); void box.offsetWidth; box.classList.add('flash') }
  }
  // pan only as far as needed to bring a box fully into view
  function reveal(id) {
    const n = nodes[id]
    if (!n || !el.clientWidth) return
    const m = 24, hgt = boxHeight(opts.outs(n))
    const left = view.x + n.x * view.z, top = view.y + n.y * view.z
    const dx = left < m ? m - left : Math.min(0, el.clientWidth - m - (left + BOX_W * view.z))
    const dy = top < m ? m - top : Math.min(0, el.clientHeight - m - (top + hgt * view.z))
    if (dx || dy) { view.x += dx; view.y += dy; apply() }
  }

  // ---------- boxes ----------
  function draw() {
    const model = opts.model()
    nodes = model.nodes; start = model.start
    closeMenu(); hideTip()
    boxes.replaceChildren(); boxOf.clear()
    empty.hidden = !!Object.keys(nodes).length
    for (const [id, n] of Object.entries(nodes)) drawBox(id, n, model)
    drawEdges()
  }
  function drawBox(id, n, model) {
    const info = opts.describe(id), outs = opts.outs(n)
    const box = h('div', `ce-box t-${n.type}`, boxes)
    box.dataset.id = id; box.tabIndex = 0
    box.setAttribute('role', 'button'); box.setAttribute('aria-label', `${TYPE_LABEL[n.type] || n.type}: ${info.title}`)
    if (id === model.selected) box.classList.add('sel')
    if (n.type === 'end') box.classList.add(n.good ? 'good' : 'bad')
    box.style.left = n.x + 'px'; box.style.top = n.y + 'px'; box.style.width = BOX_W + 'px'; box.style.height = boxHeight(outs) + 'px'
    const head = h('div', 'ce-bhead', box)
    const pic = h('div', 'ce-bpic', head)
    const fallback = () => { pic.textContent = { fight: 'VS', scene: '\u201c\u201d', room: '\u2302', puzzle: '?', branch: '\u2443', end: '\u2605' }[n.type] || '?' }
    if (info.pic) img('', pic, info.pic).onerror = fallback
    else fallback()
    const words = h('div', 'ce-bwords', head)
    h('small', '', words, TYPE_LABEL[n.type] || n.type)
    h('b', '', words, info.title).title = info.title
    h('span', '', words, info.sub)
    const flags = h('div', 'ce-bflags', box)
    if (id === start) h('i', 'ce-flag start', flags, 'START')
    for (const f of info.flags || []) h('i', 'ce-flag', flags, f)
    const mark = model.marks[id]
    if (mark) h('i', 'ce-bwarn ' + mark, box, '!').title = mark === 'error' ? 'Something needs fixing' : 'Worth a look'
    for (const o of outs) {
      const t = opts.outText(n, o)
      const row = h('div', `ce-out k-${t.kind}` + (o.out?.to && Object.hasOwn(nodes, o.out.to) ? ' on' : ''), box)
      // t.off: why this way out cannot happen (greyed, nothing to connect)
      row.dataset.key = o.key; row.title = t.off || `${t.text}\nDrag to another box to connect. Click for choices.`
      if (t.off) row.setAttribute('aria-disabled', 'true')
      h('span', '', row, t.text)
      h('i', 'ce-dot', row)
    }
    h('i', 'ce-in', box)
    boxOf.set(id, box)
  }

  // ---------- lines ----------
  const port = (n, i) => ({ x: n.x + BOX_W, y: n.y + HEAD + i * ROW + ROW / 2 })
  const inlet = n => ({ x: n.x, y: n.y + HEAD / 2 })
  // A soft curve when the way is clear. Otherwise (going back, or boxes in between) along a free lane, with round corners.
  function route(a, b, from, to, i) {
    const others = Object.values(nodes).filter(n => n !== from && n !== to)
    if (b.x >= a.x + 24) {
      const k = Math.max(40, Math.min(180, (b.x - a.x) / 2))
      const at = (t, p0, p1, p2, p3) => (1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t * t * p2 + t ** 3 * p3
      let clear = true
      for (let t = 0.04; clear && t < 1; t += 0.04) {
        const x = at(t, a.x, a.x + k, b.x - k, b.x), y = at(t, a.y, a.y, b.y, b.y)
        clear = !others.some(n => x > n.x - 4 && x < n.x + BOX_W + 4 && y > n.y - 4 && y < n.y + boxHeight(opts.outs(n)) + 4)
      }
      if (clear) return { d: `M${a.x},${a.y} C${a.x + k},${a.y} ${b.x - k},${b.y} ${b.x},${b.y}`, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }
    }
    const stagger = (i % 6) * 6
    const x1 = a.x + 20 + stagger, x2 = b.x - 22 - stagger
    const lo = Math.min(x1, x2), hi = Math.max(x1, x2)
    // the two ends count too: a lane must not run through the box it leaves or enters
    const inWay = Object.values(nodes).filter(n => n.x < hi && n.x + BOX_W > lo).map(n => [n.y, n.y + boxHeight(opts.outs(n))])
    const free = y => !inWay.some(([t, u]) => y > t - 10 && y < u + 10)
    const lanes = [a.y, b.y]
    for (const [t, u] of inWay) lanes.push(t - 18 - stagger, u + 18 + stagger)
    let y = b.y, best = Infinity
    for (const c of lanes) {
      const cost = Math.abs(c - a.y) + Math.abs(c - b.y)
      if (cost < best && free(c)) { best = cost; y = c }
    }
    const pts = [a, { x: x1, y: a.y }, { x: x1, y }, { x: x2, y }, { x: x2, y: b.y }, b]
      .filter((p, k, all) => !k || p.x !== all[k - 1].x || p.y !== all[k - 1].y)
    let d = `M${a.x},${a.y}`
    for (let k = 1; k < pts.length - 1; k++) {
      const p = pts[k], q = pts[k - 1], r = pts[k + 1]
      const len1 = Math.hypot(p.x - q.x, p.y - q.y), len2 = Math.hypot(r.x - p.x, r.y - p.y)
      const c = Math.min(16, len1 / 2, len2 / 2)
      const s = { x: p.x + (q.x - p.x) / (len1 || 1) * c, y: p.y + (q.y - p.y) / (len1 || 1) * c }
      const e = { x: p.x + (r.x - p.x) / (len2 || 1) * c, y: p.y + (r.y - p.y) / (len2 || 1) * c }
      d += ` L${s.x},${s.y} Q${p.x},${p.y} ${e.x},${e.y}`
    }
    return { d: d + ` L${b.x},${b.y}`, mid: { x: (x1 + x2) / 2, y } }
  }
  function make(tag, cls, parentEl) { const e = document.createElementNS(SVG, tag); if (cls) e.setAttribute('class', cls); parentEl.append(e); return e }
  function drawEdges() {
    svg.replaceChildren(); edges = []
    let count = 0
    for (const [id, n] of Object.entries(nodes)) {
      opts.outs(n).forEach((o, i) => {
        const to = o.out?.to
        if (!to || !Object.hasOwn(nodes, to)) return
        const t = opts.outText(n, o)
        const g = make('g', `ce-edge k-${t.kind}`, svg)
        g.dataset.from = id; g.dataset.key = o.key; g.dataset.to = to
        const line = make('path', 'line', g), arrow = make('path', 'arrow', g), hit = make('path', 'hit', g)
        const x = make('g', 'x', g)
        make('circle', '', x).setAttribute('r', '12')
        make('path', '', x).setAttribute('d', 'M-4,-4 L4,4 M4,-4 L-4,4')
        const e = { id, i, to, key: o.key, text: t.text, g, line, arrow, hit, x, n: count++ }
        edges.push(e); place(e)
        hit.addEventListener('pointerenter', ev => { if (drag) return; g.classList.add('hover'); svg.append(g); showTip(`${t.text}  \u2192  ${opts.describe(to).title}.  Click to remove this line.`, ev) })
        hit.addEventListener('pointermove', ev => { if (!drag) moveTip(ev) })
        hit.addEventListener('pointerleave', () => { g.classList.remove('hover'); hideTip() })
      })
    }
  }
  function place(e) {
    const from = nodes[e.id], to = nodes[e.to], a = port(from, e.i), b = inlet(to)
    const r = route(a, b, from, to, e.n)
    e.line.setAttribute('d', r.d); e.hit.setAttribute('d', r.d)
    e.arrow.setAttribute('d', `M${b.x - 11},${b.y - 6} L${b.x - 1},${b.y} L${b.x - 11},${b.y + 6} Z`)
    // the x sits on the curve itself
    const len = e.line.getTotalLength?.() || 0, p = len ? e.line.getPointAtLength(len / 2) : r.mid
    e.x.setAttribute('transform', `translate(${p.x},${p.y})`)
  }
  function showTip(text, ev) { tip.textContent = text; tip.hidden = false; moveTip(ev) }
  function moveTip(ev) {
    const r = el.getBoundingClientRect()
    tip.style.left = Math.max(6, Math.min(r.width - tip.offsetWidth - 6, ev.clientX - r.left + 14)) + 'px'
    tip.style.top = Math.max(6, ev.clientY - r.top - 34) + 'px'
  }
  function hideTip() { tip.hidden = true }

  // ---------- little menus on the map ----------
  function closeMenu() { if (menu) { menu.el.remove(); menu.done?.(); menu = null } }
  function openMenu(point, title, items, done) {
    closeMenu()
    const m = h('div', 'ce-menu', el)
    if (title) h('h4', '', m, title)
    for (const it of items) {
      const b = btn('ce-mitem' + (it.cls ? ' ' + it.cls : ''), m, null, () => { closeMenu(); it.run?.() })
      if (it.type) h('i', 't-' + it.type, b)
      h('span', '', b, it.label)
      if (it.a) b.dataset.a = it.a
    }
    const r = el.getBoundingClientRect()
    m.style.left = Math.max(8, Math.min(r.width - m.offsetWidth - 8, point.x - r.left + 6)) + 'px'
    m.style.top = Math.max(8, Math.min(r.height - m.offsetHeight - 8, point.y - r.top - 10)) + 'px'
    menu = { el: m, done }
  }
  const newItems = (at, from) => Object.entries(TYPE_LABEL).map(([type, label]) => ({ type, label: `New ${label.toLowerCase()}`, a: 'new-' + type, run: () => opts.onNew(type, at, from) }))

  // ---------- mouse ----------
  const ghost = () => { const p = make('path', 'ce-ghost', svg); return p }
  el.addEventListener('pointerdown', ev => {
    if (ev.target.closest('.ce-menu,.ce-mapbar')) return
    if (ev.button !== 0 && ev.button !== 1) return
    const hadMenu = !!menu
    closeMenu(); hideTip()
    el.focus({ preventScroll: true })
    ev.preventDefault()
    const out = ev.target.closest('.ce-out'), box = ev.target.closest('.ce-box'), edge = ev.target.closest('.ce-edge')
    const base = { x: ev.clientX, y: ev.clientY, moved: false, hadMenu, pointer: ev.pointerId }
    if (ev.button === 1) drag = { ...base, kind: 'pan', vx: view.x, vy: view.y }
    else if (out && !out.hasAttribute('aria-disabled')) {
      const id = out.closest('.ce-box').dataset.id
      drag = { ...base, kind: 'link', id, key: out.dataset.key, row: out }
    } else if (box) {
      const id = box.dataset.id, n = nodes[id]
      drag = { ...base, kind: 'box', id, box, nx: n.x, ny: n.y }
    } else if (edge) drag = { ...base, kind: 'edge', id: edge.dataset.from, key: edge.dataset.key }
    else drag = { ...base, kind: 'pan', vx: view.x, vy: view.y }
    el.setPointerCapture(ev.pointerId)
  })
  function targetAt(cx, cy) {
    const at = toWorld(cx, cy), slack = 16 / view.z
    let best = null, dist = Infinity
    for (const [id, n] of Object.entries(nodes)) {
      const dx = Math.max(n.x - at.x, 0, at.x - (n.x + BOX_W)), dy = Math.max(n.y - at.y, 0, at.y - (n.y + boxHeight(opts.outs(n))))
      const d = Math.hypot(dx, dy)
      if (d <= slack && d <= dist) { best = id; dist = d }   // later boxes are drawn on top
    }
    return best
  }
  el.addEventListener('pointermove', ev => {
    if (!drag) return
    const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y
    if (!drag.moved && Math.hypot(dx, dy) < 5) return
    if (!drag.moved) {
      drag.moved = true; el.classList.add('dragging', 'drag-' + drag.kind)
      if (drag.kind === 'edge') Object.assign(drag, { kind: 'pan', vx: view.x, vy: view.y })
      if (drag.kind === 'link') { drag.line = ghost(); drag.row.classList.add('linking') }
    }
    if (drag.kind === 'pan') { view.x = drag.vx + dx; view.y = drag.vy + dy; apply() }
    else if (drag.kind === 'box') {
      const n = nodes[drag.id]
      n.x = Math.round((drag.nx + dx / view.z) / 10) * 10; n.y = Math.round((drag.ny + dy / view.z) / 10) * 10
      drag.box.style.left = n.x + 'px'; drag.box.style.top = n.y + 'px'
      for (const e of edges) if (e.id === drag.id || e.to === drag.id) place(e)
    } else if (drag.kind === 'link') {
      const n = nodes[drag.id], i = opts.outs(n).findIndex(o => o.key === drag.key), a = port(n, i)
      const over = targetAt(ev.clientX, ev.clientY)
      const to = over && over !== drag.id ? over : null
      if (to !== drag.over) { boxOf.get(drag.over)?.classList.remove('drop'); boxOf.get(to)?.classList.add('drop'); drag.over = to }
      const b = to ? inlet(nodes[to]) : toWorld(ev.clientX, ev.clientY)
      const k = Math.max(40, Math.min(160, Math.abs(b.x - a.x) / 2))
      drag.line.setAttribute('d', `M${a.x},${a.y} C${a.x + k},${a.y} ${b.x - k},${b.y} ${b.x},${b.y}`)
      showTip(to ? `Connect to ${opts.describe(to).title}` : over ? 'Let go to cancel' : 'Let go here to make a new box', ev)
      autoPan(ev)
    }
  })
  // while connecting near an edge, the map slides
  function autoPan(ev) {
    clearTimeout(moveTimer)
    const r = el.getBoundingClientRect(), m = 30
    const sx = ev.clientX < r.left + m ? 14 : ev.clientX > r.right - m ? -14 : 0
    const sy = ev.clientY < r.top + m ? 14 : ev.clientY > r.bottom - m ? -14 : 0
    if (!sx && !sy) return
    moveTimer = setTimeout(() => { if (drag?.kind !== 'link') return; view.x += sx; view.y += sy; apply(); autoPan(ev) }, 30)
  }
  function end(ev, cancelled = false) {
    if (!drag) return
    const d = drag; drag = null; clearTimeout(moveTimer)
    el.classList.remove('dragging', 'drag-pan', 'drag-box', 'drag-link', 'drag-edge')
    hideTip()
    if (d.kind === 'link') {
      d.row.classList.remove('linking')
      boxOf.get(d.over)?.classList.remove('drop')
      if (cancelled) { d.line?.remove(); return }
      const point = { x: ev.clientX, y: ev.clientY }
      if (!d.moved) return opts.onOutMenu(d.id, d.key, point)
      const over = targetAt(ev.clientX, ev.clientY)
      const r = el.getBoundingClientRect()
      const inside = ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom
      if (over && over !== d.id) { d.line.remove(); opts.onConnect(d.id, d.key, over) }
      else if (!over && inside) {
        const at = toWorld(ev.clientX, ev.clientY)
        openMenu(point, 'Where does it go?', newItems({ x: at.x, y: at.y - HEAD / 2 }, { id: d.id, key: d.key }), () => d.line.remove())
      } else d.line.remove()
    } else if (d.kind === 'box') {
      const n = nodes[d.id]
      if (cancelled) { n.x = d.nx; n.y = d.ny; return draw() }
      if (d.moved) { drawEdges(); opts.onMoved(d.id) }
      else opts.onSelect(d.id)
    } else if (d.kind === 'edge') { if (!cancelled) opts.onUnlink(d.id, d.key) }
    else if (d.kind === 'pan' && !d.moved && !d.hadMenu && !cancelled && ev.button === 0) opts.onSelect(null)
  }
  el.addEventListener('pointerup', ev => end(ev))
  el.addEventListener('pointercancel', ev => end(ev, true))
  el.addEventListener('dblclick', ev => {
    if (ev.target.closest('.ce-box,.ce-edge,.ce-menu,.ce-mapbar')) return
    const at = toWorld(ev.clientX, ev.clientY)
    openMenu({ x: ev.clientX, y: ev.clientY }, 'Add here', newItems({ x: at.x - BOX_W / 2, y: at.y - HEAD / 2 }, null))
  })
  el.addEventListener('wheel', ev => {
    if (ev.target.closest('.ce-menu')) return
    ev.preventDefault()
    const step = Math.max(-240, Math.min(240, ev.deltaMode === 1 ? ev.deltaY * 33 : ev.deltaY))
    zoomTo(view.z * Math.exp(-step * 0.0016), ev.clientX, ev.clientY)
  }, { passive: false, signal })
  boxes.addEventListener('keydown', ev => {
    const box = ev.target.closest('.ce-box')
    if (box && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); opts.onSelect(box.dataset.id) }
  })
  // the middle of what is on screen, for new boxes
  function centre() { const r = el.getBoundingClientRect(); return toWorld(r.left + r.width / 2, r.top + r.height / 2) }
  function select(id) { for (const [k, b] of boxOf) b.classList.toggle('sel', k === id) }

  function marks(list) {
    for (const [id, box] of boxOf) {
      let m = box.querySelector('.ce-bwarn')
      if (!list[id]) { m?.remove(); continue }
      m ||= h('i', '', box, '!')
      m.className = 'ce-bwarn ' + list[id]; m.title = list[id] === 'error' ? 'Something needs fixing' : 'Worth a look'
    }
  }
  return {
    el, view, draw, marks, fit, show, reveal, select, centre, openMenu, closeMenu, newItems,
    zoomBy: f => zoomTo(view.z * f),
    setView(v) { Object.assign(view, v); apply() },
    get menuOpen() { return !!menu },
    cancel() { if (drag) { const d = drag; end({ clientX: 0, clientY: 0, button: 0 }, true); if (el.hasPointerCapture?.(d.pointer)) el.releasePointerCapture(d.pointer) } },
    destroy() { listen.abort(); clearTimeout(moveTimer) },
  }
}
