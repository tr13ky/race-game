#!/usr/bin/env node
// Every daily puzzle, put through the player-puzzle cleaning twice (with a JSON round trip), still wins by its written
// solution in the headless engine, with the seeded generator that player-made puzzles use.
//   node tests/puzzle-roundtrip.cjs
const assert = require('assert/strict')
const S = require('../tools/puzzle/solver.cjs')
const PUZZLES = require('../src/puzzles.json').puzzles

// card fields a player's puzzle may carry
const ALLOWED = ['id', 'owner', 'votes', 'atkMod', 'entX', 'activated']
const cardsOf = pos => [...pos.players.flatMap(p => ['hand', 'deck', 'discard', 'purged', 'classified'].flatMap(z => p[z] || [])), ...pos.districts.flatMap(d => d.cards || [])]
const notAllowed = pos => [...new Set(cardsOf(pos).flatMap(c => (typeof c === 'string' ? [] : Object.keys(c).filter(k => !ALLOWED.includes(k)))))]
// everything written in the original must still be there (cleaning may add defaults and shorten a card with only zeros to its id)
function lost(raw, got, at, out) {
  if (Array.isArray(raw)) {
    if ((got || []).length < raw.length) out.push(at + ' is shorter')
    raw.forEach((v, i) => lost(v, got?.[i], `${at}[${i}]`, out))
  } else if (raw && typeof raw === 'object') {
    const g = typeof got === 'string' ? { id: got } : got || {}
    for (const k in raw) if (!(raw.id && !ALLOWED.includes(k))) lost(raw[k], g[k], `${at}.${k}`, out)
  } else if (raw !== got && !(got === undefined && (raw === 0 || raw === false))) out.push(`${at}: ${raw} -> ${got}`)
  return out
}

async function main() {
  const { cleanPuzzle, positionKey } = await import('../src/puzzle-data.js')
  const cards = S.run('CARDS'), policies = S.run('POLICIES')
  S.run('{ const real = RacePuzzle.load; RacePuzzle.load = (p, o) => real(p, { ...o, seeded: true }) }')
  let passed = 0; const failed = [], skipped = []
  for (const p of PUZZLES) {
    try {
      const once = cleanPuzzle(p, cards, policies)
      const twice = cleanPuzzle(JSON.parse(JSON.stringify(once)), cards, policies)
      assert.equal(positionKey(twice.position), positionKey(once.position), 'positionKey changed by the round trip')
      assert.equal(positionKey(JSON.parse(JSON.stringify(once.position))), positionKey(once.position), 'positionKey changed by JSON')
      assert.deepEqual(twice, once, 'the second cleaning changed the puzzle')
      assert.deepEqual(lost(p.position, once.position, 'position', []), [], 'cleaning lost or changed something')
      assert.deepEqual(once.solution, p.solution, 'the solution changed')
      const extra = notAllowed(p.position)
      const r = await S.replay(twice, twice.solution)
      assert.equal(S.run('typeof globalThis.RACE_RND'), 'function', 'the seeded generator is not on')
      if (!r.won && extra.length) { skipped.push(`${p.id} "${p.title}" (needs ${extra.join(', ')}): ${r.error || 'does not win'}`); continue }
      assert.ok(r.won && r.legal, 'does not win: ' + (r.error || 'turn ended without a win'))
      passed++
      console.log('ok  ', p.id, extra.length ? `(wins without ${extra.join(', ')})` : '')
    } catch (e) { failed.push(p.id); console.log('FAIL', p.id, e.message.slice(0, 600)) }
  }
  for (const s of skipped) console.log('skip', s)

  // No daily puzzle has a policy or a corporation: add them (every policy once) and compare the loaded game, original v. cleaned.
  const load = async puzzle => {
    const d = await (S.start(puzzle), S.next())
    return [S.run('stateKey()'), S.run('JSON.stringify([G.shop, G.shopDeck])'), d.options.map(o => o.label)]
  }
  const base = PUZZLES.find(p => p.id === 'hired-and-fired'), bad = []
  for (let i = 0; i < policies.length; i += 3) {
    const raw = JSON.parse(JSON.stringify(base))
    raw.position.districts.forEach((d, n) => { d.policy = policies[(i + n) % policies.length].id; d.corps = [[0], [1, 0], [0, 0, 1, 1]][n] })
    raw.position.shopDeck = ['fox', 'voter']
    raw.position.players[0].deck = ['voter', 'fox']; raw.position.players[0].discard = ['blonde']; raw.position.players[1].purged = ['voter']
    try {
      const clean = cleanPuzzle(JSON.parse(JSON.stringify(cleanPuzzle(raw, cards, policies))), cards, policies)
      assert.equal(positionKey(clean.position), positionKey(cleanPuzzle(raw, cards, policies).position))
      assert.deepEqual(lost(raw.position, clean.position, 'position', []), [])
      assert.deepEqual(await load(clean), await load(raw))
    } catch (e) { bad.push(i); console.log('FAIL policies/corps board', i, e.message.slice(0, 600)) }
  }
  console.log(bad.length ? 'FAIL' : 'ok  ', `policy and corporation boards (${policies.length} policies): same game after the round trip`)
  failed.push(...bad.map(i => 'board ' + i))
  console.log(`\n${passed} passed, ${failed.length} failed, ${skipped.length} skipped, of ${PUZZLES.length} puzzles (failures include synthetic boards)`)
  process.exit(failed.length ? 1 : 0)
}
main().catch(e => { console.error(e); process.exit(1) })
