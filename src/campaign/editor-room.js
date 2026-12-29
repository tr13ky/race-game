// The side panel of a room: its picture, the rectangles to click drawn on it, and what each one does.
// Draw a new one by dragging on the picture; drag one to move it, its corner to resize it.
import * as D from './data.js'
import { h, btn, img, select, plural } from './editor-dom.js'
import { effectRows, condEditor, gotoRow } from './editor-rows.js'

const KIND_LABEL = { computer: 'Computer', phone: 'Phone', door: 'Door', bed: 'Bed', tv: 'TV', paper: 'Paper', other: 'Something else' }
const nameOf = (o, i) => o.label.trim() || `Thing ${i + 1}`
const place = (el, [x, y, w, hgt]) => Object.assign(el.style, { left: x * 100 + '%', top: y * 100 + '%', width: w * 100 + '%', height: hgt * 100 + '%' })
// somewhere on the picture that is not on top of another thing
function freeBox(room) {
  const w = 0.2, hgt = 0.2
  for (let y = 0.08; y < 0.75; y += 0.26) for (let x = 0.06; x < 0.75; x += 0.24) {
    if (!room.objects.some(o => x < o.box[0] + o.box[2] && o.box[0] < x + w && y < o.box[1] + o.box[3] && o.box[1] < y + hgt)) return [x, y, w, hgt]
  }
  return [0.4, 0.4, w, hgt]
}
function add(E, id, room, box) {
  const o = D.newThing(room, box)
  room.objects.push(o)
  E.thing = `${id}|${o.id}`; E.showThing = true
  E.changed()
  E.focus(`input[data-label="${o.id}"]`)
}
function remove(E, room, o, i) {
  room.objects.splice(room.objects.indexOf(o), 1)
  E.thing = null; E.changed()
  E.say(`"${nameOf(o, i)}" removed.`, false, { undo: true })
}

// the picture with the rectangles on it
function board(E, parent, id, room) {
  const el = h('div', 'ce-board' + (room.picture ? '' : ' blank'), parent)
  if (room.picture) img('', el, room.picture, 'The room')
  else h('span', 'ce-nopic', el, 'No picture yet')
  const rects = new Map()
  room.objects.forEach((o, i) => {
    const r = h('div', 'ce-rect' + (E.thing === `${id}|${o.id}` ? ' on' : ''), el)
    r.dataset.thing = o.id; place(r, o.box)
    h('b', '', r, nameOf(o, i))
    h('i', 'ce-grip', r).title = 'Drag to resize'
    rects.set(o.id, r)
  })
  let drag = null
  const at = e => { const b = el.getBoundingClientRect(); return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height] }
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
  el.addEventListener('pointerdown', e => {
    if (e.button !== 0) return
    e.preventDefault()
    const r = e.target.closest('.ce-rect'), o = r && room.objects.find(x => x.id === r.dataset.thing), from = at(e)
    drag = { from, o, el: r, kind: !r ? 'draw' : e.target.closest('.ce-grip') ? 'size' : 'move', box: o ? [...o.box] : [...from, 0, 0], moved: false, px: e.clientX, py: e.clientY }
    el.setPointerCapture(e.pointerId)
  })
  el.addEventListener('pointermove', e => {
    if (!drag || (!drag.moved && Math.hypot(e.clientX - drag.px, e.clientY - drag.py) < 4)) return
    drag.moved = true
    const [x, y] = at(e), [fx, fy] = drag.from, [bx, by, bw, bh] = drag.o ? drag.o.box : drag.box
    if (drag.kind === 'move') drag.box = [clamp(bx + x - fx, 0, 1 - bw), clamp(by + y - fy, 0, 1 - bh), bw, bh]
    else if (drag.kind === 'size') drag.box = [bx, by, clamp(bw + x - fx, 0.05, 1 - bx), clamp(bh + y - fy, 0.05, 1 - by)]
    else {
      const cx = clamp(x, 0, 1), cy = clamp(y, 0, 1)
      drag.box = [Math.min(cx, clamp(fx, 0, 1)), Math.min(cy, clamp(fy, 0, 1)), Math.abs(cx - fx), Math.abs(cy - fy)]
      drag.el ||= h('div', 'ce-rect drawing', el)
    }
    place(drag.el, drag.box)
  })
  const end = (e, cancelled) => {
    if (!drag) return
    const d = drag; drag = null
    if (cancelled) return E.redraw()
    if (d.kind === 'draw') {
      if (!d.moved || d.box[2] < 0.03 || d.box[3] < 0.03) { d.el?.remove(); return }
      return add(E, id, room, d.box)
    }
    E.thing = `${id}|${d.o.id}`; E.showThing = true
    if (!d.moved) return E.redraw()
    d.o.box = D.normBox(d.box); E.changed()
  }
  el.addEventListener('pointerup', e => end(e, false))
  el.addEventListener('pointercancel', e => end(e, true))
}

function card(E, parent, id, room, o, i) {
  const c = h('div', 'ce-card ce-thing' + (E.thing === `${id}|${o.id}` ? ' on' : ''), parent); c.dataset.thing = o.id
  c.addEventListener('focusin', () => {
    E.thing = `${id}|${o.id}`
    for (const x of parent.querySelectorAll('.ce-thing')) x.classList.toggle('on', x === c)
    for (const x of parent.closest('.ce-pbody').querySelectorAll('.ce-rect')) x.classList.toggle('on', x.dataset.thing === o.id)
  })
  const top = h('div', 'ce-lhead', c)
  h('b', '', top, `Thing ${i + 1}`)
  btn('ce-link', top, 'Remove', () => remove(E, room, o, i), `Remove thing ${i + 1}`).dataset.a = 'remove-thing'
  const row = h('div', 'ce-row', c)
  const label = h('input', 'ce-label', row); label.value = o.label; label.dataset.label = o.id; label.maxLength = 60
  label.placeholder = 'What the player reads on it'; label.setAttribute('aria-label', `Label of thing ${i + 1}`)
  label.oninput = () => {
    o.label = label.value
    const r = parent.closest('.ce-pbody').querySelector(`.ce-rect[data-thing="${o.id}"] b`)
    if (r) r.textContent = nameOf(o, i)
    E.changed({ redraw: false, coalesce: `thing:${id}:${o.id}` })
  }
  select('', row, D.KINDS.map(k => [k, KIND_LABEL[k]]), o.kind, v => { o.kind = v; E.changed() }, 'What it is').dataset.a = 'kind'
  gotoRow(E, c, id, 'obj:' + o.id, o, 'Goes to', { screens: true })
  effectRows(E, c, o, `eff:${id}:${o.id}`)
  condEditor(E, c, o.if, v => { o.if = v || null; if (!v) o.hide = false }, `cond:${id}:${o.id}`, { addLabel: '+ Only if\u2026' })
  const check = (key, text) => {
    const l = h('label', 'ce-check', c), k = h('input', '', l); k.type = 'checkbox'; k.checked = !!o[key]; k.dataset.a = key
    h('span', '', l, text)
    k.onchange = () => { o[key] = k.checked; E.changed() }
  }
  if (o.if) check('hide', 'Hide it until then (otherwise it shows greyed out)')
  check('once', 'Only once: it is gone after it is used')
}

export function roomPanel(E, body, id, room, { section, pictureRow }) {
  const look = section(E, body, 'room', 'The room', room.picture ? 'with a picture' : 'no picture', { open: true, hint: 'Drag on the picture to draw something to click. Drag a rectangle to move it, its corner to resize it.' })
  if (look) {
    pictureRow(E, look, room.picture, 'Picture of the room', v => { room.picture = v })
    board(E, look, id, room)
    btn('ce-btn go', look, '+ Thing to click', () => add(E, id, room, freeBox(room))).dataset.a = 'add-thing'
  }
  const things = section(E, body, 'things', 'Things to click', room.objects.length ? plural(room.objects.length, 'thing') : 'none yet', { open: true })
  if (!things) return
  room.objects.forEach((o, i) => card(E, things, id, room, o, i))
  if (!room.objects.length) h('p', 'ce-note', things, 'Nothing yet. Use "+ Thing to click" or drag on the picture.')
  if (E.showThing) {
    E.showThing = false
    const [at, thing] = (E.thing || '').split('|')
    if (at === id) setTimeout(() => things.querySelector(`.ce-thing[data-thing="${thing}"]`)?.scrollIntoView({ block: 'nearest' }))
  }
}
