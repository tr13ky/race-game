// The card side of the campaign editor: decks, card picks, shops, random slots, the card picker, policies and voice lines.
// cardForms(E) : E has CARDS, modal, say, changed and flash (the tile to light up after a change).
import * as D from './data.js'
import { h, btn, img, select, stepper } from './editor-dom.js'

const W = window
export const ICON = { money: 'icons/money.png', vote: 'icons/vote.png', pop: 'icons/pop.png', atk: 'icons/atk.png', corp: 'icons/corp.png' }
const DISTRICTS = ['Capital', 'Heartland', 'Coast']
export const EVENT_LABEL = {
  intro: 'When the fight starts', lay: 'While placing cards', reveal: 'When cards are revealed', activate: 'When using abilities',
  election: 'At the election', buy: 'When shopping', turn2: 'Start of turn 2', turn3: 'Start of turn 3', bonus: 'Popularity bonus to place', win: 'If you win', lose: 'If you lose',
}

export function cardForms(E) {
  const { CARDS, POLICIES, PFAC } = E

  // ---------- cards ----------
  function cardFace(parent, id) {
    const d = Object.hasOwn(CARDS, id) ? CARDS[id] : null
    const box = h('div', 'ce-art', parent)
    const words = () => { box.classList.add('noart'); box.textContent = d ? d.name : `Unknown card: ${id}` }
    if (d?.img) img('', box, d.img, d.name).onerror = words
    else words()
    return box
  }
  function randomFace(parent, entry, opponent, onChange) {
    const f = entry.random
    const box = h('div', 'ce-art ce-random', parent)
    h('b', '', box, '?'); h('span', '', box, 'Random card')
    const set = (k, v) => { if (v === '') delete f[k]; else f[k] = k === 'cost' ? +v : v; onChange() }
    const costs = [...new Set(Object.values(CARDS).filter(c => c.cost != null && !c.token && !c.retired).map(c => c.cost))].sort((a, b) => a - b)
    select('', box, [['', 'Any cost'], ...costs.map(c => [String(c), `Cost ${c}`])], f.cost === undefined ? '' : String(f.cost), v => set('cost', v), 'Random card cost')
    const type = select('', box, [['', 'Any type'], ...D.FACTIONS.map(x => [x, x])], f.path ? '' : f.faction || '', v => set('faction', v), 'Random card type')
    type.disabled = !!f.path
    if (f.path) type.options[0].textContent = 'Path type'
    const follow = h('label', 'ce-follow', box); follow.title = "The type depends on what the player has done: more Fascist points, more Fascist cards"
    const tick = h('input', '', follow); tick.type = 'checkbox'; tick.checked = !!f.path; tick.dataset.a = 'path'
    h('span', '', follow, "Follow the player's path")
    tick.onchange = () => { if (tick.checked) { f.path = true; delete f.faction } else delete f.path; onChange() }
    const pool = D.poolFor(f, { CARDS, opponent })
    const n = btn('ce-count' + (pool.length ? '' : ' none'), box, pool.length ? `${pool.length} possible` : 'Nothing matches', () => showPool(f, pool), 'See which cards this can be')
    n.disabled = !pool.length
  }
  function showPool(f, pool) {
    const m = E.modal(f.path ? 'Any of these, weighted towards the path the player is on' : `A ${D.describeRandom(f)} can be any of these`, { wide: true })
    const grid = h('div', 'ce-grid', m.body)
    for (const id of pool) { const b = btn('ce-cell', grid, null, () => zoom(id), CARDS[id].name); cardFace(b, id); h('span', 'ce-name', b, CARDS[id].name) }
  }
  function zoom(id) {
    const m = E.modal(D.cardName(id, CARDS))
    cardFace(m.body, id).classList.add('zoom')
  }

  // A deck: copies of the same card share a tile with a counter; each random slot has its own.
  function deckEditor(sec, deck, { key, what, opponent = false }) {
    // the folding header already counts the cards
    const total = sec.head || h('div', 'ce-total', sec, `${deck.length} ${deck.length === 1 ? 'card' : 'cards'}`)
    total.dataset.total = key
    const row = h('div', 'ce-cards', sec)
    const groups = []
    deck.forEach((e, i) => {
      const g = typeof e === 'string' && groups.find(x => x.e === e)
      if (g) g.at.push(i)
      else groups.push({ e, at: [i] })
    })
    for (const g of groups) {
      const tile = h('div', 'ce-tile', row)
      if (typeof g.e === 'string') {
        tile.dataset.card = g.e
        if (E.flash === `${key}:${g.e}`) tile.classList.add('new')
        const b = btn('ce-face-btn', tile, null, () => picker({
          title: `Swap ${D.cardName(g.e, CARDS)} for`, opponent, once: true, add: id => { for (const i of g.at) deck[i] = id; E.flash = `${key}:${id}`; E.changed() },
        }), `${D.cardName(g.e, CARDS)}: click to swap`)
        cardFace(b, g.e)
        h('span', 'ce-name', tile, D.cardName(g.e, CARDS))
        const c = h('div', 'ce-step', tile)
        btn('', c, '\u2212', () => { deck.splice(g.at[g.at.length - 1], 1); E.changed() }, `One less ${D.cardName(g.e, CARDS)}`)
        h('output', '', c, `\u00d7${g.at.length}`)
        btn('', c, '+', () => { deck.splice(g.at[g.at.length - 1] + 1, 0, g.e); E.changed() }, `One more ${D.cardName(g.e, CARDS)}`)
      } else {
        tile.dataset.random = '1'
        if (E.flash === `${key}:random` && g.at[0] === deck.length - 1) tile.classList.add('new')
        randomFace(tile, g.e, opponent, () => E.changed())
        h('span', 'ce-name', tile, 'Rolled at the fight')
        btn('ce-btn small', tile, 'Remove', () => { deck.splice(g.at[0], 1); E.changed() })
      }
    }
    addTiles(row, {
      what, onCard: () => picker({
        title: `Add cards to ${what}`, opponent, count: id => deck.filter(e => e === id).length,
        add: id => { deck.push(id); E.flash = `${key}:${id}`; E.changed() },
      }), onRandom: () => { deck.push({ random: { cost: 1 } }); E.flash = `${key}:random`; E.changed() },
    })
  }

  // The pick and the shop: one tile per slot, in order.
  function slotRow(sec, items, { key, what, get, set, make, priced = false }) {
    const row = h('div', 'ce-cards', sec)
    items.forEach((item, i) => {
      const e = get(item)
      const tile = h('div', 'ce-tile', row)
      if (E.flash === `${key}:${i}`) tile.classList.add('new')
      if (typeof e === 'string') {
        tile.dataset.card = e
        const b = btn('ce-face-btn', tile, null, () => picker({ title: `Swap ${D.cardName(e, CARDS)} for`, once: true, add: id => { set(i, id); E.flash = `${key}:${i}`; E.changed() } }),
          `${D.cardName(e, CARDS)}: click to swap`)
        cardFace(b, e)
        h('span', 'ce-name', tile, D.cardName(e, CARDS))
      } else {
        tile.dataset.random = '1'
        randomFace(tile, e, false, () => E.changed())
        h('span', 'ce-name', tile, 'Rolled at the fight')
      }
      if (priced) priceControl(tile, item)
      btn('ce-btn small', tile, 'Remove', () => { items.splice(i, 1); E.changed() })
    })
    addTiles(row, {
      what,
      onCard: () => picker({ title: `Add cards to ${what}`, count: id => items.filter(x => get(x) === id).length, add: id => { items.push(make(id)); E.flash = `${key}:${items.length - 1}`; E.changed() } }),
      onRandom: () => { items.push(make({ random: { cost: 1 } })); E.flash = `${key}:${items.length - 1}`; E.changed() },
    })
  }
  function priceControl(tile, slot) {
    const box = h('div', 'ce-price', tile)
    const usual = D.priceOf({ card: slot.card }, CARDS), own = slot.price !== undefined
    const value = own ? slot.price : usual
    img('ce-ic', box, ICON.money, 'price')
    const put = v => { if (v === usual) delete slot.price; else slot.price = v; E.changed() }
    if (value === null) {   // a random card without its own price
      btn('ce-btn small', box, 'Card price', () => { slot.price = slot.card.random.cost ?? 1; E.changed() }, 'Set a fixed price for this slot')
      return
    }
    stepper(box, value, { min: 0, max: 99, label: 'price', onChange: put })
    if (own) btn('ce-link', box, 'usual', () => { delete slot.price; E.changed() }, 'Back to the usual price')
  }
  function addTiles(row, { what, onCard, onRandom }) {
    const add = h('div', 'ce-tile ce-addtile', row)
    const a = btn('ce-add', add, null, onCard, `Add a card to ${what}`); a.dataset.a = 'add-card'
    h('b', '', a, '+'); h('span', '', a, 'Add card')
    const r = btn('ce-add dice', add, null, onRandom, `Add a random card to ${what}`); r.dataset.a = 'add-random'
    h('b', '', r, '?'); h('span', '', r, '+ Random card')
  }

  // ---------- card picker ----------
  const filters = { q: '', cost: '', faction: '' }
  function picker({ title, add, count, once = false, opponent = false }) {
    const m = E.modal(title, { wide: true })
    const bar = h('div', 'ce-bar', m.body)
    const search = h('input', '', bar); search.type = 'search'; search.placeholder = 'Search by name'; search.value = filters.q; search.setAttribute('aria-label', 'Search by name')
    const costs = h('div', 'ce-seg', bar)
    const ids = Object.keys(CARDS).filter(id => !CARDS[id].token && !CARDS[id].retired && !/back/i.test(id)).sort((a, b) => (CARDS[a].cost ?? 99) - (CARDS[b].cost ?? 99) || CARDS[a].name.localeCompare(CARDS[b].name))
    const values = [...new Set(ids.map(id => CARDS[id].cost).filter(c => c != null))].sort((a, b) => a - b)
    const costBtns = [['', 'Any cost'], ...values.map(c => [String(c), String(c)])].map(([v, t]) => {
      const b = btn('', costs, t, () => { filters.cost = v; apply() }); b.dataset.cost = v
      return b
    })
    select('', bar, [['', 'Any type'], ...D.FACTIONS.map(x => [x, x])], filters.faction, v => { filters.faction = v; apply() }, 'Card type')
    const shown = h('span', 'ce-shown', bar)
    if (!once) btn('ce-btn go', bar, 'Done', m.close).dataset.a = 'done'
    const grid = h('div', 'ce-grid', m.body)
    const cells = ids.map(id => {
      const el = btn('ce-cell', grid, null, () => {
        add(id)
        if (once) m.close()
        else { mark(); E.say(`Added ${D.cardName(id, CARDS)}.`); el.classList.remove('new'); void el.offsetWidth; el.classList.add('new') }
      }, CARDS[id].name)
      el.dataset.card = id
      cardFace(el, id).querySelector('img')?.setAttribute('loading', 'lazy')
      h('span', 'ce-name', el, CARDS[id].name)
      if (opponent && D.SHOP_CARDS.includes(id)) h('small', '', el, 'uses the shop')
      const n = h('i', 'ce-have', el)
      return { id, el, n }
    })
    function mark() { if (count) for (const c of cells) { const n = count(c.id); c.n.textContent = `\u00d7${n}`; c.n.hidden = !n } else for (const c of cells) c.n.hidden = true }
    function apply() {
      let n = 0
      const q = filters.q.trim().toLowerCase()
      for (const c of cells) {
        const d = CARDS[c.id]
        const vis = (!q || d.name.toLowerCase().includes(q)) && (filters.cost === '' || d.cost === +filters.cost) && (!filters.faction || d.factions.includes(filters.faction))
        c.el.hidden = !vis; if (vis) n++
      }
      for (const b of costBtns) b.setAttribute('aria-pressed', String(b.dataset.cost === filters.cost))
      shown.textContent = `${n} ${n === 1 ? 'card' : 'cards'}`
    }
    search.oninput = () => { filters.q = search.value; apply() }
    mark(); apply(); search.focus()
  }

  // ---------- policies ----------
  const colour = f => PFAC[f]?.bg || '#f1eee6'
  function words(parent, text) {   // policy text with {money} {vote} ... as icons
    String(text).split(/\{(\w+)\}/).forEach((part, i) => {
      if (i % 2 && ICON[part]) img('ce-ic', parent, ICON[part], part)
      else if (part) parent.append(part)
    })
  }
  function policyFace(parent, value) {
    const box = h('div', 'ce-policy', parent)
    if (value === null) { box.classList.add('none'); h('span', '', box, 'No policy') }
    else if (D.isRandom(value)) { box.classList.add('random'); if (value.random.faction) box.style.background = colour(value.random.faction); h('b', '', box, '?'); h('span', '', box, value.random.path ? "Random policy from the player's path" : `Random ${value.random.faction || ''} policy`) }
    else {
      const p = POLICIES[value - 1]
      if (!p) { box.classList.add('none'); h('span', '', box, `Unknown policy ${value}`); return box }
      box.style.background = colour(p.f)
      h('small', '', box, p.f)
      words(h('span', '', box), p.text)
    }
    return box
  }
  function drawPolicies(s, r, p) {
    const row = h('div', 'ce-districts', s)
    DISTRICTS.forEach((name, i) => {
      const col = h('div', 'ce-district', row)
      h('h4', '', col, name)
      const b = btn('ce-face-btn', col, null, () => pickPolicy(`Policy in the ${name}`, p, r.policies[i], v => { r.policies[i] = v; E.changed() }), `${name}: choose policy`)
      b.dataset.district = i
      policyFace(b, r.policies[i])
    })
    const f = h('label', 'ce-field full', s); h('span', '', f, 'Why this policy fits (shown to the player)')
    const note = h('input', '', f); note.value = r.policyNote
    note.oninput = () => { r.policyNote = note.value; E.changed({ redraw: false, coalesce: 'note' }) }
  }
  function pickPolicy(title, p, value, done) {
    const m = E.modal(title, { wide: true })
    const grid = h('div', 'ce-policies', m.body)
    const choice = (v, tag) => {
      const b = btn('ce-face-btn' + (JSON.stringify(v) === JSON.stringify(value) ? ' on' : ''), grid, null, () => { m.close(); done(v) })
      b.dataset.policy = JSON.stringify(v)
      const face = policyFace(b, v)
      if (tag) h('em', '', face, tag)
    }
    choice(null)
    choice({ random: {} })
    choice({ random: { path: true } })
    for (const f of D.POLICY_FACTIONS) choice({ random: { faction: f } })
    const order = [...D.POLICY_IDS].sort((a, b) => p.policy.includes(b) - p.policy.includes(a) || a - b)
    for (const id of order) choice(id, p.policy.includes(id) ? `Suggested for ${p.name}` : '')
  }

  // ---------- voice lines ----------
  function drawLines(s, r) {
    const grid = h('div', 'ce-lines', s)
    for (const ev of D.EVENTS) {
      const box = h('div', 'ce-line', grid)
      const head = h('div', 'ce-lhead', box)
      h('b', '', head, EVENT_LABEL[ev])
      const count = h('small', '', head)
      const listen = btn('ce-link', head, 'Listen', () => {
        if (!W.speechSynthesis) return E.say('This browser cannot read aloud.', true)
        W.speechSynthesis.cancel(); W.speechSynthesis.speak(new SpeechSynthesisUtterance(t.value))
      }, `Read "${EVENT_LABEL[ev]}" aloud`)
      const t = h('textarea', '', box); t.value = r.lines[ev] || ''; t.rows = 3; t.dataset.line = ev; t.setAttribute('aria-label', EVENT_LABEL[ev])
      const measure = () => {
        const n = t.value.trim() ? t.value.trim().split(/\s+/).length : 0
        count.textContent = n ? `${n} words` : 'silent'; count.classList.toggle('long', n > 25); listen.disabled = !n
      }
      t.oninput = () => { r.lines[ev] = t.value; measure(); E.changed({ redraw: false, coalesce: 'line:' + ev }) }
      measure()
    }
  }

  return { cardFace, deckEditor, slotRow, picker, drawPolicies, drawLines, zoom }
}
