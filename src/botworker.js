// OBAMA and the other trained bots think in a Web Worker, so the screen keeps drawing while they do (their search takes about 250 ms a move).
// Only the search moves: the worker gets a copy of the game, answers "option number k", and the page's own bot code then plays
// that option. If the worker cannot start, breaks or is too slow, the page searches itself as before, so a game never waits forever.
// Only this UI loads this file: tests, training and other headless callers keep the plain synchronous search.
import SOURCE from './botworker.worker.js?raw'

export const BOT_WORKER = true   // the on/off switch: false = the bots search on the page again (the screen freezes while they think)

const TIMEOUT = 3000             // longest wait for one answer (or for the worker to be ready) before searching on the page
const BOOT_LIMIT = 30000         // a worker still loading after this long is given up
const MAX_FAILS = 3              // after this many broken workers the page keeps searching itself
const STOP = { stop: true }, STALE = { stale: true }
const g = name => (0, eval)(name)   // the legacy scripts' globals (some are let/const, so not on window)
const sleep = ms => new Promise(r => setTimeout(r, ms))

let worker = null, ready = null, isReady = false, config = '', seq = 0, fails = 0, waiting = new Map()
let hook = null                  // the answer waiting to be handed to rlPick
let waited = false               // one decision has already waited in vain for this worker to be ready
const info = { answers: 0, fallbacks: 0, stale: 0, mismatch: 0, restarts: 0, failures: [], times: [], check: null, seed: null }

function stop(why) {
  if (why) { fails++; info.failures.push(why); console.warn('bot worker: ' + why + '; the page searches instead') }
  if (worker) worker.terminate()
  worker = null; ready = null; isReady = false; waited = false
  for (const done of waiting.values()) done(null)
  waiting.clear()
}

// what the game scripts read from storage, as the page has it now (card-editor edits, the Hard AI's learned values)
function configNow() {
  const ai = g('AI_DATA')
  return JSON.stringify(g('RULE_OVR')) + '|' + ai.games + '|' + ai.gens
}

function start() {
  if (!BOT_WORKER || fails >= MAX_FAILS) return null
  const now = configNow()
  if (worker && now !== config) { info.restarts++; stop() }
  if (worker) return worker
  try {
    const url = URL.createObjectURL(new Blob([SOURCE], { type: 'text/javascript' }))
    const w = new Worker(url)
    worker = w; config = now; isReady = false
    ready = new Promise(resolve => {
      const boot = setTimeout(() => { if (w === worker && !isReady) { stop('did not start in time'); resolve() } }, BOOT_LIMIT)
      w.onmessage = e => {
        const m = e.data
        if (m.t === 'ready') { isReady = true; clearTimeout(boot); URL.revokeObjectURL(url); resolve() }
        else if (m.t === 'fatal') { clearTimeout(boot); if (w === worker) stop('could not load the game: ' + m.error); resolve() }
        else if (m.t === 'answer') { const done = waiting.get(m.id); if (done) { waiting.delete(m.id); done(m) } }
      }
      w.onerror = e => { e.preventDefault?.(); clearTimeout(boot); if (w === worker) stop('crashed: ' + (e.message || 'error')); resolve() }
    })
    // the very files the page loaded, in the same order
    const urls = [...document.querySelectorAll('script[src*="legacy/"]')].map(s => s.src)
    const store = { [g('RULES_KEY')]: JSON.stringify(g('RULE_OVR')), [g('AI_KEY')]: JSON.stringify(g('AI_DATA')) }
    w.postMessage({ t: 'init', urls, store })
  } catch (e) { stop('could not start: ' + e.message); return null }
  return worker
}

// A plain copy of the game: same shared references, no functions (callbacks of the open step), and a name instead of the big net.
function pack(root, memo) {
  const walk = v => {
    if (v === null || typeof v !== 'object') return typeof v === 'function' ? undefined : v
    let out = memo.get(v)
    if (out !== undefined) return out
    if (Array.isArray(v)) { out = new Array(v.length); memo.set(v, out); for (let i = 0; i < v.length; i++) out[i] = walk(v[i]); return out }
    if (v instanceof Set) { out = new Set(); memo.set(v, out); for (const x of v) out.add(walk(x)); return out }
    if (v instanceof Map) { out = new Map(); memo.set(v, out); for (const [k, x] of v) out.set(walk(k), walk(x)); return out }
    if (ArrayBuffer.isView(v)) return v
    if (v.nodeType) return undefined
    out = {}; memo.set(v, out)
    for (const k of Object.keys(v)) {
      if (k === 'net' && v.rl && v[k]) { const level = netLevel(v[k]); if (level) out.__net = level; continue }
      const x = v[k]
      if (typeof x !== 'function') out[k] = walk(x)
    }
    return out
  }
  return walk(root)
}

// which of bridge.js's extra nets this is, by name (the worker has its own copies)
const netLevel = net => Object.keys(window.EXTRA_NETS || {}).find(level => window.EXTRA_NETS[level] === net)

// One question to the worker. null = no answer (search on the page).
async function ask(kind, p, extra) {
  if (!start()) return null
  if (!isReady) { if (!waited) await Promise.race([ready, sleep(TIMEOUT)]); if (!isReady) { waited = true; return null } }
  const G = g('G'), memo = new Map(), t0 = performance.now(), POLSRC = g('POLSRC')
  const id = ++seq
  const msg = {
    t: 'ask', id, kind, pi: p.idx, ...extra, uid: g('UID'),
    g: pack(G, memo),
    polsrc: G.districts.map(D => pack((D.policy && POLSRC.get(D.policy)) || null, memo)),
    search: pack({ ...g('RL_SEARCH'), stats: undefined }, new Map()),
    seed: info.seed ? info.seed() : null,
  }
  delete msg.search.stats
  const packed = performance.now() - t0
  const w = worker
  const answer = await new Promise(resolve => {
    const timer = setTimeout(() => { waiting.delete(id); if (w === worker) stop('no answer in ' + TIMEOUT + ' ms'); resolve(null) }, TIMEOUT)
    waiting.set(id, m => { clearTimeout(timer); resolve(m) })
    try { w.postMessage(msg) } catch (e) { waiting.delete(id); clearTimeout(timer); stop('could not send the game: ' + e.message); resolve(null) }
  })
  if (!answer) return null
  if (answer.error) { stop('search failed: ' + answer.error); return null }
  info.answers++
  if (info.times.length < 5000) info.times.push({ kind, ms: performance.now() - t0, pack: packed, sims: answer.stats.sims, search: answer.stats.totalMs, lv: p.ai?.level })
  addStats(answer.stats)
  if (info.check) await info.check(kind, p, msg, answer)
  return answer
}

// RL_SEARCH.stats stays the page's running total, wherever the search ran
function addStats(s) {
  const t = g('RL_SEARCH').stats
  for (const k of ['calls', 'sims', 'totalMs', 'wallCapHits']) t[k] += s[k]
  for (const [ph, v] of Object.entries(s.byPhase)) {
    const b = t.byPhase[ph] || (t.byPhase[ph] = { calls: 0, sims: 0, ms: 0, wallCapHits: 0 })
    for (const k in v) b[k] += v[k]
  }
}

// everything a decision's candidates come from: if this changed while the bot was thinking, the answer is out of date
const position = (G, p) => JSON.stringify([G.ui.mode, G.ui.sel, G.ui.fist, G.ui.classifiedPlayed, G.president, G.shop, p.money, p.hand.map(c => c.uid), p.classified.length,
  G.players.map(q => [q.pop, q.vp]), G.districts.map(d => [d.policy && d.policy.id, d.slot, d.cards.map(c => [c.uid, c.owner, c.faceUp, c.silenced, c.votes, c.atkMod])])])

// Ask, then make sure the question still stands. STALE = the game moved on (new game, step ended, seat no longer this bot).
async function decide(kind, p, extra) {
  for (let tries = 0; tries < 3; tries++) {
    const G = g('G'), ui = G.ui, ai = p.ai, was = position(G, p)
    const answer = await ask(kind, p, extra)
    if (g('G') !== G || G.over || G.players[p.idx] !== p || p.ai !== ai || (kind !== 'choose' && G.ui !== ui)) { info.stale++; return STALE }
    if (!answer) { info.fallbacks++; return null }
    if (position(G, p) === was) return answer
    info.stale++
  }
  info.fallbacks++
  return null
}

const usable = (kind, p) => BOT_WORKER && fails < MAX_FAILS && !g('G').sim && !!window.ismctsShouldRun && g('isRL')(p) && window.ismctsShouldRun(p, kind) && (!p.ai.net || !!netLevel(p.ai.net))

// run the page's own bot code with the answer handed to its rlPick call
async function replay(p, type, answer, fn) {
  hook = { pi: p.idx, type, k: answer.k, n: answer.n, used: false }
  try { return await fn() } finally { hook = null }
}

export function installBotWorker(RACE) {
  window.__botWorker = { info, on: BOT_WORKER, start, ready: () => isReady, stop: () => stop(), kill: () => worker && worker.terminate(), crash: () => worker && worker.postMessage({ t: 'crash' }), ask }
  if (!BOT_WORKER) return

  const pick = window.rlPick
  window.rlPick = function (p, type, opts) {
    const h = hook
    if (!h || p.idx !== h.pi || type !== h.type) return pick(p, type, opts)
    if (h.used) throw STOP          // a second card to lay: ask the worker again first
    h.used = true
    if (opts.length === h.n) return h.k
    info.mismatch++                  // not the candidates the worker saw: search this one here
    return pick(p, type, opts)
  }

  const step = window.aiStep
  window.aiStep = async function (mode, p) {
    const G = g('G'), ui = G.ui
    const searches = (mode === 'lay' && p.hand.length) || mode === 'buy' || (mode === 'vote' && ui.fist > 0)
    if (!searches || !usable(mode, p)) return step(mode, p)
    for (let n = 0; n < 20; n++) {
      const answer = await decide(mode, p)
      if (answer === STALE) return
      if (!answer || !answer.called) return step(mode, p)
      try { return await replay(p, mode, answer, () => step(mode, p)) } catch (e) { if (e !== STOP) throw e }
      if (g('G') !== G || G.ui !== ui) return
    }
    return step(mode, p)
  }

  // a card effect that lets the bot buy asks through choose()
  const choose = window.choose
  window.choose = function (title, options, more) {
    const G = g('G'), p = G && more?.ai?.kind === 'buy' ? window.decider() : null
    const idxs = p && p.ai && usable('buy', p) ? options.filter(o => !o.disabled && o.value != null && G.shop[o.value]).map(o => o.value) : []
    if (!idxs.length) return choose(title, options, more)
    return (async () => {
      const answer = await decide('choose', p, { idxs })
      if (answer === STALE && (g('G') !== G || G.over)) return new Promise(() => {})   // that game is gone: let its effect stop here
      if (!answer || answer === STALE || !answer.called) return choose(title, options, more)
      return replay(p, 'buy', answer, () => choose(title, options, more))
    })()
  }

  // load the worker as a game with one of these bots begins, not at the start screen
  const newGame = window.newGame
  window.newGame = RACE.newGame = function (...args) {
    const out = newGame.apply(this, args), G = g('G')
    if (G && !G.sim && G.players.some(q => g('isRL')(q)) && G.players.some(q => !q.ai)) start()
    return out
  }
}
