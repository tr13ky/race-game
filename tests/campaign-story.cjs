#!/usr/bin/env node
// The branching campaign's rules (ui/src/campaign/data.js v2 and story.js), in node. Usage: node tests/campaign-story.cjs
const fs = require('fs'), path = require('path'), { pathToFileURL } = require('url')
const at = f => pathToFileURL(path.resolve(__dirname, '..', 'src', 'campaign', f)).href
const root = path.resolve(__dirname, '..', '..')

let pass = 0, fail = 0
const check = (name, ok, detail) => { if (ok) { pass++; console.log('ok  ', name) } else { fail++; console.log('FAIL', name, detail === undefined ? '' : JSON.stringify(detail)) } }
const store = new Map()
globalThis.localStorage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) }

async function main() {
  const D = await import(at('data.js')), S = await import(at('story.js'))
  const CARDS = D.parseCards(fs.readFileSync(path.join(root, 'core.js'), 'utf8'))
  // the shipped file may be the branching kind by now: the list-of-rounds checks then use a kept copy of the last list
  if (D.loadShipped().v === 2) D.setShipped(JSON.parse(fs.readFileSync(path.join(__dirname, 'campaign-v1.json'), 'utf8')))
  const shipped = D.loadShipped()
  const json = JSON.stringify

  // ---------- migrate ----------
  const m = D.migrate(shipped), ids = shipped.rounds.map(r => r.id)
  check('v1 becomes v2: a box per round, linked in order, and an ending', m.v === 2 && m.start.node === ids[0] && Object.keys(m.nodes).length === ids.length + 1
    && ids.every((id, i) => m.nodes[id].type === 'fight' && m.nodes[id].win.to === (ids[i + 1] || 'ending') && m.nodes[id].lose.mode === 'retry') && m.nodes.ending.type === 'end')
  check('nothing of a round is lost', ids.every((id, i) => Object.entries(shipped.rounds[i]).every(([k, v]) => k === 'id' || json(m.nodes[id][k]) === json(v))))
  check('lives off, no counters, story kept, the player starts round 1', m.lives === 0 && m.counters.length === 0 && m.story.opening.join() === shipped.story.opening.join() && m.nodes[ids[0]].first === 0 && m.nodes[ids[1]].first === null)
  check('migrate leaves what it was given alone, and v2 stays as it is', shipped.v === 1 && json(D.migrate(m)) === json(m))
  check('junk is null', [null, 1, 'x', [], {}, { v: 1 }, { v: 2 }, { v: 2, start: { deck: [], money: 0 }, nodes: { a: { type: 'no' } } }].every(j => D.migrate(j) === null))
  check('the migrated campaign has no problems', D.validate(m, CARDS).length === 0, D.validate(m, CARDS))
  const twice = D.clone(shipped); twice.rounds = [twice.rounds[0], D.clone(twice.rounds[0])]
  check('two rounds with one name get two boxes', Object.keys(D.migrate(twice).nodes).length === 3)

  // edits kept in the browser by the v1 editor
  const old = D.loadShipped(); old.rounds.length = 3; old.rounds[0].vp = 7; old.rounds[1].lines.win = 'My own line.'
  store.set(D.KEY, JSON.stringify(old))
  const got = D.loadCampaign({ CARDS })
  check('a v1 edit is migrated on load', got.v === 2 && Object.keys(got.nodes).length === 4 && got.nodes.washington.vp === 7 && got.nodes['john-adams'].lines.win === 'My own line.')
  check('loading does not rewrite it', JSON.parse(store.get(D.KEY)).v === 1)
  got.nodes.washington.deck = []; store.set(D.KEY, JSON.stringify(got))
  check('an unplayable edit is passed over', Object.keys(D.loadCampaign({ CARDS }).nodes).length === 11 && Object.keys(D.loadCampaign().nodes).length === 4)
  store.delete(D.KEY)
  check('export and import a v2 campaign', json(D.importJson(D.exportJson(m))) === json(m))

  // ---------- boxes and ways out ----------
  const data = { v: 2, start: { deck: ['protestor', 'voter', 'militia'], money: 1, node: 'a' }, story: { opening: [] }, lives: 3, counters: ['Trust'], nodes: {} }
  for (const [id, type] of [['a', 'scene'], ['f1', 'fight'], ['f2', 'fight'], ['auto', 'branch'], ['good', 'end'], ['bad', 'end']]) data.nodes[id] = D.newNode(type)
  check('newId', D.newId(data, 'fight') === 'fight-1')
  const n = data.nodes, pts = (f, k = 1) => ({ points: { faction: f, n: k } })
  n.a.text = ['Pick.']
  n.a.choices = [
    { text: 'Fascist', if: null, hide: false, to: 'f1', effects: [pts('Fascist')] },
    { text: 'Corporate', if: null, hide: false, to: 'f2', effects: [pts('Corporate'), { money: 2 }, { counter: { name: 'Trust', n: 2 } }] },
    { text: 'Locked', if: { what: 'losses', op: '>=', value: 3 }, hide: false, to: 'f1', effects: [] },
    { text: 'Secret', if: { what: 'money', op: '>=', value: 99 }, hide: true, to: 'f1', effects: [] },
  ]
  n.f1.win.to = 'auto'; n.f1.lose = { mode: 'go', to: 'f2', effects: [pts('Conspiracy')] }
  n.f2.checkpoint = true; n.f2.win.to = 'auto'; n.f2.lose = { mode: 'life', to: null, effects: [] }
  n.auto.rules = [{ if: { what: 'losses', op: '>=', value: 2 }, to: 'bad', effects: [] }, { if: { what: 'top', op: '=', value: 'Fascist' }, to: 'good', effects: [] },
    { if: { all: [{ what: 'turns', op: '>=', value: 10 }, { what: 'counter:Trust', op: '=', value: 2 }] }, to: 'bad', effects: [] }]
  n.auto.else.to = 'good'
  for (const e of ['good', 'bad']) n[e].text = [e]
  check('a made-up campaign is clean', D.validate(data, CARDS).length === 0, D.validate(data, CARDS))
  check('outs: scene, fight, branch, end', D.outs(n.a).map(o => o.key).join() === 'choice:0,choice:1,choice:2,choice:3' && D.outs(n.f1).map(o => o.key).join() === 'win,lose'
    && D.outs(n.auto).map(o => o.key).join() === 'rule:0,rule:1,rule:2,else' && D.outs(n.good).length === 0 && D.outs(D.newNode('scene'))[0].key === 'next' && D.outs(n.auto).every(o => o.label))
  const w = D.clone(n.f1)
  D.setOut(w, 'lose', null); const off = w.lose.mode
  D.setOut(w, 'lose', 'f2'); D.setOut(w, 'win', 'good')
  check('setOut: connect and disconnect', off === 'retry' && w.lose.mode === 'go' && w.lose.to === 'f2' && w.win.to === 'good')
  const c = D.clone(n.a); D.setOut(c, 'choice:1', 'f1')
  check('setOut on a choice', c.choices[1].to === 'f1' && c.choices[1].effects.length === 3)

  // ---------- checks ----------
  const bad = D.clone(data)
  bad.nodes.a.choices[0].to = null; bad.nodes.a.choices[1].to = 'gone'; bad.nodes.auto.else.to = null
  bad.nodes.lost = D.newNode('scene'); bad.nodes.lost.next.to = 'f1'; bad.nodes.f1.deck = []
  const found = D.validate(bad, CARDS), has = (node, p, level) => found.some(x => x.node === node && x.path.startsWith(p) && x.level === level && x.msg)
  check('validate: no target, target gone, no otherwise, unreachable, no text, empty deck', has('a', 'choice:0', 'warn') && has('a', 'choice:1', 'warn') && has('auto', 'else', 'warn') && has('lost', '', 'warn') && has('lost', 'text', 'warn') && has('f1', 'deck', 'error'), found)
  const nostart = D.clone(data); nostart.start.node = 'zz'
  check('validate: missing start', D.validate(nostart, CARDS).some(p => p.path === 'start.node' && p.level === 'error'))

  // ---------- playing ----------
  let s = S.begin(data, 5, { CARDS })
  let r = S.enter(s)
  check('begins at the start scene', r.view.type === 'scene' && s.entered === false && r.state.visits.a === 1 && r.state.deck.length === 3 && r.state.money === 1 && r.state.lives === 3)
  check('choices: greyed with its reason, hidden left out', r.view.choices.map(x => x.text).join() === 'Fascist,Corporate,Locked' && !r.view.choices[2].ok && /losses at least 3/.test(r.view.choices[2].reason), r.view.choices)
  check('a greyed or hidden choice cannot be taken', S.choose(r.state, 2) === r.state && S.choose(r.state, 3) === r.state && S.choose(r.state, -1) === r.state)
  const before = json(r.state)
  const fa = S.enter(S.choose(r.state, 0))
  check('a choice adds points and picks the next opponent', fa.view.type === 'fight' && fa.view.id === 'f1' && fa.state.points.Fascist === 1 && fa.state.notes.join() === '+1 Fascist')
  check('states are not changed in place', json(r.state) === before && fa.state.history.length === 1 && fa.state.history[0].choice === 'Fascist')
  const co = S.enter(S.choose(r.state, 1))
  check('another choice, another opponent', co.view.id === 'f2' && co.state.money === 3 && co.state.counters.Trust === 2 && co.state.notes.join() === '+1 Corporate,$2,+2 Trust')
  check('entering again does not count as a new visit', json(S.enter(co.state).state) === json(co.state))

  const res = (st, won, more = {}) => ({ won, deck: st.deck, purged: st.purged, money: st.money, turns: 4, minutes: 2, ...more })
  // a loss that goes elsewhere
  let g = S.fightDone(fa.state, res(fa.state, false, { money: 50, deck: [] }))
  check('a loss can lead to another box; the lost game changes nothing but its effects', g.node === 'f2' && g.losses === 1 && g.turns === 4 && g.minutes === 2 && g.money === 1 && g.deck.length === 3 && g.points.Conspiracy === 1 && g.lives === 3)
  // lives and the checkpoint
  let f = S.enter(co.state).state
  f = S.fightDone(f, res(f, false, { money: 9 }))
  check('a lost life: same fight, same roll, state as entered', f.node === 'f2' && f.lives === 2 && f.money === 3 && f.notice.type === 'life' && json(f.round) === json(co.state.round) && S.enter(f).view.type === 'fight')
  f = S.fightDone(f, res(f, false))
  f = S.fightDone(f, res(f, false))
  check('three losses: back to the checkpoint, lives full, losses and turns kept', f.node === 'f2' && f.lives === 3 && f.losses === 3 && f.turns === 12 && f.money === 3 && f.points.Corporate === 1 && f.notice.type === 'checkpoint' && !f.notice.start && f.entered === false, f.notice)
  check('the roll is made again after a checkpoint', S.enter(f).state.visits.f2 === 2)
  // back to the start when there is no checkpoint
  const noc = D.clone(data); noc.nodes.f2.checkpoint = false; noc.lives = 1
  let q = S.enter(S.choose(S.enter(S.begin(noc, 1, { CARDS })).state, 1)).state
  q = S.fightDone(q, res(q, false))
  check('no checkpoint yet: back to the start', q.node === 'a' && q.money === 1 && q.points.Corporate === 0 && q.history.length === 0 && q.losses === 1 && q.lives === 1)

  // auto branch: losses, top path, turns + counter, else
  const win = (st, more) => S.enter(S.fightDone(st, res(st, true, more)))
  check('branch on the top path', win(fa.state).view.id === 'good')
  check('branch else', win(co.state).view.id === 'good')
  check('branch on turns and a counter', win(co.state, { turns: 11 }).view.id === 'bad')
  check('branch on losses', win(f.entered ? f : S.enter(f).state).view.id === 'bad')
  const done = win(co.state)
  check('an ending, with the stats', done.view.type === 'end' && done.state.done === 'end' && json(S.stats(done.state)) === json({ won: 1, losses: 0, turns: 4, minutes: 2, top: 'Corporate' }), S.stats(done.state))
  check('a tie has no top path', S.topPath({ points: { Fascist: 1, Corporate: 1 } }) === null)
  check('any and all', S.cond(co.state, { any: [{ what: 'money', op: '>=', value: 99 }, { what: 'deck', op: '<=', value: 3 }] }) && !S.cond(co.state, { all: [{ what: 'money', op: '>=', value: 99 }, { what: 'deck', op: '<=', value: 3 }] }))
  const gone = D.clone(data); gone.nodes.a.choices[0].to = 'nowhere'
  check('a missing box ends politely', S.enter(S.choose(S.enter(S.begin(gone, 1, { CARDS })).state, 0)).view.type === 'tbc')
  const loop = D.clone(data); loop.start.node = 'auto'; loop.nodes.auto.else.to = 'auto'
  check('a branch that loops on itself ends politely', S.enter(S.begin(loop, 1, { CARDS })).view.type === 'tbc')
  const stuck = D.clone(data); stuck.nodes.a.choices = [{ text: 'No', if: { what: 'money', op: '>=', value: 99 }, to: 'f1', effects: [] }]; stuck.nodes.a.next = { to: 'f2', effects: [] }
  const st = S.enter(S.begin(stuck, 1, { CARDS }))
  check('no choice can be taken: Continue', st.view.stuck && S.enter(S.choose(st.state, -1)).view.id === 'f2')

  // effects that add and purge
  const fx = D.clone(data)
  fx.nodes.a.choices[0].effects = [{ card: 'blonde' }, { purge: { n: 1 } }]
  let p = S.enter(S.choose(S.enter(S.begin(fx, 1, { CARDS })).state, 0))
  check('a purge waits for the player', p.view.type === 'purge' && p.view.n === 1 && p.state.deck.length === 4 && p.state.notes.includes('Purge 1') && p.state.notes.includes('New card: Blonde'), p.state.notes)
  p = S.enter(S.purge(p.state, [p.state.deck[0].tag, p.state.deck[1].tag]))
  check('then goes on, only as many as asked', p.view.type === 'fight' && p.state.deck.length === 3 && p.state.purged.length === 1 && p.state.purged[0].id === 'protestor' && new Set([...p.state.deck, ...p.state.purged].map(c => c.tag)).size === 4)
  check('one card always stays', S.apply({ ...S.begin(data, 1, { CARDS }) , deck: [{ id: 'voter', tag: 1 }] }, [{ purge: { n: 3 } }]).pending === null)
  check('money never goes below 0', S.apply(S.attach(D.clone(S.begin(data, 1, { CARDS })), data, CARDS), [{ money: -9 }]).money === 0)

  // rewind, and steps ahead
  const line = D.migrate(shipped)
  let l = S.enter(S.begin(line, 3, { CARDS })).state
  check('a straight story shows only the next stop', S.ahead(l).map(x => x.id).join() === ids[1])
  l = S.enter(S.fightDone(l, res(l, true, { money: 4 }))).state
  const back = S.enter(S.rewind(l, 0)).state
  check('rewind to an earlier fight', back.node === ids[0] && back.money === 0 && back.history.length === 0 && back.won === 0 && back.turns === 4)
  check('nothing ahead of a choice', S.ahead(r.state).length === 0 && S.ahead(fa.state).length === 0)

  // test run: start anywhere with chosen state
  const t = S.enter(S.begin(data, 1, { CARDS, node: 'auto', state: { points: { Fascist: 3 }, losses: 1, money: 6, turns: 2, deck: ['voter'], counters: { Trust: 1 } } }))
  check('begin from a box with a chosen state', t.view.id === 'good' && t.state.points.Fascist === 3 && t.state.losses === 1 && t.state.money === 6 && t.state.deck.length === 1 && t.state.counters.Trust === 1)

  // ---------- path dice ----------
  const points = { Corporate: 2, Fascist: 1 }, seen = new Map()
  for (let i = 0; i < 4000; i++) { const id = D.rollEntry({ random: { path: true } }, 'k' + i, { points, CARDS }); seen.set(id, (seen.get(id) || 0) + 1) }
  const of = [...seen.keys()], per = test => { const l = of.filter(id => test(CARDS[id].factions)); return l.reduce((a, id) => a + seen.get(id), 0) / l.length }
  check('a path slot only gives cards of the path', of.length > 5 && of.every(id => CARDS[id].factions.some(x => points[x])), of.filter(id => !CARDS[id].factions.some(x => points[x])))
  const dual = per(x => x.includes('Corporate') && x.includes('Fascist')), corp = per(x => x.includes('Corporate') && !x.includes('Fascist')), fasc = per(x => x.includes('Fascist') && !x.includes('Corporate'))
  check('cards of both factions most often, then by points', dual > corp && corp > fasc, { dual, corp, fasc })
  const cheap = []; for (let i = 0; i < 300; i++) cheap.push(D.rollEntry({ random: { path: true, cost: 1 } }, 'c' + i, { points, CARDS }))
  check('with the cost filter too', cheap.every(id => CARDS[id].cost === 1 && CARDS[id].factions.some(x => points[x])))
  const none = new Set(); for (let i = 0; i < 500; i++) none.add(D.rollEntry({ random: { path: true } }, 'z' + i, { points: {}, CARDS }))
  check('no points: any card', none.size > 60)
  const rnd = D.clone(data); rnd.nodes.f1.shop = [0, 1, 2].map(() => ({ card: { random: { path: true } } })); rnd.nodes.f1.features.shop = true
  const roll = seed => S.enter(S.choose(S.enter(S.begin(rnd, seed, { CARDS })).state, 0)).state.round
  check('rolled on entering: same seed same shop, no doubles, path only', json(roll(9)) === json(roll(9)) && new Set(roll(9).shop.map(x => x.id)).size === 3 && roll(9).shop.every(x => CARDS[x.id].factions.includes('Fascist') && Number.isFinite(x.price))
    && new Set([1, 2, 3, 4].map(k => json(roll(k).shop))).size > 1)

  // ---------- the player's decks ----------
  const two = () => {
    const c = { v: 2, start: { deck: ['protestor', 'voter', 'militia'], money: 2, node: 'a' }, story: { opening: [] }, lives: 3, counters: [], decks: [{ id: 'now', name: 'Today', cards: ['voter', 'voter', 'blonde', 'fox'] }], nodes: {} }
    for (const [id, type] of [['a', 'fight'], ['b', 'fight'], ['c', 'fight'], ['end', 'end']]) c.nodes[id] = D.newNode(type)
    c.nodes.b.playerDeck = 'now'; c.nodes.a.win.to = 'b'; c.nodes.b.win.to = 'c'; c.nodes.c.win.to = 'end'; c.nodes.end.text = ['x']
    return c
  }
  const ids2 = list => list.map(x => x.id).sort().join()
  const c2 = two()
  check('decks: a campaign with two decks is clean, and survives export and import', D.validate(c2, CARDS).length === 0 && json(D.importJson(D.exportJson(c2)).decks) === json(c2.decks), D.validate(c2, CARDS))
  check('decks: none at all is fine, and a fight uses the main one', (() => { const x = two(); delete x.decks; delete x.nodes.b.playerDeck; const got = D.migrate(x); return got.decks.length === 0 && got.nodes.b.playerDeck === 'main' && D.validate(got, CARDS).length === 0 })())
  let a = S.enter(S.begin(c2, 7, { CARDS })).state
  check('decks: the main deck first', a.deckId === 'main' && !a.switched && ids2(a.deck) === 'militia,protestor,voter')
  // win fight a: one card bought, one purged
  const tagOf = (st, id) => st.deck.find(x => x.id === id).tag
  let b = S.enter(S.fightDone(a, res(a, true, { deck: [...a.deck.filter(x => x.id !== 'militia'), { id: 'hawk', tag: 50 }], purged: a.deck.filter(x => x.id === 'militia'), money: 5 }))).state
  check('decks: the next fight takes the other deck, made from its list; money is shared', b.deckId === 'now' && b.switched && ids2(b.deck) === 'blonde,fox,voter,voter' && b.purged.length === 0 && b.money === 5
    && ids2(b.decks.main.deck) === 'hawk,protestor,voter' && ids2(b.decks.main.purged) === 'militia')
  const lost = S.fightDone(b, res(b, false, { deck: [], money: 0 }))
  check('decks: a lost fight gives both decks back as they were', lost.deckId === 'now' && lost.deck.length === 4 && lost.decks.main.deck.length === 3 && lost.money === 5 && !lost.switched)
  let cc = S.enter(S.fightDone(b, res(b, true, { deck: [...b.deck, { id: 'dd', tag: 60 }], money: 1 }))).state
  check('decks: back to the first deck, as it was left', cc.deckId === 'main' && cc.switched && ids2(cc.deck) === 'hawk,protestor,voter' && ids2(cc.purged) === 'militia' && cc.money === 1
    && ids2(cc.decks.now.deck) === 'blonde,dd,fox,voter,voter')
  const re = S.enter(S.rewind(cc, 1)).state
  check('decks: playing an earlier fight again restores every deck', re.node === 'b' && re.deckId === 'now' && re.deck.length === 4 && re.decks.main.deck.length === 3 && re.money === 5)
  // checkpoint restore
  const cp = two(); cp.lives = 1; cp.nodes.b.checkpoint = true
  cp.nodes.c.lose = { mode: 'life', to: null, effects: [{ card: 'blonde', deck: 'now' }] }
  let k = S.enter(S.begin(cp, 7, { CARDS })).state
  k = S.enter(S.fightDone(k, res(k, true))).state
  const atCheck = json([k.deck, k.decks])
  k = S.enter(S.fightDone(k, res(k, true, { deck: k.deck.slice(1), purged: k.deck.slice(0, 1) }))).state
  k = S.enter(S.fightDone(k, res(k, false))).state
  check('decks: a checkpoint restore covers both', k.node === 'b' && k.notice.type === 'checkpoint' && k.deckId === 'now' && json([k.deck, k.decks]) === atCheck, [k.node, k.deckId])
  // a save from before there were decks
  const olds = D.clone(a); delete olds.deckId; delete olds.decks; delete olds.switched
  for (const t of [olds.start, olds.entry]) { delete t.deckId; delete t.decks }
  S.attach(olds, c2, CARDS)
  const on = S.enter(S.fightDone(olds, res(olds, true))).state
  check('decks: a save without decks goes on with its cards as the main deck', on.deckId === 'now' && on.decks.main.deck.length === 3 && S.enter(S.rewind(on, 0)).state.deckId === 'main')
  // effects and conditions
  let e = S.apply(a, [{ card: 'hawk', deck: 'now' }])
  check('decks: a card for a deck not used yet goes into its starting list', e.decks.now.deck.length === 5 && e.deck.length === 3 && e.notes.join() === 'New card: Hawk (Today)' && new Set([...e.deck, ...e.decks.now.deck].map(x => x.tag)).size === 8, e.notes)
  check('decks: a card with no deck named goes to the one last played', S.apply(b, [{ card: 'hawk' }]).deck.length === 5)
  e = S.apply(a, [{ purge: { n: 1 } }, { purge: { n: 2 }, deck: 'now' }])
  let ev = S.enter(e)
  check('decks: purges for two decks wait in turn', ev.view.type === 'purge' && ev.view.n === 1 && ev.view.deckId === 'main' && ev.view.deck.length === 3)
  e = S.purge(e, [tagOf(e, 'militia')]); ev = S.enter(e)
  check('decks: then the other', ev.view.type === 'purge' && ev.view.n === 2 && ev.view.deckName === 'Today' && ev.view.deck.length === 4)
  e = S.purge(e, ev.view.deck.slice(0, 2).map(x => x.tag))
  check('decks: each purge pile is its own', !e.pending && e.deck.length === 2 && e.purged.length === 1 && e.decks.now.deck.length === 2 && e.decks.now.purged.length === 2)
  const back2 = S.apply(e, [{ resetDeck: 'now' }, { resetDeck: 'main' }])
  check('decks: restarting a deck puts it back to its list', back2.deck.length === 3 && back2.purged.length === 0 && !back2.decks.now && back2.notes.join() === 'Today is back to how it started,Main deck is back to how it started', back2.notes)
  check('decks: the size check looks at the deck in use, or the one named', S.cond(a, { what: 'deck', op: '=', value: 3 }) && S.cond(a, { what: 'deck', op: '=', value: 4, deck: 'now' }) && S.cond(b, { what: 'deck', op: '=', value: 3, deck: 'main' }))
  const t2 = S.enter(S.begin(c2, 1, { CARDS, node: 'b', state: { deck: ['hawk', 'hawk'], deckId: 'now' } })).state
  check('decks: a test run uses the right deck', t2.deckId === 'now' && ids2(t2.deck) === 'hawk,hawk' && t2.decks.main.deck.length === 3)
  const broke = two(); broke.nodes.a.playerDeck = 'zz'; broke.nodes.a.win.effects = [{ card: 'voter', deck: 'zz' }]; broke.decks[0].cards = []
  const said = D.validate(broke, CARDS)
  check('decks: warnings for a deck that is gone and an empty deck', said.some(q => q.node === 'a' && q.path === 'playerDeck') && said.some(q => q.node === 'a' && /deck that is gone/.test(q.msg)) && said.some(q => q.node === null && q.path === 'decks' && q.level === 'error'), said)
  check('decks: an unknown deck plays with the main one', S.enter(S.begin(broke, 1, { CARDS })).state.deckId === 'main')
  check('decks: every mention is found', D.deckRefs(two(), 'now') === 1 && D.deckRefs(broke, 'zz') === 2)

  // ---------- puzzle boxes ----------
  const builtin = D.builtinPuzzles()[0]
  const pz = () => {
    const c = { v: 2, start: { deck: ['protestor', 'voter', 'militia'], money: 1, node: 'p' }, story: { opening: [] }, lives: 0, counters: ['Trust'], nodes: {} }
    c.nodes.p = { ...D.newNode('puzzle'), title: 'Locked door', intro: ['Solve this.'], puzzle: { from: 'builtin', id: builtin.id } }
    for (const id of ['good', 'bad']) c.nodes[id] = { ...D.newNode('end'), title: id, text: [id] }
    c.nodes.p.win = { to: 'good', effects: [pts('Fascist'), { money: 2 }] }
    c.nodes.p.lose = { mode: 'go', to: 'bad', effects: [{ counter: { name: 'Trust', n: 1 } }] }
    return c
  }
  const enterAt = c => S.enter(S.begin(c, 4, { CARDS })).state
  let c1 = pz(), p0 = enterAt(c1)
  check('puzzle: a new box can be given up, so it can fail', D.newNode('puzzle').canSkip === true && D.canFail(c1.nodes.p) && D.validate(c1, CARDS).length === 0, D.validate(c1, CARDS))
  check('puzzle: two ways out', D.outs(c1.nodes.p).map(o => o.key).join() === 'win,lose' && D.puzzleOf(c1.nodes.p).name === builtin.title)
  check('puzzle: the view says how many tries are left', S.enter(p0).view.type === 'puzzle' && S.enter(p0).view.left === null)
  let done1 = S.enter(S.puzzleDone(p0, { solved: true, minutes: 3 }))
  check('puzzle solved: its own way, effects after it, deck untouched, no turns or losses', done1.view.id === 'good' && done1.state.money === 3 && done1.state.points.Fascist === 1 && done1.state.losses === 0 && done1.state.turns === 0 && done1.state.won === 0 && done1.state.minutes === 3 && json(done1.state.deck) === json(p0.deck) && done1.state.history[0].type === 'puzzle' && done1.state.history[0].won)
  check('puzzle: with no limit a failed try changes nothing', (() => { const x = S.puzzleDone(p0, { solved: false }); return x.node === 'p' && x.tries === 1 && x.money === 1 && x.losses === 0 && !x.history.length })())
  let up = S.enter(S.puzzleDone(p0, { gaveUp: true }))
  check('puzzle given up: the other way, no loss counted unless asked', up.view.id === 'bad' && up.state.counters.Trust === 1 && up.state.losses === 0 && up.state.history[0].won === false)
  c1 = pz(); c1.nodes.p.tries = 2; c1.nodes.p.countLoss = true; c1.nodes.p.canSkip = false; p0 = enterAt(c1)
  check('puzzle: no "Give up" means giving up does nothing', S.puzzleDone(p0, { gaveUp: true }) === p0 && S.enter(p0).view.left === 2)
  const once = S.enter(S.puzzleDone(p0, { solved: false }))
  check('puzzle: one try gone, still there, kept through entering again', once.view.type === 'puzzle' && once.view.left === 1 && once.state.losses === 0 && json(S.enter(once.state).state) === json(once.state))
  const second = S.enter(S.puzzleDone(once.state, { solved: false }))
  check('puzzle: the last try fails it, and counts as one loss when asked', second.view.id === 'bad' && second.state.losses === 1)
  c1 = pz(); c1.nodes.p.tries = 1; c1.nodes.p.lose = { mode: 'life', to: null, effects: [{ money: 1 }] }; c1.lives = 2; p0 = enterAt(c1)
  let life = S.puzzleDone(p0, { solved: false })
  check('puzzle: failing costs a life and it is there again with its tries', life.node === 'p' && life.lives === 1 && life.tries === 0 && life.notice.type === 'life' && life.money === 2 && S.enter(life).view.left === 1)
  life = S.puzzleDone(life, { solved: false })
  check('puzzle: the last life goes back to the start', life.node === 'p' && life.lives === 2 && life.money === 1 && life.notice.type === 'checkpoint')
  c1.lives = 0; p0 = enterAt(c1)
  check('puzzle: lives off, a failure is just another try', (() => { const x = S.puzzleDone(p0, { solved: false }); return x.node === 'p' && x.tries === 0 && x.money === 2 })())

  // custom puzzles, checks, files
  c1 = pz(); c1.nodes.p.puzzle = { from: 'custom', position: D.clone(builtin.position), name: 'Mine', hint: 'h', solved: true }
  check('puzzle: a custom one carries its position through export and import', (() => { const x = D.importJson(D.exportJson(c1)); return json(x.nodes.p.puzzle) === json(c1.nodes.p.puzzle) && D.puzzleOf(x.nodes.p).name === 'Mine' && D.validate(x, CARDS).length === 0 })())
  const says = (change, level) => { const x = pz(); x.nodes.p.puzzle = D.clone(c1.nodes.p.puzzle); change(x.nodes.p); return D.validate(x, CARDS).filter(q => q.node === 'p' && q.level === level).map(q => q.msg).join(' ') }
  check('validate: no puzzle', /no puzzle yet/.test(says(n => { n.puzzle = null }, 'error')))
  check('validate: a built-in one that is gone', /missing/.test(says(n => { n.puzzle = { from: 'builtin', id: 'no-such' } }, 'error')))
  check('validate: old rules', /old rules/.test(says(n => { n.puzzle.position.rules = 1 }, 'warn')))
  check('validate: no points to win', /no points to win/.test(says(n => { delete n.puzzle.position.vpTarget }, 'error')))
  check('validate: never won', /nobody has won/.test(says(n => { n.puzzle.solved = false }, 'warn')))
  check('validate: it can fail and there is nowhere to go', /Failing it goes nowhere/.test(says(n => { n.lose.to = null }, 'warn')))
  check('validate: no way to fail, no way to nag about', (() => { const x = pz(); x.nodes.p.canSkip = false; x.nodes.p.lose.to = null; const got = D.validate(x, CARDS); return !got.some(q => /Failing/.test(q.msg)) && got.some(q => q.node === 'bad' && /Nothing leads/.test(q.msg)) })())
  const ways = pz(); ways.nodes.p.canSkip = false; ways.nodes.p.lose.to = null
  D.setOut(ways.nodes.p, 'lose', 'bad'); D.setOut(ways.nodes.p, 'lose', null)
  check('puzzle: disconnecting the loss leaves it "go somewhere"', ways.nodes.p.lose.mode === 'go' && ways.nodes.p.lose.to === null)
  check('puzzle: with one way on, what follows is shown', S.oneWay(ways.nodes.p) === 'good' && S.oneWay(pz().nodes.p) === undefined)

  // ---------- every path of Jim's story (a draft that comes with the game) ----------
  {
  const jim = D.migrate(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'campaign', 'drafts', 'jims-story.json'), 'utf8')).data)
  check('jim: no problems, three lives, two decks, no box left to fill in', D.validate(jim, CARDS).length === 0 && jim.lives === 3 && jim.story.opening.length === 0 && D.playerDecks(jim).map(d => d.name).join() === 'Main deck,Present deck' && !/to fill in/i.test(json(jim)), D.validate(jim, CARDS))
  const fights = Object.entries(jim.nodes).filter(([, x]) => x.type === 'fight')
  const LOSE = 'You keep on fucking up. You need to be more efficient. RESTART THIS RUN.'
  check('jim: every fight has the losing line and a lasting Conspiracy point; only "Run for election" leads elsewhere', fights.length === 14
    && fights.every(([id, x]) => x.lines.lose === LOSE && x.lose.mode === (id === 'bots' ? 'go' : 'life') && x.lose.effects.some(e => e.points?.faction === 'Conspiracy' && e.points.n === 1 && e.keep)))
  check('jim: checkpoints are Washington, the act 2 and act 3 fights and the finals', fights.filter(([, x]) => x.checkpoint).map(([id]) => id).sort().join() === 'bots,final-incumbent,final-jim,final-leader,jackson,jqa,madison,monroe,tyler,van-buren,washington')
  check('jim: titles say Present or Simulation', Object.values(jim.nodes).every(x => x.type === 'branch' || x.type === 'end' || /^(Present|Simulation): /.test(x.title)))
  check('jim: a narrated scene has its own name at the top of the window', Object.values(jim.nodes).every(x => x.type !== 'scene' || x.speaker || x.heading))
  check('jim: the pictures are in the game', Object.values(jim.nodes).every(x => ['image', 'portrait'].every(k => !x[k] || fs.existsSync(path.join(root, x[k])))))

  // play on until something is asked of the player; scenes without choices are clicked through
  const seenAll = new Set()
  const upTo = (st, seen) => {
    for (let guard = 0; guard < 80; guard++) {
      const got = S.enter(st)
      if (got.view.type === 'purge') { st = S.purge(got.state, [got.view.deck[0].tag]); continue }
      seen?.push(got.view.id); seenAll.add(got.view.id)
      if (got.view.type !== 'scene' || got.view.node.choices.length) return got
      st = S.choose(got.state, -1)
    }
    throw new Error('never stops')
  }
  const PAGE = { 'knows about the CPAP machine': 'page-cpap', 'knows about foreign money': 'page-foreign', 'knows about fascism': 'page-fascism' }
  // a choice, reading up on it first when it is locked
  const pick = (got, i, seen) => {
    let st = got.state
    const flag = got.view.node.choices[i].if?.what?.slice(5)
    if (flag && !st.flags.includes(flag)) st = S.readPage(st, PAGE[flag]).state
    const next = S.choose(st, i)
    if (next === st) throw new Error('cannot choose ' + i + ' at ' + got.view.id)
    return upTo(next, seen)
  }
  const fight = (got, won, seen, turns) => upTo(S.fightDone(got.state, { ...res(got.state, won), turns: turns ?? 4 }), seen)
  // one whole run by a plan; lose = { box: how often it is lost first }
  const BUG = { bots: 0, botsLose: 0, working: 1, wire: 2 }
  function run(p, seed = 5) {
    const seen = [], lose = { ...(p.lose || {}) }, took = []
    let got = upTo(S.begin(jim, seed, { CARDS }), seen)
    for (let guard = 0; guard < 80 && got.view.type !== 'end'; guard++) {
      const id = got.view.id, v = got.view
      if (v.type === 'fight') {
        let won = true
        if (lose[id] > 0) { lose[id]--; won = false }
        if (id === 'bots' && p.bug === 'botsLose') won = false
        if (won || id === 'bots') took.push({ id, round: v.round, state: got.state })
        got = fight(got, won, seen, p.turns)
      } else if (v.type === 'scene') {
        const i = id === 'should-run' ? p.help : id === 'bug' ? BUG[p.bug] : id === 'shut-off' ? p.shut : id.startsWith('becoming') ? p.becoming : id.startsWith('week') ? p.week : id.startsWith('overworked') ? p.tired : 0
        got = pick(got, i, seen)
      } else throw new Error('stuck at ' + id + ' ' + v.type)
    }
    return { got, seen, took, end: got.view.id }
  }

  // ---------- act 1 and the bug ----------
  const toBug = help => {
    const seen = []
    let got = upTo(S.begin(jim, 11, { CARDS }), seen)
    got = fight(fight(got, true, seen), true, seen)
    check('jim: Jim asks after Adams', got.view.id === 'should-run' && got.view.node.speaker === 'Jim', seen)
    got = pick(got, help, seen)
    const want = help ? 'harrison' : 'jefferson'
    check(`jim: ${help ? 'running yourself' : 'helping him'} leads to ${want}`, got.view.id === want && got.state.flags.includes(help ? 'you are the candidate' : 'helping Jim') && seen.at(-2) === (help ? 'says-you' : 'says-yes'), seen)
    return { got: fight(got, true, seen), seen }
  }
  const [a, b] = [jim.nodes.jefferson, jim.nodes.harrison]
  check('jim: Jefferson and Harrison are the same fight in size and setting', a.vp === b.vp && a.turns === b.turns && a.brain === b.brain && json(a.features) === json(b.features) && a.deck.length === b.deck.length && json(a.shop) === json(b.shop) && json(a.pick) === json(b.pick))
  const w = toBug(0).got
  const spread = st => D.PATHS.map(f => st.points[f]).join()   // Corporate, Foreigner, Fascist, Conspiracy, Progressive
  {
    const c = S.choicesOf(w.state)
    check('jim: the bug has three ways, two locked until read about, each saying why', w.view.id === 'bug' && c.length === 3 && !c[0].ok && c[1].ok && !c[2].ok && c[0].reason === 'Look up his machine on the internet first.' && c[2].reason === 'Find out how foreign money works first.', c)
    const d = S.desktop(w.state)
    check('jim: online, with every window', d.apps.map(x => x.id).join() === 'webcam,prompt,map,internet,chat' && d.chats.length === 1, d.apps)
    const found = t => S.search(w.state, t).map(r => r.title).join()
    check('jim: the searches', found('cpac') === 'CPAC,CPAP machine' && found('cpap').startsWith('CPAP machine') && found('foreign money') === 'Foreign contribution' && found('campaign finance').startsWith('Foreign contribution')
      && ['campaign', 'strategy', 'how to win', 'president'].every(t => found(t).startsWith('Presidential campaign')) && ['fascism', 'fascist', 'hitler', 'mussolini', 'dictator'].every(t => found(t) === 'Fascism') && ['robot', 'ai', 'bot'].every(t => found(t) === 'Robot'),
      ['cpac', 'campaign finance', 'president', 'ai'].map(found))
    const paid = S.readPage(w.state, 'page-campaign')
    check('jim: reading about campaigns pays 1, once', paid.state.money === w.state.money + 1 && S.readPage(paid.state, 'page-campaign').state === paid.state)
    let st = S.readPage(w.state, 'page-foreign').state
    check('jim: reading about foreign money opens that way only', S.choicesOf(st).map(x => x.ok).join() === 'false,true,true')
    st = S.readPage(st, 'page-cpap').state
    check('jim: and the machine opens the hack', S.choicesOf(st).every(x => x.ok))
    const talk = S.openChat(w.state, 'chat-1')
    const after = S.enter(S.choose(talk.state, 0))
    const back = S.enter(S.choose(after.state, -1))
    check('jim: the other bots talk and the story stays at the bug', talk.view.id === 'chat-bots' && talk.view.node.text.length === 7 && after.view.id === 'chat-vote' && back.view.id === 'bug' && !back.state.chat, [talk.view.id, after.view.id, back.view.id])
    seenAll.add('chat-bots'); seenAll.add('chat-vote')
  }

  // ---------- every branch: each way through, to an ending ----------
  const ends = new Map(), runs = []
  for (const help of [0, 1]) for (const bug of ['bots', 'botsLose', 'working', 'wire']) for (const shut of bug === 'botsLose' ? [0, 1] : [0])
    for (let becoming = 0; becoming < 4; becoming++) for (let week = 0; week < 4; week++)
      for (const [lose, tired] of [[{}, 0], [{ washington: 2, 'van-buren': 1, tyler: 1, jackson: 1, madison: 1 }, 0], [{ washington: 2, 'van-buren': 1, tyler: 1, jackson: 1, madison: 1 }, 1]])
        for (const turns of [4, 6, 11]) {
          const plan = { help, bug, shut, becoming, week, lose, tired, turns }
          const r = run(plan)
          runs.push([plan, r])
          if (!ends.has(r.end)) ends.set(r.end, plan)
        }
  const endings = Object.keys(jim.nodes).filter(id => jim.nodes[id].type === 'end')
  check(`jim: ${runs.length} runs all end at an ending`, runs.every(([, r]) => r.got.view.type === 'end'))
  check('jim: every ending is reached', endings.length === 15 && endings.every(id => ends.has(id)), endings.filter(id => !ends.has(id)))
  const unseen = Object.keys(jim.nodes).filter(id => jim.nodes[id].type !== 'branch' && !seenAll.has(id))
  check('jim: every box is reached', !unseen.length, unseen)
  check('jim: six fights in a run', runs.every(([p, r]) => r.took.length === 6), runs[0][1].took.map(t => t.id))
  check('jim: the act 2 fight follows the bug', runs.every(([p, r]) => r.took[3].id === { bots: 'bots', botsLose: 'bots', working: 'jqa', wire: 'monroe' }[p.bug]))
  check('jim: the act 3 president follows the top path, Conspiracy not counted', runs.every(([, r]) => {
    const t = r.took.find(x => ['van-buren', 'tyler', 'jackson', 'madison'].includes(x.id))
    const top = S.topPath(t.state, 'Conspiracy')
    return t.id === ({ Corporate: 'van-buren', Foreigner: 'tyler', Fascist: 'jackson' }[top] || 'madison')
  }))
  check('jim: who you face at the end', runs.every(([, r]) => {
    const t = r.took.at(-1), f = t.state.flags
    return t.id === (f.includes('you are the candidate') && !f.includes('Jim is gone') ? 'final-jim' : f.includes('fascist state') ? 'final-leader' : 'final-incumbent')
  }))
  check('jim: the present situations fit what happened', runs.every(([p, r]) => {
    const k = p.bug === 'bots' ? 'gone' : p.bug === 'botsLose' ? 'fascist' : 'jim'
    return r.seen.includes('becoming-' + k) && r.seen.includes('week-' + k)
  }))
  check('jim: "Overworked" only after three losses, in the right voice', runs.every(([p, r]) => {
    const got = r.seen.filter(id => id.startsWith('overworked'))
    return p.lose.washington ? got.join() === (p.bug === 'bots' ? 'overworked-log' : 'overworked-jim') : p.bug === 'botsLose' || !got.length
  }))
  check('jim: time limits: over 70 turns too slow, 40 or fewer fast, else took your time', runs.every(([, r]) => {
    const turns = r.got.state.turns
    return turns > 70 ? r.end.startsWith('end-slow') : turns <= 40 ? r.seen.includes('fast') : r.seen.includes('slow')
  }) && ['fast', 'slow', 'end-slow-jim', 'end-slow-gone'].every(id => seenAll.has(id)))
  for (const [turns, box] of [[40, 'fast'], [41, 'slow'], [70, 'slow'], [71, 'end-slow-jim']]) {
    const r = run({ help: 0, bug: 'working', becoming: 0, week: 0, turns: 1 })
    const at = S.enter(S.begin(jim, 1, { CARDS, node: 'how-long', state: { turns } }))
    check(`jim: ${turns} turns goes to ${box}`, at.view.id === box, [at.view.id, r.end])
  }
  // the decks and the shops
  const lastDeck = runs[0][1].took.at(-1).state
  check('jim: the final is played with the Present deck of eleven', lastDeck.deckId === 'present' && lastDeck.deck.length >= 11 && ['intern', 'silence', 'rally', 'dark-money'].every(id => lastDeck.deck.some(c => c.id === id)) && !lastDeck.deck.some(c => c.id === 'militia'), lastDeck.deck.map(c => c.id))
  {
    let checked = 0, duals = 0
    const bad = []
    for (let seed = 1; seed <= 40; seed++) {
      const r = run({ help: 0, bug: 'working', becoming: 2, week: 2, turns: 4 }, seed)
      for (const t of r.took.filter(x => ['jackson', 'madison', 'van-buren', 'tyler', 'final-incumbent'].includes(x.id))) {
        const fixed = jim.nodes[t.id].shop.filter(s => typeof s.card === 'string').length
        for (const s of t.round.shop.slice(fixed)) {
          checked++
          const f = CARDS[s.id].factions
          if (f.includes('Corporate') && f.includes('Fascist')) duals++
          if (!f.includes('Corporate') && !f.includes('Fascist')) bad.push(s.id)
        }
      }
    }
    check('jim: after Corporate and Fascist the path slots offer only those, duals too', checked > 200 && duals > 0 && !bad.length, [checked, duals, bad])
  }
  // losses: the Conspiracy points outlast the retry and the checkpoint
  {
    let got = upTo(S.begin(jim, 12, { CARDS }))
    got = fight(got, false)
    check('jim: a loss costs a life, gives a Conspiracy point and the next bot', got.view.id === 'washington' && got.state.lives === 2 && got.state.points.Conspiracy === 1 && got.state.losses === 1, spread(got.state))
    got = fight(got, false)
    check('jim: the point stays through the retry', got.state.points.Conspiracy === 2 && got.state.lives === 1)
    got = fight(got, false)
    check('jim: three losses go back to the checkpoint and keep all three', got.view.id === 'washington' && got.state.lives === 3 && got.state.notice.type === 'checkpoint' && spread(got.state) === '0,0,0,3,0', spread(got.state))
    got = fight(fight(got, true), true)
    got = pick(got, 0)
    for (let i = 0; i < 3; i++) got = fight(got, false)
    check('jim: from Jefferson the checkpoint is Washington, points kept, path points undone', got.view.id === 'washington' && spread(got.state) === '0,0,0,6,0' && got.state.losses === 6, [got.view.id, spread(got.state)])
    let act3 = upTo(S.begin(jim, 12, { CARDS, node: 'jackson' }))
    for (let i = 0; i < 3; i++) act3 = fight(act3, false)
    check('jim: an act 3 fight is its own checkpoint', act3.view.id === 'jackson' && act3.state.lives === 3 && act3.state.points.Conspiracy === 3 && act3.state.notice.type === 'checkpoint')
    check('jim: the lost life is said in the story\'s words', jim.lifeText === 'You were deleted. A new bot takes your place.' && jim.outText === 'Three bots deleted. Back to the checkpoint.')
    const lostBots = upTo(S.fightDone(upTo(S.begin(jim, 3, { CARDS, node: 'bots' })).state, { ...res(upTo(S.begin(jim, 3, { CARDS, node: 'bots' })).state, false), turns: 3 }))
    check('jim: losing the election shuts you off, no life lost', lostBots.view.id === 'shut-off' && lostBots.state.lives === 3 && lostBots.state.losses === 1 && lostBots.state.points.Conspiracy === 1)
  }
  }

  // ---------- changes that stay after a restart, and a top path leaving one out ----------
  {
    const pts = (f, keep) => ({ points: { faction: f, n: 1 }, ...(keep ? { keep: true } : {}) })
    const d = { v: 2, start: { deck: ['protestor', 'voter', 'militia'], money: 0, node: 'f' }, story: { opening: [] }, lives: 2, counters: ['Trust'],
      nodes: { f: { ...D.newNode('fight'), checkpoint: true, win: { to: 'e', effects: [] }, lose: { mode: 'life', to: null, effects: [pts('Fascist'), pts('Conspiracy', true), { money: 2, keep: true }, { flag: 'sad', keep: true }, { counter: { name: 'Trust', n: 1 }, keep: true }] } },
        e: { ...D.newNode('end'), text: ['x'] } } }
    let st = S.enter(S.begin(D.migrate(d), 1, { CARDS })).state
    const lose = () => { st = S.enter(S.fightDone(st, { won: false, turns: 1, minutes: 0 })).state }
    lose(); lose(); lose()
    check('keep: what is marked adds up over retries and a checkpoint, the rest is taken back', st.points.Conspiracy === 3 && st.money === 6 && st.counters.Trust === 3 && st.flags.join() === 'sad' && st.points.Fascist === 1, [st.points, st.money, st.counters, st.flags])
    const saved = S.attach(json(st) && JSON.parse(json(st)), st.data, CARDS)
    check('keep: a saved game holds it', S.enter(saved).state.points.Conspiracy === 3)
    d.lives = 0
    for (const e of d.nodes.f.lose.effects) delete e.keep
    d.nodes.f.lose.mode = 'retry'
    st = S.enter(S.begin(D.migrate(d), 1, { CARDS })).state; lose(); lose()
    check('keep: without it a retry takes the change back, as before', st.points.Conspiracy === 1 && st.money === 2, [st.points, st.money])
    const s = S.begin(D.migrate(d), 1, { CARDS, state: { points: { Conspiracy: 5, Corporate: 2 } } })
    check('top: may leave one faction out', !S.cond(s, { what: 'top', op: '=', value: 'Corporate' }) && S.cond(s, { what: 'top', op: '=', value: 'Corporate', except: 'Conspiracy' }) && /not counting Conspiracy/.test(D.describeCond({ what: 'top', op: '=', value: 'Corporate', except: 'Conspiracy' })))
    const m = D.migrate(d)
    check('a campaign without the new settings gets none', !('lifeText' in m) && !('outText' in m) && !Object.values(m.nodes).some(n => 'heading' in n || 'kicker' in n))
  }

  // ---------- rooms and unlocks ----------
  {
    const flag = (name, off) => (off ? { flag: name, off: true } : { flag: name })
    const unlocked = (name, v = 1) => ({ what: 'flag:' + name, op: '=', value: v })
    const thing = (id, to, more) => ({ id, kind: 'other', label: id, box: [0.1, 0.1, 0.2, 0.2], if: null, hide: false, once: false, to, effects: [], ...more })
    const talk = { ...D.newNode('scene'), title: 'Hack', text: [{ text: 'In.', speaker: 'Bot' }], style: 'terminal', next: { to: 'room:den', effects: [] } }
    const fightNode = { ...D.newNode('fight'), checkpoint: true, win: { to: 'room:den', effects: [] }, lose: { mode: 'go', to: 'room:den', effects: [flag('lost')] } }
    const made = { v: 2, start: { deck: ['protestor', 'voter', 'militia'], money: 0, node: 'room:den' }, story: { opening: [] }, lives: 2, counters: [],
      nodes: { hack: talk, fight: fightNode, far: { ...D.newNode('end'), title: 'Secret ending', text: ['x'] } },
      rooms: { den: { name: 'Den', picture: null, x: 0, y: 0, objects: [
        thing('computer', 'hack', { once: true, effects: [flag('online')] }),
        thing('cpap', 'far', { if: unlocked('online') }),
        thing('vent', 'far', { if: unlocked('online'), hide: true }),
        thing('door', 'fight'),
        thing('tv', 'screen:internet', { effects: [flag('tv')] }),
        thing('off', 'room:den', { if: unlocked('tv'), effects: [flag('tv', true)] }),
        thing('bed', null, { if: unlocked('tv', 0) }),
      ] } } }
    check('rooms: a made-up one is clean but for the thing that goes nowhere', D.validate(made, CARDS).map(p => p.node + ' ' + p.path).join() === 'room:den obj:bed', D.validate(made, CARDS))
    check('rooms: migrate keeps them and is stable', json(D.migrate(D.migrate(made))) === json(D.migrate(made)) && D.migrate(made).rooms.den.objects.length === 7 && json(D.importJson(D.exportJson(D.migrate(made)))) === json(D.migrate(made)))
    check('rooms: a campaign without rooms gets none, no scene style', D.migrate(shipped).rooms === undefined && !Object.values(D.migrate(shipped).nodes).some(n => 'style' in n))
    const open = v => v.view.objects.map(o => o.id + (o.open ? '' : '-')).join()
    let r = S.enter(S.begin(D.migrate(made), 3, { CARDS }))
    check('rooms: a room can be the start; locked greyed with a reason, hidden left out', r.view.type === 'room' && r.view.id === 'room:den' && open(r) === 'computer,cpap-,door,tv,off-,bed' && /online/.test(r.view.objects[1].reason), [r.view.type, open(r), r.view.objects])
    check('rooms: a locked or unknown thing does nothing', S.use(r.state, 'cpap') === r.state && S.use(r.state, 'vent') === r.state && S.use(r.state, 'nope') === r.state && S.choose(r.state, 0) === r.state)
    check('rooms: nothing ahead of a room', S.ahead(r.state).length === 0)
    const before = json(r.state)
    let tv = S.enter(S.use(r.state, 'tv'))
    check('rooms: a screen leaves the story where it is, its effects happen, silently', tv.view.type === 'room' && tv.state.node === 'room:den' && tv.state.history.length === 0 && tv.state.flags.join() === 'tv' && tv.state.notes.length === 0 && open(tv).includes('off,'), [tv.state.flags, open(tv)])
    check('rooms: the state given is left alone', json(r.state) === before)
    tv = S.enter(S.use(tv.state, 'off'))
    check('rooms: lock again, and "is not unlocked" opens', tv.state.flags.length === 0 && tv.state.node === 'room:den' && /bed/.test(open(tv)) && !/bed-/.test(open(tv)), open(tv))
    const hack = S.enter(S.use(tv.state, 'computer'))
    check('rooms: a thing leads on; only the next stop is ahead, not what follows', hack.view.type === 'scene' && hack.state.flags.join() === 'online' && S.ahead(hack.state).map(a => a.id).join() === 'room:den', [hack.view.type, S.ahead(hack.state).map(a => a.id)])
    const back = S.enter(S.choose(hack.state, -1))
    check('rooms: back in the room the unlock has opened things, and "only once" is gone', back.view.type === 'room' && open(back) === 'cpap,vent,door,tv,off-,bed', open(back))
    const saved = S.attach(JSON.parse(json(back.state)), back.state.data, CARDS)
    check('rooms: a saved game resumes in the room', S.enter(saved).view.type === 'room' && open(S.enter(saved)) === open(back))
    // a checkpoint gives back the unlocks and used things as they were there
    let f = S.enter(S.use(back.state, 'door'))
    check('rooms: the door starts the fight', f.view.type === 'fight' && f.state.checkpoint.flags.join() === 'online' && f.state.checkpoint.used.length === 1)
    const cp = S.enter(S.fightDone(f.state, { won: false, turns: 3, minutes: 1 }))
    check('rooms: losing may lead back into the room with a new unlock', cp.view.type === 'room' && cp.state.flags.join() === 'online,lost', cp.state.flags)
    fightNode.lose = { mode: 'life', to: null, effects: [flag('lost')] }
    let l = S.enter(S.begin(D.migrate(made), 3, { CARDS }))
    l = S.enter(S.use(l.state, 'computer')); l = S.enter(S.choose(l.state, -1))
    l = S.enter(S.use(l.state, 'door'))
    for (let i = 0; i < 2; i++) l = S.enter(S.fightDone(l.state, { won: false, turns: 1, minutes: 0 }))
    check('rooms: a checkpoint restores unlocks and used things', l.state.notice?.type === 'checkpoint' && l.view.type === 'fight' && l.state.flags.join() === 'online' && l.state.used.join() === 'room:den|computer', [l.state.notice, l.state.flags, l.state.used])
    const rw = S.rewind(S.enter(S.fightDone(l.state, { won: true, turns: 1, minutes: 0, deck: l.state.deck, purged: [], money: 0 })).state, 0)
    check('rooms: a test run can start with unlocks on', open(S.enter(S.begin(D.migrate(made), 3, { CARDS, state: { flags: ['online'] } }))) === 'computer,cpap,vent,door,tv,off-,bed')

    const bad = D.clone(made)
    bad.rooms.den.objects = [thing('a', 'room:nowhere'), thing('b', 'far', { if: unlocked('never') }), thing('c', 'screen:chat')]
    bad.rooms.empty = { name: 'Empty', picture: null, x: 0, y: 0, objects: [] }
    bad.rooms.shut = { name: 'Shut', picture: null, x: 0, y: 0, objects: [thing('s', 'screen:map')] }
    bad.nodes.hack.next.to = 'room:empty'
    const msgs = D.validate(bad, CARDS).map(p => p.msg).join(' | ')
    check('rooms: validate names a gone room, an unlock never given, an empty room, rooms with no sure way out', /room that is gone/.test(msgs) && /Nothing unlocks "never"/.test(msgs) && /"Empty" has nothing to click/.test(msgs) && /"Shut" has no way out/.test(msgs), msgs)
    bad.rooms.den.objects = [thing('b', 'far', { if: unlocked('never') })]
    check('rooms: validate warns when every way out is conditional', /Every way out of "Den"/.test(D.validate(bad, CARDS).map(p => p.msg).join()))
  }

  // ---------- Jim's computer ----------
  {
    const flag = name => ({ flag: name }), unlocked = name => ({ what: 'flag:' + name, op: '=', value: 1 })
    const scene = (title, style, choices, next) => ({ type: 'scene', title, x: 0, y: 0, speaker: 'Bot', image: null, ...(style ? { style } : {}), text: [title], choices: choices || [], next: { to: next || null, effects: [] } })
    const fight = { ...D.newNode('fight'), title: 'Fight', checkpoint: true, win: { to: 'done', effects: [flag('online')] }, lose: { mode: 'retry', to: null, effects: [] } }
    const thing = (id, to) => ({ id, kind: 'other', label: id, box: [0.1, 0.1, 0.2, 0.2], if: null, hide: false, once: false, to, effects: [] })
    const made = { v: 2, start: { deck: ['protestor', 'voter', 'militia'], money: 0, node: 'f' }, story: { opening: [] }, lives: 2, counters: ['Trust'],
      nodes: { f: fight, done: { type: 'end', title: 'Done', x: 0, y: 0, text: ['Done.'], image: null, good: true },
        talk: scene('Talk', 'chat', [{ text: 'On', if: null, hide: false, to: 'talk2', effects: [flag('talked')] }, { text: 'Bye', if: null, hide: false, to: 'room:den', effects: [] }]),
        talk2: scene('Talk more', 'chat', [], null), away: scene('Away', 'chat', [], 'done') },
      rooms: { den: { name: 'Den', picture: null, x: 0, y: 0, objects: [thing('net', 'screen:internet'), thing('out', 'f')] } },
      desktop: { apps: [{ id: 'webcam', if: null }, { id: 'prompt', if: null }, { id: 'internet', if: unlocked('online') },
        { id: 'chat', if: unlocked('chatty'), chats: [{ id: 'c1', title: 'First bot', if: null, once: false, to: 'talk' }, { id: 'c2', title: 'Once bot', if: null, once: true, to: 'away' }] }, { id: 'map', if: null }],
        pages: [{ id: 'p1', title: 'Open page', image: null, body: ['Words.'], if: null, effects: [flag('chatty'), { counter: { name: 'Trust', n: 1 } }, { card: 'voter' }, { purge: { n: 1 } }] },
          { id: 'p2', title: 'Later page', image: null, body: ['More.'], if: unlocked('talked'), effects: [] }] } }
    const comp = D.migrate(made)
    check('computer: migrate keeps it, is stable and drops a purge from a page', json(D.migrate(comp)) === json(comp) && json(D.importJson(D.exportJson(comp))) === json(comp) && comp.desktop.pages[0].effects.length === 3, comp.desktop)
    check('computer: a campaign without one gets none', !('desktop' in D.migrate(shipped)))
    const plain = S.enter(S.begin(D.migrate(shipped), 1, { CARDS })).state
    check('computer: without one there is nothing at it', json(S.desktop(plain)) === json({ apps: [], pages: [], chats: [] }) && S.openChat(plain, 'c1').view === null && S.readPage(plain, 'p1').changed === false)
    check('computer: a made-up one is clean', D.validate(comp, CARDS).length === 0, D.validate(comp, CARDS))
    let s = S.enter(S.begin(comp, 4, { CARDS })).state
    let d = S.desktop(s)
    check('computer: only what is open shows, in order, the webcam on the first room', d.apps.map(a => a.id).join() === 'webcam,prompt,map' && d.apps[0].to === 'room:den' && !d.pages.length && !d.chats.length && d.apps.every(a => !a.fresh), d)
    s = S.apply(s, [flag('online')]); d = S.desktop(s)
    check('computer: an app appears after its unlock, marked new', d.apps.map(a => a.id).join() === 'webcam,prompt,internet,map' && d.apps[2].fresh && d.pages.map(p => p.id).join() === 'p1' && !d.pages[0].read, d)
    check('computer: opening an app takes nothing else with it', S.seeApp(s, 'map') !== s && S.seeApp(s, 'chat') === s)
    const r = S.readPage(s, 'p1')
    check('computer: reading a page gives its effects', r.changed && r.page.title === 'Open page' && r.state.counters.Trust === 1 && r.state.deck.length === 4 && r.state.flags.includes('chatty') && /Trust/.test(r.state.notes.join()), r.state.notes)
    const again = S.readPage(r.state, 'p1')
    check('computer: once only', !again.changed && again.page.id === 'p1' && again.state === r.state)
    check('computer: a page that is not open cannot be read', S.readPage(r.state, 'p2').page === null)
    check('computer: an opened app is no longer new', !S.desktop(S.seeApp(r.state, 'internet')).apps[2].fresh)
    s = r.state; d = S.desktop(s)
    check('computer: the chat appears, the page is read', d.apps.map(a => a.id).join() === 'webcam,prompt,internet,chat,map' && d.apps[3].fresh && d.chats.map(c => c.id).join() === 'c1,c2' && d.pages[0].read, d)
    // retry keeps what was read and given; a second loss does not give it twice
    s = S.readPage(S.enter(S.begin(comp, 4, { CARDS, state: { flags: ['online'] } })).state, 'p1').state
    const lose = st => S.enter(S.fightDone(st, { won: false, turns: 1, minutes: 0 })).state
    const l1 = lose(s), l2 = lose(l1)
    check('computer: playing the fight again does not unread, nor give twice', [l1, l2].every(x => S.desktop(x).pages[0].read && x.counters.Trust === 1 && x.deck.length === 4 && x.flags.includes('chatty')), [l1.read, l1.counters, l1.flags])
    const mode = D.clone(made); mode.nodes.f.lose = { mode: 'life', to: null, effects: [] }
    let q = S.enter(S.begin(D.migrate(mode), 4, { CARDS, state: { flags: ['online'] } })).state
    q = S.readPage(q, 'p1').state
    q = lose(q)
    check('computer: a lost life keeps what was read', S.desktop(q).pages[0].read && q.counters.Trust === 1)
    q = lose(q)
    check('computer: going back to a checkpoint restores what had been read then, and its effects', q.notice?.type === 'checkpoint' && !S.desktop(q).pages[0].read && q.counters.Trust === 0 && q.deck.length === 3 && !q.flags.includes('chatty'), [q.notice, q.read, q.counters])

    // a conversation that goes nowhere returns to where the player was
    const at = json([s.node, s.entered, s.round, s.history.length])
    let c = S.openChat(s, 'c1')
    check('chat: it opens its scene and the story stays put', c.view.type === 'scene' && c.view.id === 'talk' && c.view.chat === 'c1' && c.state.node === 'f' && S.enter(c.state).view.id === 'talk')
    c = S.enter(S.choose(c.state, 0))
    check('chat: a chat scene carries on the conversation, with its effects', c.view.id === 'talk2' && c.state.node === 'f' && c.state.flags.includes('talked'), c.view.id)
    c = S.enter(S.choose(c.state, -1))
    check('chat: ending with nothing returns to where the player was', c.view.type === 'fight' && !c.state.chat && json([c.state.node, c.state.entered, c.state.round, c.state.history.length]) === at)
    check('chat: it unlocked a later page', S.desktop(c.state).pages.map(p => p.id).join() === 'p1,p2' && S.desktop(c.state).chats[0].read)
    check('chat: and is kept after the fight is played again', lose(c.state).flags.includes('talked') && S.desktop(lose(c.state)).chats[0].read)
    // one that leads somewhere moves the story
    let m2 = S.openChat(c.state, 'c2')
    m2 = S.enter(S.choose(m2.state, -1))
    check('chat: leading somewhere moves the story there', m2.view.type === 'end' && m2.state.node === 'done' && !m2.state.chat && m2.state.history.at(-1).node === 'away')
    check('chat: "only once" is gone afterwards', S.desktop(m2.state).chats.map(x => x.id).join() === 'c1')

    // things in a room that open the computer are locked with their app
    const inRoom = S.enter(S.begin(comp, 4, { CARDS, node: 'room:den' }))
    check('computer: a locked app locks the thing that opens it', !inRoom.view.objects[0].open && /online/.test(inRoom.view.objects[0].reason) && S.use(inRoom.state, 'net') === inRoom.state)
    check('computer: and opens with it', S.thingsOf(S.apply(inRoom.state, [flag('online')]), 'room:den')[0].open && S.desktop(S.apply(inRoom.state, [flag('online')])).apps[0].to === 'room:den')
    const none = D.clone(made); delete none.desktop
    check('computer: without one such a thing is open, as before', S.enter(S.begin(D.migrate(none), 4, { CARDS, node: 'room:den' })).view.objects[0].open)

    const bad = D.clone(made)
    bad.desktop.apps[0].to = 'room:gone'
    bad.desktop.apps[2].if = unlocked('never')
    bad.desktop.apps[3].chats = [{ id: 'c1', title: '', to: 'nothing' }, { id: 'c2', title: 'Plain', to: 'plain' }]
    bad.nodes.plain = scene('Plain', null, [], null)
    bad.desktop.pages = [{ id: 'p1', title: '', body: [], if: unlocked('chatty'), effects: [] }, { id: 'p3', title: 'Uses it', body: ['x'], if: unlocked('page-flag'), effects: [flag('other')] }]
    const msgs = D.validate(bad, CARDS).map(p => p.msg).join(' | ')
    check('computer: validate names a gone room and scene, a scene not shown as chat, an empty page, an app that can never open', /room that is gone/.test(msgs) && /scene that is gone/.test(msgs) && /not shown as "Chat"/.test(msgs) && /Internet page 1 has no title/.test(msgs) && /Internet page 1 has no text/.test(msgs) && /internet app can never open/i.test(msgs) && /Nothing unlocks "page-flag"/.test(msgs), msgs)
    check('computer: a chat scene is reached through the computer, not warned about', !D.validate(comp, CARDS).length && D.validate(none, CARDS).some(p => p.node === 'talk' && /Nothing leads/.test(p.msg)))
    const giver = D.clone(made)
    giver.nodes.talk.choices[0].effects = []
    giver.desktop.pages[0].effects.push(flag('talked'))
    check('computer: a page counts as giving an unlock, and its unlocks are listed', !D.validate(giver, CARDS).some(p => /Nothing unlocks "talked"/.test(p.msg)) && D.flagNames(comp).join() === 'chatty,online,talked', [D.validate(giver, CARDS), D.flagNames(comp)])
  }

  // ---------- the internet: searching ----------
  {
    const unlocked = name => ({ what: 'flag:' + name, op: '=', value: 1 })
    const page = (id, title, more) => ({ id, title, image: null, body: ['About ' + title + '.'], if: null, effects: [], ...more })
    const made = { v: 2, start: { deck: ['protestor', 'voter', 'militia'], money: 0, node: 'e' }, story: { opening: [] }, lives: 0, counters: [],
      nodes: { e: { type: 'end', title: 'E', x: 0, y: 0, text: ['x'], image: null, good: true } },
      desktop: { apps: [{ id: 'internet', if: null }], site: { name: 'Botpedia', tagline: '' },
        searches: [
          { id: 's1', words: ['cats'], results: ['dog', 'cat'], if: null },
          { id: 's2', words: ['Caf\u00e9 cat', "bob's van"], results: ['cat', 'cafe'], if: null },
          { id: 's3', words: ['bats'], results: ['cart'], if: null },
          { id: 's4', words: ['cats'], results: ['secret'], if: unlocked('key') },
        ],
        pages: [page('dog', 'Dog'), page('cat', 'Cat', { links: ['dog', 'hidden'], facts: [{ name: 'Legs', value: '4' }], note: 'n', caption: 'c' }),
          page('cafe', 'Cafe', { body: ['# A heading', 'First words.'] }), page('cart', 'Cart'), page('secret', 'Secret'), page('hidden', 'Hidden', { if: unlocked('key'), effects: [{ flag: 'key' }] })] } }
    const net = D.migrate(made)
    check('internet: migrate keeps the site, searches, links, facts and notes, and is stable', json(D.migrate(net)) === json(net) && json(D.importJson(D.exportJson(net))) === json(net) && net.desktop.searches.length === 4 && net.desktop.pages[1].facts[0].value === '4' && net.desktop.site.name === 'Botpedia', net.desktop)
    check('internet: a campaign with pages and no searches gets none added', !('searches' in D.migrate({ ...made, desktop: { apps: made.desktop.apps, pages: [page('dog', 'Dog')] } }).desktop))
    let s = S.enter(S.begin(net, 3, { CARDS })).state
    const ids = (t, st = s) => S.search(st, t).map(r => r.id).join()
    check('internet: the words as whole words, any case, punctuation and accents aside', ids('CATS') === 'dog,cat,cart' && ids('  cafe   CAT!! ') === 'cat,cafe,dog' && ids('where is Bobs van?') === 'cat,cafe' && !ids('scatsman'), [ids('CATS'), ids('cafe cat'), ids('where is Bobs van?'), ids('scatsman')])
    check('internet: the start of the words, from three letters', ids('caf') === 'cat,cafe' && !ids('ca'), [ids('caf'), ids('ca')])
    check('internet: one typing mistake in a word of four letters or more', ids('kats') === 'dog,cat,cart' && ids('cafe cot') === '' && ids('cfae cat') === 'dog,cat,cafe' && ids('bats') === 'cart,dog,cat' && !ids('kets'), [ids('kats'), ids('cfae cat'), ids('bats')])
    check('internet: exact matches first, then the order they are listed in, no repeats', ids('cats cafe cat') === 'dog,cat,cafe,cart' && ids('bats') === 'cart,dog,cat', [ids('cats cafe cat'), ids('bats')])
    check('internet: a preview is the first line of text, not a heading', S.search(s, 'cafe cat')[1].preview === 'First words.' && S.search(s, 'cafe cat')[1].title === 'Cafe')
    check('internet: a search or page not allowed yet brings nothing', !S.desktop(s).pages.some(p => p.id === 'hidden') && !ids('cats').includes('secret') && ids('cats', S.apply(s, [{ flag: 'key' }])).includes('secret'))
    check('internet: nothing without the app', ids('cats', S.enter(S.begin(D.migrate({ ...made, desktop: { ...made.desktop, apps: [] } }), 3, { CARDS })).state) === '')
    check('internet: pages to search for do not mark the icon', S.desktop(s).apps[0].fresh === false)
    check('internet: the name over it, and ours when none is given', D.siteOf(net).name === 'Botpedia' && D.siteOf(net).tagline === '' && D.siteOf({}).name === 'Robopedia' && !!D.siteOf({}).tagline)
    check('internet: headings', json(D.blocksOf(['Intro.', '# One', '# Two\nText under it.'])) === json([{ text: 'Intro.' }, { head: 'One' }, { head: 'Two' }, { text: 'Text under it.' }]))
    const msgs = () => D.validate(bad, CARDS).map(p => p.msg).join(' | ')
    const bad = D.clone(made)
    bad.desktop.searches = [{ id: 's1', words: [], results: ['dog'] }, { id: 's2', words: ['x'], results: [] }, { id: 's3', words: ['y'], results: ['gone'] }]
    bad.desktop.pages = [page('dog', 'Dog', { links: ['away'] }), page('cat', 'Cat')]
    const m = msgs()
    check('internet: validate names a search without words or links, a missing page and a page nobody can find', /Search 1 has no words/.test(m) && /"x" has no links/.test(m) && /"y" brings up a page that is gone/.test(m) && /"Dog" links to a page that is gone/.test(m) && /"Dog": the player can't find/.test(m) && /"Cat": the player can't find/.test(m), m)
    const fine = D.validate(net, CARDS).map(p => p.msg)
    check('internet: a page reached only by a link is found', fine.join() === '', fine)
    const why = D.migrate({ ...made, nodes: { e: { type: 'scene', title: 'S', x: 0, y: 0, speaker: '', image: null, text: ['x'], choices: [{ text: 'a', if: unlocked('key'), hide: false, to: 'e', effects: [], why: 'Own words.' }, { text: 'b', if: unlocked('key'), hide: false, to: 'e', effects: [] }], next: { to: null, effects: [] } } } })
    const got = S.enter(S.begin(why, 1, { CARDS })).view.choices
    check('internet: a locked choice can say why in its own words', got[0].reason === 'Own words.' && /key/.test(got[1].reason), got)
  }

  // ---------- the webcam without a picture ----------
  {
    const data = JSON.parse(fs.readFileSync(path.join(root, 'ui', 'src', 'campaign', 'drafts', 'jims-story.json'), 'utf8')).data
    const jim = D.migrate(data), s = S.begin(jim, 1, { CARDS })
    check("webcam: Jim's story goes dark after \"Jim is gone\", set on the way into that scene", jim.desktop.webcamDarkAfter === 'Jim is gone' && jim.nodes.bots.win.effects.some(e => e.flag === 'Jim is gone'), jim.desktop.webcamDarkAfter)
    check('webcam: lit until then, dark from then on', !S.webcamDark(s) && S.webcamDark(S.apply(s, [{ flag: 'Jim is gone' }])))
    const plain = D.clone(data); delete plain.desktop.webcamDarkAfter
    check('webcam: a campaign without the option keeps its picture and gets no option', !('webcamDarkAfter' in D.migrate(plain).desktop) && !S.webcamDark(S.apply(S.begin(D.migrate(plain), 1, { CARDS }), [{ flag: 'Jim is gone' }])))
  }

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
}
main().catch(e => { console.error(e); process.exit(1) })
