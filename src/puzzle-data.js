// Player puzzles: the data rules. Pure (no DOM), importable from node.
// Everything here may come from a stranger: only known keys are copied, numbers are clamped, card ids must be real automatic cards.

export const LIMITS = {
  title: 40, author: 16, hint: 160,
  solution: { steps: 60, chars: 160 },
  dataBytes: 20000,
  cards: { hand: 20, deck: 20, discard: 20, purged: 20, classified: 2, district: 20, shop: 8, shopDeck: 20 },
  corps: 4,
}
export const RULES = 2   // raise it (and keep the old one playable) when a rule change could alter a puzzle's answer
const ZONES = ['hand', 'deck', 'discard', 'purged', 'classified']
const ZONE_NAME = { hand: 'the hand', deck: 'the deck', discard: 'the discard pile', purged: 'the purge pile', classified: 'Classified', district: 'a District', shop: 'the shop', shopDeck: 'the shop deck' }

const fail = m => { throw new Error(m) }
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v)
const own = (o, k) => (isObj(o) && Object.hasOwn(o, k) ? o[k] : undefined)
const int = (v, min, max, def) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.trunc(v))) || 0 : def)
const list = (v, max, what) => {
  if (v == null) return []
  if (!Array.isArray(v)) fail(`The puzzle data is damaged (${what}).`)
  if (v.length > max) fail(`Too many cards in ${what}. The most is ${max}.`)
  return v
}

function cardId(id, cards) {
  if (typeof id !== 'string' || !Object.hasOwn(cards, id) || cards[id].name === 'Card Back') fail('The puzzle uses a card that does not exist.')
  if (cards[id].status !== 'auto') fail(`${cards[id].name} is not automatic, so it cannot be used in a puzzle.`)
  return id
}
// A plain id when nothing about the card is special, else { id, ...only what differs }.
function card(v, cards, inDistrict) {
  if (typeof v === 'string') return cardId(v, cards)
  if (!isObj(v)) fail('The puzzle data is damaged (card).')
  const o = { id: cardId(own(v, 'id'), cards) }
  if (inDistrict && own(v, 'owner') === 1) o.owner = 1   // outside the Districts a card belongs to the player whose zone it is in
  const votes = int(own(v, 'votes'), 0, 20, 0), atkMod = int(own(v, 'atkMod'), -20, 20, 0), entX = int(own(v, 'entX'), 0, 9, 0)
  if (votes) o.votes = votes
  if (atkMod) o.atkMod = atkMod
  if (entX) o.entX = entX
  if (own(v, 'activated') === true) o.activated = true
  return Object.keys(o).length === 1 ? o.id : o
}

function player(v, cards, i) {
  if (v != null && !isObj(v)) fail('The puzzle data is damaged (player).')
  const n = (k, min, max, def = 0) => int(own(v, k), min, max, def)
  const pop = n('pop', -10, 10), net = n('net', -20, 20)
  const p = {
    vp: n('vp', 0, 99), pop, money: n('money', 0, 99), net,
    popStart: n('popStart', -10, 10, int(pop - net, -10, 10, 0)),
    upHit: own(v, 'upHit') === true, downHit: own(v, 'downHit') === true, hit10: own(v, 'hit10') === true,
  }
  for (const z of ZONES) p[z] = list(own(v, z), LIMITS.cards[z], (i ? "the rival's " : 'your ') + ZONE_NAME[z].replace(/^the /, '')).map(c => card(c, cards, false))
  return p
}

function district(v, cards, policies) {
  if (v != null && !isObj(v)) fail('The puzzle data is damaged (District).')
  let policy = own(v, 'policy') ?? 0
  if (policy !== 0) {
    const found = policies.find(p => p.id === policy || String(p.id) === policy)
    if (!found) fail('The puzzle uses a policy that does not exist.')
    policy = found.id
  }
  const corps = own(v, 'corps') ?? []
  if (!Array.isArray(corps) || corps.length > LIMITS.corps) fail(`A District can hold ${LIMITS.corps} corporations at most.`)
  if (!corps.every(o => o === 0 || o === 1)) fail('The puzzle data is damaged (corporation).')
  return { policy, corps: corps.slice(), cards: list(own(v, 'cards'), LIMITS.cards.district, ZONE_NAME.district).map(c => card(c, cards, true)) }
}

// A NEW plain position with only the allowed fields, or an Error a player can read.
export function cleanPosition(raw, cards, policies) {
  if (!isObj(raw)) fail('The puzzle has no board.')
  const phase = own(raw, 'phase')
  if (phase != null && phase !== 'Activate') fail('The puzzle must start at the Activate step.')
  const players = own(raw, 'players'), districts = own(raw, 'districts') ?? []
  if (!Array.isArray(players) || players.length !== 2) fail('A puzzle needs two players: you and the rival.')
  if (!Array.isArray(districts) || districts.length > 3) fail('A puzzle has three Districts.')
  const pos = {
    phase: 'Activate',
    // Which rules the puzzle was made and solved with. Published before the tag existed = the old ones (1).
    rules: own(raw, 'rules') === RULES ? RULES : 1,
    round: int(own(raw, 'round'), 1, 99, 5),
    president: int(own(raw, 'president'), 0, 1, 0),
    vpTarget: int(own(raw, 'vpTarget'), 1, 99, 12),
    seed: int(own(raw, 'seed'), 0, 0xffffffff, 1),
    players: [0, 1].map(i => player(players[i], cards, i)),
    districts: [0, 1, 2].map(i => district(districts[i], cards, policies)),
    shop: list(own(raw, 'shop'), LIMITS.cards.shop, ZONE_NAME.shop).map(id => cardId(id, cards)),
    shopDeck: list(own(raw, 'shopDeck'), LIMITS.cards.shopDeck, ZONE_NAME.shopDeck).map(id => cardId(id, cards)),
  }
  if (pos.players[0].vp >= pos.vpTarget) fail('You already have enough points to win. Lower your points or raise the points to win.')
  if (pos.players[1].vp >= pos.vpTarget) fail('The rival already has enough points to win. Lower their points or raise the points to win.')
  return pos
}

// One line of text: no control or direction-override characters, trimmed, cut without splitting a character.
function text(v, max) {
  if (typeof v !== 'string') return ''
  let s = v.slice(0, max * 8).replace(/[\t\n\r\u2028\u2029]+/g, ' ').replace(/[\p{Cc}\p{Cs}\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/gu, '').trim()
  if (s.length > max) { s = s.slice(0, max); if (/[\uD800-\uDBFF]$/.test(s)) s = s.slice(0, -1); s = s.trim() }
  return s
}

export function cleanPuzzle(raw, cards, policies) {
  if (!isObj(raw)) fail('This is not a puzzle.')
  const title = text(own(raw, 'title'), LIMITS.title)
  if (!title) fail('Give your puzzle a title.')
  const steps = own(raw, 'solution')
  const out = {
    id: text(own(raw, 'id'), 64), title,
    author: text(own(raw, 'author'), LIMITS.author),
    hint: text(own(raw, 'hint'), LIMITS.hint),
    solution: (Array.isArray(steps) ? steps.slice(0, LIMITS.solution.steps) : []).map(s => text(s, LIMITS.solution.chars)).filter(Boolean),
    position: cleanPosition(own(raw, 'position'), cards, policies),
  }
  const bytes = new TextEncoder().encode(JSON.stringify({ position: out.position, solution: out.solution })).length
  if (bytes > LIMITS.dataBytes) fail('This puzzle is too big to share. Use fewer cards or a shorter solution.')
  return out
}

// Stable text for a position: key order and left-out default values do not matter. Card and list order do.
export function positionKey(position) {
  const DEFAULT = { votes: 0, atkMod: 0, entX: 0, activated: false, owner: 0 }
  const norm = v => {
    if (Array.isArray(v)) return v.map(norm)
    if (!isObj(v)) return v
    const isCard = typeof v.id === 'string'
    const keys = Object.keys(v).filter(k => v[k] !== undefined && !(isCard && Object.hasOwn(DEFAULT, k) && v[k] === DEFAULT[k])).sort()
    if (isCard && keys.length === 1) return v.id
    return Object.fromEntries(keys.map(k => [k, norm(v[k])]))
  }
  return JSON.stringify(norm(position))
}

// "Top rated" order: two made-up ratings of average 4.5 hold back puzzles with few votes. A new puzzle scores 3.
export const score = (sum, count) => (sum + 9) / (count + 3)

export function blankDraft() {
  const side = vp => ({ vp, pop: 0, money: 0, net: 0, popStart: 0, upHit: false, downHit: false, hit10: false, hand: [], deck: [], discard: [], purged: [], classified: [] })
  return {
    title: '', author: '', hint: '',
    position: {
      phase: 'Activate', rules: RULES, round: 5, president: 0, vpTarget: 12, seed: 1,
      players: [side(10), side(0)],
      districts: [0, 1, 2].map(() => ({ policy: 0, corps: [], cards: [] })),
      shop: [], shopDeck: [],
    },
  }
}
