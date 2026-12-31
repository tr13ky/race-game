// The webcam window: Jim's room (the owner's picture), or a story room of its own. The binder, trash can, notes and television
// of Jim's room always work; its other things only when a room has an object for them. A room with its own picture shows
// that picture with glowing outlines. No words are drawn on anything.
import { Art } from './art/room.js'
import { hallwaySVG } from './art/hallway.js'
import { h, button, still } from './dom.js'

// things in the picture a room's object can stand for, by its kind or id. computer, bed and paper have no hotspot of their own
const DRAWN = { ...Art.BOXES, paper: Art.BOXES.notes }
const ALWAYS = { binder: 'Your deck', trash: 'Purge pile', notes: "Jim's rules", tv: 'TV' }
const JIM = Art.JIM
const LOCK = '<svg class="cgd-padlock" viewBox="0 0 60 70" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round"><path d="M17 33Q14 8 30 7Q47 6 44 33" fill="none" stroke="#0b0714" stroke-width="14"/><path d="M17 33Q14 8 30 7Q47 6 44 33" fill="none" stroke="#c4c8da" stroke-width="6"/><rect x="9" y="30" width="42" height="34" rx="6" fill="#f2d95a" stroke="#0b0714" stroke-width="5"/><circle cx="30" cy="44" r="5" fill="#0b0714"/><path d="M30 47v8" stroke="#0b0714" stroke-width="5"/></svg>'

// static, drawn once: specks on a clear ground, drawn out sideways for the bands
function speckle(w, hgt, long) {
  const c = document.createElement('canvas'); c.width = w; c.height = hgt
  const g = c.getContext('2d')
  if (!g) return ''
  let q = 7 + long
  const next = () => (q = (q * 16807) % 2147483647) / 2147483647
  for (let y = 0; y < hgt; y += 2) for (let x = 0; x < w; x += 2 * long) {
    const v = next() < .5 ? 20 : 235
    g.fillStyle = `rgba(${v},${v},${v},${next().toFixed(2)})`
    g.fillRect(x, y, 2 * long, long > 1 ? 1 : 2)
  }
  return c.toDataURL()
}

export function createCam(body, where) {
  const view = h('div', 'cgd-view', body)
  const stage = h('div', 'cgd-stage169', view); stage.id = 'stage'
  stage.innerHTML = Art.room()
  view.style.setProperty('--behind', `url("${Art.picture}")`)
  // the old tape over the live picture: rolling bands, scan noise, the recording light and corner brackets
  const tape = h('div', 'cgd-tape', body); tape.setAttribute('aria-hidden', 'true')
  tape.innerHTML = '<i class="snow"></i><i class="roll"><i></i></i><i class="roll two"><i></i></i><i class="br tl"></i><i class="br tr"></i><i class="br bl"></i><i class="br br2"></i><span class="cgd-recdot"><i></i><b>REC</b></span><span class="cgd-nosignal">NO SIGNAL</span>'
  tape.style.setProperty('--snow', `url(${speckle(128, 128, 1)})`); tape.style.setProperty('--band', `url(${speckle(256, 24, 3)})`)
  // arrows for a narrow window, where the room is wider than what shows
  const pans = [['l', -1, 'Pan left', 'M18 5L6 20L18 35'], ['r', 1, 'Pan right', 'M6 5L18 20L6 35']].map(([side, d, label, path]) => {
    const b = button('cgd-pan ' + side, body, null, () => pan((parseFloat(stage.style.left) || 0) - d * view.clientWidth * .6))
    b.setAttribute('aria-label', label); b.hidden = true
    b.innerHTML = `<svg viewBox="0 0 24 40" aria-hidden="true"><path d="${path}" fill="none" stroke="currentColor" stroke-width="5"/></svg>`
    return b
  })
  function pan(left) {
    const least = Math.min(0, view.clientWidth - 1280 * s), at = Math.min(0, Math.max(least, left))
    if (1280 * s > view.clientWidth + 4) { stage.style.left = at + 'px'; aim = (view.clientWidth / 2 - at) / (1280 * s) }
    const now = parseFloat(stage.style.left) || 0, wide = 1280 * s > view.clientWidth + 4 && where().phone && where().layout !== 'cam' && !room
    pans[0].hidden = !wide || now > -4; pans[1].hidden = !wide || now < least + 4
  }
  // aim: what a narrow window is looking at, across the room. Jim, until it is dragged elsewhere
  let ratio = 16 / 9, tvMode = 0, asleep = false, room = null, onScreen = null, aim = JIM, quiet = false

  const hots = Object.entries(ALWAYS).map(([k, label]) => {
    const b = button('cgd-hot', stage, null, () => {
      if (room) return
      if (k === 'tv') { tvMode = (tvMode + 1) % 3; Art.drawTV(stage, tvMode, 1) }
      else { push(Art.BOXES[k]); onScreen?.(k) }
    })
    b.dataset.hot = k; b.setAttribute('aria-label', label); place(b, Art.BOXES[k])
    glow(b, k)
    return b
  })
  const drawn = k => stage.querySelector(`[data-obj="${k}"]`)
  function glow(b, k) {
    const set = on => drawn(k)?.classList.toggle('on', on)
    for (const [ev, on] of [['pointerenter', true], ['pointerleave', false], ['focus', true], ['blur', false]]) b.addEventListener(ev, () => set(on))
  }
  function place(e, [x, y, w, hgt]) { Object.assign(e.style, { left: x * 100 + '%', top: y * 100 + '%', width: w * 100 + '%', height: hgt * 100 + '%' }) }
  // the camera leans in on what was clicked, then comes back
  function push([x, y, w, hgt]) {
    if (still()) return
    const ox = (x + w / 2) * 100, oy = (y + hgt / 2) * 100
    for (const a of stage.getAnimations()) a.cancel()
    stage.animate([{ scale: '1', transformOrigin: `${ox}% ${oy}%` }, { scale: '1.25', transformOrigin: `${ox}% ${oy}%` }, { scale: '1', transformOrigin: `${ox}% ${oy}%` }], { duration: 420, easing: 'steps(6)', composite: 'add' })
  }

  // ---------- size: the whole room when it is the main window, around Jim when it is at the side ----------
  let s = 1
  let boxes = []   // where the things of a room with its own picture (or the hallway) are
  function fit() {
    const w = view.clientWidth, hgt = view.clientHeight
    if (!w || !hgt) return
    const { layout, phone } = where(), H = 1280 / ratio
    const pictured = stage.classList.contains('pictured')
    // a story room is shown whole; Jim's own room only when it is the main window, at the side it stays on Jim
    const whole = (layout === 'cam' || layout === 'room' || (!!room && pictured)) && !(phone && hgt > w)
    const things = pictured ? boxes : Object.values(Art.BOXES)
    s = whole ? Math.min(w / 1280, hgt / H) : Math.max(w / 1280, hgt / H)
    // a picture fills the window when that cuts little off it and none of its things
    if (whole) {
      const c = Math.max(w / 1280, hgt / H), vw = w / c, vh = hgt / c, x0 = (1280 - vw) / 2, y0 = (H - vh) / 2
      if (Math.min(vw / 1280, vh / H) >= .78 && things.every(([x, y, bw, bh]) => x * 1280 >= x0 && (x + bw) * 1280 <= x0 + vw && y * H >= y0 && (y + bh) * H <= y0 + vh)) s = c
    }
    const free = w - 1280 * s, spare = hgt - H * s
    const left = whole || free > 0 ? free / 2 : Math.min(0, Math.max(free, w / 2 - aim * 1280 * s))
    const top = spare / 2
    stage.style.width = '1280px'; stage.style.height = H + 'px'
    stage.style.transform = `scale(${s})`
    stage.style.left = left + 'px'
    stage.style.top = top + 'px'
    pan(left)
  }
  const watch = new ResizeObserver(fit); watch.observe(view)
  // drag to look around when the room is wider than the window
  let drag = null, moved = 0
  view.addEventListener('pointerdown', e => { moved = 0; drag = 1280 * s > view.clientWidth + 4 ? { x: e.clientX, left: parseFloat(stage.style.left) || 0 } : null })
  view.addEventListener('pointermove', e => {
    if (!drag || !e.buttons) return
    moved = Math.max(moved, Math.abs(e.clientX - drag.x))
    pan(drag.left + e.clientX - drag.x)
  })
  view.addEventListener('click', e => { if (moved > 8) { e.stopPropagation(); e.preventDefault(); moved = 0 } }, true)
  // a thing reached by keyboard is brought into view
  stage.addEventListener('focusin', e => {
    if (quiet || !e.target.matches('button:focus-visible')) return
    const at = e.target.offsetLeft * s, left = parseFloat(stage.style.left) || 0
    if (at + left < 0 || at + e.target.offsetWidth * s + left > view.clientWidth) pan(view.clientWidth / 2 - at - e.target.offsetWidth * s / 2)
  })

  function state({ online = false, talk = false, knows = false } = {}) {
    asleep = online && !talk
    for (const [cls, on] of Object.entries({ online, talk, sleep: asleep, red: asleep, 'knows-cpap': knows, n1: true, n2: true, n3: true })) stage.classList.toggle(cls, on)
  }
  state()
  // no picture any more: an empty feed in place of the room, whatever room it is
  function dark(on) {
    body.classList.toggle('cgd-dark', on)
    if (on) tape.removeAttribute('aria-hidden'); else tape.setAttribute('aria-hidden', 'true')
  }

  // ---------- a room of the story ----------
  // showRoom(view, { use(objectId), note, onClose, hall(roomId) }) -> { key(event) -> handled, stop() }
  // hall: is that room the one seen as the basement hallway (a room behind a door, with no picture of its own)
  function showRoom(data, { use, note, onClose, hall = () => false }) {
    stop()
    const root = h('div', 'cg-story cg-roomview cg-roomstage', stage)
    room = root
    const head = h('div', 'cg-chathead', root)
    h('b', 'cg-sr', head, data.node.title || 'A room')
    // the close button stays at the window's corner, however the room is sized or dragged
    if (onClose) button('cg-x cgd-roomx', body, '\u00d7', onClose).setAttribute('aria-label', 'Close the campaign (your place is kept)')
    if (note) h('div', 'cg-changed', body, note)
    const picture = data.room.picture
    boxes = picture || hall(data.id) ? data.objects.map(o => o.box) : []
    if (picture) {
      stage.classList.add('pictured')
      const i = h('img', 'cg-roompic', root)
      i.alt = ''; i.onload = () => { ratio = i.naturalWidth / i.naturalHeight || 16 / 9; fit() }
      i.onerror = () => { i.remove(); stage.classList.remove('pictured'); view.style.setProperty('--behind', `url("${Art.picture}")`); fit() }
      i.src = picture
      // where the picture cannot fill the window, a dim copy of it does
      view.style.setProperty('--behind', `url("${new URL(picture, document.baseURI).href.replace(/["\\]/g, '\\$&')}")`)
    } else if (hall(data.id)) {
      stage.classList.add('pictured')
      root.insertAdjacentHTML('beforeend', hallwaySVG().replace('class="hallway"', 'class="cg-roompic hallway"'))
    }
    const hallway = !picture && hall(data.id)
    // through a door to the hallway: it opens out of the door until it fills the window
    let through = false
    function enter(o, [x, y, w, hgt]) {
      if (o.kind !== 'door' || !hall(o.to) || still()) return use(o.id)
      if (through) return
      through = true
      const over = h('div', 'cgd-push', root); over.innerHTML = hallwaySVG()
      const pc = v => Math.max(0, v * 100) + '%'
      const run = over.animate([{ clipPath: `inset(${pc(y)} ${pc(1 - x - w)} ${pc(1 - y - hgt)} ${pc(x)})` }, { clipPath: 'inset(0% 0% 0% 0%)' }], { duration: 520, easing: 'steps(7)', fill: 'forwards' })
      run.onfinish = () => { if (root.isConnected) use(o.id) }
    }
    const taken = new Set()
    const things = data.objects.map(o => {
      const key = picture || hallway ? null : [o.kind, o.id].find(k => DRAWN[k] && !taken.has(k))
      if (key) taken.add(key)
      const b = button(`cg-thing k-${o.kind}${o.open ? '' : ' locked'}${key && drawn(key) ? ' drawn' : ''}`, root, null, () => { push(box); enter(o, box) })
      const box = key ? DRAWN[key] : o.box
      b.dataset.id = o.id; b.disabled = !o.open
      b.setAttribute('aria-label', o.open ? o.label || o.kind : `${o.label || o.kind}, ${o.reason}`)
      h('b', '', b, o.label || o.kind)
      if (!o.open) { h('small', '', b, o.reason); b.insertAdjacentHTML('beforeend', LOCK) }
      place(b, box)
      if (key && drawn(key)) glow(b, key)
      return b
    })
    const shake = b => {
      for (const e of [b, drawn(DRAWN[b.dataset.id] ? b.dataset.id : b.classList[1].slice(2))]) if (e) { e.classList.remove('shake'); void e.offsetWidth; e.classList.add('shake') }
    }
    // a locked thing takes no click itself: the room behind it feels for it
    root.addEventListener('pointerdown', e => {
      for (const b of things) {
        const r = b.getBoundingClientRect()
        if (b.disabled && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) shake(b)
      }
    })
    fit()
    // the room opens on Jim: this first focus does not move the view
    quiet = true; things.find(b => !b.disabled)?.focus({ preventScroll: true }); quiet = false
    return {
      key(e) {
        if (!/^[1-9]$/.test(e.key)) return false
        const b = things[+e.key - 1]
        if (b) b.disabled ? shake(b) : b.click()
        return true
      },
      stop,
    }
  }
  function stop() {
    room?.remove(); room = null; ratio = 16 / 9
    body.querySelector('.cg-changed')?.remove()
    body.querySelector('.cgd-roomx')?.remove()
    aim = JIM
    stage.classList.remove('pictured')
    view.style.setProperty('--behind', `url("${Art.picture}")`); boxes = []
    fit()
  }

  return {
    fit, state, dark, showRoom, stopRoom: stop,
    onScreen: run => { onScreen = run },
    hots,
    step: (tick, typing) => {
      if (typing && asleep) state({ online: true, talk: true })
      else if (!typing && stage.classList.contains('talk') && stage.classList.contains('online')) state({ online: true })
      stage.classList.toggle('talk', typing)
      Art.step(stage, tick, { typing, tvMode })
    },
    destroy: () => watch.disconnect(),
  }
}
