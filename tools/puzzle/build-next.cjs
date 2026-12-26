'use strict'
// Writes puzzles-next.json: the live puzzles.json entries plus the chosen boards in found.jsonl (made by hunt.cjs), ordered
// so that neighbouring days differ in kind of trick and in difficulty.   node build-next.cjs
const fs = require('fs'), path = require('path')
const live = require('../../src/puzzles.json').puzzles
const found = fs.readFileSync(path.join(__dirname, 'found.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
const META = require('./next-meta.cjs')

const all = live.map(p => ({ p, family: META.families[p.id] }))
for (const h of found) {
  const m = META.found[h.theme]
  if (!m) continue
  const need = h.position.vpTarget - h.position.players[0].vp
  const p = { id: m.id, title: m.title, goal: `Win this turn: you need ${need} more point${need > 1 ? 's' : ''}.`, hint: m.hint, difficulty: m.difficulty }
  if (h.requires) p.requires = h.requires
  p.position = h.position; p.solution = h.solution
  all.push({ p, family: m.family })
}
// order: depth-first search for a ring where neighbours never share a family or a difficulty
let tries = 0
function ring(order, left, strict) {
  if (!left.length) { const a = order[0], z = order[order.length - 1]; return a.family !== z.family && (!strict || a.p.difficulty !== z.p.difficulty) ? order : null }
  const last = order[order.length - 1]
  const ok = left.filter(x => x.family !== last.family && (!strict || x.p.difficulty !== last.p.difficulty))
  ok.sort((a, b) => left.filter(y => y.p.difficulty === b.p.difficulty).length - left.filter(y => y.p.difficulty === a.p.difficulty).length)
  for (const x of ok) { if (++tries > 200000) return null; const r = ring([...order, x], left.filter(y => y !== x), strict); if (r) return r }
  return null
}
let list = ring([all[0]], all.slice(1), true), how = 'family and difficulty'
if (!list) { tries = 0; list = ring([all[0]], all.slice(1), false) || all; how = 'family only' }
fs.writeFileSync(path.join(__dirname, 'puzzles-next.json'), JSON.stringify({ version: 1, puzzles: list.map(x => x.p) }, null, 1) + '\n')
console.log(list.length, 'puzzles; neighbours differ in', how)
for (const x of list) console.log(x.p.difficulty, x.family, x.p.id)
