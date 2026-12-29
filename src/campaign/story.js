// The campaign as it is played: where the player is, what they have and what happens next. Pure: no DOM, no storage.
// Every function returns a new state and leaves the one it was given alone. The state is plain JSON; the campaign it
// belongs to rides along as hidden properties (attach), so save the two side by side.
//   begin(data, seed) -> state
//   enter(state) -> { state, view }   runs auto branches through; view.type = 'fight'|'puzzle'|'scene'|'end'|'purge'|'tbc'
//   puzzleDone(state, { solved, gaveUp, minutes })   one try at a puzzle is over
//   choose(state, i)                  take choice i of a scene (-1: its Continue)
//   use(state, objectId)              click a thing in a room (view.type 'room'). 'screen:*' things leave the story where it is
//   fightDone(state, { won, money, deck, purged, turns, minutes })
//   purge(state, tags)                the cards picked for a pending purge
//   rewind(state, index)              play the fight at history[index] again
import { clone, migrate, PATHS, rollEntry, priceOf, describeEffect, describeCond, random, POLICY_IDS, policyFaction, lossGoes, MAIN, deckById, deckName, fightDeck, hasDecks, boxAt, hasRooms, flagNames, isScreen } from './data.js'

const HISTORY = 200
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v)
const cardsGlobal = () => { try { return (0, eval)('typeof CARDS !== "undefined" ? CARDS : null') } catch (e) { return null } }

export function attach(state, data, CARDS) {
  Object.defineProperty(state, 'data', { value: data, writable: true, configurable: true, enumerable: false })
  Object.defineProperty(state, 'CARDS', { value: CARDS || null, writable: true, configurable: true, enumerable: false })
  return state
}
const copy = s => attach(clone(s), s.data, s.CARDS)
const cardsOf = s => s.CARDS || cardsGlobal()
export const nodeOf = (s, id = s.node) => boxAt(s.data, id)

const nextTag = s => [s, ...Object.values(s.decks || {})].flatMap(p => [...p.deck, ...p.purged]).reduce((m, c) => Math.max(m, (+c.tag || 0) + 1), 1)
// what a lost election or a return to a checkpoint gives back
const KEEP = ['deck', 'purged', 'money', 'points', 'counters', 'deckId', 'decks', 'flags', 'used']
// what a snapshot from before there was such a thing is read as
const BLANK = { deckId: MAIN, flags: [], used: [] }
const snap = s => ({ node: s.node, at: s.history.length, ...clone(Object.fromEntries(KEEP.map(k => [k, s[k]]))) })
function restore(s, from) {
  // a snapshot from before there were decks only ever had the main one
  for (const k of KEEP) s[k] = clone(from[k] === undefined ? BLANK[k] ?? {} : from[k])
}

// ---------- the player's decks ----------
// s.deck and s.purged are the deck in use (s.deckId: the one of the last fight); the others wait in s.decks[id].
const realDeck = (s, id) => (deckById(s.data, id) ? id : s.deckId || MAIN)
function freshDeck(s, id, from = nextTag(s)) {
  const entries = deckById(s.data, id)?.cards || [], key = id === MAIN ? `${s.seed}|start` : `${s.seed}|deck|${id}`
  return { purged: [], deck: entries.map((e, i) => (isObj(e) && e.id ? e.id : rollEntry(e, `${key}|${i}`, { points: s.points, CARDS: cardsOf(s) })))
    .filter(Boolean).map((card, i) => ({ id: card, tag: from + i })) }
}
// the cards of one deck, made from its starting list the first time it is needed
function pile(s, id) {
  if (id === (s.deckId || MAIN)) return s
  s.decks ||= {}
  return (s.decks[id] ||= freshDeck(s, id))
}
function useDeck(s, id) {
  const was = s.deckId || MAIN
  if (id === was) return false
  const next = pile(s, id)
  delete s.decks[id]
  s.decks[was] = { deck: s.deck, purged: s.purged }
  s.deck = next.deck; s.purged = next.purged; s.deckId = id
  return true
}

// over: anything of the state to start from (test runs): {points, counters, flags, losses, deck, money, turns, minutes}
export function begin(data, seed, { node, CARDS, state: over = {} } = {}) {
  const s = attach({
    seed, node: node || data.start.node, entered: false, money: data.start.money || 0, deck: [], purged: [], deckId: MAIN, decks: {}, switched: false,
    points: Object.fromEntries(PATHS.map(f => [f, 0])), counters: Object.fromEntries((data.counters || []).map(c => [c, 0])),
    losses: 0, lives: data.lives || 0, tries: 0, turns: 0, minutes: 0, won: 0, visits: {}, history: [], pending: null, round: null,
    pick: null, entry: null, checkpoint: null, notes: [], notice: null, done: null, flags: [...(over.flags || [])], used: [],
  }, data, CARDS)
  Object.assign(s.points, over.points || {}); Object.assign(s.counters, over.counters || {})
  for (const k of ['losses', 'turns', 'minutes', 'money']) if (Number.isFinite(over[k])) s[k] = over[k]
  // a test run may bring its own cards, for whichever deck it names
  if (over.deck) {
    const id = realDeck(s, over.deckId)
    if (id !== MAIN) { s.decks[MAIN] = freshDeck(s, MAIN, 1); s.deckId = id }
    const from = nextTag(s)
    s.deck = over.deck.map((e, i) => (isObj(e) && e.id ? e.id : rollEntry(e, `${seed}|start|${i}`, { points: s.points, CARDS: cardsOf(s) })))
      .filter(Boolean).map((card, i) => ({ id: card, tag: from + i }))
  } else Object.assign(s, freshDeck(s, MAIN, 1))
  s.start = snap(s)
  return s
}

// ---------- conditions and effects ----------
// the faction with strictly the most points; null when nobody leads
export function topPath(state) {
  const list = PATHS.map(f => [f, state.points[f] || 0]).sort((a, b) => b[1] - a[1])
  return list[0][1] > 0 && list[0][1] > list[1][1] ? list[0][0] : null
}
export function cond(state, c) {
  if (!c) return true
  if (c.all) return c.all.every(x => cond(state, x))
  if (c.any) return c.any.some(x => cond(state, x))
  const what = String(c.what || '')
  if (what === 'top') return topPath(state) === c.value
  if (what.startsWith('flag:')) {
    const have = state.flags?.includes(what.slice(5)) ? 1 : 0, want = Number(c.value)
    return c.op === '<=' ? have <= want : c.op === '=' ? have === want : have >= want
  }
  const [kind, name] = what.split(':')
  const have = kind === 'points' ? state.points[name] || 0 : kind === 'counter' ? state.counters[name] || 0
    : kind === 'deck' ? deckSize(state, c.deck) : ['losses', 'turns', 'money'].includes(kind) ? state[kind]
    : kind === 'minutes' ? Math.floor(state.minutes) : null
  const want = Number(c.value)
  if (have === null || !Number.isFinite(want)) return false
  return c.op === '<=' ? have <= want : c.op === '=' ? have === want : have >= want
}
// a deck not used yet counts as many cards as its starting list
function deckSize(s, id) {
  const real = realDeck(s, id)
  if (real === (s.deckId || MAIN)) return s.deck.length
  return s.decks?.[real]?.deck.length ?? deckById(s.data, real)?.cards.length ?? 0
}
function applyIn(s, effects, key) {
  const notes = []
  ;(effects || []).forEach((e, i) => {
    let note = e
    if (e.flag !== undefined) {
      // silent: the player finds out by what opens
      if (!e.flag) return
      s.flags = (s.flags || []).filter(x => x !== e.flag)
      if (!e.off) s.flags.push(e.flag)
      return
    } else if (e.points && e.points.faction) s.points[e.points.faction] = (s.points[e.points.faction] || 0) + (e.points.n ?? 1)
    else if (e.counter && e.counter.name) s.counters[e.counter.name] = (s.counters[e.counter.name] || 0) + (e.counter.n ?? 1)
    else if (e.money !== undefined) s.money = Math.max(0, s.money + (+e.money || 0))
    else if (e.card) {
      const id = rollEntry(e.card, `${s.seed}|${key}|card|${i}|${nextTag(s)}`, { points: s.points, CARDS: cardsOf(s) })
      if (!id) return
      // the deck first: making it takes tags of its own
      const to = realDeck(s, e.deck), into = pile(s, to)
      into.deck.push({ id, tag: nextTag(s) }); note = { card: id, deck: to }
    } else if (e.purge) {
      // one card always stays, so there is something to play with. Picks for several decks wait their turn
      const from = realDeck(s, e.deck), list = s.pending ? [s.pending, ...(s.pending.more || [])].map(({ more, ...p }) => p) : []
      const same = list.find(p => (p.deck || MAIN) === from)
      const n = Math.min((e.purge.n ?? 1) + (same?.purge || 0), pile(s, from).deck.length - 1)
      if (n < 1) return
      if (same) same.purge = n
      else list.push({ purge: n, deck: from })
      s.pending = { ...list[0], ...(list.length > 1 ? { more: list.slice(1) } : {}) }
      note = { purge: e.purge, deck: from }
    } else if (e.resetDeck !== undefined) {
      if (!deckById(s.data, e.resetDeck)) return
      if (e.resetDeck === s.deckId) Object.assign(s, freshDeck(s, e.resetDeck))
      else delete s.decks?.[e.resetDeck]
      notes.push(`${deckName(s.data, e.resetDeck)} is back to how it started`)
      return
    } else return
    let text = describeEffect(note, { hidden: s.data?.hidden || [], CARDS: cardsOf(s) })
    // say which deck, when it is not the one in use
    if (text && note.deck && hasDecks(s.data) && note.deck !== s.deckId) text += ` (${deckName(s.data, note.deck)})`
    if (text) notes.push(text)
  })
  s.notes.push(...notes)
}
export function apply(state, effects) {
  const s = copy(state)
  s.notes = []
  applyIn(s, effects, s.node)
  return s
}
function goTo(s, out, key) {
  applyIn(s, out?.effects, key)
  s.node = out?.to || null; s.entered = false; s.round = null; s.pick = null; s.entry = null
}
function record(s, item) {
  s.history.push(item)
  if (s.history.length > HISTORY) {
    const cut = s.history.length - HISTORY
    s.history.splice(0, cut)
    for (const p of [s.start, s.checkpoint, s.entry]) if (p) p.at = Math.max(0, p.at - cut)
  }
}

// ---------- dice for a fight ----------
export function rollFight(state, node) {
  const id = state.node, CARDS = cardsOf(state), key = `${state.seed}|${id}|${state.visits[id] || 1}`
  const list = (entries, name, { opponent = false, noRepeat = false } = {}) => {
    const used = noRepeat ? new Set(entries.filter(e => typeof e === 'string')) : null
    return entries.map((e, i) => {
      const got = rollEntry(e, `${key}|${name}|${i}`, { points: state.points, opponent, exclude: used, CARDS })
      if (got && used) used.add(got)
      return got
    })
  }
  const shop = list(node.shop.map(s => s.card), 'shop', { noRepeat: true })
  const taken = new Set(node.policies.filter(p => Number.isInteger(p)))
  const policies = [0, 1, 2].map(i => {
    const p = node.policies[i] ?? null
    if (p === null || Number.isInteger(p)) return p
    const faction = p.random.path ? topPath(state) : p.random.faction
    const pool = POLICY_IDS.filter(x => (!faction || policyFaction(x) === faction) && !taken.has(x))
    const got = pool.length ? pool[Math.floor(random(`${key}|policy|${i}`) * pool.length)] : null
    if (got) taken.add(got)
    return got
  })
  return {
    id, president: node.president, name: node.name || '', portrait: node.portrait || null, brain: node.brain, vp: node.vp, turns: node.turns,
    features: { ...node.features }, lesson: node.lesson || '', lines: { ...node.lines }, policyNote: node.policyNote || '', policies,
    deck: list(node.deck, 'deck', { opponent: true }).filter(Boolean),
    pick: list(node.pick, 'pick', { noRepeat: true }).filter(Boolean),
    shop: node.shop.map((s, i) => shop[i] && { id: shop[i], price: priceOf({ card: shop[i], price: s.price }, CARDS) }).filter(Boolean),
    first: node.first !== undefined ? node.first : id === state.data.start.node ? 0 : null,
  }
}

// ---------- moving through the story ----------
export function choicesOf(state, node = nodeOf(state)) {
  return (node?.choices || []).map((c, i) => {
    const ok = cond(state, c.if)
    return { i, text: c.text, ok, hidden: !ok && !!c.hide, reason: ok ? '' : 'Needs ' + describeCond(c.if, state.data) }
  })
}
export function enter(state) {
  const s = copy(state)
  for (let guard = 0; ; guard++) {
    if (s.pending) {
      const id = realDeck(s, s.pending.deck), from = pile(s, id)
      return { state: s, view: { type: 'purge', n: s.pending.purge, deck: from.deck, deckId: id, deckName: hasDecks(s.data) ? deckName(s.data, id) : '' } }
    }
    const node = nodeOf(s)
    if (!node || guard > 200) { s.done = 'tbc'; return { state: s, view: { type: 'tbc' } } }
    if (node.type === 'branch') {
      const rule = node.rules.find(r => cond(s, r.if))
      goTo(s, rule || node.else, s.node)
      continue
    }
    const id = s.node, fresh = !s.entered
    if (fresh) { s.entered = true; s.visits[id] = (s.visits[id] || 0) + 1 }
    if (node.type === 'fight') {
      if (fresh) {
        // this fight's deck comes out; "switched" lets the screen say so
        s.switched = useDeck(s, fightDeck(s.data, node))
        s.round = rollFight(s, node)
        s.entry = snap(s)
        if (node.checkpoint) { s.checkpoint = snap(s); s.lives = s.data.lives || 0 }
      }
      return { state: s, view: { type: 'fight', id, node, round: s.round } }
    }
    if (node.type === 'puzzle') {
      if (fresh) { s.tries = 0; s.entry = snap(s) }
      return { state: s, view: { type: 'puzzle', id, node, left: node.tries ? Math.max(1, node.tries - s.tries) : null } }
    }
    if (node.type === 'end') { s.done = 'end'; return { state: s, view: { type: 'end', id, node } } }
    if (node.type === 'room') return { state: s, view: { type: 'room', id, node, room: node.room, objects: thingsOf(s, id).filter(o => !o.hidden) } }
    const choices = choicesOf(s, node).filter(c => !c.hidden)
    return { state: s, view: { type: 'scene', id, node, choices, stuck: !!node.choices.length && !choices.some(c => c.ok) } }
  }
}
// the things of a room as they are now. A thing used up (once) is gone; one not allowed is greyed, or hidden
export function thingsOf(state, id = state.node) {
  const node = nodeOf(state, id)
  if (node?.type !== 'room') return []
  return node.objects.map(o => {
    const gone = o.once && state.used?.includes(`${id}|${o.id}`), ok = cond(state, o.if)
    const what = String(o.if?.what || '')
    return { id: o.id, kind: o.kind, label: o.label, box: o.box, to: o.to, once: o.once, open: ok && !gone, hidden: gone || (!ok && o.hide),
      reason: ok ? '' : what.startsWith('flag:') && Number(o.if.value) === 1 ? `Locked: needs ${what.slice(5)}` : 'Needs ' + describeCond(o.if, state.data) }
  })
}
export function use(state, objectId) {
  const node = nodeOf(state)
  if (node?.type !== 'room' || state.pending) return state
  if (!thingsOf(state).some(o => o.id === objectId && o.open)) return state
  const o = node.objects.find(x => x.id === objectId), id = state.node
  const s = copy(state)
  s.notes = []; s.notice = null
  if (o.once) s.used = [...(s.used || []), `${id}|${o.id}`]
  applyIn(s, o.effects, `${id}|${o.id}`)
  // a screen, "stay here" or nowhere yet: the player is still in the room
  if (!o.to || o.to === id || isScreen(o.to)) return s
  record(s, { node: id, type: 'room', title: node.title, choice: o.label })
  s.node = o.to; s.entered = false; s.round = null; s.pick = null; s.entry = null
  return s
}
export function choose(state, i) {
  const node = nodeOf(state)
  if (!node || node.type !== 'scene' || state.pending) return state
  const c = i >= 0 ? node.choices[i] : null
  if (c ? !cond(state, c.if) : node.choices.length && choicesOf(state, node).some(x => x.ok)) return state
  if (i >= 0 && !c) return state
  const s = copy(state)
  s.notes = []; s.notice = null
  record(s, { node: s.node, type: 'scene', title: node.title, speaker: node.speaker || '', choice: c ? c.text : '' })
  goTo(s, c || node.next, `${s.node}|${i}`)
  return s
}
export function fightDone(state, result) {
  const node = nodeOf(state)
  if (!node || node.type !== 'fight') return state
  const s = copy(state)
  s.notes = []; s.notice = null; s.switched = false
  s.turns += result.turns || 0
  s.minutes += result.minutes || 0
  const item = { node: s.node, type: 'fight', title: node.title, president: node.president, name: node.name || '', portrait: node.portrait || null, lesson: node.lesson || '', won: !!result.won, snap: s.entry }
  if (result.won) {
    s.won++
    s.deck = clone(result.deck); s.purged = clone(result.purged); s.money = result.money
    record(s, item)
    goTo(s, node.win, s.node + '|win')
    return s
  }
  s.losses++
  if (s.entry) restore(s, s.entry)
  const mode = node.lose.mode === 'life' && !s.data.lives ? 'retry' : node.lose.mode
  if (mode === 'go') {
    record(s, item)
    goTo(s, node.lose, s.node + '|lose')
  } else if (mode === 'life') {
    loseLife(s, node)
  } else {
    applyIn(s, node.lose.effects, s.node + '|lose')
  }
  return s
}
// a loss that costs a life: with none left, back to the last checkpoint
function loseLife(s, node) {
  applyIn(s, node.lose.effects, s.node + '|lose')
  s.lives--
  if (s.lives > 0) { s.notice = { type: 'life', lives: s.lives }; return }
  const back = s.checkpoint || s.start
  restore(s, back)
  s.history.length = Math.min(s.history.length, back.at)
  s.node = back.node; s.entered = false; s.round = null; s.pick = null; s.entry = null; s.pending = null; s.notes = []; s.tries = 0
  s.lives = s.data.lives
  s.notice = { type: 'checkpoint', lives: s.lives, start: !s.checkpoint }
}
// The puzzle itself never touches the deck, the money or the purge pile: only the box's effects do, afterwards.
// Failed for good: gave up, or no tries left. Until then a failed try changes only the count.
export function puzzleDone(state, { solved = false, gaveUp = false, minutes = 0 } = {}) {
  const node = nodeOf(state)
  if (!node || node.type !== 'puzzle' || state.pending) return state
  if (gaveUp && !node.canSkip) return state
  const s = copy(state)
  s.notes = []; s.notice = null
  s.minutes += minutes
  const item = { node: s.node, type: 'puzzle', title: node.title, won: solved, snap: s.entry }
  if (solved) {
    record(s, item)
    goTo(s, node.win, s.node + '|win')
    return s
  }
  s.tries = (s.tries || 0) + 1
  if (!gaveUp && !(node.tries && s.tries >= node.tries)) return s
  if (node.countLoss) s.losses++
  if (node.lose.mode === 'life') {
    // lives off: the effects happen and the puzzle is there again
    if (s.data.lives) loseLife(s, node)
    else applyIn(s, node.lose.effects, s.node + '|lose')
    s.tries = 0
  } else {
    record(s, item)
    goTo(s, node.lose, s.node + '|lose')
  }
  return s
}
export function purge(state, tags) {
  const s = copy(state)
  if (!s.pending) return s
  const want = new Set(tags.slice(0, s.pending.purge)), from = pile(s, realDeck(s, s.pending.deck))
  from.purged.push(...from.deck.filter(c => want.has(c.tag)))
  from.deck = from.deck.filter(c => !want.has(c.tag))
  const [next, ...more] = s.pending.more || []
  s.pending = next ? { ...next, ...(more.length ? { more } : {}) } : null
  return s
}
export function rewind(state, index) {
  const item = state.history[index]
  if (!item?.snap) return state
  const s = copy(state)
  restore(s, item.snap)
  s.history.length = index
  s.node = item.node; s.entered = false; s.round = null; s.pick = null; s.entry = null; s.pending = null; s.done = null; s.notes = []; s.notice = null
  s.won = s.history.filter(h => h.type === 'fight' && h.won).length
  return s
}

// the one box that follows this one whatever happens, or undefined when the way splits
export function oneWay(node) {
  if (node?.type === 'fight' || node?.type === 'puzzle') return lossGoes(node) ? undefined : node.win.to
  if (node?.type === 'scene' && !node.choices.length) return node.next.to
  return undefined
}
// The steps ahead while there is only one way on: [{id, node}]. Endings and branches are never shown.
// In a campaign with rooms or unlocks only the very next stop is shown, so nothing further is given away.
export function ahead(state) {
  const near = hasRooms(state.data) || flagNames(state.data).length > 0
  const out = [], seen = new Set([state.node])
  let node = nodeOf(state)
  while (node) {
    const to = oneWay(node)
    const next = to && nodeOf(state, to)
    if (!next || seen.has(to) || next.type === 'branch' || next.type === 'end') break
    seen.add(to); out.push({ id: to, node: next }); node = next
    if (near) break
  }
  return out
}
export const stats = state => ({ won: state.won, losses: state.losses, turns: state.turns, minutes: Math.round(state.minutes), top: topPath(state) })

// A save made before the story branched ({ v:1, seed, data: rounds as rolled, snapshots, current, picked }) as today's
// { v:2, seed, data, state }, at the same round with the same deck, money and rolled cards. null if it cannot be read.
export function fromSaveV1(old) {
  const rounds = old?.data?.rounds
  if (!Array.isArray(rounds) || !rounds.length || !Array.isArray(old.snapshots)) return null
  const data = migrate({
    v: 1, ...(old.data.story ? { story: old.data.story } : {}), start: { deck: old.data.start?.deck || [], money: old.data.start?.money || 0 },
    rounds: rounds.map(r => ({ ...r, brain: r.brain || 'medium', lesson: r.lesson || '', policyNote: r.policyNote || '',
      shop: r.shop.map(c => ({ card: c.id, price: c.price })), lines: r.lines || {} })),
  })
  const at = old.current, ids = Object.keys(data?.nodes || {})   // boxes are in round order, then the ending
  if (!data || !Number.isInteger(at) || at < 0 || at > rounds.length) return null
  const state = begin(data, old.seed)
  const fill = i => ({ node: ids[i], at: i, deck: clone(old.snapshots[i].deck), purged: clone(old.snapshots[i].purged), money: old.snapshots[i].money, points: clone(state.points), counters: {} })
  for (let i = 0; i < at; i++) {
    const n = data.nodes[ids[i]]
    state.history.push({ node: ids[i], type: 'fight', title: n.title, president: n.president, name: '', portrait: null, lesson: n.lesson, won: true, snap: old.snapshots[i] ? fill(i) : null })
    state.visits[ids[i]] = 1
  }
  const now = old.snapshots[at]
  if (!now) return null
  state.node = ids[at]; state.won = at
  state.deck = clone(now.deck); state.purged = clone(now.purged); state.money = now.money
  state.pick = old.picked?.[at] ?? null
  state.start = old.snapshots[0] ? fill(0) : state.start
  return { v: 2, seed: old.seed, data, state: clone(state) }
}
