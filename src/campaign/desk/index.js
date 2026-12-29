// The desktop inside Jim's computer: windows (webcam, prompt, map, internet, bot chat), the dock, which window is in
// front, phone mode, dragging by the title bar, scaling on big screens and the slow motion of the room.
// campaign-view.js keeps the logic and draws into the window bodies this hands out.
import './desk.css'
import { h, button, still } from './dom.js'
import { textures, wallpaper, dockIcon, inkFace } from './art/desktop.js'
import { createCam } from './cam.js'

const WINDOWS = [['cam', 'Webcam', 'webcam'], ['prompt', 'Terminal', 'prompt'], ['map', 'Map', 'map'], ['net', 'Internet', 'internet'], ['chat', 'Bot chat', 'chat']]
// which window each layout is about (the only one a phone shows)
const FRONT = { talk: 'prompt', idle: 'cam', map: 'map', cam: 'cam', room: 'cam', net: 'net', chat: 'chat' }
const TICK = 83   // about 12 frames a second

// the game's flat portraits get the comic ink of the desk; each is drawn over once, and stays flat if that fails
const inked = new Map()
const asData = t => 'data:image/svg+xml;base64,' + btoa(String.fromCharCode(...new TextEncoder().encode(t)))
export function inkedURL(src) {
  if (!/(president-[\w-]+|candidate-robot)\.svg$/.test(src)) return Promise.resolve(null)
  if (!inked.has(src)) inked.set(src, fetch(src).then(r => (r.ok ? r.text() : Promise.reject())).then(t => inkFace(asData(t))).then(u => (u.startsWith('data:image/svg+xml,') ? u : null)).catch(() => null))
  return inked.get(src)
}
export function ink(root) {
  for (const img of root.querySelectorAll('img')) inkedURL(img.getAttribute('src') || '').then(u => { if (u) img.src = u })
}

export function createDesk(root, tray, { onApp } = {}) {
  root.classList.add('cgd')
  textures(root)
  root.insertAdjacentHTML('beforeend', wallpaper())
  const stage = h('div', 'cgd-stage', root)
  const dock = h('nav', 'cgd-dock', stage); dock.setAttribute('aria-label', 'Dock')
  const icons = h('div', 'kdock', dock)
  dock.append(tray)
  const area = h('div', 'cgd-wins', stage)
  const wins = {}, apps = {}
  let layout = 'idle', home = 'idle'
  for (const [id, label, app] of WINDOWS) {
    const w = h('section', `kwin cgd-w-${id}`, area); w.setAttribute('aria-label', label); w.dataset.win = id
    const bar = h('header', 'kbar', w)
    bar.innerHTML = '<span class="klamps" aria-hidden="true"><i></i><i></i><i></i></span><span class="kgrip" aria-hidden="true"></span>'
    wins[id] = { el: w, bar, body: h('div', 'kbody', w) }
    drag(w, bar)
    const b = apps[app] = button('kicon', icons, null, () => { open(id); onApp?.(id) })
    b.dataset.app = app; b.setAttribute('aria-label', label); b.innerHTML = dockIcon(app)
  }
  apps.internet.hidden = apps.chat.hidden = true

  function drag(w, bar) {
    bar.addEventListener('pointerdown', e => {
      if (root.classList.contains('phone') || e.button) return
      const [ox, oy] = [+w.dataset.x || 0, +w.dataset.y || 0], k = scale(), x = e.clientX, y = e.clientY
      const move = ev => {
        const dx = Math.max(-area.clientWidth / 2, Math.min(area.clientWidth / 2, ox + (ev.clientX - x) / k))
        const dy = Math.max(-20, Math.min(area.clientHeight - 60, oy + (ev.clientY - y) / k))
        w.dataset.x = dx; w.dataset.y = dy; w.style.translate = `${dx}px ${dy}px`
      }
      const up = () => { bar.removeEventListener('pointermove', move); bar.removeEventListener('pointerup', up); bar.removeEventListener('pointercancel', up) }
      bar.setPointerCapture(e.pointerId)
      bar.addEventListener('pointermove', move); bar.addEventListener('pointerup', up); bar.addEventListener('pointercancel', up)
    })
  }
  const settle = () => { for (const w of Object.values(wins)) { delete w.el.dataset.x; delete w.el.dataset.y; w.el.style.translate = '' } }
  function apply(name) {
    layout = name
    settle()
    root.dataset.layout = name
    for (const [id, w] of Object.entries(wins)) {
      w.el.classList.toggle('front', id === FRONT[name])
      apps[WINDOWS.find(x => x[0] === id)[2]].setAttribute('aria-current', String(id === FRONT[name]))
    }
    cam.fit()
  }
  // the step's own layout; the dock can look elsewhere and come back
  const show = name => { home = name; apply(name) }
  function open(id) {
    apply(FRONT[home] === id ? home : id === 'prompt' ? 'talk' : id)
    wins[id].el.classList.remove('flash'); void wins[id].el.offsetWidth; wins[id].el.classList.add('flash')
  }

  // ---------- size ----------
  const scale = () => +stage.style.zoom || 1
  function size() {
    const W = window.innerWidth, H = window.innerHeight
    const phone = W < H * 1.05 || H < 500 || W < 700
    root.classList.toggle('phone', phone)
    root.classList.toggle('low', H < 500 && W >= H)
    stage.style.zoom = phone ? 1 : Math.max(1, Math.min(2, Math.min(W / 1280, H / 720)))
    cam.fit()
  }

  const cam = createCam(wins.cam.body, () => ({ layout, phone: root.classList.contains('phone') }))

  // ---------- the room's motion: paused when nobody can see it ----------
  let tick = 0
  const timer = still() ? 0 : setInterval(() => {
    if (document.hidden || !wins.cam.el.getClientRects().length) return
    cam.step(tick++, !!root.querySelector('.cg-typing') || document.documentElement.classList.contains('cg-talking'))
  }, TICK)
  window.addEventListener('resize', size)
  size()
  apply('idle')

  return {
    root, area, cam, show, open,
    win: id => wins[id],
    body: id => wins[id].body,
    // which icons there are and in what order; the ones with something new are marked
    dock(list) {
      const ids = list.map(a => a.id)
      for (const [id, b] of Object.entries(apps)) b.hidden = !ids.includes(id)
      let prev = null
      for (const a of list) {
        const b = apps[a.id], at = prev ? prev.nextSibling : icons.firstChild
        // moving a button drops its focus, so only the ones out of place are moved
        if (b !== at) icons.insertBefore(b, at)
        prev = b
        b.classList.toggle('fresh', !!a.fresh)
        const name = WINDOWS.find(w => w[2] === a.id)[1]
        b.setAttribute('aria-label', a.fresh ? `${name}, something new` : name)
      }
    },
    // the one thing to do next glows
    next(app) { for (const [id, b] of Object.entries(apps)) b.classList.toggle('new', id === app) },
    get layout() { return layout },
    // looking at another window than the story's
    get away() { return FRONT[layout] !== FRONT[home] },
    back() { if (FRONT[layout] === FRONT[home]) return false; apply(home); return true },
    destroy() { clearInterval(timer); window.removeEventListener('resize', size); cam.destroy() },
  }
}
