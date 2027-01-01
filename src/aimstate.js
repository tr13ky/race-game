// What the targeting arrows are about: which card (or policy) is asking, which words of its text the current step is for, and what will
// happen to each target. The engine is only observed: a few of its global functions are wrapped to remember which rule step is asking.
// The result is plain data on the game state, so online guests get it with the normal snapshot:
//   G.target.aim            the open target prompt
//   G.stack[].info / .aim   each pending effect (G.stack itself is the engine's response stack, newest = resolves first); aim[i] belongs to tg[i]
//   G.aimEcho               the last targets chosen, so other screens still see an effect that resolves at once
// Nothing here may change what the engine does.
import { CLAUSES } from './aimclauses.js'

const g_ = n => (0, eval)(n)      // engine globals declared with const are not on window
const R = () => window.RACE
const live = () => { const G = window.RACE && window.RACE.G; return G && !G.sim ? G : null }

// ---------- rule step -> card and path ----------
const origin = new WeakMap()      // primitive step -> the card's own step it was expanded from
let steps = null
function index() {
  steps = new WeakMap()
  const walk = (name, list, path) => (list || []).forEach((st, j) => {
    const k = path + '.' + j
    if (!steps.has(st)) steps.set(st, { name, path: k })
    ;(st.options || []).forEach((o, q) => walk(name, o.do, k + '.' + q))
    for (const b of ['A', 'B', 'C', 'do']) if (Array.isArray(st[b])) walk(name, st[b], k + '.' + b)
  })
  const add = (name, rule) => { if (!rule) return; (rule.abilities || []).forEach((a, i) => walk(name, a.do, String(i))); walk(name, rule.entCost, 'e') }
  for (const d of Object.values(g_('CARDS'))) add(d.name, d.rule)
  for (const [id, d] of Object.entries(g_('POLDEFS'))) add('pol:' + id, d.rule)
}
export function locate(step) {
  if (!step) return null
  if (!steps || !steps.has(step)) index()      // the card editor replaces rule objects
  return steps.get(step) || null
}
export function textOf(name) {
  if (name.startsWith('pol:')) return String(g_('POLDEFS')[name.slice(4)]?.text || '')
  return String(R().CARD_TEXT[name] || '')
}
// the mapping table's entry for a step: { m: words or null, label?, tone?, citizen? }
export function clauseFor(loc) {
  const t = loc && CLAUSES[loc.name]; if (!t) return null
  const parts = loc.path.split('.')
  for (let n = parts.length; n > 1; n--) {
    const v = t[parts.slice(0, n).join('.')]
    if (v == null) continue
    if (typeof v === 'string') return { m: v }
    return Array.isArray(v) ? { m: v[0], label: v[1], tone: v[2] } : v
  }
  return null
}
// Fallback when a step is not mapped: the whole line of the text the ability is printed on (null = all of it).
function lineOf(name, ab) {
  if (!ab || name.startsWith('pol:')) return null
  const d = Object.values(g_('CARDS')).find(v => v.name === name), abs = (d && d.rule && d.rule.abilities) || []
  const starts = ab.on === 'activate' ? /^(.*you must activate this\. )?Activate/i : ab.on === 'phaseEnd' ? /^Phase end/i : null
  if (!starts) return null
  const lines = textOf(name).split('\n').filter(l => starts.test(l))
  return lines[abs.filter(a => a.on === ab.on).findIndex(a => a.do === ab.do)] || (lines.length === 1 ? lines[0] : null)
}

// ---------- what happens to the target ----------
const signed = v => typeof v !== 'number' ? '+' : v < 0 ? '\u2212' + -v : '+' + v
const HARM = ['discard', 'purge']
function action(rs, me, owners, district) {
  const theirs = owners.length > 0 && owners.every(o => o !== me)
  const byOwner = lb => ({ lb, tone: theirs ? 'bad' : 'good' }), bad = lb => ({ lb, tone: 'bad' }), good = lb => ({ lb, tone: 'good' })
  const num = typeof rs?.n === 'number' ? rs.n : null
  switch (rs && rs.a) {
    case 'moveZone':
      if (district) return rs.to === 'discard' ? bad('Kill') : rs.from === 'shop' ? good('Play') : byOwner('Move')
      if (rs.from === 'top' && rs.to === 'hand') return good('Draw')
      switch (rs.to) {
        case 'discard': return bad(rs.tgt && rs.tgt.kind === 'unit' ? 'Kill' : 'Discard')
        case 'purge': return bad('Purge')
        case 'district': return byOwner('Move')
        case 'classified': return byOwner('Classify')
        case 'hand': return rs.ctl === 'activator' ? bad('Take') : byOwner('Return')
        case 'top': return byOwner('To top')
        case 'deck': return byOwner('Shuffle')
        case 'play': return good('Play')
        default: return byOwner('Move')
      }
    case 'modify':
      if (rs.stat === 'atk') return { lb: signed(rs.n), ic: 'atk', tone: num != null && num < 0 ? 'bad' : 'good' }
      if (rs.stat === 'votes') return rs.remove ? { lb: '\u2212' + (num ?? 1), ic: 'vote', tone: 'bad' } : { lb: signed(rs.n), ic: 'vote', tone: 'good' }
      return good('Entrench')
    case 'gain': return { lb: signed(rs.n), ic: rs.res === 'money' ? 'money' : rs.res === 'votes' ? 'vote' : 'pop', tone: num < 0 ? 'bad' : 'good' }
    case 'setStatus': return rs.status === 'silenced' ? bad('Silence') : good(rs.status === 'activated' ? 'Ready' : 'Target')
    case 'control': case 'stealCorp': return bad('Take')
    case 'destroyCorp': return bad('Destroy')
    case 'moveCorp': case 'moveUnitOrCorp': return byOwner('Move')
    case 'createCorp': return { lb: '+', ic: 'corp', tone: 'good' }
    case 'createCard': return good('Play AI')
    case 'play': return good('Play')
    case 'activate': return good('Use')
    case 'swap': return good('Swap')
    default: return byOwner('Target')
  }
}
// what a target has that can be copied (engine.js PRIM.activate): { act, pe }, null for a player or District
function abilitiesOf(k) {
  if (typeof k === 'string') return k[0] === 'c' ? { act: true, pe: false } : null      // a corporation: only Activates
  const c = k != null && R().findCard(k); if (!c) return null
  if (c.silenced) return { act: false, pe: false }
  const d = R().def(c)
  return { act: !!(d.act || g_('entryActs')(c).length || g_('grantedActs')(g_('factionsOf')(c), c).length), pe: (d.rule?.abilities || []).some(a => a.on === 'phaseEnd') }
}
function ownerOf(k) {
  const G = R().G
  if (typeof k === 'number') { const c = R().findCard(k); return c ? c.owner : null }
  if (k[0] === 'p' || k[0] === 'z') return parseInt(k.slice(1))
  if (k[0] === 'c') { const [d, s] = k.slice(1).split(',').map(Number); return G.districts[d].corps[s]?.owner ?? null }
  return null
}
const cardName = x => R().def(x.card).name
const polOf = (x, name) => {
  if (!name.startsWith('pol:')) return null
  return x.polD != null ? x.polD : R().G.districts.findIndex(d => d.policy && String(d.policy.id) === name.slice(4))
}
const locOf = (x, rs) => locate((rs && origin.get(rs)) || x.curStep)
// One target of one step. key: the engine's arrow key (null = still choosing: owners come from the valid targets).
function info(x, rs, key, owners, district) {
  const loc = locOf(x, rs), e = clauseFor(loc)
  const name = loc ? loc.name : cardName(x)
  const a = action(rs, x.p.idx, (key != null ? [ownerOf(key)] : owners || []).filter(o => o != null), district || (typeof key === 'string' && key[0] === 'd'))
  if (e?.label) Object.assign(a, { lb: typeof e.label === 'function' ? e.label(abilitiesOf(key)) : e.label, tone: e.tone, ic: null })
  if (e?.citizen && typeof key === 'number') { const c = R().findCard(key); if (c && g_('factionsOf')(c).includes('Citizen')) a.lb = e.citizen }
  return { name, pol: polOf(x, name), m: e ? e.m : lineOf(name, x.ab), lb: a.lb, ic: a.ic || null, tone: a.tone }
}
// A pending effect as a whole (shown when it targets nothing, or nothing yet).
function abilityInfo(x) {
  const first = x.ab?.do?.[0], name = locate(first)?.name || cardName(x)
  const harmful = (x.ab?.do || []).some(s => g_('resolveStep')(s).some(r => (r.a === 'moveZone' && HARM.includes(r.to)) || r.a === 'destroyCorp' || r.a === 'setStatus' && r.status === 'silenced'))
  return { name, pol: polOf(x, name), m: lineOf(name, x.ab), tone: harmful ? 'bad' : 'good' }
}

// ---------- observing the engine ----------
const bySrc = new Map(), byDist = new Map()
let asking = null, seq = Date.now()
export const askingX = () => asking
const note = x => { if (live() && x && x.card) { bySrc.set(x.card.uid, x); if (x.polD != null) byDist.set(x.polD, x) } }
// keys every screen can be told about: not cards hidden in a hand, deck or face down
const publicKey = k => {
  if (typeof k !== 'number') return true
  const c = R().findCard(k)
  return !!c && c.faceUp && R().G.districts.some(d => d.cards.includes(c))
}
function record(x, rs, key) {
  const G = live(); if (!G || !x.stk || key == null) return
  const rec = x.stk.__rec || (x.stk.__rec = {})
  rec[key] = info(x, rs, key)
  if (typeof x.stk.src === 'number' && !R().findCard(x.stk.src)?.faceUp) return
  const tg = [...new Set(x.stk.tg)].filter(k => publicKey(k) && rec[k])
  if (tg.length) G.aimEcho = { n: x.__aimN || (x.__aimN = ++seq), by: x.p.idx, src: x.stk.src, tg, aim: tg.map(k => ({ ...rec[k] })) }
}
// The open prompt's asker, when it names no source card (choices made ahead of the response window, policy abilities).
function askerFor(t) {
  if (t.src != null) return bySrc.get(t.src)
  if (t.dist != null) return byDist.get(t.dist)
  // vote / Attack placement that does not come from this ability (popularity, corporations) is not its targeting
  if (asking && (t.kw === 'Vote' || t.kw === '+1 Attack') && !String(t.title).includes(cardName(asking))) return null
  return asking
}
function annotate() {
  const G = live(); if (!G || G.netGuest) return
  const t = G.target
  if (t && !t.aim && t.kind !== 'yesno' && !t.polPick) {
    const x = askerFor(t)
    if (x && x.card) {
      const owners = [...(t.kind === 'card' && t.ok ? t.ok : [])].map(ownerOf).concat(Object.keys(t.okC || {}).map(k => ownerOf('c' + k)), [...(t.okP || [])])
      t.aim = { ...info(x, x.prim, null, owners, t.kind === 'district'), stk: (G.stack || []).indexOf(x.stk) }
      if (x.polD != null && t.src == null) t.aim.polD = x.polD
      // a label that depends on the target: one for each thing that can be clicked, for the arrow under the pointer (aim.js)
      if (typeof clauseFor(locOf(x, x.prim))?.label === 'function') {
        const keys = [...(t.kind === 'card' && t.ok ? t.ok : [])].filter(publicKey).concat(Object.keys(t.okC || {}).map(k => 'c' + k))
        t.aim.lbs = Object.fromEntries(keys.map(k => [k, info(x, x.prim, k).lb]))
      }
    }
  }
  for (const e of G.stack || []) e.aim = (e.tg || []).map(k => e.__rec && e.__rec[k] ? { ...e.__rec[k] } : null)
}

function wrap(name, make) {
  const f = window[name]
  if (typeof f === 'function') window[name] = make(f); else console.warn('aim: no engine function ' + name)
}
// run an engine step while remembering that x is the one asking
const tracked = f => function (x) {
  note(x)
  const prev = asking; asking = x
  const p = f.apply(this, arguments)
  return p.finally(() => { asking = prev })
}
// A policy (or any ability without a response window) gets a temporary G.stack entry from showTarget. When the step runs on a copy of
// the ability's context (engine.js: "for each player"), the entry is put on the copy and the engine never takes it off, so its arrows
// and card would stay for the rest of the game. So: whatever temporary entry appeared during a run is gone once that run is over.
const dropOrphans = f => function () {
  const G = live(); if (!G) return f.apply(this, arguments)
  const had = new Set(G.stack)
  return f.apply(this, arguments).finally(() => {
    const left = (G.stack || []).filter(e => e.tmp && !had.has(e))
    if (!left.length) return
    for (const e of left) G.stack.splice(G.stack.indexOf(e), 1)
    window.render()
  })
}
export function installAimState() {
  wrap('runAbility', dropOrphans)
  // also between the players of a "for each player" step (the context copy is the run's own)
  wrap('runSteps', f => function (x) {
    const had = x.stk, done = () => { if (!had && x.stk?.tmp) x.stk = undefined }
    return dropOrphans(f).apply(this, arguments)?.finally(done)
  })
  wrap('resolveStep', f => function (s) { const out = f.apply(this, arguments); if (out) for (const r of out) origin.set(r, s); return out })
  wrap('preSteps', f => tracked(function (x) {
    if (live() && x.stk && !x.stk.info) x.stk.info = abilityInfo(x)
    return f.apply(this, arguments)
  }))
  wrap('runPrims', tracked)
  wrap('pickT', f => function (x, t) {
    note(x)
    const rs = x.prim, p = f.apply(this, arguments)
    if (!live() || typeof t === 'string') return p
    return p.then(c => { if (c && c.uid != null) { record(x, rs, window.arrowKey(c)); record(x, rs, c.uid) } return c })
  })
  wrap('prePush', f => function (x, s, k, v, tg) {
    const r = f.apply(this, arguments)
    if (live() && tg != null) { record(x, window.resolveStep(s)[0], tg); window.render() }
    return r
  })
  wrap('showTarget', f => function (x, key) {
    const r = f.apply(this, arguments)
    if (live() && x && x.card && x.stk) {
      note(x)
      const c = typeof key === 'number' ? R().findCard(key) : null, k = c ? window.arrowKey(c) : key
      if (!x.stk.__rec?.[k]) { record(x, x.prim, k); window.render() }
    }
    return r
  })
  wrap('__pixiRender', f => function () { annotate(); return f.apply(this, arguments) })
}
