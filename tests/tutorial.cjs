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
    check(tag + ' opponent is called TUTORIAL', await pg.evaluate(() => RACE.G.players[1].name === 'TUTORIAL' && !document.body.innerText.includes('undefined')))
    const n = { i: 0 }
    const end = await play(pg, {
      drag: size.width === 1600,
      onStep: async s => {
        at[s.round + ':' + s.title] = s
        const bad = await overlaps(pg)
        check(`${tag} panel clear at step ${s.step} "${s.title}"`, !bad.length, bad)
        if (out) await pg.screenshot({ path: path.join(out, `${String(++n.i).padStart(2, '0')}-${slug(s.title)}.png`) })
      },
    })
    const T = (round, title) => at[round + ':' + title] || { vp: [], mine: [[], [], []], ctl: [], hand: [], classified: [], policy: [], deck: [] }
    const has = (s, d, id) => s.mine[d].find(c => c.id === id)
    // turn 1
    check(tag + ' popularity 0 to 2', T(1, 'Popularity').pop === 2, T(1, 'Popularity').pop)
    check(tag + ' Capital is tied before Protestor', T(1, 'A tie').ctl[0] === null)
    check(tag + ' Protestor takes control of the Capital', T(1, 'You control it').ctl[0] === 0)
    check(tag + ' VP 2-0 and Conspiracy policy in the Capital', String(T(1, 'Money').vp) === '2,0' && T(1, 'Money').policy[0] === 12, T(1, 'Money').vp)
    check(tag + ' 3 unused cards became $3', T(1, 'Money').money === 3, T(1, 'Money').money)
    // turn 2
    const e = T(2, 'Entrenched')
    check(tag + ' bought cards were drawn', e.hand.includes('blonde') && e.hand.includes('operative'), e.hand)
    check(tag + ' popularity 2 to 7', T(2, 'The other way').pop === 7, T(2, 'The other way').pop)
    check(tag + ' the bonus vote is on Blonde', has(T(2, 'The other way'), 1, 'blonde')?.votes === 1)
    check(tag + ' Heartland tied 3-3', T(2, 'Another tie').ctl[1] === null)
    const c2 = T(2, 'The Heartland is yours')
    check(tag + ' revealed Operative takes the Heartland, popularity 5', c2.ctl[1] === 0 && c2.pop === 5 && !!has(c2, 1, 'operative'), [c2.ctl, c2.pop])
    const b3 = T(2, 'End of the turn')
    check(tag + ' VP 3-2', String(b3.vp) === '3,2', b3.vp)
    check(tag + ' Blonde stayed with her vote, Intern stayed, others left', has(b3, 1, 'blonde')?.votes === 1 && !!has(b3, 1, 'intern') && b3.mine[1].length === 2, b3.mine[1])
    check(tag + ' HOA became $1; the opponent is President', b3.money === 1 && b3.president === 1, [b3.money, b3.president])
    // turn 3
    const t3 = T(3, 'The last turn')
    check(tag + ' Blonde still has her vote in turn 3', has(t3, 1, 'blonde')?.votes === 1 && t3.money === 0, t3.mine[1])
    check(tag + ' Fast Food was drawn', T(3, 'Fast Food').hand.includes('fast-food'), T(3, 'Fast Food').hand)
    check(tag + ' popularity 6 and no overthrow', T(3, 'Overthrow').pop === 6 && String(T(3, 'Overthrow').ctl) === ',0,1', T(3, 'Overthrow').ctl)
    check(tag + ' VP 5-2 and the end screen', end.ended && String(end.vp) === '5,2', end.vp)
    check(tag + ' end screen text and buttons', await pg.evaluate(() => /You won, 5 VP/.test(document.querySelector('#tut-end h2').textContent) && !!document.querySelector('#tut-end .tut-real') && !!document.querySelector('#tut-end .tut-again') && document.querySelector('#modal').hidden))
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
    check('storage: tutorial finishes with Auto-pass saved ON and edited cards', end.ended && String(end.vp) === '5,2', end.vp)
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
