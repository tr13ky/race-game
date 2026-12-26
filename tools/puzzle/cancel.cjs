'use strict'
// Confirms that Cancel ('__back') on an Activate only returns to the state before it, so the solver may leave it out.
// Walks each puzzle's search, takes Cancel wherever a prompt offers it and compares the whole game state.   node cancel.cjs [file.json]
const path = require('path')
const S = require('./solver.cjs')
const data = require(path.resolve(process.argv[2] || path.join(__dirname, '../../src/puzzles.json')))
const key = () => S.run('stateKey()')
const cancel = () => S.run("(()=>{if(G.target&&G.target.back){const t=G.target;G.target=null;t.res('__back')}else{const a=H.ask;H.ask=null;a.res('__back')}})()")

;(async () => {
  let checked = 0, bad = 0
  for (const p of data.puzzles) {
    const seen = new Set(); let n = 0, here = 0
    async function walk(trail) {
      if (++n > 1500) return
      S.start(p, 1); let d = await S.next(), before = null
      for (const i of trail) { if (d.type === 'activate') before = key(); d.options[i].run(); d = await S.next() }
      if (d.done) return
      if (d.type === 'activate') { const k = key(); if (seen.has(k)) return; seen.add(k) }
      const count = d.options.length
      if (S.run('!!H.back') && before && d.type !== 'activate') {
        cancel(); const e = await S.next(); checked++; here++
        if (e.done || e.type !== 'activate' || key() !== before) { bad++; console.log('NOT restored', p.id, trail.join(',')) }
      }
      for (let i = 0; i < count; i++) await walk([...trail, i])
    }
    await walk([])
    console.log(p.id, 'Cancel taken', here, 'times')
  }
  console.log(`${checked} cancels, ${bad} did not restore the state`)
  process.exit(bad ? 1 : 0)
})()
