'use strict'
// Candidate finder: for each theme (a fixed set of cards = one trick), deal them into random boards against random rival
// cards, and keep the first boards that pass the same checks as verify.cjs AND cannot be won without the theme's cards.
//   node hunt.cjs out.jsonl [seconds] [themeId ...]
const fs = require('fs')
const S = require('./solver.cjs')
const { bake } = require('./bake.cjs')
const { check } = require('./check.cjs')
const THEMES = require(process.env.THEMES || './themes.cjs')
const [out, secs = '500', ...only] = process.argv.slice(2)

const RIVAL = ['', 'voter', 'voter voter', 'voter voter voter', 'voter voter voter voter', 'freedom-fighter', 'voter freedom-fighter', 'fox', 'hawk voter', 'voter voter freedom-fighter', 'voter voter voter freedom-fighter', 'fox voter voter', 'blonde voter']
let seed = +(process.env.SEED || 7)
const rnd = n => { seed = (seed * 48271) % 2147483647; return seed % n }
const pick = a => a[rnd(a.length)]

function deal(t) {
  const d = [{ me: [], them: '' }, { me: [], them: '' }, { me: [], them: '' }]
  if (t.d) { const o = rnd(3); t.d.forEach((me, i) => { if (me) d[(i + o) % 3].me.push(me) }) }
  else for (const group of t.board) { const i = rnd(3); d[i].me.push(group) }
  for (const x of d) { x.them = pick(RIVAL); if (t.extra && !rnd(3)) x.me.push(pick(t.extra)); x.me = x.me.join(' ') }
  const q = { vp: pick(t.vp || [10, 10, 11]), opop: pick(t.opop || [0, 0, -3]), d }
  for (const k of ['cls', 'hand', 'discard', 'purged', 'shop', 'money', 'pres', 'pop']) if (t[k] !== undefined) q[k] = t[k]
  if (Array.isArray(t.money)) q.money = pick(t.money)
  return q
}
const nameOf = id => S.run(`CARDS[${JSON.stringify(id)}].name`)
const uses = (label, name) => new RegExp('(^activate |^play Classified |^from hand, play |^buy )' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '( |$)').test(label)

// One deal, rival made stronger step by step until winning is rare (or gone).
const LEVELS = ['', 'voter', 'voter voter', 'voter voter voter', 'voter voter voter voter', 'voter voter voter voter freedom-fighter', 'voter voter voter voter voter freedom-fighter']
async function tryDeal(t, q) {
  const k = rnd(3), base = q.d[k].them
  for (const level of LEVELS) {
    q.d[k].them = [base, level].filter(Boolean).join(' ')
    const x = await tryOne(t, q)
    if (x !== 'easy') return x
  }
  return null
}

async function tryOne(t, q) {
  const position = await bake(q)
  const P = { id: t.id, position, requires: t.requires }
  S.clearFlags()
  const r = await S.solve(P, { maxNodes: t.nodes || 2500, maxMs: 6000 })
  if (process.env.WHY) console.log(' ', r.complete ? r.wins + '/' + r.total : 'capped', r.nodes, r.ms + 'ms', S.flags().join(';').slice(0, 120))
  if (!r.complete || !r.wins || S.flags().length) return null
  if (r.wins / r.total > +(process.env.RATIO || 0.2)) return 'easy'
  const names = t.use.map(nameOf)
  if (names.some(n => !r.line.some(l => uses(l, n)))) return 'easy'
  if (r.line.filter(l => /^(activate |play Classified |from hand, play )/.test(l)).length < 3) return 'easy'
  for (const n of names) {   // the theme's cards are needed: no win at all without using them
    const w = await S.solve(P, { maxNodes: 6000, maxMs: 6000, filter: d => d.options.map((o, i) => (uses(o.label, n) ? -1 : i)).filter(i => i >= 0) })
    if (!w.complete) return null
    if (w.wins) return 'easy'
  }
  const c = await check(P, null, { quick: true })
  if (process.env.WHY) console.log('  check', c.fail.join(' / '))
  if (!c.ok) return null
  return { theme: t.id, wins: c.info.wins, total: c.info.total, needed: c.info.needed, moves: c.info.moves, wrong: c.info.wrong, setup: q, position, solution: c.info.found, requires: t.requires }
}

;(async () => {
  const todo = THEMES.filter(t => !only.length || only.includes(t.id))
  const end = Date.now() + +secs * 1000
  for (let n = 0; n < todo.length; n++) {
    const t = todo[n], budget = Math.min(end, Date.now() + (end - Date.now()) / (todo.length - n))
    let tries = 0, hit = null, err = '', baked = 0
    while (!hit && Date.now() < budget && tries < 4000) {
      tries++
      try { hit = await tryDeal(t, deal(t)); baked++ } catch (e) { err = String(e.message || e).slice(0, 160) }
    }
    console.log(hit ? 'HIT ' : 'none', t.id, 'tries', tries, baked ? '' : err)
    if (hit) fs.appendFileSync(out, JSON.stringify(hit) + '\n')
  }
})()
