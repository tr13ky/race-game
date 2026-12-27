// Player puzzles: where they are kept. getStore() gives the shared Firestore database, or a copy of the same rules in
// localStorage (?puzzles=local, for tests and trying out), or null. Firebase is loaded only when first used.
// Every method is async and rejects with an Error whose message can be shown to a player.
//
// localStorage race.puzzleDb = { puzzles: { id: doc }, ratings: { id: { uid: stars } }, reports: { id: { uid: ms } } }
//   doc = { v:1, uid, title, author, hint, data: JSON of { position, solution }, created: ms, sum, count, score, reports }
//   uid = 'local:' + the ?user=NAME of the page ('local:me' without it). The Firestore documents have the same fields.
import { cleanPuzzle, score } from './puzzle-data.js'
import { FIREBASE_CONFIG } from './firebase-config.js'

const PAGE = 20, MINE_MAX = 500, LOCAL_KEY = 'race.puzzleDb'
const ID = /^[A-Za-z0-9_-]{1,64}$/

class StoreError extends Error {}
const fail = m => { throw new StoreError(m) }
const GONE = 'That puzzle is gone.'

// The game's card and policy tables (classic-script globals, so not properties of window).
const gameData = () => ({ cards: (0, eval)('CARDS'), policies: (0, eval)('POLICIES') })

// ---------- which store ----------
const emulator = () => (typeof window !== 'undefined' && window.__PUZZLE_EMULATOR) || null
const wantsLocal = () => typeof window !== 'undefined' && (window.__PUZZLE_STORE === 'local' || /[?&]puzzles=local\b/.test(window.location?.search || ''))
// The claude.ai copy cannot reach the database (the same hostname and frame check as onlineSupported in online.js).
function embedded() {
  if (typeof window === 'undefined' || !window.location) return false
  const h = window.location.hostname
  if (/(^|\.)claude\.ai$/i.test(h) || /(^|\.)claudeusercontent\.com$/i.test(h)) return true
  try { if (window.top !== window.self) void window.top.location.href } catch (e) { return true }     // inside a cross-origin frame
  return false
}

export function storeReason() {
  if (wantsLocal() || emulator()) return null
  if (!FIREBASE_CONFIG) return 'none'
  return embedded() ? 'embedded' : null
}

let store = null
export async function getStore() {
  if (store) return store
  if (wantsLocal()) return (store = localStore())
  if (emulator()) return (store = firestoreStore(FIREBASE_CONFIG || { apiKey: 'demo-key', projectId: 'demo-race' }, { emulator: emulator() }))
  if (storeReason()) return null
  return (store = firestoreStore(FIREBASE_CONFIG))
}

// ---------- shared by both ----------
// A stored document as a Row, or null when its content does not pass cleaning.
function toRow(id, d, uid, game, myStars = null) {
  try {
    if (!ID.test(id) || !d || typeof d.data !== 'string' || d.data.length > 40000) return null
    const inner = JSON.parse(d.data), { cards, policies } = game()
    const p = cleanPuzzle({ id, title: d.title, author: d.author, hint: d.hint, solution: inner.solution, position: inner.position }, cards, policies)
    const count = Number.isInteger(d.count) && d.count > 0 ? d.count : 0
    const sum = count && Number.isInteger(d.sum) ? Math.min(5 * count, Math.max(count, d.sum)) : 0
    return { ...p, id, sum, count, score: score(sum, count), created: d.created?.toMillis ? d.created.toMillis() : Number(d.created) || 0, mine: !!uid && d.uid === uid, myStars }
  } catch (e) { return null }
}
function toDoc(puzzle, uid, game) {
  const { cards, policies } = game()
  const p = cleanPuzzle({ ...puzzle, id: '' }, cards, policies)
  return { v: 1, uid, title: p.title, author: p.author, hint: p.hint, data: JSON.stringify({ position: p.position, solution: p.solution }), sum: 0, count: 0, score: score(0, 0), reports: 0 }
}
const newId = now => String(now).padStart(13, '0') + '-' + Array.from(crypto.getRandomValues(new Uint8Array(8)), b => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('')
function checkStars(stars) { if (!Number.isInteger(stars) || stars < 1 || stars > 5) fail('Pick 1 to 5 stars.') }
// Fewest 5-star ratings that can give these totals: every rating below 5 is at most 4.
export const fewestFives = (sum, count) => Math.max(0, sum - 4 * count)
const isSort = sort => { if (!['top', 'new', 'mine'].includes(sort)) fail('Unknown list.') }

// ---------- the local copy ----------
export function localStore({ storage, user, game = gameData, now = Date.now } = {}) {
  const uid = 'local:' + (user ?? (new URLSearchParams(typeof window !== 'undefined' ? window.location?.search : '').get('user') || 'me'))
  let memory = null, blocked = false
  const disk = () => storage || window.localStorage
  const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {})
  function read() {
    let v = memory
    if (!blocked) {
      try { v = JSON.parse(disk().getItem(LOCAL_KEY) || 'null') } catch (e) { if (e instanceof SyntaxError) v = null; else blocked = true }
    }
    return (memory = { puzzles: obj(v?.puzzles), ratings: obj(v?.ratings), reports: obj(v?.reports) })
  }
  function write(db) { memory = db; try { disk().setItem(LOCAL_KEY, JSON.stringify(db)) } catch (e) { blocked = true } }
  const has = (o, k) => ID.test(k) && Object.hasOwn(o, k)
  const docOf = (db, id) => (has(db.puzzles, id) && db.puzzles[id] ? db.puzzles[id] : null)
  const starsOf = (db, id) => (has(db.ratings, id) && Object.hasOwn(obj(db.ratings[id]), uid) ? db.ratings[id][uid] : 0)

  return {
    async list({ sort = 'top', after = null } = {}) {
      isSort(sort)
      const db = read()
      let rows = Object.keys(db.puzzles).map(id => toRow(id, db.puzzles[id], uid, game, starsOf(db, id))).filter(Boolean)
      if (sort === 'mine') rows = rows.filter(r => r.mine)
      const newest = (a, b) => b.created - a.created || (a.id < b.id ? 1 : -1)
      rows.sort(sort === 'top' ? (a, b) => b.score - a.score || newest(a, b) : newest)
      const from = after || 0
      return { items: rows.slice(from, from + PAGE), next: rows.length > from + PAGE ? from + PAGE : null }
    },
    async get(id) { const db = read(), d = docOf(db, id); return d ? toRow(id, d, uid, game, starsOf(db, id)) : null },
    async myStars(id) { return starsOf(read(), id) },
    async publish(puzzle) {
      const db = read(), at = now(), id = newId(at)
      db.puzzles[id] = { ...toDoc(puzzle, uid, game), created: at }
      write(db)
      return id
    },
    async rate(id, stars) {
      checkStars(stars)
      const db = read(), d = docOf(db, id)
      if (!d) fail(GONE)
      if (d.uid === uid) fail('You cannot rate your own puzzle.')
      const old = starsOf(db, id)
      d.sum += stars - old
      if (!old) d.count++
      d.score = score(d.sum, d.count)
      db.ratings[id] = { ...obj(db.ratings[id]), [uid]: stars }
      write(db)
      return { sum: d.sum, count: d.count, score: d.score }
    },
    async report(id) {
      const db = read(), d = docOf(db, id)
      if (!d) fail(GONE)
      const by = obj(has(db.reports, id) ? db.reports[id] : null)
      if (Object.hasOwn(by, uid)) return
      db.reports[id] = { ...by, [uid]: now() }
      d.reports = (d.reports || 0) + 1
      write(db)
    },
    async remove(id) {
      const db = read(), d = docOf(db, id)
      if (!d) return
      if (d.uid !== uid) fail('You can only delete your own puzzles.')
      delete db.puzzles[id]
      write(db)
    },
    // [{ id, n }]: how many players gave each of my puzzles 5 stars
    async fives() {
      const db = read()
      return Object.keys(db.puzzles).filter(id => docOf(db, id)?.uid === uid)
        .map(id => ({ id, n: Object.values(obj(db.ratings[id])).filter(s => s === 5).length }))
    },
  }
}

// ---------- Firestore ----------
function friendly(e) {
  if (e instanceof StoreError || !(e?.code || e instanceof TypeError)) return e   // already plain words (ours, or from cleaning)
  const code = String(e.code || '')
  const msg = /permission-denied/.test(code) ? 'The puzzle library did not accept that.'
    : /resource-exhausted|too-many-requests|quota/.test(code) ? 'The puzzle library is too busy right now. Try again later.'
    : /operation-not-allowed|admin-restricted|api-key|configuration-not-found|failed-precondition/.test(code) ? 'Sharing is not set up correctly yet.'
    : 'Could not reach the puzzle library. Check your internet and try again.'
  return new StoreError(msg, { cause: e })
}

let apps = 0
// emulator: { host, firestorePort, authPort }. game: () => ({ cards, policies }).
export function firestoreStore(config, { emulator = null, game = gameData, now = Date.now } = {}) {
  const name = 'race-puzzles-' + ++apps
  let appP = null, dbP = null, authP = null
  const once = (get, set, make) => get() || set(make().catch(e => { set(null); throw e }))   // a failed load can be tried again
  const app = () => once(() => appP, v => (appP = v), async () => (await import('firebase/app')).initializeApp(config, name))
  const db = () => once(() => dbP, v => (dbP = v), async () => {
    const F = await import('firebase/firestore/lite'), d = F.getFirestore(await app())
    if (emulator) F.connectFirestoreEmulator(d, emulator.host || '127.0.0.1', emulator.firestorePort || 8080)
    return { F, d }
  })
  const auth = () => once(() => authP, v => (authP = v), async () => {
    const A = await import('firebase/auth'), a = A.getAuth(await app())
    if (emulator) A.connectAuthEmulator(a, `http://${emulator.host || '127.0.0.1'}:${emulator.authPort || 9099}`, { disableWarnings: true })
    await a.authStateReady()
    return { A, a }
  })
  // who is already signed in (from an earlier visit), without signing anyone in
  const knownUid = async () => { try { return (await auth()).a.currentUser?.uid || null } catch (e) { return null } }
  let signing = null
  async function signIn() {
    const { A, a } = await auth()
    if (a.currentUser) return a.currentUser.uid
    signing ||= A.signInAnonymously(a).finally(() => { signing = null })
    return (await signing).user.uid
  }
  // The rules compare each change with what is stored now, so a change that crossed someone else's is refused: read again and retry.
  async function transaction(work) {
    const { F, d } = await db()
    for (let i = 0; ; i++) {
      try { return await F.runTransaction(d, tx => work(tx, F, d)) }
      catch (e) {
        if (e.code !== 'permission-denied' || i >= 4) throw e
        await new Promise(r => setTimeout(r, 100 + Math.random() * 300 * (i + 1)))
      }
    }
  }

  const methods = {
    async list({ sort = 'top', after = null } = {}) {
      isSort(sort)
      const { F, d } = await db(), col = F.collection(d, 'puzzles')
      if (sort === 'mine') {
        // one equality filter and sorting here: no composite index to set up
        const uid = await signIn()
        const snap = await F.getDocs(F.query(col, F.where('uid', '==', uid), F.limit(MINE_MAX)))
        const rows = snap.docs.map(s => toRow(s.id, s.data(), uid, game)).filter(Boolean).sort((a, b) => b.created - a.created || (a.id < b.id ? 1 : -1))
        const from = after || 0
        return { items: rows.slice(from, from + PAGE), next: rows.length > from + PAGE ? from + PAGE : null }
      }
      // 'top': equal scores come in document id order, newest first because ids start with the time. No composite index needed.
      const q = F.query(col, F.orderBy(sort === 'top' ? 'score' : 'created', 'desc'), ...(after ? [F.startAfter(after)] : []), F.limit(PAGE + 1))
      const [snap, uid] = await Promise.all([F.getDocs(q), knownUid()])
      const docs = snap.docs.slice(0, PAGE)
      return { items: docs.map(s => toRow(s.id, s.data(), uid, game)).filter(Boolean), next: snap.docs.length > PAGE ? docs[PAGE - 1] : null }
    },
    async get(id) {
      if (!ID.test(id)) return null
      const { F, d } = await db()
      const [s, uid] = await Promise.all([F.getDoc(F.doc(d, 'puzzles', id)), knownUid()])
      return s.exists() ? toRow(id, s.data(), uid, game) : null
    },
    async myStars(id) {
      if (!ID.test(id)) return 0
      const uid = await signIn(), { F, d } = await db()
      const s = await F.getDoc(F.doc(d, 'puzzles', id, 'ratings', uid))
      return s.exists() ? s.data().stars : 0
    },
    async publish(puzzle) {
      toDoc(puzzle, '', game)   // a bad puzzle is refused before signing in
      const uid = await signIn(), { F, d } = await db(), id = newId(now())
      try { await F.setDoc(F.doc(d, 'puzzles', id), { ...toDoc(puzzle, uid, game), created: F.serverTimestamp() }) }
      catch (e) {
        if (e.code === 'permission-denied') fail('The puzzle library did not accept that. Check that the date and time on your device are right.')
        throw e
      }
      return id
    },
    async rate(id, stars) {
      checkStars(stars)
      if (!ID.test(id)) fail(GONE)
      const uid = await signIn()
      return transaction(async (tx, F, d) => {
        const ref = F.doc(d, 'puzzles', id), mine = F.doc(d, 'puzzles', id, 'ratings', uid)
        const s = await tx.get(ref)
        if (!s.exists()) fail(GONE)
        const p = s.data()
        if (p.uid === uid) fail('You cannot rate your own puzzle.')
        const r = await tx.get(mine), old = r.exists() ? r.data().stars : 0
        if (old === stars) return { sum: p.sum, count: p.count, score: p.score }
        const next = { sum: p.sum - old + stars, count: p.count + (old ? 0 : 1) }
        next.score = score(next.sum, next.count)
        tx.set(mine, { stars })
        tx.update(ref, next)
        return next
      })
    },
    async report(id) {
      if (!ID.test(id)) fail(GONE)
      const uid = await signIn()
      await transaction(async (tx, F, d) => {
        const ref = F.doc(d, 'puzzles', id), mine = F.doc(d, 'puzzles', id, 'reports', uid)
        if ((await tx.get(mine)).exists()) return
        const s = await tx.get(ref)
        if (!s.exists()) fail(GONE)
        tx.set(mine, { at: F.serverTimestamp() })
        tx.update(ref, { reports: s.data().reports + 1 })
      })
    },
    async remove(id) {
      if (!ID.test(id)) return
      const uid = await signIn(), { F, d } = await db(), ref = F.doc(d, 'puzzles', id)
      const s = await F.getDoc(ref)
      if (!s.exists()) return
      if (s.data().uid !== uid) fail('You can only delete your own puzzles.')
      await F.deleteDoc(ref)
    },
    // As in the local copy, for coins. Never signs anyone in: a player without an account has no puzzles.
    // paid: { id: n } already counted. Until the rules let a creator read the ratings, the totals give a safe minimum.
    async fives(paid = {}) {
      const uid = await knownUid()
      if (!uid) return []
      const { F, d } = await db(), col = F.collection(d, 'puzzles')
      const snap = await F.getDocs(F.query(col, F.where('uid', '==', uid), F.limit(MINE_MAX)))
      return Promise.all(snap.docs.map(async s => {
        const p = s.data(), done = paid[s.id] || 0
        let n = fewestFives(p.sum, p.count)
        if (p.count > done && p.sum >= 5 && n < p.count) {
          try { n = (await F.getDocs(F.query(F.collection(d, 'puzzles', s.id, 'ratings'), F.where('stars', '==', 5)))).size } catch (e) { /* older rules */ }
        }
        return { id: s.id, n }
      }))
    },
  }
  return Object.fromEntries(Object.entries(methods).map(([k, fn]) => [k, async (...a) => { try { return await fn(...a) } catch (e) { throw friendly(e) } }]))
}
