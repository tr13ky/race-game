// The campaign's coach: one caption box that never blocks play, and the voice that reads it.
// Voice: audio/campaign/<first 12 hex of sha256 of the exact line>.mp3, listed in audio/campaign/index.json (which also names the voice), else the browser's own voice.
import './campaign.css'

const MUTE = 'race.campaign.mute'
let muted = false
try { muted = localStorage.getItem(MUTE) === '1' } catch (e) { /* blocked */ }

// sha256 as hex. Written out because crypto.subtle is missing on a plain http page that is not localhost.
export function sha256(text) {
  const data = new TextEncoder().encode(text), len = ((data.length + 8 >> 6) + 1) * 64
  const buf = new Uint8Array(len); buf.set(data); buf[data.length] = 0x80
  const view = new DataView(buf.buffer)
  view.setUint32(len - 4, data.length * 8 >>> 0); view.setUint32(len - 8, Math.floor(data.length / 0x20000000))
  const K = [], H = [], frac = x => (x - Math.floor(x)) * 4294967296 >>> 0
  for (let n = 2; K.length < 64; n++) {
    let prime = true
    for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break }
    if (!prime) continue
    if (H.length < 8) H.push(frac(Math.sqrt(n)))
    K.push(frac(Math.cbrt(n)))
  }
  const w = new Uint32Array(64), rot = (x, n) => (x >>> n | x << 32 - n)
  for (let at = 0; at < len; at += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(at + i * 4)
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15], b = w[i - 2]
      w[i] = w[i - 16] + (rot(a, 7) ^ rot(a, 18) ^ a >>> 3) + w[i - 7] + (rot(b, 17) ^ rot(b, 19) ^ b >>> 10)
    }
    let [a, b, c, d, e, f, g, h] = H
    for (let i = 0; i < 64; i++) {
      const t1 = h + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + (e & f ^ ~e & g) + K[i] + w[i] >>> 0
      const t2 = (rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + (a & b ^ a & c ^ b & c) >>> 0
      h = g; g = f; f = e; e = d + t1 >>> 0; d = c; c = b; b = a; a = t1 + t2 >>> 0
    }
    ;[a, b, c, d, e, f, g, h].forEach((v, i) => { H[i] = H[i] + v >>> 0 })
  }
  return H.map(v => v.toString(16).padStart(8, '0')).join('')
}
export const voiceKey = text => sha256(text).slice(0, 12)

// ---------- a line as a prompt ----------
// The narrator is someone vibecoding, so every line looks like a prompt typed to the player: a ">" mark, monospace, and a
// cursor while it is typed in or read out. write() fills the paragraph: typed words, cursor, then the rest, which is there
// but unseen, so nothing moves while it types. Its textContent is always the whole line.
const TYPE_PER_LETTER = 14, TYPE_MOST = 1300   // ms; a long line types faster so it is done in time
const still = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
function mark(parent) {
  const m = document.createElement('span'); m.className = 'cg-gt'; m.textContent = '>'; m.setAttribute('aria-hidden', 'true'); parent.append(m)
}
// returns a function that finishes the typing at once. done() runs when the whole line is there.
function write(p, full, { type = false, done } = {}) {
  p.finish?.(true)
  const [out, cursor, rest] = ['cg-typed', 'cg-cursor', 'cg-rest'].map(c => { const s = document.createElement('span'); s.className = c; return s })
  cursor.setAttribute('aria-hidden', 'true')
  p.replaceChildren(out, cursor, rest)
  let timer = 0
  const finish = quietly => {
    clearInterval(timer); p.finish = null; p.classList.remove('cg-typing')
    out.textContent = full; rest.textContent = ''
    if (quietly !== true) done?.()
  }
  if (!type || still()) { finish(); return finish }
  rest.textContent = full; p.classList.add('cg-typing')
  const from = performance.now(), ms = Math.min(TYPE_MOST, full.length * TYPE_PER_LETTER)
  timer = setInterval(() => {
    const n = Math.floor(full.length * (performance.now() - from) / ms)
    if (n >= full.length) return finish()
    out.textContent = full.slice(0, n); rest.textContent = full.slice(n)
  }, 24)
  p.finish = finish
  return finish
}

// ---------- voice ----------
let index = null, audio = null, speaking = false, token = 0, gesture = null
// the cursor of a prompt box blinks while the voice speaks
const talking = on => { speaking = on; document.documentElement.classList.toggle('cg-talking', on) }
const listed = () => (index ||= fetch('audio/campaign/index.json', { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).then(j => Object.assign(new Set(j?.keys || []), { voice: j?.voice })).catch(() => new Set()))
const words = t => String(t).replace(/\{(\w+)\}/g, (_, k) => ({ money: 'money', vote: 'votes', pop: 'popularity', atk: 'Attack', corp: 'corporations' }[k] || k))

function duck(on) {
  try {
    const bgm = (0, eval)('BGM'), gain = (0, eval)('bgmGain')()
    if (bgm) bgm.volume = on ? gain * 0.25 : gain
  } catch (e) { /* no music */ }
}
function dropGesture() {
  if (gesture) for (const ev of ['pointerdown', 'keydown']) window.removeEventListener(ev, gesture, true)
  gesture = null
}
function hush() {
  token++; talking(false)
  dropGesture()
  if (audio) { audio.onended = audio.onerror = null; audio.pause(); audio = null }
  window.speechSynthesis?.cancel()
  duck(false)
}
function ended(mine) { if (mine !== token) return; talking(false); duck(false) }
function synth(text, mine) {
  const s = window.speechSynthesis
  if (!s || !window.SpeechSynthesisUtterance) return ended(mine)
  const u = new SpeechSynthesisUtterance(words(text))
  u.lang = 'en-US'; u.onend = u.onerror = () => ended(mine)
  s.speak(u)
  // some browsers never say they are done
  setTimeout(() => ended(mine), readTime(text) + 6000)
}
async function say(text) {
  hush()
  if (muted || !text) return
  const mine = token, key = voiceKey(text)
  talking(true)
  const have = await listed()
  if (mine !== token) return
  if (!have.has(key)) { duck(true); return synth(text, mine) }
  // a file is named after its line, not its voice: the voice on the address gets a re-recorded line past the browser's cache
  const a = audio = new Audio(`audio/campaign/${key}.mp3${have.voice ? `?v=${have.voice}` : ''}`)
  let fell = false
  const fallback = () => { if (mine !== token || fell) return; fell = true; synth(text, mine) }
  a.onended = () => ended(mine); a.onerror = fallback
  duck(true)
  a.play().catch(e => {
    if (mine !== token) return
    if (e?.name !== 'NotAllowedError') return fallback()
    // the browser allows sound only after a click: say it on the first one, if the line is still up
    talking(false); duck(false)
    gesture = () => { dropGesture(); if (mine !== token) return; talking(true); duck(true); a.play().catch(() => ended(mine)) }
    for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, gesture, true)
  })
}
// how long a new player needs for a line: a moment to notice it, then 0.37 s a word
const readTime = text => Math.max(2500, 800 + words(text).split(/\s+/).length * 370)

function speaker(parent) {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'cg-speaker'
  const paint = () => {
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/>${muted ? '<path d="M16 9l6 6M22 9l-6 6" stroke="currentColor" stroke-width="2" fill="none"/>' : '<path d="M16 8.5a5 5 0 010 7M18.5 6a8.5 8.5 0 010 12" stroke="currentColor" stroke-width="2" fill="none"/>'}</svg>`
    b.title = muted ? 'Voice is off' : 'Voice is on'; b.setAttribute('aria-label', muted ? 'Turn voice on' : 'Turn voice off'); b.setAttribute('aria-pressed', String(muted))
  }
  b.paint = paint
  b.onclick = e => {
    e.stopPropagation(); b.blur()
    muted = !muted
    try { localStorage.setItem(MUTE, muted ? '1' : '0') } catch (err) { /* blocked */ }
    paint()
    if (muted) hush(); else say(b.dataset.line)
  }
  paint(); parent.append(b)
  return b
}
// a line shown inside one of the campaign's own screens
function quote(box, text, { auto = true, type = false, done } = {}) {
  box.classList.add('cg-prompt')
  const s = speaker(box); s.dataset.line = text
  mark(box)
  const p = document.createElement('p'); box.append(p)
  const finish = write(p, words(text), { type, done })
  if (auto) say(text)
  return finish
}

// ---------- the caption during an election ----------
let R = null, round = null, timer = 0, el = null, rings = null
let shown = null, queue = [], fired = new Set()
let laidTurn = null   // the turn in which a card has been laid: the ring round the hand stays away for the rest of it

const G = () => R.G
const mode = () => G()?.ui?.mode
const mine = () => G()?.ui?.p === 0
// When each line fires (on) and for how long its moment lasts (still). A waiting line whose moment has passed is dropped and fires again the
// next time round; a "keep" line comes only once, so it waits its turn instead (the reveal is over almost at once).
const firstLay = () => G().round === 1 && mode() === 'lay' && mine()
const RESOLVING = ['Reveal', 'Activate', 'Election']
const WHEN = {
  intro: { on: firstLay, still: () => G().round === 1 && mode() === 'lay', keep: true },
  lay: { on: firstLay, still: () => G().round === 1 && mode() === 'lay', keep: true },
  reveal: { on: () => RESOLVING.includes(G().phase), still: q => G().round === q.turn && RESOLVING.includes(G().phase), keep: true },
  activate: { on: () => G().phase === 'Activate', still: () => G().phase === 'Activate' },
  election: { on: () => G().phase === 'Election' || mode() === 'vote', still: () => G().phase === 'Election' || mode() === 'vote' },
  buy: { on: () => mode() === 'buy' && mine(), still: () => G().phase === 'Buy' },
  turn2: { on: () => G().round === 2 && mode() === 'lay' && mine(), still: () => G().round === 2 },
  turn3: { on: () => G().round === 3 && mode() === 'lay' && mine(), still: () => G().round === 3 },
  // the game waits for a click on a card with nothing but an icon on the cursor to say so
  bonus: { on: () => /net popularity/.test(G().target?.title || ''), still: () => /net popularity/.test(G().target?.title || '') },
}
const QUEUE = 2   // lines that may wait behind the one on screen
const TIPS = ['turn2', 'turn3']   // about no one step, so a line about the step on the table goes ahead of them

function begin(race, r) {
  import('./desk/win.js').then(m => m.watchEnd())   // the end of this election is shown as a window of the desk
  R = race; round = r; fired = new Set(); queue = []; shown = null; laidTurn = null
  build()
  // The intro was read out on the campaign screen. If it is still being read, its caption comes along; it is never said twice.
  const at = heard.get(r.lines.intro)
  if (at != null) {
    fired.add('intro')
    if (speaking || performance.now() - at < readTime(r.lines.intro)) show({ key: 'intro', text: r.lines.intro, turn: 1 }, at)
  }
  clearInterval(timer)
  timer = setInterval(tick, 120)
}
const heard = new Map()   // line read out on a campaign screen -> when it started

function build() {
  el?.remove(); rings?.remove()
  rings = document.createElement('div'); rings.id = 'cg-rings'; document.body.append(rings)
  el = document.createElement('rt-x'); el.id = 'cg-coach'; el.className = 'cg-prompt'; el.hidden = true
  mark(el)
  const p = document.createElement('p'); p.setAttribute('aria-hidden', 'true'); p.onclick = () => p.finish?.(); el.append(p)
  // screen readers get the whole line at once, not letter by letter
  const read = document.createElement('span'); read.className = 'cg-sr'; read.setAttribute('role', 'status'); read.setAttribute('aria-live', 'polite'); el.append(read)
  const tools = document.createElement('div'); tools.className = 'cg-ctools'; el.append(tools)
  speaker(tools)
  const x = document.createElement('button'); x.type = 'button'; x.className = 'cg-close'; x.textContent = '\u00d7'
  x.title = 'Close'; x.setAttribute('aria-label', 'Close this tip')
  x.onclick = e => { e.stopPropagation(); hush(); el.hidden = true; if (shown) shown.closed = true }
  tools.append(x)
  document.body.append(el)
}
function show(item, since) {
  shown = { ...item, at: since ?? performance.now(), closed: false, pos: null }
  const p = el.querySelector('p'), full = words(item.text)
  write(p, full)
  el.querySelector('.cg-sr').textContent = full
  const s = el.querySelector('.cg-speaker'); s.dataset.line = item.text; s.paint()
  el.hidden = false; el.classList.remove('cg-pop-in'); void el.offsetWidth; el.classList.add('cg-pop-in')
  if (since == null) { write(p, full, { type: true }); say(item.text) }   // else it is being said already
}
// The line on screen stays until it is closed, or the voice is done and there has been time to read it: then the next one takes its
// place, or, with nothing waiting, it goes once its moment is over.
function tick() {
  const g = G()
  if (!g?.campaign || !el) return
  if (g.over) return stop()
  for (const [key, w] of Object.entries(WHEN)) {
    if (fired.has(key) || !w.on()) continue
    fired.add(key)
    const text = round.lines[key]
    if (!text) continue
    const tip = TIPS.includes(key) ? -1 : queue.findIndex(q => TIPS.includes(q.key))
    queue.splice(key === 'bonus' ? 0 : tip < 0 ? queue.length : tip, 0, { key, text, turn: g.round })
  }
  const drop = i => { fired.delete(queue[i].key); queue.splice(i, 1) }
  for (let i = queue.length - 1; i >= 0; i--) {
    const q = queue[i], w = WHEN[q.key]
    if (w.keep ? g.round > q.turn + 1 : !w.still(q)) drop(i)
  }
  while (queue.length > QUEUE) {
    const later = queue.map(q => !WHEN[q.key].keep).lastIndexOf(true)
    drop(later >= 0 && queue[later].key !== 'bonus' ? later : 0)
  }
  const age = shown ? performance.now() - shown.at : 0
  const read = !shown || shown.closed || (!speaking && age >= readTime(shown.text)) || age > 2 * readTime(shown.text) + 8000
  if (queue.length && read) show(queue.shift())
  else if (shown && !shown.closed && read && !WHEN[shown.key].still(shown)) { el.hidden = true; shown.closed = true }
  if (speaking) duck(true)
  place()
}

// ----- where the box goes: clear of the hand, the buttons and every prompt -----
const box = (x, y, w, h) => ({ x, y, w, h })
const area = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
const bounds = v => { const b = v.getBounds(); return b.width > 0 ? box(b.x, b.y, b.width, b.height) : null }
const union = rs => {
  if (!rs.length) return null
  const x = Math.min(...rs.map(r => r.x)), y = Math.min(...rs.map(r => r.y))
  return box(x, y, Math.max(...rs.map(r => r.x + r.w)) - x, Math.max(...rs.map(r => r.y + r.h)) - y)
}
const domBox = e => {
  if (!e) return null
  const s = getComputedStyle(e), r = e.getBoundingClientRect()
  return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0 && r.left < innerWidth && r.right > 0 ? box(r.left, r.top, r.width, r.height) : null
}
// Nothing here follows a thing that is moving: cards are measured where they come to rest, drawers once they have slid in.
const atRest = v => v.cw ? box(v.tx - v.cw * v.tscale / 2, v.ty - v.ch * v.tscale / 2, v.cw * v.tscale, v.ch * v.tscale) : null
const arrived = e => e && !e.getAnimations().length
// the dealt cards have reached their places (a hovered or dragged one is away from its own on purpose)
const dealt = t => !G().busy && t.layers.hand.children.every(v => v.hovered || v.dragging || Math.hypot(v.x - v.tx, v.y - v.ty) < 1)
const pickedUp = t => G().ui.sel != null || t.dragging?.src === 'hand'
const laid = () => [...G().districts.flatMap(d => d.cards.filter(c => c.owner === 0)), ...G().players[0].classified].some(c => c.fresh)
function keepOut() {
  const t = window.__table, m = t.m, s = m.s, hard = [], soft = []
  const add = (list, r) => { if (r) list.push(r) }
  // the hand at rest, with the room a hovered card rises into
  const hand = t.handRest, rise = m.H - m.handH * 1.3 - 6 * s
  if (hand) hard.push(box(hand.x, Math.min(hand.y, rise), hand.w, hand.y + hand.h - Math.min(hand.y, rise)))
  hard.push(box(m.W - 290 * s, m.H - 72 * s, 290 * s, 72 * s))          // the phase button
  hard.push(box(m.W - 420 * s, m.H - 108 * s, 420 * s, 36 * s))         // the turn line
  hard.push(box(0, 0, 420 * s, 46 * s))                                 // Shop, Log, Leave, Settings
  add(hard, t.pilesBox)
  if (G().campaign.features.classified) add(hard, union(t.classRects || []))
  for (const sel of ['#vote-panel', '#modal:not([hidden]) .box', '#pview:not([hidden]) .box', '#tbanner:not([hidden])', '.drawer.open', '#manip-win', '#st-ovl .box', '#cg-turns', '#cg-strip']) {
    for (const e of document.querySelectorAll(sel)) if (arrived(e)) add(hard, domBox(e))
  }
  const cards = []
  for (const v of t.views.values()) if (v.parent !== t.layers.hand && !v.dragging) add(cards, atRest(v))
  for (const p of Object.values(t.hud.portPos || {})) soft.push(box(p.x - 150 * s, p.y - p.r - 8, 330 * s, 2 * p.r + 56 * s))
  for (let i = 0; i < 3; i++) soft.push(box(m.laneL(i, m.stripY), m.stripY, m.laneWd(m.stripY), m.stripH))
  soft.push(box(m.W / 2 - 440 * s, 0, 330 * s, 100 * s))                // the opponent's hand and piles
  return { hard, soft, cards }
}
function place() {
  const t = window.__table
  if (!t?.m || !el) return
  ring()
  if (el.hidden) return
  const m = t.m
  const width = Math.round(Math.max(230, Math.min(470, m.W * 0.27)))   // monospace runs wide
  const size = Math.round(Math.max(12, Math.min(18, 5 + m.H / 80)) * 2) / 2
  if (el.style.width !== width + 'px') { el.style.width = width + 'px'; shown && (shown.pos = null) }
  el.style.fontSize = size + 'px'
  const w = el.offsetWidth, h = el.offsetHeight
  const { hard, soft, cards } = keepOut()
  const cost = (x, y) => {
    const r = box(x, y, w, h)
    let c = Math.hypot(x + w - m.W, y) * 2   // top right is its home
    for (const k of hard) c += area(r, k) * 1000
    for (const k of cards) c += area(r, k) * 20
    for (const k of soft) c += area(r, k)
    return c
  }
  const now = shown?.pos
  // stay put unless something that matters (a control, a card on the table) has come underneath and there is a better spot
  const fits = now && now.x + w <= m.W && now.y + h <= m.H
  if (fits && ![...hard, ...cards].some(k => area(box(now.x, now.y, w, h), k) > 0)) return
  let best = fits ? now : null, low = fits ? cost(now.x, now.y) : Infinity
  const xs = [], ys = []
  for (let x = 6; x < m.W - w - 6; x += 24) xs.push(x)
  for (let y = 6; y < m.H - h - 6; y += 16) ys.push(y)
  xs.push(Math.max(0, m.W - w - 6)); ys.push(Math.max(0, m.H - h - 6))
  for (const x of xs) for (const y of ys) { const c = cost(x, y); if (c < low) { low = c; best = { x, y } } }
  if (shown) shown.pos = best
  el.style.left = best.x + 'px'; el.style.top = best.y + 'px'
}
// a soft gold ring round what the line is about, while it is about that
function ring() {
  const t = window.__table, m = t.m, g = G()
  if (mode() === 'lay' && mine() && laid()) laidTurn = g.round
  const key = shown && !shown.closed && WHEN[shown.key].still(shown) ? shown.key : null
  const up = rings.firstChild?.dataset.ring   // what the ring on screen is round
  let rs = []
  if (key === 'lay' && mode() === 'lay') {
    // fades where it is once a card is picked up or has been laid
    if (laidTurn === g.round || pickedUp(t)) { if (up === 'lay') rings.firstChild.classList.add('cg-out'); return }
    if (up === 'lay' || dealt(t)) rs = [t.handRest]
  }
  else if (key === 'activate') rs = (t.stripObjs || []).map(o => union([o.dot, o.name, ...(o.attack || [])].filter(x => x && !x.destroyed).map(bounds).filter(Boolean)))
  else if (key === 'election') rs = [domBox(document.getElementById('vote-panel'))]
  else if (key === 'buy') { const d = document.querySelector('#shopDrawer.open'); if (arrived(d)) rs = [domBox(d)] }
  else if (key === 'reveal' && g.campaign.features.popularity !== false) { const p = t.hud.portPos?.[0]; if (p) rs = [box(p.x - 130 * m.s, p.y + p.r + 16 * m.s, 260 * m.s, 36 * m.s)] }
  rs = rs.filter(Boolean)
  while (rings.children.length < rs.length) rings.append(document.createElement('div'))
  while (rings.children.length > rs.length) rings.lastChild.remove()
  rs.forEach((r, i) => {
    const d = rings.children[i]
    d.dataset.ring = key; d.classList.remove('cg-out')
    Object.assign(d.style, { left: r.x - 6 + 'px', top: r.y - 6 + 'px', width: r.w + 12 + 'px', height: r.h + 12 + 'px' })
  })
}
function stop() {
  clearInterval(timer); timer = 0
  hush()
  el?.remove(); rings?.remove(); el = rings = null
}

export const coach = {
  begin, stop, hush,
  quote(node, text, opts) { if (opts?.auto !== false) heard.set(text, performance.now()); return quote(node, text, opts) },
  get state() {
    return { key: shown?.key || null, visible: !!el && !el.hidden, queue: queue.map(q => q.key), fired: [...fired], muted, speaking,
      src: audio?.getAttribute('src') || null, playing: !!audio && !audio.paused && !audio.ended, time: audio?.currentTime || 0 }
  },   // for tests
}
window.__coach = coach
