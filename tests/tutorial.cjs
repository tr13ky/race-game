#!/usr/bin/env node
// The TUTORIAL opponent, played by real mouse clicks at the coach's highlights.
// Usage: node tests/tutorial.cjs [vite build folder] [screenshot folder] [--only=full,blocked,skip,replay,storage,online]
// Screenshots go to <shots>/tut (1600x900) and <shots>/tut720 (1280x720). Default shots folder: none (no screenshots).
const http = require('http'), fs = require('fs'), path = require('path')
const { chromium } = require('../cardtests/pw.cjs')
const args = process.argv.slice(2).filter(a => !a.startsWith('--'))
const only = (process.argv.find(a => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean)
const dir = path.resolve(args[0] || 'ui/dist'), shots = args[1] ? path.resolve(args[1]) : null
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp' }

let pass = 0, fail = 0
const check = (name, ok, detail) => { if (ok) pass++; else { fail++; console.log('FAIL', name, detail === undefined ? '' : JSON.stringify(detail)) } return ok }

const server = http.createServer((q, r) => {
  const p = decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'), f = path.join(dir, p)
  if (!f.startsWith(dir) || !fs.existsSync(f)) { r.statusCode = 404; return r.end() }
  r.setHeader('Content-Type', TYPES[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(r)
})

let browser, base
const errors = []
async function open(size, init) {
  const ctx = await browser.newContext({ viewport: size })
  if (init) await ctx.addInitScript(init)
  const pg = await ctx.newPage()
  pg.on('pageerror', e => errors.push(String(e.stack || e)))
  pg.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await pg.goto(base); await pg.waitForFunction('window.__ready')
  return pg
}
const startTutorial = async pg => { await pg.selectOption('#ui-lv1', 'tutorial'); await pg.click('#ui-start') }

const state = pg => pg.evaluate(() => {
  const t = window.__tutorial, G = RACE.G, me = G.players[0]
  return {
    step: t.step, vis: t.visible, title: t.title, next: t.next, ended: t.ended, rect: t.rects[0], shakes: t.shakes,
    round: G.round, phase: G.phase, mode: G.ui.mode, p: G.ui.p, president: G.president,
    vp: G.players.map(p => p.vp), pop: me.pop, money: me.money, ctl: [0, 1, 2].map(i => controller(i)),
    hand: me.hand.map(c => c.id), classified: me.classified.map(c => c.id),
    mine: G.districts.map(d => d.cards.filter(c => c.owner === 0).map(c => ({ id: c.id, votes: votesOn(c) }))),
    policy: G.districts.map(d => d.policy.id), deck: me.deck.map(c => c.id),
    atk: [0, 1, 2].map(i => [power(i, 0), power(i, 1)]), wo: G.players.map(p => wouldOverthrow(p)), overthrew: G.overthrew ? G.overthrew.p : null,
    votes: G.fist ? [...G.fist] : [0, 1].map(o => G.districts.flatMap(d => d.cards).filter(c => c.owner === o).reduce((n, c) => n + votesOn(c), 0)),
    atkMods: G.districts.flatMap(d => d.cards).map(c => c.atkMod), corps: G.districts[0].corps.map(k => k.used),
  }
})

// Is the panel clear of everything it must never cover?
const overlaps = pg => pg.evaluate(() => {
  const panel = document.getElementById('tut-panel'); if (!panel) return []
  const P = panel.getBoundingClientRect(), G = RACE.G, m = __table.m
  const hit = (name, x, y, w, h) => (Math.min(P.right, x + w) - Math.max(P.left, x) > 2 && Math.min(P.bottom, y + h) - Math.max(P.top, y) > 2 ? name : null)
  const out = []
  __tutorial.rects.forEach((r, i) => out.push(hit('target' + i, r.x, r.y, r.w, r.h)))
  for (const c of (G.manip ? [] : G.players[0].hand)) { const v = __table.views.get('c' + c.uid); if (v) { const b = v.getBounds(); out.push(hit('hand ' + c.id, b.x, b.y, b.width, b.height)) } }
  out.push(hit('phase button', m.W - 276 * m.s, m.H - 68 * m.s, 270 * m.s, 62 * m.s))
  for (const sel of ['#vote-panel', '#modal .box', '.drawer.open', '#manip-win .mp-title', '#manip-win .mp-hint', '#manip-win .mp-zone', '#manip-win .mp-done', '#tbanner']) {
    for (const el of document.querySelectorAll(sel)) { const r = el.getBoundingClientRect(); if (r.width && getComputedStyle(el).visibility !== 'hidden' && r.left < m.W - 2) out.push(hit(sel, r.left, r.top, r.width, r.height)) }
  }
  if (P.left < 0 || P.top < 0 || P.right > m.W || P.bottom > m.H) out.push('off screen')
  const body = panel.querySelector('.tut-body'); if (body.scrollWidth > body.clientWidth + 1 || body.scrollHeight > body.clientHeight + 1) out.push('clipped text')
  return out.filter(Boolean)
})

const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const center = r => [r.x + r.w / 2, r.y + r.h / 2]

// Plays from the current step until `until(state)` is true or the end screen shows. onStep(state) runs once per step, before acting.
async function play(pg, { onStep, until, drag } = {}) {
  let last = -1, same = 0, dragged = false
  for (let i = 0; i < 900; i++) {
    await pg.waitForTimeout(150)
    const s = await state(pg)
    if (s.ended) return s
    if (!s.vis) continue
    if (s.step !== last) {
      last = s.step; same = 0
      await pg.waitForTimeout(650)                       // let cards, drawers and the panel settle
      const now = await state(pg)
      if (onStep) await onStep(now)
      if (until && until(now)) return now
      continue
    }
    if (++same > 30) throw new Error('stuck at step ' + s.step + ' "' + s.title + '" ' + JSON.stringify(s))
    if (same % 4 !== 1) continue                         // one action, then time to see its effect
    if (s.next) { await pg.click('#tut .tut-next'); continue }
    if (!s.rect) continue
    if (drag && !dragged && s.title === 'Play a card') {
      dragged = true
      const from = center(s.rect)
      const to = await pg.evaluate(() => { const m = __table.m, y = m.myFrontY + 60 * m.s; return [m.laneC(0, y), y] })
      await pg.mouse.move(...from); await pg.mouse.down(); await pg.mouse.move(from[0] + 20, from[1] - 40, { steps: 4 }); await pg.mouse.move(...to, { steps: 8 }); await pg.mouse.up()
      continue
    }
    await pg.mouse.click(...center(s.rect))
  }
  throw new Error('playthrough did not finish')
}

const TESTS = {
  async full(size, name) {
    const pg = await open(size), at = {}, tag = `[${size.width}x${size.height}]`
    const out = shots && path.join(shots, name)
    if (out) { fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true }) }
    // the setup screen: choosing the tutorial locks the fixed settings, choosing a bot puts them back
    const setup = () => pg.evaluate(() => ['#ui-np', '#ui-vp', '#ui-pool', '#ui-tm'].map(s => { const e = document.querySelector(s); return [s, e.type === 'checkbox' ? e.checked : e.value, e.disabled] }))
    check(tag + ' default opponent is OBAMA', await pg.$eval('#ui-lv1', e => e.value === 'rl'))
    check(tag + ' tutorial is first in the Seat 2 list, without a rating', await pg.$eval('#ui-lv1', e => e.options[0].textContent === 'TUTORIAL (Learn to play)'))
    await pg.selectOption('#ui-np', '3'); await pg.fill('#ui-vp', '9')
    check(tag + ' not offered in seats 3 and 4', await pg.evaluate(() => ![...document.querySelectorAll('#ui-lv2 option')].some(o => o.value === 'tutorial')))
    await pg.selectOption('#ui-lv1', 'tutorial')
    let s0 = await setup()
    check(tag + ' tutorial locks players 2, VP 5 and disables cards + testing', s0[0][1] === '2' && s0[1][1] === '5' && s0.every(x => x[2]), s0)
    await pg.selectOption('#ui-lv1', 'hard'); s0 = await setup()
    check(tag + ' switching back restores the choices', s0[0][1] === '3' && s0[1][1] === '9' && s0.every(x => !x[2]), s0)
    await pg.selectOption('#ui-np', '2')
    await startTutorial(pg)
    // watch for a vote panel in turn 3, and for an overthrow or a bot threat at the elections of turns 1 and 2
    await pg.evaluate(() => { window.__seen = { panel3: false, over12: false, phases: [] }; setInterval(() => { const G = RACE.G; if (!G) return
      if (G.round === 3 && (document.querySelector('#vote-panel')?.offsetParent || document.querySelector('#vote-panel')?.getBoundingClientRect().width || G.ui.mode === 'vote')) __seen.panel3 = true
      if (G.round < 3 && G.phase === 'Election') { if (!__seen.phases.includes(G.round)) __seen.phases.push(G.round); if (G.overthrew || wouldOverthrow(G.players[1])) __seen.over12 = true } }, 30) })
    check(tag + ' opponent is called TUTORIAL', await pg.evaluate(() => RACE.G.players[1].name === 'TUTORIAL' && !document.body.innerText.includes('undefined')))
    const n = { i: 0 }
    const end = await play(pg, {
      drag: size.width === 1600,
      onStep: async s => {
        at[s.round + ':' + s.title] = s
        Object.assign(s, await pg.evaluate(() => {
          const m = __table.m, box = el => [el.style.left, el.style.top, el.style.width, el.style.height].map(v => Math.round(parseFloat(v)))
          const strip = i => { const x = m.laneL(i, m.stripY) + 4; return [x - 5, m.stripY - 5, m.laneR(i, m.stripY) - m.laneL(i, m.stripY) - 8 + 10, m.stripH + 10].map(Math.round) }
          return { rings: [...document.querySelectorAll('#tut-rings > *')].map(box).sort((a, b) => a[0] - b[0]), strips: [strip(0), strip(1)].sort((a, b) => a[0] - b[0]) }
        }))
        const bad = await overlaps(pg)
        check(`${tag} panel clear at step ${s.step} "${s.title}"`, !bad.length, bad)
        if (out) await pg.screenshot({ path: path.join(out, `${String(++n.i).padStart(2, '0')}-${slug(s.title)}.png`) })
      },
    })
    const T = (round, title) => at[round + ':' + title] || { vp: [], mine: [[], [], []], ctl: [], hand: [], classified: [], policy: [], deck: [] }
    const has = (s, d, id) => s.mine[d].find(c => c.id === id)
    // turn 1
    const is = (s, ctl) => JSON.stringify(s.ctl) === JSON.stringify(ctl)
    const ctlAt = (round, title, ctl) => { const s = T(round, title); check(`${tag} control at turn ${round} "${title}" is ${JSON.stringify(ctl)}`, is(s, ctl), [s.ctl, s.atk]) }
    // turn 1
    check(tag + ' popularity 0 to 2', T(1, 'Popularity').pop === 2, T(1, 'Popularity').pop)
    ctlAt(1, 'A tie', [null, 1, null]); ctlAt(1, 'A threat', [null, 1, null]); ctlAt(1, 'You control it', [0, 1, null]); ctlAt(1, 'Election time', [0, 1, null])
    check(tag + ' HOA holds the Heartland 2-0', String(T(1, 'A threat').atk?.[1]) === '0,2', T(1, 'A threat').atk)
    check(tag + ' no overthrow for anyone at the turn 1 election', String(T(1, 'Election time').wo) === 'false,false', T(1, 'Election time').wo)
    check(tag + ' VP 2-0 and policy 28 in the Capital', String(T(1, 'Money').vp) === '2,0' && T(1, 'Money').policy[0] === 28, [T(1, 'Money').vp, T(1, 'Money').policy])
    check(tag + ' 3 unused cards became $3', T(1, 'Money').money === 3, T(1, 'Money').money)
    // turn 2
    const e = T(2, 'Entrenched')
    check(tag + ' bought cards were drawn', e.hand.includes('blonde') && e.hand.includes('operative'), e.hand)
    check(tag + ' popularity 2 to 7', T(2, 'The other way').pop === 7, T(2, 'The other way').pop)
    check(tag + ' the bonus vote is on Blonde', has(T(2, 'The other way'), 1, 'blonde')?.votes === 1)
    ctlAt(2, 'Another tie', [null, null, 1])
    const c2 = T(2, 'The Heartland is yours')
    ctlAt(2, 'The Heartland is yours', [null, 0, 1]); ctlAt(2, 'A local election', [null, 0, 1])
    check(tag + ' 6 against 4, popularity 5', String(c2.atk?.[1]) === '6,4' && c2.pop === 5 && !!has(c2, 1, 'operative'), [c2.atk, c2.pop])
    check(tag + ' 3 votes each, no overthrow at the turn 2 election', String(T(2, 'A local election').votes) === '3,3' && String(T(2, 'A local election').wo) === 'false,false', [T(2, 'A local election').votes, T(2, 'A local election').wo])
    const b3 = T(2, 'End of the turn')
    check(tag + ' VP 3-3', String(b3.vp) === '3,3', b3.vp)
    check(tag + ' Blonde stayed with her vote, Intern stayed, others left', has(b3, 1, 'blonde')?.votes === 1 && !!has(b3, 1, 'intern') && b3.mine[1].length === 2, b3.mine[1])
    check(tag + ' HOA became $1; the opponent is President', b3.money === 1 && b3.president === 1, [b3.money, b3.president])
    check(tag + ' "No effect" policy in the Coast, the other one discarded', b3.policy[2] === 1 && b3.policy[0] === 28 && b3.policy[1] === 3, b3.policy)
    // turn 3
    const t3 = T(3, 'The last turn')
    check(tag + ' Blonde still has her vote in turn 3', has(t3, 1, 'blonde')?.votes === 1 && t3.money === 0 && t3.mine[1].length === 2, t3.mine[1])
    check(tag + ' Fast Food was drawn', T(3, 'Fast Food').hand.includes('fast-food'), T(3, 'Fast Food').hand)
    const w = T(3, 'They are about to win')
    check(tag + ' turn 3 board: VP 3-3, votes 3 to 4, 1-2 Capital, 2-1 Heartland', String(w.vp) === '3,3' && String(w.votes) === '3,4' && String(w.atk?.[0]) === '1,2' && String(w.atk?.[1]) === '2,1' && String(w.atk?.[2]) === '0,0', [w.vp, w.votes, w.atk])
    check(tag + ' popularity 6', w.pop === 6, w.pop)
    ctlAt(3, 'They are about to win', [1, 0, null]); ctlAt(3, 'Your way out', [1, 0, null]); ctlAt(3, 'Catch up', [1, 0, null])
    ctlAt(3, 'Start a corporation', [null, 0, null]); ctlAt(3, 'Use the corporation', [null, 0, null]); ctlAt(3, 'Take the Capital', [null, 0, null])
    ctlAt(3, 'You control both', [0, 0, null]); ctlAt(3, "Their votes don't matter", [0, 0, null]); ctlAt(3, 'Overthrow the election', [0, 0, null])
    const k = T(3, 'You control both')
    check(tag + ' the corporation Attack wins the Capital 3-2, used once', String(k.atk?.[0]) === '3,2' && String(k.corps) === 'true' && String(k.wo) === 'true,false', [k.atk, k.corps, k.wo])
    for (const title of ['You control both', "Their votes don't matter"]) {
      const b = T(3, title)
      check(`${tag} "${title}" rings only the Capital and Heartland strips`, b.rings?.length === 2 && JSON.stringify(b.rings) === JSON.stringify(b.strips) && b.next, [b.rings, b.strips])
    }
    check(tag + ' the votes are 3 to 4 when the overthrow is explained', String(T(3, "Their votes don't matter").votes) === '3,4', T(3, "Their votes don't matter").votes)
    const o = T(3, 'Overthrow!')
    check(tag + ' you overthrew: no vote, VP 5-3', o.overthrew === 0 && String(o.vp) === '5,3', [o.overthrew, o.vp])
    const seen = await pg.evaluate(() => __seen)
    check(tag + ' no vote panel in turn 3', !seen.panel3)
    check(tag + ' no overthrow or bot threat at the elections of turns 1 and 2', !seen.over12 && String(seen.phases) === '1,2', seen)
    check(tag + ' VP 5-3 and the end screen', end.ended && String(end.vp) === '5,3', end.vp)
    await pg.waitForTimeout(1500)
    check(tag + ' end screen text and buttons', await pg.evaluate(() => /You overthrew the election and won, 5 VP/.test(document.querySelector('#tut-end h2').textContent) && !!document.querySelector('#tut-end .tut-real') && !!document.querySelector('#tut-end .tut-again')))
    check(tag + ' no prompt under the end screen', await pg.evaluate(() => document.querySelector('#modal').hidden && !document.querySelector('#vote-panel')?.getBoundingClientRect().width && !(document.querySelector('#tbanner')?.getBoundingClientRect().width)))
    check(tag + ' end box fits the screen', await pg.evaluate(() => { const b = document.querySelector('#tut-end .tut-endbox'), r = b.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && b.scrollHeight <= b.clientHeight + 1 }))
    check(tag + ' no click was rejected while following the coach', end.shakes === 0, end.shakes)
    const long = await pg.evaluate(() => __tutorial.texts().filter(t => t.body.replace(/<img[^>]*>/g, ' w ').replace(/<[^>]*>/g, '').split(/\s+/).filter(Boolean).length > 35 || /\u2014/.test(t.body + t.title)).map(t => t.title))
    check(tag + ' coach texts are at most 35 words with no em-dashes', !long.length, long)
    if (out) await pg.screenshot({ path: path.join(out, `${String(++n.i).padStart(2, '0')}-end.png`) })
    await pg.click('#tut-end .tut-real'); await pg.waitForFunction('window.__ready && document.querySelector("#ui-start")')
    check(tag + ' "Play a real game" returns to the setup screen', await pg.evaluate(() => !document.querySelector('#tut') && !document.querySelector('#ui-setup').hidden && document.querySelector('#ui-lv1').value === 'rl'))
    await pg.context().close()
  },

  async blocked() {
    const pg = await open({ width: 1600, height: 900 })
    await startTutorial(pg)
    await play(pg, { until: s => s.title === 'Play a card' })
    const snap = () => state(pg).then(s => JSON.stringify([s.hand, s.mine, s.phase, s.mode, s.step, s.classified]))
    let before = await snap(), shakes = (await state(pg)).shakes
    const tryIt = async (name, act) => {
      await act(); await pg.waitForTimeout(500)
      const s = await state(pg)
      check('blocked: ' + name + ' changes nothing', await snap() === before, [before, await snap()])
      check('blocked: ' + name + ' shakes the coach', s.shakes > shakes, s.shakes); shakes = s.shakes
    }
    const wrong = await pg.evaluate(() => { const c = RACE.G.players[0].hand.find(c => c.id === 'dark-money'), b = __table.views.get('c' + c.uid).getBounds(); return [b.x + b.width / 2, b.y + b.height / 2] })
    await tryIt('clicking the wrong card', () => pg.mouse.click(...wrong))
    await tryIt('Space (Done laying) too early', () => pg.keyboard.press('Space'))
    await tryIt('the S key (shop)', () => pg.keyboard.press('s'))
    await tryIt('the Done laying button', () => pg.evaluate(() => { const m = __table.m; return [m.W - 140 * m.s, m.H - 37 * m.s] }).then(p => pg.mouse.click(...p)))
    await tryIt('the New game button', () => pg.evaluate(() => { const m = __table.m; return [237 * m.s, 25 * m.s] }).then(p => pg.mouse.click(...p)))
    await tryIt('the Settings button', () => pg.evaluate(() => { const m = __table.m; return [332 * m.s, 25 * m.s] }).then(p => pg.mouse.click(...p)))
    check('blocked: no settings window or drawer opened', await pg.evaluate(() => !document.querySelector('#st-ovl') && !document.querySelector('.drawer.open')))
    await pg.mouse.click(...wrong, { button: 'right' })
    check('right-click still zooms a card', await pg.evaluate(() => !document.querySelector('#pview').hidden && !document.querySelector('#modal .opts')))
    await pg.keyboard.press('Escape')
    check('Escape closes the zoom', await pg.evaluate(() => document.querySelector('#pview').hidden))
    // the vote panel: a local election is not part of turn 1
    await play(pg, { until: s => s.title === 'Vote for yourself' })
    before = await snap(); shakes = (await state(pg)).shakes
    await tryIt('a local election tile in turn 1', () => pg.click('#vote-panel [data-loc="0"]'))
    await tryIt('committing with no votes', () => pg.keyboard.press('Space'))
    // the response window: passing is blocked
    await play(pg, { until: s => s.title === 'Reveal your secret' })
    before = await snap(); shakes = (await state(pg)).shakes
    await tryIt('Pass in the Classified window', () => pg.keyboard.press('Space'))
    await tryIt('the Auto-pass key', () => pg.keyboard.press('p'))
    // turn 3: the corporation's Attack may only go on Voter or Protestor in the Capital
    await play(pg, { until: s => s.title === 'Take the Capital' })
    const snapAtk = () => state(pg).then(s => JSON.stringify([s.atkMods, s.atk, s.step, s.phase, s.mode]))
    for (const id of ['blonde', 'intern']) {
      const was = await snapAtk(), sh = (await state(pg)).shakes
      const at = await pg.evaluate(id => { const c = RACE.G.districts[1].cards.find(c => c.id === id && c.owner === 0), b = __table.views.get('c' + c.uid).getBounds(); return [b.x + b.width / 2, b.y + b.height / 2] }, id)
      await pg.mouse.click(...at); await pg.waitForTimeout(500)
      check(`blocked: the Attack on ${id} changes nothing`, await snapAtk() === was, [was, await snapAtk()])
      check(`blocked: the Attack on ${id} shakes the coach`, (await state(pg)).shakes > sh)
    }
    await pg.context().close()
  },

  async skip() {
    const pg = await open({ width: 1600, height: 900 })
    await startTutorial(pg)
    await play(pg, { until: s => s.title === 'You control it' })
    await pg.click('#tut .tut-skip'); await pg.waitForFunction('window.__ready && document.querySelector("#ui-start")')
    check('skip: back on the setup screen with no coach', await pg.evaluate(() => !document.querySelector('#tut') && !window.__tutorial && !document.querySelector('#ui-setup').hidden))
    await pg.selectOption('#ui-lv1', 'easy'); await pg.click('#ui-start')
    // play a whole turn of a normal game by driving the human seat through the ordinary functions
    let done = false
    for (let i = 0; i < 300 && !done; i++) {
      await pg.waitForTimeout(150)
      done = await pg.evaluate(() => {
        const G = RACE.G; if (!G) return false
        if (G.round > 1) return true
        const me = G.players[0]
        if (!document.querySelector('#modal').hidden) { [...document.querySelectorAll('#modal .opts button')].pop().click(); return false }
        if (G.manip) { manipDone({ discard: [], keep: G.manip.cards.map((_, k) => k) }); return false }
        if (G.target) { const t = G.target; if (t.kind === 'card') tgtCard([...t.ok][0]); else if (t.kind === 'district') pickTarget([...t.ok][0]); else pickTarget(null); return false }
        if (G.ui.p !== 0) return false
        if (G.ui.mode === 'lay') { if (me.hand.length === 5) { RACE.laySelect(me.hand[0].uid); RACE.layTo(2) } else RACE.endStep() }
        else if (G.ui.mode === 'activate') RACE.endStep()
        else if (G.ui.mode === 'vote') __commit()
        else if (G.ui.mode === 'buy') RACE.doneBuying()
        return false
      })
    }
    check('skip: a normal bot game plays a whole turn', done)
    check('skip: normal game keeps 12 VP and the bot its own name', await pg.evaluate(() => RACE.G.vpWin === 12 && /^BIDEN/.test(RACE.G.players[1].name) && !RACE.G.tutorial))
    await pg.context().close()
  },

  async replay() {
    const pg = await open({ width: 1280, height: 720 })
    await startTutorial(pg)
    await play(pg)
    await pg.click('#tut-end .tut-again')
    await pg.waitForFunction('window.__ready && window.__tutorial && window.__tutorial.visible')
    const s = await state(pg)
    check('replay: starts over at turn 1', s.step === 0 && s.round === 1 && String(s.vp) === '0,0' && !s.ended, s)
    await play(pg, { until: x => x.title === 'You control it' })
    await pg.reload(); await pg.waitForFunction('window.__ready')
    check('reload mid-tutorial goes to the setup screen', await pg.evaluate(() => !document.querySelector('#tut') && !document.querySelector('#ui-setup').hidden))
    await pg.context().close()
  },

  // Saved settings that would break the script are ignored during the tutorial and never changed.
  async storage() {
    const saved = { 'race.autopassCls': '1', 'race-card-rules-v1': JSON.stringify({ Blonde: { abilities: [] }, Protestor: { votes: 5, abilities: [] } }) }
    const pg = await open({ width: 1600, height: 900 }, `if (!sessionStorage.getItem('seeded')) { const s = ${JSON.stringify(saved)}; for (const k in s) localStorage.setItem(k, s[k]); sessionStorage.setItem('seeded', '1') }`)
    const read = () => pg.evaluate(keys => Object.fromEntries(keys.map(k => [k, localStorage.getItem(k)])), Object.keys(saved))
    await startTutorial(pg)
    await play(pg, { until: s => s.title === 'Reveal your secret' })
    await pg.reload(); await pg.waitForFunction('window.__ready')
    check('storage: unchanged after a reload mid-tutorial', JSON.stringify(await read()) === JSON.stringify(saved), await read())
    await startTutorial(pg)
    const end = await play(pg)
    check('storage: tutorial finishes with Auto-pass saved ON and edited cards', end.ended && String(end.vp) === '5,3', end.vp)
    await pg.click('#tut-end .tut-real'); await pg.waitForFunction('window.__ready && document.querySelector("#ui-start")')
    check('storage: unchanged after the tutorial', JSON.stringify(await read()) === JSON.stringify(saved), await read())
    check('storage: the saved card edits apply again', await pg.evaluate(() => Object.keys(RULE_OVR).length === 2))
    await pg.context().close()
  },

  async online() {
    const pg = await open({ width: 1600, height: 900 })
    await pg.goto(base + '?net=local'); await pg.waitForFunction('window.__ready')
    await pg.click('#ui-online'); await pg.fill('#ol-name', 'Host'); await pg.click('#ol-go')
    await pg.waitForSelector('#ol-seats select', { timeout: 30000 })
    const opts = await pg.$$eval('#ol-seats option', o => o.map(x => x.textContent))
    check('online lobby has bots but no tutorial', opts.some(t => /OBAMA/.test(t)) && !opts.some(t => /TUTORIAL/i.test(t)), opts)
    await pg.context().close()
  },
}

server.listen(0, '127.0.0.1', async () => {
  base = `http://127.0.0.1:${server.address().port}/`
  browser = await chromium.launch()
  const runs = [['full', { width: 1600, height: 900 }, 'tut'], ['full', { width: 1280, height: 720 }, 'tut720'], ['full', { width: 1920, height: 1080 }, 'tut1080'], ['blocked'], ['skip'], ['replay'], ['storage'], ['online']]
  for (const [name, ...a] of runs) {
    if (only.length && !only.includes(name)) continue
    const label = name + (a[0] ? ` ${a[0].width}x${a[0].height}` : ''), f0 = fail, e0 = errors.length
    try { await TESTS[name](...a) } catch (e) { check(label + ' ran to the end', false, String(e.message || e).slice(0, 700)) }
    check(label + ' had no console errors', errors.length === e0, errors.slice(e0, e0 + 4))
    console.log(fail === f0 ? 'PASS' : 'FAIL', label)
  }
  console.log(`${pass} checks passed, ${fail} failed`)
  await browser.close(); server.close(); process.exit(fail ? 1 : 0)
})
