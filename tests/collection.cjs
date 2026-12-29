#!/usr/bin/env node
// Coins, packs and rewards (ui/src/collection.js), in node. Usage: node tests/collection.cjs
const path = require('path'), { pathToFileURL } = require('url')
const URL_ = pathToFileURL(path.resolve(__dirname, '..', 'src', 'collection.js')).href
const KEY = 'race.collection'

let pass = 0, fail = 0
const check = (name, ok, detail) => { if (ok) { pass++; console.log('ok  ', name) } else { fail++; console.log('FAIL', name, detail === undefined ? '' : JSON.stringify(detail)) } }

// 147 cards and one token, as in core.js
globalThis.CARDS = Object.fromEntries(Array.from({ length: 147 }, (_, i) => ['c' + i, { name: 'C' + i }]).concat([['ai', { name: 'AI', token: 1 }]]))
const store = new Map()
let writes = 0, broken = null
globalThis.localStorage = {
  getItem: k => { if (broken === 'all') throw new Error('blocked'); return store.has(k) ? store.get(k) : null },
  setItem: (k, v) => { if (broken) throw new Error('blocked'); writes++; store.set(k, String(v)) },
}
let n = 0
const fresh = async (value) => {   // a new page: fresh module state, storage as given
  store.clear(); broken = null; writes = 0
  if (value !== undefined) store.set(KEY, typeof value === 'string' ? value : JSON.stringify(value))
  return import(`${URL_}?${++n}`)
}
const saved = () => JSON.parse(store.get(KEY))
function seeded(a) {   // mulberry32
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
}
const game = (levels, more = {}) => ({ over: true, winner: 0, vpWin: 12, players: [{}, ...levels.map(level => ({ ai: { level } }))], ...more })

async function main() {
  let C = await fresh()
  check('exports', ['FINISHES', 'PACK_COST', 'PACK_SIZE', 'coins', 'addCoins', 'buyPack', 'owned', 'shownFinish', 'setShown', 'totals', 'onChange', 'rewardForGame', 'awardGame', 'awardDaily', 'awardFives', 'fivesPaid', 'skinOrder', 'setSkinOrder'].every(k => C[k] !== undefined) && Object.keys(C).length === 18, Object.keys(C))
  check('finishes', C.FINISHES.map(f => f.key + ':' + f.dup).join() === 'foil:5,poster:15,poster-blue:15,poster-green:15,poster-purple:15,gold:40' && C.FINISHES.every(f => /^#[0-9a-f]{6}$/i.test(f.color)) && C.PACK_COST === 100 && C.PACK_SIZE === 5)
  check('a new player has 100 coins and nothing', C.coins() === 100 && C.totals().have === 0 && C.totals().all === 882 && writes === 0, C.totals())

  // one pack, one write
  let changed = 0
  const off = C.onChange(() => changed++)
  const pack = C.buyPack(seeded(1))
  check('a pack is 5 different cards', pack.length === 5 && new Set(pack.map(c => c.id)).size === 5 && pack.every(c => c.isNew && c.refund === 0), pack)
  check('a pack is saved in a single write', writes === 1 && changed === 1, { writes, changed })
  check('the pack is stored', saved().coins === 0 && saved().packs === 1 && pack.every(c => saved().cards[c.id][c.finish] === 1 && C.owned(c.id)[c.finish] === 1))
  check('too poor: null, nothing written', C.buyPack() === null && writes === 1)
  off(); C.addCoins(1); check('unsubscribe', changed === 1)

  // odds, over 200k cards
  C = await fresh({ v: 1, coins: 40000 * 100 })
  const rng = seeded(12345), first = {}, last = {}, seen = {}
  let dupIds = 0, tokens = 0, refunds = 0, wrongRefund = 0
  const have = new Set(), dup = { foil: 5, poster: 15, 'poster-blue': 15, 'poster-green': 15, 'poster-purple': 15, gold: 40 }, PACKS = 40000
  for (let i = 0; i < PACKS; i++) {
    const p = C.buyPack(rng)
    if (new Set(p.map(c => c.id)).size !== 5) dupIds++
    p.forEach((c, k) => {
      const t = k === 4 ? last : first
      t[c.finish] = (t[c.finish] || 0) + 1; seen[c.id] = (seen[c.id] || 0) + 1
      if (c.id === 'ai') tokens++
      const owned = have.has(c.id + c.finish)
      if (c.isNew === owned || c.refund !== (owned ? dup[c.finish] : 0)) wrongRefund++
      have.add(c.id + c.finish); refunds += c.refund
    })
  }
  const near = (got, total, want) => Object.entries(want).every(([k, w]) => Math.abs((got[k] || 0) / total - w) < 4 * Math.sqrt(w * (1 - w) / total))
  check('odds of slots 1-4', near(first, PACKS * 4, { foil: 0.8, poster: 0.0395, 'poster-blue': 0.0395, 'poster-green': 0.0395, 'poster-purple': 0.0395, gold: 0.042 }), first)
  check('odds of slot 5', near(last, PACKS, { poster: 0.1975, 'poster-blue': 0.1975, 'poster-green': 0.1975, 'poster-purple': 0.1975, gold: 0.21 }), last)
  check('slot 5 is never foil', !last.foil)
  check('no repeated card in any pack, no tokens', dupIds === 0 && tokens === 0, { dupIds, tokens })
  const each = Object.values(seen), mean = PACKS * 5 / 147
  check('cards are drawn evenly', each.length === 147 && each.every(v => Math.abs(v - mean) < 5 * Math.sqrt(mean)), [Math.min(...each), Math.max(...each)])
  check('duplicates turn into coins', wrongRefund === 0 && refunds > 0 && C.coins() === refunds, { wrongRefund, refunds, coins: C.coins() })
  const t = C.totals()
  check('totals', t.have === have.size && t.packs === PACKS && Object.values(t.byFinish).reduce((a, b) => a + b) === t.have, t)

  // shown finish
  C = await fresh({ v: 1, coins: 0, cards: { c1: { foil: 1, gold: 1 } } })
  check('highest owned is shown', C.shownFinish('c1') === 'gold' && C.shownFinish('c2') === null)
  C.setShown('c1', 'foil'); const a = C.shownFinish('c1'); C.setShown('c1', 'none'); const b = C.shownFinish('c1'); C.setShown('c1', 'poster-blue'); const c = C.shownFinish('c1'); C.setShown('c1', null)
  check('choosing the shown finish', a === 'foil' && b === null && c === null && C.shownFinish('c1') === 'gold', [a, b, c])
  check('owned: zeros when none', JSON.stringify(C.owned('c2')) === '{"foil":0,"poster":0,"poster-blue":0,"poster-green":0,"poster-purple":0,"gold":0}')

  // Black Budget and Black & White became Gold
  const before = JSON.stringify({ v: 1, coins: 7, cards: { c1: { black: 1, foil: 1 }, c2: { poster: 1 }, c3: { 'poster-bw': 1 }, c4: { gold: 1, black: 1 }, c5: { black: 1, 'poster-bw': 1 } }, show: { c1: 'black', c2: 'poster' } })
  C = await fresh(before)
  check('the retired looks become Gold, red stays red', ['c1', 'c3', 'c4', 'c5'].every(id => C.owned(id).gold === 1 && !('black' in C.owned(id)) && !('poster-bw' in C.owned(id))) && C.owned('c1').foil === 1 && C.owned('c2').poster === 1 && C.owned('c2').gold === 0)
  check('100 coins for each one that had no Gold to become', C.coins() === 207, C.coins())
  check('a retired show choice becomes Gold', C.shownFinish('c1') === 'gold' && C.shownFinish('c2') === 'poster')
  check('reading writes nothing, no copy yet', writes === 0 && store.get(KEY) === before && !store.has(KEY + '.old'))
  C.addCoins(1)
  check('the old value is copied once before it is overwritten', store.get(KEY + '.old') === before && saved().cards.c1.gold === 1 && !('black' in saved().cards.c1) && saved().show.c1 === 'gold' && saved().coins === 208 && C.coins() === 208, saved())
  C.addCoins(1); store.set(KEY, JSON.stringify({ v: 1, coins: 0, cards: { c9: { black: 1 } } })); C.addCoins(1)
  check('an existing copy is never overwritten', store.get(KEY + '.old') === before)
  C = await fresh({ v: 1, coins: 0, cards: { c1: { foil: 1 } } }); C.addCoins(1)
  check('no black, no copy', !store.has(KEY + '.old'))

  // skin order
  const DEF = 'gold,poster-purple,poster-green,poster-blue,poster,foil,none'
  const own = { v: 1, coins: 0, cards: { c1: { foil: 1 }, c2: { foil: 1, gold: 1 }, c3: { poster: 1, 'poster-blue': 1 } } }
  C = await fresh(own)
  check('default order, not stored', C.skinOrder().join() === DEF && C.shownFinish('c2') === 'gold' && C.shownFinish('c3') === 'poster-blue' && writes === 0)
  const move = (k, before) => { const o = C.skinOrder().filter(x => x !== k); o.splice(o.indexOf(before), 0, k); C.setSkinOrder(o) }
  let told = 0; C.onChange(() => told++)
  move('none', 'foil')
  check('Default above Foil: a foil-only card is plain, a gold one stays gold', C.shownFinish('c1') === null && C.shownFinish('c2') === 'gold' && told === 1 && saved().order.indexOf('none') === 5, saved().order)
  move('foil', 'gold')
  check('Foil above Gold', C.shownFinish('c2') === 'foil' && C.shownFinish('c1') === 'foil')
  move('poster', 'poster-blue')
  check('a colour above another', C.shownFinish('c3') === 'poster')
  C.setShown('c2', 'gold')
  check('a per-card choice wins over the order', C.shownFinish('c2') === 'gold')
  C.setShown('c2', null)
  check('automatic follows the order again', C.shownFinish('c2') === 'foil')
  C.setSkinOrder(null)
  check('reset', C.skinOrder().join() === DEF && !('order' in saved()) && C.shownFinish('c2') === 'gold')
  C.setSkinOrder(DEF.split(','))
  check('the default order is not stored', !('order' in saved()))
  const got_ = async order => { C = await fresh({ ...own, order }); return C.skinOrder().join() }
  check('unknown and repeated keys are dropped', await got_(['foil', 'zzz', 'foil', 'gold', 'poster-bw', 'poster-purple', 'poster-green', 'poster-blue', 'poster', 'none']) === 'foil,gold,poster-purple,poster-green,poster-blue,poster,none', C.skinOrder())
  check('a missing key goes below its default neighbour', await got_(['foil', 'gold', 'poster-green', 'poster-blue', 'poster', 'none']) === 'foil,gold,poster-purple,poster-green,poster-blue,poster,none', C.skinOrder())
  check('a missing top key goes first, but below a Default put first', await got_(['poster-purple', 'poster-green', 'poster-blue', 'poster', 'foil', 'none']) === DEF && await got_(['none', 'poster-purple', 'poster-green', 'poster-blue', 'poster', 'foil']) === 'none,' + DEF.slice(0, -5), C.skinOrder())
  check('a missing Default goes last, an empty or broken order is the default', await got_(['foil', 'gold']) .then(o => o.endsWith(',none')) && await got_([]) === DEF && await got_('nope') === DEF, C.skinOrder())

  // two tabs
  C = await fresh()
  const D = await import(`${URL_}?${++n}`)
  C.addCoins(10); D.addCoins(5)
  check('two tabs do not lose coins', C.coins() === 115 && D.coins() === 115)

  // rewards
  C = await fresh()
  const got = (levels, more) => C.rewardForGame(game(levels, more)).coins
  check('coins per bot', ['easy', 'overthrow', 'medium', 'hard', 'rl', 'lincoln'].map(l => got([l])).join() === '40,60,60,75,120,130')
  check('strongest bot plus 20 per extra bot', got(['easy', 'lincoln']) === 150 && got(['hard', 'medium', 'easy']) === 115)
  check('fewer points to win pays less', got(['easy'], { vpWin: 6 }) === 20 && got(['lincoln'], { vpWin: 1 }) === 11 && got(['easy'], { vpWin: 1 }) === 3 && got(['rl'], { vpWin: 30 }) === 120)
  const excluded = { lost: { winner: 1 }, online: { netGuest: true }, testing: { testMode: {} }, puzzle: { puzzle: 'p1' }, puzzle0: { puzzle: 0 }, sandbox: { sandbox: true }, sim: { sim: true }, debug: { debugChanged: true } }
  for (const [name, more] of Object.entries(excluded)) check('no coins: ' + name, got(['hard'], more) === 0 && C.awardGame(game(['hard'], more), more.winner ?? 0) === 0 && C.coins() === 100)
  globalThis.NETSTATE = { role: 'host' }; check('no coins: online host', got(['hard']) === 0); delete globalThis.NETSTATE
  check('no coins: an unknown bot level, or another human', got(['nobody']) === 0 && C.rewardForGame({ winner: 0, vpWin: 12, players: [{}, {}] }).coins === 0)
  writes = 0
  const G = game(['hard'])
  check('rewardForGame is pure', C.rewardForGame(G).coins === 75 && writes === 0 && Object.keys(G).join() === 'over,winner,vpWin,players')
  check('a game pays once', C.awardGame(G, 0) === 75 && C.awardGame(G, 0) === 0 && C.coins() === 175)

  check('daily pays 100 once', C.awardDaily('2026-12-25', false) === 100 && C.awardDaily('2026-12-25', false) === 0 && C.coins() === 275)
  check('daily after Show solution pays 25', C.awardDaily('2026-12-26', true) === 25 && C.awardDaily('2026-12-26', false) === 0 && C.coins() === 300)

  // corrupt and blocked storage
  for (const bad of ['{nonsense', 'null', '42', '[]', '"x"', '{"cards":null,"show":7,"daily":[1],"coins":"9"}', '{"coins":-5,"cards":{"c1":null}}']) {
    let ok = true, detail
    try {
      C = await fresh(bad)
      C.coins(); C.totals(); C.owned('c1'); C.shownFinish('c1'); C.owned('constructor')
      ok = store.get(KEY) === bad   // reading does not wipe it
      C.addCoins(100); ok = ok && saved().v === 1 && !!C.buyPack(seeded(3))
    } catch (e) { ok = false; detail = e.message }
    check('corrupt storage: ' + bad, ok, detail)
  }
  for (const mode of ['all', 'write']) {
    C = await fresh(); broken = mode
    let ok = false, detail
    try {
      const p = C.buyPack(seeded(4))
      ok = p.length === 5 && C.coins() === 0 && C.owned(p[0].id)[p[0].finish] === 1 && C.awardDaily('2026-01-01') === 100 && C.awardDaily('2026-01-01') === 0 && C.coins() === 100
    } catch (e) { detail = e.message }
    check(`blocked storage (${mode}): kept in memory`, ok, detail)
  }
  const real = globalThis.localStorage
  delete globalThis.localStorage
  C = await import(`${URL_}?${++n}`)
  check('no storage at all', C.coins() === 100 && C.addCoins(1) === 101)
  globalThis.localStorage = real

  // 5-star ratings
  C = await fresh()
  check('5 stars: 1 coin each, once', C.awardFives([{ id: 'a', n: 2 }, { id: 'b', n: 1 }]) === 3 && C.awardFives([{ id: 'a', n: 2 }, { id: 'b', n: 0 }]) === 0 && C.awardFives([{ id: 'a', n: 3 }]) === 1 && C.coins() === 104)
  check('5 stars: remembered beside other writes', (C.addCoins(1), saved().fives.a === 3 && saved().fives.b === 1))

  // no card table yet
  C = await fresh()
  const cards = globalThis.CARDS; delete globalThis.CARDS
  check('pool not ready: null, coins kept', C.buyPack() === null && C.coins() === 100 && C.totals().all === 0)
  globalThis.CARDS = cards

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
}
main().catch(e => { console.error(e); process.exit(1) })
