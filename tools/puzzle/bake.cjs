'use strict'
// Authoring tool. A puzzle is written as "what was laid this turn"; this lays those cards face down in the real engine, lets the
// real Reveal resolve every when-played trigger (popularity, bonuses, Entrenched N, enter abilities), and freezes the result.
const S = require('./solver.cjs')

const split = s => (s || '').split(' ').filter(Boolean)
const KEEP = ['votes', 'atkMod', 'entX', 'campVotes', 'campGot', 'vLost', 'keep', 'activated', 'acts', 'usedAct', 'vars', 'extraFac', 'extraFacTurn', 'cants', 'onceR']

// q: {vp, ovp, pop, opop, money, cls, hand, discard, purged, pres, target, d:[{me,them,corps,policy}], answers:[label starts], state:{}}
async function bake(q) {
  const base = { id: 'bake', position: { phase: 'Activate', round: 5, president: q.pres || 0, vpTarget: q.target || 12, districts: [0, 1, 2].map(i => ({ policy: ((q.d || [])[i] || {}).policy || 0, corps: ((q.d || [])[i] || {}).corps || [] })),
    shop: q.shop || [], shopDeck: q.shopDeck || [],
    players: [{ vp: q.vp, pop: q.pop || 0, money: q.money || 0, hand: split(q.hand), discard: split(q.discard), purged: split(q.purged), classified: split(q.cls) },
      { vp: q.ovp || 0, pop: q.opop || 0, discard: split(q.odiscard), purged: split(q.opurged) }] } }
  const layThem = g => {
    g.districts.forEach((D, i) => {
      const d = (q.d || [])[i] || {}
      for (const [list, owner] of [[split(d.me), 0], [split(d.them), 1]]) for (const id of list) { const c = mk(id, owner); c.played = g.round; D.cards.push(c) }
    })
  }
  S.start(base, 1, layThem)
  let d = await S.next(); const answers = (q.answers || []).slice(); let guard = 0
  while (!d.done && d.type !== 'activate' && guard++ < 30) {
    let o
    if (answers.length) { o = d.options.find(o => o.label.startsWith(answers[0])); if (o) answers.shift() }
    o = o || d.options.find(o => o.kind === 'pass') || d.options[0]
    o.run(); d = await S.next()
  }
  if (d.done) throw new Error('the turn ended during Reveal')
  if (answers.length) throw new Error('unused bake answers: ' + answers.join(', '))
  const snapCard = c => {
    const o = {}
    for (const k of KEEP) { const v = c[k]; if (v && !(Array.isArray(v) && !v.length) && !(typeof v === 'object' && !Object.keys(v).length)) o[k] = JSON.parse(JSON.stringify(v)) }
    if (c.owner === 1) o.owner = 1
    return Object.keys(o).length ? { id: c.id, ...o } : c.id
  }
  const players = G.players.map(p => {
    const o = { vp: p.vp, pop: p.pop, money: p.money }
    if (p.net) o.net = p.net
    if (p.popStart !== p.pop - p.net) o.popStart = p.popStart
    for (const k of ['upHit', 'downHit', 'hit10']) if (p[k]) o[k] = true
    for (const z of ['hand', 'discard', 'purged', 'classified', 'deck']) if (p[z].length) o[z] = (z === 'deck' ? p[z].slice().reverse() : p[z]).map(c => { const s = snapCard(c); if (typeof s === 'object') delete s.owner; return s })
    return o
  })
  const districts = G.districts.map(D => {
    const o = { cards: D.cards.map(snapCard) }
    if (!D.policy.none) o.policy = D.policy.id
    if (D.corps.length) o.corps = D.corps.map(k => k.owner)
    return o
  })
  const out = { phase: 'Activate', rules: 2, round: G.round, president: G.president, vpTarget: G.vpWin, players, districts }
  if (G.shop.length) out.shop = G.shop.slice()
  if (q.shopDeck) out.shopDeck = q.shopDeck
  return out
}
module.exports = { bake }
