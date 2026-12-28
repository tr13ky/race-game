#!/usr/bin/env node
// Player puzzles by real clicks: build one, win it, publish, play it as another player, rate it, plus hostile rows and seeded randomness.
// Uses the local copy of the database (?puzzles=local&user=NAME).
// Usage: node tests/puzzle-custom.cjs [vite build folder] [screenshot folder]
// CHROME_PATH=/path/to/chromium picks a browser when the Chrome channel does not start.
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), { execSync } = require('child_process')
const { chromium } = require('../../cardtests/pw.cjs')
const UI = path.resolve(__dirname, '..')
const shots = process.argv[3] ? path.resolve(process.argv[3]) : null
let dir = process.argv[2] ? path.resolve(process.argv[2]) : null
if (!dir) {
  dir = path.join(os.tmpdir(), 'race-puzzle-build')
  execSync(`npx vite build --outDir "${dir}" --emptyOutDir --logLevel error`, { cwd: UI, stdio: 'inherit' })
}
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp' }
const server = http.createServer((q, r) => {
  const p = decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'), f = path.join(dir, p)
  if (p === '/favicon.ico') { r.statusCode = 204; return r.end() }
  if (!f.startsWith(dir) || !fs.existsSync(f)) { r.statusCode = 404; return r.end() }
  r.setHeader('Content-Type', TYPES[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(r)
})

let pass = 0, fail = 0
const check = (name, ok, detail) => { if (ok) { pass++; console.log('ok  ', name) } else { fail++; console.log('FAIL', name, detail === undefined ? '' : JSON.stringify(detail).slice(0, 900)) } return ok }
const errors = []
let browser, base, ctx, pg

async function open({ size = { width: 1600, height: 900 }, scale = 1, touch = false } = {}) {
  if (ctx) await ctx.close()
  ctx = await browser.newContext({ viewport: size, deviceScaleFactor: scale, hasTouch: touch, isMobile: touch, permissions: ['clipboard-read', 'clipboard-write'] })
  pg = await ctx.newPage()
  pg.on('pageerror', e => errors.push(String(e.stack || e)))
  pg.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
}
const ready = () => pg.waitForFunction('window.__ready', null, { timeout: 90000 })
const go = async (user, extra = '') => { await pg.goto(`${base}?puzzles=local&user=${user}${extra}`); await ready() }
// an action that reloads the page
async function reloading(act) { await Promise.all([pg.waitForEvent('load'), act()]); await ready() }
const G = expr => pg.evaluate(`(()=>{const G=RACE.G;return ${expr}})()`)
const mode = m => pg.waitForFunction(m => RACE.G && RACE.G.ui.mode === m && RACE.G.ui.p === 0 && !RACE.G.busy, m, { timeout: 60000 })
const settle = () => pg.waitForTimeout(900)
const puzzleReady = async () => { await mode('activate'); await settle() }
const view = uid => pg.evaluate(uid => { const b = __table.views.get('c' + uid).getBounds(); return { x: b.x, y: b.y, w: b.width, h: b.height } }, uid)
const uidOf = (district, owner) => G(`G.districts[${district}].cards.find(c=>c.owner===${owner}).uid`)
const phaseButton = () => pg.evaluate(() => { const m = __table.m; return [m.W - 141 * m.s, m.H - 37 * m.s] })
const clickPhase = async () => pg.mouse.click(...await phaseButton())
async function killVoter() {
  const mine = await view(await uidOf(0, 0))
  await pg.mouse.click(mine.x + mine.w / 2, mine.y + mine.h * 0.65)
  await pg.waitForFunction(() => RACE.G.target)
  await settle()
  const theirs = await view(await uidOf(2, 1))
  await pg.mouse.click(theirs.x + theirs.w / 2, theirs.y + theirs.h / 2)
  await pg.waitForFunction(() => !RACE.G.districts[2].cards.some(c => c.owner === 1))
}
async function commitVotes() {
  await mode('vote'); await settle()
  await pg.click('#vote-panel button[data-adj="1"]')
  await clickPhase()
}
async function loseTurn() {
  await clickPhase()
  await pg.click('#modal button:text("End step")')
  await commitVotes(); await pg.waitForSelector('#dp-over h2:text("Not this time")')
}
async function winTurn() {
  await killVoter()
  await commitVotes()
  await pg.waitForSelector('#dp-over h2:text-matches("Solved!|You beat it")')
}

// ---------- the creator, by clicks ----------
const draft = () => pg.evaluate(() => JSON.parse(localStorage.getItem('race.puzzle.draft') || 'null'))
const db = () => pg.evaluate(() => JSON.parse(localStorage.getItem('race.puzzleDb') || 'null'))
const step = async (key, value) => { const i = pg.locator(`#pe input[data-key="${key}"]`); await i.fill(String(value)); await i.press('Enter'); await i.evaluate(e => e.blur()) }
async function addCards(zoneKey, ids, rival = false) {
  await pg.click(`#pe [data-key="${zoneKey}-add"]`)
  if (rival) await pg.click('#pe .pe-who button:nth-child(2)')
  for (const id of ids) await pg.click(`#pe .pe-pick[data-card="${id}"]`)
  await pg.click('#pe .pe-picker .pe-done')
}
// the fixture board: kill the rival's Voter, then one vote for President wins
async function buildBoard() {
  await step('vp0', 10); await step('vp1', 9); await step('pop1', 4); await step('money0', 1)
  await pg.selectOption('#pe [data-key="president"]', '1')
  await addCards('d0', ['assassinate'])
  await addCards('d1', ['voter'])
  await addCards('d2', ['voter'], true)
}
// the start screen's Puzzles tab (already on it after coming back from the list or the creator)
const puzzles = touch => pg[touch ? 'tap' : 'click']('#ui-tab-puzzles')
const overflow = () => pg.evaluate(() => {
  const root = document.querySelector('#pe .pe-scroll') || document.getElementById('pl') || document.documentElement, W = root.clientWidth, out = []
  if (root.scrollWidth > W + 1) out.push('scrolls sideways by ' + (root.scrollWidth - W))
  for (const e of root.querySelectorAll('button,input,select')) { const r = e.getBoundingClientRect(); if (r.width && (r.left < -1 || r.right > W + 1)) out.push(e.className + ' ' + e.textContent.slice(0, 20)) }
  return out
})
const shot = async name => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await pg.mouse.move(1, 1); await pg.waitForTimeout(900); await pg.screenshot({ path: path.join(shots, name) }) } }

async function main() {
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${server.address().port}/`
  browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, headless: true } : { channel: 'chrome', headless: true })

  // ---------- user A: build, test, win, publish ----------
  await open({ scale: 2 })
  await go('A')
  check('start screen: Player puzzles box with Browse and Create', await pg.locator('.pp-entry .pp-browse').count() === 1 && await pg.locator('.pp-entry .pp-create').count() === 1)
  await shot('start.png')
  await puzzles()
  await pg.click('.pp-browse')
  await pg.waitForSelector('#pl .pl-state:text("No puzzles yet")')
  check('empty list says so', true)
  await pg.click('#pl .pl-back')
  await pg.click('.pp-create')
  check('Publish is off and says why before a win', await pg.isDisabled('#pe .pe-publish') && (await pg.textContent('#pe .pe-status')) === 'Win it once to publish.')
  await step('vp0', 12)
  await pg.click('#pe .pe-test')
  check('a board that cannot be valid is explained, not started', (await pg.textContent('#pe .pe-status.bad')).includes('already have enough points'), await pg.textContent('#pe .pe-status'))
  await buildBoard()
  await pg.fill('#pe .pe-title', 'Silence the voter')
  await pg.click('#pe .pe-details summary')
  await pg.fill('#pe [data-key="author"]', 'Alice')
  await pg.fill('#pe [data-key="hint"]', 'Their voter is in the way.')
  let d = await draft()
  check('draft saved with the board', d.title === 'Silence the voter' && d.position.districts[0].cards[0] === 'assassinate' && d.position.districts[2].cards[0].owner === 1 && d.position.players[0].vp === 10, d.position)

  // the card menu
  await pg.click('#pe [data-key="d1-0"]')
  await pg.click('#pe .pe-menu button[aria-label="More votes"]')
  d = await draft()
  check('card menu: votes', d.position.districts[1].cards[0].votes === 1, d.position.districts[1])
  await pg.click('#pe .pe-menu button[aria-label="Less votes"]')
  await pg.click('#pe .pe-menu .pe-done')
  await pg.click('#pe [data-key="d0-0"]')
  check('card menu: no attack on a card that is not a unit', await pg.locator('#pe .pe-menu button[aria-label="More attack added"]').count() === 0)
  await pg.click('#pe .pe-menu .pe-done')
  await pg.click('#pe [data-key="d1-0"]')
  await pg.click('#pe .pe-menu button[aria-label="More attack added"]')
  check('card menu: attack on a unit', (await draft()).position.districts[1].cards[0].atkMod === 1)
  await shot('card-menu.png')
  await pg.click('#pe .pe-menu button[aria-label="Less attack added"]')
  await pg.click('#pe .pe-menu .pe-done')
  await addCards('h', ['hawk', 'dove'])
  await pg.click('#pe [data-key="h-1"]'); await pg.click('#pe .pe-menu .pe-left')
  check('card menu: move', (await draft()).position.players[0].hand.join() === 'dove,hawk')
  await pg.click('#pe .pe-menu .pe-remove')
  await pg.click('#pe [data-key="h-0"]'); await pg.click('#pe .pe-menu .pe-remove')
  check('card menu: remove', (await draft()).position.players[0].hand.length === 0)
  await pg.click('#pe [data-key="d0-add"]')
  await pg.fill('#pe .pe-search', 'voter')
  check('picker search narrows the grid', await pg.locator('#pe .pe-pick:visible').count() < 40 && await pg.isVisible('#pe .pe-pick[data-card="voter"]') && !(await pg.isVisible('#pe .pe-pick[data-card="assassinate"]')))
  await pg.fill('#pe .pe-search', '')
  check('picker shows whole cards with their names', await pg.evaluate(() => [...document.querySelectorAll('#pe .pe-pick')].slice(0, 16).every(b => { const i = b.querySelector('img').getBoundingClientRect(), n = b.querySelector('.pe-name').getBoundingClientRect(), r = b.getBoundingClientRect(); return i.height > i.width * 1.3 && n.bottom <= r.bottom + 1 })))
  await shot('picker.png')
  await pg.keyboard.press('Escape')
  check('Escape closes the picker', await pg.locator('#pe .pe-modal').count() === 0)

  // reload: the draft is still there
  await go('A'); await puzzles(); await pg.click('.pp-create')
  check('draft survives a reload', (await pg.inputValue('#pe .pe-title')) === 'Silence the voter' && await pg.locator('#pe .pe-district .pe-card').count() === 3)
  await shot('creator.png')

  // a number typed and followed straight by a click: both happen
  await pg.fill('#pe input[data-key="vp0"]', '12')
  await pg.click('#pe .pe-test')
  check('typing a number, then Test: the typed number counts', (await pg.locator('#pe .pe-status.bad').count()) === 1)
  await step('vp0', 10)

  // test it: lose once, then win
  await pg.click('#pe .pe-test'); await puzzleReady()
  check('testing panel', (await pg.textContent('#dp-panel .dp-head')).includes('Testing your puzzle'))
  await loseTurn()
  check('draft failed box: Try again and Back to editing', await pg.locator('#dp-over .dp-retry').count() === 1 && await pg.locator('#dp-over .dp-edit').count() === 1 && await pg.locator('#dp-over .dp-rate').count() === 0)
  await reloading(() => pg.click('#dp-over .dp-retry')); await puzzleReady()
  await winTurn()
  d = await draft()
  check('won draft is marked solved with a readable solution', !!d.solved && d.solution.length > 1 && d.solution.length <= 60 && d.solution.some(s => /Assassinate/.test(s)) && d.solution.every(s => !/[<>]/.test(s)), d.solution)
  console.log('     solution:', JSON.stringify(d.solution))
  await shot('beat.png')
  await reloading(() => pg.click('#dp-over .dp-edit'))
  check('back in the creator with the draft intact, Publish on', (await pg.inputValue('#pe .pe-title')) === 'Silence the voter' && !(await pg.isDisabled('#pe .pe-publish')))
  // a board change removes the mark
  await step('money0', 2)
  check('a board change removes the solved mark', await pg.isDisabled('#pe .pe-publish') && !(await draft()).solved)
  await step('money0', 1)
  check('changing it back does not restore it', await pg.isDisabled('#pe .pe-publish'))
  await pg.click('#pe .pe-test'); await puzzleReady(); await winTurn()
  await reloading(() => pg.click('#dp-over .dp-publish'))
  await pg.waitForSelector('#pe .pe-status:has-text("Published!")')
  let rows = Object.values((await db()).puzzles)
  check('published once, with author, hint and solution', rows.length === 1 && rows[0].author === 'Alice' && rows[0].hint === 'Their voter is in the way.' && JSON.parse(rows[0].data).solution.length > 1, rows)
  check('Publish cannot be pressed twice', await pg.isDisabled('#pe .pe-publish'))

  // a second puzzle: same board, new title
  await pg.fill('#pe .pe-title', 'Second try')
  await step('money0', 3)
  await pg.click('#pe .pe-test'); await puzzleReady(); await winTurn()
  await reloading(() => pg.click('#dp-over .dp-publish'))
  await pg.waitForSelector('#pe .pe-status:has-text("Published!")')
  check('second puzzle published', Object.keys((await db()).puzzles).length === 2)
  await pg.click('#pe .pe-clear'); await pg.click('#pe .pe-clear-yes')
  check('Clear board keeps the title and empties the board', await pg.locator('#pe .pe-card').count() === 0 && (await pg.inputValue('#pe .pe-title')) === 'Second try')

  // ---------- deck, discard and shop: open zones, and their order reaches the game ----------
  check('creator: deck, discard and shop are shown, purge and next in shop are folded', await pg.isVisible('#pe [data-key="k-add"]') && await pg.isVisible('#pe [data-key="x-add"]') && await pg.isVisible('#pe [data-key="s-add"]') && !(await pg.isVisible('#pe [data-key="p-add"]')) && !(await pg.isVisible('#pe [data-key="n-add"]')))
  await buildBoard()
  await addCards('k', ['hawk', 'dove']); await addCards('x', ['voter']); await addCards('s', ['blonde'])
  await pg.click('#pe .pe-more summary'); await addCards('n', ['hawk', 'dove'])
  await pg.click('#pe [data-key="k-1"]'); await pg.click('#pe .pe-menu .pe-left'); await pg.click('#pe .pe-menu .pe-done')
  await pg.click('#pe [data-key="n-0"]'); await pg.click('#pe .pe-menu .pe-right'); await pg.click('#pe .pe-menu .pe-done')
  check('deck cards are numbered in draw order', (await pg.locator('#pe [data-zone="deck"] .pe-order').allTextContents()).join() === '1,2' && (await pg.getAttribute('#pe [data-key="k-0"]', 'data-card')) === 'dove')
  await shot('zones-order.png')
  await pg.click('#pe .pe-test'); await puzzleReady()
  // the game draws from the end of its lists
  const zones = await G(`[[...G.players[0].deck].reverse().map(c=>c.id), G.players[0].discard.map(c=>c.id), G.shop, [...G.shopDeck].reverse()]`)
  check('the test game has the deck, discard, shop and next in shop in order', JSON.stringify(zones) === JSON.stringify([['dove', 'hawk'], ['voter'], ['blonde'], ['dove', 'hawk']]), zones)
  await reloading(() => pg.click('#dp-panel .dp-quit'))
  await pg.waitForSelector('#pe')
  await pg.click('#pe .pe-back')
  check('Back from the creator returns to the Puzzles tab', await pg.isVisible('.pp-create') && !(await pg.isVisible('#ui-start')))

  // ---------- user B: find, lose, solve, rate ----------
  await go('B')
  await puzzles(); await pg.click('.pp-browse'); await pg.waitForSelector('#pl .pl-row')
  check('B sees both, unrated, newest first among equals', (await pg.locator('#pl .pl-title').allTextContents()).join() === 'Second try,Silence the voter' && (await pg.locator('#pl .pl-rating').allTextContents()).join() === 'New,New')
  const rowOf = t => pg.locator('#pl .pl-row', { hasText: t })
  await rowOf('Silence the voter').locator('.pl-play').click(); await puzzleReady()
  const panel = await pg.textContent('#dp-panel .dp-head')
  check('custom panel: title and author', panel.includes('Silence the voter') && panel.includes('by Alice'), panel)
  await pg.click('#dp-panel .dp-hintbtn')
  check('custom hint', (await pg.textContent('#dp-panel .dp-hint')) === 'Their voter is in the way.')
  await loseTurn()
  await pg.waitForSelector('#dp-over .dp-stars button')
  check('failed box: Try again, Show solution, stars, Leave', await pg.locator('#dp-over .dp-retry').count() === 1 && await pg.locator('#dp-over .dp-show').count() === 1 && await pg.locator('#dp-over .dp-stars button').count() === 5 && await pg.locator('#dp-over .dp-leave').count() === 1)
  await pg.click('#dp-over .dp-show')
  check('solution is shown', await pg.locator('#dp-over .dp-steps li').count() > 1)
  await reloading(() => pg.click('#dp-over .dp-retry')); await puzzleReady()
  await winTurn()
  await pg.waitForSelector('#dp-over .dp-stars button')
  check('solved box counts the tries', (await pg.textContent('#dp-over .dp-tries')) === '2')
  await pg.click('#dp-over button[aria-label="5 stars"]')
  await pg.waitForSelector('#dp-over .dp-ratemsg:has-text("Saved")')
  await shot('solved.png')
  await pg.click('#dp-over .dp-report-ask'); await pg.click('#dp-over .dp-report-no')
  check('report can be cancelled', !Object.keys((await db()).reports).length)
  await pg.click('#dp-over .dp-report-ask'); await pg.click('#dp-over .dp-report-yes')
  await pg.waitForSelector('#dp-over .dp-report:has-text("Reported")')
  check('report is stored once', Object.keys((await db()).reports).length === 1)
  const own = await pg.evaluate(() => [localStorage.getItem('race.puzzle'), JSON.parse(localStorage.getItem('race.puzzle.custom'))])
  check('custom puzzles keep their own record, not the daily one', own[0] === null && Object.values(own[1]).some(r => r.solved && r.tries === 2 && r.shown), own)
  await reloading(() => pg.click('#dp-over .dp-leave'))
  await pg.waitForSelector('#pl .pl-row')
  check('Leave returns to the list: rated on top, Solved mark', (await pg.locator('#pl .pl-title').allTextContents())[0] === 'Silence the voter' && await rowOf('Silence the voter').locator('.pl-solved').count() === 1 && (await rowOf('Silence the voter').locator('.pl-rating').textContent()).includes('5.0 (1)'))

  await rowOf('Second try').locator('.pl-play').click(); await puzzleReady(); await loseTurn()
  await pg.waitForSelector('#dp-over .dp-stars button')
  await pg.click('#dp-over button[aria-label="2 stars"]'); await pg.waitForSelector('#dp-over .dp-ratemsg:has-text("Saved")')
  await reloading(() => pg.click('#dp-over .dp-leave')); await pg.waitForSelector('#pl .pl-row')
  check('order by rating: 5 stars above 2 stars', (await pg.locator('#pl .pl-title').allTextContents()).join() === 'Silence the voter,Second try')
  await shot('list.png')
  await pg.click('#pl [data-tab="new"]'); await pg.waitForSelector('#pl .pl-row')
  check('Newest tab', (await pg.locator('#pl .pl-title').allTextContents()).join() === 'Second try,Silence the voter')
  await pg.click('#pl [data-tab="mine"]'); await pg.waitForSelector('#pl .pl-state:text("You have not published")')
  check('Mine is empty for B', true)

  // re-rate replaces the old stars
  await pg.click('#pl [data-tab="top"]'); await pg.waitForSelector('#pl .pl-row')
  await rowOf('Silence the voter').locator('.pl-play').click(); await puzzleReady(); await loseTurn()
  await pg.waitForSelector('#dp-over .dp-stars button.on')
  check('earlier rating is shown', await pg.locator('#dp-over .dp-stars button.on').count() === 5)
  await pg.click('#dp-over button[aria-label="1 star"]'); await pg.waitForSelector('#dp-over .dp-ratemsg:has-text("Saved")')
  const rated = Object.values((await db()).puzzles).find(p => p.title === 'Silence the voter')
  check('re-rating replaces', rated.count === 1 && rated.sum === 1, rated)

  // the copy link, and opening it
  await reloading(() => pg.click('#dp-over .dp-leave')); await pg.waitForSelector('#pl .pl-row')
  await rowOf('Second try').locator('.pl-copy').click()
  const link = await pg.evaluate(() => navigator.clipboard.readText())
  check('Copy link', /\?puzzles=local&puzzle=[A-Za-z0-9_-]+$/.test(link), link)
  await go('B', '&' + link.split('&').pop()); await puzzleReady()
  check('?puzzle=ID starts that puzzle', (await pg.textContent('#dp-panel .dp-head')).includes('Second try'))
  await reloading(() => pg.click('#dp-panel .dp-quit')); await pg.waitForSelector('#pl .pl-row')
  check('Leave drops ?puzzle= and returns to the list', !/[?&]puzzle=/.test(pg.url()), pg.url())
  await go('B', '&puzzle=nothing-here')
  await pg.waitForSelector('#pl .pl-note:has-text("not found")')
  check('a dead link says the puzzle was not found', true)

  // ---------- A: own puzzle has no stars; delete ----------
  await go('A'); await puzzles(); await pg.click('.pp-browse'); await pg.waitForSelector('#pl .pl-row')
  await rowOf('Second try').locator('.pl-play').click(); await puzzleReady(); await loseTurn()
  await pg.waitForTimeout(500)
  check('no stars or Report on your own puzzle', await pg.locator('#dp-over .dp-rate').count() === 0)
  await reloading(() => pg.click('#dp-over .dp-leave')); await pg.waitForSelector('#pl .pl-row')
  await pg.click('#pl [data-tab="mine"]'); await pg.waitForSelector('#pl .pl-delete')
  await rowOf('Second try').locator('.pl-delete').click(); await pg.click('#pl .pl-delete-no')
  check('Delete can be cancelled', await pg.locator('#pl .pl-row').count() === 2)
  await rowOf('Second try').locator('.pl-delete').click(); await pg.click('#pl .pl-delete-yes')
  await pg.waitForFunction(() => document.querySelectorAll('#pl .pl-row').length === 1)
  check('delete own puzzle', Object.keys((await db()).puzzles).length === 1)

  // ---------- a puzzle published before the 1-vote local election keeps the rules it was solved with ----------
  const noteOf = () => pg.evaluate(() => [document.querySelector('#dp-panel .dp-oldrules')?.textContent || '', localCost(), !!RACE.G.oldRules])
  const playFirst = async user => { await go(user); await puzzles(); await pg.click('.pp-browse'); await pg.waitForSelector('#pl .pl-row'); await pg.locator('#pl .pl-play').first().click(); await puzzleReady() }
  await playFirst('C')
  check('a new puzzle plays under the current rules, with no note', String(await noteOf()) === ',1,false', await noteOf())
  const kept = await pg.evaluate(() => localStorage.getItem('race.puzzleDb'))
  await pg.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('race.puzzleDb'))
    for (const row of Object.values(db.puzzles)) { const d = JSON.parse(row.data); delete d.position.rules; row.data = JSON.stringify(d) }
    localStorage.setItem('race.puzzleDb', JSON.stringify(db))
  })
  await playFirst('C')
  const old = await noteOf()
  check('an untagged puzzle says it uses the old rules, and does', /old rules: local elections cost 2 votes/.test(old[0]) && old[1] === 2 && old[2], old)
  await shot('old-rules.png')
  await pg.evaluate(v => localStorage.setItem('race.puzzleDb', v), kept)

  // ---------- hostile rows, paging ----------
  const evil = '<img src=x onerror="window.__pwned=1">'
  await pg.evaluate(evil => {
    const db = JSON.parse(localStorage.getItem('race.puzzleDb')), good = Object.values(db.puzzles)[0]
    const data = JSON.parse(good.data)
    const row = (title, change, extra = {}) => { const d = JSON.parse(JSON.stringify(data)); change(d); return { ...good, ...extra, title, author: evil.slice(0, 16), hint: evil, uid: 'local:evil', data: JSON.stringify(d), count: 1, sum: 5, score: 9 } }
    db.puzzles['h1'] = row(evil.slice(0, 40), d => { d.solution = [evil] })
    db.puzzles['h2'] = row('unknown card', d => { d.position.districts[0].cards = ['not-a-card'] })
    db.puzzles['h3'] = row('proto card', d => { d.position.districts[0].cards = ['__proto__'] })
    db.puzzles['h4'] = { ...row('proto key', () => {}), data: good.data.replace('{"position":{', '{"position":{"__proto__":{"polluted":1},') }
    db.puzzles['h5'] = { ...row('broken', () => {}), data: '{' }
    for (let i = 0; i < 25; i++) db.puzzles['p' + i] = { ...good, title: 'Filler ' + i, uid: 'local:filler', created: i + 1, score: 2 }
    localStorage.setItem('race.puzzleDb', JSON.stringify(db))
  }, evil)
  await go('C'); await puzzles(); await pg.click('.pp-browse'); await pg.waitForSelector('#pl .pl-row')
  const titles = await pg.locator('#pl .pl-title').allTextContents()
  check('hostile rows: bad ones are skipped', !titles.some(t => ['unknown card', 'proto card', 'broken'].includes(t)), titles)
  check('a markup title is shown as text', titles.includes(evil.slice(0, 40)) && await pg.locator('#pl img').count() === 0, titles)
  check('20 per page with Show more', await pg.locator('#pl .pl-row').count() <= 20 && await pg.locator('#pl .pl-more').count() === 1)
  await pg.click('#pl .pl-more'); await pg.waitForFunction(() => document.querySelectorAll('#pl .pl-row').length > 20)
  check('Show more adds the next page', await pg.locator('#pl .pl-more').count() === 0)
  await pg.locator('#pl .pl-row[data-id="h1"] .pl-play').click(); await puzzleReady()
  await pg.click('#dp-panel .dp-hintbtn')
  await loseTurn(); await pg.click('#dp-over .dp-show')
  check('hostile title, hint and solution do nothing', await pg.evaluate(() => !window.__pwned && !({}).polluted && !document.querySelector('#dp-panel img[src="x"], #dp-over img[src="x"]')) && (await pg.textContent('#dp-over .dp-steps')).includes('onerror'))

  // ---------- seeded randomness ----------
  await go('C')
  const run = seeded => pg.evaluate(seeded => {
    const side = () => ({ vp: 0, pop: 0, money: 0, hand: [], deck: [], discard: [], purged: [], classified: [] })
    const position = { phase: 'Activate', round: 5, president: 0, vpTarget: 12, seed: 7, players: [side(), side()], districts: [0, 1, 2].map(() => ({ policy: 0, corps: [], cards: [] })), shop: [], shopDeck: [] }
    RacePuzzle.load({ id: 'seed', position }, { seeded })
    const out = JSON.stringify([eval('shuffle')([...Array(30).keys()]), eval('rnd')(1000), eval('rnd')(1000)])
    const on = typeof globalThis.RACE_RND === 'function'
    RacePuzzle.unload()
    return { out, on, off: globalThis.RACE_RND === undefined }
  }, seeded)
  const a = await run(true), b = await run(true), c = await run(false), e = await run(false)
  check('seeded: the same moves give the same result, and unload clears it', a.on && a.off && a.out === b.out, [a, b])
  await go('C')
  check('unseeded (daily and all other play) stays random', !c.on && c.out !== e.out, [c.on])

  // ---------- the daily puzzle still starts ----------
  await puzzles(); await pg.click('.dp-entry button'); await puzzleReady()
  check('the daily puzzle still starts', (await pg.textContent('#dp-panel .dp-head b')) === 'Daily puzzle' && await G('globalThis.RACE_RND===undefined'))

  // ---------- no database set up (firebase-config.js is null; skipped once it is filled in) ----------
  if (/FIREBASE_CONFIG\s*=\s*null/.test(fs.readFileSync(path.join(UI, 'src/firebase-config.js'), 'utf8'))) {
    await pg.goto(base); await ready()
    await puzzles(); await pg.click('.pp-browse')
    check('no database: the list says sharing is not switched on', (await pg.textContent('#pl .pl-rows')) === 'Sharing is not switched on yet. You can still build and test puzzles.' && await pg.isHidden('#pl .pl-tabs'))
    await pg.click('#pl .pl-back'); await pg.click('.pp-create')
    await pg.waitForSelector('#pe .pe-status:has-text("Sharing is not switched on yet")')
    check('no database: the creator says so, Publish off, Test still works', await pg.isDisabled('#pe .pe-publish') && !(await pg.isDisabled('#pe .pe-test')))
  }

  // ---------- phones ----------
  for (const [label, size] of [['phone', { width: 390, height: 844 }], ['narrow', { width: 360, height: 740 }], ['landscape', { width: 844, height: 390 }]]) {
    await open({ size, scale: 2, touch: true })
    await go('P')
    await shot(label + '-start.png')
    check(label + ': start screen fits', await pg.evaluate(() => document.getElementById('ui-setup').scrollWidth <= innerWidth + 1))
    await puzzles(true); await pg.tap('.pp-create')
    await buildBoard()
    await pg.fill('#pe .pe-title', 'A rather long puzzle title here')
    await pg.selectOption('#pe [data-key="policy1"]', { index: 3 })
    await addCards('h', ['hawk', 'dove', 'voter', 'blonde'])
    check(label + ': creator fits', !(await overflow()).length, await overflow())
    await shot(label + '-creator.png')
    await pg.locator('#pe [data-key="policy1"]').scrollIntoViewIfNeeded()
    await shot(label + '-districts.png')
    await pg.locator('#pe .pe-more summary').click()
    await pg.locator('#pe [data-key="s-add"]').scrollIntoViewIfNeeded()
    check(label + ': hand and more zones fit', !(await overflow()).length, await overflow())
    await shot(label + '-zones.png')
    await pg.tap('#pe [data-key="d2-0"]')
    check(label + ': card menu fits', !(await overflow()).length, await overflow())
    await shot(label + '-card-menu.png')
    await pg.tap('#pe .pe-menu .pe-done')
    await pg.tap('#pe [data-key="d0-add"]')
    check(label + ': picker fits, Done is on screen', !(await overflow()).length && await pg.evaluate(() => { const r = document.querySelector('#pe .pe-done').getBoundingClientRect(); return r.bottom <= innerHeight + 1 && r.top >= 0 && document.querySelector('#pe .pe-grid').clientHeight > 100 }), await overflow())
    await shot(label + '-picker.png')
    await pg.tap('#pe .pe-done')
    await pg.tap('#pe .pe-back')
    await pg.evaluate(() => {
      const position = { players: [{}, {}] }
      const data = JSON.stringify({ position, solution: [] }), doc = (title, author, sum, count) => ({ v: 1, uid: 'local:x', title, author, hint: '', data, created: 1, sum, count, score: 3, reports: 0 })
      localStorage.setItem('race.puzzleDb', JSON.stringify({ puzzles: { a: doc('Silence the voter', 'Alice', 55, 12), b: doc('A puzzle with a very long title indeed!!', 'Sixteen letters!', 0, 0) }, ratings: {}, reports: {} }))
    })
    await pg.tap('.pp-browse'); await pg.waitForSelector('#pl .pl-row')
    check(label + ': list fits, average and number of ratings', !(await overflow()).length && (await pg.locator('#pl .pl-rating').allTextContents()).join().includes('4.6 (12)'), await overflow())
    await shot(label + '-list.png')
  }

  check('no page errors or console errors', !errors.length, errors)
}
main().catch(e => { fail++; console.log('FAIL the run stopped', e.stack || e) }).finally(async () => {
  console.log(`\n${pass} passed, ${fail} failed`)
  if (browser) await browser.close()
  server.close()
  process.exit(fail ? 1 : 0)
})
