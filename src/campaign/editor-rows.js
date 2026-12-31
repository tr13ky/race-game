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

// ---------- unlocks ----------
// a dropdown of the unlocks named anywhere in the campaign, with "New unlock..."
// none: the words for "no unlock", where leaving it empty is a choice
export function flagSelect(E, parent, value, onPick, none) {
  const names = [...new Set([...D.flagNames(E.data), ...(value ? [value] : [])])]
  const s = select('ce-flagpick', parent, [...(none ? [['', none]] : value ? [] : [['', 'Choose an unlock']]), ...names.map(n => [n, n]), ['\u0000new', 'New unlock\u2026']], value || '', v => {
    if (v !== '\u0000new') return onPick(v)
    s.value = value || ''
    askFlag(E, onPick)
  }, 'Unlock')
  return s
}
const askFlag = (E, done) => E.askName('New unlock', 'A short name for something the player gets to do later, for example "online".', '', done, () => E.redraw())

// ---------- effects ----------
const KINDS = [['points', 'Path points'], ['counter', 'A counter'], ['money', 'Money'], ['card', 'Add a card to the deck'], ['purge', 'Purge cards (player picks)'], ['resetDeck', 'Restart a deck'], ['flag', 'Unlock something']]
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
  if (kind === 'flag') return { flag: D.flagNames(E.data)[0] || '' }
  return { purge: { n: 1 } }
}
// without: kinds not offered here
export function effectRows(E, parent, holder, key, { without = [] } = {}) {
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
        const costs = [...new Set(Object.values(E.CARDS).filter(c => c.cost != null && !c.token && !c.retired).map(c => c.cost))].sort((a, b) => a - b)
        select('', row, [['', 'any cost'], ...costs.map(c => [String(c), `cost ${c}`])], f.cost === undefined ? '' : String(f.cost), v => set('cost', v), 'Random card cost')
        select('', row, [['', 'any type'], ['\u0000path', "of the player's path"], ...D.FACTIONS.map(x => [x, x])], f.path ? '\u0000path' : f.faction || '', v => {
          if (v === '\u0000path') { f.path = true; delete f.faction; E.changed() } else { delete f.path; set('faction', v) }
        }, 'Random card type')
        btn('ce-link', row, 'one card instead', () => { e.card = 'voter'; E.changed() })
      }
      deckChoice(E, row, e, 'to')
    } else if (kind === 'flag') {
      select('', row, [['on', 'Unlock'], ['off', 'Lock again']], e.off ? 'off' : 'on', v => { if (v === 'off') e.off = true; else delete e.off; E.changed() }, 'Unlock or lock again')
      flagSelect(E, row, e.flag, v => { e.flag = v; E.changed() })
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
    // points, counters, money and unlocks can outlast a restart. Offered where there are lives, or on a fight's loss
    if (['points', 'counter', 'money', 'flag'].includes(kind) && (E.data.lives || e.keep || key.endsWith(':l'))) {
      const l = h('label', 'ce-check ce-keep', row), k = h('input', '', l); k.type = 'checkbox'; k.checked = !!e.keep; k.dataset.a = 'keep'
      h('span', '', l, 'stays even after a restart')
      k.onchange = () => { if (k.checked) e.keep = true; else delete e.keep; E.changed() }
    }
    btn('ce-del', row, '\u00d7', () => { list.splice(i, 1); E.changed() }, 'Remove this change')
  })
  const kinds = KINDS.filter(([k]) => !without.includes(k) && (k !== 'resetDeck' || D.hasDecks(E.data)))
  const add = select('ce-addsel', box, [['', list.length ? '+ Also change\u2026' : '+ Change something\u2026'], ...kinds], '', v => {
    if (!v) return
    const put = e => { holder.effects ||= []; holder.effects.push(e); E.changed() }
    // the first unlock of the campaign has to be named before there is anything to pick
    if (v === 'flag' && !D.flagNames(E.data).length) { add.value = ''; return askFlag(E, name => put({ flag: name })) }
    put(freshEffect(E, v))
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
    ['losses', 'losses'], ['turns', 'turns played'], ['minutes', 'minutes played'], ['money', 'money'], ['deck', 'cards in the deck'], ['top', 'strongest path'],
    ...D.flagNames(E.data).map(n => [`flag:${n}`, `unlock "${n}"`]), ['flag:\u0000new', 'New unlock\u2026']]
  if (!options.some(o => o[0] === c.what)) options.push([c.what, c.what === 'flag:' ? 'Choose an unlock' : c.what.replace(/^counter:/, '')])
  const isFlag = c.what.startsWith('flag:')
  const what = select('', row, options, c.what, v => {
    if (v === 'flag:\u0000new') {
      what.value = c.what
      return askFlag(E, name => { c.what = 'flag:' + name; c.op = '='; c.value = 1; delete c.deck; E.changed() })
    }
    if (v.startsWith('flag:')) { c.op = '='; c.value = c.what.startsWith('flag:') ? c.value : 1; c.what = v; delete c.deck; return E.changed() }
    if (v === 'top') { c.op = '='; c.value = PATHS.includes(c.value) ? c.value : 'Corporate' }
    else { if (typeof c.value !== 'number') c.value = 1; if (c.what.startsWith('flag:')) c.op = '>=' }
    if (v !== 'deck') delete c.deck
    c.what = v; E.changed()
  }, 'What to check')
  if (c.what === 'deck') deckChoice(E, row, c, 'of')
  if (isFlag) {
    select('', row, [['1', 'is unlocked'], ['0', 'is not unlocked']], String(Number(c.value) === 0 ? 0 : 1), v => { c.value = +v; c.op = '='; E.changed() }, 'Unlocked or not')
  } else if (c.what === 'top') {
    word(row, 'is')
    select('', row, PATHS.map(f => [f, f]), c.value, v => { c.value = v; E.changed() }, 'Path')
    const l = h('label', 'ce-check', row), k = h('input', '', l); k.type = 'checkbox'; k.checked = c.except === 'Conspiracy'; k.dataset.a = 'except'
    h('span', '', l, 'not counting Conspiracy')
    k.onchange = () => { if (k.checked) c.except = 'Conspiracy'; else delete c.except; E.changed() }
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
// screens: a thing in a room may also open one of the game's screens. here: its own room, "stay"
export function gotoRow(E, parent, from, key, out, label = 'Goes to', { screens = false } = {}) {
  const row = h('div', 'ce-goto', parent)
  h('span', 'ce-word', row, label)
  const gone = out.to && !(screens && D.screenName(out.to)) && !D.boxAt(E.data, out.to)
  const boxes = E.boxOptions().map(([id, t]) => (id === from && D.isRoom(from) ? [id, 'Stay in this room'] : [id, t]))
  const options = [['', screens ? 'Nowhere yet' : 'Nowhere yet (the story stops)'], ...boxes, ...(screens ? D.SCREENS.map(([k, t]) => ['screen:' + k, 'Screen: ' + t]) : []), ['\u0000new', '+ New box\u2026']]
  if (gone) options.splice(1, 0, [out.to, 'A box that was deleted'])
  const s = select('ce-to', row, options, out.to || '', v => {
    if (v === '\u0000new') { s.value = out.to || ''; const r = s.getBoundingClientRect(); return E.newBoxFor(from, key, { x: r.left, y: r.bottom }) }
    E.connect(from, key, v || null)
  }, label)
  s.dataset.goto = key
  if (out.to && !gone && out.to !== from && !D.isScreen(out.to)) btn('ce-btn small', row, 'Open', () => E.openNode(out.to), 'Show that box')
  return row
}
