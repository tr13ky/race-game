// The "Super PAC" booster opening: buy, tear the wrapper, five face-down cards, flip them (bigger finish, bigger show), summary.
// A full-screen DOM overlay above #ui-setup. Purely cosmetic; buyPack() (collection.js) has saved everything before anything moves.
import './pack-open.css'
import { FINISHES, PACK_COST, PACK_SIZE, coins, buyPack } from './collection.js'
import { finishEl, coinIcon, reducedMotion } from './finishes.js'
import { POSTERS, hex } from './posters.js'

const MAX_PARTICLES = 300
const SEAM = 17   // % of the pack's height where it tears
let current = null

const card = id => (0, eval)('CARDS')[id]
const finishOf = k => FINISHES.find(f => f.key === k)
// Black & White is the rarest and has its own reveal; the four coloured posters share the stamp slam
const RAREST = 'poster-bw'
const stamped = k => k !== RAREST && !!POSTERS[k]

function h(tag, cls, parent, text) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text != null) e.textContent = text
  if (parent) parent.append(e)
  return e
}
function button(cls, parent, label, onClick) {
  const b = h('button', cls, parent, label); b.type = 'button'
  if (onClick) b.addEventListener('click', onClick)
  return b
}
const amount = (parent, n, cls = 'po-amt') => { const s = h('span', cls, parent); s.append(coinIcon(), h('b', '', null, String(n))); s.setAttribute('aria-label', `${n} coins`); return s }

// ---------- sound: the engine's synth (core.js), silent when it is missing or switched off ----------
function synth(play) {
  try {
    const g = name => (0, eval)(`typeof ${name}==='undefined'?null:${name}`)
    const pref = g('PREF'), ctx = g('sfxCtx'), tone = g('sfxTone'), noise = g('sfxNoise')
    if (!pref?.sfx || !ctx || !tone || !noise) return
    const a = ctx(); if (!a) return
    if (a.state === 'suspended') a.resume().catch(() => {})
    const v = Math.min(1, Math.max(0, pref.vol / 100)) * .5
    if (v <= 0) return
    const t0 = a.currentTime + .02
    play((at, f, d, type, vol = 1, f2) => tone(a, t0 + at, f, d, type, v * vol, f2), (at, d, vol, f0, f1) => noise(a, t0 + at, d, v * vol, f0, f1))
  } catch (e) { /* no sound */ }
}
const SOUND = {
  drop: () => synth((t, n) => { t(.28, 140, .18, 'sine', .7, 60); n(.28, .12, .25, 900, 200) }),
  tear: () => synth((t, n) => { n(0, .34, .9, 700, 7000); n(.02, .12, .6, 6000, 1200); t(.22, 392, .5, 'triangle', .35, 784); t(.3, 587, .5, 'sine', .35, 1175) }),
  deal: i => synth((t, n) => { n(0, .07, .35, 3200, 600); t(0, 300 + i * 40, .06, 'triangle', .25) }),
  flip: () => synth((t, n) => { n(0, .13, .45, 900, 4200) }),
  foil: () => synth(t => { t(.05, 1319, .22, 'sine', .45); t(.13, 1760, .4, 'sine', .35); t(.2, 2637, .35, 'sine', .15) }),
  poster: () => synth((t, n) => { t(0, 120, .24, 'sine', 1.3, 45); n(0, .16, .9, 1600, 150); t(.14, 392, .12, 'square', .18); t(.24, 523, .28, 'square', .18) }),
  goldHold: () => synth(t => { [392, 440, 523, 587, 659, 784].forEach((f, i) => t(i * .1, f, .16, 'sine', .2 + i * .05)) }),
  gold: () => synth((t, n) => {
    [523, 659, 784, 1047].forEach((f, i) => { t(i * .11, f, i === 3 ? .7 : .16, 'triangle', .7); t(i * .11, f / 2, i === 3 ? .7 : .16, 'sawtooth', .12) })
    for (let i = 0; i < 9; i++) t(.35 + i * .07, 2100 + (i % 3) * 420, .09, 'sine', .14)
    n(0, .5, .3, 8000, 2000)
  }),
  bwHold: () => synth((t, n) => {
    t(0, 45, 1.5, 'sawtooth', .28, 190); n(.2, 1.3, .25, 120, 2600)
    for (const at of [0, .2, .55, .72, 1.0, 1.13, 1.3, 1.4]) t(at, 70, .14, 'sine', 1.1, 42)
  }),
  bw: () => synth((t, n) => {
    t(0, 95, 1.2, 'sine', 1.8, 28); n(0, .9, 1.2, 3800, 60); t(0, 190, .4, 'square', .25, 50)
    ;[311, 466, 622, 932].forEach((f, i) => t(.18 + i * .05, f, 1.1, 'triangle', .3))
  }),
  drum: () => synth((t, n) => { let at = 0, gap = .11; while (at < 1.15) { n(at, .06, .25 + at * .45, 1400, 200); at += gap; gap = Math.max(.035, gap * .9) } }),
  no: () => synth(t => { t(0, 220, .12, 'square', .25); t(.1, 175, .18, 'square', .25) }),
}

export function openPack({ onClose } = {}) {
  if (current) return current
  const ac = new AbortController(), signal = ac.signal
  const timers = new Set()
  const sleep = ms => new Promise(res => { const t = setTimeout(() => { timers.delete(t); res() }, ms); timers.add(t) })
  const stopTimers = () => { timers.forEach(clearTimeout); timers.clear() }   // pending sequences simply never continue
  const still = () => reducedMotion()

  let state = 'pack', pack = null, slots = [], flipped = [], busy = false, pendingRefunds = 0, detail = null, closed = false

  const opener = document.activeElement
  const setup = document.getElementById('ui-setup'), wasInert = setup?.inert
  const root = h('rt-x', 'po')   // rt-x: richtext.js leaves our words as words
  root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'Super PAC booster pack')
  const head = h('div', 'po-head', root)
  const title = h('h2', '', head, 'Super PAC')
  const chip = h('div', 'po-chip', head)
  button('po-x', head, '\u00d7', () => close()).setAttribute('aria-label', 'Close')
  const main = h('div', 'po-main', root)
  const foot = h('div', 'po-foot', root)
  const live = h('div', 'po-sr', root); live.setAttribute('aria-live', 'polite')
  const cv = h('canvas', 'po-fx', root)
  const flashEl = h('div', 'po-flash', root)
  document.body.append(root)
  if (setup) setup.inert = true

  function showBalance(bump) {
    chip.replaceChildren(); amount(chip, coins() - pendingRefunds)
    chip.title = 'Your coins'
    if (bump && !still()) chip.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.22)' }, { transform: 'scale(1)' }], { duration: 350 })
  }

  // ---------- particles: one rAF loop that runs only while something is alive ----------
  const ctx = cv.getContext('2d')
  let parts = [], raf = 0, last = 0, dpr = 1
  function sizeCanvas() {
    dpr = Math.min(2, window.devicePixelRatio || 1)
    cv.width = Math.round(innerWidth * dpr); cv.height = Math.round(innerHeight * dpr)
  }
  function burst(n, make) {
    if (still()) return
    for (let i = 0; i < n && parts.length < MAX_PARTICLES; i++) {
      const p = make(i)
      parts.push({ vx: 0, vy: 0, g: 0, drag: .985, rot: Math.random() * 6.3, vr: (Math.random() - .5) * 12, size: 4, shape: 'dot', t: 0, max: 1, ...p })
    }
    if (!raf && parts.length) { last = performance.now(); raf = requestAnimationFrame(tick) }
  }
  function tick(now) {
    const dt = Math.min(.05, Math.max(0, (now - last) / 1000)); last = now
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, innerWidth, innerHeight)
    parts = parts.filter(p => (p.t += dt) < p.max)
    for (const p of parts) {
      if (p.t < 0) continue   // delayed
      const d = Math.pow(p.drag, dt * 60)
      p.vx *= d; p.vy = p.vy * d + p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt
      ctx.save(); ctx.translate(p.x, p.y)
      ctx.globalAlpha = Math.min(1, (p.max - p.t) / (p.max * .4))
      ctx.fillStyle = p.color
      if (p.shape === 'dot') {
        ctx.globalCompositeOperation = 'lighter'
        ctx.globalAlpha *= .3; ctx.beginPath(); ctx.arc(0, 0, p.size * 2.2, 0, 7); ctx.fill()
        ctx.globalAlpha /= .3; ctx.beginPath(); ctx.arc(0, 0, p.size * .8, 0, 7); ctx.fill()
      } else if (p.shape === 'coin') {
        ctx.scale(Math.max(.12, Math.abs(Math.cos(p.rot))), 1)
        ctx.beginPath(); ctx.arc(0, 0, p.size, 0, 7); ctx.fill()
        ctx.lineWidth = p.size * .22; ctx.strokeStyle = '#7a520b'; ctx.stroke()
        ctx.fillStyle = '#fff3b8'; ctx.beginPath(); ctx.arc(0, 0, p.size * .42, 0, 7); ctx.fill()
      } else {   // shard: a scrap of wrapper / confetti
        ctx.rotate(p.rot); ctx.scale(1, Math.cos(p.rot * 1.7))
        ctx.beginPath(); ctx.moveTo(-p.size, -p.size * .5); ctx.lineTo(p.size, -p.size * .2); ctx.lineTo(-p.size * .2, p.size * .8); ctx.fill()
      }
      ctx.restore()
    }
    raf = parts.length ? requestAnimationFrame(tick) : 0
    if (!raf) ctx.clearRect(0, 0, innerWidth, innerHeight)
  }
  function clearParticles() { parts = []; if (raf) cancelAnimationFrame(raf); raf = 0; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height) }
  const rnd = (a, b) => a + Math.random() * (b - a)
  const pick = a => a[Math.floor(Math.random() * a.length)]
  function radial(el, n, o) {
    const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2
    burst(n, () => {
      const a = rnd(0, 6.283), v = rnd(o.v0, o.v1)
      return { x: cx + Math.cos(a) * r.width * .4, y: cy + Math.sin(a) * r.height * .4, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (o.up || 0), g: o.g || 0, color: pick(o.colors), size: rnd(o.s0, o.s1), max: rnd(.6, o.life || 1.3), shape: o.shape || 'dot' }
    })
  }

  // ---------- layout ----------
  function layout() {
    sizeCanvas()
    const W = main.clientWidth, H = main.clientHeight
    const two = W < 760 && H > W * .9
    root.classList.toggle('po-two', two)
    const gap = two ? 8 : Math.min(24, W * .015), cap = two ? 72 : 82
    const cw = two ? Math.min((W - 20 - 2 * gap) / 3, (H - 2 * cap - 14) / 2 / 1.4, 220) : Math.min((W - 40 - 4 * gap) / 5, (H - cap - 24) / 1.4, 320)
    root.style.setProperty('--cw', Math.max(56, Math.floor(cw)) + 'px')
    root.style.setProperty('--gap', Math.floor(gap) + 'px')
    root.style.setProperty('--pw', Math.floor(Math.min(300, W * .66, (H - 16) / 1.66)) + 'px')
  }

  // ---------- the wrapped pack ----------
  function seamPoints() {
    const p = []
    for (let i = 0; i <= 26; i++) p.push([i / 26 * 100, SEAM + (i % 2 ? 1 : -1) * rnd(.45, 1.15)])
    return p
  }
  const pts = a => a.map(([x, y]) => `${x.toFixed(2)}% ${y.toFixed(2)}%`).join(',')
  const crimp = y => Array.from({ length: 33 }, (_, i) => [i / 32 * 100, y + (i % 2 ? .9 : 0) * (y ? -1 : 1)])
  function packFace(cls, clip, parent) {
    const f = h('div', 'po-face ' + cls, parent)
    f.style.clipPath = `polygon(${clip})`
    f.innerHTML = `<div class="po-crimp t"></div><div class="po-tearhint"><span>Tear here</span></div>
      <div class="po-burst"></div>
      <div class="po-kicker">Unlimited contributions</div>
      <div class="po-brand"><span>SUPER</span><b>PAC</b></div>
      <div class="po-emblem"></div>
      <div class="po-five">${PACK_SIZE} cards</div>
      <div class="po-fine">Paid for by Citizens for More Packs.<br>Not coordinated with any candidate. Wink.</div>
      <div class="po-crimp b"></div><div class="po-gloss"></div>`
    f.querySelector('.po-emblem').append(coinIcon())
    return f
  }

  function showPack() {
    stopTimers(); clearParticles(); closeDetail()
    state = 'pack'; pack = null; slots = []; flipped = []; busy = false; pendingRefunds = 0
    root.classList.remove('po-focus', 'po-done')
    main.replaceChildren(); foot.replaceChildren(); title.textContent = 'Super PAC'
    showBalance()
    const poor = coins() < PACK_COST
    const float = h('div', 'po-float', main)
    const btn = button('po-pack' + (poor ? ' poor' : ''), float, null)
    btn.setAttribute('aria-label', `Tear open the Super PAC: ${PACK_SIZE} cards for ${PACK_COST} coins`)
    const seam = seamPoints()
    const body = packFace('po-body', `${pts(seam)},${pts(crimp(100).reverse())}`, btn)
    h('div', 'po-glow', btn)
    const top = packFace('po-top', `${pts(crimp(0))},${pts([...seam].reverse())}`, btn)
    const line = h('div', 'po-seam', btn)
    layout()

    const hint = h('p', 'po-hint', foot)
    if (poor) hint.textContent = `You need ${PACK_COST} coins. Win bot games or solve the daily puzzle.`
    else hint.textContent = 'Drag across the top to tear it open, or just tap.'
    const price = h('div', 'po-price', foot); price.append('Price '); amount(price, PACK_COST)
    if (poor) button('po-btn', foot, 'Done', () => close())

    if (!still()) {
      float.animate([{ transform: 'translateY(-110vh) rotate(-14deg)' }, { transform: 'translateY(18px) rotate(3deg)', offset: .72 }, { transform: 'translateY(-8px) rotate(-1deg)', offset: .86 }, { transform: 'none' }], { duration: 750, easing: 'cubic-bezier(.3,.7,.4,1)' })
      SOUND.drop()
    }

    // tilt with the pointer; drag across to tear
    let drag = null, suppress = false
    const tiltTo = e => {
      if (still() || state !== 'pack') return
      const r = float.getBoundingClientRect()
      const x = Math.max(-1, Math.min(1, (e.clientX - r.left - r.width / 2) / r.width)), y = Math.max(-1, Math.min(1, (e.clientY - r.top - r.height / 2) / r.height))
      btn.style.setProperty('--tx', x.toFixed(3)); btn.style.setProperty('--ty', y.toFixed(3))
    }
    const rip = (p, dir) => {
      top.style.transformOrigin = `${dir > 0 ? 100 : 0}% ${SEAM}%`
      top.style.transform = p ? `translateY(${-p * 10}px) rotate(${dir * p * 7}deg)` : ''
      line.style.clipPath = `inset(-20px ${dir > 0 ? (1 - p) * 100 : 0}% -20px ${dir > 0 ? 0 : (1 - p) * 100}%)`
      line.style.opacity = p ? 1 : 0
      btn.style.setProperty('--rip', p.toFixed(3))
    }
    main.onpointermove = e => {
      tiltTo(e)
      if (!drag || state !== 'pack') return
      const dx = e.clientX - drag.x
      if (Math.abs(dx) > 8) drag.moved = true
      if (!drag.moved || coins() < PACK_COST) return
      const p = Math.min(1, Math.abs(dx) / (btn.offsetWidth * .85))
      rip(p, dx > 0 ? 1 : -1)
      if (p >= .7) { drag = null; suppress = true; tear() }
    }
    btn.addEventListener('pointerdown', e => {
      if (e.button) return
      suppress = false
      drag = { x: e.clientX, moved: false }
      try { btn.setPointerCapture(e.pointerId) } catch (err) { /* synthetic event */ }
    })
    const release = () => { if (drag?.moved) { suppress = true; rip(0, 1) } drag = null }
    btn.addEventListener('pointerup', release)
    btn.addEventListener('pointercancel', release)
    btn.addEventListener('click', e => { if (suppress && e.detail) { suppress = false; return } tear() })
    btn.focus({ preventScroll: true })
  }

  async function tear() {
    if (state !== 'pack') return
    const btn = main.querySelector('.po-pack')
    const bought = buyPack()
    if (!bought) {
      SOUND.no()
      const hint = foot.querySelector('.po-hint')
      hint.textContent = coins() < PACK_COST ? `You need ${PACK_COST} coins. Win bot games or solve the daily puzzle.` : 'The cards are not ready yet. Try again in a moment.'
      if (!still()) btn.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-9px)' }, { transform: 'translateX(9px)' }, { transform: 'translateX(0)' }], { duration: 260 })
      showBalance()
      return
    }
    state = 'tearing'; pack = bought; main.onpointermove = null
    pendingRefunds = pack.reduce((n, c) => n + c.refund, 0)
    showBalance(true)
    foot.replaceChildren()
    btn.disabled = true
    const float = main.querySelector('.po-float'), top = btn.querySelector('.po-top')
    buildRow()
    SOUND.tear()
    if (still()) { await sleep(60); float.remove(); return deal() }
    btn.classList.add('torn')
    const r = btn.getBoundingClientRect(), sy = r.top + r.height * SEAM / 100
    top.animate([{ transform: top.style.transform || 'none', opacity: 1 }, { transform: 'translate(75%,-55%) rotate(38deg)', opacity: 0 }], { duration: 620, easing: 'cubic-bezier(.2,.6,.5,1)', fill: 'forwards' })
    burst(150, i => ({ x: r.left + Math.random() * r.width, y: sy + rnd(-6, 6), vx: rnd(-230, 230), vy: rnd(-620, -80), g: 800, color: pick(['#fff2b8', '#ffd25a', '#ffffff', '#e8503c', '#8fb0ff', '#d9dbe8']), size: rnd(2.5, 7), max: rnd(.7, 1.7), shape: i % 3 ? 'shard' : 'dot' }))
    await sleep(520)
    float.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(75%) rotate(5deg)', opacity: 0 }], { duration: 480, easing: 'ease-in', fill: 'forwards' })
    await sleep(160)
    deal()
  }

  // ---------- the five cards ----------
  function buildRow() {
    const row = h('div', 'po-row', main)
    slots = pack.map((c, i) => {
      const f = finishOf(c.finish), d = card(c.id)
      const slot = h('div', `po-slot g-${c.finish}${stamped(c.finish) ? ' g-print' : ''}${i === PACK_SIZE - 1 ? ' final' : ''}`, row)
      slot.style.setProperty('--glow', f.color)
      const stack = h('div', 'po-stack', slot)
      h('div', 'po-rays', stack)
      const btn = button('po-card', stack, null, () => onCard(i))
      btn.setAttribute('aria-label', i === PACK_SIZE - 1 ? 'Last card, face down' : `Card ${i + 1}, face down`)
      const back = h('div', 'po-back', btn)
      const bi = h('img', '', back); bi.src = 'cards/card-back.webp'; bi.alt = ''; bi.draggable = false
      const front = h('div', 'po-front', btn)
      const fe = finishEl(c.id, c.finish, { width: 'var(--cw)' })
      fe.querySelectorAll('img').forEach(im => { im.loading = 'eager' })
      fe.removeAttribute('role'); fe.removeAttribute('aria-label')
      front.append(fe)
      if (i === PACK_SIZE - 1) h('span', 'po-last', stack, 'Last')
      const info = h('div', 'po-info', slot)
      h('div', 'po-name', info, d?.name || c.id)
      h('div', 'po-finish', info, f.name)
      const res = h('div', 'po-result' + (c.isNew ? ' new' : ''), info)
      if (c.isNew) res.textContent = 'New!'
      else { res.append(h('span', '', null, 'Duplicate'), ' '); const a = amount(res, '+' + c.refund); a.setAttribute('aria-label', `plus ${c.refund} coins`) }
      return { slot, stack, btn, c, f, d }
    })
    flipped = slots.map(() => false)
    row.classList.add('hidden')
    layout()
  }

  async function deal() {
    state = 'deal'
    const row = main.querySelector('.po-row')
    row.classList.remove('hidden')
    main.querySelector('.po-float')?.classList.add('gone')
    if (!still()) {
      const mr = main.getBoundingClientRect(), cx = mr.left + mr.width / 2, cy = mr.top + mr.height * .42
      slots.forEach((s, i) => {
        const r = s.stack.getBoundingClientRect()
        s.slot.animate([
          { transform: `translate(${cx - r.left - r.width / 2}px,${cy - r.top - r.height / 2}px) scale(.35) rotate(${(i - 2) * 16}deg)`, opacity: 0 },
          { opacity: 1, offset: .25 },
          { transform: 'none', opacity: 1 }], { duration: 560, delay: i * 120, easing: 'cubic-bezier(.2,.85,.3,1.12)', fill: 'backwards' })
        sleep(i * 120 + 200).then(() => SOUND.deal(i))
      })
      await sleep(1000)
    }
    state = 'reveal'
    reveal()
    slots[0].btn.focus({ preventScroll: true })
  }

  function reveal() {
    foot.replaceChildren()
    h('p', 'po-hint', foot, 'Tap a card to flip it. The last one opens last.')
    button('po-btn primary', foot, 'Reveal all', revealAll)
  }

  const next = () => flipped.findIndex(f => !f)

  function onCard(i) {
    if (state === 'summary') return showDetail(i)
    if (state !== 'reveal' || flipped[i] || busy) return
    if (i === PACK_SIZE - 1 && next() !== i) {
      foot.querySelector('.po-hint').textContent = 'Flip the other four first.'
      if (!still()) slots[i].stack.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(-4deg)' }, { transform: 'rotate(4deg)' }, { transform: 'rotate(0)' }], { duration: 300 })
      return
    }
    run(() => flip(i))
  }

  async function run(job) {
    busy = true
    await job()
    busy = false
    const n = next()
    if (n < 0) { await sleep(still() ? 300 : 900); summary() } else if (state === 'reveal' && (document.activeElement === document.body || root.contains(document.activeElement))) slots[n].btn.focus({ preventScroll: true })
  }

  function revealAll() {
    if (state !== 'reveal' || busy) return
    foot.querySelector('.po-btn').disabled = true
    run(async () => {
      let n
      while ((n = next()) >= 0) { await flip(n); await sleep(still() ? 120 : 260) }
    })
  }

  function turnUp(i, quiet) {
    const s = slots[i]
    flipped[i] = true
    s.slot.classList.add('up')
    s.btn.setAttribute('aria-label', `${s.d?.name || s.c.id}, ${s.f.name}, ${s.c.isNew ? 'new' : `duplicate, plus ${s.c.refund} coins`}. ${state === 'summary' ? 'Show large' : ''}`.trim())
    if (s.c.refund) { pendingRefunds -= s.c.refund; showBalance(!quiet) }
    if (i === PACK_SIZE - 2) slots[PACK_SIZE - 1]?.slot.classList.add('ready')
    if (!quiet) live.textContent = `${s.d?.name || s.c.id}. ${s.f.name}. ${s.c.isNew ? 'New.' : `Duplicate, plus ${s.c.refund} coins.`}`
  }

  const wave = (s, cls = '') => {
    const w = h('div', 'po-wave ' + cls, s.stack)
    w.animate([{ transform: 'scale(.6)', opacity: 1 }, { transform: 'scale(3.4)', opacity: 0 }], { duration: 750, easing: 'cubic-bezier(.1,.7,.3,1)', fill: 'forwards' })
    sleep(780).then(() => w.remove())
  }
  const tremble = (el, ms, amp) => el.animate(Array.from({ length: 24 }, (_, k) => {
    const a = amp * (k / 23)
    return { transform: `translate(${(k % 2 ? a : -a).toFixed(1)}px,${(k % 3 - 1) * a * .5}px) rotate(${((k % 2 ? 1 : -1) * a * .25).toFixed(2)}deg) scale(${1 + .1 * Math.min(1, k / 8)})` }
  }), { duration: ms, fill: 'forwards' })

  async function flip(i) {
    const s = slots[i], k = s.c.finish, el = s.btn
    const sound = () => SOUND[k === RAREST ? 'bw' : stamped(k) ? 'poster' : k]?.()
    if (still()) {
      if (i === PACK_SIZE - 1) SOUND.drum()
      el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' }); await sleep(170)
      turnUp(i)
      el.getAnimations().forEach(a => a.cancel()); el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260 }); await sleep(260)
      sound()
      return
    }
    s.slot.classList.add('act')
    if (i === PACK_SIZE - 1) {   // the last card always gets a drum roll
      s.slot.classList.add('charging')
      SOUND.drum(); tremble(s.stack, 1200, 5); await sleep(1200)
      s.stack.getAnimations().forEach(a => a.cancel())
    }
    if (k === 'gold') {
      s.slot.classList.add('charging')
      SOUND.goldHold(); tremble(s.stack, 800, 3.5)
      radial(el, 24, { v0: -90, v1: -30, colors: ['#ffd25a', '#fff3b8'], s0: 1.5, s1: 3, life: 1 })
      await sleep(800)
    } else if (k === RAREST) {
      root.classList.add('po-focus'); s.slot.classList.add('charging')
      SOUND.bwHold(); tremble(s.stack, 1600, 6)
      radial(el, 60, { v0: -130, v1: -40, colors: ['#ffffff', '#cfcfcf', '#8f8f8f'], s0: 1.5, s1: 3.5, life: 1.5 })
      await sleep(1600)
    } else if (stamped(k)) {
      s.stack.animate([{ transform: 'none' }, { transform: 'translateY(-8px) scale(1.14)' }], { duration: 260, easing: 'ease-out', fill: 'forwards' }); await sleep(260)
    }

    SOUND.flip()
    const half = k === RAREST || k === 'gold' ? 200 : 170
    el.animate([{ transform: 'perspective(900px) rotateY(0)' }, { transform: 'perspective(900px) rotateY(90deg) scale(1.06)' }], { duration: half, easing: 'ease-in', fill: 'forwards' })
    await sleep(half)
    turnUp(i)
    el.getAnimations().forEach(a => a.cancel())
    el.animate([{ transform: 'perspective(900px) rotateY(-90deg) scale(1.06)' }, { transform: 'perspective(900px) rotateY(0)' }], { duration: half + 60, easing: 'cubic-bezier(.2,.8,.3,1.25)' })
    s.stack.getAnimations().forEach(a => a.cancel())
    s.slot.classList.remove('charging')

    if (k === 'foil') {
      SOUND.foil()
      h('div', 'po-shimmer', el)
      radial(el, 18, { v0: 20, v1: 120, colors: ['#8fe3ff', '#ffb8f0', '#d8ff9a', '#ffffff'], s0: 1.2, s1: 2.6, life: 1 })
      await sleep(520)
    } else if (stamped(k)) {
      const p = POSTERS[k]
      s.stack.animate([{ transform: 'translateY(-8px) scale(1.28) rotate(-5deg)' }, { transform: 'scale(.93) rotate(1.5deg)', offset: .55 }, { transform: 'scale(1.03)', offset: .8 }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.5,0,.7,1)' })
      await sleep(230)
      SOUND.poster(); wave(s, 'print')
      radial(el, 56, { v0: 80, v1: 330, g: 420, colors: [s.f.color, p.edge[0], p.line, hex(p.dark)], s0: 3, s1: 7, shape: 'shard', life: 1.2 })
      await sleep(520)
    } else if (k === 'gold') {
      SOUND.gold(); wave(s, 'gold')
      s.stack.animate([{ transform: 'scale(1.1)' }, { transform: 'scale(1.18)', offset: .3 }, { transform: 'none' }], { duration: 800, easing: 'ease-out' })
      radial(el, 46, { v0: 120, v1: 360, g: 650, up: 190, colors: ['#ffd25a', '#eeb42c', '#ffe58a'], s0: 4, s1: 8, shape: 'coin', life: 1.7 })
      radial(el, 60, { v0: 60, v1: 420, g: 160, colors: ['#fff3b8', '#ffd25a'], s0: 1.2, s1: 3, life: 1.3 })
      await sleep(950)
    } else if (k === RAREST) {
      SOUND.bw(); wave(s, 'bw'); sleep(140).then(() => wave(s, 'grey'))
      flashEl.animate([{ opacity: 0 }, { opacity: .75, offset: .08 }, { opacity: 0 }], { duration: 650, easing: 'ease-out' })
      main.animate([0, -11, 9, -7, 5, -3, 2, 0].map((x, n) => ({ transform: `translate(${x}px,${n % 2 ? x * .5 : -x * .4}px)` })), { duration: 460 })
      s.stack.animate([{ transform: 'scale(1.3)' }, { transform: 'scale(1.16)', offset: .7 }, { transform: 'none' }], { duration: 1300, easing: 'ease-out' })
      radial(el, 130, { v0: 90, v1: 620, colors: ['#ffffff', '#e4e4e4', '#a8a8a8', '#6f6f6f'], s0: 1.5, s1: 4, life: 1.6 })
      await sleep(1300)
      root.classList.remove('po-focus')
    }
    s.slot.classList.remove('act')
  }

  // ---------- summary ----------
  function summary() {
    if (state === 'summary') return
    state = 'summary'
    root.classList.add('po-done'); root.classList.remove('po-focus')
    title.textContent = 'Your haul'
    foot.replaceChildren()
    const back = pack.reduce((n, c) => n + c.refund, 0), fresh = pack.filter(c => c.isNew).length
    const line = h('p', 'po-sum', foot)
    line.append(`${fresh} new. `)
    if (back) { line.append('Duplicates paid you '); amount(line, '+' + back); line.append('. ') }
    else line.append('No duplicates. ')
    const bal = h('span', 'po-nowrap', line, 'Balance '); amount(bal, coins())
    const row = h('div', 'po-btns', foot)
    const again = button('po-btn primary', row, 'Open another ', showPack)
    amount(again, PACK_COST)
    again.disabled = coins() < PACK_COST
    again.setAttribute('aria-label', `Open another for ${PACK_COST} coins`)
    const done = button('po-btn', row, 'Done', () => close())
    if (again.disabled) h('p', 'po-hint', foot, `You need ${PACK_COST} coins for another. Tap a card to see it up close.`)
    else h('p', 'po-hint', foot, 'Tap a card to see it up close.')
    slots.forEach(s => s.btn.setAttribute('aria-label', `${s.d?.name || s.c.id}, ${s.f.name}. Show large`))
    ;(again.disabled ? done : again).focus({ preventScroll: true })
  }

  // Esc: everything face up at once.
  function skip() {
    if (!pack || state === 'summary') return
    stopTimers(); clearParticles()
    state = 'reveal'; busy = false
    main.querySelector('.po-float')?.remove()
    main.querySelector('.po-row').classList.remove('hidden')
    main.getAnimations({ subtree: true }).forEach(a => { if (!(a instanceof CSSAnimation)) a.cancel() })
    flashEl.getAnimations().forEach(a => a.cancel())
    main.querySelectorAll('.po-wave').forEach(e => e.remove())
    slots.forEach((s, i) => { s.slot.classList.remove('act', 'charging'); if (!flipped[i]) turnUp(i, true) })
    showBalance()
    live.textContent = slots.map(s => `${s.d?.name || s.c.id}, ${s.f.name}`).join('. ')
    summary()
  }

  function showDetail(i) {
    closeDetail()
    const s = slots[i]
    detail = h('div', 'po-detail', root); detail.from = s.btn
    const fe = finishEl(s.c.id, s.c.finish, { width: 'min(400px,86vw,calc((100vh - 170px) * .714))' })
    detail.append(fe)
    h('div', 'po-name', detail, s.d?.name || s.c.id)
    h('div', 'po-finish', detail, s.f.name).style.color = s.f.color
    const b = button('po-btn', detail, 'Back', closeDetail)
    detail.addEventListener('click', e => { if (e.target === detail) closeDetail() })
    main.inert = foot.inert = head.inert = true
    b.focus({ preventScroll: true })
  }
  function closeDetail() {
    if (!detail) return
    const from = detail.from
    detail.remove(); detail = null
    main.inert = foot.inert = head.inert = false
    from?.isConnected && from.focus({ preventScroll: true })
  }

  // ---------- keys, resize, close ----------
  window.addEventListener('keydown', e => {
    if (document.getElementById('st-ovl')?.offsetParent) return
    e.stopPropagation()   // no game hotkeys underneath
    if (e.key === 'Escape') {
      e.preventDefault()
      if (detail) closeDetail()
      else if (pack && state !== 'summary') skip()
      else close()
    } else if (e.key === ' ' || e.key === 'Enter') {
      if (e.repeat) return e.preventDefault()
      if (root.contains(e.target) && e.target.closest('button')) return   // the button does it itself
      e.preventDefault()
      if (state === 'pack') tear()
      else if (state === 'reveal' && !busy && next() >= 0) onCard(next())
    } else if (e.key === 'Tab') {
      const all = [...(detail || root).querySelectorAll('button:not([disabled])')].filter(b => b.offsetParent)
      if (!all.length) return
      const at = all.indexOf(document.activeElement)
      if (at < 0 || (e.shiftKey ? at === 0 : at === all.length - 1)) { e.preventDefault(); all[e.shiftKey ? all.length - 1 : 0].focus() }
    }
  }, { capture: true, signal })
  window.addEventListener('resize', layout, { signal })

  function close() {
    if (closed) return
    closed = true; current = null
    stopTimers(); clearParticles(); ac.abort()
    main.onpointermove = null
    root.getAnimations({ subtree: true }).forEach(a => a.cancel())
    root.remove()
    if (setup) setup.inert = wasInert
    opener?.isConnected && opener.focus?.({ preventScroll: true })
    onClose?.()
  }

  current = { close, el: root }
  showPack()
  return current
}
