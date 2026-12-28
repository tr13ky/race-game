// TUTORIAL opponent: three scripted turns on the real engine, with a coach panel.
// Nothing in the engine is edited: while the tutorial runs, a few global functions are wrapped (both window.X and RACE.X)
// to block off-script actions and to drive a scripted bot. Every exit path reloads the page (the same way "New game" does),
// so no wrapper, overlay or in-memory setting survives into a normal game, and nothing is written to localStorage.
import './tutorial.css'

export const TUT_LEVEL = 'tutorial'
export const TUT_LABEL = 'TUTORIAL (Learn to play)'
const AGAIN_KEY = 'race.tutorial'
const g = name => (0, eval)(name)                    // global lexical lookups (let G, const POLICIES ...) from a module
const sleep = ms => new Promise(r => setTimeout(r, ms))

let R = null, T = null                               // T = the running tutorial (null in a normal game)

// ---------------- state helpers ----------------
const G = () => R.G
const me = () => G().players[0]
const bot = () => G().players[1]
const idle = () => !G().busy && !(G().stack && G().stack.length)
const myStep = mode => G().ui.mode === mode && G().ui.p === 0
const inDistrict = (id, d, owner = 0) => G().districts[d].cards.find(c => c.id === id && c.owner === owner)
const anywhere = (id, owner = 0) => G().districts.flatMap(d => d.cards).find(c => c.id === id && c.owner === owner) ||
  [...G().players[owner].hand, ...G().players[owner].classified].find(c => c.id === id)
const owned = id => [...me().deck, ...me().hand].some(c => c.id === id)
const modalOpen = () => !document.getElementById('modal').hidden
const decider = () => { const x = G(); return x.actor != null ? x.actor : x.ui && x.ui.p }
const botActing = () => decider() === 1

// ---------------- highlight locators (looked up every frame: HUD objects are rebuilt) ----------------
const table = () => window.__table
const box = (x, y, w, h) => ({ x, y, w, h })
const ofBounds = o => { if (!o || o.destroyed) return null; const b = o.getBounds(); return b.width ? box(b.x, b.y, b.width, b.height) : null }
const ofEl = el => { if (!el) return null; const r = el.getBoundingClientRect(); return r.width ? box(r.left, r.top, r.width, r.height) : null }
const dom = sel => ofEl(document.querySelector(sel))
const cardRect = c => c ? ofBounds(table().views.get('c' + c.uid)) : null
const myCard = id => cardRect(anywhere(id))
function lane(i) {                                  // my half of District i, between its strip and the back row
  const m = table().m, y = m.myFrontY - 6 * m.s, h = m.backY - m.myFrontY
  return box(m.laneL(i, y) + 8, y, m.laneR(i, y) - m.laneL(i, y) - 16, h)
}
function phaseBtn() { const m = table().m; return box(m.W - 276 * m.s, m.H - 68 * m.s, 270 * m.s, 62 * m.s) }
function popBar() { const b = table().hud.bar; return b ? box(b.x0 - 12, b.y - 24 * b.s, b.w + 24, 38 * b.s) : null }
function portrait(seat) { const p = table().hud.portPos[seat]; return box(p.x - p.r - 6, p.y - p.r - 6, 2 * p.r + 12, 2 * p.r + 16) }
function strip(i) {
  const m = table().m, y = m.stripY
  return box(m.laneL(i, y) + 4, y, m.laneR(i, y) - m.laneL(i, y) - 8, m.stripH)
}
function chips() { const m = table().m; return box(m.W / 2 + m.portR + 14 * m.s, m.portCY - 17 * m.s, 66 * m.s, 34 * m.s) }
function actPill(c) {
  const v = c && table().views.get('c' + c.uid), a = v && v.lay && v.lay.acts[0]
  if (!a) return null
  const p = v.toGlobal({ x: a.x, y: a.y }), q = v.toGlobal({ x: a.x + a.w, y: a.y + a.h })
  return box(p.x, p.y, q.x - p.x, q.y - p.y)
}
const corpBox = (d, k) => ofBounds(table().stripObjs?.[d]?.corps?.[k])
// The policy box of District i; on small screens the policy prompt covers it, so then point at the District itself.
function policyChip(i) {
  const c = ofBounds(table().stripObjs?.[i]?.policy) || strip(i), b = dom('#tbanner')
  return b && area(b, c) > 0 ? lane(i) : c
}
const shopCard = id => dom(`#shopGrid .card[data-id="${id}"]`)

// ---------------- coach texts ----------------
const icon = k => `<img class="tut-ic" src="icons/${k}.png" alt="">`
const word = (k, w) => `${icon(k)} <rt-x>${w}</rt-x>`      // first mention of a resource: symbol + word

// lay step helper: highlight the next card still to lay, then its District (or Classified slot)
function lay(turn, title, body, ids, dest) {
  const placed = id => dest === 'cls' ? me().classified.some(c => c.id === id) : !!inDistrict(id, dest)
  const left = () => ids.filter(id => !placed(id))
  const destRect = () => dest === 'cls' ? table().classRects[0] : lane(dest)
  return {
    turn, title, body,
    ready: () => G().round === turn && myStep('lay'),
    done: () => !left().length,
    target: () => {
      const sel = me().hand.find(c => c.uid === G().ui.sel)
      if (sel && left().includes(sel.id)) return [destRect()]
      return [myCard(left()[0])]
    },
    hint: () => { const sel = me().hand.find(c => c.uid === G().ui.sel); return sel && left().includes(sel.id) ? [] : [destRect()] },
    lay: { ids: left, dest },
  }
}
const doneLaying = (turn, body) => ({
  turn, title: 'Reveal', body, keys: true,
  ready: () => G().round === turn && myStep('lay'),
  done: () => G().phase !== 'Lay' || !myStep('lay'),
  target: () => [phaseBtn()],
  end: () => true,
})
// vote step: highlight "+" until the President box shows `pres`, then the local election tile, then Commit
function vote(turn, title, body, pres, loc) {
  const u = () => G().ui
  const planOk = () => loc == null ? !(u().plan || []).length : (u().plan || []).includes(loc)
  return {
    turn, title, body, keys: true,
    ready: () => G().round === turn && myStep('vote') && !!dom('#vote-panel'),
    done: () => !myStep('vote'),
    target: () => {
      if ((u().amt || 0) < pres) return [dom('#vote-panel [data-adj="1"]')]
      if ((u().amt || 0) > pres) return [dom('#vote-panel [data-adj="-1"]')]
      if (!planOk()) return [dom(`#vote-panel [data-loc="${loc}"]`)]
      return [phaseBtn()]
    },
    end: v => !!v && v.amt === pres && (loc == null ? !v.locs.length : v.locs.length === 1 && v.locs[0] === loc),
    click: el => {
      const adj = el.closest('[data-adj]'), tile = el.closest('[data-loc]')
      if (adj) return +adj.dataset.adj > 0 ? (u().amt || 0) < pres : (u().amt || 0) > pres
      if (tile) return +tile.dataset.loc === loc
      return true
    },
  }
}
const buy = (turn, id, title, body) => ({
  turn, title, body,
  ready: () => G().round === turn && myStep('buy') && !!shopCard(id),
  done: () => owned(id),
  target: () => [shopCard(id)],
  end: v => typeof v === 'number' && G().shop[v] === id,
  click: el => el.closest('.shopc')?.querySelector('.card')?.dataset.id === id,
})

function script() {
  return [
    { turn: 1, title: 'Welcome to RACE', body: 'The first player to reach 5 victory points (VP) wins. Your VP is the number on your portrait.', ready: () => myStep('lay'), target: () => [portrait(0)] },
    { turn: 1, title: 'Reading a card', body: `The blue circle is ${word('pop', 'popularity')}. The red circle is ${word('atk', 'Attack')}. The text says what the card does. Right-click a card to zoom in.`, ready: () => myStep('lay'), target: () => [myCard('voter')] },
    { turn: 1, title: 'The table', body: 'You play cards face down into three Districts. The star marks the President, and you start as President.', ready: () => myStep('lay'), target: () => [strip(0), strip(1), strip(2)] },
    lay(1, 'Play a card', `Click Voter, then click the Capital. You can also drag it there. Voter carries 1 ${icon('vote')} vote.`, ['voter'], 0),
    lay(1, 'Play another', 'Now put Protestor into the Capital too.', ['protestor'], 0),
    doneLaying(1, 'Click Done laying. Then both players reveal their cards at the same time.'),
    { turn: 1, title: 'Popularity', body: 'The numbers on your revealed cards raised your popularity from 0 to 2. It carries over between turns and runs from -10 to 10.', ready: () => myStep('activate') && idle(), target: () => [popBar()] },
    { turn: 1, title: 'A tie', body: `Your Voter has 1 ${word('atk', 'Attack')} and so does theirs. Nobody controls the Capital on a tie.`, ready: () => myStep('activate'), target: () => [strip(0)] },
    { turn: 1, title: 'A threat', body: 'Their HOA controls the Heartland. A player who controls all 3 Districts overthrows the election. Do not let them spread. More in turn 3.', ready: () => myStep('activate') && idle(), target: () => [strip(1), strip(0)] },
    { turn: 1, title: 'Activate', body: 'Stop them. Protestor can give itself +1 Attack. Click its Activate button.', ready: () => myStep('activate') && idle(),
      done: () => inDistrict('protestor', 0)?.atkMod > 0 && idle(), target: () => [actPill(inDistrict('protestor', 0))], act: 'protestor' },
    { turn: 1, title: 'You control it', body: `2 ${word('atk', 'Attack')} against 1: you control the Capital, and the threat is gone. A District you control has a local election, used in turn 2.`, ready: () => idle(), target: () => [strip(0)] },
    { turn: 1, title: 'Election time', body: `Your cards give you 2 ${icon('vote')} votes. Whoever puts more votes on President takes the job and gets 2 VP.`, ready: () => G().round === 1 && myStep('vote') && !!dom('#vote-panel'), target: () => [dom('#vote-panel')] },
    vote(1, 'Vote for yourself', 'Press + until the President box shows 2, then click Commit votes.', 2, null),
    { turn: 1, title: 'You won: +2 VP', body: 'As President you also draw a policy, a lasting rule for one District. Click the Capital to enact it there.', ready: () => G().target?.kind === 'district',
      done: () => G().districts[0].policy.id === 28 && !G().target, target: () => [policyChip(0)], district: 0 },
    { turn: 1, title: 'Money', body: `Each card left in your hand was discarded for 1 ${word('money', 'money')}. You had three, so you now have $3.`, ready: () => G().phase === 'Buy', target: () => [chips()] },
    buy(1, 'blonde', 'Buy a card', 'Click Blonde in the shop. She costs 1 money.'),
    buy(1, 'operative', 'Buy another', 'Now buy Operative for 2. Bought cards go on top of your deck, so you draw them next turn. Foreigner cards go to your discard pile.'),

    { turn: 2, title: 'Entrenched', body: 'You drew your new cards. Blonde is Entrenched: she stays in play at the end of a turn instead of being discarded.', ready: () => G().round === 2 && myStep('lay'), target: () => [myCard('blonde'), myCard('operative')] },
    lay(2, 'Classified', 'Click Operative, then a Classified slot. It stays secret, and you can reveal it later when a card ability is used.', ['operative'], 'cls'),
    lay(2, 'The Heartland', 'Put Blonde into the Heartland.', ['blonde'], 1),
    lay(2, 'Two more', 'Put Voter and Intern into the Heartland too.', ['voter', 'intern'], 1),
    doneLaying(2, 'Keep HOA in your hand. It will be worth $1 later. Click Done laying.'),
    { turn: 2, title: 'A popularity bonus', body: 'Your popularity rose by 5 this turn. A rise of 3 or more earns a vote. Click Blonde to give it to her.', ready: () => G().target?.kind === 'card',
      done: () => inDistrict('blonde', 1)?.votes > 0 && !G().target, target: () => [cardRect(inDistrict('blonde', 1))], card: 'blonde' },
    { turn: 2, title: 'The other way', body: `A fall of 3 in one turn earns +1 ${word('atk', 'Attack')} (<rt-x>Atk</rt-x> on the bar) instead. If you ever drop to -10, you cannot pick up votes that turn.`, ready: () => myStep('activate') && idle(), target: () => [popBar()] },
    { turn: 2, title: 'Another tie', body: `Both sides have 3 ${word('atk', 'Attack')} in the Heartland. You need to control it to win its local election. Watch: they are about to use a card ability.`, ready: () => myStep('activate') && idle(), target: () => [strip(1)] },
    { turn: 2, title: 'Reveal your secret', body: 'Their Protestor is about to gain +1 Attack. Click your Classified Operative, then the Heartland.', ready: () => !!G().resp,
      done: () => !!inDistrict('operative', 1), target: () => [G().resp?.armed != null ? lane(1) : myCard('operative')], resp: 1 },
    { turn: 2, title: 'A look ahead', body: 'You are President, so Operative lets you look at the top cards of your deck. Click Done to keep them.', ready: () => !!G().manip && !!dom('#manip-win .mp-done'),
      done: () => !G().manip, target: () => [dom('#manip-win .mp-done')], click: el => !!el.closest('.mp-done'), keys: true },
    { turn: 2, title: 'The Heartland is yours', body: `It is 6 ${word('atk', 'Attack')} against 4, so you control it. Revealing Operative lowered your popularity by 2.`, ready: () => !G().manip && !G().resp && idle() && inDistrict('protestor', 1, 1)?.atkMod > 0, target: () => [strip(1)] },
    vote(2, 'A local election', 'In a District you control, 1 vote wins the local election: +1 VP. Press + once to put 1 on President, click B, then Commit votes.', 1, 1),
    { turn: 2, title: '+1 VP', body: 'You won the local election, so you draw a policy. Click the Heartland to enact it there.', ready: () => G().target?.kind === 'district',
      done: () => G().districts[1].policy.id === 3 && !G().target, target: () => [policyChip(1)], district: 1 },
    { turn: 2, title: 'Your spare vote', body: 'Spare votes can only stay on Entrenched cards. The new policy made Intern Entrenched too. Choose Blonde.', ready: () => modalOpen() && G().phase === 'Election',
      done: () => !modalOpen() && inDistrict('blonde', 1)?.votes > 0, target: () => [ofEl(modalButton(/^Blonde/))], click: el => /^Blonde/.test(el.closest('button')?.textContent.trim() || '') },
    { turn: 2, title: 'End of the turn', body: 'They became President (+2 VP) and won the Coast local election (+1). It is 3 VP each. Entrenched cards stayed, and HOA became 1 money.', ready: () => G().round === 2 && G().phase === 'Buy', target: () => [portrait(1), portrait(0)] },
    buy(2, 'fast-food', 'Buy Fast Food', `Click Fast Food in the shop. It can create a ${word('corp', 'corporation')}, which you can use each turn.`),

    { turn: 3, title: 'The last turn', body: 'You both have 3 VP. Blonde is still in play with her vote. They are President, so they go first.', ready: () => G().round === 3 && G().phase === 'Lay', target: () => [cardRect(inDistrict('blonde', 1))] },
    lay(3, 'Fast Food', 'Put Fast Food into the Capital.', ['fast-food'], 0),
    lay(3, 'Go for the Capital', 'Put Protestor and Voter into the Capital too.', ['protestor', 'voter'], 0),
    lay(3, 'And the Coast', 'Put Rally into the Coast. Nobody else is there, so that is enough to control it.', ['rally'], 2),
    doneLaying(3, 'Click Done laying.'),
    { turn: 3, hold: true, title: 'They are about to win', body: `You each have 3 VP. They have 4 ${icon('vote')} votes to your 3. If it goes to a vote, they become President and reach 5 VP.`, ready: () => G().round === 3 && myStep('activate') && idle(), target: () => [portrait(1)] },
    { turn: 3, hold: true, title: 'Your way out', body: 'You can win without a vote. Control all 3 Districts and you overthrow the election. You hold the Heartland and the Coast, so take the Capital.', ready: () => myStep('activate') && idle(), target: () => [strip(1), strip(2), strip(0)] },
    { turn: 3, hold: true, title: 'Catch up', body: `The Capital is 1 ${word('atk', 'Attack')} against 2. Click Activate on Protestor for +1.`, ready: () => myStep('activate') && idle(),
      done: () => inDistrict('protestor', 0)?.atkMod > 0 && idle(), target: () => [actPill(inDistrict('protestor', 0))], act: 'protestor' },
    { turn: 3, hold: true, title: 'Start a corporation', body: `Now it is 2 ${word('atk', 'Attack')} each. Click Activate on Fast Food to create a corporation in the Capital.`, ready: () => myStep('activate') && idle(),
      done: () => G().districts[0].corps.length > 0 && idle(), target: () => [actPill(inDistrict('fast-food', 0))], act: 'fast-food' },
    { turn: 3, hold: true, title: 'Use the corporation', body: `A corporation gives what the District policy says. The Capital's red policy gives +1 ${icon('atk')}, once each turn. Click the corporation.`, ready: () => myStep('activate') && idle(),
      done: () => !!G().districts[0].corps[0]?.used, target: () => [corpBox(0, 0)], corp: true },
    { turn: 3, hold: true, title: 'Take the Capital', body: `Click your Voter in the Capital to give it +1 ${icon('atk')}.`, ready: () => G().target?.kind === 'card',
      done: () => !G().target && idle(), target: () => [cardRect(inDistrict('voter', 0))], hint: () => [cardRect(inDistrict('protestor', 0))], card: ['voter', 'protestor'], district0: true },
    { turn: 3, hold: true, title: 'You control all 3', body: 'The Capital, the Heartland and the Coast are yours. That is all 3 Districts, so you overthrow the election.', ready: () => myStep('activate') && idle(), target: () => [strip(0), strip(1), strip(2)] },
    { turn: 3, hold: true, title: "Their votes don't matter", body: `They have 4 ${icon('vote')} votes to your 3, but an overthrow skips the vote. You become President, gain 2 VP and enact a policy.`, ready: () => myStep('activate') && idle(), target: () => [strip(0), strip(1), strip(2)] },
    { turn: 3, hold: true, title: 'Overthrow the election', body: 'Click Done activating.', ready: () => myStep('activate') && idle(), done: () => !myStep('activate'), target: () => [phaseBtn()], end: () => true, keys: true },
    { turn: 3, title: 'Overthrow!', body: 'No vote is held. You are President and gain +2 VP, for 5 VP. Click a District to enact your new policy.', ready: () => G().target?.kind === 'district',
      done: () => !G().target, target: () => [policyChip(2)], district: '*' },
  ]
}
const modalButton = re => [...document.querySelectorAll('#modal .opts button')].find(b => re.test(b.textContent.trim()))

// ---------------- scripted game state ----------------
const BOT = [null,
  { hand: ['voter', 'hoa', 'rally', 'dark-money', 'silence'], lay: [['voter', 0], ['hoa', 1]] },
  { hand: ['voter', 'voter', 'hoa', 'protestor', 'silence'], lay: [['voter', 1], ['hoa', 1], ['protestor', 1], ['voter', 2]] },
  { hand: ['voter', 'voter', 'protestor', 'silence', 'rally'], lay: [['voter', 0], ['protestor', 0], ['voter', 1]] },
]
const SHOP = [null, ['blonde', 'operative', 'bull', '5g-tower'], ['fast-food', 'hawk', 'bull', '5g-tower'], null]
const POLICY = [null, [28], [3, 1, 12], [1]]       // drawn from the end
const DECK_AT_BUY = [null,                         // your deck (bottom first) before buying: bought cards go on top of it
  ['dark-money', 'shadow', 'hoa', 'intern', 'voter'],
  ['shadow', 'dark-money', 'silence', 'rally', 'protestor', 'voter'],
]
function take(pool, id) { const i = pool.findIndex(c => c.id === id); return i >= 0 ? pool.splice(i, 1)[0] : null }
function arrange(p, handIds, deckIds) {
  const pool = [...p.hand, ...p.deck, ...p.discard]
  const make = id => take(pool, id) || g('mk')(id, p.idx)
  if (handIds) p.hand = handIds.map(make)
  else pool.splice(0, 0, ...p.hand.splice(0))
  p.deck = deckIds.map(make)
  p.discard = pool
}
function prepareLay(round) {
  const b = bot(), hand = BOT[round].hand
  const rest = [...g('STARTER')]
  for (const id of hand) rest.splice(rest.indexOf(id), 1)
  b.hand = hand.map(id => g('mk')(id, 1)); b.deck = rest.map(id => g('mk')(id, 1)); b.discard = []
  if (SHOP[round]) G().shop = [...SHOP[round]]
  const P = g('POLICIES')
  G().policyDeck = POLICY[round].map(id => ({ ...P.find(p => p.id === id) }))
}

// ---------------- scripted opponent ----------------
async function botGate(ms = 550) {
  const game = G()
  for (;;) {
    await sleep(ms)
    if (!T || R.G !== game) return false
    if (!holding()) return true
    ms = 150
  }
}
async function botPlay(mode) {
  const o = T.orig, p = bot()
  if (!(await botGate())) return
  if (mode === 'lay') {
    for (const [id, d] of BOT[G().round].lay) {
      const c = p.hand.find(c => c.id === id); if (!c) continue
      G().ui.sel = c.uid; o.layTo(d); await sleep(220)
    }
    o.endStep()
  } else if (mode === 'activate') {
    if (G().round >= 2) {                                   // the opponent uses its Protestor in turns 2 and 3
      const c = inDistrict('protestor', G().round === 2 ? 1 : 0, 1)
      if (c) { await o.applyTool(c, 'act'); await g('flushPending')(); window.render() }
      if (!(await botGate(700))) return
    }
    o.endStep()
  } else if (mode === 'vote') o.endStep({ cand: 1, amt: G().round === 2 ? 2 : 1, locs: [2], store: 0 })   // turn 2: 2 votes for President, 1 on the Coast local election
  else o.endStep(null)
}

// ---------------- blocking ----------------
const cur = () => (T && T.visible ? T.steps[T.i] : null)
const holding = () => { const s = cur(); return !!s && !s.done }
function shake() {
  const el = T && T.panel; if (!el) return
  T.shakes++
  el.onanimationend = () => el.classList.remove('tut-shake')
  el.classList.remove('tut-shake'); void el.offsetWidth; el.classList.add('tut-shake')
}
const block = () => { shake(); return false }
const userRecent = () => performance.now() - T.lastInput < 250

function wrap(name, make, both = true) {
  const orig = (() => { try { return g(name) } catch (e) { return window[name] } })() || R[name]
  if (typeof orig !== 'function') return
  T.orig[name] = orig
  const fn = make(orig)
  window[name] = fn
  if (both && name in R) R[name] = fn
}
const onlyRace = (name, make) => { const orig = R[name]; if (typeof orig === 'function') { T.orig['R.' + name] = orig; R[name] = make(orig) } }

function installWrappers() {
  const card = uid => g('findCard')(uid)
  const handCard = uid => me().hand.find(c => c.uid === uid)
  const layOk = (uid, dest) => { const s = cur(), c = handCard(uid); return !!(s && s.lay && c && s.lay.ids().includes(c.id) && (dest === undefined || dest === (s.lay.dest === 'cls' ? 'classified' : s.lay.dest))) }

  wrap('laySelect', o => uid => (layOk(uid) ? o(uid) : block()))
  wrap('layTo', o => t => (layOk(G().ui.sel, t) ? o(t) : block()))
  wrap('layUndo', () => () => block())
  wrap('endStep', o => v => {
    if (botActing()) return o(v)
    const s = cur(), mode = G().ui.mode
    if (mode === 'activate' && !userRecent() && T.steps[T.i]?.hold) return   // turn 3: the step never ends by itself, so no box is skipped
    if (s && s.end && s.end(v)) return o(v)
    if (!s && mode === 'activate') return o(v)                 // the automatic end of the Activate step, when no box is open
    if (mode === 'activate' && !userRecent()) return           // automatic end while a box is open: wait for Next (render() retries)
    return block()
  })
  wrap('autoPassCheck', o => () => { if (!holding() && !T.steps[T.i]?.hold) o() }, false)
  wrap('doneActivating', () => async () => { const s = cur(); if (s && s.end && s.end() && myStep('activate') && idle()) window.endStep(); else block() })
  wrap('doneBuying', () => () => block())
  const actOk = c => { const s = cur(); return !!(s && s.act && c && c.owner === 0 && c.id === s.act) }
  wrap('quickAct', o => (uid, i) => (actOk(card(uid)) ? o(uid, i) : block()))
  wrap('applyTool', o => (c, v) => (botActing() || actOk(c) ? o(c, v) : block()))
  wrap('corpClick', o => (d, i) => { const s = cur(); return s && s.corp && d === 0 ? o(d, i) : block() })
  wrap('pickTarget', o => v => {
    if (botActing()) return o(v)
    const s = cur(), t = G().target
    if (s && t) {
      if (t.kind === 'district' && s.district !== undefined && (s.district === '*' ? v != null : v === s.district)) return o(v)
      if (t.kind === 'card' && s.card && v && v.owner === 0 && [].concat(s.card).includes(v.id) && (!s.district0 || g('districtOf')(v) === 0)) return o(v)
    }
    return block()
  })
  const respOk = uid => { const s = cur(), c = uid != null && card(uid); return !!(s && s.resp !== undefined && c && c.id === 'operative') }
  wrap('respArm', o => uid => (respOk(uid) ? o(uid) : block()))
  wrap('respPlay', o => (d, uid) => (respOk(uid ?? G().resp?.armed) && d === cur().resp ? o(d, uid) : block()))
  wrap('respPass', () => () => block())
  wrap('toggleAutoPass', () => () => block())
  wrap('clsAutoPass', () => () => false)                        // Auto-pass saved in this browser is ignored, not changed
  wrap('hintDone', () => () => {})
  // Clicking a card in a District: during a lay / reveal step it counts as clicking that District; otherwise it only zooms.
  wrap('cardClick', o => uid => {
    const c = card(uid); if (!c) return
    if (myStep('lay') && c.owner === 0 && handCard(uid)) return window.laySelect(uid)
    const d = g('districtOf')(c), s = cur()
    if (s && d >= 0) {
      if (s.district !== undefined && G().target?.kind === 'district') return window.pickTarget(d)   // choosing a District: its cards count too
      if (s.lay && G().ui.sel != null && myStep('lay')) return window.layTo(d)
      if (s.resp !== undefined && G().resp?.armed != null) return window.respPlay(d)
    }
    if (c.faceUp || c.owner === 0) g('showCard')(c.id)
  })
  wrap('openCardMenu', () => uid => { const c = card(uid); if (c && (c.faceUp || c.owner === 0)) g('showCard')(c.id); return true })
  wrap('openPile', () => () => block())
  wrap('slotClick', () => () => block())
  onlyRace('toggleDrawer', o => (id, open) => (open === undefined ? block() : o(id, open)))   // the Shop / Log buttons; the table's own open / close passes a flag
  onlyRace('openSettings', () => () => block())

  wrap('choose', o => (title, options, opts) => {
    if (G() && G().over) { showEnd(); return new Promise(() => {}) }                  // our own end screen instead of the win prompt
    // You overthrew and reached the target: end now, before the engine asks about your held votes.
    if (opts?.ai?.kind === 'voteSpend' && G().overthrew?.p === 0 && me().vp >= G().vpWin) { showEnd(); return new Promise(() => {}) }
    // The opponent throws away its President policy and enacts its local election policy in the Coast.
    if (opts?.ai?.kind === 'policy' && title.startsWith(bot().name + ' ')) return Promise.resolve(opts.pick.districts.length > 1 ? -1 : 2)
    return o(title, options, opts)
  }, false)
  wrap('step', o => (mode, p, extra = {}) => {
    const x = G(), round = x.round
    if (mode === 'lay' && T.laid !== round) { T.laid = round; prepareLay(round) }
    if (mode === 'buy' && T.bought !== round && DECK_AT_BUY[round]) { T.bought = round; arrange(me(), null, DECK_AT_BUY[round]) }
    if (p.idx !== 1) return o(mode, p, extra)
    const pr = new Promise(res => { x.ui = { mode, p: p.idx, done: res, ...extra }; window.render() })
    botPlay(mode).catch(e => console.error('tutorial bot', e))
    return pr
  }, false)
}

// ---------------- input filters (registered once at boot, idle unless the tutorial runs) ----------------
const GUARDED = '#modal,#vote-panel,#shopDrawer,#logDrawer,#manip-win,#tbanner'
function onClickCapture(e) {
  if (!T) return
  T.lastInput = performance.now()
  if (!e.isTrusted) return
  const el = e.target instanceof Element ? e.target : e.target.parentElement
  if (!el || !el.closest(GUARDED)) return
  const s = cur()
  let ok = !!(s && s.click && s.click(el))
  if (!ok) { e.preventDefault(); e.stopImmediatePropagation(); if (e.type !== 'pointerup') shake() }
}
function onKeyCapture(e) {
  if (!T) return
  T.lastInput = performance.now()
  if (['Shift', 'Control', 'Alt', 'Meta', 'F5', 'F11', 'F12', 'Tab'].includes(e.key)) return
  const debugKey = e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'd'
  if ((e.ctrlKey || e.metaKey || e.altKey) && !debugKey) return                      // browser shortcuts (zoom, reload, copy)
  const s = cur(), k = e.key.toLowerCase()
  const onButton = e.target instanceof Element && e.target.closest('#tut button')
  let ok = false
  if (onButton && (k === 'enter' || k === ' ')) { e.stopImmediatePropagation(); return }   // the coach's own buttons
  if (k === 'escape') ok = !!g('pviewOpen')()
  else if (k === ' ' || k === 'enter') ok = !!(s && s.keys)
  else if (['1', '2', '3', '4', 'c'].includes(k)) ok = !!(s && s.lay)
  if (!ok) { e.preventDefault(); e.stopImmediatePropagation(); shake() }
}

export function installTutorial(RACE) {
  R = RACE
  for (const ev of ['click', 'pointerdown', 'pointerup', 'dblclick']) window.addEventListener(ev, onClickCapture, true)
  window.addEventListener('keydown', onKeyCapture, true)
}

// ---------------- coach UI ----------------
function buildUI() {
  const root = document.createElement('div'); root.id = 'tut'
  root.innerHTML = `<svg id="tut-svg"><defs><marker id="tut-ah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#ffd25a"/></marker></defs><path id="tut-arrow" marker-end="url(#tut-ah)"/></svg>
    <div id="tut-rings"></div><div id="tut-guard" title="Not available during the tutorial"></div>
    <div id="tut-panel" role="dialog" aria-label="Tutorial"><div class="tut-head"><span class="tut-turn"></span><button type="button" class="tut-skip">Skip tutorial</button></div>
    <h3><rt-x class="tut-title"></rt-x></h3><div class="tut-body"></div><div class="tut-foot"><button type="button" class="tut-next">Next</button></div></div>`
  document.body.appendChild(root)
  T.root = root; T.panel = root.querySelector('#tut-panel')
  root.querySelector('.tut-skip').onclick = () => location.reload()
  root.querySelector('.tut-next').onclick = e => { e.currentTarget.blur(); advance() }
  root.querySelector('#tut-guard').onclick = shake
}
function advance() {
  T.i++; T.visible = false; T.shown = null
  tick(true)
  window.render()                                     // retries the automatic end of the Activate step
}
function paint(s) {
  const key = s ? T.i : 'wait' + (T.steps[T.i]?.turn || 3)
  if (T.shown === key) return
  T.shown = key; T.pos = null
  const p = T.panel
  p.querySelector('.tut-turn').textContent = `Turn ${(s || T.steps[T.i] || { turn: 3 }).turn} of 3`
  p.querySelector('.tut-title').textContent = s ? s.title : 'One moment'
  p.querySelector('.tut-body').innerHTML = s ? s.body : 'Watch the table.'
  p.querySelector('.tut-next').hidden = !s || !!s.done
  p.classList.toggle('tut-wait', !s)
}
const area = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
const pad = (r, n) => box(r.x - n, r.y - n, r.w + 2 * n, r.h + 2 * n)
function union(rs) {
  if (!rs.length) return null
  const x = Math.min(...rs.map(r => r.x)), y = Math.min(...rs.map(r => r.y))
  return box(x, y, Math.max(...rs.map(r => r.x + r.w)) - x, Math.max(...rs.map(r => r.y + r.h)) - y)
}
// Where the panel may not go (hard) and what it should rather not cover (soft).
function keepOut(targets) {
  const m = table().m, hard = targets.map(r => pad(r, 14)), soft = []
  const manip = !!document.querySelector('#manip-win .mp-title')?.offsetParent || !!ofEl(document.querySelector('#manip-win .mp-title'))
  const hand = manip ? null : union(me().hand.map(c => cardRect(c)).filter(Boolean)); if (hand) hard.push(hand)
  hard.push(box(m.W - 340 * m.s, m.H - 100 * m.s, 340 * m.s, 100 * m.s))           // phase button and turn line
  if (!manip) hard.push(box(0, 0, 390 * m.s, 46 * m.s))                             // top buttons (hidden behind the Manipulate window)
  for (const sel of ['#vote-panel', '#modal .box', '#pview .box', '#tbanner', '.drawer.open', '#manip-win .mp-title', '#manip-win .mp-hint', '#manip-win .mp-zone', '#manip-win .mp-view', '#manip-win .mp-done']) {
    for (const el of document.querySelectorAll(sel)) { const r = el.offsetParent !== null || getComputedStyle(el).position === 'fixed' ? ofEl(el) : null; if (r && getComputedStyle(el).visibility !== 'hidden' && r.x < m.W - 2) hard.push(r) }
  }
  for (const [, v] of table().views) { const r = ofBounds(v); if (r) soft.push(r) }
  for (let i = 0; i < 3; i++) soft.push(strip(i))
  soft.push(portrait(0), portrait(1), pad(chips(), 8), table().pilesBox)
  const pb = popBar(); if (pb) soft.push(pb)
  const bp = table().hud.portPos[1]; soft.push(box(bp.x - 110 * m.s, bp.y + bp.r, 220 * m.s, 64 * m.s), box(m.W * 0.14, 0, m.W * 0.5, 130 * m.s))
  return { hard, soft }
}
function place(targets) {
  const p = T.panel, m = table().m
  // The Manipulate window fills a small screen: slim the panel so it fits in the margin beside it.
  const zone = ofEl(document.querySelector('#manip-win .mp-zone'))
  const width = zone && zone.x - 16 < 340 ? Math.max(180, zone.x - 16) + 'px' : ''
  if (p.style.width !== width) { p.style.width = width; T.pos = null }
  const w = p.offsetWidth, h = p.offsetHeight
  const { hard, soft } = keepOut(targets)
  const cost = (x, y) => {
    const r = box(x, y, w, h)
    let c = 0
    for (const k of hard) c += area(r, k) * 1000
    for (const k of soft) c += area(r, k)
    const t = targets[0]
    if (t) c += Math.hypot(x + w / 2 - t.x - t.w / 2, y + h / 2 - t.y - t.h / 2) * 12
    else c += Math.hypot(x + w - m.W, y - 150) * 4
    return c
  }
  if (T.pos && T.pos.x + w <= m.W && T.pos.y + h <= m.H && !hard.some(k => area(box(T.pos.x, T.pos.y, w, h), k) > 0)) return
  let best = null, bc = Infinity
  const xs = [], ys = []
  for (let x = 8; x < m.W - w - 10; x += 30) xs.push(x)
  for (let y = 10; y < m.H - h - 10; y += 20) ys.push(y)
  xs.push(m.W - w - 10); ys.push(m.H - h - 10)
  for (const x of xs) for (const y of ys) { const c = cost(x, y); if (c < bc) { bc = c; best = { x, y } } }
  T.pos = best
  p.style.left = best.x + 'px'; p.style.top = best.y + 'px'
}
function draw(s) {
  const clean = a => (a || []).filter(r => r && r.w > 0)
  let main = [], hint = []
  if (s) { try { main = clean(s.target && s.target()); hint = clean(s.hint && s.hint()) } catch (e) { main = [] } }
  T.rects = main
  const rings = T.root.querySelector('#tut-rings')
  const all = [...main.map(r => [r, '']), ...hint.map(r => [r, ' tut-dim'])]
  while (rings.children.length < all.length) rings.appendChild(document.createElement('div'))
  while (rings.children.length > all.length) rings.lastChild.remove()
  all.forEach(([r, cls], i) => {
    const el = rings.children[i], b = pad(r, 5)
    el.className = 'tut-ring' + cls
    el.style.left = b.x + 'px'; el.style.top = b.y + 'px'; el.style.width = b.w + 'px'; el.style.height = b.h + 'px'
  })
  place(main)
  const path = T.root.querySelector('#tut-arrow'), t = main[0]
  let d = ''
  if (t && T.pos) {
    const P = box(T.pos.x, T.pos.y, T.panel.offsetWidth, T.panel.offsetHeight)
    const cx = t.x + t.w / 2, cy = t.y + t.h / 2
    const ax = Math.max(P.x, Math.min(P.x + P.w, cx)), ay = Math.max(P.y, Math.min(P.y + P.h, cy))
    const bx = Math.max(t.x - 8, Math.min(t.x + t.w + 8, ax)), by = Math.max(t.y - 8, Math.min(t.y + t.h + 8, ay))
    if (Math.hypot(bx - ax, by - ay) > 30) d = `M${ax},${ay} L${bx},${by}`
  }
  path.setAttribute('d', d)
  const m = table().m, guard = T.root.querySelector('#tut-guard')        // covers "New game" (it reloads the page without asking)
  guard.style.left = 192 * m.s + 'px'; guard.style.top = 10 * m.s + 'px'; guard.style.width = 90 * m.s + 'px'; guard.style.height = 30 * m.s + 'px'
}
function tick(once) {
  if (!T || T.ended) return
  const x = R.G
  if (x && table().m && table().hud.portPos) {
    let s = T.steps[T.i]
    if (s && T.visible && s.done && s.done()) { T.i++; T.visible = false; s = T.steps[T.i]; window.render() }
    if (s && !T.visible && s.ready()) T.visible = true
    if (s && T.visible && !s.done && !s.ready() && !x.over) T.visible = false
    paint(T.visible ? s : null)
    draw(T.visible ? s : null)
  }
  if (once !== true) requestAnimationFrame(tick)
}
function showEnd() {
  if (!T || T.ended) return
  T.ended = true; T.visible = false
  const vp = me().vp
  const el = document.createElement('div'); el.id = 'tut-end'
  el.innerHTML = `<div class="tut-endbox"><h2>You overthrew the election and won, ${vp} VP</h2><ul>
    <li>Reach the VP target first. A normal game uses 12.</li>
    <li>Popularity up 3 in a turn earns a vote, down 3 earns +1 Attack.</li>
    <li>Most Attack controls a District. There, 1 vote wins a local election for 1 VP.</li>
    <li>Most votes for President earns 2 VP.</li>
    <li>Control all 3 Districts and you overthrow: President and 2 VP, no vote.</li>
    <li>Unused cards become money. Bought cards usually go on top of your deck.</li>
    <li>A District's policy decides what its corporations give.</li>
    <li>Entrenched cards stay in play. Classified cards wait in secret until you reveal them.</li></ul>
    <div class="tut-endbtns"><button type="button" class="tut-real">Play a real game</button><button type="button" class="tut-again">Replay tutorial</button></div></div>`
  T.root.replaceChildren(el)
  el.querySelector('.tut-real').onclick = () => location.reload()
  el.querySelector('.tut-again').onclick = () => { try { sessionStorage.setItem(AGAIN_KEY, '1') } catch (e) { /* ignore */ } location.reload() }
}

// ---------------- start ----------------
export const tutorialWanted = () => { try { const v = sessionStorage.getItem(AGAIN_KEY); sessionStorage.removeItem(AGAIN_KEY); return v === '1' } catch (e) { return false } }

export function startTutorial(onStart) {
  if (T) return
  T = { i: 0, steps: script(), visible: false, shown: null, pos: null, orig: {}, laid: 0, bought: 0, lastInput: -1e9, shakes: 0, rects: [], ended: false }
  // Card editor changes are set aside in memory only (the saved ones are untouched and load again after the reload on exit).
  if (Object.keys(g('RULE_OVR')).length) { g('RULE_OVR={}'); g('compileAll')() }
  Object.assign(R.PREF, { chatter: false, tips: false, warn: false })
  installWrappers()
  document.getElementById('ui-setup').hidden = true
  const ai = R.makeAI('easy'); ai.eps = 0; ai.level = TUT_LEVEL
  const names = ['You', 'TUTORIAL']
  const avatars = [R.defaultAvatarFor ? R.defaultAvatarFor('', 0) : 'obama', R.defaultAvatarFor ? R.defaultAvatarFor('easy', 1) : 'obama']
  // Seat 1 is President and no District starts with a policy (a random "start of turn" policy would act at once).
  const random = Math.random, draw = window.drawPolicy
  Math.random = () => 0
  window.drawPolicy = () => ({ ...g('NO_POLICY') })
  try { R.newGame(names, false, { ai: [null, ai], avatars, pool: 'auto', vp: 5 }) } finally { Math.random = random; window.drawPolicy = draw }
  const x = R.G
  x.learned = true                                   // never train the bots from this game
  x.tutorial = true
  x.districts.forEach(d => { d.policy = { ...g('NO_POLICY') } })
  arrange(me(), ['voter', 'protestor', 'dark-money', 'rally', 'silence'], ['shadow', 'hoa', 'intern', 'voter'])
  me().discard = []
  buildUI()
  window.__tutorial = {
    get step() { return T.i }, get total() { return T.steps.length }, get visible() { return T.visible }, get ended() { return T.ended },
    get shakes() { return T.shakes }, get title() { return T.visible ? T.steps[T.i].title : null }, get next() { return T.visible && !T.steps[T.i].done }, get rects() { return T.rects },
    texts: () => T.steps.map(s => ({ turn: s.turn, title: s.title, body: s.body })),
  }
  window.render()
  onStart && onStart()
  requestAnimationFrame(tick)
}
