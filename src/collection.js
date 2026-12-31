// Coins, "Super PAC" booster packs and the owned card finishes. Purely cosmetic: nothing here changes a rule, a bot or the
// online protocol. Everything lives in one localStorage key, read again before every write so two tabs do not lose coins.
// No top-level DOM access: tests/collection.cjs runs it in node.

// low to high; color = glow, short = the name in tight places, dup = coins for a copy already owned
export const FINISHES = [
  { key: 'foil', name: 'Foil', short: 'Foil', color: '#8fe3ff', dup: 5 },
  { key: 'poster', name: 'Propaganda Red', short: 'Red', color: '#e8503c', dup: 15 },
  { key: 'poster-blue', name: 'Propaganda Blue', short: 'Blue', color: '#3b78d8', dup: 15 },
  { key: 'poster-green', name: 'Propaganda Green', short: 'Green', color: '#6f9138', dup: 15 },
  { key: 'poster-purple', name: 'Propaganda Purple', short: 'Purple', color: '#a94fc4', dup: 15 },
  { key: 'gold', name: 'Gold', short: 'Gold', color: '#ffd25a', dup: 40 },
]
export const PACK_COST = 100, PACK_SIZE = 5

const KEY = 'race.collection', START = 100
const ODDS = { foil: 0.8, poster: 0.0395, 'poster-blue': 0.0395, 'poster-green': 0.0395, 'poster-purple': 0.0395, gold: 0.042 }   // slots 1-4
const LAST = { poster: 0.1975, 'poster-blue': 0.1975, 'poster-green': 0.1975, 'poster-purple': 0.1975, gold: 0.21 }             // slot 5
const BOT = { easy: 40, overthrow: 60, medium: 60, hard: 75, rl: 120, lincoln: 130, gemini31: 130, gemini150: 130 }
const KEYS = FINISHES.map(f => f.key)
// which look a card uses when several are owned, highest first; 'none' = the plain card
const ORDER = [...KEYS].reverse().concat('none')
const OLD = 'race.collection.old'   // one copy of the storage as it was before the retired looks became Gold
const RETIRED = ['black', 'poster-bw'], RETIRED_PAY = 100   // Black Budget and Black & White: now Gold, or coins when Gold is already owned
const renamed = k => (RETIRED.includes(k) ? 'gold' : k)
// drop unknown and repeated keys; a missing one goes right below its neighbour in the default order
function fixOrder(list) {
  const out = [...new Set(list.map(renamed).filter(k => ORDER.includes(k)))]
  ORDER.forEach((k, i) => {
    if (out.includes(k)) return
    if (k === 'none') return out.push(k)
    const above = ORDER.slice(0, i).reverse().find(x => out.includes(x))
    const first = out.findIndex(x => x !== 'none')   // the new top finish: a Default the player put first stays first
    out.splice(above ? out.indexOf(above) + 1 : first < 0 ? out.length : first, 0, k)
  })
  return out
}

// core.js's CARDS is a classic-script global, not there before the scripts have loaded.
const cards = () => { try { return (0, eval)('CARDS') || null } catch (e) { return null } }
const pool = () => { const C = cards(); return C ? Object.keys(C).filter(id => !C[id].token && !C[id].campaign && !C[id].retired) : [] }

// ---------- the store ----------
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k)
const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {})
const count = v => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0)
function clean(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return { v: 1, coins: START, packs: 0, cards: {}, show: {}, daily: {}, fives: {} }
  const out = { v: 1, coins: count(v.coins), packs: count(v.packs), cards: {}, show: {}, daily: {}, fives: {} }
  for (const [id, f] of Object.entries(obj(v.cards))) {
    const mine = obj(f), old = RETIRED.filter(k => mine[k]).length, got = KEYS.filter(k => mine[k] || (k === 'gold' && old))
    out.coins += RETIRED_PAY * (old - (old && !mine.gold ? 1 : 0))
    if (got.length) out.cards[id] = Object.fromEntries(got.map(k => [k, 1]))
  }
  for (const [id, k] of Object.entries(obj(v.show))) if (k === 'none' || KEYS.includes(renamed(k))) out.show[id] = renamed(k)
  if (Array.isArray(v.order)) out.order = fixOrder(v.order)
  for (const d of Object.keys(obj(v.daily))) out.daily[d] = 1
  for (const [id, n] of Object.entries(obj(v.fives))) if (count(n)) out.fives[id] = count(n)
  return out
}

let memory = null, blocked = false
function read() {
  if (!blocked) {
    let raw = null
    try { raw = localStorage.getItem(KEY) } catch (e) { blocked = true }
    if (!blocked) {
      let v = null
      try { v = JSON.parse(raw) } catch (e) { /* corrupt: start fresh, but leave it stored until the next write */ }
      return (memory = clean(v))
    }
  }
  return memory || (memory = clean(null))
}
function backup() {
  try {
    const raw = localStorage.getItem(KEY)
    if (RETIRED.some(k => raw?.includes(`"${k}"`)) && localStorage.getItem(OLD) === null) localStorage.setItem(OLD, raw)
  } catch (e) { /* the copy is a courtesy */ }
}
function write(s) {
  memory = s
  if (!blocked) {
    backup()
    try { localStorage.setItem(KEY, JSON.stringify(s)) } catch (e) { blocked = true }
  }
  emit()
}

const listeners = new Set()
function emit() { for (const fn of [...listeners]) { try { fn() } catch (e) { console.error(e) } } }
let watching = false
export function onChange(fn) {
  if (!watching && typeof window !== 'undefined' && window.addEventListener) {   // another tab changed the collection
    watching = true
    window.addEventListener('storage', e => { if (e.key === KEY || e.key === null) emit() })
  }
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

// ---------- coins and packs ----------
export function coins() { return read().coins }
export function addCoins(n, why) {
  const s = read()
  s.coins = count(s.coins + (Math.round(n) || 0))
  write(s)
  return s.coins
}

function roll(odds, r) {
  let sum = 0, key = null
  for (const k of KEYS) { if (!odds[k]) continue; key = k; sum += odds[k]; if (r < sum) break }
  return key
}
export function buyPack(rng = Math.random) {
  const ids = pool()
  if (ids.length < PACK_SIZE) return null
  const s = read()
  if (s.coins < PACK_COST) return null
  s.coins -= PACK_COST; s.packs++
  const out = []
  for (let i = 0; i < PACK_SIZE; i++) {
    const id = ids.splice(Math.min(ids.length - 1, Math.floor(rng() * ids.length)), 1)[0]   // no card twice in one pack
    const finish = roll(i === PACK_SIZE - 1 ? LAST : ODDS, rng())
    const mine = has(s.cards, id) ? s.cards[id] : (s.cards[id] = {})
    const isNew = !mine[finish]
    const refund = isNew ? 0 : FINISHES.find(f => f.key === finish).dup
    mine[finish] = 1
    s.coins += refund
    out.push({ id, finish, isNew, refund })
  }
  write(s)   // one write: closing the page during the opening loses nothing
  return out
}

// ---------- what is owned and shown ----------
function ownedIn(s, id) {
  const mine = has(s.cards, id) ? s.cards[id] : {}
  return Object.fromEntries(KEYS.map(k => [k, mine[k] ? 1 : 0]))
}
export function owned(id) { return ownedIn(read(), id) }
export function shownFinish(id) {
  const s = read(), mine = ownedIn(s, id), want = has(s.show, id) ? s.show[id] : null
  if (want === 'none') return null
  if (want && mine[want]) return want
  const first = (s.order || ORDER).find(k => k === 'none' || mine[k])
  return first && first !== 'none' ? first : null
}
export function skinOrder() { return [...(read().order || ORDER)] }
// null = back to the default
export function setSkinOrder(list) {
  const s = read(), next = Array.isArray(list) ? fixOrder(list) : null
  if (next && next.join() !== ORDER.join()) s.order = next
  else delete s.order
  write(s)
}
export function setShown(id, key) {
  const s = read()
  if (key == null) delete s.show[id]
  else if (key === 'none' || ownedIn(s, id)[key]) s.show[id] = key
  else return
  write(s)
}
export function totals() {
  const s = read(), ids = pool(), inPool = new Set(ids), byFinish = Object.fromEntries(KEYS.map(k => [k, 0]))
  for (const id of Object.keys(s.cards)) {
    if (ids.length && !inPool.has(id)) continue
    for (const k of KEYS) if (s.cards[id][k]) byFinish[k]++
  }
  return { have: KEYS.reduce((n, k) => n + byFinish[k], 0), all: ids.length * KEYS.length, byFinish, packs: s.packs }
}

// ---------- earning ----------
function reward(G, winner) {
  const no = reason => ({ coins: 0, reason })
  if (!G || !G.players) return no('no game')
  if (globalThis.NETSTATE?.role || G.netGuest) return no('online')
  if (G.testMode) return no('testing')
  if (G.puzzle != null) return no('puzzle')
  if (G.campaign) return no('campaign')
  if (G.sandbox) return no('sandbox')
  if (G.sim) return no('sim')
  if (G.debugChanged) return no('debug')   // set by debug.js when a Debug menu action changes the game
  const [me, ...rest] = G.players
  if (winner !== 0 || !me || me.ai) return no('not won')
  if (!rest.length || !rest.every(p => p.ai && has(BOT, p.ai.level))) return no('not a bot game')
  let n = Math.max(...rest.map(p => BOT[p.ai.level])) + 20 * (rest.length - 1)
  if (G.vpWin < 12) n = Math.max(1, Math.round(n * G.vpWin / 12))
  return { coins: n, reason: 'win' }
}
export function rewardForGame(G) { return reward(G, G?.winner) }

const paid = new WeakSet()   // gameWon can run twice for one game
export function awardGame(G, winnerIdx) {
  const n = reward(G, winnerIdx).coins
  if (!n || paid.has(G)) return 0
  paid.add(G)
  addCoins(n, 'win')
  return n
}
export function awardDaily(dateKey, shown) {
  const s = read()
  if (has(s.daily, dateKey)) return 0
  const n = shown ? 25 : 100
  s.daily[dateKey] = 1
  s.coins += n
  write(s)
  return n
}
// 1 coin for each player who gave one of my puzzles 5 stars. list = [{ id, n }] from the puzzle store; n already paid is remembered.
export function fivesPaid() { return read().fives }
export function awardFives(list) {
  const s = read()
  let won = 0
  for (const { id, n } of list) {
    const more = count(n) - (has(s.fives, id) ? s.fives[id] : 0)
    if (more > 0) { won += more; s.fives[id] = count(n) }
  }
  if (won) { s.coins += won; write(s) }
  return won
}
