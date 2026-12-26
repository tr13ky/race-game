// "Play this card from another zone: in which District?" without a pop-up. Reads G.target (kind 'district', zp:{id,name}) set by core.js chooseDistrictCard.
// Large glowing card at the left + pulsing gold District outlines; click a District or drag the card onto one.
let R = null, root = null, key = ''
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const cur = () => { const G = R && R.G, t = G && !G.sim && G.target; return t && t.kind === 'district' && t.zp && R.tgtMine() ? t : null }
const img = id => cur().zp.img

function geom(t) {
  const tb = window.__table, m = tb && tb.m; if (!m) return null
  const y0 = m.stripY + m.stripH, y1 = m.laneBottom
  return { m, y0, y1, polys: [0, 1, 2].map(i => [[m.laneL(i, y0), y0], [m.laneR(i, y0), y0], [m.laneR(i, y1), y1], [m.laneL(i, y1), y1]]) }
}
const pts = p => p.map(q => q.join(',')).join(' ')
const pick = i => { const t = cur(); if (t && t.ok.has(i)) R.pickTarget(i) }

function draw() {
  const t = cur()
  if (!t) { if (root) { root.remove(); root = null; key = '' } return }
  const g = geom(t); if (!g) { requestAnimationFrame(draw); return }
  const m = g.m, s = m.s
  const k = [t.zp.id, t.title, [...t.ok], m.W, m.H].join('|')
  if (!root) { root = document.createElement('div'); root.id = 'zp-root'; document.body.appendChild(root); key = '' }
  if (k === key) return
  key = k
  const cw = 250 * s, ch = cw / 0.714
  let svg = `<svg class="zp-svg" width="${m.W}" height="${m.H}">`
  const ok = [0, 1, 2].filter(i => t.ok.has(i))
  ok.forEach(i => { const p = g.polys[i]; svg += `<polygon class="zp-d zp-d1" data-d="${i}" points="${pts(p)}"/>` })
  svg += '</svg>'
  let h = svg
  h += `<div class="zp-card zp-c1" id="zp-card" style="left:${Math.max(12, 28 * s)}px;top:${m.H * 0.5 - ch / 2}px;width:${cw}px;height:${ch}px"><img src="${esc(img(t.zp.id))}" draggable="false"></div>`
  root.innerHTML = h
  root.querySelectorAll('[data-d]').forEach(e => e.addEventListener('click', () => pick(+e.dataset.d)))
  root.querySelectorAll('polygon').forEach(p => { p.addEventListener('pointerenter', () => p.classList.add('on')); p.addEventListener('pointerleave', () => p.classList.remove('on')) })
  const card = root.querySelector('#zp-card')
  if (card) {   // drag the floating card onto a District
    card.addEventListener('pointerdown', e => {
      e.preventDefault(); const r = card.getBoundingClientRect(), ox = e.clientX - r.left, oy = e.clientY - r.top; card.setPointerCapture(e.pointerId); card.style.transition = 'none'; let moved = false
      const mv = ev => { moved = true; card.style.left = ev.clientX - ox + 'px'; card.style.top = ev.clientY - oy + 'px'; const el = document.elementsFromPoint(ev.clientX, ev.clientY).find(x => x.dataset && x.dataset.d != null && x.tagName === 'polygon'); root.querySelectorAll('polygon').forEach(p => p.classList.toggle('on', p === el)) }
      const up = ev => { card.removeEventListener('pointermove', mv); card.removeEventListener('pointerup', up); card.style.pointerEvents = 'none'; const el = document.elementsFromPoint(ev.clientX, ev.clientY).find(x => x.tagName === 'polygon' && x.dataset.d != null); card.style.pointerEvents = ''; if (moved && el) pick(+el.dataset.d); else if (moved) { key = ''; draw() } }
      card.addEventListener('pointermove', mv); card.addEventListener('pointerup', up)
    })
  }
}

export function syncZonePlay() { if (!R) return; requestAnimationFrame(() => requestAnimationFrame(draw)) }

export function installZonePlay(RACE) {
  R = RACE
  const st = document.createElement('style')
  st.textContent = `#zp-root{position:fixed;inset:0;z-index:30;pointer-events:none;font:14px system-ui,Segoe UI,sans-serif;color:#f0e6d2}
#zp-root .zp-svg{position:absolute;left:0;top:0}
#zp-root polygon{pointer-events:all;cursor:pointer;fill:rgba(255,210,90,.04);stroke:#ffd25a;stroke-width:3}
#zp-root polygon.zp-d1{animation:zpPulse 1.1s ease-in-out infinite;fill:rgba(255,210,90,.08)}
#zp-root polygon.on{fill:rgba(255,210,90,.26)}
@keyframes zpPulse{0%,100%{stroke-opacity:.35;stroke-width:2}50%{stroke-opacity:1;stroke-width:5}}
#zp-root .zp-card{position:absolute;border-radius:10px;overflow:hidden}
#zp-root .zp-card img{width:100%;height:100%;object-fit:cover;display:block;pointer-events:none}
#zp-root .zp-c1{pointer-events:all;cursor:grab;box-shadow:0 0 0 3px #ffd25a,0 0 36px 10px rgba(255,210,90,.65);animation:zpGlow 1.4s ease-in-out infinite}
@keyframes zpGlow{50%{box-shadow:0 0 0 3px #fff0b8,0 0 52px 16px rgba(255,210,90,.9)}}`
  document.head.appendChild(st)
  window.addEventListener('resize', () => { key = ''; syncZonePlay() })
  window.addEventListener('keydown', e => { const t = cur(); if (t && t.cancel && e.key === 'Escape') { e.preventDefault(); R.pickTarget(t.back ? '__back' : null) } }, true)
}
