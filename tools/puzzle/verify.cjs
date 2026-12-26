'use strict'
// Re-checks every puzzle in ui/src/puzzles.json (checks a-e, "requires", unseen shop order). Exit code 1 on any failure.
//   node verify.cjs [file.json] [id ...]    default file: ../../src/puzzles.json, default ids: all
const path = require('path')
const { check, cardIds } = require('./check.cjs')
const argv = process.argv.slice(2), file = argv.find(a => a.endsWith('.json'))
const data = require(path.resolve(file || path.join(__dirname, '../../src/puzzles.json')))

;(async () => {
  const only = argv.filter(a => a !== file), list = data.puzzles.filter(p => !only.length || only.includes(p.id))
  let failed = 0; const t0 = Date.now()
  // puzzles are only known good for these exact engine and card data files: when a hash here changes, verify again
  const root = path.resolve(__dirname, '../../..'), sha = b => require('crypto').createHash('sha256').update(b).digest('hex').slice(0, 16)
  const files = ['core.js', 'engine.js', 'data/card-text.js', 'data/rules.js', 'data/policies.js', 'data/keywords.js', 'data/conditions.js', 'ui/tools/puzzle/position.js']
  const parts = files.map(f => [f, sha(require('fs').readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n'))])
  console.log('file ' + path.basename(file || 'puzzles.json') + ', ' + list.length + ' puzzles')
  console.log('engine hash ' + sha(parts.map(p => p.join(':')).join('\n')) + '  (' + parts.map(p => p.join(' ')).join(', ') + ')')
  for (const p of list) {
    const t = Date.now()
    let r
    try { r = await check(p, p.solution) } catch (e) { r = { ok: false, fail: [String(e.stack || e)], info: {} } }
    const i = r.info
    if (!r.ok) failed++
    console.log(`${r.ok ? 'PASS' : 'FAIL'} ${p.id} "${p.title}" difficulty ${p.difficulty}${p.requires ? ' requires ' + p.requires.join('+') : ''}`)
    console.log(`     winning/total lines ${i.wins}/${i.total}, needed actions ${i.needed}, rival vote placements ${i.rivalLines}, cards ${cardIds(p).length}, ${((Date.now() - t) / 1000).toFixed(1)}s`)
    if (i.wrong) console.log('     losing order: ' + i.wrong.join(' ; '))
    for (const f of r.fail) console.log('     ' + f)
  }
  console.log(`${list.length - failed}/${list.length} puzzles pass in ${((Date.now() - t0) / 1000).toFixed(0)}s`)
  process.exit(failed || !list.length ? 1 : 0)
})()
