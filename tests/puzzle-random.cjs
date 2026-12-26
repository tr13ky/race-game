#!/usr/bin/env node
// Random play of the Daily puzzles by real mouse and keys, in step with the solver's own engine.
// At every decision the UI must offer what the solver offers, the pick is clicked in the UI, and both must agree on who won.
// In between, random clicks and keys that are not rules actions must leave the game exactly as it was.
// So every win is a line of rules actions that the solver has played through as well.
// Where an Activate offers Cancel, it is sometimes cancelled (button, Escape or right-click): everything but the log must be back.
// Usage: node tests/puzzle-random.cjs [vite build folder] [runs per puzzle (10)] [puzzle ids...]
// The first two runs of each puzzle follow its written solution (so wins are exercised); the rest are random.
const path = require('path'), { fork } = require('child_process')
const { PUZZLES, start, state, cardAt, textAt } = require('./puzzle-common.cjs')
const { find } = require('./puzzle-real.cjs')

// ---------- child process: the solver ----------
function solverProcess() {
  const S = require('../tools/puzzle/solver.cjs')
  let d
  const reply = () => process.send(d.done ? { done: true, won: d.won } : { type: d.type, rival: !!d.rival, options: d.options.map(o => o.label) })
  process.on('message', async m => {
    if (m.puzzle) S.start(PUZZLES.find(p => p.id === m.puzzle), 1); else d.options[m.pick].run()
    d = await S.next(); reply()
  })
}

async function main() {
  const t = await start(process.argv[2]), { errors } = t
  let pg = t.pg
  const runs = +process.argv[3] || 10
  const ids = process.argv.length > 4 ? process.argv.slice(4) : PUZZLES.map(p => p.id)
  const child = fork(__filename, ['--solver'], { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] })
  const ask = m => new Promise((res, rej) => { child.once('message', res); child.send(m, e => { if (e) rej(e) }) })
  let seed = 11
  const rnd = () => (seed = seed * 48271 % 2147483647) / 2147483647
  const any = a => a[Math.floor(rnd() * a.length)]
  const wait = ms => pg.waitForTimeout(ms)
  const total = { runs: 0, wins: 0, picks: 0, junk: 0, cancels: 0, bad: 0 }, junkKinds = {}, cancelKinds = {}

  const unlogged = async () => { const s = JSON.parse(await pg.evaluate(state)); delete s.log; return JSON.stringify(s) }
  const differs = (a, b) => { let k = 0; while (a[k] === b[k]) k++; const from = Math.max(0, k - 120); return `${a.slice(from, k + 120)} -> ${b.slice(from, k + 120)}` }
  const cancelOffered = () => pg.evaluate(() => {
    const G = RACE.G, m = document.getElementById('modal')
    return G.target ? !!G.target.back : !m.hidden && [...m.querySelectorAll('button')].some(b => b.textContent.trim() === 'Cancel')
  })
  let lastCancel = ''
  async function cancel() {
    const how = lastCancel = any(['button', 'Escape', 'right-click'])
    const onTable = await pg.evaluate(() => !!RACE.G.target)
    if (how === 'Escape' && onTable) await pg.keyboard.press('Escape')
    else if (how === 'right-click' && onTable) await pg.mouse.click(800, 120, { button: 'right' })
    else {
      const dom = pg.locator('#modal button:text-is("Cancel"), #tbanner button:text-is("Cancel")').first()
      if (await dom.count() && await dom.isVisible()) await dom.click({ timeout: 5000 })
      else { const p = await textAt(pg, '^Cancel$'); if (!p) return `no Cancel button (${how})`; await pg.mouse.click(p.x, p.y) }
    }
    cancelKinds[how] = (cancelKinds[how] || 0) + 1
    return null
  }

  const quiet = () => pg.evaluate(() => !!RACE.G && RACE.G.ui.mode === 'activate' && !RACE.G.busy && !RACE.G.target && !RACE.G.resp && !RACE.G.manip && document.getElementById('modal').hidden && !document.getElementById('dp-over'))

  // close whatever a junk action opened
  async function tidy() {
    for (const s of ['#pview button:text("Close")', '#st-ovl .st-done', '#modal button:text-is("Close")', '.drawer.open header button']) {
      for (let k = 0; k < 3; k++) { const l = pg.locator(s).first(); if (!(await l.count() && await l.isVisible())) break; await l.click({ timeout: 3000 }).catch(() => {}); await wait(350) }
    }
  }
  // one click or key that is not a rules action
  async function junk() {
    const cards = await pg.evaluate(() => [...__table.views.values()].filter(v => v.card).map(v => ({ uid: v.card.uid, idle: v.card.owner !== 0 || !(v.spec.acts || []).length })))
    const card = async (list, opts) => { const c = any(list); if (!c) return false; const p = await cardAt(pg, c.uid); if (p) await pg.mouse.click(p.x, p.y, opts); return !!p }
    const at = async (pattern, dy = 0, dx = 0, n = 0) => { const p = await textAt(pg, pattern, n); if (p) await pg.mouse.click(p.x + dx, p.y + dy); return !!p }
    const shopCard = async opts => {
      if (!await at('^Shop \\(')) return false
      await wait(350)
      const l = pg.locator('#shopGrid .card[data-id]'), n = await l.count()
      if (n) await l.nth(Math.floor(rnd() * n)).click({ timeout: 3000, ...opts }).catch(() => {})
      return !!n
    }
    const kinds = {
      'right-click a card': () => card(cards, { button: 'right' }),
      'double-click an idle card': () => card(cards.filter(c => c.idle), { clickCount: 2 }),
      'click an idle card': () => card(cards.filter(c => c.idle)),
      'shop card': () => shopCard({}),
      'shop card right-click': () => shopCard({ button: 'right' }),
      pile: () => at(any(['^Deck ', '^Discard ', '^Purged ', '^Disc ', '^Purge ', '^Class ']), 45),
      'Classified slot': () => at('^Classified$', 0, 0, Math.floor(rnd() * 2)),
      portrait: () => at(any(['^You$', '^Rival$']), 0, -70),
      'Settings or Log': () => at(any(['^Settings$', '^Log$'])),
      key: async () => { await pg.keyboard.press(any(['s', 'l', 'p', 'd', '?', '1', '2', '3', '4', 'c', 'F2', 'Backquote', 'Control+Shift+D', 'Tab', 'Escape'])); return true },
    }
    const kind = any(Object.keys(kinds)), before = await pg.evaluate(state)
    if (!await kinds[kind]()) { await tidy(); return null }   // close the shop again even when it had nothing to click
    await wait(350)
    const offered = await pg.evaluate(() => { const m = document.getElementById('modal'); return m.hidden ? [] : [...m.querySelectorAll('.opts button')].map(b => b.textContent.trim()) })
    const extra = offered.filter(b => !/^(Close|Cancel)$|^Activate/.test(b))
    await tidy()
    total.junk++; junkKinds[kind] = (junkKinds[kind] || 0) + 1
    if (extra.length) return `${kind} offers ${JSON.stringify(extra)}`
    const after = await pg.evaluate(state)
    if (after === before) return null
    let k = 0; while (before[k] === after[k]) k++
    const from = Math.max(0, k - 120)
    return `${kind} changed the game at: ${before.slice(from, k + 120)} -> ${after.slice(from, k + 120)}`
  }

  // the Activates the table shows, against the ones the solver lists
  const uiActs = () => pg.evaluate(() => {
    const G = RACE.G, g = n => (0, eval)(n), def = g('def'), me = G.players[0]
    const strip = s => String(s).replace(/<[^>]*>/g, '').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
    const where = c => { const d = g('districtOf')(c); if (d >= 0) return G.districts[d].name; return me.hand.includes(c) ? 'hand' : me.discard.includes(c) ? 'discard' : me.purged.includes(c) ? 'purge pile' : me.classified.includes(c) ? 'Classified' : 'deck' }
    const nameOf = c => { const x = []; if (g('inPlay')(c)) { if (g('isUnit')(c) && c.atkMod) x.push((c.atkMod > 0 ? '+' : '') + c.atkMod + ' attack'); if (c.votes) x.push(c.votes + ' vote') } return def(c).name + ' (' + where(c) + (x.length ? ', ' + x.join(', ') : '') + ')' }
    const out = []
    for (const c of g('allInPlay')()) {
      if (c.owner !== 0) continue
      const v = __table.views.get('c' + c.uid), acts = v?.spec.acts || []
      const own = g('actEntries')(c, true).filter(e => e.by == null).length   // with two of its own, the solver names the one meant, used or not
      for (const a of acts) {
        const by = (/\(granted by (.+)\)$/.exec(strip(a.text)) || [])[1]
        out.push('activate ' + nameOf(c) + (by ? ' using ' + by : own > 1 ? ` [${strip(a.text)}]` : ''))
      }
    }
    for (const c of [...me.hand, ...me.discard, ...me.purged, ...me.classified]) if (g('canZoneAct')(c, me) && g('zoneActs')(c).some(a => g('zoneActOK')(c, a, me))) out.push('activate ' + nameOf(c))
    return [...new Set(out)].sort()
  })

  // click one of the solver's options in the UI
  async function doIt(label) {
    let last = ''
    for (let k = 0; k < 50; k++) {
      await wait(220)
      const hit = await pg.evaluate(find, label)
      if (!hit) continue
      if (hit.over) return 'the UI already shows an end box'
      if (hit.differs) return hit.differs
      if (hit.skip) return null
      const now = JSON.stringify([hit.sel, hit.nth, Math.round(hit.x), Math.round(hit.y)])
      if (now !== last) { last = now; continue }
      if (hit.sel) await pg.locator(hit.sel).nth(hit.nth).click({ timeout: 5000 })
      else await pg.mouse.click(hit.x, hit.y)
      last = ''
      if (hit.more) continue
      if (label === 'done activating') { await wait(300); const end = pg.locator('#modal button:text("End step")'); if (await end.count()) await end.click() }
      return null
    }
    return 'no way to do it was found'
  }

  async function run(p, n) {
    const i = PUZZLES.indexOf(p), line = [], problems = []
    const follow = n < 2 ? [...p.solution] : null
    pg = await t.fresh()
    await t.openPuzzle(i)
    let sol = await ask({ puzzle: p.id })
    while (!sol.done && line.length < 60) {
      // the rival's own decisions (its held votes) are not clicks: the UI takes the first option by itself
      if (sol.rival) { sol = await ask({ pick: 0 }); continue }
      if (await quiet()) {
        // let the last move finish: the table redraws, and the game may end the step by itself
        for (let k = 0, last = ''; k < 12; k++) { const now = await pg.evaluate(state); if (now === last) break; last = now; await wait(500) }
      }
      if (await quiet()) {
        const mine = sol.type === 'activate' ? sol.options.filter(o => o.startsWith('activate ') && !/corporation/.test(o)).sort() : null
        if (mine) {   // the table takes a moment to redraw after a move
          const want = JSON.stringify([...new Set(mine)]); let ui = ''
          for (let k = 0; k < 10 && ui !== want; k++) { if (k) await wait(300); ui = JSON.stringify(await uiActs()) }
          if (ui !== want) problems.push(`Activates differ. UI ${ui} solver ${want}`)
        }
        // With nothing left to activate the engine ends the step by itself after 0.7 s (core.js autoPassCheck), which would
        // look like a change made by the click: only click around while something is left, by the engine's own test.
        while (mine && await pg.evaluate(() => (0, eval)('hasActsLeft')(RACE.G.players[0])) && rnd() < 0.45) { const bad = await junk(); if (bad) { problems.push(bad.slice(0, 600)); break } if (!await quiet()) break }
      }
      // "mark ... activated" is switched off in the UI on purpose
      const options = sol.options.filter(o => !/^mark .* activated$/.test(o))
      let label = follow ? follow.shift() : any(options)
      // random play rarely gets far if it ends the step at once
      if (!follow && label === 'done activating' && options.length > 1 && rnd() < 0.7) label = any(options.filter(o => o !== label))
      if (!options.includes(label)) { problems.push(`the solver does not offer "${label}": ${JSON.stringify(options)}`); break }
      const before = label.startsWith('activate ') && await quiet() ? await unlogged() : null
      const why = await doIt(label)
      if (!why && before && rnd() < 0.5) {
        let offered = false
        for (let k = 0; k < 10 && !offered; k++) { await wait(250); offered = await cancelOffered() }
        if (offered) {
          await wait(400)
          let bad = await cancel()
          if (!bad) {
            for (let k = 0; k < 20 && !await quiet(); k++) await wait(250)
            await wait(1200)   // longer than the auto-end delay: the Activate is back, so the step must stay open
            const after = await unlogged()
            if (after !== before) bad = `Cancel did not restore the game at: ${differs(before, after)}`
          }
          if (bad) {
            const png = path.join(require('os').tmpdir(), `race-random-${p.id}-${n}.png`)
            await pg.screenshot({ path: png })
            const seen = await pg.evaluate(() => JSON.stringify({ promptStillOpen: !!RACE.G.target, mode: RACE.G.ui.mode, busy: !!RACE.G.busy, modal: !document.getElementById('modal').hidden, drawers: [...document.querySelectorAll('.drawer.open')].map(e => e.id), log: RACE.G.log.slice(0, 4) }))
            problems.push(`"${label}" then Cancel by ${lastCancel}: ${bad} ${seen} (${png})`); break
          }
          total.cancels++
          if (follow) follow.unshift(label)
          continue   // the solver has not been told about the pick, so it still waits at the same decision
        }
      }
      if (why) {
        const png = path.join(require('os').tmpdir(), `race-random-${p.id}-${n}.png`)
        await pg.screenshot({ path: png })
        problems.push(`"${label}": ${why} (${png}) ${await pg.evaluate(() => JSON.stringify([RACE.G.ui.mode, RACE.G.busy, document.getElementById('modal').hidden, [...document.querySelectorAll('.drawer.open')].map(e => e.id), [...document.querySelectorAll('#st-ovl, #pview:not([hidden]), #ovl:not([hidden])')].map(e => e.id)]))}`)
        break
      }
      line.push(label); total.picks++
      sol = await ask({ pick: sol.options.indexOf(label) })
    }
    const end = await pg.waitForSelector('#dp-over h2', { timeout: 10000 }).then(h => h.textContent()).catch(() => null)
    const solverEnd = sol.done ? (sol.won ? 'Solved!' : 'Not this time') : null
    if (!problems.length && end !== solverEnd) {
      problems.push(`UI ended with ${end}, solver with ${solverEnd}`)
      problems.push(await pg.evaluate(() => JSON.stringify([RACE.G.phase, RACE.G.ui.mode, RACE.G.busy, !!RACE.G.resp, RACE.G.target && [RACE.G.target.kind, RACE.G.target.title], document.getElementById('modal').hidden ? '' : document.getElementById('modal').textContent.slice(0, 200), RACE.G.players.map(p => p.vp), RACE.G.log.slice(0, 8)])))
      await pg.screenshot({ path: path.join(require('os').tmpdir(), `race-random-${p.id}-${n}.png`) })
    }
    if (end === 'Solved!') total.wins++
    problems.push(...errors.splice(0).slice(0, 3))
    total.runs++
    if (problems.length) { total.bad++; console.log(`MISMATCH ${p.id} run ${n}\n     ${problems.join('\n     ')}\n     line: ${JSON.stringify(line)}`) }
    else console.log(`ok ${p.id} run ${n} -> ${end} (${line.length} picks)`)
  }

  try {
    for (let n = 0; n < runs; n++) for (const id of ids) await run(PUZZLES.find(p => p.id === id), n).catch(e => { total.runs++; total.bad++; console.log(`MISMATCH ${id} run ${n}: ${e.message.split('\n')[0]}`) })
  } finally {
    console.log(`\n${total.runs} runs, ${total.wins} wins, ${total.picks} rules actions, ${total.junk} other clicks and keys, ${total.cancels} Activates cancelled, ${total.bad} runs with a mismatch`)
    console.log('other clicks and keys by kind: ' + JSON.stringify(junkKinds))
    console.log('cancelled by: ' + JSON.stringify(cancelKinds))
    child.kill(); await t.close(); process.exitCode = total.bad ? 1 : 0
  }
}

if (process.argv[2] === '--solver') solverProcess()
else main().catch(e => { console.error(e); process.exit(1) })
