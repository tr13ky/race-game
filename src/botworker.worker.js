// The Web Worker side of ui/src/botworker.js. Not bundled as a module: botworker.js imports this file as text and starts it from a
// blob address. It loads the same game scripts as the page (no DOM here, so the DOM is faked) and answers one question at a time:
// "which option would this bot's search pick in this position?". It never changes the real game.
'use strict'
;(function () {
  // ---- a DOM that accepts everything and does nothing: the game scripts touch it while loading ----
  function fake() {
    const own = Object.create(null)
    return new Proxy(function () {}, {
      get(t, k) {
        if (k in own) return own[k]
        if (k === Symbol.toPrimitive) return () => ''
        if (k === Symbol.iterator) return function * () {}
        if (k === 'then') return undefined
        if (k === 'length') return 0
        return (own[k] = fake())
      },
      set(t, k, v) { own[k] = v; return true },
      apply() { return fake() },
      construct() { return fake() },
    })
  }
  const def = (k, v) => Object.defineProperty(self, k, { value: v, writable: true, configurable: true })
  let store = {}
  def('window', self); def('document', fake()); def('indexedDB', undefined)
  def('localStorage', { getItem: k => (k in store ? store[k] : null), setItem() {}, removeItem() {} })
  for (const n of ['Image', 'Audio', 'MutationObserver', 'ResizeObserver']) if (!(n in self)) def(n, function () { return fake() })
  for (const n of ['matchMedia', 'getComputedStyle', 'alert']) if (!(n in self)) def(n, () => fake())

  const rng = a => () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
  const STOP = { stop: true }
  let lincoln = null

  // The bot's own functions build the candidates; the first call of rlPick is the decision we were asked for.
  async function decide(m) {
    G = m.g; UID = m.uid
    for (const k in m.search) RL_SEARCH[k] = m.search[k]
    for (const p of G.players) if (p.ai && p.ai.__net === 'lincoln') { if (!lincoln) throw new Error('no lincoln net'); p.ai.net = lincoln }
    m.polsrc.forEach((s, i) => { if (s && G.districts[i].policy) POLSRC.set(G.districts[i].policy, s) })
    const p = G.players[m.pi], real = rlPick, out = { called: false, k: -1, n: 0 }, random = Math.random
    const before = RL_SEARCH.stats, stats = { calls: 0, sims: 0, totalMs: 0, wallCapHits: 0, skipped: 0, cloneMs: 0, clones: 0, byPhase: {} }
    RL_SEARCH.stats = stats
    rlPick = function (q, type, opts) { out.n = opts.length; out.k = real(q, type, opts); out.called = true; throw STOP }
    let run
    try {
      if (m.seed != null) Math.random = rng(m.seed)
      // everything up to the search result happens synchronously inside these calls
      run = m.kind === 'lay' ? rlLay(p) : m.kind === 'vote' ? rlVote(p, G.ui.fist || 0) : m.kind === 'choose' ? rlBuyFrom(p, m.idxs) : rlBuy(p)
    } catch (e) { if (e !== STOP) throw e } finally { Math.random = random; rlPick = real; RL_SEARCH.stats = before; G && (out.round = G.round) }
    try { await run } catch (e) { if (e !== STOP) throw e }
    G = null
    out.visits = stats.calls ? Array.from(RL_SEARCH.lastVisits || []) : null
    out.stats = { calls: stats.calls, sims: stats.sims, totalMs: stats.totalMs, wallCapHits: stats.wallCapHits, byPhase: stats.byPhase }
    return out
  }

  self.onmessage = async e => {
    const m = e.data
    if (m.t === 'crash') { setTimeout(() => { throw new Error('bot worker crash (test)') }, 0); return }
    if (m.t === 'init') {
      try {
        store = m.store
        importScripts(...m.urls)
        const a = makeAI('lincoln'); lincoln = a && a.level === 'lincoln' ? a.net : null
        if (!RL.net) throw new Error('no weights')
        self.postMessage({ t: 'ready' })
      } catch (err) { self.postMessage({ t: 'fatal', error: String(err && err.stack || err) }) }
      return
    }
    try {
      const out = await decide(m)
      self.postMessage({ t: 'answer', id: m.id, ...out })
    } catch (err) { self.postMessage({ t: 'answer', id: m.id, error: String(err && err.stack || err) }) }
  }
})()
