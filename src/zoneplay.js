// "Play this card from another zone: in which District?" without a pop-up. Reads G.target (kind 'district', zp:{id,name}) set by core.js chooseDistrictCard.
// Three looks, chosen with window.RACE_ZONEPLAY = 1|2|3 or ?zp=N (default 1):
//  1 floating card with a glow at the left + pulsing gold District outlines labelled "Play here"; click a District or drag the card onto one
//  2 the card follows the cursor; Districts tint full-panel as you hover; click to drop
//  3 a translucent ghost of the card in each legal District's lane; click a ghost (or the District) to play it there
let R = null, root = null, key = '', mx = 0, my = 0, hov = -1
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const variant = () => { const q = +new URLSearchParams(location.search).get('zp'); const v = +window.RACE_ZONEPLAY || q || 1; return v >= 1 && v <= 3 ? v : 1 }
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
  const v = variant(), m = g.m, s = m.s
  const k = [v, t.zp.id, t.title, [...t.ok], m.W, m.H].join('|')
  if (!root) { root = document.createElement('div'); root.id = 'zp-root'; document.body.appendChild(root); key = '' }
  if (k === key) return
  key = k
  const cw = (v === 3 ? 150 : v === 2 ? 190 : 250) * s, ch = cw / 0.714
  let svg = `<svg class="zp-svg" width="${m.W}" height="${m.H}">`
  const ok = [0, 1, 2].filter(i => t.ok.has(i))
  ok.forEach(i => { const p = g.polys[i]; svg += `<polygon class="zp-d zp-d${v}" data-d="${i}" points="${pts(p)}"/>` })
  svg += '</svg>'
  let h = svg
  const cx = i => m.laneC(i, g.y0 + (g.y1 - g.y0) * 0.45), cy = g.y0 + (g.y1 - g.y0) * 0.45
  if (v === 1) {
    ok.forEach(i => { h += `<div class="zp-lbl" style="left:${cx(i)}px;top:${cy}px">Play here</div>` })
    h += `<div class="zp-card zp-c1" id="zp-card" style="left:${Math.max(12, 28 * s)}px;top:${m.H * 0.5 - ch / 2}px;width:${cw}px;height:${ch}px"><img src="${esc(img(t.zp.id))}" draggable="false"></div><div class="zp-cap" style="left:${Math.max(12, 28 * s)}px;top:${m.H * 0.5 + ch / 2 + 8}px;width:${cw}px">${esc(t.zp.name)}<br><small>Click a gold District or drag the card onto one</small></div>`
  } else if (v === 2) {
    h += `<div class="zp-card zp-c2" id="zp-card" style="width:${cw}px;height:${ch}px;left:${mx}px;top:${my}px"><img src="${esc(img(t.zp.id))}" draggable="false"></div><div class="zp-hint">Click a lit District to drop ${esc(t.zp.name)} there</div>`
  } else {
    ok.forEach(i => { h += `<div class="zp-card zp-c3" data-d="${i}" style="left:${cx(i) - cw / 2}px;top:${cy - ch / 2}px;width:${cw}px;height:${ch}px"><img src="${esc(img(t.zp.id))}" draggable="false"><span>Play here</span></div>` })
    const sw = 96 * s
    h += `<div class="zp-card zp-c3src" id="zp-card" title="${esc(t.zp.name)}" style="left:${Math.max(12, 28 * s)}px;top:${m.H * 0.5 - sw / 0.714 / 2}px;width:${sw}px;height:${sw / 0.714}px"><img src="${esc(img(t.zp.id))}" draggable="false"></div><div class="zp-cap" style="left:${Math.max(12, 28 * s)}px;top:${m.H * 0.5 + sw / 0.714 / 2 + 8}px;width:${sw}px">${esc(t.zp.name)}</div>`
  }
  root.innerHTML = h
  root.querySelectorAll('[data-d]').forEach(e => e.addEventListener('click', () => pick(+e.dataset.d)))
  const hl = e => { const d = +e.currentTarget.dataset.d; hov = d; root.querySelectorAll('polygon').forEach(p => p.classList.toggle('on', +p.dataset.d === d)) }
  root.querySelectorAll('polygon').forEach(p => { p.addEventListener('pointerenter', hl); p.addEventListener('pointerleave', () => { hov = -1; p.classList.remove('on') }) })
  root.querySelectorAll('.zp-c3').forEach(e => { e.addEventListener('pointerenter', () => root.querySelector(`polygon[data-d="${e.dataset.d}"]`).classList.add('on')); e.addEventListener('pointerleave', () => root.querySelector(`polygon[data-d="${e.dataset.d}"]`).classList.remove('on')) })
  const card = root.querySelector('#zp-card')
  if (v === 1 && card) {   // drag the floating card onto a District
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
#zp-root polygon.zp-d2{stroke-width:2;stroke-opacity:.55;fill:rgba(63,230,216,.04)}
#zp-root polygon.zp-d2.on{fill:rgba(63,230,216,.34);stroke:#7ff3ea;stroke-opacity:1;stroke-width:4}
#zp-root polygon.zp-d3{stroke-dasharray:10 7;stroke-width:2;fill:rgba(255,255,255,.03)}
#zp-root polygon.on{fill:rgba(255,210,90,.26)}
@keyframes zpPulse{0%,100%{stroke-opacity:.35;stroke-width:2}50%{stroke-opacity:1;stroke-width:5}}
#zp-root .zp-lbl{position:absolute;transform:translate(-50%,-50%);background:#ffd25a;color:#2a1c06;font-weight:800;padding:5px 14px;border-radius:14px;pointer-events:none;box-shadow:0 2px 10px #000a}
#zp-root .zp-card{position:absolute;border-radius:10px;overflow:hidden}
#zp-root .zp-card img{width:100%;height:100%;object-fit:cover;display:block;pointer-events:none}
#zp-root .zp-c1{pointer-events:all;cursor:grab;box-shadow:0 0 0 3px #ffd25a,0 0 36px 10px rgba(255,210,90,.65);animation:zpGlow 1.4s ease-in-out infinite}
@keyframes zpGlow{50%{box-shadow:0 0 0 3px #fff0b8,0 0 52px 16px rgba(255,210,90,.9)}}
#zp-root .zp-c2{transform:translate(-50%,-50%) rotate(-4deg);box-shadow:0 14px 34px #000c;opacity:.95;z-index:3}
#zp-root .zp-c3{opacity:.55;pointer-events:all;cursor:pointer;transform:translate(0,0);outline:2px dashed #ffd25a;transition:opacity .12s}
#zp-root .zp-c3:hover{opacity:.92;outline-style:solid}
#zp-root .zp-c3 span{position:absolute;left:0;right:0;bottom:6px;text-align:center;font-weight:800;color:#ffd25a;text-shadow:0 1px 4px #000}
#zp-root .zp-c3src{pointer-events:all;box-shadow:0 4px 14px #000a;transition:transform .15s;transform-origin:left center}
#zp-root .zp-c3src:hover{transform:scale(2.6);z-index:5}
#zp-root .zp-cap{position:absolute;text-align:center;font-weight:700;text-shadow:0 1px 4px #000}
#zp-root .zp-cap small{font-weight:400;opacity:.8}
#zp-root .zp-hint{position:absolute;left:50%;top:14px;transform:translateX(-50%);background:#1d150eee;border:1px solid #8a6a32;border-radius:10px;padding:6px 14px}`
  document.head.appendChild(st)
  window.addEventListener('pointermove', e => { mx = e.clientX; my = e.clientY; const c = root && variant() === 2 && root.querySelector('#zp-card'); if (c) { c.style.left = mx + 'px'; c.style.top = my + 'px' } })
  window.addEventListener('resize', () => { key = ''; syncZonePlay() })
  window.addEventListener('keydown', e => { const t = cur(); if (t && t.cancel && e.key === 'Escape') { e.preventDefault(); R.pickTarget(null) } }, true)
}
