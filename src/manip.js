// Manipulate X window (MTG Surveil style) for the Pixi table. Reads the engine's G.manip, answers with window.manipDone({discard, keep}).
// Left: tall Discard drop zone. Right: the cards in one row, BOTTOM at the left end, TOP (keep[0], the new top card) at the right. Drag to reorder or into Discard; click toggles.
let R = null, el = null, key = null, S = null, drag = null, CW = 200, sentKey = null
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

function mine(m) { const h = R.homeSeat && R.homeSeat(); return h == null || h === m.p }
function cur() { const G = R && R.G; return G && !G.sim && G.manip && G.manip.cards && G.manip.cards.length ? G.manip : null }

function sizeVars(n) {
  const w = window.innerWidth, h = window.innerHeight
  const cw = Math.max(80, Math.min(260, (h - 300) / 1.45, (w * 0.92 - 190) / Math.max(n, 3) - 18))
  CW = cw
  el.style.setProperty('--mcw', cw + 'px')
  el.style.setProperty('--mn', Math.max(1, n))
  el.style.setProperty('--mdh', (cw * 1.4 + (n > 1 ? 36 : 0)) + 'px')   // fixed Discard height: one card plus room to overlap the rest
}

function cardHTML(i, style) {
  const c = S.m.cards[i]
  return `<div class="mp-card" data-i="${i}" title="${esc(c.name)}"${style ? ` style="${style}"` : ''}><img src="${esc(c.img)}" alt="${esc(c.name)}" draggable="false"></div>`
}
function draw() {
  if (!el || !S) return
  // discard column: cards smaller, overlapped so they always fit in the row height
  const hc = CW * 1.4, H = hc + (S.m.cards.length > 1 ? 36 : 0), k = S.disc.length
  const step = k > 1 ? Math.min(hc * 0.5, (H - hc) / (k - 1)) : 0
  const disc = S.disc.map((i, p) => cardHTML(i, p ? `margin-top:${(step - hc).toFixed(1)}px` : '')).join('') || '<span class="mp-empty">Drop here</span>'
  const keep = S.keep.slice().reverse().map(i => cardHTML(i)).join('') || '<span class="mp-empty">Nothing stays on top</span>'
  el.querySelector('.mp-body').innerHTML =
    `<section class="mp-zone disc" data-zone="disc"><h4>Discard<small>${k}</small></h4><div class="mp-dcol">${disc}</div></section>` +
    `<section class="mp-zone keep" data-zone="keep"><h4 class="mp-ends"><span>Bottom</span><span>Top</span></h4><div class="mp-row">${keep}</div></section>`
}
function answer() { return { discard: S.disc.slice(), keep: S.keep.slice() } }
function done() {
  if (!S) return
  const a = answer()
  if (R.net && R.net.role === 'guest') {   // online guest: the host runs the engine; send it the answer (net.js) and wait for the next snapshot
    sentKey = key; window.netManipSend(a); close(); return
  }
  if (typeof window.manipDone === 'function') window.manipDone(a)
  // the engine clears G.manip; the observer / render hook then hides the window
  setTimeout(syncManip, 0)
}

function open(m) {
  key = m.cards.map(c => c.uid).join(',') + '|' + m.p
  const n = m.cards.length
  S = { m, keep: m.cards.map((_, i) => i), disc: [] }
  el.querySelector('.mp-title').textContent = `Manipulate ${m.n || n}`
  el.querySelector('.mp-hint').textContent = n > 1 ? 'Drag cards to reorder. Drag to Discard to put a card in your discard pile.' : 'Drag the card to Discard, or click it, to discard it.'
  sizeVars(n); draw()
  el.style.display = 'flex'; el.classList.remove('note', 'peek'); el.querySelector('.mp-view').textContent = 'View table'; document.body.classList.add('manip-on')
}
function close() {
  S = null; key = null; drag = null
  if (el) { el.style.display = 'none'; el.querySelector('.mp-body').innerHTML = '' }
  document.body.classList.remove('manip-on')
}
function note(m) {
  key = 'note'; S = null; el.classList.remove('peek')
  el.querySelector('.mp-title').textContent = 'Manipulate'
  el.querySelector('.mp-hint').textContent = ''
  el.querySelector('.mp-body').innerHTML = `<div class="mp-note">${esc(R.G.players[m.p] ? R.G.players[m.p].name : 'A player')} is manipulating their deck.</div>`
  el.style.display = 'flex'; el.classList.add('note')
}

export function syncManip() {
  if (!el || !R) return
  const m = cur()
  if (!m) { sentKey = null; if (key) close(); return }
  if (!mine(m)) { if (key !== 'note') note(m); return }
  const k = m.cards.map(c => c.uid).join(',') + '|' + m.p
  if (k === sentKey) return        // answered; waiting for the host to apply it
  if (k !== key) open(m)
}

function insertIndex(zoneEl, x, skipI) {
  const cs = [...zoneEl.querySelectorAll('.mp-card')].filter(c => +c.dataset.i !== skipI)
  let idx = 0
  for (const c of cs) { const r = c.getBoundingClientRect(); if (x > r.left + r.width / 2) idx++ }
  return idx
}
function zoneAt(x, y) {
  let best = null, bd = 1e9
  for (const z of el.querySelectorAll('.mp-zone')) {
    const r = z.getBoundingClientRect()
    const d = Math.hypot(x < r.left ? r.left - x : x > r.right ? x - r.right : 0, y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0)
    if (d < bd) { bd = d; best = z }
  }
  return best
}
function markInsert(zoneEl, idx, skipI) {
  el.querySelectorAll('.mp-ins-l,.mp-ins-r').forEach(e => e.classList.remove('mp-ins-l', 'mp-ins-r'))
  el.querySelectorAll('.mp-zone').forEach(z => z.classList.toggle('over', z === zoneEl))
  if (!zoneEl) return
  const cs = [...zoneEl.querySelectorAll('.mp-card')].filter(c => +c.dataset.i !== skipI)
  if (!cs.length || zoneEl.dataset.zone !== 'keep') return
  if (idx < cs.length) cs[idx].classList.add('mp-ins-l'); else cs[cs.length - 1].classList.add('mp-ins-r')
}
function move(i, zone, idx) {
  S.keep = S.keep.filter(k => k !== i); S.disc = S.disc.filter(k => k !== i)
  if (zone === 'keep') S.keep.splice(Math.min(idx, S.keep.length), 0, i)
  else { S.disc.push(i); S.disc.sort((a, b) => a - b) }
}

function onDown(e) {
  if (e.button !== 0 || !S) return
  const c = e.target.closest('.mp-card'); if (!c) return
  e.preventDefault()
  drag = { i: +c.dataset.i, el: c, x0: e.clientX, y0: e.clientY, moved: false, ghost: null, id: e.pointerId }
  try { el.setPointerCapture(e.pointerId) } catch (er) { /* ignore */ }
}
function onMove(e) {
  if (!drag) return
  const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0
  if (!drag.moved && Math.hypot(dx, dy) < 6) return
  if (!drag.moved) {
    drag.moved = true
    const r = drag.el.getBoundingClientRect()
    const g = drag.el.cloneNode(true); g.classList.add('mp-ghost')
    g.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;pointer-events:none;z-index:60`
    document.body.appendChild(g); drag.ghost = g; drag.r = r; drag.el.classList.add('lifted')
  }
  drag.ghost.style.transform = `translate(${dx}px,${dy}px) scale(1.06) rotate(${Math.max(-6, Math.min(6, dx / 40))}deg)`
  const z = zoneAt(e.clientX, e.clientY)
  drag.zone = z
  const vi = z ? insertIndex(z, e.clientX, drag.i) : 0   // position counted from the left; keep[] is top-first and the top is drawn on the right
  drag.idx = z ? z.querySelectorAll('.mp-card:not(.lifted)').length - vi : 0
  markInsert(z, vi, drag.i)
}
function onUp(e) {
  if (!drag) return
  const d = drag; drag = null
  try { el.releasePointerCapture(d.id) } catch (er) { /* ignore */ }
  if (d.ghost) d.ghost.remove()
  if (d.moved) { if (d.zone) move(d.i, d.zone.dataset.zone, d.zone.dataset.zone === 'keep' ? d.idx : 0) }
  else move(d.i, S.keep.includes(d.i) ? 'disc' : 'keep', S.keep.length)
  draw()
}

export function installManip(RACE) {
  R = RACE
  el = document.createElement('div'); el.id = 'manip-win'; el.style.display = 'none'
  el.innerHTML = '<button class="mp-view">View table</button><div class="mp-box"><h3 class="mp-title"></h3><p class="mp-hint"></p><div class="mp-body"></div></div><div class="mp-foot"><button class="mp-done primary">Done</button></div>'
  document.body.appendChild(el)
  el.addEventListener('pointerdown', onDown); el.addEventListener('pointermove', onMove)
  el.addEventListener('pointerup', onUp); el.addEventListener('pointercancel', onUp)
  el.querySelector('.mp-done').addEventListener('click', done)
  const vb = el.querySelector('.mp-view')
  vb.addEventListener('click', () => { const p = el.classList.toggle('peek'); vb.textContent = p ? 'Back to Manipulate' : 'View table' })
  window.addEventListener('keydown', e => { if (S && el.style.display !== 'none' && e.key === 'Enter' && !el.classList.contains('peek')) { e.preventDefault(); e.stopPropagation(); done() } }, true)
  window.addEventListener('resize', () => { if (S) sizeVars(S.m.cards.length) })
  const m = document.getElementById('modal'); if (m) new MutationObserver(() => syncManip()).observe(m, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] })
  syncManip()
}
