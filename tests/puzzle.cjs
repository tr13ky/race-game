#!/usr/bin/env node
// The Daily puzzle, played by real mouse clicks.
// Usage: node tests/puzzle.cjs [vite build folder] [screenshot folder]
// With no build folder it builds into the system temp folder (never ui/dist). The puzzles come from tests/fixtures/puzzles.json.
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), { execSync } = require('child_process')
const { chromium } = require('../../cardtests/pw.cjs')
const UI = path.resolve(__dirname, '..')
const shots = process.argv[3] ? path.resolve(process.argv[3]) : null
let dir = process.argv[2] ? path.resolve(process.argv[2]) : null
if (!dir) {
  dir = path.join(os.tmpdir(), 'race-puzzle-build')
  execSync(`npx vite build --outDir "${dir}" --emptyOutDir --logLevel error`, { cwd: UI, stdio: 'inherit' })
}
const FIXTURE = require('./fixtures/puzzles.json').puzzles
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp' }
const server = http.createServer((q, r) => {
  const p = decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'), f = path.join(dir, p)
  if (p === '/favicon.ico') { r.statusCode = 204; return r.end() }
  if (!f.startsWith(dir) || !fs.existsSync(f)) { r.statusCode = 404; return r.end() }
  r.setHeader('Content-Type', TYPES[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(r)
})

let pass = 0, fail = 0
const check = (name, ok, detail) => { if (ok) { pass++; console.log('ok  ', name) } else { fail++; console.log('FAIL', name, detail === undefined ? '' : JSON.stringify(detail)) } return ok }
const errors = []
let browser, base, ctx, pg

// One context and one page at a time (the machine is short of memory).
async function open({ size = { width: 1600, height: 900 }, date = '2026-12-25T12:00:00', tz, puzzles = FIXTURE, init, scale = 1 } = {}) {
  if (ctx) await ctx.close()
  ctx = await browser.newContext({ viewport: size, deviceScaleFactor: scale, timezoneId: tz, permissions: ['clipboard-read', 'clipboard-write'] })
  if (puzzles) await ctx.addInitScript(`window.__PUZZLES=${JSON.stringify(puzzles)}`)
  if (init) await ctx.addInitScript(init)
  pg = await ctx.newPage()
  pg.on('pageerror', e => errors.push(String(e.stack || e)))
  pg.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await pg.clock.setFixedTime(new Date(date))
  await pg.goto(base); await ready()
}
const ready = () => pg.waitForFunction('window.__ready', null, { timeout: 90000 })
const reload = async () => { await pg.reload(); await ready() }
// an action that reloads the page
async function reloading(act) { await Promise.all([pg.waitForEvent('load'), act()]); await ready() }

const G = expr => pg.evaluate(`(()=>{const G=RACE.G;return ${expr}})()`)
const mode = m => pg.waitForFunction(m => RACE.G && RACE.G.ui.mode === m && RACE.G.ui.p === 0 && !RACE.G.busy, m, { timeout: 60000 })
const settle = () => pg.waitForTimeout(900)
const puzzleReady = async () => { await mode('activate'); await settle() }
const play = async () => { await pg.click('#ui-tab-puzzles'); await pg.click('.dp-entry button'); await puzzleReady() }
const entryText = () => pg.textContent('.dp-entry span')
const store = () => pg.evaluate(() => JSON.parse(localStorage.getItem('race.puzzle') || 'null'))
const tries = async (day = '2026-12-25') => ((await store())?.days[day]?.tries) || 0

async function view(uid) {
  return pg.evaluate(uid => { const b = __table.views.get('c' + uid).getBounds(); return { x: b.x, y: b.y, w: b.width, h: b.height } }, uid)
}
const uidOf = (district, owner) => G(`G.districts[${district}].cards.find(c=>c.owner===${owner}).uid`)
const phaseButton = () => pg.evaluate(() => { const m = __table.m; return [m.W - 141 * m.s, m.H - 37 * m.s] })
const clickPhase = async () => pg.mouse.click(...await phaseButton())
// Activate my Assassinate (the pill on the card), then click the rival's Voter.
async function killVoter() {
  const mine = await view(await uidOf(0, 0))
  await pg.mouse.click(mine.x + mine.w / 2, mine.y + mine.h * 0.65)
  await pg.waitForFunction(() => RACE.G.target)
  await settle()
  const theirs = await view(await uidOf(2, 1))
  await pg.mouse.click(theirs.x + theirs.w / 2, theirs.y + theirs.h / 2)
  // my Classified card may answer: pass
  await pg.waitForFunction(() => RACE.G.resp || !RACE.G.busy)
  if (await G('!!G.resp')) {
    await settle()
    if (await pg.locator('#dp-panel').count()) respChecks.push(await bigCardClear())
    await clickPhase()
  }
  await pg.waitForFunction(() => !RACE.G.districts[2].cards.some(c => c.owner === 1))
}
const respChecks = []
// the card being resolved is shown clear of the panel
const bigCardClear = () => pg.evaluate(() => {
  const P = document.getElementById('dp-panel').getBoundingClientRect(), L = __table.layers.stack
  return L.children.every(c => { if (!c.visible || !c.alpha) return true; const b = c.getBounds(); return !(b.width && Math.min(P.right, b.x + b.width) - Math.max(P.left, b.x) > 1 && Math.min(P.bottom, b.y + b.height) - Math.max(P.top, b.y) > 1) })
})
async function commitVotes() {
  await mode('vote'); await settle()
  await pg.click('#vote-panel button[data-adj="1"]')   // one vote for President
  await clickPhase()
}
async function loseTurn() {
  await clickPhase()
  await pg.click('#modal button:text("End step")')   // the game's own "unused activations" warning
  await commitVotes(); await pg.waitForSelector('#dp-over h2:text("Not this time")')
}
async function winTurn() {
  await killVoter()
  await commitVotes()          // nothing is left to activate, so the step ends by itself
  await pg.waitForSelector('#dp-over h2:text("Solved!")')
}

// Everything a new attempt must start with.
const fullState = () => pg.evaluate(() => {
  const G = RACE.G, card = c => [c.uid, c.id, c.owner, c.votes, c.atkMod, !!c.activated, !!c.faceUp, !!c.silenced]
  return JSON.stringify({
    round: G.round, phase: G.phase, president: G.president, vpWin: G.vpWin, over: G.over, busy: !!G.busy, target: !!G.target, resp: !!G.resp, manip: !!G.manip,
    mode: G.ui.mode, p: G.ui.p, shop: G.shop, shopDeck: G.shopDeck, log: G.log,
    players: G.players.map(p => [p.vp, p.money, p.pop, p.popStart, p.bank, ...['hand', 'deck', 'discard', 'purged', 'classified'].map(z => p[z].map(card))]),
    districts: G.districts.map(d => [d.policy.id, d.cards.map(card), d.corps]),
    dom: [document.getElementById('modal').hidden, document.querySelectorAll('.drawer.open').length, document.querySelectorAll('#dp-panel').length, document.querySelector('.dp-hint').hidden, !!document.getElementById('dp-over'), !!document.getElementById('vote-panel')?.offsetWidth],
  })
})

// What the panel covers (nothing, we hope).
const covered = () => pg.evaluate(() => {
  const P = document.getElementById('dp-panel').getBoundingClientRect(), m = __table.m, s = m.s, out = []
  const hit = (name, x, y, w, h) => { if (Math.min(P.right, x + w) - Math.max(P.left, x) > 1 && Math.min(P.bottom, y + h) - Math.max(P.top, y) > 1) out.push(name) }
  for (const [k, v] of __table.views) { const b = v.getBounds(); hit('card ' + (v.card?.id || k), b.x, b.y, b.width, b.height) }
  __table.classRects.forEach((r, i) => hit('classified ' + i, r.x, r.y, r.w, r.h))
  for (let y = Math.max(P.top, m.laneTop); y <= Math.min(P.bottom, m.laneBottom); y += 4) if (m.laneR(2, y) > P.left + 1) { out.push('district C by ' + Math.round(m.laneR(2, y) - P.left) + 'px at y ' + Math.round(y)); break }
  hit('Shop, Log, Settings', 12 * s, 10 * s, 362 * s, 30 * s)
  hit('phase button', m.W - 276 * s, m.H - 68 * s, 270 * s, 62 * s)
  hit('rival portrait and bar', m.W / 2 - 120 * s, 0, 260 * s, 140 * s)
  if (P.left < 0 || P.top < 0 || P.right > m.W || P.bottom > m.H) out.push('off screen')
  for (const b of document.querySelectorAll('#dp-panel button')) { const r = b.getBoundingClientRect(); const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); if (at !== b) out.push('unreachable ' + b.textContent) }
  return [...new Set(out)]
})
const shot = async name => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await pg.mouse.move(5, 300); await pg.waitForTimeout(1500); await pg.screenshot({ path: path.join(shots, name) }) } }

async function main() {
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${server.address().port}/`
  browser = await chromium.launch({ channel: 'chrome', headless: true })

  // ---------- the screenshots, 1600x900 at scale 2 ----------
  if (shots) {
    await open({ scale: 2 })
    await shot('start.png')
    await play(); await shot('play.png')
    await loseTurn(); await shot('fail.png')
    await reloading(() => pg.click('#dp-over .dp-retry')); await puzzleReady()
    await winTurn(); await shot('win.png')
  }

  // ---------- the whole day ----------
  await open()
  check('start screen: box with date, not solved', await entryText() === 'December 25 \u00B7 Not solved yet', await entryText())
  const keysBefore = await pg.evaluate(() => Object.keys(localStorage))
  await play()
  const first = await fullState()
  const s = JSON.parse(first)
  check('starts at the Activate step with the position loaded', s.phase === 'Activate' && s.mode === 'activate' && s.p === 0 && s.round >= 5 && s.players.length === 2 && s.players[0][0] === 10, { phase: s.phase, mode: s.mode, round: s.round })
  check('no upkeep draw: hand is the position\'s hand', await G(`G.players[0].hand.length + G.players[0].deck.length + G.players[1].hand.length`) === await G('G.puzzle==="fixture-a"?2:0'))
  check('puzzle game is marked: no learning', await G('G.learned === true && G.puzzle != null'))
  check('panel text', (await pg.textContent('#dp-panel')).replace(/\s+/g, ' ').includes('Daily puzzleDecember 25 Win this turn') || /Daily puzzle.*December 25.*Win this turn.*Start over.*Hint.*Leave/s.test(await pg.textContent('#dp-panel')))
  const newGameShown = () => pg.evaluate(() => { const seen = c => (c.text === 'New game') || (c.children || []).some(seen); return seen(__table.layers.hud) })
  const goal = await pg.textContent('#dp-panel .dp-target')
  check('panel says how many points win', goal === `First to ${FIXTURE[0].position.vpTarget} points`, goal)
  check('New game button hidden', !(await newGameShown()))

  await reloading(() => pg.click('.dp-again')); await puzzleReady()
  check('start over without a move counts nothing', await tries() === 0, await tries())
  check('start over without a move: same state', await fullState() === first)

  // make moves, leave things open, then start over
  await pg.click('.dp-hintbtn')
  check('hint shows the puzzle\'s hint', /Their voter is in the way/.test(await pg.textContent('.dp-hint')) && await pg.isVisible('.dp-hint'))
  const m = await pg.evaluate(() => __table.m.s)
  await pg.mouse.click(64 * m, 25 * m); await settle()
  check('Shop button opens the shop', await pg.locator('#shopDrawer.open').count() === 1)
  await pg.mouse.click(64 * m, 25 * m); await settle()
  await killVoter()
  check('a move changed the board', await fullState() !== first)
  await reloading(() => pg.click('.dp-again')); await puzzleReady()
  const again = await fullState()
  check('start over after a move: exactly the first state', again === first, { first, again })
  check('start over after a move counts one try', await tries() === 1, await tries())

  // start over in the middle of choosing a target (nothing has happened yet)
  const mine = await view(await uidOf(0, 0))
  await pg.mouse.click(mine.x + mine.w / 2, mine.y + mine.h * 0.65); await pg.waitForFunction(() => RACE.G.target)
  await reloading(() => pg.click('.dp-again')); await puzzleReady()
  check('start over during a target prompt: first state again', await fullState() === first)

  // lose
  const before = await tries()
  await loseTurn()
  check('a lost turn counts one try', await tries() === before + 1, [before, await tries()])
  check('the next turn has not begun', await G('G.round') === s.round && !(await G('G.over')), await G('[G.round,G.phase,G.over]'))
  check('fail box buttons', /Not this time.*did not win.*Try again.*Show solution.*Leave/s.test(await pg.textContent('#dp-over')))
  await pg.keyboard.press('p'); await pg.waitForTimeout(200)
  await pg.click('#dp-over .dp-show')
  const steps = await pg.locator('#dp-over .dp-steps li').allTextContents()
  check('solution lists numbered plain steps', steps.length === 4 && steps[0] === 'Activate Assassinate (Capital)' && steps[1] === "Target Rival's Voter (Coast)", steps)
  await reloading(() => pg.click('#dp-over .dp-retry')); await puzzleReady()
  check('try again: first state', await fullState() === first)

  // win
  const tb = await tries()
  await winTurn()
  check('win box, not the game-over screen', await pg.textContent('#dp-over h2') === 'Solved!' && await pg.evaluate(() => __table.layers.over.children.length === 0 && document.getElementById('modal').hidden))
  check('win counts the solving try', await tries() === tb + 1 && await pg.textContent('.dp-tries') === String(tb + 1), [tb, await tries()])
  check('solved after Show solution adds nothing to the streak', await pg.textContent('.dp-streak') === '0', await pg.textContent('.dp-streak'))
  check('next puzzle countdown to local midnight', await pg.textContent('.dp-next') === 'Next puzzle in 12:00', await pg.textContent('.dp-next'))
  await pg.click('.dp-copy'); await pg.waitForTimeout(200)
  const clip = await pg.evaluate(() => navigator.clipboard.readText())
  check('copy result', clip === `RACE daily puzzle, December 25: solved in ${tb + 1} tries`, clip)
  const keysAfter = await pg.evaluate(() => Object.keys(localStorage))
  const added = keysAfter.filter(k => !keysBefore.includes(k))
  check('nothing but race.puzzle and the coins are written (no learning, stats or saved game)', added.every(k => k === 'race.puzzle' || k === 'race.collection'), added)

  await reloading(() => pg.click('#dp-over .dp-leave'))
  check('leave: normal start screen', await pg.isVisible('#ui-start') && !(await pg.locator('#dp-panel, #dp-over').count()))
  check('solved state after reload', await entryText() === 'December 25 \u00B7 Solved', await entryText())

  // replaying a solved puzzle changes nothing
  const saved = JSON.stringify(await store())
  await play(); await loseTurn(); await pg.click('#dp-over .dp-show')
  await reloading(() => pg.click('#dp-over .dp-retry')); await puzzleReady()
  await winTurn()
  check('replaying a solved puzzle changes nothing', JSON.stringify(await store()) === saved, [saved, await store()])
  await reloading(() => pg.click('#dp-over .dp-leave'))

  // leave in the middle, then the first turn of a normal game
  await play(); await killVoter(); await settle()
  await reloading(() => pg.click('.dp-quit'))
  await pg.selectOption('#ui-lv1', 'easy')
  await pg.evaluate(() => { let n = 7; Math.random = () => { n = (n * 48271) % 2147483647; return n / 2147483647 } })   // the same deal every run
  await pg.click('#ui-start')
  await mode('lay'); await settle()
  check('normal game: New game button back, no panel, no puzzle flag', await newGameShown() && !(await pg.locator('#dp-panel').count()) && await G('G.puzzle === undefined && !G.learned'))
  // lay one card with the number key, then click through the turn
  const hand = await G('G.players[0].hand[0].uid'), hv = await view(hand)
  await pg.mouse.move(hv.x + 20, hv.y + 20); await pg.waitForTimeout(400)
  await pg.keyboard.press('1'); await settle()
  check('normal game: a card was laid', await G('G.districts[0].cards.some(c=>c.owner===0)'), await G('G.districts[0].cards.map(c=>c.id)'))
  for (let i = 0; i < 80 && (await G('G.round')) < 2; i++) {
    const step = await G(`({ modal: !document.getElementById('modal').hidden, target: !!G.target, manip: !!G.manip, mine: G.ui.p === 0 && G.ui.mode !== 'idle' })`)
    if (step.manip) await pg.click('#manip-win .mp-done')
    else if (step.modal) {
      const end = pg.locator('#modal button:text("End step")')
      await ((await end.count()) ? end : pg.locator('#modal button:visible').last()).click()
    }
    else if (step.target && await pg.locator('#shopGrid .shopc.can-pick').count()) await pg.locator('#shopGrid .shopc.can-pick').first().click()
    else if (step.target) await pg.evaluate(() => {   // a prompt on the table: take the first answer
      const t = RACE.G.target
      RACE.pickTarget(t.cancel || t.optional ? null : t.kind === 'district' ? [...t.ok][0] : t.kind === 'yesno' ? false : findCard([...t.ok][0]))
    })
    else if (step.mine) await (await G('G.ui.mode') === 'buy' ? pg.keyboard.press('d') : clickPhase())   // the open shop covers the button
    await pg.waitForTimeout(600)
  }
  check('normal game: first turn played', await G('G.round') === 2, await G('[G.round,G.phase,G.ui.mode,G.ui.p]'))

  // ---------- streak over consecutive dates and a gap ----------
  await open({ date: '2026-03-07T12:00:00', tz: 'America/New_York' })
  const day = async (date, expectStreak) => {
    await pg.clock.setFixedTime(new Date(date)); await reload()
    await play(); await winTurn()
    check(`streak on ${date.slice(0, 10)} is ${expectStreak}`, await pg.textContent('.dp-streak') === String(expectStreak) && await pg.textContent('.dp-tries') === '1', [await pg.textContent('.dp-streak'), await pg.textContent('.dp-tries')])
    const hint = await G('G.puzzle')
    await reloading(() => pg.click('#dp-over .dp-leave'))
    return hint
  }
  const a = await day('2026-03-07T12:00:00-05:00', 1)
  const b = await pg.evaluate(() => 0).then(() => day('2026-03-08T12:00:00-04:00', 2))   // the clocks change this night
  const c = await day('2026-03-09T00:30:00-04:00', 3)
  await day('2026-03-11T12:00:00-04:00', 1)
  check('the puzzle moves on by one each date, across a clock change', a !== b && b !== c && a === c, [a, b, c])

  // ---------- the same date gives the same puzzle everywhere ----------
  const on = async (date, tz) => { await open({ date, tz }); await play(); return [await G('G.puzzle'), await pg.textContent('#dp-panel .dp-head span')] }
  const east = await on('2026-03-10T00:30:00+14:00', 'Pacific/Kiritimati'), west = await on('2026-03-10T23:30:00-11:00', 'Pacific/Pago_Pago')
  check('same puzzle for the same date in two time zones', JSON.stringify(east) === JSON.stringify(west), [east, west])

  // ---------- no puzzles, blocked and corrupt storage ----------
  await open({ puzzles: [] })
  check('no puzzles: the box is hidden and the game works', !(await pg.locator('.dp-entry').count()) && await pg.isVisible('#ui-start'))
  await open({ init: `localStorage.setItem('race.puzzle','{{{not json')` })
  await play(); await loseTurn()
  check('corrupt storage (bad JSON): starts clean', await tries() === 1)
  await open({ init: `localStorage.setItem('race.puzzle',JSON.stringify({days:{'2026-12-25':{tries:'x',solved:'yes'}}}))` })
  check('corrupt storage (bad values): reads as not solved', /Not solved yet/.test(await entryText()))
  await open({ init: `for (const m of ['getItem','setItem','removeItem']) Storage.prototype[m] = () => { throw new DOMException('blocked', 'SecurityError') }` })
  await play(); await loseTurn()
  await reloading(() => pg.click('#dp-over .dp-retry')); await puzzleReady()
  await winTurn()
  check('blocked storage: try again and tries still work', await pg.textContent('.dp-tries') === '2', await pg.textContent('.dp-tries'))

  // ---------- layout ----------
  for (const [w, h] of [[1600, 900], [1280, 720], [1920, 1080], [1024, 640], [800, 600]]) {
    await open({ size: { width: w, height: h } })
    const box = await pg.evaluate(() => { const u = document.getElementById('ui-setup'), out = []; for (const sel of ['#ui-setup h1', '.dp-entry button', '#ui-start']) { document.querySelector(sel === '.dp-entry button' ? '#ui-tab-puzzles' : '#ui-tab-play').click(); const e = document.querySelector(sel); e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); if (r.top < 0 || r.bottom > innerHeight) out.push(sel) } document.querySelector('#ui-tab-play').click(); u.scrollTop = 0; return out })
    check(`${w}x${h}: start screen all reachable`, !box.length, box)
    await play()
    const folded = await pg.locator('#dp-panel.dp-fold').count()
    if (w >= 1280) check(`${w}x${h}: the panel is open, not folded`, !folded)
    if (folded) {
      const c = (await covered()).filter(x => !x.startsWith('unreachable'))   // its buttons are hidden while folded
      check(`${w}x${h}: folded panel covers nothing`, !c.length, c)
      await pg.click('#dp-panel .dp-head')
    }
    await pg.click('.dp-hintbtn'); await pg.waitForTimeout(200)
    const c = await covered()
    if (!folded) check(`${w}x${h}: panel covers nothing (hint open)`, !c.length, c)
    check(`${w}x${h}: panel buttons reachable with the hint open`, await pg.isVisible('.dp-hint') && !c.some(x => /unreachable|off screen/.test(x)), c)
    if (shots && w !== 1600) { await pg.screenshot({ path: path.join(shots, `play-${w}x${h}.png`) }) }
    await loseTurn(); await pg.click('#dp-over .dp-show')
    const r = await pg.evaluate(() => { const b = document.querySelector('#dp-over .dp-box').getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight && b.left >= 0 && b.right <= innerWidth })
    check(`${w}x${h}: solution box fits`, r)
  }

  check('the card being resolved never sits under the panel', respChecks.length > 0 && respChecks.every(x => x), respChecks)
  check('no console errors', !errors.length, errors.slice(0, 5))
}

main().catch(async e => {
  fail++; console.log('FAIL (stopped)', e.stack || e); if (errors.length) console.log(errors.slice(0, 5))
  if (pg && !pg.isClosed()) {
    await pg.screenshot({ path: path.join(os.tmpdir(), 'race-puzzle-fail.png') }).catch(() => {})
    console.log(await G('JSON.stringify([G.phase,G.ui.mode,G.ui.p,G.busy,!!G.target,!!G.resp,G.players.map(p=>p.vp),G.log.slice(0,8),document.getElementById("modal").textContent.slice(0,150)])').catch(x => x.message))
  }
})
  .finally(async () => { console.log(`\n${pass} passed, ${fail} failed`); if (browser) await browser.close(); server.close(); process.exitCode = fail ? 1 : 0 })
