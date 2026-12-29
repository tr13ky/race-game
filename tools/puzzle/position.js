/* RACE daily puzzle: the one position loader. Plain script, no imports/exports, no Node APIs.
   Browser: import '../tools/puzzle/position.js' AFTER the game scripts have loaded. Headless: run it in the engine's global scope.
   A puzzle starts at the ACTIVATE step: every non-Classified card is already on the board. See README.md.
   Sets globalThis.RacePuzzle = { load(puzzle, {onEnd, seeded}), unload(), active() }. */
(function () {
  let saved = null

  // Small seeded generator (mulberry32): player-made puzzles play the same way every time.
  function seededRandom(seed) {
    let a = seed >>> 0
    return () => {
      a = (a + 0x6D2B79F5) >>> 0
      let t = Math.imul(a ^ (a >>> 15), 1 | a)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }

  function unload() {
    delete globalThis.RACE_RND
    if (!saved) return
    step = saved.step; clsAutoPass = saved.clsAutoPass; gameWon = saved.gameWon; offerPolicy = saved.offerPolicy; cleanUpPlay = saved.cleanUpPlay
    saved = null
  }

  function makeCard(spec, owner) {
    const o = typeof spec === 'string' ? { id: spec } : spec
    if (!CARDS[o.id]) throw new Error('puzzle: unknown card id ' + o.id)
    const c = mk(o.id, o.owner != null ? o.owner : owner)
    for (const k in o) if (k !== 'id' && k !== 'owner') c[k] = JSON.parse(JSON.stringify(o[k]))   // votes, atkMod, entX, activated ...
    return c
  }

  // Writes the whole position into the running game. Called once, between Upkeep and Reveal.
  function apply(pos) {
    // shop = the face-up cards; shopDeck = the unseen cards behind it, next one first (the engine draws from the end).
    G.shop = (pos.shop || []).slice(); G.shopDeck = (pos.shopDeck || []).slice().reverse(); G.shopDiscard = []
    G.districts.forEach((D, i) => {
      const d = pos.districts[i] || {}
      D.policy = d.policy ? { ...POLICIES.find(p => p.id === d.policy) } : { ...NO_POLICY }
      D.slot = []
      D.cards = (d.cards || []).map(s => { const c = makeCard(s, 0); c.faceUp = true; if (c.played == null) c.played = G.round; return c })
      D.corps = (d.corps || []).map(owner => ({ kind: 'corp', owner, val: 1, used: false }))
    })
    G.players.forEach((p, i) => {
      const s = pos.players[i] || {}
      p.vp = p.vpStart = s.vp || 0; p.money = s.money || 0; p.bank = 0
      // Popularity as it stands after laying: net = change so far this turn; upHit/downHit = this turn's bonus already used.
      p.pop = s.pop || 0; p.net = s.net || 0
      p.popStart = s.popStart != null ? s.popStart : p.pop - p.net
      p.upop = p.popStart + p.net; p.upHit = !!s.upHit; p.downHit = !!s.downHit; p.hit10 = !!s.hit10; p.popDirty = false
      for (const z of ['hand', 'deck', 'discard', 'purged', 'classified']) p[z] = (s[z] || []).map(x => makeCard(x, i))
      p.deck.reverse()                                  // written top-first; the engine keeps the top at the end
    })
  }

  // Starts the puzzle at the Activate step. onEnd({won}) is called once: when someone wins, or when the Election is over and nobody has.
  // beforeReveal is only for the puzzle generator (tools/puzzle/bake.cjs).
  function load(puzzle, opts = {}) {
    unload()
    const pos = puzzle.position
    if (pos.phase !== 'Activate') throw new Error('puzzle: positions start at the Activate step')
    if (typeof RULE_OVR !== 'undefined' && Object.keys(RULE_OVR).length) { RULE_OVR = {}; compileAll() }   // card-editor edits off (memory only)
    _respBusy = 0; window.CURSRC = window.CURKW = window.CURTOK = window.CURPRE = null
    if (opts.seeded) globalThis.RACE_RND = seededRandom(pos.seed || 1)
    const realLoop = loop
    loop = async function () {}                         // newGame must not start a normal game
    try { newGame(['You', 'Rival'], false, { ai: [null, { level: 'easy', puzzle: true }], pool: 'auto', vp: pos.vpTarget }) }
    finally { loop = realLoop }
    const g = G
    g.puzzle = puzzle.id; g.learned = true              // never train the bots from a puzzle
    g.oldRules = pos.rules === 1                        // a player-made puzzle from before the 1-vote local election (core.js localCost)
    g.round = pos.round || 5; g.president = pos.president || 0; g.seat = 0; g.viewer = 0
    g.vpWinner = null; g.losing = []; g.log = []; g.policyDeck = []; g.policyDiscard = []; g.shop = []; g.shopDeck = []
    // Upkeep runs on empty piles and an empty board, so it draws nothing and triggers nothing.
    g.players.forEach(p => { p.deck = []; p.hand = []; p.discard = [] })
    g.districts.forEach(D => { D.policy = { ...NO_POLICY }; D.cards = []; D.corps = []; D.slot = [] })

    let ended = false, applied = false
    const end = won => { if (ended) return; ended = true; if (opts.onEnd) opts.onEnd({ won }) }
    saved = { step, clsAutoPass, gameWon, offerPolicy, cleanUpPlay }
    const real = saved
    // The rival never does anything by choice: it activates nothing and puts EVERY vote on President
    // (the most it can do to stop you).
    step = function (mode, p, extra) {
      if (G !== g) return real.step(mode, p, extra)
      if (mode === 'lay') { if (!applied) { applied = true; apply(pos); if (opts.beforeReveal) opts.beforeReveal(g) } return Promise.resolve(null) }
      if (p.idx !== 0) return Promise.resolve(mode === 'vote' ? { cand: p.idx, amt: (extra && extra.fist) || 0, locs: [], store: 0 } : null)
      return real.step(mode, p, extra)
    }
    // The rival always passes on Classified responses; your own are never auto-passed (hotkey P would break Classified puzzles).
    clsAutoPass = function (q) { return G !== g ? real.clsAutoPass(q) : q.idx !== 0 }
    offerPolicy = async function (p, d) { if (G !== g) return real.offerPolicy(p, d) }   // no random policy draws
    gameWon = async function (best) {
      if (G !== g) return real.gameWon(best)
      G.over = true; G.phase = 'Game over'; G.winner = best.idx; render(); end(best.idx === 0)
    }
    cleanUpPlay = function () {                         // the Election is over and nobody won: stop here, board left as it is
      if (G !== g) return real.cleanUpPlay()
      end(false); return new Promise(() => {})
    }
    playRound().then(() => { if (G === g) end(!!g.over && g.winner === 0) })
    return g
  }

  globalThis.RacePuzzle = { load, unload, active: () => !!saved }
})()
