// Shared by puzzle-guard.cjs and puzzle-random.cjs: serve a build, one Chrome page, a snapshot of everything a move can change.
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), { execSync } = require('child_process')
const UI = path.resolve(__dirname, '..')
const PUZZLES = require(path.join(UI, 'src/puzzles.json')).puzzles
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp' }

async function start(dir) {
  if (!dir) {
    dir = path.join(os.tmpdir(), 'race-puzzle-build')
    execSync(`npx vite build --outDir "${dir}" --emptyOutDir --logLevel error`, { cwd: UI, stdio: 'inherit' })
  }
  dir = path.resolve(dir)
  const server = http.createServer((q, r) => {
    const p = decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'), f = path.join(dir, p)
    if (p === '/favicon.ico') { r.statusCode = 204; return r.end() }
    if (!f.startsWith(dir) || !fs.existsSync(f)) { r.statusCode = 404; return r.end() }
    r.setHeader('Content-Type', TYPES[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(r)
  })
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  const { chromium } = require('../../cardtests/pw.cjs')
  let browser
  const errors = []
  let ctx, pg
  // a fresh browser and page: a long run in one browser crashes it on this machine (little free memory)
  const fresh = async () => {
    if (browser) await browser.close().catch(() => {})
    browser = await chromium.launch({ channel: 'chrome', headless: true })
    ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } }); pg = await ctx.newPage()
    pg.on('pageerror', e => errors.push(String(e.stack || e))); pg.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
    return pg
  }
  await fresh()
  const base = `http://127.0.0.1:${server.address().port}/`
  const ready = () => pg.waitForFunction('window.__ready', null, { timeout: 90000 })
  // puzzle i is played on the date that many days after 1 January 2026
  const openPuzzle = async i => {
    await pg.clock.setFixedTime(new Date(2026, 0, 1 + i, 12))
    await pg.goto(base); await ready()
    await pg.click('#ui-tab-puzzles'); await pg.click('.dp-entry button')
    await pg.waitForFunction(() => RACE.G && RACE.G.ui.mode === 'activate' && !RACE.G.busy, null, { timeout: 60000 })
    await pg.waitForTimeout(700)
  }
  return { pg, fresh, errors, base, ready, openPuzzle, close: async () => { await browser.close(); server.close() } }
}

// Everything a move, or a cheat, can change.
const state = () => {
  const G = RACE.G, g = n => (0, eval)(n), card = c => [c.uid, c.id, c.owner, c.votes, c.atkMod, !!c.activated, !!c.faceUp, !!c.silenced, !!c.keep]
  const shown = id => { const e = document.getElementById(id); return !!e && !e.hidden && getComputedStyle(e).display !== 'none' }
  let ap = null; try { ap = localStorage.getItem('race.autopassCls') } catch (e) { /* blocked */ }
  return JSON.stringify({
    round: G.round, phase: G.phase, president: G.president, over: G.over, mode: G.ui.mode, p: G.ui.p, shop: G.shop, shopDeck: G.shopDeck, log: G.log,
    players: G.players.map(p => [p.vp, p.money, p.pop, p.popStart, p.bank, ...['hand', 'deck', 'discard', 'purged', 'classified'].map(z => p[z].map(card))]),
    districts: G.districts.map(d => [d.policy && d.policy.id, d.cards.map(card), d.corps]),
    autoPass: [g('AUTOPASS')[0] ?? false, ap ?? '0'], panels: ['dbg-panel', 'tm-panel', 'editor'].filter(shown),
  })
}

// centre of a card on the table
const cardAt = (pg, uid) => pg.evaluate(uid => { const v = __table.views.get('c' + uid); if (!v) return null; const b = v.getBounds(); return { x: b.x + b.width / 2, y: b.y + b.height * 0.3 } }, uid)
// a text drawn on the table (button or pile label): its centre, or null
const textAt = (pg, pattern, nth = 0) => pg.evaluate(([pattern, nth]) => {
  const re = new RegExp(pattern), out = []
  const walk = n => { if (n.visible === false) return; if (typeof n.text === 'string' && re.test(n.text)) out.push(n); for (const c of n.children || []) walk(c) }
  walk(__table.app.stage)
  if (!out[nth]) return null
  const b = out[nth].getBounds(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}, [pattern, nth])

module.exports = { UI, PUZZLES, start, state, cardAt, textAt }
