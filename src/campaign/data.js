// Campaign data: the shipped rounds (rounds.json), the editor's copy in this browser, checks, and the dice for random slots.
// No DOM. Used by the editor, the campaign screens, story.js, node tests and the dev server's "Save to game files" (vite.config.js).
//
// campaign (v2) = { v:2, story:{opening:[page]}, start:{deck:[Entry],money,node}, lives:0|N, counters:[name], hidden?:[counter name],
//                   nodes:{ id: Node }, decks:[{id,name,cards:[Entry]}], name?, id?, lifeText?, outText? }
// lifeText: said when a life is lost (the player then also sees which bot they are: losses + 1); outText: when all are gone.
// A scene or ending may have heading (the name at the top of its window); a fight kicker (the words above the opponent's name).   Node = fight | scene | branch | end | puzzle (see newNode)
// page = 'text' | { text, image }   image: a picture of this page's own; without one the box's picture stays.
// fight.turns = win by the end of this turn or lose; 0 = no limit; missing (older data) = max(8, vp + 3).
// Campaigns: rounds.json is the one players get. Others are drafts/<id>.json = {id, name, data}, which only the dev server
// hands out (library.js, vite.config.js): nothing here may import them, or they would end up on the live site.
// decks = the player's other decks. The normal one is start.deck (id 'main', name start.deckName). A fight says which one is used
// with playerDeck: id. Effects card/purge and the "cards in the deck" condition may name one (deck: id); {resetDeck: id} restarts one.
// puzzle = { intro:[page], puzzle: null | {from:'builtin',id} | {from:'custom',position,name,hint,solved}, tries: 0 (no limit)|N,
//            canSkip, countLoss, win: Out, lose: Out + {mode:'go'|'life'} }
// Out    = { to:'id'|null, effects:[Effect] }
// Effect = {points:{faction,n}} | {counter:{name,n}} | {money:n} | {card:Entry} | {purge:{n}}
//          points, counters, money and unlocks may carry keep:true: stays even after a retry or a return to a checkpoint
// Cond   = {what:'points:Fascist'|'counter:NAME'|'losses'|'turns'|'minutes'|'money'|'deck'|'top', op:'>='|'<='|'=', value}
//          | {all:[Cond]} | {any:[Cond]}
// rooms (optional; absent in campaigns without any) = { id: {name, picture, x, y, objects:[Thing]} }
// Thing = { id, kind, label, box:[x,y,w,h] as fractions of the picture, if: Cond|null, hide, once, to, effects }
// Any "to" = box id | 'room:<id>' | for things also 'screen:map|deck|purge|rules|chat|internet' (the story stays where it is).
// desktop (optional; missing = no computer) = { apps:[App], pages:[Page] }   Jim's computer
//          webcamDarkAfter (optional) = an unlock: once the player has it the webcam has no picture any more
// App = { id: 'webcam'|'prompt'|'map'|'internet'|'chat', if: Cond|null, to?: 'room:<id>' (webcam), chats?: [Chat] (chat) }   order = dock order
// Chat = { id, title, if, once, to: scene id }   Page = { id, title, image, body:[paragraph], if, effects (given once; no purge) }
// Unlocks: effect {flag:'name'} or {flag:'name', off:true}; condition {what:'flag:name', op:'=', value:1|0}.
// A scene may have style 'chat'|'terminal' (none = window) and its pages a speaker of their own.
// old data (v1) = { v:1, story?, start:{deck,money}, rounds:[Round] }; migrate() turns it into v2.
// former.json = the campaigns that shipped as rounds.json before today's: an editor copy equal to one of them is no edit.
// Entry       = 'card-id' | { random:{ cost?, faction?, path? } }   path: the faction follows the player's path points
// shop slot   = { card:Entry, price? }         policy = null | 1..28 | { random:{ faction? } }
// CARDS is the game's card table. In the browser it is found by itself; elsewhere pass it in.
import shipped from './rounds.json' with { type: 'json' }
import presidents from './presidents.json' with { type: 'json' }
import oldLines from './old-lines.json' with { type: 'json' }
import former from './former.json' with { type: 'json' }
import daily from '../puzzles.json' with { type: 'json' }
import { RULES, cleanPosition } from '../puzzle-data.js'

export const PRESIDENTS = presidents
export const KEY = 'race.campaign.edit'
const BASE = KEY + '.base'   // the game file that old single copy was started from (its fingerprint)
export const KEPT = KEY + '.kept'   // versions put aside before there was a list: [{who:'mine'|'game', base, text}]
const LADDER = former[former.length - 1]   // the last list of rounds that shipped
export const EVENTS = ['intro', 'lay', 'reveal', 'activate', 'election', 'buy', 'turn2', 'turn3', 'bonus', 'win', 'lose']
export const FEATURES = ['popularity', 'money', 'shop', 'classified', 'policies', 'overthrow']
export const BRAINS = ['easy', 'medium', 'hard', 'overthrow', 'rl', 'lincoln']
export const FACTIONS = ['Corporate', 'Progressive', 'Fascist', 'Foreigner', 'Conspiracy', 'Citizen', 'Child', 'State', 'Cabal', 'Parasite']
export const POLICY_FACTIONS = ['Corporate', 'Foreigner', 'Fascist', 'Conspiracy', 'Progressive']
// cards whose text reaches into the shop: random slots never give them to an opponent (opponents don't shop)
export const SHOP_CARDS = ['intern', 'foreign-aid', 'hyperstition', 'bull', 'houthi-pirates', 'victim']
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

const globalTables = () => { try { return (0, eval)('typeof CARDS !== "undefined" && typeof POLICIES !== "undefined" ? { cards: CARDS, policies: POLICIES } : null') } catch (e) { return null } }
const globalCards = () => { try { return (0, eval)('typeof CARDS !== "undefined" ? CARDS : null') } catch (e) { return null } }

// The card table from the text of core.js, for places where the game is not running (node).
export function parseCards(source) {
  const raw = /const RAW=`([\s\S]*?)`;/.exec(source)
  if (!raw) throw new Error('card table not found in core.js')
  const keep = { 'russian-bot-farm': 'russain-bot-farm', 'chinese-businesswoman': 'chinese-businessman', 'confederate-statue': 'supreme-commander', 'russian-bot': 'brat', 'foreign-aids': 'foreign-aid', 'macro-plastics-holding-red-40': 'red-40' }, cards = {}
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
  if (d.story !== undefined && !(isObj(d.story) && Array.isArray(d.story.opening) && d.story.opening.every(isPage))) return 'The opening story is broken.'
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

let base = globalThis.__CAMPAIGN_SHIPPED || shipped   // the global is for tests
export const loadShipped = () => clone(base)
export const setShipped = data => { base = clone(data) }   // after "Save to game files"

// ---------- pages ----------
export const pageText = p => (typeof p === 'string' ? p : typeof p?.text === 'string' ? p.text : '')
export const pageImage = p => (isObj(p) && typeof p.image === 'string' && p.image) || null
export const pageSpeaker = p => (isObj(p) && typeof p.speaker === 'string' && p.speaker) || null
export const isPage = p => typeof p === 'string' || (isObj(p) && typeof p.text === 'string' && (p.image === undefined || p.image === null || typeof p.image === 'string') && (p.speaker === undefined || p.speaker === null || typeof p.speaker === 'string'))
export const makePage = (text, image, speaker) => (image || speaker ? { text, ...(image ? { image } : {}), ...(speaker ? { speaker } : {}) } : text)
// a page with words or a picture of its own; anything else is skipped
export const hasPage = p => !!(pageText(p).trim() || pageImage(p))
export const defaultTurns = vp => Math.max(8, (+vp || 0) + 3)

// The pages of the opening scene. Data from before there was a story (or with none of its own) tells the shipped one.
export function openingOf(data) {
  const own = data?.story?.opening
  return (Array.isArray(own) ? own : base.story?.opening || []).filter(p => isPage(p) && hasPage(p))
}
// Saves and editor copies hold their own copy of every line. A line or opening page still word for word one that shipped
// before (any set in old-lines.json) becomes today's shipped one; anything edited is left alone.
// Changing shipped lines again: run `node tools/old-lines.cjs` first, which adds the set now out to old-lines.json.
export function upgradeLines(data) {
  const pages = data.story?.opening, today = LADDER.story.opening
  if (Array.isArray(pages)) pages.forEach((text, n) => {
    for (const set of oldLines) {
      const i = set.opening.indexOf(text)
      if (i >= 0 && today[i]) { pages[n] = today[i]; return }
    }
  })
  const rounds = data.rounds || Object.entries(data.nodes || {}).filter(([, n]) => n.type === 'fight').map(([id, n]) => ({ id, lines: n.lines }))
  for (const r of rounds) {
    const now = LADDER.rounds.find(x => x.id === r.id)
    if (!now) continue
    for (const [k, text] of Object.entries(r.lines || {})) {
      if (now.lines?.[k] && oldLines.some(set => Object.hasOwn(set.rounds, r.id) && set.rounds[r.id][k] === text)) r.lines[k] = now.lines[k]
    }
  }
}
function readEdit() {
  try {
    const d = JSON.parse(globalThis.localStorage.getItem(KEY))
    if (!d || (d.v === 2 ? shapeError2(d) : shapeError(d))) return null
    upgradeLines(d)
    return d
  } catch (e) { return null }   // blocked storage or not JSON
}
// ---------- the person's copy and the game files ----------
const sorted = v => (Array.isArray(v) ? v.map(sorted) : isObj(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : v)
const hashOf = d => { const text = JSON.stringify(sorted(d)); return `${text.length}.${Math.floor(random(text) * 4294967296).toString(36)}` }
// What a campaign holds, as a short text: the same for the old and new kind, and wherever the boxes stand on the map.
// The campaign's own name and id are not part of what it holds.
export function fingerprint(any) {
  const d = migrate(any)
  if (!d) return null
  delete d.id; delete d.name
  for (const n of Object.values(d.nodes)) {
    delete n.x; delete n.y
    // a turn limit nobody chose reads as before there were any
    if (n.type === 'fight' && n.turns === defaultTurns(n.vp)) delete n.turns
  }
  for (const r of Object.values(d.rooms || {})) { delete r.x; delete r.y }
  return hashOf(d)
}
// The same with the places on the map: has this campaign been changed at all?
export function stamp(any) {
  const d = migrate(any)
  if (!d) return null
  delete d.id; delete d.name
  return hashOf(d)
}
const disk = k => { try { return globalThis.localStorage.getItem(k) } catch (e) { return null } }
// The copy in this browser when it is the person's own work: not today's game file, not one that shipped before, and not
// the game file it was started from (an untouched copy of any of those is no edit).
export const isShipped = mine => mine === fingerprint(base) || former.some(f => fingerprint(f) === mine)
export function realEdit() {
  const d = readEdit()
  if (!d) return null
  const mine = fingerprint(d)
  if (mine === disk(BASE) || isShipped(mine)) return null
  return d
}

// ---------- one browser copy for each campaign ----------
// race.campaign.c.<id> = {data, base, at}: the editor's changes to one campaign. base = stamp() of the saved file they were
// made on, or null for a campaign that exists only in this browser. No record = the file as it is. The editor writes these
// (library.js). race.campaign.edit, the single copy from before there was a list, is read until the editor has taken it over
// and is never removed.
export const RECORD = 'race.campaign.c.'
export const MOVED = 'race.campaign.migrated'
export const DEFAULT_ID = 'my-campaign', DEFAULT_NAME = 'My campaign'
export const cleanId = id => (typeof id === 'string' && /^[a-z0-9][a-z0-9-]{0,47}$/.test(id) ? id : null)
export const playersId = () => cleanId(base?.id) || DEFAULT_ID
export const campaignName = data => String(data?.name || '').trim().slice(0, 40) || DEFAULT_NAME
export function readRecord(id) {
  try {
    const r = JSON.parse(disk(RECORD + id)), data = r && migrate(r.data)
    return data ? { ...r, data, raw: r.data } : null
  } catch (e) { return null }
}
// The copy of the players' campaign that New campaign and Play use instead of the file, or null.
function playersCopy() {
  // until the editor has sorted the old single copy: it counts when it was made on today's file (or says nothing)
  if (!disk(MOVED)) { const own = realEdit(); return own && (!disk(BASE) || disk(BASE) === fingerprint(base)) ? own : null }
  const r = readRecord(playersId())
  return r && !r.trashed && r.base === stamp(base) ? r.data : null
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
  const err = d?.v === 2 ? shapeError2(d) : shapeError(d)
  if (err) throw new Error(err)
  return migrate(d)
}

// ---------- random slots ----------
// The cards a random slot can give. opponent: without the shop cards. exclude: ids already used.
export function poolFor({ cost, faction } = {}, { opponent = false, CARDS = globalCards(), exclude } = {}) {
  if (!CARDS) return []
  return Object.keys(CARDS).filter(id => {
    const d = CARDS[id]
    return !d.token && !d.starter && !d.campaign && !d.retired && id !== 'militia' && !/back/i.test(id)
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

export function random(text) {   // a number in [0,1) from a text: FNV-1a, then one step of mulberry32
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  let a = h + 0x6D2B79F5 | 0, t = Math.imul(a ^ a >>> 15, 1 | a)
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
  return ((t ^ t >>> 14) >>> 0) / 4294967296
}

// How much a card belongs to the player's path: the points of all its factions together.
export const pathWeight = (id, points = {}, CARDS = globalCards()) => (CARDS[id]?.factions || []).reduce((s, f) => s + Math.max(0, points[f] || 0), 0)
// One Entry decided. key makes the dice: same key, same card. Returns a card id or null. With random.path, cards of the player's
// factions come up in proportion to their points (cards of none are not offered); with no points, any card.
export function rollEntry(entry, key, { points, opponent = false, exclude, CARDS = globalCards() } = {}) {
  if (typeof entry === 'string') return known(CARDS, entry) ? entry : null
  let pool = poolFor(entry.random, { opponent, exclude, CARDS })
  if (!pool.length) return null
  let weights = null
  if (entry.random.path) {
    const w = pool.map(id => pathWeight(id, points, CARDS))
    if (w.some(x => x > 0)) { pool = pool.filter((id, i) => w[i] > 0); weights = w.filter(x => x > 0) }
  }
  const r = random(key)
  if (!weights) return pool[Math.floor(r * pool.length)]
  let at = r * weights.reduce((a, b) => a + b, 0)
  for (let i = 0; i < pool.length; i++) { at -= weights[i]; if (at < 0) return pool[i] }
  return pool[pool.length - 1]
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
export const describeRandom = f => `random ${f.cost ?? ''}${f.cost === undefined || f.cost === null ? '' : ' cost '}${f.path ? 'path' : f.faction || ''} card`.replace(/\s+/g, ' ')

// [{round, path, msg, level}]. round = index in data.rounds, null for the start of the campaign or the whole file.
// level: 'error' = the round cannot be played properly, 'warn' = it plays, but probably not as meant.
export function validate(data, CARDS = globalCards()) {
  if (data?.v === 2) return validate2(data, CARDS)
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

// ---------- campaign v2: shape, migration ----------
export const PATHS = POLICY_FACTIONS   // the factions that have path points
export const NODE_TYPES = ['fight', 'scene', 'branch', 'end', 'puzzle']
export const OPS = ['>=', '<=', '=']
export const WHATS = [...PATHS.map(f => 'points:' + f), 'losses', 'turns', 'minutes', 'money', 'deck', 'top']   // plus 'counter:NAME'
export const LOSE_MODES = ['retry', 'life', 'go']

// ---------- the player's decks ----------
export const MAIN = 'main'
export const playerDecks = data => [{ id: MAIN, name: data?.start?.deckName || 'Main deck', cards: data?.start?.deck || [] },
  ...(Array.isArray(data?.decks) ? data.decks : [])]
export const deckById = (data, id) => (id ? playerDecks(data).find(d => d.id === id) || null : null)
export const deckName = (data, id) => deckById(data, id)?.name || 'a deck that is gone'
export const hasDecks = data => !!data?.decks?.length
// which deck a fight box uses: its own choice, else (or when that deck is gone) the main one
export const fightDeck = (data, node) => (deckById(data, node?.playerDeck) ? node.playerDeck : MAIN)
export function newDeckId(data) {
  let n = 1
  while (deckById(data, `deck-${n}`)) n++
  return `deck-${n}`
}
// every place in the campaign that names a deck: visit(holder, key)
export function deckRefs(data, id, visit = () => {}) {
  let count = 0
  const hit = (holder, key) => { count++; visit(holder, key) }
  const walk = v => {
    if (!v || typeof v !== 'object') return
    if (v.playerDeck === id) hit(v, 'playerDeck')
    if (v.resetDeck === id) hit(v, 'resetDeck')
    if (v.deck === id && (v.card !== undefined || v.purge !== undefined || v.what === 'deck')) hit(v, 'deck')
    Object.values(v).forEach(walk)
  }
  walk(data.nodes); walk(data.rooms); walk(data.desktop)
  return count
}

// an ending that only says the story goes on is not the end of it
export const toBeContinued = node => node?.type === 'end' && /^to be continued/i.test(String(node.title || pageText(node.text?.[0]) || '').trim())

// ---------- puzzle boxes ----------
// the built-in puzzles (the daily ones); window.__PUZZLES replaces them in tests, as in puzzle.js
export const builtinPuzzles = () => (globalThis.__PUZZLES || daily.puzzles || []).filter(p => p?.id && Array.isArray(p.position?.players))
// What a puzzle box holds: { name, hint, position, custom }, or null when there is none (or the built-in one is gone).
export function puzzleOf(node) {
  const p = node?.puzzle
  if (p?.from === 'custom') return isObj(p.position) ? { name: p.name || 'Your puzzle', hint: p.hint || '', position: p.position, custom: true } : null
  const found = p?.from === 'builtin' && builtinPuzzles().find(x => x.id === p.id)
  return found ? { name: found.title || found.id, hint: found.hint || '', position: found.position, custom: false } : null
}
// Can this puzzle be failed at all? Without a limit on tries and without "Give up" the player stays until it is solved.
export const canFail = node => (node?.tries || 0) > 0 || !!node?.canSkip
// Does a loss here lead somewhere of its own?
export const lossGoes = node => node?.lose?.mode === 'go' && (node.type !== 'puzzle' || canFail(node))
function normPuzzle(p) {
  if (p?.from === 'builtin' && typeof p.id === 'string') return { from: 'builtin', id: p.id }
  if (p?.from === 'custom' && isObj(p.position)) return { from: 'custom', position: p.position, name: str(p.name).slice(0, 40), hint: str(p.hint).slice(0, 160), solved: p.solved === true }
  return null
}

const str = (v, d = '') => (typeof v === 'string' ? v : d)
const num = (v, d = 0) => (Number.isFinite(v) ? v : d)
const arr = v => (Array.isArray(v) ? v : [])
const newOut = to => ({ to: to ?? null, effects: [] })

// A new box for the map, ready to play as it is.
export function newNode(type) {
  const base = { type, title: '', x: 0, y: 0 }
  if (type === 'fight') return { ...base, president: 'washington', name: '', portrait: null, brain: 'easy', vp: 5, turns: defaultTurns(5),
    features: Object.fromEntries(FEATURES.map(f => [f, f !== 'shop'])), deck: ['protestor', 'voter', 'militia', 'militia'], policies: [null, null, null],
    policyNote: '', pick: [], shop: [], lesson: '', lines: {}, checkpoint: false, playerDeck: MAIN, win: newOut(), lose: { mode: 'retry', ...newOut() } }
  if (type === 'scene') return { ...base, speaker: '', image: null, text: [''], choices: [], next: newOut() }
  if (type === 'branch') return { ...base, rules: [], else: newOut() }
  if (type === 'end') return { ...base, text: [''], image: null, good: true }
  if (type === 'puzzle') return { ...base, intro: [], puzzle: null, tries: 0, canSkip: true, countLoss: false, win: newOut(), lose: { mode: 'go', ...newOut() } }
  throw new Error('unknown box type ' + type)
}
export function newId(data, type) {
  let n = 1
  while (Object.hasOwn(data.nodes, `${type}-${n}`)) n++
  return `${type}-${n}`
}

// Missing fields are filled in, so a half-made box never loses the rest of the campaign.
function normOut(o) { return { ...(isObj(o) ? o : {}), to: str(o?.to) || null, effects: arr(o?.effects).filter(isObj) } }
function normNode(n) {
  const out = { ...newNode(n.type), ...clone(n) }
  out.title = str(out.title); out.x = num(out.x); out.y = num(out.y)
  if (n.type === 'fight') {
    out.turns = Number.isFinite(n.turns) ? Math.max(0, Math.floor(n.turns)) : defaultTurns(out.vp)
    if (!isObj(n.features)) out.features = newNode('fight').features
    for (const k of ['deck', 'pick']) out[k] = arr(out[k]).filter(isEntry)
    out.shop = arr(out.shop).filter(s => isObj(s) && isEntry(s.card))
    out.policies = [0, 1, 2].map(i => { const p = arr(out.policies)[i]; return Number.isInteger(p) || isRandom(p) ? p : null })
    out.lines = isObj(out.lines) ? out.lines : {}
    out.playerDeck = str(out.playerDeck) || MAIN
    out.win = normOut(n.win)
    out.lose = { ...normOut(n.lose), mode: LOSE_MODES.includes(n.lose?.mode) ? n.lose.mode : 'retry' }
  } else if (n.type === 'scene') {
    out.text = arr(out.text).filter(isPage)
    out.choices = arr(out.choices).filter(isObj).map(c => ({ ...normOut(c), text: str(c.text), if: c.if || null, hide: !!c.hide,
      ...(c.why !== undefined ? { why: str(c.why) } : {}) }))
    out.next = normOut(n.next)
    if (!SCENE_STYLES.includes(out.style) || out.style === 'window') delete out.style
  } else if (n.type === 'branch') {
    out.rules = arr(out.rules).filter(isObj).map(r => ({ ...normOut(r), if: r.if || null }))
    out.else = normOut(n.else)
  } else if (n.type === 'puzzle') {
    out.intro = arr(out.intro).filter(isPage)
    out.puzzle = normPuzzle(out.puzzle)
    out.tries = Math.max(0, Math.floor(num(out.tries)))
    out.canSkip = !!out.canSkip; out.countLoss = !!out.countLoss
    out.win = normOut(n.win)
    out.lose = { ...normOut(n.lose), mode: n.lose?.mode === 'life' ? 'life' : 'go' }
  } else out.text = arr(out.text).filter(isPage)
  return out
}

// ---------- rooms and unlocks ----------
export const SCENE_STYLES = ['window', 'chat', 'terminal']
export const KINDS = ['computer', 'phone', 'door', 'bed', 'tv', 'paper', 'other']
export const SCREENS = [['map', 'The map'], ['deck', 'Your deck'], ['purge', 'The purge pile'], ['rules', 'The rules'], ['chat', 'The chat'], ['internet', 'The internet']]
export const ROOM = 'room:'
export const isRoom = to => typeof to === 'string' && to.startsWith(ROOM)
export const isScreen = to => typeof to === 'string' && to.startsWith('screen:')
export const screenName = to => SCREENS.find(s => 'screen:' + s[0] === to)?.[1] || null
export const hasRooms = data => !!data?.rooms && Object.keys(data.rooms).length > 0
// a room seen as a box of the map and of the story: type 'room', and it writes through to the room
export function roomBox(room) {
  const at = k => ({ enumerable: true, get: () => room[k], set: v => { room[k] = v } })
  return Object.defineProperties({ type: 'room', room }, { title: at('name'), x: at('x'), y: at('y'), objects: at('objects') })
}
// the box or room a "to" names, or null
export function boxAt(data, id) {
  if (!data || !id) return null
  if (isRoom(id)) {
    const key = id.slice(ROOM.length)
    return data.rooms && Object.hasOwn(data.rooms, key) ? roomBox(data.rooms[key]) : null
  }
  return Object.hasOwn(data.nodes, id) ? data.nodes[id] : null
}
// every box and room by the id a "to" uses
export const boxes = data => (data.rooms ? { ...data.nodes, ...Object.fromEntries(Object.entries(data.rooms).map(([k, r]) => [ROOM + k, roomBox(r)])) } : data.nodes)

const clamp01 = (v, d) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : d)
export function normBox(b) {
  const list = Array.isArray(b) ? b : []
  const w = Math.max(0.03, clamp01(list[2], 0.2)), h = Math.max(0.03, clamp01(list[3], 0.2))
  return [Math.min(clamp01(list[0], 0.4), 1 - w), Math.min(clamp01(list[1], 0.4), 1 - h), w, h].map(v => Math.round(v * 1000) / 1000)
}
export function newThing(room, box) {
  let n = 1
  while (room.objects.some(o => o.id === 'thing-' + n)) n++
  return { id: 'thing-' + n, kind: 'other', label: '', box: normBox(box), if: null, hide: false, once: false, to: null, effects: [] }
}
export const newRoom = () => ({ name: '', picture: null, x: 0, y: 0, objects: [] })
export function newRoomId(data) {
  let n = 1
  while (Object.hasOwn(data.rooms || {}, 'room-' + n)) n++
  return 'room-' + n
}
function normRoom(r) {
  const seen = new Set()
  const objects = arr(r.objects).filter(isObj).map((o, i) => {
    let id = str(o.id) || `thing-${i + 1}`
    while (seen.has(id)) id += '-b'
    seen.add(id)
    return { ...o, id, kind: KINDS.includes(o.kind) ? o.kind : 'other', label: str(o.label), box: normBox(o.box), if: o.if || null, hide: !!o.hide, once: !!o.once, ...normOut(o) }
  })
  return { ...r, name: str(r.name), picture: str(r.picture) || null, x: num(r.x), y: num(r.y), objects }
}
// ---------- Jim's computer ----------
export const APPS = [['webcam', 'Webcam'], ['prompt', 'Prompt'], ['map', 'Map'], ['internet', 'Internet'], ['chat', 'Bot chat']]
export const appName = id => APPS.find(a => a[0] === id)?.[1] || id
export const deskApp = (data, id) => data?.desktop?.apps.find(a => a.id === id) || null
export const chatsOf = data => deskApp(data, 'chat')?.chats || []
export const pagesOf = data => data?.desktop?.pages || []
export function newDeskId(list, stem) {
  let n = 1
  while (list.some(x => x.id === `${stem}-${n}`)) n++
  return `${stem}-${n}`
}
export const newApp = id => ({ id, if: null, ...(id === 'chat' ? { chats: [] } : {}) })
export const newPage = data => ({ id: newDeskId(pagesOf(data), 'page'), title: '', image: null, body: [], if: null, effects: [] })
// the internet (desktop.site, desktop.searches): the name over it, and what typing finds
export const SITE = { name: 'Robopedia', tagline: 'The encyclopedia any bot can edit' }
export const siteOf = data => ({ name: data?.desktop?.site?.name?.trim() || SITE.name, tagline: data?.desktop?.site ? String(data.desktop.site.tagline ?? '').trim() : SITE.tagline })
export const searchesOf = data => data?.desktop?.searches || []
export const newSearch = data => ({ id: newDeskId(searchesOf(data), 'search'), words: [], results: [], if: null })
// a page's text as [{ head } | { text }]: a line starting "# " is a heading
export function blocksOf(body) {
  const out = []
  for (const t of arr(body)) {
    const lines = String(t).split('\n')
    while (lines.length && /^\s*#\s/.test(lines[0])) out.push({ head: lines.shift().replace(/^\s*#\s+/, '').trim() })
    const text = lines.join('\n').trim()
    if (text) out.push({ text })
  }
  return out
}
// the pages a player can get to by searching and then following links
export function findable(data) {
  const pages = pagesOf(data), have = new Set(pages.map(p => p.id)), seen = new Set()
  const todo = searchesOf(data).filter(x => x.words.length).flatMap(x => x.results)
  while (todo.length) {
    const id = todo.pop()
    if (seen.has(id) || !have.has(id)) continue
    seen.add(id)
    todo.push(...(pages.find(p => p.id === id).links || []))
  }
  return seen
}
export const newChat = data => ({ id: newDeskId(chatsOf(data), 'chat'), title: '', if: null, once: false, to: null })
function normList(list, stem, shape) {
  const seen = new Set()
  return arr(list).filter(isObj).map(x => {
    let id = str(x.id) || newDeskId([...seen].map(i => ({ id: i })), stem)
    while (seen.has(id)) id += '-b'
    seen.add(id)
    return { ...x, id, ...shape(x) }
  })
}
const strings = v => arr(v).filter(t => typeof t === 'string' && t.trim())
function normDesktop(d) {
  const apps = []
  for (const a of arr(d.apps).filter(isObj)) {
    if (!APPS.some(x => x[0] === a.id) || apps.some(x => x.id === a.id)) continue
    const out = { ...a, if: a.if || null }
    if (a.id !== 'webcam' || !isRoom(a.to)) delete out.to
    if (a.id === 'chat') out.chats = normList(a.chats, 'chat', c => ({ title: str(c.title), if: c.if || null, once: !!c.once, to: str(c.to) || null }))
    apps.push(out)
  }
  const pages = normList(d.pages, 'page', p => ({ title: str(p.title), image: str(p.image) || null, body: arr(p.body).filter(t => typeof t === 'string'), if: p.if || null,
    effects: arr(p.effects).filter(e => isObj(e) && !e.purge),
    // only where there are any, so campaigns from before stay as they were
    ...(p.links !== undefined ? { links: strings(p.links) } : {}), ...(p.note !== undefined ? { note: str(p.note) } : {}), ...(p.caption !== undefined ? { caption: str(p.caption) } : {}),
    ...(p.facts !== undefined ? { facts: arr(p.facts).filter(isObj).map(f => ({ name: str(f.name), value: str(f.value) })) } : {}) }))
  const { webcamDarkAfter: dark, ...rest } = d
  return { ...rest, apps, pages,
    ...(str(dark) ? { webcamDarkAfter: str(dark) } : {}),
    ...(d.site !== undefined ? { site: { name: str(d.site?.name), tagline: str(d.site?.tagline) } } : {}),
    ...(d.searches !== undefined ? { searches: normList(d.searches, 'search', x => ({ words: strings(x.words), results: [...new Set(strings(x.results))], if: x.if || null })) } : {}) }
}

// every unlock named anywhere in the campaign
export function flagNames(data) {
  const out = new Set()
  const walk = v => {
    if (!v || typeof v !== 'object') return
    if (typeof v.flag === 'string' && v.flag) out.add(v.flag)
    if (typeof v.what === 'string' && v.what.startsWith('flag:') && v.what.length > 5) out.add(v.what.slice(5))
    Object.values(v).forEach(walk)
  }
  walk(data?.nodes); walk(data?.rooms); walk(data?.desktop)
  if (data?.desktop?.webcamDarkAfter) out.add(data.desktop.webcamDarkAfter)
  return [...out].sort((a, b) => a.localeCompare(b))
}

export function shapeError2(d) {
  if (!isObj(d) || d.v !== 2) return 'This is not a campaign file.'
  if (!isObj(d.start) || !Array.isArray(d.start.deck) || !d.start.deck.every(isEntry) || !Number.isFinite(d.start.money)) return "The player's starting deck or money is missing."
  if (d.story !== undefined && !(isObj(d.story) && Array.isArray(d.story.opening) && d.story.opening.every(isPage))) return 'The opening story is broken.'
  if (!isObj(d.nodes)) return 'The boxes of the campaign are missing.'
  if (d.decks !== undefined && !(Array.isArray(d.decks) && d.decks.every(x => isObj(x) && typeof x.id === 'string' && x.id && x.id !== MAIN && Array.isArray(x.cards) && x.cards.every(isEntry)))) return "The player's decks are broken."
  for (const [id, n] of Object.entries(d.nodes)) if (!isObj(n) || !NODE_TYPES.includes(n.type)) return `The box "${id}" is broken.`
  if (d.rooms !== undefined && !(isObj(d.rooms) && Object.values(d.rooms).every(r => isObj(r) && Array.isArray(r.objects)))) return 'The rooms are broken.'
  if (d.desktop !== undefined && !(isObj(d.desktop) && Array.isArray(d.desktop.apps) && Array.isArray(d.desktop.pages))) return "Jim's computer is broken."
  return null
}

function fromV1(d) {
  const data = clone(d)
  upgradeLines(data)
  const ids = []
  data.rounds.forEach((r, i) => {
    let id = r.id || `fight-${i + 1}`, n = 2
    while (ids.includes(id) || id === 'ending') id = `${r.id}-${n++}`
    ids.push(id)
  })
  const nodes = {}
  data.rounds.forEach((r, i) => {
    const { id, ...round } = r
    nodes[ids[i]] = normNode({ ...round, type: 'fight', title: PRESIDENTS.find(p => p.id === r.president)?.name || r.president,
      x: i * 260, y: 0, first: i === 0 ? 0 : null, checkpoint: false,
      win: newOut(ids[i + 1] || 'ending'), lose: { mode: 'retry', to: null, effects: [] } })
  })
  if (ids.length) nodes.ending = normNode({ type: 'end', title: 'The end', x: ids.length * 260, y: 0, text: ['You won every election.'], image: null, good: true })
  return { v: 2, start: { deck: data.start.deck, money: data.start.money, node: ids[0] ?? null },
    story: data.story || { opening: clone(LADDER.story.opening) }, lives: 0, counters: [], decks: [], nodes }
}

// any stored or imported campaign as v2, or null when it cannot be read
export function migrate(any) {
  if (isObj(any) && any.v === 2) {
    if (shapeError2(any)) return null
    const d = clone(any)
    d.start.node = str(d.start.node) || null
    d.lives = Math.max(0, Math.floor(num(d.lives)))
    d.counters = arr(d.counters).filter(c => typeof c === 'string')
    d.decks = arr(d.decks).map(x => ({ ...x, name: str(x.name) || x.id }))
    d.story = d.story || { opening: clone(base.story?.opening || []) }
    // what is said when a life is lost; only where written, so other campaigns stay as they were
    for (const k of ['lifeText', 'outText']) if (d[k] !== undefined && typeof d[k] !== 'string') delete d[k]
    for (const [id, n] of Object.entries(d.nodes)) d.nodes[id] = normNode(n)
    for (const [id, r] of Object.entries(d.rooms || {})) d.rooms[id] = normRoom(r)
    if (d.desktop) d.desktop = normDesktop(d.desktop)
    upgradeLines(d)
    return d
  }
  return shapeError(any) ? null : fromV1(any)
}

// The campaign a new game is made from: the editor's copy if it is readable (and, with CARDS, playable), else the shipped one.
export function loadCampaign({ CARDS } = {}) {
  const d = migrate(playersCopy())
  if (d && (!CARDS || !validate(d, CARDS).some(p => p.level === 'error'))) return d
  return migrate(base)
}

// ---------- the ways out of a box ----------
const short = (t, n = 28) => { const s = String(t || '').trim(); return s.length > n ? s.slice(0, n - 1) + '\u2026' : s }
export function outs(node) {
  if (!node) return []
  if (node.type === 'fight') return [{ key: 'win', label: 'If they win', out: node.win },
    { key: 'lose', label: node.lose?.mode === 'go' ? 'If they lose' : node.lose?.mode === 'life' ? 'If they lose: lose a life' : 'If they lose: try again', out: node.lose }]
  if (node.type === 'puzzle') return [{ key: 'win', label: 'If they solve it', out: node.win },
    { key: 'lose', label: node.lose?.mode === 'life' ? 'If they fail: lose a life' : 'If they fail', out: node.lose }]
  if (node.type === 'scene') return node.choices.length
    ? node.choices.map((c, i) => ({ key: 'choice:' + i, label: short(c.text) || `Choice ${i + 1}`, out: c }))
    : [{ key: 'next', label: 'Continue', out: node.next }]
  if (node.type === 'room') return node.objects.map(o => ({ key: 'obj:' + o.id, label: short(o.label) || o.kind, out: o }))
  if (node.type === 'branch') return [...node.rules.map((r, i) => ({ key: 'rule:' + i, label: short(describeCond(r.if)) || `Rule ${i + 1}`, out: r })),
    { key: 'else', label: 'Otherwise', out: node.else }]
  return []
}
// connect (or with null, disconnect) one way out. Connecting a fight's loss makes it "go somewhere".
export function setOut(node, key, toId) {
  const found = outs(node).find(o => o.key === key)
  if (!found) return node
  let out = found.out
  if (!out) out = node[key] = key === 'lose' ? { mode: 'retry', to: null, effects: [] } : newOut()
  out.to = toId ?? null
  // a puzzle's loss has no "try again" of its own: an unconnected one just goes nowhere yet
  if (key === 'lose') { if (toId) out.mode = 'go'; else if (out.mode === 'go' && node.type !== 'puzzle') out.mode = 'retry' }
  return node
}

// ---------- plain words ----------
const WHAT_WORDS = { losses: 'losses', turns: 'turns', minutes: 'minutes played', money: 'money', deck: 'cards in the deck' }
export function describeCond(c, data) {
  if (!c) return ''
  if (c.all || c.any) return arr(c.all || c.any).map(x => describeCond(x, data)).filter(Boolean).join(c.all ? ' and ' : ' or ')
  const what = String(c.what || '')
  if (what === 'top') return `${c.value} is the top path${c.except ? `, not counting ${c.except}` : ''}`
  if (what.startsWith('flag:')) {
    const yes = c.op === '<=' ? Number(c.value) >= 1 : Number(c.value) === 1 || (c.op !== '=' && c.value > 0)
    return `${what.slice(5)} is ${yes ? '' : 'not '}unlocked`
  }
  const [kind, name] = what.split(':')
  const thing = kind === 'points' ? `${name} points` : kind === 'counter' ? name : kind === 'deck' && c.deck && data ? `cards in ${deckName(data, c.deck)}` : WHAT_WORDS[kind] || what
  return `${thing} ${c.op === '<=' ? 'at most' : c.op === '=' ? 'exactly' : 'at least'} ${c.value}`
}
const signed = n => (n < 0 ? '' : '+') + n
// what an effect did, for the small line after a choice; '' for a hidden counter
export function describeEffect(e, { hidden = [], CARDS } = {}) {
  if (e.points) return `${signed(num(e.points.n, 1))} ${e.points.faction}`
  if (e.counter) return hidden.includes(e.counter.name) ? '' : `${signed(num(e.counter.n, 1))} ${e.counter.name}`
  if (e.money !== undefined) return e.money < 0 ? `-$${-e.money}` : `$${e.money}`
  if (e.card) return `New card: ${typeof e.card === 'string' ? cardName(e.card, CARDS || globalCards()) : describeRandom(e.card.random)}`
  if (e.purge) return `Purge ${num(e.purge.n, 1)}`
  return ''
}

// ---------- checks (v2) ----------
// [{node, path, msg, level}]. node = the box's id, null for the whole campaign.
function validate2(data, CARDS) {
  const out = []
  const broken = shapeError2(data)
  if (broken) return [{ node: null, path: '', msg: broken, level: 'error' }]
  const d = migrate(data), cards = CARDS || {}, nodes = d.nodes
  const all = boxes(d)
  const has = id => !!id && Object.hasOwn(all, id)
  const seen = new Set(), todo = [d.start.node]
  while (todo.length) {
    const id = todo.pop()
    if (!has(id) || seen.has(id)) continue
    seen.add(id)
    for (const o of outs(all[id])) if (o.key !== 'lose' || lossGoes(all[id])) todo.push(o.out?.to)
  }
  // the story as it is without the computer, then the scenes its conversations start and what they lead on to
  const inStory = new Set(seen)
  const inChat = new Set()   // here "goes nowhere" means back to the computer
  const chatTodo = chatsOf(d).map(c => c.to)
  while (chatTodo.length) {
    const id = chatTodo.pop()
    const b = has(id) ? all[id] : null
    if (!b || inChat.has(id)) continue
    inChat.add(id)
    for (const o of outs(b)) {
      const next = has(o.out?.to) ? all[o.out.to] : null
      if (next && (next.type === 'branch' || (next.type === 'scene' && next.style === 'chat'))) chatTodo.push(o.out.to)
    }
  }
  todo.push(...chatsOf(d).map(c => c.to))
  while (todo.length) {
    const id = todo.pop()
    if (!has(id) || seen.has(id)) continue
    seen.add(id)
    for (const o of outs(all[id])) if (o.key !== 'lose' || lossGoes(all[id])) todo.push(o.out?.to)
  }
  const add = (node, path, msg, level = 'error') => out.push({ node, path, msg, level: node && !seen.has(node) ? 'warn' : level })
  const card = (node, e, path, where, opts) => {
    if (typeof e === 'string') { if (!known(cards, e)) add(node, path, `${where}: there is no card called "${e}".`) }
    else if (!poolFor(e.random, { ...opts, CARDS: cards }).length) add(node, path, `${where}: no card matches the ${describeRandom(e.random)}. It will be left out.`, 'warn')
  }
  const condCheck = (node, c, path) => {
    if (!c) return
    if (c.all || c.any) return arr(c.all || c.any).forEach((x, i) => condCheck(node, x, `${path}.${i}`))
    const what = String(c.what || '')
    if (what === 'top') { if (!PATHS.includes(c.value)) add(node, path, 'A condition needs a faction.', 'warn') }
    else if (what.startsWith('flag:')) {
      const name = what.slice(5)
      if (!name) add(node, path, 'A condition needs an unlock. Choose one.', 'warn')
      else if (!given.has(name)) add(node, path, `Nothing unlocks "${name}".`, 'warn')
    }
    else if (what.startsWith('counter:')) { if (!d.counters.includes(what.slice(8))) add(node, path, `There is no counter called "${what.slice(8)}".`, 'warn') }
    else if (!WHATS.includes(what) || !Number.isFinite(c.value)) add(node, path, 'A condition is not finished.', 'warn')
    if (what === 'deck') deckCheck(node, c.deck, path, 'A condition')
  }
  function deckCheck(node, id, path, what) {
    if (id && !deckById(d, id)) add(node, path, `${what} uses a deck that is gone. The usual one is used instead.`, 'warn')
  }
  const given = new Set()
  for (const b of Object.values(all)) for (const o of outs(b)) for (const e of arr(o.out?.effects)) if (e.flag && !e.off) given.add(e.flag)
  for (const p of pagesOf(d)) for (const e of p.effects) if (e.flag && !e.off) given.add(e.flag)
  const effectCheck = (node, o, path) => arr(o?.effects).forEach((e, i) => {
    if (e.flag !== undefined && !e.flag) add(node, `${path}.effects.${i}`, 'A change unlocks something but none is named.', 'warn')
    if (e.card !== undefined) { if (isEntry(e.card)) card(node, e.card, `${path}.effects.${i}`, 'New card'); else add(node, `${path}.effects.${i}`, 'An effect adds a card but none is picked.', 'warn') }
    if (e.card !== undefined || e.purge) deckCheck(node, e.deck, `${path}.effects.${i}`, 'An effect')
    if (e.resetDeck !== undefined) deckCheck(node, e.resetDeck, `${path}.effects.${i}`, 'An effect')
    if (e.points && !PATHS.includes(e.points.faction)) add(node, `${path}.effects.${i}`, 'An effect gives points to no faction.', 'warn')
    if (e.counter && !d.counters.includes(e.counter.name)) add(node, `${path}.effects.${i}`, `There is no counter called "${e.counter.name}".`, 'warn')
  })
  const target = (node, o, path, what) => {
    if (!o?.to && inChat.has(node) && !inStory.has(node)) return
    if (!o?.to) add(node, path, `${what} goes nowhere. The story will end there with "To be continued".`, 'warn')
    else if (!has(o.to)) add(node, path, `${what} points to a box that is gone.`, 'warn')
  }
  function puzzleCheck(id, n, name) {
    if (!n.puzzle) return add(id, 'puzzle', `${name} has no puzzle yet. Choose one or make one.`)
    const p = puzzleOf(n)
    if (!p) return add(id, 'puzzle', `${name}: that puzzle is missing. Choose another.`)
    if (p.position.rules !== RULES) add(id, 'puzzle', `${name}: "${p.name}" was built under the old rules. Open it with "Edit" and use it again.`, 'warn')
    if (!(p.position.vpTarget >= 1)) add(id, 'puzzle', `${name}: "${p.name}" has no points to win.`)
    if (p.custom) {
      // the full check needs the game's own tables, so it runs in the game and the editor only
      const tables = globalTables()
      if (tables) try { cleanPosition(p.position, tables.cards, tables.policies) } catch (e) { add(id, 'puzzle', `${name}: ${e.message}`) }
      if (!n.puzzle.solved) add(id, 'puzzle', `${name}: nobody has won "${p.name}" yet. Test it, so you know it can be solved.`, 'warn')
    }
  }
  if (!has(d.start.node)) add(null, 'start.node', 'The campaign has no starting box.')
  d.story.opening.forEach((p, i) => { if (!hasPage(p)) add(null, 'story', `Opening story: page ${i + 1} is empty. It will be skipped.`, 'warn') })
  if (!d.start.deck.length) add(null, 'start.deck', "The player's starting deck is empty.")
  d.start.deck.forEach((e, i) => card(null, e, `start.deck.${i}`, 'Your starting deck'))
  if (d.start.money < 0) add(null, 'start.money', 'Starting money cannot be below 0.')
  const deckIds = new Set()
  for (const x of d.decks) {
    if (deckIds.has(x.id)) add(null, 'decks', `Two decks share the name "${x.id}".`)
    deckIds.add(x.id)
    if (!x.cards.length) add(null, 'decks', `The deck "${x.name}" is empty.`, deckRefs(d, x.id) ? 'error' : 'warn')
    x.cards.forEach((e, i) => card(null, e, `decks.${x.id}.${i}`, `Your deck "${x.name}"`))
  }
  let usesLives = false
  for (const [id, n] of Object.entries(nodes)) {
    const name = `"${n.title || id}"`
    if (has(d.start.node) && !seen.has(id)) add(id, '', `Nothing leads to ${name}.`, 'warn')
    if (n.type === 'fight') {
      if (!PRESIDENTS.some(p => p.id === n.president)) add(id, 'president', `Unknown president "${n.president}".`)
      if (!BRAINS.includes(n.brain)) add(id, 'brain', `Unknown opponent brain "${n.brain}".`)
      if (!(n.vp >= 1) || !Number.isInteger(n.vp)) add(id, 'vp', 'The VP target must be a whole number, 1 or more.')
      if (!n.deck.length) add(id, 'deck', "The opponent's deck is empty.")
      if (!deckById(d, n.playerDeck)) add(id, 'playerDeck', 'The player\'s deck for this fight is gone. The main deck is used instead.', 'warn')
      n.deck.forEach((e, i) => {
        card(id, e, `deck.${i}`, 'Opponent deck', { opponent: true })
        if (SHOP_CARDS.includes(e)) add(id, `deck.${i}`, `Opponent deck: ${cardName(e, cards)} uses the shop, and opponents never shop.`, 'warn')
      })
      n.pick.forEach((e, i) => card(id, e, `pick.${i}`, 'Card pick'))
      n.shop.forEach((s, i) => {
        card(id, s.card, `shop.${i}`, 'Shop')
        if (s.price !== undefined && (s.price < 0 || !Number.isInteger(s.price))) add(id, `shop.${i}.price`, 'Shop: a price must be a whole number, 0 or more.')
      })
      if (n.shop.length && !n.features.shop) add(id, 'features.shop', 'This fight has shop cards, but the shop is turned off.', 'warn')
      if (!n.shop.length && n.features.shop) add(id, 'shop', 'The shop is turned on but has no cards.', 'warn')
      if (n.features.shop && !n.features.money) add(id, 'features.money', 'The shop is on but money is off, so nothing can be paid for.', 'warn')
      n.policies.forEach((p, i) => {
        if (Number.isInteger(p) && !POLICY_IDS.includes(p)) add(id, `policies.${i}`, `Policy ${p} cannot be used in the campaign.`)
      })
      target(id, n.win, 'win', 'Winning')
      if (n.lose.mode === 'go') target(id, n.lose, 'lose', 'Losing')
      if (n.lose.mode === 'life') usesLives = true
      effectCheck(id, n.win, 'win'); effectCheck(id, n.lose, 'lose')
    } else if (n.type === 'scene') {
      if (!n.text.some(p => pageText(p).trim())) add(id, 'text', `${name} has no text.`, 'warn')
      n.choices.forEach((c, i) => {
        if (!c.text.trim()) add(id, `choice:${i}.text`, `Choice ${i + 1} has no words.`, 'warn')
        target(id, c, `choice:${i}`, `Choice ${i + 1}`); condCheck(id, c.if, `choice:${i}.if`); effectCheck(id, c, `choice:${i}`)
      })
      if (!n.choices.length) { target(id, n.next, 'next', 'Continue'); effectCheck(id, n.next, 'next') }
      else if (n.choices.every(c => c.if) && !n.next.to) add(id, 'choices', 'Every choice has an "only if". A player who meets none of them is stuck.', 'warn')
    } else if (n.type === 'branch') {
      n.rules.forEach((r, i) => {
        if (!r.if) add(id, `rule:${i}.if`, `Rule ${i + 1} has no condition, so it always wins.`, 'warn')
        target(id, r, `rule:${i}`, `Rule ${i + 1}`); condCheck(id, r.if, `rule:${i}.if`); effectCheck(id, r, `rule:${i}`)
      })
      if (!n.else.to && !(inChat.has(id) && !inStory.has(id))) add(id, 'else', `${name} has no "otherwise".`, 'warn')
      else if (n.else.to) target(id, n.else, 'else', 'Otherwise')
      effectCheck(id, n.else, 'else')
    } else if (n.type === 'puzzle') {
      puzzleCheck(id, n, name)
      n.intro.forEach((p, i) => { if (!hasPage(p)) add(id, 'intro', `${name}: page ${i + 1} before the puzzle is empty. It will be skipped.`, 'warn') })
      target(id, n.win, 'win', 'Solving it')
      if (canFail(n)) {
        if (n.lose.mode === 'life') usesLives = true
        else target(id, n.lose, 'lose', 'Failing it')
      }
      effectCheck(id, n.win, 'win'); effectCheck(id, n.lose, 'lose')
    } else if (!n.text.some(p => pageText(p).trim())) add(id, 'text', `The ending ${name} has no text.`, 'warn')
  }
  for (const [key, r] of Object.entries(d.rooms || {})) {
    const id = ROOM + key, name = r.name ? `"${r.name}"` : `"${id}"`
    if (has(d.start.node) && !seen.has(id)) add(id, '', `Nothing leads to ${name}.`, 'warn')
    if (!r.objects.length) { add(id, 'objects', `The room ${name} has nothing to click.`, 'warn'); continue }
    r.objects.forEach((o, i) => {
      const path = 'obj:' + o.id, what = o.label.trim() ? `"${o.label.trim()}"` : `Thing ${i + 1}`
      if (!o.label.trim()) add(id, path, `Thing ${i + 1} has no label.`, 'warn')
      if (!o.to) add(id, path, `${what} goes nowhere yet. Choose where it goes (it can be "Stay in this room").`, 'warn')
      else if (isScreen(o.to)) { if (!screenName(o.to)) add(id, path, `${what} opens a screen that does not exist.`, 'warn') }
      else if (!has(o.to)) add(id, path, `${what} points to a ${isRoom(o.to) ? 'room' : 'box'} that is gone.`, 'warn')
      condCheck(id, o.if, `${path}.if`); effectCheck(id, o, path)
    })
    const ways = r.objects.filter(o => o.to && o.to !== id && has(o.to))
    if (!ways.length) add(id, 'objects', `The room ${name} has no way out: nothing in it leads anywhere else.`, 'warn')
    else if (ways.every(o => o.if)) add(id, 'objects', `Every way out of ${name} has an "only if". A player who meets none of them is stuck.`, 'warn')
  }
  if (d.desktop) deskCheck()
  function deskCheck() {
    // can this "only if" ever be true, going by the unlocks that are ever given?
    const can = c => !c || (c.all ? arr(c.all).every(can) : c.any ? arr(c.any).some(can)
      : !(String(c.what).startsWith('flag:') && c.what.length > 5 && !given.has(c.what.slice(5)) && (c.op === '<=' ? Number(c.value) < 0 : Number(c.value) >= 1)))
    const needs = c => (c.all || c.any ? arr(c.all || c.any).map(needs).find(Boolean) : String(c.what).startsWith('flag:') && !given.has(c.what.slice(5)) ? c.what.slice(5) : null)
    const flag = (path, msg) => add(null, 'desktop.' + path, msg, 'warn')
    const only = (c, path) => condCheck(null, c, 'desktop.' + path)
    for (const a of d.desktop.apps) {
      const path = 'apps.' + a.id, name = `The ${appName(a.id)} app`
      if (!can(a.if)) flag(path, `${name} can never open: nothing unlocks "${needs(a.if)}".`)
      else only(a.if, path)
      if (a.id === 'webcam') {
        if (a.to && !has(a.to)) flag(path, `${name} shows a room that is gone.`)
      }
    }
    const dark = d.desktop.webcamDarkAfter
    if (dark && !given.has(dark)) flag('apps.webcam', `The webcam is set to go dark after "${dark}", but nothing unlocks "${dark}".`)
    if (d.desktop.pages.length && !deskApp(d, 'internet')) flag('pages', 'There are internet pages, but the Internet app is not ticked, so nobody can read them.')
    const searches = searchesOf(d), found = findable(d), pageIds = new Set(d.desktop.pages.map(p => p.id))
    if (searches.length && !deskApp(d, 'internet')) flag('searches', 'There are searches, but the Internet app is not ticked, so nobody can use them.')
    searches.forEach((x, i) => {
      const path = 'searches.' + x.id, name = x.words.length ? `The search "${x.words[0]}"` : `Search ${i + 1}`
      if (!x.words.length) flag(path, `${name} has no words. Say what the player types.`)
      if (!x.results.length) flag(path, `${name} has no links. Add what comes up.`)
      else if (x.results.some(id => !pageIds.has(id))) flag(path, `${name} brings up a page that is gone.`)
      only(x.if, path)
    })
    d.desktop.pages.forEach((p, i) => {
      const path = 'pages.' + p.id, name = p.title.trim() ? `The page "${p.title.trim()}"` : `Internet page ${i + 1}`
      if (!p.title.trim()) flag(path, `${name} has no title.`)
      if (!p.body.some(t => t.trim())) flag(path, `${name} has no text.`)
      only(p.if, path)
      if ((p.links || []).some(id => !pageIds.has(id))) flag(path, `${name} links to a page that is gone.`)
      if (searches.length && !found.has(p.id)) flag(path, `${name}: the player can't find this page. No search or link leads to it.`)
      p.effects.forEach((e, k) => effectCheck(null, { effects: [e] }, `desktop.${path}.${k}`))
    })
    chatsOf(d).forEach((c, i) => {
      const path = 'chats.' + c.id, name = c.title.trim() ? `The conversation "${c.title.trim()}"` : `Conversation ${i + 1}`
      if (!c.title.trim()) flag(path, `${name} has no title.`)
      if (!c.to) flag(path, `${name} has no scene yet. Choose one under "Goes to".`)
      else if (!has(c.to)) flag(path, `${name} points to a scene that is gone.`)
      else if (all[c.to].type !== 'scene') flag(path, `${name} must start at a choice scene.`)
      else if (all[c.to].style !== 'chat') flag(path, `${name}: its scene is not shown as "Chat".`)
      only(c.if, path)
    })
  }
  if (usesLives && !d.lives) add(null, 'lives', 'A fight costs a life on a loss, but lives are off. It will just be tried again.', 'warn')
  return out
}
