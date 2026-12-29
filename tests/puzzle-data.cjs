// Player puzzles: the data rules and the local store, in plain node with the real card and policy tables.
//   node tests/puzzle-data.cjs
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert/strict')
const UI = path.resolve(__dirname, '..'), ROOT = path.resolve(UI, '..')

// CARDS (with their automatic / by-hand status) and POLICIES, from the game scripts run against an inert page.
function loadGame() {
  function dom() {
    const store = {}
    return new Proxy(function () {}, {
      get(t, k) { if (k in store) return store[k]; if (k === Symbol.toPrimitive) return () => ''; if (k === 'hidden') return true; if (k === 'length') return 0; if (k === 'then') return undefined; if (k === 'querySelectorAll') return () => []; return (store[k] = dom()) },
      set(t, k, v) { store[k] = v; return true }, apply() { return dom() },
    })
  }
  const ls = { getItem: () => null, setItem() {}, removeItem() {} }
  const ctx = { console, setTimeout: () => 0, clearTimeout() {}, localStorage: ls, sessionStorage: ls, addEventListener() {}, innerWidth: 1200, innerHeight: 800, document: dom(), Audio: function () { return dom() }, Image: function () { return dom() } }
  ctx.window = ctx
  vm.createContext(ctx)
  for (const f of ['core.js', 'data/card-text.js', 'data/rules.js', 'data/policies.js', 'data/keywords.js', 'data/conditions.js', 'engine.js'])
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f })
  return vm.runInContext('({ cards: CARDS, policies: POLICIES })', ctx)
}
module.exports = { loadGame }

const tests = []
const test = (name, fn) => tests.push([name, fn])

async function main() {
  const D = await import('../src/puzzle-data.js')
  const S = await import('../src/puzzle-store.js')
  const game = loadGame(), { cards, policies } = game
  const ids = Object.keys(cards), auto = ids.filter(k => cards[k].status === 'auto' && cards[k].name !== 'Card Back')
  const [A, B, C] = auto
  const clean = p => D.cleanPosition(p, cards, policies)
  const base = () => D.blankDraft().position
  const withP = change => { const p = base(); change(p); return p }
  const puzzle = extra => ({ title: 'A puzzle', author: 'Ann', hint: 'Think.', solution: ['Activate one'], position: base(), ...extra })

  test('game tables load, with automatic and by-hand cards told apart', () => { assert.ok(auto.length > 30, 'auto ' + auto.length); assert.ok(policies.length > 20); assert.equal(typeof policies[0].id, 'number') })
  test('a blank draft is a clean position already', () => { const d = D.blankDraft(); assert.deepEqual(clean(d.position), d.position); assert.equal(d.title, ''); assert.equal(d.position.players[0].vp, 10); assert.equal(d.position.players[1].vp, 0); assert.equal(d.position.round, 5); assert.equal(d.position.vpTarget, 12); assert.equal(d.position.seed, 1) })
  test('blank drafts do not share arrays', () => { D.blankDraft().position.players[0].hand.push(A); assert.equal(D.blankDraft().position.players[0].hand.length, 0) })
  test('the daily puzzles pass cleaning', () => {
    const list = require('../src/puzzles.json').puzzles
    for (const p of list) D.cleanPosition(p.position, cards, policies)
    assert.ok(list.length > 0)
  })
  test('a puzzle without the rules tag is an old one; new drafts are tagged with the current rules', () => {
    assert.equal(D.blankDraft().position.rules, D.RULES)
    const untagged = base(); delete untagged.rules
    assert.equal(clean(untagged).rules, 1)
    assert.equal(clean(base()).rules, D.RULES)
    assert.equal(clean({ ...base(), rules: 99 }).rules, 1)
    assert.equal(D.cleanPuzzle(puzzle({ position: untagged }), cards, policies).position.rules, 1)
  })
  test('the daily puzzles are tagged with the current rules', () => {
    for (const p of require('../src/puzzles.json').puzzles) assert.equal(p.position.rules, D.RULES, p.id)
  })
  test('a minimal position is filled in', () => {
    const p = clean({ players: [{ pop: 4, net: 3 }, {}] })
    assert.equal(p.phase, 'Activate'); assert.equal(p.players[0].popStart, 1); assert.equal(p.districts.length, 3); assert.deepEqual(p.shop, []); assert.deepEqual(p.players[1].classified, [])
  })
  test('numbers are clamped whole numbers', () => {
    const p = clean(withP(p => { p.round = 1e9; p.president = 7; p.vpTarget = 500; p.seed = -3; Object.assign(p.players[0], { vp: -4, pop: 99, money: 3.9, net: -99, popStart: -99 }) }))
    assert.deepEqual([p.round, p.president, p.vpTarget, p.seed], [99, 1, 99, 0])
    const you = p.players[0]
    assert.deepEqual([you.vp, you.pop, you.money, you.net, you.popStart], [0, 10, 3, -20, -10])
  })
  test('wrong number types fall back to the default', () => {
    const p = clean(withP(p => { p.round = '9'; p.vpTarget = NaN; p.players[0].money = Infinity; p.players[0].upHit = 'yes' }))
    assert.deepEqual([p.round, p.vpTarget, p.players[0].money, p.players[0].upHit], [5, 12, 0, false])
  })
  test('card entries keep only allowed fields, order and duplicates', () => {
    const p = clean(withP(p => {
      p.districts[0].cards = [B, { id: A, owner: 1, votes: 99, atkMod: -99, entX: 99, activated: true, uid: 5, campVotes: 4, onclick: 'x' }, B, { id: C, owner: 0, votes: 0, activated: false }]
      p.players[1].hand = [{ id: A, owner: 0 }, A]
    }))
    assert.deepEqual(p.districts[0].cards, [B, { id: A, owner: 1, votes: 20, atkMod: -20, entX: 9, activated: true }, B, C])
    assert.deepEqual(p.players[1].hand, [A, A])
  })
  test('unknown keys are never copied', () => {
    const raw = JSON.parse(JSON.stringify(base()))
    raw.evil = 1; raw.players[0].evil = 1; raw.districts[0].evil = 1; raw.districts[0].slot = [A]
    assert.doesNotMatch(JSON.stringify(clean(raw)), /evil|slot/)
  })
  test('__proto__ keys do nothing', () => {
    const text = JSON.stringify(base()).replace('"phase"', '"__proto__":{"polluted":1},"constructor":{"prototype":{"polluted":1}},"phase"').replace('"vp":10', '"__proto__":{"vp":11},"vp":10')
    const p = clean(JSON.parse(text))
    assert.equal(p.polluted, undefined); assert.equal({}.polluted, undefined)
    assert.equal(Object.getPrototypeOf(p), Object.prototype); assert.equal(p.players[0].vp, 10)
  })
  test('inherited values are ignored', () => {
    const p = base(); p.players[0] = Object.create({ vp: 11, hand: [A] })
    assert.equal(clean(p).players[0].vp, 0); assert.deepEqual(clean(p).players[0].hand, [])
  })
  test('the result is a new object and the input is untouched', () => {
    const p = withP(p => { p.players[0].hand = [{ id: A, votes: 50 }] }), before = JSON.stringify(p), out = clean(p)
    assert.equal(JSON.stringify(p), before); assert.notEqual(out.players[0].hand, p.players[0].hand); assert.notEqual(out.districts[0].corps, p.districts[0].corps)
  })
  test('card ids that are not cards are refused', () => {
    for (const id of ['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'no-such-card', '', 5, null, ['x']]) {
      for (const change of [p => { p.players[0].hand = [id] }, p => { p.districts[1].cards = [{ id }] }, p => { p.shop = [id] }, p => { p.shopDeck = [id] }])
        assert.throws(() => clean(withP(change)), /does not exist|damaged/, String(id))
    }
  })
  test('cards that are not automatic are refused by name', () => {
    // every card is automatic today, so mark one of a copy
    for (const status of ['partial', 'manual', undefined]) assert.throws(() => D.cleanPosition(withP(p => { p.players[0].deck = [A] }), { ...cards, [A]: { ...cards[A], status } }, policies), /not automatic/)
  })
  test('the card back is not a card', () => { const back = ids.find(k => cards[k].name === 'Card Back'); if (back) assert.throws(() => clean(withP(p => { p.players[0].hand = [back] }))) })
  test('zone limits', () => {
    const L = D.LIMITS.cards, fill = n => Array(n).fill(A)
    for (const [name, max, set] of [['hand', L.hand, (p, v) => { p.players[0].hand = v }], ['classified', 2, (p, v) => { p.players[1].classified = v }], ['district', 20, (p, v) => { p.districts[2].cards = v }], ['shop', 8, (p, v) => { p.shop = v }], ['shopDeck', 20, (p, v) => { p.shopDeck = v }]]) {
      clean(withP(p => set(p, fill(max))))
      assert.throws(() => clean(withP(p => set(p, fill(max + 1)))), /Too many/, name)
    }
  })
  test('corporations and policies', () => {
    const p = clean(withP(p => { p.districts[0] = { policy: String(policies[2].id), corps: [0, 1, 1, 0], cards: [] } }))
    assert.equal(p.districts[0].policy, policies[2].id); assert.deepEqual(p.districts[0].corps, [0, 1, 1, 0])
    for (const corps of [[0, 0, 0, 0, 0], [2], ['0'], 'x']) assert.throws(() => clean(withP(p => { p.districts[0].corps = corps })))
    for (const policy of [999, -1, 'x', '__proto__', {}]) assert.throws(() => clean(withP(p => { p.districts[0].policy = policy })), /policy/)
  })
  test('points must be below the points to win', () => {
    assert.throws(() => clean(withP(p => { p.players[0].vp = 12 })), /You already have/)
    assert.throws(() => clean(withP(p => { p.players[1].vp = 12 })), /rival already has/)
    clean(withP(p => { p.players[0].vp = 11 }))
  })
  test('broken shapes throw a readable message', () => {
    for (const raw of [null, 5, 'x', [], {}, { players: [{}] }, { players: [{}, {}, {}] }, { players: [{}, 5] }, { players: [{}, {}], districts: [{}, {}, {}, {}] }, { players: [{}, {}], districts: ['x'] }, { players: [{ hand: 'x' }, {}] }, { players: [{ hand: [5] }, {}] }, { ...base(), phase: 'Lay' }])
      assert.throws(() => clean(raw), e => e instanceof Error && !(e instanceof TypeError) && /puzzle|District|player/i.test(e.message), JSON.stringify(raw))
  })
  test('cleanPuzzle trims, removes control characters and cuts', () => {
    const p = D.cleanPuzzle(puzzle({ title: '  A\u0000\u202e\nB' + 'x'.repeat(100), author: ' Bo\u0007 ' + 'y'.repeat(30), hint: 'h'.repeat(999), id: 'abc', evil: 1, solution: ['  one\r\ntwo  ', '', 7, ...Array(100).fill('z'.repeat(500))] }), cards, policies)
    assert.equal(p.title, 'A B' + 'x'.repeat(37)); assert.equal(p.author, 'Bo ' + 'y'.repeat(13)); assert.equal(p.hint.length, 160)
    assert.equal(p.solution[0], 'one two'); assert.ok(p.solution.length <= 60); assert.ok(p.solution.every(s => s.length <= 160))
    assert.deepEqual(Object.keys(p).sort(), ['author', 'hint', 'id', 'position', 'solution', 'title'])
  })
  test('cutting never splits an emoji', () => {
    const t = D.cleanPuzzle(puzzle({ title: 'a' + '\u{1F600}'.repeat(30) }), cards, policies).title
    assert.equal(t, 'a' + '\u{1F600}'.repeat(19))
  })
  test('markup stays plain text', () => { assert.equal(D.cleanPuzzle(puzzle({ title: '<img src=x onerror=1>' }), cards, policies).title, '<img src=x onerror=1>') })
  test('a puzzle needs a title and a good board', () => {
    for (const title of ['', '   ', '\u0000\u200b', 5, null, { toString: () => 'x' }]) assert.throws(() => D.cleanPuzzle(puzzle({ title }), cards, policies), /title/)
    assert.throws(() => D.cleanPuzzle(puzzle({ position: null }), cards, policies), /board/)
    assert.throws(() => D.cleanPuzzle(null, cards, policies))
  })
  test('the largest puzzle fits, or is refused with words', () => {
    const big = base()
    const full = { id: A, votes: 20, atkMod: -20, entX: 9, activated: true }
    for (const p of big.players) for (const z of ['hand', 'deck', 'discard', 'purged']) p[z] = Array(20).fill(A)
    for (const d of big.districts) d.cards = Array(20).fill({ ...full, owner: 1 })
    D.cleanPuzzle(puzzle({ position: big, solution: [] }), cards, policies)
    assert.throws(() => D.cleanPuzzle(puzzle({ position: big, solution: Array(60).fill('\u4e00'.repeat(160)) }), cards, policies), /too big/)
  })
  test('positionKey ignores key order and left-out defaults', () => {
    const a = withP(p => { p.districts[0].cards = [{ id: A, owner: 1, votes: 2 }, B] })
    const rev = v => Array.isArray(v) ? v.map(rev) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).reverse().map(([k, x]) => [k, rev(x)])) : v
    assert.equal(D.positionKey(rev(a)), D.positionKey(a))
    const b = JSON.parse(JSON.stringify(a)); b.districts[0].cards = [{ votes: 2, owner: 1, id: A, atkMod: 0 }, { id: B, owner: 0, activated: false }]
    assert.equal(D.positionKey(b), D.positionKey(a))
    assert.equal(D.positionKey(clean(a)), D.positionKey(a))
  })
  test('positionKey changes when the board changes', () => {
    const a = withP(p => { p.districts[0].cards = [A, B] }), key = D.positionKey(a)
    for (const change of [p => p.districts[0].cards.reverse(), p => { p.players[0].money = 1 }, p => { p.districts[0].cards[0] = { id: A, owner: 1 } }, p => { p.districts[1].corps.push(0) }, p => { p.vpTarget = 13 }, p => p.players[0].hand.push(A)]) {
      const b = JSON.parse(JSON.stringify(a)); change(b); assert.notEqual(D.positionKey(b), key)
    }
  })
  test('score order', () => {
    assert.equal(D.score(0, 0), 3)
    assert.ok(D.score(5, 1) > D.score(0, 0)); assert.ok(D.score(1, 1) < D.score(0, 0))
    assert.ok(D.score(48, 10) > D.score(5, 1), 'many good votes beat one perfect vote')
    assert.ok(D.score(2, 1) < D.score(3, 1))
  })

  // ---------- the local store ----------
  const memory = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), m } }
  let clock = 1e12
  const open = (storage, user) => S.localStore({ storage, user, game: () => game, now: () => ++clock })
  const rejects = (p, re) => assert.rejects(p, e => re.test(e.message))

  test('local: publish, list, get, mine', async () => {
    const st = memory(), a = open(st, 'A'), b = open(st, 'B')
    const id = await a.publish(puzzle({ title: 'First' }))
    const { items, next } = await b.list()
    assert.equal(next, null); assert.equal(items.length, 1)
    const r = items[0]
    assert.deepEqual(Object.keys(r).sort(), ['author', 'count', 'created', 'hint', 'id', 'mine', 'myStars', 'position', 'score', 'solution', 'sum', 'title'])
    assert.deepEqual([r.id, r.title, r.sum, r.count, r.score, r.mine, r.myStars], [id, 'First', 0, 0, 3, false, 0])
    assert.equal((await a.get(id)).mine, true); assert.equal((await a.list({ sort: 'mine' })).items.length, 1); assert.equal((await b.list({ sort: 'mine' })).items.length, 0)
    assert.equal(await b.get('nope'), null); assert.equal(await b.get('__proto__'), null); assert.equal(await b.get('constructor'), null)
  })
  test('local: rating, re-rating, own puzzle, top order', async () => {
    const st = memory(), a = open(st, 'A'), b = open(st, 'B')
    const one = await a.publish(puzzle({ title: 'One' })), two = await a.publish(puzzle({ title: 'Two' })), three = await a.publish(puzzle({ title: 'Three' }))
    assert.deepEqual(await b.rate(one, 5), { sum: 5, count: 1, score: 3.5 })
    assert.deepEqual(await b.rate(two, 2), { sum: 2, count: 1, score: 2.75 })
    assert.deepEqual((await b.list()).items.map(r => r.title), ['One', 'Three', 'Two'])
    assert.deepEqual((await b.list({ sort: 'new' })).items.map(r => r.title), ['Three', 'Two', 'One'])
    assert.deepEqual(await b.rate(one, 1), { sum: 1, count: 1, score: 2.5 })
    assert.equal(await b.myStars(one), 1); assert.equal(await b.myStars(three), 0)
    await rejects(a.rate(one, 5), /your own/); await rejects(b.rate(one, 0), /1 to 5/); await rejects(b.rate(one, 2.5), /1 to 5/); await rejects(b.rate('gone', 3), /gone/)
  })
  test('local: 5-star ratings on my puzzles', async () => {
    const st = memory(), a = open(st, 'A'), b = open(st, 'B'), c = open(st, 'C')
    const one = await a.publish(puzzle({})), two = await a.publish(puzzle({}))
    await b.rate(one, 5); await c.rate(one, 5); await b.rate(two, 4)
    assert.deepEqual(await a.fives(), [{ id: one, n: 2 }, { id: two, n: 0 }]); assert.deepEqual(await b.fives(), [])
    assert.deepEqual([[5, 1], [4, 1], [9, 2], [8, 2], [10, 2], [0, 0]].map(([s, n]) => S.fewestFives(s, n)), [1, 0, 1, 0, 2, 0])
  })
  test('local: report once, remove own only', async () => {
    const st = memory(), a = open(st, 'A'), b = open(st, 'B'), id = await a.publish(puzzle({}))
    await b.report(id); await b.report(id)
    assert.equal(JSON.parse(st.getItem('race.puzzleDb')).puzzles[id].reports, 1)
    await rejects(b.remove(id), /your own/); await a.remove(id); assert.equal(await a.get(id), null)
  })
  test('local: 20 per page', async () => {
    const st = memory(), a = open(st, 'A')
    for (let i = 0; i < 45; i++) await a.publish(puzzle({ title: 'P' + i }))
    const seen = []; let after = null, pages = 0
    do { const r = await a.list({ sort: 'new', after }); seen.push(...r.items.map(x => x.title)); after = r.next; pages++ } while (after)
    assert.equal(pages, 3); assert.equal(seen.length, 45); assert.equal(new Set(seen).size, 45); assert.equal(seen[0], 'P44')
  })
  test('local: hostile stored rows are skipped, damaged storage starts again', async () => {
    const st = memory(), a = open(st, 'A'), id = await a.publish(puzzle({ title: 'Good' }))
    const db = JSON.parse(st.getItem('race.puzzleDb')), good = db.puzzles[id]
    db.puzzles.badcard = { ...good, data: JSON.stringify({ position: withP(p => { p.players[0].hand = ['nope'] }), solution: [] }) }
    db.puzzles.badjson = { ...good, data: '{' }
    db.puzzles.proto = { ...good, data: '{"position":{"__proto__":{"players":[{},{}]}},"solution":[]}' }
    db.puzzles.nothing = null
    db.puzzles.markup = { ...good, title: '<img src=x onerror=alert(1)>', sum: 'x', count: -4, score: 99 }
    st.setItem('race.puzzleDb', JSON.stringify(db).replace('"puzzles":{', '"puzzles":{"__proto__":{"data":"{}"},'))
    const items = (await a.list()).items
    assert.deepEqual(items.map(r => r.title).sort(), ['<img src=x onerror=alert(1)>', 'Good'])
    assert.ok(items.every(r => r.score === 3 && r.sum === 0 && r.count === 0))
    st.setItem('race.puzzleDb', 'not json')
    assert.deepEqual(await a.list(), { items: [], next: null })
  })
  test('local: works in memory when storage is blocked', async () => {
    const no = () => { throw new Error('blocked') }, a = open({ getItem: no, setItem: no }, 'A')
    await a.publish(puzzle({})); assert.equal((await a.list()).items.length, 1)
  })
  test('local: a bad puzzle is refused with words', async () => { await rejects(open(memory(), 'A').publish(puzzle({ title: '' })), /title/) })

  // ---------- which store ----------
  test('which store: Firestore when set up, a link in the claude.ai copy, local by address or flag', async () => {
    globalThis.window = { location: { search: '?puzzles=local&user=A', hostname: 'localhost' } }
    window.top = window.self = window
    assert.equal(S.storeReason(), null)
    window.location.search = ''; assert.equal(S.storeReason(), null)
    window.location.hostname = 'x.claudeusercontent.com'; assert.equal(S.storeReason(), 'embedded'); assert.equal(await S.getStore(), null)
    window.__PUZZLE_STORE = 'local'; assert.equal(S.storeReason(), null); assert.equal(typeof (await S.getStore()).publish, 'function')
    delete globalThis.window
  })

  let failed = 0
  for (const [name, fn] of tests) {
    try { await fn(); console.log('ok   ' + name) }
    catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + String(e.stack || e).split('\n').slice(0, 6).join('\n     ')) }
  }
  console.log(`\n${tests.length - failed} passed, ${failed} failed (${auto.length} automatic cards of ${ids.length})`)
  process.exitCode = failed ? 1 : 0
}
if (require.main === module) main()
