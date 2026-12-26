'use strict'
// Builds ui/src/puzzles.json from puzzles-src.cjs: lays each one through the real engine (bake.cjs), solves it, keeps only those that pass.
//   node generate.cjs          rebuild all        node generate.cjs id1 id2    rebuild only these, keep the rest
const fs = require('fs'), path = require('path')
const { bake } = require('./bake.cjs')
const { check } = require('./check.cjs')
const SRC = require('./puzzles-src.cjs')
const OUT = path.resolve(__dirname, '../../src/puzzles.json')

;(async () => {
  const only = process.argv.slice(2)
  const done = new Map((fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')).puzzles : []).map(p => [p.id, p]))
  for (const s of SRC) {
    if (only.length && !only.includes(s.id)) continue
    const t = Date.now()
    const p = { id: s.id, title: s.title, goal: s.goal, hint: s.hint, difficulty: s.difficulty }
    if (s.requires) p.requires = s.requires
    p.position = await bake(s.setup)
    const r = await check(p, null)
    console.log(`${r.ok ? 'ok  ' : 'DROP'} ${s.id} ${r.info.wins}/${r.info.total} need=${r.info.needed} ${((Date.now() - t) / 1000).toFixed(1)}s ${r.fail.join(' / ')}`)
    done.delete(s.id)
    if (r.ok) { p.solution = r.info.found; done.set(s.id, p) }
    const src = new Set(SRC.map(x => x.id))   // entries that are not in puzzles-src.cjs (from build-next.cjs) are kept
    const puzzles = [...SRC.map(x => done.get(x.id)).filter(Boolean), ...[...done.values()].filter(x => !src.has(x.id))]
    fs.writeFileSync(OUT, JSON.stringify({ version: 1, puzzles }, null, 1) + '\n')
  }
})()
