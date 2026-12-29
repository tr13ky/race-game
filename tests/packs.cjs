#!/usr/bin/env node
// Coins and Super PACs in the real game: what pays, what does not, and the Packs tab.
// Usage: node tests/packs.cjs [vite build folder] [screenshot folder]
// With no build folder it builds into the system temp folder (never ui/dist).
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), { execSync } = require('child_process')
const { chromium } = require('../../cardtests/pw.cjs')
const UI = path.resolve(__dirname, '..')
const shots = process.argv[3] ? path.resolve(process.argv[3]) : null
let dir = process.argv[2] ? path.resolve(process.argv[2]) : null
if (!dir) {
  dir = path.join(os.tmpdir(), 'race-packs-build')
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

async function open({ size = { width: 1600, height: 900 } } = {}) {
  if (ctx) await ctx.close()
  ctx = await browser.newContext({ viewport: size })
  await ctx.addInitScript(`window.__PUZZLES=${JSON.stringify(FIXTURE)}`)
  pg = await ctx.newPage()
  pg.on('pageerror', e => errors.push(String(e.stack || e)))
  pg.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await pg.clock.setFixedTime(new Date('2026-12-25T12:00:00'))
  await pg.goto(base); await ready()
}
const ready = () => pg.waitForFunction('window.__ready', null, { timeout: 90000 })
const reload = async () => { await pg.reload(); await ready() }
const shot = async name => { if (shots) await pg.screenshot({ path: path.join(shots, name + '.png') }) }
const stored = () => pg.evaluate(() => JSON.parse(localStorage.getItem('race.collection') || 'null'))
const coins = async () => (await stored())?.coins ?? 100   // nothing stored yet: the 100 a new player has

async function startGame(bot = 'easy') {
  await pg.selectOption('#ui-lv1', bot)
  await pg.click('#ui-start')
  await pg.waitForFunction(() => window.RACE && RACE.G && RACE.G.ui.mode !== 'idle', null, { timeout: 90000 })
}
// the seat reaches the points target; twice is what a card win during the Election does
const win = (seat = 0, times = 1) => pg.evaluate(([seat, times]) => {
  RACE.G.players[seat].vp = RACE.G.vpWin
  for (let i = 0; i < times; i++) (0, eval)(`gameWon(RACE.G.players[${seat}])`)
}, [seat, times])
const winBox = () => pg.waitForSelector('#modal h3:has-text("RACE!")')
const coinText = () => pg.evaluate(() => [...document.querySelectorAll('.coin-won')].map(e => e.textContent).join('|'))

async function solveDaily() {
  await pg.click('#ui-tab-puzzles'); await pg.click('.dp-entry button')
  await pg.waitForFunction(() => window.RACE.G && RACE.G.ui.mode === 'activate' && !RACE.G.busy, null, { timeout: 60000 })
  await pg.evaluate(() => (0, eval)('gameWon(G.players[0])'))
  await pg.waitForSelector('#dp-over')
}

async function main() {
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${server.address().port}/`
  browser = await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }))

  // ---------- a real bot win ----------
  await open()
  await startGame('hard')
  await win(0, 2)
  await winBox()
  await pg.waitForSelector('#modal .coin-won')
  check('a bot win pays 75 once', await coins() === 175, await stored())
  check('the win box shows the coins and balance', /^\+75 coinsYou have 175Open a Super PAC$/.test(await coinText()), await coinText())
  await pg.waitForTimeout(1500); await shot('win')
  await pg.click('#modal .coin-pac'); await pg.waitForLoadState('load'); await pg.waitForSelector('#ui-tab-packs[aria-selected="true"]'); await ready()
  check('the win box button lands on the Packs tab', await pg.isVisible('.pk-open') && await coins() === 175)

  // ---------- a debug-changed game ----------
  await open()
  await startGame()
  await pg.evaluate(() => RACE.debug.open())
  await pg.fill('#dbg-mon', '7'); await pg.click('#dbg-panel [data-a="mon"]')
  await pg.waitForFunction(() => RACE.G.debugChanged && !RACE.G.busy)
  await win(); await winBox(); await pg.waitForTimeout(500)
  check('a Debug-changed game pays nothing and shows nothing', await coins() === 100 && await coinText() === '', [await coins(), await coinText()])

  // ---------- only opening the menu ----------
  await open()
  await startGame()
  await pg.evaluate(() => { RACE.debug.open(); RACE.debug.close() })
  await win(); await winBox(); await pg.waitForSelector('#modal .coin-won')
  check('opening the Debug menu does not block the reward', await coins() === 140, await coins())

  // ---------- a loss ----------
  await open()
  await startGame()
  await win(1); await winBox(); await pg.waitForTimeout(500)
  check('a loss pays nothing', await coins() === 100 && await coinText() === '')

  // ---------- testing mode ----------
  await open()
  await pg.evaluate(() => { document.querySelector('#ui-tm').checked = true })
  await startGame()
  await win(); await winBox(); await pg.waitForTimeout(500)
  check('testing mode pays nothing', await coins() === 100 && await coinText() === '')

  // ---------- the daily puzzle ----------
  await open()
  await solveDaily()
  check('the daily puzzle pays 100', await coins() === 200, await stored())
  check('the solved box shows it', await pg.textContent('#dp-over .coin-won') === '+100 coins')
  await shot('daily')
  await reload()
  await solveDaily()
  check('replaying the daily pays nothing', await coins() === 200 && await coinText() === '', [await coins(), await coinText()])

  await open()
  await pg.evaluate(() => localStorage.setItem('race.puzzle', JSON.stringify({ days: { '2026-12-25': { tries: 1, solved: true, shown: false } } })))
  await reload()
  await solveDaily()
  check('a day solved before coins existed pays nothing', await coins() === 100 && await coinText() === '')

  // ---------- the Packs tab ----------
  for (const size of [{ width: 1600, height: 900 }, { width: 360, height: 640 }]) {
    const at = ` (${size.width}x${size.height})`
    await open({ size })
    await shot('play-' + size.width)
    check('balance on the Play tab' + at, await pg.textContent('.pk-mini .pk-coins') === '100')
    await pg.click('#ui-tab-packs')
    check('the Packs tab' + at, await pg.textContent('.pk-balance .pk-coins') === '100' && await pg.textContent('.pk-progress') === '0 of 1036 versions' && !await pg.isDisabled('.pk-open'))
    await shot('packs-' + size.width)
    await pg.click('.pk-open')
    await pg.waitForSelector('.po-pack')
    check('the pack waits to be torn: nothing paid yet' + at, await coins() === 100)
    await pg.waitForTimeout(1000)
    await pg.keyboard.press('Enter')   // the pack floats, so it is never still enough to click
    await pg.waitForFunction(() => JSON.parse(localStorage.getItem('race.collection'))?.packs === 1)
    check('opening a pack costs 100' + at, (await coins()) < 100, await stored())   // 0: a first pack has no duplicates
    await pg.waitForTimeout(1500); await shot('opening-' + size.width)
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(800); await pg.keyboard.press('Escape')
    await pg.waitForSelector('.po', { state: 'detached' })
    await shot('closed-' + size.width)
    check('the menu is up to date after closing' + at, await pg.textContent('.pk-balance .pk-coins') === '0' && await pg.textContent('.pk-progress') === '5 of 1036 versions' && await pg.isDisabled('.pk-open') && await pg.textContent('.pk-short') === 'You need 100 more coins')
    await pg.click('.pk-odds summary')
    await pg.click('.pk-collection'); await pg.waitForTimeout(800)
    await shot('collection-' + size.width)
  }

  // ---------- skin order: a real drag, kept over a reload, seen by the game ----------
  await open()
  const id = await pg.evaluate(() => {
    const C = (0, eval)('CARDS'), id = Object.keys(C).find(k => !C[k].token && !C[k].campaign)
    localStorage.setItem('race.collection', JSON.stringify({ v: 1, coins: 0, cards: { [id]: { foil: 1, gold: 1 } } }))
    return id
  })
  await reload()
  const openColl = async () => { await pg.click('#ui-tab-packs'); await pg.click('.pk-collection'); await pg.waitForSelector('.cv-skin') }
  const chips = () => pg.evaluate(() => [...document.querySelectorAll('.cv-skin')].map(c => c.dataset.k).join())
  const gridFinish = () => pg.getAttribute(`.cv-cell .fin[data-id="${id}"]`, 'data-finish')
  // the finishes on the Pixi card views of the local player's hand
  const tableFinishes = () => pg.evaluate(() => [...new Set([...window.__table.views.values()].filter(v => !v.destroyed && v.spec?.mode === 'hand').map(v => v.spec.finish))].join())
  const drag = async (from, to, drop = true) => {
    await pg.waitForTimeout(250)   // chips still sliding would be grabbed in the wrong place
    const a = await pg.locator(`.cv-skin[data-k="${from}"]`).boundingBox(), b = await pg.locator(`.cv-skin[data-k="${to}"]`).boundingBox()
    await pg.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await pg.mouse.down()
    await pg.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 })
    if (drop) await pg.mouse.up()
  }
  const DEF = 'poster-bw,gold,poster-purple,poster-green,poster-blue,poster,foil,none', FOIL = 'poster-bw,foil,gold,poster-purple,poster-green,poster-blue,poster,none'
  await openColl()
  check('the order row starts at the default, no Reset', await chips() === DEF && await pg.isHidden('.cv-reset') && await gridFinish() === 'gold')
  await drag('foil', 'gold', false)
  await pg.keyboard.press('Escape'); await pg.mouse.up()
  check('Escape during a drag restores and keeps the collection open', await chips() === DEF && await pg.isVisible('.cv') && !(await stored()).order, await chips())
  await drag('foil', 'gold')
  check('dragging a chip reorders and saves', await chips() === FOIL && (await stored()).order.join() === FOIL && await pg.isVisible('.cv-reset'), await chips())
  check('the grid shows what games will show', await gridFinish() === 'foil')
  await reload(); await openColl()
  check('the order is kept after a reload', await chips() === FOIL && await gridFinish() === 'foil')
  await pg.focus('.cv-skin[data-k="foil"]'); await pg.keyboard.press('ArrowRight')
  check('arrow keys move a chip and keep the focus', (await chips()).startsWith('poster-bw,gold,foil,poster-purple') && await gridFinish() === 'gold' && await pg.evaluate(() => document.activeElement.dataset.k) === 'foil' && await pg.textContent('.cv-order .cv-sr') === 'Foil, position 3 of 8', await chips())
  await pg.keyboard.press('ArrowLeft')
  await pg.click('.cv-reset')
  check('Reset', await chips() === DEF && !(await stored()).order && await pg.isHidden('.cv-reset'))
  // every card owned in foil and gold, then a game: its hand follows the order
  await pg.evaluate(() => {
    const C = (0, eval)('CARDS')
    localStorage.setItem('race.collection', JSON.stringify({ v: 1, coins: 0, cards: Object.fromEntries(Object.keys(C).map(k => [k, { foil: 1, gold: 1 }])) }))
  })
  await reload(); await startGame()
  await pg.waitForFunction(() => [...window.__table.views.values()].some(v => v.spec?.mode === 'hand' && v.spec.finish), null, { timeout: 30000 })
  check('a game card shows gold first', await tableFinishes() === 'gold', await tableFinishes())
  await pg.evaluate(order => {
    localStorage.setItem('race.collection', JSON.stringify({ ...JSON.parse(localStorage.getItem('race.collection')), order }))
    dispatchEvent(new StorageEvent('storage', { key: 'race.collection' }))
  }, FOIL.split(','))
  await pg.waitForTimeout(500)
  check('and foil once foil is above gold', await tableFinishes() === 'foil', await tableFinishes())

  check('no console errors', !errors.length, errors.slice(0, 5))
  await ctx.close(); await browser.close(); server.close()
  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
}
main().catch(e => { console.error(e); console.error(errors.slice(0, 5)); process.exit(1) })
