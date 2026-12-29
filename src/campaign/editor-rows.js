// The sentence-like rows of the editor: what a way out changes ("Add 1 Fascist points"), when something is allowed
// ("Only if losses is at least 3") and where it goes. Everything is picked from dropdowns.
import * as D from './data.js'
import { h, btn, select } from './editor-dom.js'

export const PATHS = ['Corporate', 'Foreigner', 'Progressive', 'Fascist', 'Conspiracy']
export const OPS = [['>=', 'is at least'], ['<=', 'is at most'], ['=', 'is exactly']]

function number(parent, value, label, onInput, { min = -999, max = 999 } = {}) {
  const i = h('input', 'ce-num', parent); i.type = 'number'; i.value = value; i.min = min; i.max = max; i.step = 1
  i.setAttribute('aria-label', label); i.title = label
  i.oninput = () => { const v = Math.round(+i.value); if (i.value !== '' && Number.isFinite(v)) onInput(Math.max(min, Math.min(max, v))) }
  return i
}
const word = (parent, text) => h('span', 'ce-word', parent, text)

// ---------- counters ----------
// a dropdown of the player's own counters, with "New counter..."
function counterSelect(E, parent, value, onPick) {
  const names = [...new Set([...(E.data.counters || []), ...(value ? [value] : [])])]
  select('', parent, [...(value ? [] : [['', 'Choose a counter']]), ...names.map(n => [n, n]), ['\u0000new', 'New counter\u2026']], value || '', v => {
    if (v !== '\u0000new') return onPick(v)
    E.askName('New counter', 'A number the story keeps track of, for example "Bribes taken".', '', name => {
      E.data.counters ||= []
      if (!E.data.counters.includes(name)) E.data.counters.push(name)
      onPick(name)
    }, () => E.redraw())
  }, 'Counter')
}

// ---------- effects ----------
const KINDS = [['points', 'Path points'], ['counter', 'A counter'], ['money', 'Money'], ['card', 'Add a card to the deck'], ['purge', 'Purge cards (player picks)'], ['resetDeck', 'Restart a deck']]
// which deck a change or a check is about. Only asked when the player has more than one.
function deckSelect(E, parent, value, onPick, usual = 'the deck last played') {
  const gone = value && !D.deckById(E.data, value)
  const options = [...(usual ? [['', usual]] : []), ...D.playerDecks(E.data).map(d => [d.id, d.name]), ...(gone ? [[value, 'A deck that was deleted']] : [])]
  return select('ce-deckpick', parent, options, value || '', onPick, 'Which deck')
}
function deckChoice(E, row, holder, before) {
  if (!D.hasDecks(E.data)) return
  word(row, before)
  deckSelect(E, row, holder.deck, v => { if (v) holder.deck = v; else delete holder.deck; E.changed() })
}
const kindOf = e => KINDS.map(k => k[0]).find(k => e[k] !== undefined) || ''
function freshEffect(E, kind) {
  if (kind === 'points') return { points: { faction: 'Corporate', n: 1 } }
  if (kind === 'counter') return { counter: { name: E.data.counters?.[0] || '', n: 1 } }
  if (kind === 'money') return { money: 1 }
  if (kind === 'card') return { card: 'voter' }
  if (kind === 'resetDeck') return { resetDeck: D.MAIN }
  return { purge: { n: 1 } }
}
export function effectRows(E, parent, holder, key) {
  const box = h('div', 'ce-effects', parent)
  const list = holder.effects || []
  const typing = k => () => E.changed({ redraw: false, coalesce: `${key}:${k}` })
  list.forEach((e, i) => {
    const row = h('div', 'ce-sentence', box); row.dataset.effect = kindOf(e)
    const kind = kindOf(e)
    if (kind === 'points') {
      word(row, 'Add')
      number(row, e.points.n, 'How many points', v => { e.points.n = v; typing(i)() })
      select('', row, PATHS.map(f => [f, f]), e.points.faction, v => { e.points.faction = v; E.changed() }, 'Path')
      word(row, 'points')
    } else if (kind === 'counter') {
      word(row, 'Add')
      number(row, e.counter.n, 'How much', v => { e.counter.n = v; typing(i)() })
      word(row, 'to')
      counterSelect(E, row, e.counter.name, v => { e.counter.name = v; E.changed() })
    } else if (kind === 'money') {
      word(row, 'Money changes by')
      number(row, e.money, 'Money', v => { e.money = v; typing(i)() })
    } else if (kind === 'card') {
      word(row, 'Add to the deck:')
      if (typeof e.card === 'string') {
        const b = btn('ce-btn small', row, D.cardName(e.card, E.CARDS), () => E.cards.picker({ title: 'Add which card?', once: true, add: id => { e.card = id; E.changed() } }))
        b.dataset.a = 'pick-card'
        btn('ce-link', row, 'make it random', () => { e.card = { random: { cost: 1 } }; E.changed() })
      } else {
        const f = e.card.random
        const set = (k, v) => { if (v === '') delete f[k]; else f[k] = k === 'cost' ? +v : v; E.changed() }
        word(row, 'a random')
        const costs = [...new Set(Object.values(E.CARDS).filter(c => c.cost != null && !c.token).map(c => c.cost))].sort((a, b) => a - b)
        select('', row, [['', 'any cost'], ...costs.map(c => [String(c), `cost ${c}`])], f.cost === undefined ? '' : String(f.cost), v => set('cost', v), 'Random card cost')
        select('', row, [['', 'any type'], ['\u0000path', "of the player's path"], ...D.FACTIONS.map(x => [x, x])], f.path ? '\u0000path' : f.faction || '', v => {
          if (v === '\u0000path') { f.path = true; delete f.faction; E.changed() } else { delete f.path; set('faction', v) }
        }, 'Random card type')
        btn('ce-link', row, 'one card instead', () => { e.card = 'voter'; E.changed() })
      }
      deckChoice(E, row, e, 'to')
    } else if (kind === 'resetDeck') {
      word(row, 'Put')
      deckSelect(E, row, e.resetDeck, v => { e.resetDeck = v; E.changed() }, null)
      word(row, 'back to its starting cards')
    } else if (kind === 'purge') {
      word(row, 'The player purges')
      number(row, e.purge.n, 'How many cards', v => { e.purge.n = v; typing(i)() }, { min: 1, max: 20 })
      word(row, 'card(s) of their choice')
      deckChoice(E, row, e, 'from')
    } else word(row, 'Unknown change')
    btn('ce-del', row, '\u00d7', () => { list.splice(i, 1); E.changed() }, 'Remove this change')
  })
  const kinds = KINDS.filter(([k]) => k !== 'resetDeck' || D.hasDecks(E.data))
  const add = select('ce-addsel', box, [['', list.length ? '+ Also change\u2026' : '+ Change something\u2026'], ...kinds], '', v => {
    if (!v) return
    holder.effects ||= []
    holder.effects.push(freshEffect(E, v)); E.changed()
  }, 'Add a change')
  add.dataset.a = 'add-effect'
  return box
}

// ---------- conditions ----------
const freshCond = () => ({ what: 'losses', op: '>=', value: 1 })
const groupKey = c => (c?.all ? 'all' : c?.any ? 'any' : null)
function leafRow(E, parent, c, key, remove) {
  const row = h('div', 'ce-sentence', parent); row.dataset.cond = '1'
  const options = [...PATHS.map(f => [`points:${f}`, `${f} points`]), ...(E.data.counters || []).map(n => [`counter:${n}`, n]),
    ['losses', 'losses'], ['turns', 'turns played'], ['minutes', 'minutes played'], ['money', 'money'], ['deck', 'cards in the deck'], ['top', 'strongest path']]
  if (!options.some(o => o[0] === c.what)) options.push([c.what, c.what.replace(/^counter:/, '')])
  select('', row, options, c.what, v => {
    if (v === 'top') { c.op = '='; c.value = PATHS.includes(c.value) ? c.value : 'Corporate' }
    else if (typeof c.value !== 'number') c.value = 1
    if (v !== 'deck') delete c.deck
    c.what = v; E.changed()
  }, 'What to check')
  if (c.what === 'deck') deckChoice(E, row, c, 'of')
  if (c.what === 'top') {
    word(row, 'is')
    select('', row, PATHS.map(f => [f, f]), c.value, v => { c.value = v; E.changed() }, 'Path')
  } else {
    select('', row, OPS, c.op, v => { c.op = v; E.changed() }, 'How to compare')
    number(row, c.value, 'Number', v => { c.value = v; E.changed({ redraw: false, coalesce: key }) })
  }
  if (remove) btn('ce-del', row, '\u00d7', remove, 'Remove this check')
}
// set(cond|null) stores it. need: there must always be one check (auto branch rules).
export function condEditor(E, parent, cond, set, key, { need = false, addLabel = '+ Only if\u2026' } = {}) {
  const box = h('div', 'ce-cond', parent)
  if (!cond) {
    btn('ce-btn small', box, addLabel, () => { set(freshCond()); E.changed() }).dataset.a = 'add-cond'
    return box
  }
  const g = groupKey(cond)
  const add = () => { if (g) cond[g].push(freshCond()); else set({ all: [cond, freshCond()] }); E.changed() }
  if (!g) leafRow(E, box, cond, key, need ? null : () => { set(null); E.changed() })
  else {
    const head = h('div', 'ce-sentence ce-ghead', box)
    select('', head, [['all', 'All of these are true'], ['any', 'Any one of these is true']], g, v => { set({ [v]: cond[g] }); E.changed() }, 'How the checks combine')
    const inner = h('div', 'ce-group', box)
    cond[g].forEach((c, i) => {
      const drop = () => {
        cond[g].splice(i, 1)
        if (cond[g].length === 1) set(cond[g][0])
        else if (!cond[g].length) set(need ? freshCond() : null)
        E.changed()
      }
      if (groupKey(c)) {
        const sub = h('div', 'ce-subgroup', inner)
        condEditor(E, sub, c, v => { if (v) cond[g][i] = v; else cond[g].splice(i, 1) }, `${key}.${i}`, { need: true })
        btn('ce-link', sub, 'remove this group', drop)
      } else leafRow(E, inner, c, `${key}.${i}`, drop)
    })
  }
  btn('ce-link ce-more', box, '+ another check', add).dataset.a = 'more-cond'
  return box
}

// ---------- where a way out leads ----------
export function gotoRow(E, parent, from, key, out, label = 'Goes to') {
  const row = h('div', 'ce-goto', parent)
  h('span', 'ce-word', row, label)
  const gone = out.to && !Object.hasOwn(E.data.nodes, out.to)
  const options = [['', 'Nowhere yet (the story stops)'], ...E.boxOptions(), ['\u0000new', '+ New box\u2026']]
  if (gone) options.splice(1, 0, [out.to, 'A box that was deleted'])
  const s = select('ce-to', row, options, out.to || '', v => {
    if (v === '\u0000new') { s.value = out.to || ''; const r = s.getBoundingClientRect(); return E.newBoxFor(from, key, { x: r.left, y: r.bottom }) }
    E.connect(from, key, v || null)
  }, label)
  s.dataset.goto = key
  if (out.to && !gone) btn('ce-btn small', row, 'Open', () => E.openNode(out.to), 'Show that box')
  return row
}
