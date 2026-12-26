// Prompts the engine asks with a pop-up list although everything on it can be seen: shop cards (Hyperstition, "buy a card",
// "refresh a card", "play a shop card"), "move several cards and/or corporations" (Bureaucrat), a leftover vote for an Entrenched
// card. Here they become an ordinary table prompt with the targeting arrow: units and corporations are clicked on the table, pile
// cards in their pile, shop cards in the shop drawer. Online guests answer with the usual messages (a shop card travels as SHOP + its
// index). A list stays only when something on it cannot be shown (hand, deck, Classified) or it is a real choice between options.
import { TONE } from './aim.js'
import { askingX } from './aimstate.js'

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
    if ((0, eval)('findCard')(c.uid) !== c || !((0, eval)('inPlay')(c) || g.players.some(p => p.discard.includes(c) || p.purged.includes(c)))) return null
    cards.push(c)
  }
  return { cards, shop }
}
const valueAt = (t, i) => t.__list?.options.find(x => !x.disabled && (x.value === i || x.value?.shopIdx === i))?.value

// "pick target i of n to move": the options are only labels and positions. Rebuild the list the way engine.js (moveDistrict) built
// it, and use it only if every label comes out identical; `vals` says which position each card or corporation stands for.
const moved = new WeakMap()      // ability run -> what it has picked already
function multiTargets(title, options) {
  const n = /: pick target (\d+) of \d+ to move$/.exec(title), x = n && askingX(), s = x?.prim
  if (!s?.multi) return null
  if (n[1] === '1' || !moved.has(x)) moved.set(x, new Set())
  const g = G(), done = moved.get(x), esc_ = (0, eval)('esc'), lbl = (0, eval)('corpLbl')
  const f = (0, eval)('tgtFilter')(x, s.tgt || { kind: 'card', where: 'any', owner: 'any' })
  const items = [
    ...(0, eval)('allInPlay')().filter(c => f(c) && !done.has(c)).map(c => ({ c, label: `${esc_(W.RACE.def(c).name)} <span class="muted">(${esc_(g.players[c.owner].name)}, ${esc_(g.districts[(0, eval)('districtOf')(c)].name)})</span>` })),
    ...(s.corps === false ? [] : (0, eval)('corpList')(x, {}).filter(o => !done.has(o.k)).map(o => ({ o, label: `Corporation <span class="muted">(${esc_(lbl(o))})</span>` })))]
  const live = options.filter(o => typeof o.value === 'number')
  if (live.length !== items.length || !live.every((o, i) => o.value === i && o.label === items[i].label)) return null
  const cards = [], corps = [], vals = []
  items.forEach((it, i) => { if (it.c) cards.push(it.c); else { corps.push([it.o.di, it.o.D.corps.indexOf(it.o.k)]); vals.push(i) } })
  const answer = v => {
    if (v == null || v === '__back' || (typeof v === 'number' && !vals.includes(v))) return v   // None, or Cancel ('__back')
    const i = typeof v === 'number' ? v : items.findIndex(it => it.c === v)
    done.add(items[i].c || items[i].o.k)
    return i
  }
  return { cards, shop: [], corps, vals, answer }
}

// Buying goes round the table one card at a time, and between two of your buys the step is idle or someone else's: the table (hud.js)
// asks to close the shop there. It stays open for as long as you can still buy this turn.
function stillBuying() {
  const g = G(); if (!g || g.over || g.phase !== 'Buy') return false
  const me = g.players[W.RACE.homeSeat() ?? g.viewer]; if (!me || me.ai) return false
  const turn = g.log.findIndex(l => /^\u2014 Turn /.test(l))      // newest first
  if (g.log.slice(0, turn).some(l => l === me.name + ' passes.' || l === me.name + ' pass.')) return false
  const price = (0, eval)('shopCost'), card = (0, eval)('C')
  return g.shop.some(id => price(id) <= me.money) || g.districts.some((d, i) => (0, eval)('slotRule')(i).buy && (0, eval)('slotCtl')(i) === me.idx && (d.slot || []).some(id => card(id).cost <= me.money))
}

export function installBoardPick() {
  const toggle = W.RACE.toggleDrawer
  let held = false
  W.RACE.toggleDrawer = function (id, open) {
    if (id === 'shopDrawer') { held = open === false && stillBuying(); if (held) return }
    return toggle.apply(this, arguments)
  }
  const found = new WeakMap()      // options list -> shop indexes, until its prompt is on the table
  const choose = W.choose
  W.choose = function (title, options, o = {}) {
    const g = G(), live = g && !g.sim && !g.tutorial && !o.pick   // the tutorial's steps expect the lists
    const at = live && (multiTargets(title, options) || targetsOf(title, options, o))
    if (!at) return choose.apply(this, arguments)
    if (at.shop.length) found.set(options, at.shop)
    const pick = { cards: at.cards, src: W.CURSRC ?? undefined, ...(at.corps ? { corps: at.corps, corpVals: at.vals } : {}) }
    const asked = choose.call(this, title, options, { ...o, pick })
    return at.answer ? asked.then(at.answer) : asked
  }
  const tgtCard = W.tgtCard
  W.tgtCard = function (uid) {
    const t = G()?.target
    if (uid >= SHOP && t?.okShop && !G().netGuest) { const v = valueAt(t, uid - SHOP); if (v != null) W.pickTarget(v); return }
    return tgtCard.apply(this, arguments)
  }
  W.RACE.tgtCard = W.tgtCard

  const pickTarget = W.pickTarget
  W.pickTarget = function (v) {
    const t = G()?.target
    if (v == null && W.__fromGuest && t?.okShop && !t.cancel && !t.optional) v = valueAt(t, +Object.keys(t.okShop)[0]) ?? v
    return pickTarget.call(this, v)
  }

  // ---------- the shop drawer ----------
  let opened = false
  const drawer = () => document.getElementById('shopDrawer')
  const indexOf = el => +(/\((\d+)\)/.exec(el?.querySelector('.card')?.getAttribute('onclick') || '')?.[1] ?? NaN)
  const renderShop = W.renderShop
  W.renderShop = function () {
    const g = G(), list = g?.target?.__list
    if (list && found.has(list.options)) {      // shop cards also count among the prompt's cards, so whatever answers a card prompt can answer this one
      const at = found.get(list.options); found.delete(list.options)
      g.target.okShop = Object.fromEntries(at.map(i => [i, 1])); for (const i of at) g.target.ok.add(SHOP + i)
      W.renderBanner()      // it was drawn before the prompt was known to be a shop pick
    }
    const out = renderShop.apply(this, arguments), t = prompt()
    if (held && !stillBuying()) { held = false; toggle('shopDrawer', false) }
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
