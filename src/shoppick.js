// Targets that sit in the shop (Hyperstition, "buy a card", "refresh a card", "play a shop card"). The engine asks for these with a
// pop-up list; here they become an ordinary table prompt: cards in a discard or purge pile are clicked there, shop cards in the shop
// drawer, with the targeting arrow. Online guests answer through the same tgtCard message (a shop card travels as SHOP + its index).
import { TONE } from './aim.js'

const SHOP = 900000000
const W = window
const G = () => W.RACE && W.RACE.G
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const prompt = () => { const g = G(), t = g && !g.sim && g.target; return t && t.okShop && W.RACE.tgtMine() ? t : null }
const isCard = v => !!v && typeof v === 'object' && v.uid != null && v.id != null && v.kind !== 'policy'

// what a list prompt points at, or null when it is a real list of options (or its targets are not all on the table / in the shop)
function targetsOf(title, options, o) {
  const g = G()
  if (!g || g.sim || !g.players || o.pick || o.pos || o.opaque) return null
  const live = options.filter(x => !x.disabled && x.value != null && x.value !== '__back')
  if (!live.length) return null
  if (o.ai?.kind === 'buy' || o.ai?.kind === 'shopPlay' || /^Refresh which shop card/.test(title)) {
    return live.every(x => Number.isInteger(x.value) && g.shop[x.value] != null) ? { cards: [], shop: live.map(x => x.value) } : null
  }
  const cards = [], shop = []
  for (const { value: c } of live) {
    if (!isCard(c)) return null
    if (c.shopIdx != null) { shop.push(c.shopIdx); continue }
    if (W.findCard(c.uid) !== c || !(W.inPlay(c) || g.players.some(p => p.discard.includes(c) || p.purged.includes(c)))) return null
    cards.push(c)
  }
  return { cards, shop }
}
const valueAt = (t, i) => t.__list?.options.find(x => !x.disabled && (x.value === i || x.value?.shopIdx === i))?.value

export function installShopPick() {
  const found = new WeakMap()      // options list -> shop indexes, until its prompt is on the table
  const choose = W.choose
  W.choose = function (title, options, o = {}) {
    const at = targetsOf(title, options, o)
    if (!at) return choose.apply(this, arguments)
    if (at.shop.length) found.set(options, at.shop)
    return choose.call(this, title, options, { ...o, pick: { cards: at.cards, src: W.CURSRC ?? undefined } })
  }
  const tgtCard = W.tgtCard
  W.tgtCard = function (uid) {
    const t = G()?.target
    if (uid >= SHOP && t?.okShop && !G().netGuest) { const v = valueAt(t, uid - SHOP); if (v != null) W.pickTarget(v); return }
    return tgtCard.apply(this, arguments)
  }

  // ---------- the shop drawer ----------
  let opened = false
  const drawer = () => document.getElementById('shopDrawer')
  const indexOf = el => +(/\((\d+)\)/.exec(el?.querySelector('.card')?.getAttribute('onclick') || '')?.[1] ?? NaN)
  const renderShop = W.renderShop
  W.renderShop = function () {
    const g = G(), list = g?.target?.__list
    if (list && found.has(list.options)) { g.target.okShop = Object.fromEntries(found.get(list.options).map(i => [i, 1])); found.delete(list.options) }
    const out = renderShop.apply(this, arguments), t = prompt()
    drawer().classList.toggle('picking', !!t)
    if (!t) {
      arrow.style.display = 'none'
      if (opened) { opened = false; if (g.phase !== 'Buy') W.toggleDrawer('shopDrawer', false) }
      return out
    }
    for (const el of document.querySelectorAll('#shopGrid .shopc')) {
      const ok = !!t.okShop[indexOf(el)]
      el.classList.remove('poor'); el.classList.add(ok ? 'can-pick' : 'no-pick')
      el.querySelectorAll('button, .tagc').forEach(x => x.remove())
    }
    const bar = document.getElementById('shopRefreshBar')
    if (bar) bar.innerHTML = `<b>${esc(t.aim?.lb === 'Play' ? 'Click the card to target, here or in a discard or purge pile.' : 'Click a card in the shop.')}</b>`
    if (!opened && !drawer().classList.contains('open')) { opened = true; W.toggleDrawer('shopDrawer', true) }
    return out
  }
  document.addEventListener('click', e => {
    const t = prompt(), el = t && e.target.closest?.('#shopGrid .shopc, #shopSlots .shopc')
    if (!el) return
    e.preventDefault(); e.stopImmediatePropagation()
    const i = el.closest('#shopGrid') ? indexOf(el) : NaN
    if (t.okShop[i]) { arrow.style.display = 'none'; W.tgtCard(SHOP + i) }
  }, true)

  // The table's arrows are drawn under the drawer, so over the drawer the arrow from the source card is drawn here.
  const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  arrow.setAttribute('id', 'shop-arrow'); arrow.style.display = 'none'
  document.body.appendChild(arrow)
  document.addEventListener('pointermove', e => {
    const t = prompt(), over = !!e.target.closest?.('#shopDrawer')
    W.__overDrawer = over
    const P = W.__table?.aim.place
    if (!t || !over || !P) { arrow.style.display = 'none'; return }
    const col = '#' + (TONE[t.aim?.tone] ?? TONE.bad).toString(16).padStart(6, '0')
    const x0 = P.x + P.w / 2, y0 = P.y + P.h, x = e.clientX, y = e.clientY
    const cx = (x0 + x) / 2, cy = Math.max(y0, y) + 40, a = Math.atan2(y - cy, x - cx)
    const head = [[x, y], [x - 22 * Math.cos(a - 0.45), y - 22 * Math.sin(a - 0.45)], [x - 22 * Math.cos(a + 0.45), y - 22 * Math.sin(a + 0.45)]]
    const d = `M${x0} ${y0} Q${cx} ${cy} ${x - 16 * Math.cos(a)} ${y - 16 * Math.sin(a)}`
    arrow.innerHTML = `<path d="${d}" fill="none" stroke="#000" stroke-opacity=".45" stroke-width="10"/><path d="${d}" fill="none" stroke="${col}" stroke-width="5"/><polygon points="${head.join(' ')}" fill="${col}"/>`
    arrow.style.display = ''
  }, true)

  const st = document.createElement('style')
  st.textContent = `#shop-arrow{position:fixed;inset:0;width:100vw;height:100vh;z-index:40;pointer-events:none}
.drawer.picking .shopc.can-pick .card{outline:3px solid #2fc6f0;box-shadow:0 0 14px 3px rgba(47,198,240,.6);cursor:crosshair}
.drawer.picking .shopc.no-pick,.drawer.picking #shopSlots{opacity:.35}`
  document.head.appendChild(st)
}
