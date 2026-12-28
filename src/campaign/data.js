// Campaign data: the shipped rounds (rounds.json), the editor's copy in this browser, checks, and the dice for random slots.
// No DOM. Used by the editor, the campaign screens, node tests and the dev server's "Save to game files" (vite.config.js).
//
// rounds data = { v:1, story?:{opening:[page]}, start:{deck:[Entry],money}, rounds:[Round] }
// Entry       = 'card-id' | { random:{ cost?, faction? } }
// shop slot   = { card:Entry, price? }         policy = null | 1..28 | { random:{ faction? } }
// CARDS is the game's card table. In the browser it is found by itself; elsewhere pass it in.
import shipped from './rounds.json' with { type: 'json' }
import presidents from './presidents.json' with { type: 'json' }
import oldLines from './old-lines.json' with { type: 'json' }

export const PRESIDENTS = presidents
export const KEY = 'race.campaign.edit'
export const EVENTS = ['intro', 'lay', 'reveal', 'activate', 'election', 'buy', 'turn2', 'turn3', 'bonus', 'win', 'lose']
export const FEATURES = ['popularity', 'money', 'shop', 'classified', 'policies', 'overthrow']
export const BRAINS = ['easy', 'medium', 'hard', 'overthrow', 'rl', 'lincoln']
export const FACTIONS = ['Corporate', 'Progressive', 'Fascist', 'Foreigner', 'Conspiracy', 'Citizen', 'Child', 'State', 'Cabal', 'Parasite']
export const POLICY_FACTIONS = ['Corporate', 'Foreigner', 'Fascist', 'Conspiracy', 'Progressive']
// cards whose text reaches into the shop: random slots never give them to an opponent (opponents don't shop)
export const SHOP_CARDS = ['intern', 'foreign-aid', 'hyperstition', 'trading-card-scalper', 'bull', 'houthi-pirates', 'victim']
export const REMOVED_POLICIES = [5, 6]   // they hold shop cards

// faction of each policy in data/policies.js, id 1 to 28 (tests/campaign-data.cjs checks that they still agree)
const P = { C: 'Corporate', F: 'Foreigner', A: 'Fascist', N: 'Conspiracy', R: 'Progressive' }
const POLICY_FAC = [...'CFFFCCCAAAANNNNNRRRRRCCFFAAA'].map(k => P[k])
export const policyFaction = id => POLICY_FAC[id - 1] || null
export const POLICY_IDS = POLICY_FAC.map((_, i) => i + 1).filter(id => !REMOVED_POLICIES.includes(id))

export const clone = v => JSON.parse(JSON.stringify(v))
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v)
export const isRandom = e => isObj(e) && isObj(e.random)
const isEntry = e => typeof e === 'string' || isRandom(e)

const globalCards = () => { try { return (0, eval)('typeof CARDS !== "undefined" ? CARDS : null') } catch (e) { return null } }

// The card table from the text of core.js, for places where the game is not running (node).
export function parseCards(source) {
  const raw = /const RAW=`([\s\S]*?)`;/.exec(source)
  if (!raw) throw new Error('card table not found in core.js')
  const keep = { 'russian-bot-farm': 'russain-bot-farm' }, cards = {}
  for (const line of raw[1].split('\n')) {
    const [name, pop, atk, cost, fac, flags] = line.split('|')
    if (!fac) continue
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), id = keep[slug] || slug
    cards[id] = { name, pop: +pop, atk: atk === '' ? null : atk === '*' ? '*' : +atk, cost: cost === '' ? null : +cost, factions: fac.split(' ') }
    for (const f of (flags || '').split(',').filter(Boolean)) { const [k, v] = f.split('='); cards[id][k] = +v }
  }
  if (!cards.militia) cards.militia = { name: 'Militia', pop: -1, atk: 2, cost: 0, factions: ['Citizen'], campaign: 1 }
  return cards
}
const known = (CARDS, id) => Object.hasOwn(CARDS, id) || id === 'militia'
export const cardName = (id, CARDS = globalCards()) => (CARDS && Object.hasOwn(CARDS, id) && CARDS[id].name) || (id === 'militia' ? 'Militia' : String(id))

// ---------- shape, load, save ----------
// Is this data the campaign can be read from at all? (Card names and such are left to validate.)
export function shapeError(d) {
  if (!isObj(d) || d.v !== 1) return 'This is not a campaign file (version 1).'
  if (!isObj(d.start) || !Array.isArray(d.start.deck) || !d.start.deck.every(isEntry) || !Number.isFinite(d.start.money)) return "The player's starting deck or money is missing."
  if (d.story !== undefined && !(isObj(d.story) && Array.isArray(d.story.opening) && d.story.opening.every(p => typeof p === 'string'))) return 'The opening story is broken.'
  if (!Array.isArray(d.rounds)) return 'The list of rounds is missing.'
  for (let i = 0; i < d.rounds.length; i++) {
    const r = d.rounds[i], bad = what => `Round ${i + 1}: ${what} is missing or broken.`
    if (!isObj(r)) return bad('the round')
    for (const k of ['id', 'president', 'brain', 'lesson', 'policyNote']) if (typeof r[k] !== 'string') return bad(k)
    if (!Number.isFinite(r.vp)) return bad('the VP target')
    if (!isObj(r.features)) return bad('the list of features')
    if (!Array.isArray(r.deck) || !r.deck.every(isEntry)) return bad("the opponent's deck")
    if (!Array.isArray(r.pick) || !r.pick.every(isEntry)) return bad('the card pick')
    if (!Array.isArray(r.shop) || !r.shop.every(s => isObj(s) && isEntry(s.card) && (s.price === undefined || Number.isFinite(s.price)))) return bad('the shop')
    if (!Array.isArray(r.policies) || r.policies.length !== 3 || !r.policies.every(p => p === null || Number.isInteger(p) || isRandom(p))) return bad('the policies')
    if (!isObj(r.lines) || !Object.values(r.lines).every(l => typeof l === 'string')) return bad('the voice lines')
  }
  return null
}

let base = shipped
export const loadShipped = () => clone(base)
export const setShipped = data => { base = clone(data) }   // after "Save to game files"

// The pages of the opening scene. Data from before there was a story (or with none of its own) tells the shipped one.
export function openingOf(data) {
  const own = data?.story?.opening
  return (Array.isArray(own) ? own : base.story?.opening || []).filter(p => typeof p === 'string' && p.trim())
}
// Saves and editor copies hold their own copy of every line. A line or opening page still word for word one that shipped
// before (any set in old-lines.json) becomes today's shipped one; anything edited is left alone.
// Changing shipped lines again: run `node tools/old-lines.cjs` first, which adds the set now out to old-lines.json.
export function upgradeLines(data) {
  const pages = data.story?.opening, today = base.story?.opening || []
  if (Array.isArray(pages)) pages.forEach((text, n) => {
    for (const set of oldLines) {
      const i = set.opening.indexOf(text)
      if (i >= 0 && today[i]) { pages[n] = today[i]; return }
    }
  })
  for (const r of data.rounds) {
    const now = base.rounds.find(x => x.id === r.id)
    if (!now) continue
    for (const [k, text] of Object.entries(r.lines)) {
      if (now.lines[k] && oldLines.some(set => Object.hasOwn(set.rounds, r.id) && set.rounds[r.id][k] === text)) r.lines[k] = now.lines[k]
    }
  }
}
function readEdit() {
  try {
    const d = JSON.parse(globalThis.localStorage.getItem(KEY))
    if (!d || shapeError(d)) return null
    upgradeLines(d)
    return d
  } catch (e) { return null }   // blocked storage or not JSON
}
export const hasEdit = () => !!readEdit()
// The editor's copy if there is a readable one, else the shipped rounds. With CARDS, a copy that validate() calls an error
// is passed over too (so a half-finished edit never reaches a real campaign).
export function loadRounds({ CARDS } = {}) {
  const d = readEdit()
  if (d && (!CARDS || !validate(d, CARDS).some(p => p.level === 'error'))) return d
  return loadShipped()
}
export function saveEdit(data) {
  try { globalThis.localStorage.setItem(KEY, JSON.stringify(data)); return true } catch (e) { return false }
}
export function resetEdit() {
  try { globalThis.localStorage.removeItem(KEY) } catch (e) { /* blocked */ }
}

// readable JSON: anything that fits on a line stays on one (the layout of rounds.json)
function format(v, indent = '') {
  const one = JSON.stringify(v)
  if (v === null || typeof v !== 'object' || one.length <= 150) return one
  const pad = indent + '  '
  if (Array.isArray(v)) return '[\n' + v.map(x => pad + format(x, pad)).join(',\n') + '\n' + indent + ']'
  return '{\n' + Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => pad + JSON.stringify(k) + ': ' + format(x, pad)).join(',\n') + '\n' + indent + '}'
}
export const exportJson = data => format(data) + '\n'
export function importJson(text) {
  let d
  try { d = JSON.parse(String(text).replace(/^\uFEFF/, '')) } catch (e) { throw new Error('That file is not readable JSON.') }
  const err = shapeError(d)
  if (err) throw new Error(err)
  return d
}

// ---------- random slots ----------
// The cards a random slot can give. opponent: without the shop cards. exclude: ids already used.
export function poolFor({ cost, faction } = {}, { opponent = false, CARDS = globalCards(), exclude } = {}) {
  if (!CARDS) return []
  return Object.keys(CARDS).filter(id => {
    const d = CARDS[id]
    return !d.token && !d.starter && !d.campaign && id !== 'militia' && !/back/i.test(id)
      && (d.status === undefined || d.status === 'auto')
      && (cost === undefined || cost === null || d.cost === cost)
      && (!faction || d.factions.includes(faction))
      && !(opponent && SHOP_CARDS.includes(id))
      && !(exclude && exclude.has(id))
  }).sort()
}
export const policyPool = ({ faction } = {}) => POLICY_IDS.filter(id => !faction || policyFaction(id) === faction)

// Default price of a shop slot (or card id): its own price, else 2 for a starter card, else the printed cost.
// null for a random slot without a price of its own (known once rolled).
export function priceOf(entry, CARDS = globalCards()) {
  const slot = isObj(entry) && 'card' in entry ? entry : { card: entry }
  if (Number.isFinite(slot.price) && slot.price >= 0) return slot.price
  if (typeof slot.card !== 'string') return null
  const d = CARDS && Object.hasOwn(CARDS, slot.card) ? CARDS[slot.card] : null
  if (slot.card === 'militia' || (d && !d.cost && (d.starter || d.campaign))) return 2
  return d?.cost ?? 0
}

function random(text) {   // a number in [0,1) from a text: FNV-1a, then one step of mulberry32
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  let a = h + 0x6D2B79F5 | 0, t = Math.imul(a ^ a >>> 15, 1 | a)
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
  return ((t ^ t >>> 14) >>> 0) / 4294967296
}

// The data with every random slot decided: deck, pick and shop entries are card ids, shop slots carry a price,
// policies are ids or null. Unknown cards and slots nothing matches are left out. Same data + seed = same result.
export function rollRandom(data, seed, CARDS = globalCards()) {
  const out = clone(data)
  const choose = (list, key) => list.length ? list[Math.floor(random(key) * list.length)] : null
  // one list of entries. noRepeat: a random card is never one already in the list
  const roll = (entries, key, { opponent = false, noRepeat = false } = {}) => {
    const used = noRepeat ? new Set(entries.filter(e => typeof e === 'string')) : null
    return entries.map((e, i) => {
      if (typeof e === 'string') return known(CARDS, e) ? e : null
      const id = choose(poolFor(e.random, { opponent, CARDS, exclude: used }), `${seed}|${key}|${i}`)
      if (id && used) used.add(id)
      return id
    })
  }
  out.start.deck = roll(out.start.deck, 'start').filter(Boolean)
  out.rounds.forEach((r, n) => {
    const key = `${n}|${r.id}`
    r.deck = roll(r.deck, key + '|deck', { opponent: true }).filter(Boolean)
    r.pick = roll(r.pick, key + '|pick', { noRepeat: true }).filter(Boolean)
    const ids = roll(r.shop.map(s => s.card), key + '|shop', { noRepeat: true })
    r.shop = r.shop.map((s, i) => ids[i] && { card: ids[i], price: priceOf({ card: ids[i], price: s.price }, CARDS) }).filter(Boolean)
    const taken = new Set(r.policies.filter(p => Number.isInteger(p)))
    r.policies = r.policies.map((p, i) => {
      if (p === null) return null
      if (Number.isInteger(p)) return POLICY_IDS.includes(p) ? p : null
      const id = choose(policyPool(p.random).filter(x => !taken.has(x)), `${seed}|${key}|policy|${i}`)
      if (id) taken.add(id)
      return id
    })
  })
  return out
}

// ---------- checks ----------
export const describeRandom = f => `random ${f.cost ?? ''}${f.cost === undefined || f.cost === null ? '' : ' cost '}${f.faction || ''} card`.replace(/\s+/g, ' ')

// [{round, path, msg, level}]. round = index in data.rounds, null for the start of the campaign or the whole file.
// level: 'error' = the round cannot be played properly, 'warn' = it plays, but probably not as meant.
export function validate(data, CARDS = globalCards()) {
  const out = []
  const broken = shapeError(data)
  if (broken) return [{ round: null, path: '', msg: broken, level: 'error' }]
  const add = (round, path, msg, level = 'error') => out.push({ round, path, msg, level })
  const cards = CARDS || {}
  const check = (round, e, path, where, opts) => {
    if (typeof e === 'string') { if (!known(cards, e)) add(round, path, `${where}: there is no card called "${e}".`) }
    else if (!poolFor(e.random, { ...opts, CARDS: cards }).length) add(round, path, `${where}: no card matches the ${describeRandom(e.random)}. It will be left out.`, 'warn')
  }
  data.story?.opening.forEach((p, i) => { if (!p.trim()) add(null, 'story', `Opening story: page ${i + 1} is empty. It will be skipped.`, 'warn') })
  if (!data.start.deck.length) add(null, 'start.deck', "The player's starting deck is empty.")
  data.start.deck.forEach((e, i) => check(null, e, `start.deck.${i}`, 'Your starting deck'))
  if (data.start.money < 0) add(null, 'start.money', 'Starting money cannot be below 0.')
  if (!data.rounds.length) add(null, 'rounds', 'There are no rounds.')
  const ids = new Set()
  data.rounds.forEach((r, n) => {
    if (ids.has(r.id)) add(n, 'id', `Two rounds share the name "${r.id}".`)
    ids.add(r.id)
    if (!PRESIDENTS.some(p => p.id === r.president)) add(n, 'president', `Unknown president "${r.president}".`)
    if (!BRAINS.includes(r.brain)) add(n, 'brain', `Unknown opponent brain "${r.brain}".`)
    if (!(r.vp >= 1) || !Number.isInteger(r.vp)) add(n, 'vp', 'The VP target must be a whole number, 1 or more.')
    if (!r.deck.length) add(n, 'deck', "The opponent's deck is empty.")
    r.deck.forEach((e, i) => {
      check(n, e, `deck.${i}`, 'Opponent deck', { opponent: true })
      if (SHOP_CARDS.includes(e)) add(n, `deck.${i}`, `Opponent deck: ${cardName(e, cards)} uses the shop, and opponents never shop.`, 'warn')
    })
    r.pick.forEach((e, i) => check(n, e, `pick.${i}`, 'Card pick'))
    r.shop.forEach((s, i) => {
      check(n, s.card, `shop.${i}`, 'Shop')
      if (s.price !== undefined && (s.price < 0 || !Number.isInteger(s.price))) add(n, `shop.${i}.price`, 'Shop: a price must be a whole number, 0 or more.')
    })
    if (r.shop.length && !r.features.shop) add(n, 'features.shop', 'This round has shop cards, but the shop is turned off.', 'warn')
    if (!r.shop.length && r.features.shop) add(n, 'shop', 'The shop is turned on but has no cards.', 'warn')
    if (r.features.shop && !r.features.money) add(n, 'features.money', 'The shop is on but money is off, so nothing can be paid for.', 'warn')
    r.policies.forEach((p, i) => {
      if (Number.isInteger(p) && !POLICY_IDS.includes(p)) add(n, `policies.${i}`, REMOVED_POLICIES.includes(p) ? `Policy ${p} holds shop cards and is not used in the campaign.` : `There is no policy ${p}.`)
      else if (isRandom(p) && !policyPool(p.random).length) add(n, `policies.${i}`, `No ${p.random.faction || ''} policy to pick from.`, 'warn')
    })
  })
  return out
}
