'use strict'
// Acceptance checks a-e for one puzzle (shared by generate.cjs and verify.cjs).
const S = require('./solver.cjs')

function perms(a) { if (a.length < 2) return [a]; const out = []; a.forEach((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).forEach(p => out.push([x, ...p]))); return out }

// Cards whose behaviour was read against data/card-text.js when the puzzles were made: id -> printed text then.
// A card that is not here (or whose text changed) fails check e until someone reads it again.
const REVIEWED = require('./reviewed.json')

function cardIds(puzzle) {
  const ids = new Set(), add = x => ids.add(typeof x === 'string' ? x : x.id)
  for (const p of puzzle.position.players) for (const z of ['hand', 'deck', 'discard', 'purged', 'classified']) (p[z] || []).forEach(add)
  for (const d of puzzle.position.districts) (d.cards || []).forEach(add)
  ;(puzzle.position.shop || []).forEach(add)
  ;(puzzle.position.shopDeck || []).forEach(add)
  return [...ids]
}
function cardProblems(puzzle) {
  const out = []
  for (const id of cardIds(puzzle)) {
    const c = S.run(`CARDS[${JSON.stringify(id)}]&&{name:CARDS[${JSON.stringify(id)}].name,status:CARDS[${JSON.stringify(id)}].status,text:CARD_TEXT[CARDS[${JSON.stringify(id)}].name]||''}`)
    if (!c) out.push(id + ': unknown card')
    else if (c.status !== 'auto') out.push(id + ': not in the automatic card pool')
    else if (REVIEWED[id] !== c.text) out.push(id + ': printed text not reviewed against behaviour (see reviewed.json)')
  }
  return out
}

async function check(puzzle, solution, { quick = false } = {}) {
  const fail = [], info = {}
  S.clearFlags()
  const r = await S.solve(puzzle, { maxNodes: 600000, maxMs: 420000 })
  info.nodes = r.nodes; info.ms = r.ms
  if (!r.complete) { fail.push('search not finished (capped): rejected'); return { ok: false, fail, info } }
  info.wins = r.wins; info.total = r.total
  if (!r.wins) { fail.push('no winning line'); return { ok: false, fail, info } }
  info.found = r.line
  const losingFirst = [...r.root.filter(k => k[1] === 0 && k[0] !== 'done activating').map(k => k[0]), ...r.deadFirst]
  info.losingFirst = losingFirst
  const flags = S.flags(); if (flags.length) fail.push('b: ' + flags.join('; '))
  const rival = puzzle.position.players[1] || {}
  for (const z of ['hand', 'classified', 'deck']) if ((rival[z] || []).length) fail.push('b: the rival has cards in ' + z)
  if ((puzzle.position.players[0].deck || []).length) fail.push('b: your deck is not empty')
  if ((puzzle.position.players[0].classified || []).length > 2) fail.push('more than 2 Classified cards')

  solution = solution || r.line
  // a. five fresh loads, five seeds
  let moves
  for (const seed of [1, 7, 99, 1234, 987654]) {
    const x = await S.replay(puzzle, solution, seed)
    if (!x.won) { fail.push(`a: solution does not win with seed ${seed}: ${x.error || 'no win'}`); break }
    moves = x.moves
  }
  if (!moves) return { ok: false, fail, info }
  const show = m => m.label + (m.sub.length ? ' (' + m.sub.join(', ') + ')' : '')
  info.moves = moves.map(show)
  // every placement of the rival's votes (held, committed, leftover)
  const rv = await S.everyRival(puzzle, solution)
  info.rivalLines = rv.lines
  if (!rv.complete) fail.push('rival vote placements: too many to try'); else if (!rv.wins) fail.push('rival vote placements: ' + rv.error)
  // c. some other order of the same activations / Classified plays is legal and cannot win
  let tried = 0
  for (const p of perms(moves).slice(1)) {
    if (tried >= 60) break
    if (p.map(m => S.bare(m.label)).join() === moves.map(m => S.bare(m.label)).join()) continue
    tried++
    const t = await S.tryOrder(puzzle, p)
    if (t.complete && t.legal && !t.wins) { info.wrong = p.map(m => m.label); break }
  }
  if (!info.wrong) fail.push('c: no legal reordering of the solution loses')
  // d. at least 3 moves that are each needed, a losing first move, greedy play loses
  let needed = 0
  for (let i = 0; i < moves.length; i++) { const t = await S.tryOrder(puzzle, moves.filter((_, j) => j !== i)); if (!t.complete || !t.wins) needed++ }
  info.needed = needed
  if (needed < 3) fail.push(`d: only ${needed} moves are needed`)
  if (!losingFirst.length) fail.push('d: every first move can still win')
  for (const style of ['hold', 'rush']) { const g = await S.greedy(puzzle, style); if (g.won) { fail.push(`d: greedy play (${style} Classified) wins`); break } }
  // needs: with that kind of choice forbidden there is no winning line
  for (const need of puzzle.requires || []) {
    const t = await S.without(puzzle, { shopBuy: 'buy', handPlay: 'hand' }[need])
    if (!t.complete) fail.push(`requires ${need}: search without it not finished`); else if (t.wins) fail.push(`requires ${need}: can still win without it (${t.wins} lines)`)
  }
  // shop refills are unseen cards: the solution must not care what order they are in
  const sd = puzzle.position.shopDeck || []
  if (sd.length > 1) for (let k = 0; k < sd.length; k++) {
    for (const order of [[...sd.slice(k), ...sd.slice(0, k)], [...sd.slice(k), ...sd.slice(0, k)].reverse()]) {
      const x = await S.replay({ ...puzzle, position: { ...puzzle.position, shopDeck: order } }, solution, 5)
      if (!x.won) { fail.push('b: solution depends on the order of the unseen shop cards'); k = sd.length; break }
    }
  }
  // e. cards
  if (!quick) fail.push(...cardProblems(puzzle).map(x => 'e: ' + x))
  return { ok: !fail.length, fail, info }
}

module.exports = { check, cardIds, cardProblems }
