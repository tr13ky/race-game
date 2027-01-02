/* ============================================================
   ISMCTS: Information-Set Monte Carlo Tree Search for RACE.
   Toggleable inference-time search module (disabled by default
   during PPO/ES training via RL_SEARCH.enabled = false).

   Features:
   1. Fast lightweight state cloning (excludes static CARDS,
      DEFAULT_RULES, POLICIES, DOM, and network Float32Arrays).
   2. Information-set determinization preserving all public zones,
      observer hand/classified, c.rev reveals, seesHidden(), and
      known top-of-deck cards (__knownTop).
   3. Phase-gated Single-Observer ISMCTS (lay, vote, buy) using
      PUCT priors from trained RL_WEIGHTS + gene adjustments, or
      UCB1 fallback, with strict timeBudgetMs caps.
   ============================================================ */
'use strict';

const RL_SEARCH = {
  enabled: false,
  humanDefault: true,
  phases: ['lay', 'vote', 'buy'],
  algo: 'gumbel',
  gumbelK: 16,
  cVisit: 50,
  cScale: 0.1,
  useGumbelNoise: false,
  searchDepth: 1,
  numDeterminizations: 8,
  itersPerDet: 48,
  timeBudgetMs: 250,
  phaseBudgets: null,
  simBudget: null,
  phaseSimBudgets: null,
  // Adaptive budget (opt-in; null = exact legacy behaviour). {p_hi, min_frac, qgap_stop, qgap_min_frac}:
  //  p_hi: if max net prior >= p_hi the sim budget is scaled by min_frac (never below k sims).
  //  qgap_stop: after a halving round (once sims >= qgap_min_frac*cap) stop if best-minus-second completed-Q among survivors >= qgap_stop (absolute win-prob units).
  adaptive: null,
  wallCapMult: 3.0,
  phaseWallCaps: null,
  sampleTemp: 0.0,
  maxRolloutDepth: 2,
  cPuct: 0.65,
  useNetPriors: true,
  lastQ: 0.5,
  lastQStd: 0.0,
  lastQGap: -1.0,
  lastPi: null,
  lastSims: 0,
  lastVisits: null,
  stats: {
    calls: 0,
    skipped: 0,
    sims: 0,
    wallCapHits: 0,
    totalMs: 0,
    cloneMs: 0,
    clones: 0,
    byPhase: {},
  },
  resetStats() {
    this.stats = { calls: 0, skipped: 0, sims: 0, wallCapHits: 0, totalMs: 0, cloneMs: 0, clones: 0, byPhase: {} };
  },
};

let _ismInSearch = false;

/* ---------- public card ledger ---------- */
// G.__pubLedger[pi] = {id: count} of the card instances whose original owner (retTo ?? owner) is player pi. Null until it first differs from the starter decks.
// c.__led = the player whose ledger holds the instance. Absent = its original owner's (dealt cards, search stand-ins); -1 = made during play and in
// nobody's ledger yet (or no longer: back in the shop); -2 = secret, never recorded.
// Credits move only on the events that place, transfer or remove a card: hidden zones are never recounted when the ledger is read.
let _ismDealing = false, _ismSecret = false;

function _ismLedgerBump(pi, id, n) {
  if (!G.__pubLedger) {
    G.__pubLedger = {};
    const base = {};
    if (typeof STARTER !== 'undefined') for (const sid of STARTER) base[sid] = (base[sid] || 0) + 1;
    if (G.players) for (const q of G.players) G.__pubLedger[q.idx] = { ...base };
  }
  const mp = G.__pubLedger[pi] || (G.__pubLedger[pi] = {});
  const v = (mp[id] || 0) + n;
  if (v > 0) mp[id] = v; else delete mp[id];
}

// no credits move in a search's copy of the game (it shares the real ledger), however the search was entered
const _ismNoLedger = () => _ismInSearch || typeof G === 'undefined' || !G || !G.players || !!G.__search;

// Move c's credit to its original owner. enter: c has just arrived in a zone, so a new instance is counted now.
function _ismLedgerSync(c, enter) {
  if (_ismNoLedger() || !c) return;
  const from = c.__led, to = c.retTo != null ? c.retTo : c.owner;
  if (from == null || from === to || from === -2 || (from === -1 && !enter)) return;
  if (from >= 0) _ismLedgerBump(from, c.id, -1);
  _ismLedgerBump(to, c.id, 1);
  c.__led = to;
}

// call before an owner / retTo change, so the sync after it knows who held the credit
function _ismLedgerTag(c) {
  if (!_ismInSearch && c && c.__led == null) c.__led = c.retTo != null ? c.retTo : c.owner;
}

// the instance is about to become a shop id again
function _ismLedgerDrop(c) {
  if (_ismNoLedger() || !c || c.__led === -2) return;
  _ismLedgerTag(c);
  if (c.__led >= 0) _ismLedgerBump(c.__led, c.id, -1);
  c.__led = -1;
}

// new cards put straight into a zone, without zoneMoved (createCard to hand / deck / discard, the manual tools)
function _ismLedgerSettle() {
  if (_ismNoLedger() || !G.districts) return;
  const settle = c => { if (c.__led === -1) _ismLedgerSync(c, true); };
  for (const q of G.players) for (const z of [q.hand, q.deck, q.discard, q.classified, q.purged]) if (z) z.forEach(settle);
  for (const d of G.districts) d.cards.forEach(settle);
}

(function _ismInstallLedgerHooks() {
  if (typeof globalThis !== 'undefined' && globalThis.__ismLedgerHooked) return;
  if (typeof globalThis !== 'undefined') globalThis.__ismLedgerHooked = true;
  if (typeof newGame === 'function') { // the starting decks are dealt in here; they are not gains
    const _ng = newGame;
    newGame = function () { _ismDealing = true; try { return _ng.apply(this, arguments); } finally { _ismDealing = false; } };
  }
  if (typeof mk === 'function') {
    const _mk = mk;
    mk = function () {
      const c = _mk.apply(this, arguments);
      if (!_ismDealing && !_ismInSearch) c.__led = _ismSecret ? -2 : -1;
      return c;
    };
  }
  if (typeof zoneMoved === 'function') { // every card that arrives in a zone by buying, playing or an effect
    const _zm = zoneMoved;
    zoneMoved = function (c) { _ismLedgerSync(c, true); return _zm.apply(this, arguments); };
  }
  if (typeof takeControl === 'function') {
    const _tc = takeControl;
    takeControl = function (t) { _ismLedgerTag(t); const r = _tc.apply(this, arguments); _ismLedgerSync(t); return r; };
  }
  if (typeof resetCard === 'function') { // a turn-controlled card that leaves play stays with its controller
    const _rc = resetCard;
    resetCard = function (c) { _ismLedgerTag(c); const r = _rc.apply(this, arguments); _ismLedgerSync(c); return r; };
  }
  if (typeof moveTo === 'function') {
    const _mt = moveTo;
    moveTo = function (c, z) { if (z === 'shop') _ismLedgerDrop(c); return _mt.apply(this, arguments); };
  }
  if (typeof flushPending === 'function') {
    const _fp = flushPending;
    flushPending = function () { _ismLedgerSettle(); return _fp.apply(this, arguments); };
  }
  if (typeof PRIM !== 'undefined' && PRIM.createCard && typeof PRIM.createCard.run === 'function') {
    const _origCC = PRIM.createCard.run;
    PRIM.createCard.run = async function (x, s) {
      if (s && s.secret) {
        _ismSecret = true;
        try { return await _origCC.apply(this, arguments); } finally { _ismSecret = false; }
      }
      const res = await _origCC.apply(this, arguments);
      _ismLedgerSettle();
      return res;
    };
  }
})();

/* ---------- lightweight state cloning ---------- */
function _cloneCard(c) {
  const o = {
    uid: c.uid,
    id: c.id,
    owner: c.owner,
    atkMod: c.atkMod || 0,
    campVotes: c.campVotes || 0,
    campGot: c.campGot || 0,
    votes: c.votes || 0,
    vLost: c.vLost || 0,
    silenced: !!c.silenced,
    activated: !!c.activated,
    faceUp: !!c.faceUp,
    fresh: !!c.fresh,
    keep: !!c.keep,
    entX: c.entX || 0,
    acts: c.acts || 0,
    played: c.played || 0,
    vSpent: !!c.vSpent,
    entGiven: !!c.entGiven,
  };
  if (c.retTo != null) o.retTo = c.retTo;
  if (c.__led != null) o.__led = c.__led;
  if (c.__clsR != null) o.__clsR = c.__clsR;
  if (c.__revR != null) { o.__revR = c.__revR; o.__revN = c.__revN; }
  if (c.__clsAt != null) { o.__clsAt = c.__clsAt; o.__clsZ = c.__clsZ; }
  if (c.__publicTop != null) o.__publicTop = c.__publicTop;
  if (c.__knownTop != null) o.__knownTop = c.__knownTop;
  if (c.__knownTopBy != null) o.__knownTopBy = c.__knownTopBy;
  if (c.__from) o.__from = c.__from;
  if (c.__sil) o.__sil = c.__sil;
  if (c.zgen) o.zgen = c.zgen;
  if (c.exclUsed) o.exclUsed = true;
  if (c.grantUsed) o.grantUsed = true;
  if (c.grantRound != null) o.grantRound = c.grantRound;
  if (c.rev) o.rev = { all: !!c.rev.all, until: c.rev.until, to: c.rev.to ? c.rev.to.slice() : null };
  if (c.prev) o.prev = { ...c.prev, factions: c.prev.factions ? c.prev.factions.slice() : [] };
  if (c.extraFac && c.extraFac.length) o.extraFac = c.extraFac.slice();
  if (c.extraFacTurn && c.extraFacTurn.length) o.extraFacTurn = c.extraFacTurn.slice();
  if (c.cants) o.cants = { ...c.cants };
  if (c.vars) o.vars = { ...c.vars };
  if (c.usedAct) o.usedAct = { ...c.usedAct };
  return o;
}

function cloneSearchState(g) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const s = {
    players: g.players.map(p => ({
      idx: p.idx,
      name: p.name,
      color: p.color,
      avatar: p.avatar,
      deck: p.deck.map(_cloneCard),
      hand: p.hand.map(_cloneCard),
      discard: p.discard.map(_cloneCard),
      classified: p.classified.map(_cloneCard),
      purged: p.purged.map(_cloneCard),
      pop: p.pop || 0,
      net: p.net || 0,
      popStart: p.popStart != null ? p.popStart : (p.pop || 0),
      upop: p.upop != null ? p.upop : (p.pop || 0),
      upHit: !!p.upHit,
      downHit: !!p.downHit,
      popDirty: !!p.popDirty,
      money: p.money || 0,
      vp: p.vp || 0,
      bank: p.bank || 0,
      skipDiscard: !!p.skipDiscard,
      shopRefreshRound: p.shopRefreshRound,
      _nbR: p._nbR,
      _noBuy: p._noBuy ? p._noBuy.slice() : null,
      __sure: p.__sure || null,
      __sureR: p.__sureR,
      ai: p.ai || null,
    })),
    districts: g.districts.map(d => ({
      idx: d.idx,
      name: d.name,
      policy: d.policy,
      cards: d.cards.map(_cloneCard),
      corps: (d.corps || []).map(k => ({ kind: k.kind || 'corp', owner: k.owner, val: k.val || 1, used: !!k.used })),
      slot: d.slot ? d.slot.slice() : [],
    })),
    policyDeck: g.policyDeck.slice(),
    policyDiscard: g.policyDiscard.slice(),
    shopDeck: g.shopDeck.slice(),
    shop: g.shop.slice(),
    shopDiscard: g.shopDiscard.slice(),
    pending: [],
    popQ: [],
    stack: [],
    president: g.president,
    round: g.round,
    vpWin: g.vpWin,
    localRising: g.localRising, // price of a local election (core.js localCost)
    localBase: g.localBase,
    oldRules: g.oldRules,
    // campaign: the feature flags hold in rollouts; the shop slots are copied because simulated buys sell them
    campaign: g.campaign ? { ...g.campaign, slots: g.campaign.slots.map(s => ({ ...s })), cards: g.campaign.cards.slice() } : undefined,
    sim: true,
    pool: g.pool || 'auto',
    sandbox: !!g.sandbox,
    onOver: null,
    phase: g.phase,
    log: [],
    ui: { mode: 'idle' },
    target: null,
    viewer: null,
    seat: g.seat,
    busy: false,
    opts: { handoff: false },
    over: !!g.over,
    winner: g.winner != null ? g.winner : null,
    ctlTurn: g.ctlTurn ? g.ctlTurn.slice() : null,
    __search: true,
    __pubLedger: g.__pubLedger || null, // read-only inside search (ledger hooks skip while searching)
    __vpH: g.__vpH ? { ...g.__vpH } : null,
    __hist: g.__hist || null, // read-only inside search (history hooks skip while searching)
    overthrew: g.overthrew ? { ...g.overthrew } : null,
    fist: g.fist ? g.fist.slice() : null,
    noTgtUnits: !!g.noTgtUnits,
    presPolicy: !!g.presPolicy,
    aiSpawn: g.aiSpawn ? { ...g.aiSpawn } : undefined,
    xUsed: g.xUsed ? { ...g.xUsed } : {},
    oppPat: g.oppPat ? g.oppPat.map(op => ({
      layD: op.layD ? op.layD.slice() : [0, 0, 0],
      layTot: op.layTot || 0,
      layAtk: op.layAtk || 0,
      clsLaid: op.clsLaid || 0,
      clsRev: op.clsRev || 0,
      clsRevAtk: op.clsRevAtk || 0,
      clsRevDisrupt: op.clsRevDisrupt || 0,
      clsRevLate: op.clsRevLate || 0,
      voteFist: op.voteFist || 0,
      votePres: op.votePres || 0,
      voteN: op.voteN || 0,
    })) : null,
  };
  const dt = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
  RL_SEARCH.stats.clones++;
  RL_SEARCH.stats.cloneMs += dt;
  return s;
}

function _shuffleArr(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

function _withSimState(simG, fn) {
  const prevG = G;
  const prevUid = typeof UID !== 'undefined' ? UID : 0;
  G = simG;
  try {
    return fn();
  } finally {
    G = prevG;
    if (typeof UID !== 'undefined') UID = prevUid;
  }
}

function _ismBaseCardWeights(poolName) {
  const counts = {};
  const shop = typeof SHOP_POOL !== 'undefined' ? SHOP_POOL : [];
  const toks = typeof TOKEN_IDS !== 'undefined' ? TOKEN_IDS : [];
  const src = (poolName === 'auto' && typeof CARDS !== 'undefined')
    ? shop.filter(k => CARDS[k] && CARDS[k].status === 'auto')
    : shop;
  for (const id of src) counts[id] = (counts[id] || 0) + 1;
  for (const id of toks) counts[id] = (counts[id] || 0) + 1;
  const entries = Object.entries(counts).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  let total = 0;
  for (const [, w] of entries) total += w;
  return { entries, total };
}

function _ismSampleWeightedId(bw) {
  if (!bw.entries.length || bw.total <= 0) return (typeof STARTER !== 'undefined' && STARTER[0]) || 'voter';
  let r = Math.random() * bw.total;
  for (let i = 0; i < bw.entries.length; i++) {
    r -= bw.entries[i][1];
    if (r <= 0) return bw.entries[i][0];
  }
  return bw.entries[bw.entries.length - 1][0];
}

function _ismMkDetCard(id, pi, detUid, played) {
  return {
    uid: detUid,
    id,
    owner: pi,
    atkMod: 0,
    votes: 0,
    silenced: false,
    activated: false,
    faceUp: false,
    fresh: false,
    keep: false,
    entX: 0,
    acts: 0,
    played: played || 0,
    vSpent: false,
    entGiven: false,
  };
}

/* ---------- information-set determinization (zero hidden-card peeking) ---------- */
function determinize(state, observerPlayerId) {
  const d = cloneSearchState(state);
  return _withSimState(d, () => {
    const obs = observerPlayerId;
    const seeAll = typeof seesHidden === 'function' && seesHidden(obs);
    const seen = c => (typeof canSee === 'function' && canSee(c, obs));
    const bw = _ismBaseCardWeights(d.pool || 'auto');

    // Observer's own unknown deck section (canonicalized before shuffle so hidden order can't leak).
    const me = d.players[obs];
    if (me && me.deck.length > 1) {
      const meDeckUnk = [];
      const mePool = [];
      for (let i = 0; i < me.deck.length; i++) {
        const c = me.deck[i];
        const isTop = i === me.deck.length - 1;
        const revToObs = !!(c.rev && (c.rev.all || (c.rev.to || []).includes(obs)));
        const known = (seeAll && isTop) || revToObs || c.__publicTop != null || (c.__knownTop != null && (c.__knownTopBy == null || c.__knownTopBy === obs));
        if (!known) { meDeckUnk.push(i); mePool.push(c); }
      }
      if (mePool.length > 1) {
        mePool.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : a.uid - b.uid));
        _shuffleArr(mePool);
        for (let k = 0; k < meDeckUnk.length; k++) {
          const c = mePool[k];
          delete c.__publicTop; delete c.__knownTop; delete c.__knownTopBy;
          me.deck[meDeckUnk[k]] = c;
        }
      }
    }

    // Build starter baseline once
    const starterCounts = {};
    if (typeof STARTER !== 'undefined') for (const sid of STARTER) starterCounts[sid] = (starterCounts[sid] || 0) + 1;

    // For each opponent, rebuild unknown pool strictly from public ledger - public/visible zones (ZERO hidden reads!).
    for (let pi = 0; pi < d.players.length; pi++) {
      if (pi === obs) continue;
      const q = d.players[pi];
      const visCounts = {};
      const addVis = id => { visCounts[id] = (visCounts[id] || 0) + 1; };
      const handUnk = [];
      const clsUnk = [];
      const deckUnk = [];
      const distUnk = [];

      for (let i = 0; i < q.discard.length; i++) addVis(q.discard[i].id);
      for (let i = 0; i < q.purged.length; i++) addVis(q.purged[i].id);
      for (let i = 0; i < q.hand.length; i++) {
        const c = q.hand[i];
        if (seen(c)) addVis(c.id);
        else handUnk.push(i);
      }
      for (let i = 0; i < q.classified.length; i++) {
        const c = q.classified[i];
        if (seeAll || seen(c)) addVis(c.id);
        else clsUnk.push(i);
      }
      for (let i = 0; i < q.deck.length; i++) {
        const c = q.deck[i];
        const isTop = i === q.deck.length - 1;
        if ((seeAll && isTop) || seen(c) || c.__publicTop != null || (c.__knownTop != null && c.__knownTopBy === obs)) addVis(c.id);
        else deckUnk.push(i);
      }
      for (let di = 0; di < d.districts.length; di++) {
        const cs = d.districts[di].cards;
        for (let i = 0; i < cs.length; i++) {
          const c = cs[i];
          if ((c.retTo ?? c.owner) !== pi) continue;
          if (c.faceUp || seen(c)) addVis(c.id);
          else distUnk.push([di, i, c.played || d.round]);
        }
      }

      const totalHidden = handUnk.length + clsUnk.length + deckUnk.length + distUnk.length;
      if (totalHidden > 0) {
        const ledger = (state.__pubLedger && state.__pubLedger[pi]) ? { ...state.__pubLedger[pi] } : { ...starterCounts };
        for (const [id, vc] of Object.entries(visCounts)) {
          if (vc > (ledger[id] || 0)) ledger[id] = vc;
        }
        const unknownIds = [];
        for (const id of Object.keys(ledger).sort()) {
          const rem = Math.max(0, (ledger[id] || 0) - (visCounts[id] || 0));
          for (let r = 0; r < rem; r++) unknownIds.push(id);
        }
        _shuffleArr(unknownIds);
        const dealtIds = unknownIds.length >= totalHidden
          ? unknownIds.slice(0, totalHidden)
          : unknownIds.concat(Array.from({ length: totalHidden - unknownIds.length }, () => _ismSampleWeightedId(bw)));

        let detUid = -100000 - pi * 10000;
        let k = 0;
        for (const i of handUnk) q.hand[i] = _ismMkDetCard(dealtIds[k++], pi, detUid--, 0);
        for (const i of clsUnk) { // how long a face-down Classified card has been held is public: keep it on the stand-in
          const was = q.classified[i], c = _ismMkDetCard(dealtIds[k++], pi, detUid--, 0);
          if (was.__clsAt != null) { c.__clsAt = was.__clsAt; c.__clsZ = 0; }
          q.classified[i] = c;
        }
        for (const i of deckUnk) q.deck[i] = _ismMkDetCard(dealtIds[k++], pi, detUid--, 0);
        for (const [di, i, pl] of distUnk) { // the slot keeps its controller and who gets it back
          const was = d.districts[di].cards[i], c = _ismMkDetCard(dealtIds[k++], was.owner, detUid--, pl);
          if (was.retTo != null) c.retTo = was.retTo;
          d.districts[di].cards[i] = c;
        }
      }
    }

    _shuffleArr(d.shopDeck);
    _shuffleArr(d.policyDeck);
    return d;
  });
}

/* ---------- fast synchronous forward simulation for rollouts ---------- */
function _simPickFastLay(p) {
  let clsDone = p.classified.some(c => c.__clsR === G.round) || p.classified.length >= 2 || !!(G.campaign && !G.campaign.features.classified);
  const ds = G.districts.length;
  const mineP = new Array(ds), oppP = new Array(ds), ctl = new Array(ds);
  for (let d = 0; d < ds; d++) {
    mineP[d] = power(d, p.idx);
    oppP[d] = oppPow(d, p.idx);
    ctl[d] = controller(d);
  }
  // Check whether holding weak cards for +$1 unlocks a high-value shop buy.
  let bestShopNow = 0, bestShopMore = 0;
  for (let i = 0; i < G.shop.length; i++) {
    const cd = C(G.shop[i]);
    if (!cd) continue;
    const nv = ((cd.rule && cd.rule.votes) || 0) * 1.5 + (typeof cd.atk === 'number' ? cd.atk : 0) * 0.7;
    if (cd.cost <= p.money) bestShopNow = Math.max(bestShopNow, nv);
    if (cd.cost <= p.money + 2) bestShopMore = Math.max(bestShopMore, nv);
  }
  const holdNeed = bestShopMore - bestShopNow >= 1.2 ? 1 : 0;
  const hand = p.hand.slice().sort((a, b) => {
    const va = (def(a).atk || 0) * 0.8 + ((def(a).rule && def(a).rule.votes) || 0) * 1.4 + (def(a).pop || 0) * 0.25;
    const vb = (def(b).atk || 0) * 0.8 + ((def(b).rule && def(b).rule.votes) || 0) * 1.4 + (def(b).pop || 0) * 0.25;
    return vb - va;
  });
  for (const c of hand) {
    if (c.id === 'silence' && p.idx !== G.president && !clsDone && p.classified.length < 2) { // clsDone is true when Classified is off
      p.hand.splice(p.hand.indexOf(c), 1); c.__clsR = G.round; p.classified.push(c); clsDone = true; continue;
    }
    const cd = def(c), atk = isUnit(c) && typeof cd.atk === 'number' ? cd.atk : 0;
    const vts = (cd.rule && cd.rule.votes) || 0;
    if (c.id === 'dark-money' && !clsDone && p.classified.length < 2 && (!p.upHit || p.pop >= -1)) {
      p.hand.splice(p.hand.indexOf(c), 1); c.__clsR = G.round; p.classified.push(c); clsDone = true; continue;
    }
    if (holdNeed && p.hand.length <= 2 && atk <= 1 && vts === 0 && !cd.act) continue;
    let bestD = -1, bs = -1e9;
    for (let d = 0; d < ds; d++) {
      if (typeof canPlayHere === 'function' && !canPlayHere(p, d)) continue;
      const gap = oppP[d] - mineP[d], P = G.districts[d].policy || {};
      let sc = 0;
      if (atk > 0 && gap >= 0 && atk > gap && ctl[d] !== p.idx) sc += 3.5;
      else if (mineP[d] >= oppP[d]) sc += 1.4 + vts * 1.2;
      else sc += 0.4 + atk * 0.3;
      if (P.popControl) sc += ((cd.pop || 0) - (atk > 0 ? 1.0 : 0)) * 0.8;
      if (P.corpCash && (cd.factions || []).includes('Corporate')) sc += 0.7;
      if (P.foreignEntrench && (cd.factions || []).includes('Foreigner')) sc += 0.9;
      if (sc > bs) { bs = sc; bestD = d; }
    }
    if (bestD < 0) break;
    const hi = p.hand.indexOf(c);
    if (hi >= 0) p.hand.splice(hi, 1);
    c.played = G.round;
    G.districts[bestD].cards.push(c);
    mineP[bestD] += atk;
    if (mineP[bestD] > oppP[bestD]) ctl[bestD] = p.idx;
  }
}

function _simPolicyLayFinish(p) {
  _simPickFastLay(p);
}

function _simFastPresCommit(p, f) {
  if (!f || f <= 0) return 0;
  // Use fast Nash + exploitative presCommit with lighter 80-iter fictitious play when available.
  const ctlN = i => G.districts.filter((_, d) => controller(d) === i).length;
  let o = null, g = -1;
  for (const q of G.players) {
    if (q !== p && (G.fist[q.idx] || 0) > g) { o = q; g = G.fist[q.idx] || 0; }
  }
  if (!o) return 0;
  const mc = ctlN(p.idx), oc = ctlN(o.idx);
  const VW = typeof vpWin === 'function' ? vpWin() : 12;
  const pNeed = VW - p.vp, oNeed = VW - o.vp;
  const holdBest = (rem, cDist) => {
    const k = localMax(rem, cDist);
    return k + (rem - localTotal(k)) * 0.25;
  };
  const pay = (a, b) => {
    const winA = a > b || (a === b && p.pop > o.pop);
    const winB = b > a || (a === b && o.pop > p.pop);
    const hA = holdBest(f - a, mc), hB = holdBest(g - b, oc);
    const gA = (winA ? 2 : 0) + Math.floor(hA), gB = (winB ? 2 : 0) + Math.floor(hB);
    return ((winA ? 2 + (gA >= pNeed ? 4 : 0) : 0) + hA) - ((winB ? 2 + (gB >= oNeed ? 4 : 0) : 0) + hB);
  };
  const A = f + 1, B = g + 1;
  const ca = new Int32Array(A), cb = new Int32Array(B);
  let ia = f, ib = g;
  for (let t = 0; t < 64; t++) {
    ca[ia]++; cb[ib]++;
    let best = -1e9;
    for (let a = A - 1; a >= 0; a--) {
      let s2 = 0; for (let b = 0; b < B; b++) s2 += cb[b] * pay(a, b);
      if (s2 > best + 1e-9) { best = s2; ia = a; }
    }
    let worst = 1e9;
    for (let b = B - 1; b >= 0; b--) {
      let s2 = 0; for (let a = 0; a < A; a++) s2 += ca[a] * pay(a, b);
      if (s2 < worst - 1e-9) { worst = s2; ib = b; }
    }
  }
  let tot = 0; for (let a = 0; a < A; a++) tot += ca[a];
  let r = Math.random() * tot;
  for (let a = 0; a < A; a++) { r -= ca[a]; if (r < 0) return a; }
  return f;
}

function _simSyncPopSettle() {
  for (const p of G.players) {
    if (!p.popDirty) continue;
    p.popDirty = false;
    const net = (p.upop ?? p.pop) - (p.popStart ?? p.pop);
    if (net >= 3 && !p.upHit) {
      p.upHit = true;
      // Place bonus vote on best friendly face-up card (prefer entrenched).
      const cs = G.districts.flatMap(d => d.cards).filter(c => c.faceUp);
      const mine = cs.filter(c => c.owner === p.idx).sort((a, b) => (staysEntrenched(b) ? 1 : 0) - (staysEntrenched(a) ? 1 : 0));
      const t = mine[0] || cs[0];
      if (t) t.votes = (t.votes || 0) + 1;
    } else if (net <= -3 && !p.downHit) {
      p.downHit = true;
      const units = G.districts.flatMap(d => d.cards).filter(c => c.faceUp && isUnit(c));
      const mine = units.filter(c => c.owner === p.idx);
      const t = mine[0] || units[0];
      if (t) gainAtk(t, 1);
    }
  }
}

function _simRevealStep() {
  G.phase = 'Reveal';
  const sum = G.players.map(() => 0);
  for (let di = 0; di < G.districts.length; di++) {
    for (const c of G.districts[di].cards) {
      if (!c.faceUp) {
        c.faceUp = true;
        c.played = G.round;
        sum[c.owner] += def(c).pop || 0;
      }
    }
  }
  G.players.forEach((p, i) => addPop(p, sum[i]));
  _simSyncPopSettle();
}

function _simFastActivate() {
  G.phase = 'Activate';
  for (const D of G.districts) for (const k of D.corps) k.used = false;
  for (const p of order(G.president)) {
    // 1. Activate corporations.
    for (let di = 0; di < G.districts.length; di++) {
      const D = G.districts[di], y = polYield(D.policy);
      for (const k of D.corps) {
        if (k.owner !== p.idx || k.used || !y) continue;
        k.used = true;
        if (y.res === 'money') p.money += y.n;
        else if (y.res === 'pop') addPop(p, y.n);
        else if (y.res === 'votes') {
          const mine = D.cards.filter(c => c.owner === p.idx && c.faceUp);
          const allM = mine.length ? mine : G.districts.flatMap(x => x.cards).filter(c => c.owner === p.idx && c.faceUp);
          if (allM[0]) allM[0].votes = (allM[0].votes || 0) + y.n;
        } else if (y.res === 'atk') {
          const mine = D.cards.filter(c => c.owner === p.idx && c.faceUp && isUnit(c));
          const allM = mine.length ? mine : G.districts.flatMap(x => x.cards).filter(c => c.owner === p.idx && c.faceUp && isUnit(c));
          if (allM[0]) gainAtk(allM[0], y.n);
        }
      }
    }
    // 2. Fast synchronous evaluation of common card activations.
    for (let di = 0; di < G.districts.length; di++) {
      const D = G.districts[di];
      for (const c of D.cards.slice()) {
        if (c.owner !== p.idx || !c.faceUp || c.silenced || c.activated) continue;
        c.activated = true;
        const r = def(c).rule;
        if (!r || !r.abilities) continue;
        for (const ab of r.abilities) {
          if (ab.on !== 'activate') continue;
          if (ab.if === 'president' && p.idx !== G.president) continue;
          if (ab.if === 'controlHere' && controller(di) !== p.idx) continue;
          for (const st of (ab.do || [])) {
            if (!st || !st.a) continue;
            if (st.a === 'money' || (st.a === 'gain' && st.res === 'money')) {
              if (!st.who || st.who === 'me' || st.who === 'choose1v1') p.money += typeof st.n === 'number' ? st.n : 1;
            } else if ((st.a === 'pop' || (st.a === 'gain' && st.res === 'pop')) && st.who === 'me' && typeof st.n === 'number') {
              addPop(p, st.n);
            } else if ((st.a === 'draw' || (st.a === 'gain' && st.res === 'draw')) && (!st.who || st.who === 'me')) {
              drawCards(p, typeof st.n === 'number' ? st.n : 1);
            } else if (st.a === 'modify' && st.stat === 'votes' && st.remove) {
              const tv = D.cards.filter(t => t.owner !== p.idx && t.faceUp && votesOn(t) > 0);
              if (tv.length) { removeVotes(tv[0], st.n || 1); st.did = true; }
            } else if ((st.a === 'votes' || (st.a === 'modify' && st.stat === 'votes')) && st.on === 'self' && typeof st.n === 'number') {
              c.votes = (c.votes || 0) + st.n;
            } else if ((st.a === 'atk' || (st.a === 'modify' && st.stat === 'atk')) && st.on === 'self' && typeof st.n === 'number') {
              gainAtk(c, st.n);
            } else if (st.a === 'corp' && D.corps.length < corpCap(di)) {
              D.corps.push({ kind: 'corp', owner: p.idx, val: 1, used: false });
            } else if (st.a === 'playTop' || (st.a === 'play' && st.tgt && st.tgt.zones && st.tgt.zones.includes('top'))) {
              const tc = topCard(p);
              if (tc) {
                p.deck.pop(); delete tc.__publicTop; delete tc.__knownTop; delete tc.__knownTopBy; tc.faceUp = true; tc.played = G.round;
                D.cards.push(tc); addPop(p, def(tc).pop || 0);
              }
            } else if (st.a === 'gain' && st.res === 'vp') {
              if (!ab.if || cond(ab.if, { p, card: c, d: di })) {
                p.vp += st.n;
                if (p.vp >= vpWin()) { G.over = true; G.winner = p.idx; return; }
              }
            } else if (st.a === 'winGame') {
              if (cond(ab.if, { p, card: c, d: di })) { G.over = true; G.winner = p.idx; return; }
            } else if (st.a === 'manipulate') {
              const tc = topCard(p);
              if (tc && ((def(tc).rule && def(tc).rule.votes) || 0) === 0 && (def(tc).atk || 0) <= 1 && (tc.id === 'intern' || tc.id === 'hoa' || tc.id === 'ai')) {
                p.deck.pop(); delete tc.__publicTop; delete tc.__knownTop; delete tc.__knownTopBy; p.discard.push(tc);
              }
            } else if (st.a === 'kill' && st.tgt && st.tgt.owner !== 'me') {
              const oppC = G.districts.flatMap(x => x.cards).filter(t => t.owner !== p.idx && t.faceUp && isUnit(t) && (st.tgt.owner !== 'president' || t.owner === G.president));
              if (oppC.length) {
                oppC.sort((a, b) => (typeof denyValue === 'function' ? denyValue(b, p) - denyValue(a, p) : atkOf(b) - atkOf(a)));
                discardCard(oppC[0]);
              }
            }
          }
        }
      }
    }
    _simSyncPopSettle();
  }
}

function _simElectionStep(forcedCommits) {
  if (G.over) return true; // already won by a card (Prophecy)
  G.phase = 'Election';
  const P = G.players;
  const ctl = G.ctlTurn = G.districts.map((_, i) => controller(i));
  let over = null;
  for (const p of P) if (wouldOverthrow(p)) over = p;
  const fist = G.fist = P.map(p => {
    let v = 0;
    G.districts.forEach(d => {
      if (typeof votesStay === 'function' && votesStay(d.idx)) return;
      d.cards.forEach(c => { if (c.owner === p.idx && c.faceUp) v += votesOn(c); });
    });
    if (p.pop <= -10) v = 0;
    v += p.bank || 0;
    p.bank = 0;
    return v;
  });
  G.districts.forEach(d => {
    if (typeof votesStay === 'function' && votesStay(d.idx)) return;
    d.cards.forEach(c => { c.votes = 0; c.campVotes = 0; c.vSpent = true; });
  });
  let winner = null;
  if (over) {
    winner = over;
  } else {
    const tally = P.map(() => 0);
    for (const p of order(G.president)) {
      let amt = 0;
      if (forcedCommits && forcedCommits[p.idx] != null) {
        amt = Math.max(0, Math.min(fist[p.idx], forcedCommits[p.idx]));
      } else if (fist[p.idx] > 0) {
        amt = _simFastPresCommit(p, fist[p.idx]);
      }
      tally[p.idx] += amt;
      fist[p.idx] -= amt;
    }
    const max = Math.max(...tally);
    let top = P.filter(p => tally[p.idx] === max);
    if (top.length > 1) {
      const bp = Math.max(...top.map(p => p.pop));
      top = top.filter(p => p.pop === bp);
    }
    if (top.length === 1) winner = top[0];
  }
  if (winner) {
    G.president = winner.idx;
    winner.vp += 2;
  }
  for (const p of order(G.president)) {
    for (let di = 0, won = 0; di < G.districts.length; di++) {
      if (ctl[di] === p.idx && fist[p.idx] >= localCost(won)) {
        fist[p.idx] -= localCost(won++);
        p.vp += 1;
      }
    }
    if (fist[p.idx] > 0) {
      const ent = G.districts.flatMap(d => d.cards).filter(c => c.owner === p.idx && c.faceUp && staysEntrenched(c));
      if (ent.length) ent[0].votes = (ent[0].votes || 0) + fist[p.idx];
      fist[p.idx] = 0;
    }
  }
  G.fist = null;
  const VW = typeof vpWin === 'function' ? vpWin() : 12;
  const winners = P.filter(p => p.vp >= VW);
  if (winners.length) {
    winners.sort((a, b) => b.vp - a.vp || b.pop - a.pop);
    G.over = true;
    G.winner = winners[0].idx;
    return true;
  }
  return false;
}

function _simCleanupStep() {
  G.phase = 'Clean up';
  returnControl();
  if (typeof applyEntrenchGrants === 'function') applyEntrenchGrants();
  G.cleanDbl = liveDoublers();
  // (Post Birth Abortion) read while its source is still in play, as cleanUpPlay() does
  if (typeof skipDiscardMod === 'function') for (const p of G.players) if (skipDiscardMod(p)) p.skipDiscard = true;
  const cost = c => def(c).rule.entrenched === 'cost';
  const stay = new Set(allInPlay().filter(c => staysEntrenched(c)));
  for (const c of allInPlay()) if (!stay.has(c) && !(cost(c) && !c.silenced)) discardCard(c);
  // pay-to-stay (Book Worm): purge the least valuable card of the discard pile, if there is one
  for (const c of allInPlay()) {
    if (!cost(c) || c.silenced || stay.has(c)) continue;
    const p = G.players[c.owner];
    if (!p.discard.length) continue;
    const worth = k => (STARTER_IDS.includes(k.id) ? -100 : 0) + (+def(k).cost || 0);
    purge(p.discard.slice().sort((a, b) => worth(a) - worth(b))[0]);
    stay.add(c);
  }
  for (const D of G.districts) {
    for (const c of D.cards.slice()) {
      if (!stay.has(c) && !staysEntrenched(c)) discardCard(c);
      else {
        c.activated = false; c.acts = 0; c.usedAct = null; c.exclUsed = false; c.grantUsed = false;
        if (c.entX > 0) c.entX--;
      }
    }
  }
  for (const p of G.players) {
    const sk = p.skipDiscard || (typeof skipDiscardMod === 'function' && skipDiscardMod(p));
    if (!sk && p.hand.length) {
      p.money += p.hand.length;
      while (p.hand.length) discardCard(p.hand[p.hand.length - 1]);
    }
    p.skipDiscard = false;
    for (const z of [p.hand, p.classified, p.deck, p.discard, p.purged]) {
      for (const c of z) c.silenced = false;
    }
  }
  G.cleanDbl = null;
  for (const D of G.districts) {
    for (const c of D.cards) {
      c.silenced = false;
      if (c.extraFacTurn) c.extraFacTurn = [];
    }
  }
}

function _simBuyStep(skipPlayers) {
  G.phase = 'Buy';
  const seq = order((G.president + 1) % G.players.length);
  const passed = new Set(skipPlayers || []);
  let guard = 0;
  while (passed.size < seq.length && guard++ < 12) {
    const p = seq[(guard - 1) % seq.length];
    if (passed.has(p.idx)) continue;
    if (G.campaign && !campaignCanBuy(p)) { passed.add(p.idx); continue; }
    const net = (p.ai && p.ai.net) || (typeof RL !== 'undefined' ? RL.net : null);
    const wpaMap = (net && net.wpaPriors && net.wpaPriors.cards) || null;
    let pick = null, bestV = 0.6;
    for (let i = 0; i < G.shop.length; i++) {
      const id = G.shop[i], cd = C(id);
      if (!cd || (G.campaign ? campaignPrice(id, i) : cd.cost) > p.money) continue;
      const vts = (cd.rule && cd.rule.votes) || 0, atk = typeof cd.atk === 'number' ? cd.atk : 0;
      const wp = wpaMap && wpaMap[id] != null ? wpaMap[id] : 0;
      const sc = vts * 1.4 + atk * 0.65 + (cd.pop || 0) * 0.12 - cd.cost * 0.35 + (cd.act ? 0.5 : 0) + (cd.rule && cd.rule.entrenched ? 0.8 : 0) + wp * 2.5;
      if (sc > bestV) { bestV = sc; pick = i; }
    }
    if (pick == null) { passed.add(p.idx); continue; }
    const price = G.campaign ? campaignPrice(G.shop[pick], pick) : C(G.shop[pick]).cost;
    const id = G.campaign ? campaignTake(pick) : G.shop.splice(pick, 1)[0];
    p.money -= price;
    const c = mk(id, p.idx);
    const z = buyDest(c);
    if (z === 'discard') p.discard.push(c);
    else { c.__publicTop = G.round; p.deck.push(c); }
  }
  refillShop();
}

function _simFinishCurrentRound(fromPhase, ctx) {
  if (fromPhase === 'lay') {
    const seq = order(G.president);
    const startIdx = Math.max(0, seq.findIndex(q => q.idx === ctx.actorIdx)) + 1;
    for (let i = startIdx; i < seq.length; i++) _simPolicyLayFinish(seq[i]);
    _simRevealStep();
    _simFastActivate();
    if (_simElectionStep(null)) return;
    _simCleanupStep();
    _simBuyStep(null);
  } else if (fromPhase === 'vote') {
    if (_simElectionStep(ctx.forcedCommits)) return;
    _simCleanupStep();
    _simBuyStep(null);
  } else if (fromPhase === 'buy') {
    _simBuyStep(ctx.skipBuyPlayers || null);
  }
}

function _simPlayFullRound() {
  if (G.over || G.round >= 40) { if (!G.over && G.round >= 40) { G.over = true; G.winner = null; } return; }
  G.round++;
  G.phase = 'Upkeep';
  G.presPolicy = false;
  for (const p of G.players) {
    drawCards(p, 5);
    p.net = 0; p.upHit = false; p.downHit = false; p.popDirty = false;
    p.vpStart = p.vp; p.popStart = p.pop; p.upop = p.pop;
  }
  G.phase = 'Lay';
  for (const p of order(G.president)) _simPolicyLayFinish(p);
  _simRevealStep();
  _simFastActivate();
  if (_simElectionStep(null)) return;
  _simCleanupStep();
  _simBuyStep(null);
}

function _evalSimState(observerIdx, net) {
  if (G.over) {
    if (G.winner === observerIdx) return 1.0;
    if (G.winner == null) return 0.5;
    return 0.0;
  }
  const me = G.players[observerIdx];
  let bestOpp = G.players[0] === me ? G.players[1] : G.players[0];
  for (const q of G.players) if (q !== me && q.vp > (bestOpp ? bestOpp.vp : -1e9)) bestOpp = q;
  let myCtl = 0, oppCtl = 0;
  for (let d = 0; d < G.districts.length; d++) {
    const c = controller(d);
    if (c === observerIdx) myCtl++;
    else if (c != null) oppCtl++;
  }
  const h = 0.5 + 0.5 * Math.tanh(0.35 * ((me.vp - (bestOpp ? bestOpp.vp : 0)) + 0.35 * (myCtl - oppCtl) + 0.1 * (me.money - (bestOpp ? bestOpp.money : 0))));
  if (net && net.V1 && typeof rlState === 'function' && typeof rlWP === 'function') {
    const wp = rlWP(net, rlState(me));
    return 0.78 * wp + 0.22 * h;
  }
  return h;
}

/* ---------- action keys & priors ---------- */
function _optActionKey(type, op) {
  if (!op) return 'none';
  if (op.a && op.a[31] === 1) return 'none';
  if (type === 'lay') {
    if (op.a && op.a[32] === 1) return 'cls:' + op.id;
    return 'lay:' + op.id + ':' + (op.d != null ? op.d : -1);
  }
  if (type === 'buy') return 'buy:' + op.id;
  if (type === 'vote') return 'vote:' + op.amt;
  return (op.id || 'act') + ':' + (op.d != null ? op.d : -1);
}

function _computePriors(type, p, opts, net, gene) {
  const n = opts.length;
  const priors = new Array(n).fill(1 / n);
  const logits = new Array(n).fill(0);
  if (!RL_SEARCH.useNetPriors || !net || typeof rlState !== 'function' || typeof rlLogits !== 'function') {
    priors._logits = logits;
    return priors;
  }
  const s = rlState(p);
  const z = rlLogits(net, s, opts);
  if (gene && typeof _rlGeneAdjust === 'function') _rlGeneAdjust(p, type, opts, z, gene, s, net);
  let mn = z[0], mx = z[0], meanZ = z[0];
  for (let i = 1; i < n; i++) { if (z[i] < mn) mn = z[i]; if (z[i] > mx) mx = z[i]; meanZ += z[i]; }
  meanZ /= n;
  if (type === 'vote' && mx - mn < 1e-4 && typeof presCommit === 'function') {
    const f = opts[n - 1] && opts[n - 1].amt != null ? opts[n - 1].amt : (G.fist && G.fist[p.idx]) || 0;
    const rec = f > 0 ? presCommit(p, f) : 0;
    let totP = 0;
    for (let i = 0; i < n; i++) {
      const amt = opts[i].amt != null ? opts[i].amt : 0;
      const lv = -Math.abs(amt - (rec != null ? rec : f)) * 0.45;
      logits[i] = lv;
      priors[i] = Math.exp(lv);
      totP += priors[i];
    }
    if (totP > 0) for (let i = 0; i < n; i++) priors[i] /= totP;
    priors._logits = logits;
    return priors;
  }
  let tot = 0;
  for (let i = 0; i < n; i++) {
    logits[i] = z[i] - meanZ;
    priors[i] = Math.exp(z[i] - mx);
    tot += priors[i];
  }
  if (tot > 0) for (let i = 0; i < n; i++) priors[i] /= tot;
  priors._logits = logits;
  return priors;
}

function _applyRootAction(type, p, op) {
  if (type === 'lay') {
    if (op.a && op.a[31] === 1) return { actorIdx: p.idx, doneLay: true };
    const c = (op.c && p.hand.find(x => x.uid === op.c.uid)) || p.hand.find(x => x.id === op.id);
    if (!c) return { actorIdx: p.idx };
    p.hand.splice(p.hand.indexOf(c), 1);
    if (op.a && op.a[32] === 1) {
      c.__clsR = G.round;
      p.classified.push(c);
    } else if (op.d != null && op.d >= 0) {
      c.played = G.round;
      G.districts[op.d].cards.push(c);
    }
    return { actorIdx: p.idx };
  }
  if (type === 'buy') {
    if (op.a && op.a[31] === 1) {
      return { skipBuyPlayers: [p.idx] };
    }
    const shelf = op.slot ? (G.districts[op.slot.d] && G.districts[op.slot.d].slot) || [] : G.shop; // District-held card
    const si = shelf.indexOf(op.id);
    const price = G.campaign && shelf === G.shop ? campaignPrice(op.id, si) : C(op.id).cost;
    if (si >= 0 && price <= p.money) {
      if (G.campaign && shelf === G.shop) campaignTake(si); else shelf.splice(si, 1);
      p.money -= price;
      const c = mk(op.id, p.idx);
      const z = buyDest(c);
      if (z === 'discard') p.discard.push(c);
      else { c.__publicTop = G.round; p.deck.push(c); }
    }
    return { skipBuyPlayers: [] };
  }
  if (type === 'vote') {
    const fc = {};
    fc[p.idx] = op.amt;
    return { forcedCommits: fc };
  }
  return { actorIdx: p.idx };
}

function _ismNetLayFinish(p, net) {
  if (!net || typeof rlState !== 'function' || typeof rlLogits !== 'function' || typeof rlOpt !== 'function') {
    return _simPolicyLayFinish(p);
  }
  for (let guard = 0; guard < 12 && p.hand.length; guard++) {
    const s = rlState(p);
    const opts = [], acts = [];
    const clsOk = !p.classified.some(c => c.__clsR === G.round) && p.classified.length < 2 && !(G.campaign && !G.campaign.features.classified);
    for (const c of p.hand) {
      const add = isUnit(c) ? (+def(c).atk || 0) : 0;
      for (let d = 0; d < G.districts.length; d++) {
        if (canPlayHere(p, d)) { opts.push(rlOpt('lay', p, { id: c.id, c, d, add })); acts.push([c, d]); }
      }
      if (clsOk) { opts.push(rlOpt('lay', p, { id: c.id, c, cls: 1 })); acts.push([c, 'classified']); }
    }
    opts.push(rlOpt('lay', p, { none: 1 })); acts.push(null);
    const z = rlLogits(net, s, opts);
    let best = 0;
    for (let i = 1; i < z.length; i++) if (z[i] > z[best]) best = i;
    const act = acts[best];
    if (!act) break;
    const [c, dest] = act;
    const hi = p.hand.indexOf(c);
    if (hi < 0) break;
    p.hand.splice(hi, 1);
    if (dest === 'classified') { c.__clsR = G.round; p.classified.push(c); }
    else { c.played = G.round; G.districts[dest].cards.push(c); }
  }
}

function _evalCandidateSim(detBase, obsIdx, phase, op, net, rolloutDepth, searchDepth) {
  const simG = cloneSearchState(detBase);
  return _withSimState(simG, () => {
    const sp = simG.players[obsIdx];
    const ctx = _applyRootAction(phase, sp, op);
    if (phase === 'lay' && !ctx.doneLay) _simPolicyLayFinish(sp);
    if (searchDepth >= 2 && phase === 'lay' && net) {
      const seq = order(simG.president);
      const startIdx = Math.max(0, seq.findIndex(q => q.idx === ctx.actorIdx)) + 1;
      for (let i = startIdx; i < seq.length; i++) _ismNetLayFinish(seq[i], net);
      _simRevealStep();
      _simFastActivate();
      if (!_simElectionStep(null)) { _simCleanupStep(); _simBuyStep(null); }
    } else {
      _simFinishCurrentRound(phase, ctx);
    }
    for (let r = 0; r < rolloutDepth && !simG.over; r++) _simPlayFullRound();
    return _evalSimState(obsIdx, net);
  });
}

function _ismRecordSearchStats(phase, elapsed, sims, simTarget, wallCapMs, wallCapHit) {
  RL_SEARCH.stats.calls++;
  RL_SEARCH.stats.sims += sims;
  RL_SEARCH.stats.totalMs += elapsed;
  if (wallCapHit) RL_SEARCH.stats.wallCapHits++;
  const bp = RL_SEARCH.stats.byPhase[phase] || (RL_SEARCH.stats.byPhase[phase] = { calls: 0, sims: 0, ms: 0, wallCapHits: 0 });
  bp.calls++; bp.sims += sims; bp.ms += elapsed;
  if (wallCapHit) {
    bp.wallCapHits++;
    if (bp.wallCapHits <= 5) console.warn(`[ismcts] wallCap hit phase=${phase} sims=${sims}/${simTarget} elapsed=${elapsed.toFixed(1)}ms cap=${wallCapMs.toFixed(1)}ms`);
  }
}

/* ---------- Gumbel AlphaZero Root Search (Danihelka et al., ICLR 2022) ---------- */
function _runGumbelISMCTS(phase, p, opts, priors, net) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const pb = RL_SEARCH.phaseBudgets;
  const psb = RL_SEARCH.phaseSimBudgets;
  const simTarget = (psb && psb[phase] > 0) ? psb[phase] : (RL_SEARCH.simBudget > 0 ? RL_SEARCH.simBudget : 0);
  const budget = (pb && pb[phase] > 0) ? pb[phase] : (RL_SEARCH.timeBudgetMs || 250);
  const pwc = RL_SEARCH.phaseWallCaps;
  const wMult = RL_SEARCH.wallCapMult || 3.0;
  const wallCapMs = simTarget > 0 ? ((pwc && pwc[phase] > 0) ? pwc[phase] : Math.max(600, simTarget * wMult * 2.5)) : budget;
  let wallCapHit = false;

  const n = opts.length;
  const nDet = Math.max(1, RL_SEARCH.numDeterminizations || 8);
  const depth = Math.max(0, RL_SEARCH.maxRolloutDepth ?? 2);
  const rolloutDepth = phase === 'buy' ? Math.max(1, depth) : depth;
  const searchDepth = Math.max(1, RL_SEARCH.searchDepth || 1);
  const cVisit = RL_SEARCH.cVisit != null ? RL_SEARCH.cVisit : 50;
  const cScale = RL_SEARCH.cScale != null ? RL_SEARCH.cScale : 0.1;

  const fpu = (net && net.V1 && typeof rlState === 'function' && typeof rlWP === 'function') ? rlWP(net, rlState(p)) : 0.5;
  const rawPriors = priors || new Array(n).fill(1 / n);
  const logits = (priors && priors._logits) ? priors._logits : rawPriors.map(pr => Math.log(Math.max(1e-8, pr)));

  const rngFn = (typeof _rlAgentRng === 'function' && G && G.sim) ? (() => _rlAgentRng(p.idx)) : Math.random;
  const gumbel = new Float64Array(n);
  if (RL_SEARCH.useGumbelNoise) {
    for (let i = 0; i < n; i++) {
      const u = Math.max(1e-7, Math.min(1 - 1e-7, rngFn()));
      gumbel[i] = -Math.log(-Math.log(u));
    }
  }

  let totalSimCap = simTarget > 0 ? simTarget : Math.max(32, Math.min(512, (RL_SEARCH.itersPerDet || 32) * nDet));
  const adp = RL_SEARCH.adaptive;
  if (adp && simTarget > 0 && adp.p_hi > 0) {
    let mp = 0; for (let i = 0; i < n; i++) if (rawPriors[i] > mp) mp = rawPriors[i];
    if (mp >= adp.p_hi) totalSimCap = Math.max(Math.min(n, 2), Math.ceil(simTarget * (adp.min_frac > 0 ? adp.min_frac : 0.25)));
  }
  const qgapStop = (adp && adp.qgap_stop > 0) ? adp.qgap_stop : 0;
  const qgapMinSims = qgapStop > 0 ? Math.ceil(totalSimCap * (adp.qgap_min_frac >= 0 ? adp.qgap_min_frac : 0.4)) : 0;
  const k = Math.min(RL_SEARCH.gumbelK || 16, n, totalSimCap);
  const orderTop = Array.from({ length: n }, (_, i) => i).sort((a, b) => (gumbel[b] + logits[b]) - (gumbel[a] + logits[a]));
  let cur = orderTop.slice(0, k);

  const visits = new Int32Array(n);
  const detVisits = new Int32Array(nDet * n);
  const detValSum = new Float64Array(nDet * n);
  const dets = new Array(nDet);
  const getDet = d => (dets[d] || (dets[d] = determinize(G, p.idx)));

  const qDetAvg = idx => {
    let s = 0, cntD = 0;
    for (let d = 0; d < nDet; d++) {
      const v = detVisits[d * n + idx];
      if (v > 0) { s += detValSum[d * n + idx] / v; cntD++; }
    }
    return cntD > 0 ? s / cntD : fpu;
  };

  let sims = 0;
  let stopEarly = false;
  const numPhases = Math.max(1, Math.ceil(Math.log2(Math.max(2, cur.length))));
  let remPhases = numPhases;

  while (cur.length >= 1 && !stopEarly && sims < totalSimCap && remPhases > 0) {
    const remBudget = totalSimCap - sims;
    const mThis = cur.length === 1 ? remBudget : Math.max(1, Math.floor(remBudget / (remPhases * cur.length)));
    for (let roundIdx = 0; roundIdx < mThis && !stopEarly; roundIdx++) {
      for (let ci = 0; ci < cur.length; ci++) {
        if (sims >= totalSimCap) { stopEarly = true; break; }
        const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
        if (simTarget > 0) {
          if (now - t0 >= wallCapMs) { wallCapHit = true; stopEarly = true; break; }
        } else if (now - t0 >= budget) {
          stopEarly = true; break;
        }
        const idx = cur[ci];
        const d = visits[idx] % nDet;
        const val = _evalCandidateSim(getDet(d), p.idx, phase, opts[idx], net, rolloutDepth, searchDepth);
        visits[idx]++;
        detVisits[d * n + idx]++;
        detValSum[d * n + idx] += val;
        sims++;
      }
    }
    if (cur.length <= 1 || remPhases <= 1 || stopEarly) break;
    if (qgapStop > 0 && sims >= qgapMinSims) {
      let q1 = -1e18, q2 = -1e18;
      for (let ci = 0; ci < cur.length; ci++) {
        const q = qDetAvg(cur[ci]);
        if (q > q1) { q2 = q1; q1 = q; } else if (q > q2) q2 = q;
      }
      if (q1 - q2 >= qgapStop) break;
    }
    let maxN = 1;
    for (let i = 0; i < n; i++) if (visits[i] > maxN) maxN = visits[i];
    cur.sort((a, b) => {
      const sa = gumbel[a] + logits[a] + (cVisit + maxN) * cScale * qDetAvg(a);
      const sb = gumbel[b] + logits[b] + (cVisit + maxN) * cScale * qDetAvg(b);
      return sb - sa;
    });
    cur = cur.slice(0, Math.max(1, Math.floor(cur.length / 2)));
    remPhases--;
  }

  let sumN = 0, sumP = 0, sumPq = 0, maxN = 1;
  for (let i = 0; i < n; i++) {
    if (visits[i] > 0) {
      sumN += visits[i];
      if (visits[i] > maxN) maxN = visits[i];
      const q = qDetAvg(i);
      sumP += rawPriors[i];
      sumPq += rawPriors[i] * q;
    }
  }
  const vMix = (sumN > 0 && sumP > 0) ? (fpu + (sumN / sumP) * sumPq) / (1 + sumN) : fpu;
  const completedQ = new Float64Array(n);
  for (let i = 0; i < n; i++) completedQ[i] = visits[i] > 0 ? qDetAvg(i) : vMix;

  const sigma = q => (cVisit + maxN) * cScale * q;
  const piLogits = new Float64Array(n);
  let maxPiL = -1e18;
  for (let i = 0; i < n; i++) {
    const v = logits[i] + sigma(completedQ[i]);
    piLogits[i] = v;
    if (v > maxPiL) maxPiL = v;
  }
  const piPrime = new Array(n);
  let piSum = 0;
  for (let i = 0; i < n; i++) { piPrime[i] = Math.exp(piLogits[i] - maxPiL); piSum += piPrime[i]; }
  if (piSum > 0) for (let i = 0; i < n; i++) piPrime[i] /= piSum;

  // Surviving action with highest g + logit + sigma(q_hat)
  let greedyIdx = cur[0] ?? 0, bestGScore = -1e18;
  for (const idx of cur) {
    const sc = gumbel[idx] + logits[idx] + sigma(completedQ[idx]);
    if (sc > bestGScore) { bestGScore = sc; greedyIdx = idx; }
  }

  let bestIdx = greedyIdx;
  const sTemp = RL_SEARCH.sampleTemp || 0;
  if (sTemp > 0 && piSum > 0) {
    const wts = new Float64Array(n);
    let wSum = 0;
    for (let i = 0; i < n; i++) {
      const w = piPrime[i] > 0 ? Math.pow(piPrime[i], 1 / sTemp) : 0;
      wts[i] = w; wSum += w;
    }
    if (wSum > 0) {
      let u = rngFn() * wSum;
      bestIdx = n - 1;
      for (let i = 0; i < n; i++) { u -= wts[i]; if (u <= 0) { bestIdx = i; break; } }
    }
  }

  const detQs = [];
  for (let d = 0; d < nDet; d++) {
    const cnt = detVisits[d * n + bestIdx];
    if (cnt > 0) detQs.push(detValSum[d * n + bestIdx] / cnt);
  }
  let qStd = 0;
  if (detQs.length >= 2) {
    let mq = 0; for (let i = 0; i < detQs.length; i++) mq += detQs[i];
    mq /= detQs.length;
    let sqv = 0; for (let i = 0; i < detQs.length; i++) { const dv = detQs[i] - mq; sqv += dv * dv; }
    qStd = Math.sqrt(sqv / detQs.length);
  }
  const sortedQ = Array.from(completedQ).sort((a, b) => b - a);
  const qGap = sortedQ.length >= 2 ? Math.max(0, sortedQ[0] - sortedQ[1]) : 0;

  RL_SEARCH.lastQ = completedQ[bestIdx];
  RL_SEARCH.lastQStd = qStd;
  RL_SEARCH.lastQGap = qGap;
  RL_SEARCH.lastPi = piPrime;
  RL_SEARCH.lastSims = sims;
  RL_SEARCH.lastVisits = piPrime;

  const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
  _ismRecordSearchStats(phase, elapsed, sims, simTarget, wallCapMs, wallCapHit);
  return bestIdx;
}

/* ---------- Legacy PUCT ISMCTS (retained for Golden baseline comparison) ---------- */
function _runPuctISMCTS(phase, p, opts, priors, net) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const pb = RL_SEARCH.phaseBudgets;
  const psb = RL_SEARCH.phaseSimBudgets;
  const simTarget = (psb && psb[phase] > 0) ? psb[phase] : (RL_SEARCH.simBudget > 0 ? RL_SEARCH.simBudget : 0);
  const budget = (pb && pb[phase] > 0) ? pb[phase] : (RL_SEARCH.timeBudgetMs || 250);
  const pwc = RL_SEARCH.phaseWallCaps;
  const wMult = RL_SEARCH.wallCapMult || 3.0;
  const wallCapMs = simTarget > 0 ? ((pwc && pwc[phase] > 0) ? pwc[phase] : Math.max(600, simTarget * wMult * 2.5)) : budget;
  let wallCapHit = false;
  const nDet = Math.max(1, RL_SEARCH.numDeterminizations || 8);
  const perDet = Math.max(1, RL_SEARCH.itersPerDet || 24);
  const cPuct = RL_SEARCH.cPuct || 1.4;
  const depth = Math.max(0, RL_SEARCH.maxRolloutDepth ?? 2);
  const rolloutDepth = phase === 'buy' ? Math.max(1, depth) : depth;
  const searchDepth = Math.max(1, RL_SEARCH.searchDepth || 1);
  const usePriors = !!(RL_SEARCH.useNetPriors && priors);

  const n = opts.length;
  const fpu = (net && net.V1 && typeof rlState === 'function' && typeof rlWP === 'function') ? rlWP(net, rlState(p)) : 0.5;
  const stats = opts.map((op, i) => ({
    idx: i,
    key: _optActionKey(phase, op),
    visits: 0,
    totalVal: 0,
    avail: 0,
    prior: priors ? priors[i] : 1 / n,
  }));
  const detVisits = new Int32Array(nDet * n);
  const detValSum = new Float64Array(nDet * n);
  let sims = 0;

  for (let d = 0; d < nDet; d++) {
    if (simTarget > 0) {
      if (sims >= simTarget) break;
      const nowW = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (nowW - t0 >= wallCapMs) { wallCapHit = true; break; }
    } else {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (now - t0 >= budget) break;
    }
    const detBase = determinize(G, p.idx);
    const maxIts = simTarget > 0 ? Math.max(0, Math.floor(((d + 1) * simTarget) / nDet) - sims) : perDet;

    for (let it = 0; it < maxIts; it++) {
      if (simTarget > 0) {
        if (sims >= simTarget) break;
        if ((it & 7) === 7) {
          const tW = typeof performance !== 'undefined' ? performance.now() : Date.now();
          if (tW - t0 >= wallCapMs) { wallCapHit = true; break; }
        }
      } else if ((it & 3) === 0) {
        const tCur = typeof performance !== 'undefined' ? performance.now() : Date.now();
        if (tCur - t0 >= budget) break;
      }

      let best = stats[0], bestScore = -1e18;
      for (let i = 0; i < n; i++) {
        const st = stats[i];
        st.avail++;
        if (usePriors) {
          const q = st.visits > 0 ? st.totalVal / st.visits : fpu;
          const u = cPuct * st.prior * Math.sqrt(Math.max(1, st.avail)) / (1 + st.visits);
          const sc = q + u;
          if (sc > bestScore) { bestScore = sc; best = st; }
        } else if (st.visits === 0) {
          const score = 1e6 + Math.random() * 0.01;
          if (score > bestScore) { bestScore = score; best = st; }
        } else {
          const q = st.totalVal / st.visits;
          const u = cPuct * Math.sqrt(Math.log(Math.max(2, st.avail)) / st.visits);
          const sc = q + u;
          if (sc > bestScore) { bestScore = sc; best = st; }
        }
      }

      const val = _evalCandidateSim(detBase, p.idx, phase, opts[best.idx], net, rolloutDepth, searchDepth);
      best.visits++;
      best.totalVal += val;
      detVisits[d * n + best.idx]++;
      detValSum[d * n + best.idx] += val;
      sims++;
    }
  }

  let bestIdx = 0, bestScoreOut = -1e9, bestQOut = fpu;
  const sTemp = RL_SEARCH.sampleTemp || 0;
  let sampledFromVisits = false;
  if (sTemp > 0) {
    const wts = new Array(n);
    let wSum = 0;
    for (let i = 0; i < n; i++) {
      const v = stats[i].visits;
      const w = v > 0 ? Math.pow(v, 1 / sTemp) : 0;
      wts[i] = w; wSum += w;
    }
    if (wSum > 0) {
      const rngFn = (typeof _rlAgentRng === 'function' && G && G.sim) ? (() => _rlAgentRng(p.idx)) : Math.random;
      let u = rngFn() * wSum;
      bestIdx = n - 1;
      for (let i = 0; i < n; i++) { u -= wts[i]; if (u <= 0) { bestIdx = i; break; } }
      bestQOut = stats[bestIdx].visits ? stats[bestIdx].totalVal / stats[bestIdx].visits : fpu;
      sampledFromVisits = true;
    }
  }
  if (!sampledFromVisits) {
    for (const st of stats) {
      const q = st.visits ? st.totalVal / st.visits : fpu;
      const sc = st.visits + (usePriors ? st.prior * 2.0 : 0) + q * 0.1;
      if (sc > bestScoreOut) {
        bestScoreOut = sc;
        bestIdx = st.idx;
        bestQOut = q;
      }
    }
  }
  const detQs = [];
  for (let d = 0; d < nDet; d++) {
    const cnt = detVisits[d * n + bestIdx];
    if (cnt > 0) detQs.push(detValSum[d * n + bestIdx] / cnt);
  }
  let qStd = 0;
  if (detQs.length >= 2) {
    let mq = 0; for (let i = 0; i < detQs.length; i++) mq += detQs[i];
    mq /= detQs.length;
    let sqv = 0; for (let i = 0; i < detQs.length; i++) { const dv = detQs[i] - mq; sqv += dv * dv; }
    qStd = Math.sqrt(sqv / detQs.length);
  }
  RL_SEARCH.lastQ = bestQOut;
  RL_SEARCH.lastQStd = qStd;
  RL_SEARCH.lastQGap = -1.0;
  RL_SEARCH.lastPi = null;
  RL_SEARCH.lastSims = sims;
  RL_SEARCH.lastVisits = stats.map(st => st.visits);

  const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
  _ismRecordSearchStats(phase, elapsed, sims, simTarget, wallCapMs, wallCapHit);
  return bestIdx;
}

function _runISMCTS(phase, p, opts, priors, net) {
  if (RL_SEARCH.algo === 'puct') return _runPuctISMCTS(phase, p, opts, priors, net);
  return _runGumbelISMCTS(phase, p, opts, priors, net);
}

/* ---------- public phase-gated entry points ---------- */
function _ismHumanGame() {
  return !!(RL_SEARCH.humanDefault && typeof G !== 'undefined' && G && !G.sim && G.players && G.players.some(q => !q.ai));
}

function ismctsShouldRun(p, type) {
  if (_ismInSearch || !RL_SEARCH.phases.includes(type)) return false;
  if (p && p.ai && p.ai.search === false) return false;
  if (p && p.ai && p.ai.search === true) return true;
  if (!(p && p.ai && p.ai.rl)) return false;
  if (RL_SEARCH.enabled) return !(p && p.ai && p.ai.rec);
  return _ismHumanGame();
}

function ismctsPick(type, p, opts, net, gene) {
  if (!ismctsShouldRun(p, type) || !opts || opts.length <= 1) {
    RL_SEARCH.stats.skipped++;
    return null;
  }
  _ismInSearch = true;
  try {
    const priors = _computePriors(type, p, opts, net, gene);
    return _runISMCTS(type, p, opts, priors, net);
  } finally {
    _ismInSearch = false;
  }
}

function ismctsPickVote(p, fistAmt, presRec) {
  if (!ismctsShouldRun(p, 'vote') || fistAmt < localCost()) {
    RL_SEARCH.stats.skipped++;
    return presRec;
  }
  // Build distinct strategic vote commit candidates around President / local elections / bank.
  const ctlN = G.districts.filter((_, d) => controller(d) === p.idx).length;
  const maxOppFist = Math.max(0, ...G.players.filter(q => q !== p).map(q => (G.fist && G.fist[q.idx]) || 0));
  const candSet = new Set([0, fistAmt, presRec != null ? presRec : fistAmt]);
  for (let k = 1; k <= localMax(fistAmt, ctlN); k++) candSet.add(fistAmt - localTotal(k));
  if (maxOppFist > 0 && maxOppFist <= fistAmt) {
    candSet.add(maxOppFist);
    if (maxOppFist + 1 <= fistAmt) candSet.add(maxOppFist + 1);
  }
  const cands = [...candSet].filter(a => a >= 0 && a <= fistAmt).sort((a, b) => a - b);
  if (cands.length <= 1) {
    RL_SEARCH.stats.skipped++;
    return cands[0] ?? presRec;
  }
  const opts = cands.map(amt => ({ amt, a: [] }));
  const priors = cands.map(amt => amt === presRec ? 0.55 : 0.45 / Math.max(1, cands.length - 1));
  const net = (p.ai && p.ai.net) || (typeof RL !== 'undefined' ? RL.net : null);
  _ismInSearch = true;
  try {
    const chosen = _runISMCTS('vote', p, opts, priors, net);
    return cands[chosen];
  } finally {
    _ismInSearch = false;
  }
}
