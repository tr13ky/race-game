// Player puzzles: database/firestore.rules, and the real Firestore store code, against the local emulators.
// Needs Java 21+ and, outside the UI's own packages, the test tools (once):
//   npm install --prefix /tmp/fbtools firebase-tools@15 @firebase/rules-unit-testing@6 firebase@13
// Run from ui/ (FBTOOLS = that folder, if it is not <temp>/fbtools):
//   /tmp/fbtools/node_modules/.bin/firebase emulators:exec --config database/firebase.json --project demo-race --only auth,firestore "node tests/puzzle-rules.cjs"
const fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert/strict')
const UI = path.resolve(__dirname, '..')
const TOOLS = path.join(process.env.FBTOOLS || path.join(os.tmpdir(), 'fbtools'), 'node_modules') + path.sep
const { initializeTestEnvironment, assertFails, assertSucceeds } = require(TOOLS + '@firebase/rules-unit-testing')
const F = require(TOOLS + 'firebase/firestore')
const { loadGame } = require('./puzzle-data.cjs')

const PROJECT = 'demo-race'

// Nothing here may reach the live database: the store code is given the real config, so refuse every request that is not local.
const realFetch = globalThis.fetch
globalThis.fetch = (input, ...rest) => {
  const url = new URL(input?.url || input)
  return url.hostname === '127.0.0.1' || url.hostname === 'localhost' ? realFetch(input, ...rest) : Promise.reject(new TypeError('the test refuses to contact ' + url.host))
}
const results = { allowed: 0, denied: 0, store: 0, failed: 0 }
let env

async function step(kind, name, fn) {
  try { await fn(); results[kind]++; console.log(`ok   ${kind}: ${name}`) }
  catch (e) { results.failed++; console.log(`FAIL ${kind}: ${name}\n     ${String(e.stack || e).split('\n').slice(0, 5).join('\n     ')}`) }
}
const allow = (name, fn) => step('allowed', name, async () => { await env.clearFirestore(); await seed(); await assertSucceeds(Promise.resolve(fn())) })
const deny = (name, fn) => step('denied', name, async () => { await env.clearFirestore(); await seed(); await assertFails(Promise.resolve(fn())) })

const as = uid => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore()
const newId = (at = Date.now(), tail = Math.random().toString(36).slice(2, 10).padEnd(8, '0')) => String(at).padStart(13, '0') + '-' + tail
const P1 = newId(Date.now() - 5000, 'aaaaaaaa'), P2 = newId(Date.now() - 4000, 'bbbbbbbb')
const fresh = (uid, extra) => ({ v: 1, uid, title: 'T', author: 'A', hint: 'H', data: '{}', created: F.serverTimestamp(), sum: 0, count: 0, score: 3, reports: 0, ...extra })
const ref = (db, ...p) => F.doc(db, 'puzzles', ...p)

// P1 is Alice's, unrated. P2 is Alice's, rated 4 by Carol and reported by Carol.
async function seed() {
  await env.withSecurityRulesDisabled(async c => {
    const db = c.firestore()
    await F.setDoc(ref(db, P1), fresh('alice'))
    await F.setDoc(ref(db, P2), fresh('alice', { sum: 4, count: 1, score: 3.25, reports: 1 }))
    await F.setDoc(ref(db, P2, 'ratings', 'carol'), { stars: 4 })
    await F.setDoc(ref(db, P2, 'reports', 'carol'), { at: F.serverTimestamp() })
  })
}
const totals = (sum, count) => ({ sum, count, score: (sum + 9) / (count + 3) })
// a batch is what a transaction commits: rating document and totals together
function rate(uid, id, stars, change, extraRating = {}) {
  const db = as(uid), b = F.writeBatch(db)
  if (stars !== null) b.set(ref(db, id, 'ratings', uid), { stars, ...extraRating })
  if (change !== null) b.update(ref(db, id), change)
  return b.commit()
}
function report(uid, id, reports, doc = { at: F.serverTimestamp() }) {
  const db = as(uid), b = F.writeBatch(db)
  if (doc !== null) b.set(ref(db, id, 'reports', uid), doc)
  if (reports !== null) b.update(ref(db, id), { reports })
  return b.commit()
}
const create = (uid, extra, id = newId()) => F.setDoc(ref(as(uid), id), fresh(uid, extra))

async function rules() {
  // ---- everything that is allowed ----
  await allow('anyone reads one puzzle', () => F.getDoc(ref(as(null), P1)))
  for (const field of ['score', 'created']) await allow(`anyone lists by ${field}`, () => F.getDocs(F.query(F.collection(as(null), 'puzzles'), F.orderBy(field, 'desc'), F.limit(21))))
  await allow('listing your own', () => F.getDocs(F.query(F.collection(as('alice'), 'puzzles'), F.where('uid', '==', 'alice'))))
  await allow('publishing a puzzle', () => create('bob'))
  await allow('publishing at the size limits', () => create('bob', { title: 't'.repeat(40), author: 'a'.repeat(16), hint: 'h'.repeat(160), data: 'd'.repeat(20000) }))
  await allow('publishing without author or hint text', () => create('bob', { author: '', hint: '' }))
  await allow('the author deletes', () => F.deleteDoc(ref(as('alice'), P2)))
  await allow('first rating', () => rate('bob', P1, 5, totals(5, 1)))
  await allow('second player rates', () => rate('bob', P2, 2, totals(6, 2)))
  await allow('rating again replaces the stars', () => rate('carol', P2, 1, totals(1, 1)))
  await allow('the same stars again', () => rate('carol', P2, 4, totals(4, 1)))
  await allow('a rating that makes the score a whole number', () => rate('bob', P1, 3, totals(3, 1)))
  await allow('reading your own rating', () => F.getDoc(ref(as('carol'), P2, 'ratings', 'carol')))
  await allow('reading that you have no rating yet', () => F.getDoc(ref(as('bob'), P2, 'ratings', 'bob')))
  await allow('reporting', () => report('bob', P2, 2))
  await allow('reading your own report', () => F.getDoc(ref(as('carol'), P2, 'reports', 'carol')))

  // ---- everything that is not ----
  await deny('rating twice to add to the count', () => rate('carol', P2, 4, totals(8, 2)))
  await deny('changing a rating but counting it as new', () => rate('carol', P2, 5, totals(9, 2)))
  await deny('forging the sum', () => rate('bob', P1, 1, totals(5, 1)))
  await deny('forging the count', () => rate('bob', P1, 5, { sum: 5, count: 10, score: 14 / 4 }))
  await deny('forging the score', () => rate('bob', P1, 5, { sum: 5, count: 1, score: 5 }))
  await deny('rating your own puzzle', () => rate('alice', P1, 5, totals(5, 1)))
  await deny('own rating document alone', () => F.setDoc(ref(as('alice'), P1, 'ratings', 'alice'), { stars: 5 }))
  await deny('rating document without the puzzle update', () => rate('bob', P1, 5, null))
  await deny('changing a rating without the puzzle update', () => rate('carol', P2, 1, null))
  await deny('puzzle update without the rating document', () => rate('bob', P1, null, totals(5, 1)))
  await deny('totals moved again on an old rating', () => rate('carol', P2, null, totals(8, 1)))
  await deny('count alone moved on an old rating', () => rate('carol', P2, null, totals(4, 2)))
  // two writes to the same puzzle in one batch must not slip the second one through
  const twice = (first, second) => { const db = as('bob'), b = F.writeBatch(db); b.set(ref(db, P1, 'ratings', 'bob'), { stars: 5 }); b.update(ref(db, P1), first); b.update(ref(db, P1), second); return b.commit() }
  await deny('forged totals written after honest ones', () => twice(totals(5, 1), totals(500, 100)))
  await deny('a title slipped in before honest totals', () => twice({ title: 'x' }, totals(5, 1)))
  await deny('a title slipped in after honest totals', () => twice(totals(5, 1), { title: 'x' }))
  for (const stars of [0, 6, 2.5, '5', true]) await deny(`stars = ${JSON.stringify(stars)}`, () => rate('bob', P1, stars, totals(Number(stars), 1)))
  await deny('extra key in a rating', () => rate('bob', P1, 5, totals(5, 1), { note: 'x' }))
  await deny('rating as someone else', () => { const db = as('bob'), b = F.writeBatch(db); b.set(ref(db, P1, 'ratings', 'dave'), { stars: 5 }); b.update(ref(db, P1), totals(5, 1)); return b.commit() })
  await deny('rating without signing in', () => { const db = as(null), b = F.writeBatch(db); b.set(ref(db, P1, 'ratings', 'x'), { stars: 5 }); b.update(ref(db, P1), totals(5, 1)); return b.commit() })
  await deny('deleting a rating', () => F.deleteDoc(ref(as('carol'), P2, 'ratings', 'carol')))
  await deny("reading someone else's rating", () => F.getDoc(ref(as('bob'), P2, 'ratings', 'carol')))
  await deny('listing ratings', () => F.getDocs(F.collection(as('bob'), 'puzzles', P2, 'ratings')))
  await allow("the creator reading a rating of their puzzle", () => F.getDoc(ref(as('alice'), P2, 'ratings', 'carol')))
  await allow('the creator listing the 5-star ratings', () => F.getDocs(F.query(F.collection(as('alice'), 'puzzles', P2, 'ratings'), F.where('stars', '==', 5))))
  await deny('listing ratings without signing in', () => F.getDocs(F.collection(as(null), 'puzzles', P2, 'ratings')))
  await deny('a rating for a puzzle that does not exist', () => F.setDoc(ref(as('bob'), newId(), 'ratings', 'bob'), { stars: 5 }))
  await deny("editing the title of another's puzzle", () => F.updateDoc(ref(as('bob'), P1), { title: 'mine now' }))
  await deny('editing your own title', () => F.updateDoc(ref(as('alice'), P1), { title: 'new' }))
  await deny('title changed along with a real rating', () => rate('bob', P1, 5, { ...totals(5, 1), title: 'x' }))
  await deny("deleting another's puzzle", () => F.deleteDoc(ref(as('bob'), P1)))
  await deny('deleting without signing in', () => F.deleteDoc(ref(as(null), P1)))
  await deny('publishing without signing in', () => F.setDoc(ref(as(null), newId()), fresh('bob')))
  await deny('publishing under another name', () => F.setDoc(ref(as('bob'), newId()), fresh('alice')))
  await deny('writing over an existing puzzle', () => F.setDoc(ref(as('bob'), P1), fresh('bob')))
  await deny('oversized data', () => create('bob', { data: 'd'.repeat(20001) }))
  await deny('long title', () => create('bob', { title: 't'.repeat(41) }))
  await deny('empty title', () => create('bob', { title: '' }))
  await deny('long author', () => create('bob', { author: 'a'.repeat(17) }))
  await deny('long hint', () => create('bob', { hint: 'h'.repeat(161) }))
  await deny('data that is not text', () => create('bob', { data: { a: 1 } }))
  await deny('extra key', () => create('bob', { featured: true }))
  await deny('missing key', () => { const d = fresh('bob'); delete d.hint; return F.setDoc(ref(as('bob'), newId()), d) })
  await deny('starting with stars', () => create('bob', { sum: 50, count: 10 }))
  await deny('starting with a high score', () => create('bob', { score: 5 }))
  await deny('starting with reports below zero', () => create('bob', { reports: -5 }))
  await deny('a made-up time', () => create('bob', { created: F.Timestamp.fromMillis(Date.now() + 1e9) }))
  await deny('an id of its own choosing', () => create('bob', {}, 'zzzzzzzz'))
  await deny('an id from the far future', () => create('bob', {}, newId(Date.now() + 30 * 864e5)))
  await deny('reporting twice', () => report('carol', P2, 2))
  await deny('report count without a report document', () => report('bob', P2, 2, null))
  await deny('report document without the count', () => report('bob', P2, null))
  await deny('adding two reports at once', () => report('bob', P2, 3))
  await deny('lowering reports', () => F.updateDoc(ref(as('alice'), P2), { reports: 0 }))
  await deny('extra key in a report', () => report('bob', P2, 2, { at: F.serverTimestamp(), why: 'x' }))
  await deny('deleting a report', () => F.deleteDoc(ref(as('carol'), P2, 'reports', 'carol')))
  await deny("reading someone else's report", () => F.getDoc(ref(as('alice'), P2, 'reports', 'carol')))
  await deny('any other collection', () => F.setDoc(F.doc(as('bob'), 'other', 'x'), { a: 1 }))
  await deny('reading any other collection', () => F.getDoc(F.doc(as('bob'), 'other', 'x')))
}

// The store the game really uses (firebase/firestore/lite and anonymous sign-in), one instance per player.
async function store() {
  const S = await import('../src/puzzle-store.js'), D = await import('../src/puzzle-data.js')
  const game = loadGame()
  const emulator = { host: '127.0.0.1', firestorePort: 8080, authPort: 9099 }
  const open = () => S.firestoreStore({ apiKey: 'demo-key', projectId: PROJECT }, { emulator, game: () => game })
  const puzzle = (title, extra) => ({ title, author: 'Ann', hint: 'Think.', solution: ['Activate one', 'Vote'], position: D.blankDraft().position, ...extra })
  const raw = async id => { let out; await env.withSecurityRulesDisabled(async c => { out = (await F.getDoc(ref(c.firestore(), id))).data() }); return out }
  const rejects = (p, re) => assert.rejects(p, e => { assert.match(e.message, re); return true })
  await env.clearFirestore()
  const a = open(), b = open(), others = [open(), open(), open(), open(), open()]
  const test = (name, fn) => step('store', name, fn)
  let one, two, three

  await test('publish, then others see it without signing in', async () => {
    one = await a.publish(puzzle('One'))
    two = await a.publish(puzzle('Two', { title: '\u{1F600}'.repeat(20) }))
    three = await a.publish(puzzle('Three'))
    assert.match(one, /^\d{13}-[a-z0-9]{8}$/)
    const r = await b.get(one)
    assert.deepEqual([r.title, r.author, r.hint, r.solution, r.sum, r.count, r.score, r.mine, r.myStars], ['One', 'Ann', 'Think.', ['Activate one', 'Vote'], 0, 0, 3, false, null])
    assert.deepEqual(r.position, D.blankDraft().position)
    assert.ok(Math.abs(r.created - Date.now()) < 60000)
    assert.equal(await b.get('nope'), null); assert.equal(await b.get('a/b'), null)
  })
  await test('newest first; equal scores also newest first', async () => {
    for (const sort of ['new', 'top']) {
      const { items, next } = await b.list({ sort })
      assert.deepEqual(items.map(r => r.id), [three, two, one], sort); assert.equal(next, null)
    }
  })
  await test('mine', async () => {
    assert.equal((await a.list({ sort: 'mine' })).items.length, 3); assert.ok((await a.list({ sort: 'mine' })).items.every(r => r.mine))
    assert.equal((await b.list({ sort: 'mine' })).items.length, 0)
    assert.equal((await a.list({ sort: 'top' })).items[0].mine, true); assert.equal((await a.get(one)).mine, true)
  })
  await test('rate and re-rate', async () => {
    assert.equal(await b.myStars(one), 0)
    assert.deepEqual(await b.rate(one, 5), { sum: 5, count: 1, score: 3.5 })
    assert.deepEqual(await b.rate(two, 2), { sum: 2, count: 1, score: 2.75 })
    assert.deepEqual((await b.list()).items.map(r => r.id), [one, three, two])
    assert.deepEqual(await b.rate(one, 3), { sum: 3, count: 1, score: 3 })
    assert.deepEqual(await b.rate(one, 3), { sum: 3, count: 1, score: 3 })
    assert.deepEqual(await b.rate(one, 4), { sum: 4, count: 1, score: 3.25 })
    assert.equal(await b.myStars(one), 4)
  })
  await test('many players, every star value', async () => {
    let sum = 4, count = 1
    for (const [i, s] of others.entries()) { sum += i + 1; count++; assert.deepEqual(await s.rate(one, i + 1), { sum, count, score: (sum + 9) / (count + 3) }) }
    for (const [i, s] of others.entries()) { const stars = 5 - i; sum += stars - (i + 1); assert.deepEqual(await s.rate(one, stars), { sum, count, score: (sum + 9) / (count + 3) }) }
    const d = await raw(one); assert.deepEqual([d.sum, d.count], [sum, count])
  })
  await test('the creator counts 5-star ratings', async () => {
    const a = open(), b = open(), c = open(), id = await a.publish(puzzle('Five'))
    await b.rate(id, 5); await c.rate(id, 1)
    assert.equal((await a.fives()).find(x => x.id === id).n, 1); assert.deepEqual(await open().fives(), [])
    await a.remove(id)
  })
  await test('ratings sent at the same moment are all counted', async () => {
    await Promise.all(others.map(s => s.rate(three, 5)))
    const d = await raw(three); assert.deepEqual([d.sum, d.count, d.score], [25, 5, 34 / 8])
  })
  await test('refusals come with words', async () => {
    await rejects(a.rate(one, 5), /your own puzzle/); await rejects(b.rate(one, 6), /1 to 5/); await rejects(b.rate(newId(), 3), /gone/)
    await rejects(b.publish(puzzle('')), /title/); await rejects(b.remove(one), /your own/)
  })
  await test('report counts once per player', async () => {
    await b.report(two); await b.report(two)
    assert.equal((await raw(two)).reports, 1)
    await others[0].report(two); assert.equal((await raw(two)).reports, 2)
    await rejects(b.report(newId()), /gone/)
  })
  await test('remove own, also a rated and reported one', async () => {
    await a.remove(two); assert.equal(await b.get(two), null); await a.remove(two)
    assert.equal((await b.list()).items.length, 2)
  })
  await test('20 per page, in order, nothing twice', async () => {
    for (let i = 0; i < 43; i++) await a.publish(puzzle('P' + i))
    for (const sort of ['top', 'new', 'mine']) {
      const s = sort === 'mine' ? a : b, seen = []; let after = null, pages = 0
      do { const r = await s.list({ sort, after }); seen.push(...r.items); after = r.next; pages++ } while (after)
      assert.equal(pages, 3, sort); assert.equal(seen.length, 45, sort); assert.equal(new Set(seen.map(r => r.id)).size, 45, sort)
      const value = sort === 'top' ? r => r.score : r => r.created
      assert.ok(seen.every((r, i) => !i || value(seen[i - 1]) >= value(r)), sort + ' order')
    }
  })
  await test('a hostile stored row is skipped', async () => {
    const bad = newId(Date.now(), 'hostile0')
    await env.withSecurityRulesDisabled(c => F.setDoc(ref(c.firestore(), bad), fresh('mallory', { score: 9, data: '{"position":{"players":[{"hand":["__proto__"]},{}]},"solution":[]}' })))
    assert.equal(await b.get(bad), null)
    const { items } = await b.list(); assert.equal(items.length, 19); assert.ok(items.every(r => r.id !== bad))
  })
  await test('getStore uses the emulator named by window.__PUZZLE_EMULATOR', async () => {
    globalThis.window = { __PUZZLE_EMULATOR: emulator }; globalThis.CARDS = game.cards; globalThis.POLICIES = game.policies
    assert.equal(S.storeReason(), null)
    // getStore() takes the project from src/firebase-config.js, so in the emulator it has its own data, apart from demo-race above
    const { FIREBASE_CONFIG } = await import('../src/firebase-config.js')
    const project = FIREBASE_CONFIG?.projectId || PROJECT
    const s = await S.getStore(), id = await s.publish(puzzle('Through getStore'))
    assert.equal((await s.get(id))?.title, 'Through getStore')
    // and it really is the emulator that holds it
    const r = await fetch(`http://127.0.0.1:8080/v1/projects/${project}/databases/(default)/documents/puzzles/${id}`, { headers: { Authorization: 'Bearer owner' } })
    assert.equal((await r.json()).fields?.title?.stringValue, 'Through getStore')
    delete globalThis.window
  })
  await test('no connection gives a readable message', async () => {
    const s = S.firestoreStore({ apiKey: 'demo-key', projectId: PROJECT }, { emulator: { host: '127.0.0.1', firestorePort: 1, authPort: 1 }, game: () => game })
    await rejects(s.list(), /Could not reach/); await rejects(s.publish(puzzle('x')), /Could not reach/)
  })
}

async function main() {
  env = await initializeTestEnvironment({ projectId: PROJECT, firestore: { host: '127.0.0.1', port: 8080, rules: fs.readFileSync(process.env.PUZZLE_RULES || path.join(UI, 'database/firestore.rules'), 'utf8') } })
  try { await rules(); await store() }
  finally { await env.cleanup() }
  console.log(`\n${results.allowed} allowed, ${results.denied} denied, ${results.store} store checks passed; ${results.failed} failed`)
  process.exit(results.failed ? 1 : 0)
}
main().catch(e => { console.error(e); process.exit(1) })
