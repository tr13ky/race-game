#!/usr/bin/env node
// The Presidents campaign in the real game: new campaign, rounds 1 to 3 with a purchase, win, loss, retry, reload, a broken save,
// the editor's test run, and a normal game afterwards. Also checks at three screen sizes that the captions stay off the controls.
// Usage: node tests/campaign.cjs [vite build folder] [screenshot folder]
// With no build folder it builds into the system temp folder (never ui/dist).
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), { execSync } = require('child_process')
const { chromium } = require('../../cardtests/pw.cjs')
const UI = path.resolve(__dirname, '..')
const shots = process.argv[3] ? path.resolve(process.argv[3]) : null
if (shots) fs.mkdirSync(shots, { recursive: true })
let dir = process.argv[2] ? path.resolve(process.argv[2]) : null
if (!dir) {
  dir = path.join(os.tmpdir(), 'race-campaign-build')
  execSync(`npx vite build --outDir "${dir}" --emptyOutDir --logLevel error`, { cwd: UI, stdio: 'inherit' })
}
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.mp3': 'audio/mpeg' }
const server = http.createServer((q, r) => {
  const p = decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'), f = path.join(dir, p)
  if (p === '/favicon.ico') { r.statusCode = 204; return r.end() }
  if (!f.startsWith(dir) || !fs.existsSync(f)) { r.statusCode = 404; return r.end() }
  r.setHeader('Content-Type', TYPES[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(r)
})

let pass = 0, fail = 0
const check = (name, ok, detail) => { if (ok) { pass++; console.log('ok  ', name) } else { fail++; console.log('FAIL', name, detail === undefined ? '' : JSON.stringify(detail)) } return ok }
const errors = []
let browser, base, ctx, pg, tag = ''

// These checks play the ladder of rounds. Once "Save to game files" has made the shipped rounds.json the branching kind,
// the game in the test is handed a kept copy of the last ladder instead (data.js reads the global), and the real file
// only has to start.
const REAL = JSON.parse(fs.readFileSync(path.join(UI, 'src', 'campaign', 'rounds.json'), 'utf8'))
const SHIPPED = REAL.v === 2 ? JSON.parse(fs.readFileSync(path.join(UI, 'tests', 'campaign-v1.json'), 'utf8')) : REAL
const PAGES = SHIPPED.story.opening

const NOFILM = () => localStorage.setItem('race.campaign.nofilm', '1')   // the opening film has its own checks at the end
async function open(size) {
  if (ctx) await ctx.close()
  ctx = await browser.newContext({ viewport: size })
  await ctx.addInitScript(NOFILM)
  if (REAL.v === 2) await ctx.addInitScript(data => { window.__CAMPAIGN_SHIPPED = data }, SHIPPED)
  pg = await ctx.newPage()
  pg.on('pageerror', e => errors.push(String(e.stack || e)))
  pg.on('console', m => { if (m.type() === 'error') errors.push(m.text() + ' ' + (m.location().url || '')) })
  tag = `${size.width}x${size.height}`
  await pg.goto(base); await ready()
}
const ready = () => pg.waitForFunction('window.__ready', null, { timeout: 90000 })
const reload = async () => { await pg.reload(); await ready() }
const shot = async name => { if (shots) await pg.screenshot({ path: path.join(shots, `${name}-${tag}.png`) }) }
// the save, told as: which box each election is, how many are won, and what you had on entering each
const save = () => pg.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('race.campaign') || 'null')
  if (!s) return null
  const t = s.state, rounds = Object.entries(s.data.nodes).filter(([, n]) => n.type === 'fight').map(([id, n]) => ({ id, ...n, shop: n.shop.map(x => ({ id: x.card, price: x.price })) }))
  const picked = {}
  if (t.pick) picked[t.won] = t.pick
  const now = { deck: t.deck, purged: t.purged, money: t.money }
  if (t.round) rounds.find(r => r.id === t.node).shop = t.round.shop
  return { current: t.won, data: { rounds }, picked, snapshots: [...t.history.map(x => ({ deck: x.snap.deck, purged: x.snap.purged, money: x.snap.money })), now], state: t }
})
const rawSave = () => pg.evaluate(() => localStorage.getItem('race.campaign'))
const ids = list => list.map(e => (typeof e === 'string' ? e : e.id)).sort()
// every card the player has in the running election
const owned = () => pg.evaluate(() => { const p = RACE.G.players[0]; return [...p.deck, ...p.hand, ...p.discard, ...p.classified, ...RACE.G.districts.flatMap(d => d.cards.filter(c => c.owner === 0))].map(c => c.id).sort() })
const inGame = () => pg.waitForFunction(() => window.__ready && window.RACE && RACE.G && RACE.G.campaign && RACE.G.ui.mode !== 'idle', null, { timeout: 90000 })
const myTurn = () => pg.waitForFunction(() => {
  const G = RACE.G, m = document.getElementById('modal')
  return G.over || (m && !m.hidden && !G.sim) || (G.ui.p === 0 && G.ui.mode !== 'idle' && !G.busy)
}, null, { timeout: 90000 })
const now = () => pg.evaluate(() => ({ over: !!RACE.G.over, mode: RACE.G.ui.mode, p: RACE.G.ui.p, round: RACE.G.round, modal: !document.getElementById('modal').hidden }))
// Does the caption cover anything the player has to use?
const covered = () => pg.evaluate(() => {
  const el = document.getElementById('cg-coach')
  if (!el || el.hidden) return []
  const c = el.getBoundingClientRect(), t = window.__table, m = t.m, s = m.s
  const hit = (x, y, w, h) => Math.min(c.right, x + w) - Math.max(c.left, x) > 2 && Math.min(c.bottom, y + h) - Math.max(c.top, y) > 2
  const out = []
  if (c.left < 0 || c.top < 0 || c.right > innerWidth + 1 || c.bottom > innerHeight + 1) out.push('off screen')
  for (const v of t.layers.hand.children) { const b = v.getBounds(); if (hit(b.x, b.y, b.width, b.height)) out.push('hand') }
  if (hit(m.W - 276 * s, m.H - 68 * s, 270 * s, 62 * s)) out.push('phase button')
  if (hit(12 * s, 10 * s, 400 * s, 30 * s)) out.push('top buttons')
  for (const sel of ['#vote-panel', '#modal:not([hidden]) .box', '#tbanner:not([hidden])', '.drawer.open']) {
    for (const e of document.querySelectorAll(sel)) { const r = e.getBoundingClientRect(); if (r.width && getComputedStyle(e).visibility !== 'hidden' && r.left < innerWidth && getComputedStyle(e).display !== 'none' && hit(r.x, r.y, r.width, r.height)) out.push(sel) }
  }
  return [...new Set(out)]
})
// The ring round the hand: the same place and size whatever the cards do, gone once one is picked up or laid.
async function handRing() {
  const ring = () => pg.evaluate(() => { const e = document.querySelector('#cg-rings div[data-ring="lay"]'); if (!e) return null; const r = e.getBoundingClientRect(); return { rect: [r.x, r.y, r.width, r.height], op: +getComputedStyle(e).opacity } })
  if (!check(`${tag}: a ring round the hand`, await pg.waitForSelector('#cg-rings div[data-ring="lay"]', { timeout: 20000 }).then(() => true, () => false))) return
  const rest = (await ring()).rect, moved = []
  const fade = shown => pg.waitForFunction(on => { const e = document.querySelector('#cg-rings div[data-ring="lay"]'), o = e ? +getComputedStyle(e).opacity : 0; return on ? o > 0.9 : o < 0.1 }, shown, { timeout: 5000 }).then(() => true, () => false)
  const same = async (where, shown) => {
    for (let i = 0; i < 4; i++) {
      await pg.waitForTimeout(110)
      const r = await ring()
      if (!r || r.rect.some((v, k) => Math.abs(v - rest[k]) > 1)) moved.push({ where, r, rest })
    }
    if (!await fade(shown)) moved.push({ where, shown, r: await ring() })
  }
  const cards = await pg.evaluate(() => window.__table.layers.hand.children.map(v => [v.x, v.y - v.ch / 4]))
  for (let i = 0; i < cards.length; i++) { await pg.mouse.move(...cards[i], { steps: 3 }); await same('hover ' + i, true) }
  await shot('ring-hover')
  const [x, y] = cards[1]
  await pg.mouse.move(x, y); await pg.mouse.down(); await pg.mouse.move(x, y - 160, { steps: 8 }); await same('dragging', false)
  await shot('ring-drag')
  await pg.mouse.move(5, pg.viewportSize().height - 3, { steps: 8 }); await pg.mouse.up();   // let go off the Districts (on a phone the hand lies over them)
   await pg.mouse.move(5, 200); await same('put back', true)
  await shot('ring-rest')
  await pg.evaluate(() => RACE.laySelect(RACE.G.players[0].hand[0].uid)); await same('selected', false)
  await pg.evaluate(() => RACE.laySelect(RACE.G.players[0].hand[0].uid)); await same('unselected', true)
  const uid = await pg.evaluate(() => { const c = RACE.G.players[0].hand[0]; RACE.laySelect(c.uid); RACE.layTo(0); return c.uid })
  check(`${tag}: the ring fades once a card is laid`, await fade(false), await ring())
  await pg.evaluate(uid => RACE.layUndo(uid), uid); await pg.waitForTimeout(600)
  check(`${tag}: and stays away that turn`, ((await ring())?.op ?? 0) < 0.1, await ring())
  check(`${tag}: the ring keeps still under hover and drag`, !moved.length, moved.slice(0, 4))
}
const seen = new Set()
async function look(name, where) {
  await pg.waitForTimeout(700)
  const bad = await covered()
  check(`${tag}: caption clear of the controls (${where})`, !bad.length, bad)
  await shot(name)
}
// play the human seat until `until` says stop; onStep is called once per kind of step
async function playTurns(until, onStep = async () => {}) {
  for (let i = 0; i < 60; i++) {
    await myTurn()
    const s = await now()
    if (s.over) return s
    if (s.modal) {
      await onStep('prompt', s)
      await pg.evaluate(() => { const b = [...document.querySelectorAll('#modal button')]; (b.find(x => x.classList.contains('primary')) || b[0])?.click() })
      await pg.waitForTimeout(250); continue
    }
    await onStep(s.mode, s)
    if (await until(s)) return s
    await pg.evaluate(() => {
      const G = RACE.G, me = G.players[0], mode = G.ui.mode
      if (mode === 'lay') { let d = 0; for (const c of [...me.hand]) { RACE.laySelect(c.uid); RACE.layTo(d < 2 ? 0 : 1); d++ } RACE.endStep() }
      else if (mode === 'activate') RACE.doneActivating()
      else if (mode === 'vote') window.__commit()
      else if (mode === 'buy') RACE.doneBuying()
      else RACE.endStep()
    })
    await pg.waitForTimeout(350)
  }
  throw new Error('the election did not get there: ' + JSON.stringify(await now()))
}
const force = seat => pg.evaluate(seat => { RACE.G.players[seat].vp = RACE.G.vpWin; (0, eval)(`gameWon(RACE.G.players[${seat}])`) }, seat)
const endBox = () => pg.waitForSelector('#cg-end .cg-endbox', { timeout: 30000 })
const title = () => pg.textContent('#cg-end h2')
const press = async label => { await Promise.all([pg.waitForEvent('load'), pg.click(`#cg-end button:has-text("${label}")`)]); await ready() }
const hudBar = () => pg.evaluate(() => !!window.__table.hud.bar)
// the labels drawn on the table, to see which money chips and buttons exist
const labels = () => pg.evaluate(() => {
  const out = [], walk = c => { if (c.visible === false) return; if (typeof c.text === 'string') out.push(c.text); for (const k of c.children || []) walk(k) }
  walk(window.__table.layers.hud); return out
})
const start = async () => { await pg.click('#cg .cg-start'); await inGame() }
const skipOpening = async () => { await pg.click('#cg .cg-skip'); await pg.waitForSelector('#cg .cg-start') }
const robot = () => pg.evaluate(() => RACE.G.players[0].portrait === 'icons/candidate-robot.svg' && RACE.G.players[1].portrait !== RACE.G.players[0].portrait)
// the opening, page by page: it fits the screen, is spoken from its recording, and ends on "Start"
async function opening() {
  await pg.waitForSelector('#cg .cg-story')
  check(`${tag}: a new campaign opens on the story, the robot large`, await pg.evaluate(() => { const i = document.querySelector('.cg-bot img'); return i.complete && i.naturalWidth > 0 && i.getBoundingClientRect().width >= 150 }))
  check(`${tag}: the ladder waits behind it`, await pg.locator('.cg-rung').count() === 0)
  for (let i = 0; i < PAGES.length; i++) {
    await pg.waitForFunction(t => document.querySelector('.cg-said p').textContent === t && !document.querySelector('.cg-rest')?.textContent, PAGES[i], { timeout: 15000 })
    check(`${tag}: page ${i + 1} is a prompt, then the robot thinks`, await pg.evaluate(() => document.querySelector('.cg-said .cg-gt')?.textContent === '>') && await pg.waitForSelector('.cg-think.on', { timeout: 3000 }).then(() => true, () => false))
    const off = await pg.evaluate(() => [...document.querySelectorAll('.cg-story button, .cg-said p, .cg-bot img')].filter(e => { const r = e.getBoundingClientRect(); return r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight }).map(e => e.className || e.tagName))
    check(`${tag}: opening page ${i + 1} fits the screen`, !off.length, off)
    check(`${tag}: page ${i + 1} button`, await pg.textContent('.cg-next') === (i === PAGES.length - 1 ? 'Start' : 'Next') && await pg.evaluate(() => document.activeElement.classList.contains('cg-next')))
    await shot(`opening${i + 1}`)
    await pg.keyboard.press(i === 1 ? 'ArrowRight' : 'Enter')
  }
  await pg.waitForSelector('#cg .cg-start')
  check(`${tag}: after the last page, the ladder`, !(await pg.isVisible('.cg-story')) && await pg.locator('.cg-rung').count() > 0)
}

// menu -> campaign -> rounds 1..3, at one size, with screenshots
async function journey(size, full) {
  await open(size)
  check(`${tag}: the menu offers a new campaign`, /New campaign/.test(await pg.textContent('.cg-entry')))
  await shot('menu')
  check(`${tag}: the menu says who you are`, /Someone is vibecoding the first robot president\. You are the robot\./.test(await pg.textContent('.cg-entry')))
  await pg.click('.cg-entry .cg-go'); await opening(); await pg.waitForTimeout(500)
  check(`${tag}: the ladder counts simulations, with no total`, (await pg.textContent('#cg .cg-kicker')).trim() === 'Simulation 1')
  if (full) {
    await pg.click('#cg .cg-burger'); await pg.click('.cg-replay'); await pg.waitForSelector('.cg-story')
    check('Replay the opening starts at page 1', /1 of 3/.test(await pg.textContent('.cg-story .cg-kicker')))
    await pg.keyboard.press('Escape'); await pg.waitForSelector('.cg-story', { state: 'detached' })
    check('Escape skips it, back on the ladder with the campaign kept', await pg.isVisible('#cg .cg-start') && await pg.evaluate(() => document.activeElement.classList.contains('cg-burger')))
    await pg.emulateMedia({ reducedMotion: 'reduce' })
    await pg.click('#cg .cg-burger'); await pg.click('.cg-replay')
    check('reduced motion: the page is there at once', await pg.textContent('.cg-said p') === PAGES[0] && await pg.textContent('.cg-rest') === '' && !(await pg.locator('.cg-typing').count()))
    await skipOpening()
    await pg.emulateMedia({ reducedMotion: 'no-preference' })
  }
  let s = await save()
  check(`${tag}: the ladder shows only the round you are at, nothing ahead`, await pg.locator('.cg-rung').count() === 1 && await pg.locator('.cg-rung.now').count() === 1 && await pg.locator('.cg-rung.locked').count() === 0)
  check(`${tag}: Start is on screen without scrolling`, await pg.evaluate(() => { const r = document.querySelector('#cg .cg-start').getBoundingClientRect(); return r.bottom <= innerHeight && r.top >= 0 }))
  check(`${tag}: round 1 shows no money`, await pg.locator('.cg-money').count() === 0)
  await shot('ladder')
  const plain = list => list.length > 0 && list.every(src => /cards\/(voter|protestor|militia)-nopop\.webp$/.test(src))
  const thumbs = () => pg.$$eval('.cg-yours .cg-thumb img', l => l.map(i => i.getAttribute('src')))
  check(`${tag}: round 1's campaign screen shows the cards without the popularity number`, plain(await thumbs()), await thumbs())

  // ---------- round 1: votes and Attack ----------
  const coins0 = await pg.evaluate(() => localStorage.getItem('race.collection'))
  await start()
  check(`${tag}: you play as the robot`, await robot())
  const basic = () => pg.evaluate(() => ['voter', 'protestor', 'militia'].map(id => CARDS[id].img))
  const inHand = () => pg.evaluate(() => window.__table.layers.hand.children.map(v => v.url))
  check(`${tag}: at the round 1 table those three have no popularity number`, plain(await basic()), await basic())
  await pg.waitForFunction(() => window.__table.layers.hand.children.some(v => v.url), null, { timeout: 30000 })
  check(`${tag}: and so does the hand`, plain((await inHand()).filter(u => !/card-back/.test(u || ''))), await inHand())
  check(`${tag}: the three pictures are in the build`, await pg.evaluate(async l => (await Promise.all(l.map(u => fetch(u)))).every(r => r.ok), await basic()))
  check(`${tag}: you against the president, no Elo`, await pg.evaluate(() => RACE.G.players[1].name) === 'GEORGE WASHINGTON')
  const shown = new Set()
  // every caption that goes up, how long it stayed and whether it was still up when the next one took over
  await pg.evaluate(() => {
    const log = window.__captions = []
    setInterval(() => {
      const el = document.getElementById('cg-coach'), s = window.__coach.state
      const key = el && !el.hidden ? s.key : null, last = log[log.length - 1]
      if (last && !last.to && last.key !== key) last.to = performance.now()
      if (key && (!last || last.key !== key)) log.push({ key, words: el.querySelector('p').textContent.split(/\s+/).length, from: performance.now() })
    }, 50)
  })
  // a player who reads: nothing is clicked while a caption is waiting its turn
  const read = () => pg.waitForFunction(() => !window.__coach.state.queue.length, null, { timeout: 60000 })
  check(`${tag}: captions are prompts`, await pg.waitForSelector('#cg-coach:not([hidden]) .cg-gt', { timeout: 20000 }).then(() => true, () => false))
  await playTurns(async st => st.round >= 2 && st.mode === 'lay', async (mode, st) => {
    if (st.round !== 1) return
    await pg.waitForTimeout(300)
    await read()
    if (shown.has(mode)) return
    shown.add(mode)
    if (['lay', 'activate', 'vote', 'prompt'].includes(mode)) await look('r1-' + mode, mode)
    if (mode === 'lay') await handRing()
  })
  if (!(await now()).over) {
    check(`${tag}: popularity, money and shop are not on the table in round 1`, !(await hudBar()) && !(await labels()).some(t => /^Shop/.test(t)) && await pg.evaluate(() => RACE.G.players.every(p => p.money === 0)))
    check(`${tag}: the table says Leave campaign, not New game`, (await labels()).includes('Leave campaign') && !(await labels()).includes('New game'))
  }
  const fired = await pg.evaluate(() => __coach.state.fired)
  const short = (await pg.evaluate(() => window.__captions)).filter(c => c.key !== 'intro' && c.to && c.to - c.from < 350 * c.words)
  check(`${tag}: no caption goes before there was time to read it`, !short.length, short)
  if (!(await now()).over) check(`${tag}: the coach spoke at lay, reveal, activate and election`, ['lay', 'reveal', 'activate', 'election'].every(k => fired.includes(k)), fired)
  if (!(await now()).over) await force(0)
  await endBox()
  check(`${tag}: winning says so`, /You beat George Washington/.test(await title()), await title())
  await pg.waitForTimeout(400); await shot('win')
  s = await save()
  check(`${tag}: the win is saved at once`, s.current === 1 && s.snapshots[1].deck.length === s.snapshots[0].deck.length, s.current)
  check(`${tag}: no coins from the campaign`, await pg.evaluate(() => localStorage.getItem('race.collection')) === coins0)

  // ---------- round 2: a loss and a retry ----------
  await press('Next election'); await inGame()
  check(`${tag}: round 2 starts from the win box`, await pg.evaluate(() => RACE.G.campaign.round) === s.data.rounds[1].id)
  check(`${tag}: popularity shows from round 2`, await hudBar())
  const art2 = await pg.evaluate(() => ['voter', 'protestor', 'militia'].map(id => CARDS[id].img))
  check(`${tag}: and the cards have their normal art again`, art2.join() === 'cards/voter.webp,cards/protestor.webp,cards/militia.webp', art2)
  await myTurn()
  await force(1); await endBox()
  check(`${tag}: losing says so`, /wins/.test(await title()), await title())
  await pg.waitForTimeout(400); await shot('loss')
  await press('Try again'); await inGame()
  check(`${tag}: Try again replays the round with the entry deck`, JSON.stringify(await owned()) === JSON.stringify(ids([...s.snapshots[1].deck, ...(s.picked[1] ? [s.picked[1]] : [])])) && (await save()).current === 1, await owned())

  if (full) {
    // reload in the middle of an election: back to the menu, the round starts again
    await playTurns(async st => st.mode === 'activate')
    await reload()
    check('reload mid-election lands on the menu with Continue on round 2', /Simulation 2: /.test(await pg.textContent('.cg-entry')), await pg.textContent('.cg-entry'))
    await pg.click('.cg-entry .cg-go'); await pg.waitForSelector('#cg .cg-start')
    check('a continued campaign has no opening', !(await pg.isVisible('.cg-story')))
    await start()
    check('and the round is fresh', await pg.evaluate(() => RACE.G.round) === 1 && JSON.stringify(await owned()) === JSON.stringify(ids(s.snapshots[1].deck)))
    // the Leave campaign button on the table asks first
    await myTurn()
    const at = await pg.evaluate(() => ({ s: window.__table.m.s }))
    await pg.mouse.click(250 * at.s, 25 * at.s); await endBox()
    check('Leave campaign asks first', /Leave this election/.test(await title()), await title())
    await pg.click('#cg-end button:has-text("Keep playing")')
    await pg.mouse.click(250 * at.s, 25 * at.s); await endBox(); await press('Leave')
    check('leaving opens the campaign screen, nothing lost', await pg.isVisible('#cg') && (await save()).current === 1)
    await start()
  }
  await force(0); await endBox()

  // ---------- round 3: money, shop and a card pick ----------
  await press('Next election')
  await pg.waitForSelector('#cg .cg-pick')
  check(`${tag}: a round with a pick stops at the campaign screen`, await pg.isDisabled('#cg .cg-start') && await pg.locator('.cg-pick').count() === 2)
  await shot('pick')
  await pg.click('.cg-pick >> nth=0')
  check(`${tag}: picking a card unlocks Start`, !(await pg.isDisabled('#cg .cg-start')) && await pg.getAttribute('.cg-pick >> nth=0', 'aria-pressed') === 'true')
  await shot('pick-chosen')
  s = await save()
  const entry = s.snapshots[2], pick = s.picked[2]
  await start()
  check(`${tag}: the picked card is in the deck`, JSON.stringify(await owned()) === JSON.stringify(ids([...entry.deck, pick])), await owned())
  check(`${tag}: round 3 has a shop button and money`, (await labels()).some(t => /^Shop/.test(t)))
  // a slot whose card does not ask a question when bought
  const slotAt = Math.max(0, s.data.rounds[2].shop.findIndex(c => c.id !== 'intern')), slot = s.data.rounds[2].shop[slotAt]
  const sold = () => pg.evaluate(() => RACE.G.campaign.slots.filter(x => x.sold).map(x => x.id))
  let bought = null, price = 0
  const buy = async () => {
    await pg.waitForTimeout(400)
    const before = await pg.evaluate(() => RACE.G.players[0].money)
    await pg.evaluate(i => { RACE.buyClick(i) }, slotAt)
    await pg.waitForFunction(i => RACE.G.campaign.slots[i].sold && !RACE.G.busy, slotAt, { timeout: 20000 })
    bought = slot.id; price = before - await pg.evaluate(() => RACE.G.players[0].money)
  }
  await playTurns(async () => !!bought, async mode => {
    if (mode === 'lay') await pg.evaluate(() => { RACE.G.players[0].money = 20 })
    if (mode === 'buy' && !bought) {
      await buy()
      await pg.evaluate(() => { window.render(); RACE.toggleDrawer('shopDrawer', true) })
      await look('r3-shop-sold', 'shop')
      check(`${tag}: the bought slot shows Sold`, await pg.locator('#shopGrid .shopc.sold').count() === 1 && (await sold()).join() === slot.id, await sold())
    }
  })
  check(`${tag}: bought at the campaign price`, !!bought && price === slot.price, { bought, price })

  // a loss: the purchase and the money are undone
  await force(1); await endBox()
  let after = await save()
  check(`${tag}: the loss keeps the entry snapshot`, /wins/.test(await title()) && after.current === 2 && JSON.stringify(after.snapshots[2]) === JSON.stringify(entry))
  await press('Try again'); await inGame()
  check(`${tag}: retry restores deck, money and shop`, JSON.stringify(await owned()) === JSON.stringify(ids([...entry.deck, pick])) && await pg.evaluate(() => RACE.G.campaign.slots.every(x => !x.sold)) && await pg.evaluate(() => RACE.G.players[0].money) === entry.money)

  // buy, purge a card, win: all of it carries over
  bought = null
  await playTurns(async () => !!bought, async mode => {
    if (mode === 'lay') await pg.evaluate(() => { RACE.G.players[0].money = 20 })
    if (mode === 'buy' && !bought) await buy()
  })
  const purged = await pg.evaluate(() => { const p = RACE.G.players[0]; const z = p.deck.some(c => c.camp != null) ? p.deck : p.discard; const i = z.findIndex(c => c.camp != null); const [c] = z.splice(i, 1); p.purged.push(c); p.money = 7; return c.id })
  await force(0); await endBox()
  after = await save()
  const next = after.snapshots[3]
  check(`${tag}: the next round gets the purchase, the purge pile and the money`, after.current === 3 && next.money === 7 && ids(next.purged).includes(purged) && ids([...next.deck, ...next.purged]).join() === ids([...entry.deck, pick, bought]).join(), next)
  await press('Campaign menu')
  // Jim says his line in the prompt window first, then the map with its folder opens
  await pg.waitForSelector('.cg-pile.purged', { timeout: 20000 }).catch(() => {})
  check(`${tag}: the campaign screen shows the purge pile and money`, await pg.isVisible('.cg-pile.purged') && (await pg.textContent('.cg-money b')) === '7')
  await shot('ladder-round4')
}

// Drafts are only for the person making them: none of their words are in the built site.
function noDraftText() {
  const src = path.join(UI, 'src', 'campaign'), read = f => fs.readFileSync(path.join(src, f), 'utf8')
  const plain = t => t.replace(/\\/g, '')
  // what may be there: the players' campaign, and the older lists kept to recognise old saves
  const allowed = plain(read('rounds.json') + read('former.json') + read('old-lines.json') + read('presidents.json'))
  const words = []
  const walk = v => { if (typeof v === 'string') words.push(v); else if (v && typeof v === 'object') Object.values(v).forEach(walk) }
  const drafts = fs.readdirSync(path.join(src, 'drafts')).filter(f => f.endsWith('.json'))
  for (const f of drafts) walk(JSON.parse(read(path.join('drafts', f))))
  const only = [...new Set(words.filter(t => t.length >= 25 && !/["'`\n\\/]|data:/.test(t) && !allowed.includes(t)))]
  const built = []
  const files = d => fs.readdirSync(d, { withFileTypes: true }).forEach(e => (e.isDirectory() ? files(path.join(d, e.name)) : /\.(js|json|html|css)$/.test(e.name) && built.push(plain(fs.readFileSync(path.join(d, e.name), 'utf8')))))
  files(dir)
  const found = only.filter(t => built.some(b => b.includes(t)))
  check('the built site holds no words of a draft campaign', drafts.length >= 2 && only.length > 10 && !found.length && !built.some(b => b.includes('built by Claude')), [only.length, found.slice(0, 5)])
}

async function main() {
  noDraftText()
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${server.address().port}/`
  browser = await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }))

  await journey({ width: 1280, height: 720 }, true)

  // replay a finished round: progress after it is lost
  await pg.click('.cg-rung >> nth=0 >> button'); await pg.waitForSelector('.cg-pop [data-a="confirm"]')
  await pg.click('.cg-pop .cg-plain')
  check('cancelling a replay keeps the progress', (await save()).current === 3)
  await pg.click('.cg-rung >> nth=0 >> button'); await pg.click('.cg-pop [data-a="confirm"]')
  let s = await save()
  check('replaying round 1 goes back to its deck', s.current === 0 && s.snapshots.length === 1 && Object.keys(s.picked).length === 0, [s.current, s.snapshots.length, s.picked])

  // ---------- a test run, as the editor starts one ----------
  await reload()
  const real = await rawSave()
  const shipped = SHIPPED
  await pg.evaluate(data => window.__campaignPlayFrom({ data, node: 'jefferson', state: { points: { Fascist: 2 }, losses: 1, deck: ['voter', 'voter', 'militia'], money: 3, turns: 4 } }), shipped)
  await pg.waitForSelector('#cg .cg-testnote')
  check('a test run opens marked, from the box asked for', (await pg.textContent('#cg .cg-kicker')).trim() === 'Simulation 1' && /Jefferson/i.test(await pg.textContent('.cg-info h3')), await pg.textContent('#cg .cg-kicker'))
  check('with the chosen state on its strip', /Fascist 2/.test(await pg.textContent('#cg-strip')) && /Losses 1/.test(await pg.textContent('#cg-strip')) && /Turns 4/.test(await pg.textContent('#cg-strip')) && await pg.textContent('.cg-money b') === '3')
  check('a test run has no opening and no replay link', !(await pg.isVisible('.cg-story')) && !(await pg.locator('.cg-replay').count()))
  await shot('test-run')
  if (await pg.locator('.cg-pick').count()) await pg.click('.cg-pick >> nth=1')
  await start(); await myTurn()
  check('the strip stays on the table', await pg.isVisible('#cg-strip.game'))
  await shot('test-run-game')
  await force(0); await endBox()
  check('winning the test run leaves the real save alone', await rawSave() === real)
  await press('Campaign menu')
  check('the test run moves on in its own slot', await pg.isVisible('#cg .cg-testnote') && /Turns 5/.test(await pg.textContent('#cg-strip')) && await pg.locator('.cg-rung.done').count() === 1)
  await pg.click('#cg .cg-burger'); await pg.click('#cg .cg-x')
  check('closing the test run returns to the menu, real save untouched', !(await pg.isVisible('#cg')) && !(await pg.locator('#cg-strip').count()) && await rawSave() === real)
  await pg.evaluate(data => window.__campaignPlayFrom({ data, node: 'john-adams' }), shipped)
  await pg.click('#cg-strip .cg-back'); await pg.waitForSelector('#ce')
  check('Back to editor opens the editor, the test run gone', !(await pg.locator('#cg-strip').count()) && !(await pg.locator('#cg').count()) && await rawSave() === real)
  await pg.evaluate(data => window.__campaignPlayRound({ data, index: 2 }), shipped)
  check('Play this round still works', await pg.waitForSelector('#cg .cg-testnote', { timeout: 5000 }).then(() => true, () => false))
  await reload()

  // ---------- a broken save ----------
  for (const bad of ['{not json', '{"v":1}', '{"v":1,"data":{"rounds":[{}]},"snapshots":[],"current":0,"picked":{}}', 'null', real.replaceAll('"militia"', '"no-such-card"')]) {
    await pg.evaluate(v => localStorage.setItem('race.campaign', v), bad)
    await reload()
    check(`a broken save is a fresh start (${bad.slice(0, 24)})`, /New campaign/.test(await pg.textContent('.cg-entry .cg-go')))
  }
  await pg.click('.cg-entry .cg-go'); await skipOpening()
  check('and a new campaign replaces it', (await save()).current === 0)
  await pg.click('#cg .cg-burger'); await pg.click('#cg button:has-text("New campaign")')
  check('New campaign asks before throwing one away', await pg.isVisible('.cg-pop [data-a="confirm"]'))
  await pg.click('.cg-pop [data-a="confirm"]')
  check('and starting over shows the opening again', await pg.isVisible('.cg-story'))
  await skipOpening()
  await reload()
  await pg.click('.cg-entry .cg-link')
  // the desk is loaded when the campaign opens, so the question is waited for
  check("the menu's New campaign link asks too", await pg.waitForSelector('.cg-pop [data-a="confirm"]', { timeout: 20000 }).then(() => true, () => false))
  await pg.click('.cg-pop .cg-plain')

  // ---------- a save and an edit made by the version before the story branched (real ones) ----------
  const oldSave = fs.readFileSync(path.join(UI, 'tests', 'fixtures', 'campaign-save-v1.json'), 'utf8').trim()
  const was = JSON.parse(oldSave)
  await pg.evaluate(v => { localStorage.clear(); localStorage.setItem('race.campaign', v) }, oldSave)
  await reload()
  check('an old save continues on the same round', /Simulation 3: /.test(await pg.textContent('.cg-entry')), await pg.textContent('.cg-entry'))
  await pg.click('.cg-entry .cg-go'); await pg.waitForSelector('#cg .cg-start')
  check('with its pick still chosen and two elections behind it', !(await pg.isVisible('.cg-story')) && await pg.locator('.cg-rung.done').count() === 2 && await pg.getAttribute('.cg-pick >> nth=1', 'aria-pressed') === 'true' && !(await pg.isDisabled('#cg .cg-start')))
  s = await save()
  check('and the same deck, money and rolled cards', JSON.stringify(ids(s.state.deck)) === JSON.stringify(ids(was.snapshots[2].deck)) && s.state.money === was.snapshots[2].money
    && s.data.rounds.every((r, i) => r.deck.join() === was.data.rounds[i].deck.join() && r.shop.map(x => x.id).join() === was.data.rounds[i].shop.map(x => x.id).join()))
  check('the old save is kept aside', await pg.evaluate(() => JSON.parse(localStorage.getItem('race.campaign.v1')).v === 1))
  await start()
  check('and it plays', await pg.evaluate(() => RACE.G.campaign.round) === was.data.rounds[2].id && JSON.stringify(await owned()) === JSON.stringify(ids([...was.snapshots[2].deck, was.picked[2]])), await owned())
  const oldEdit = fs.readFileSync(path.join(UI, 'tests', 'fixtures', 'campaign-edit-v1.json'), 'utf8').trim()
  await pg.evaluate(v => { localStorage.clear(); localStorage.setItem('race.campaign.edit', v) }, oldEdit)
  await reload()
  await pg.click('.cg-entry .cg-go'); await pg.waitForSelector('#cg .cg-story')
  check('an old edit is what a new campaign plays: its opening page', /1 of 4/.test(await pg.textContent('.cg-story .cg-kicker')))
  await skipOpening()
  s = await save()
  check('its five rounds, its VP target and its own line', s.data.rounds.length === 5 && s.data.rounds[0].vp === 6 && s.data.rounds[0].lines.win === 'My own winning line.' && await pg.locator('.cg-rung').count() === 1)
  check('and the edit itself is left as it was', await pg.evaluate(() => localStorage.getItem('race.campaign.edit')) === oldEdit)

  // ---------- a normal game afterwards ----------
  await start(); await reload()
  // what the removed tutorial may have left in a browser is ignored
  await pg.evaluate(() => { sessionStorage.setItem('race.tutorial', '1'); localStorage.setItem('race.tutorial', '1') })
  await reload()
  check('old tutorial state: the usual menu with the default opponent', await pg.isVisible('#ui-setup') && await pg.inputValue('#ui-lv1') === 'rl' && !(await pg.locator('#ui-setup option[value="tutorial"]').count()))
  await pg.selectOption('#ui-lv1', 'easy'); await pg.click('#ui-start')
  await pg.waitForFunction(() => RACE.G && RACE.G.ui.mode !== 'idle', null, { timeout: 90000 })
  await pg.waitForTimeout(800)
  const g = await pg.evaluate(() => {
    const G = RACE.G, p = G.players[0], all = [...p.deck, ...p.hand, ...p.discard, ...p.classified, ...G.districts.flatMap(d => d.cards.filter(c => c.owner === 0))]
    return { campaign: !!G.campaign, cards: all.length, militia: all.some(c => c.id === 'militia') || G.shop.includes('militia'), bar: !!window.__table.hud.bar, coach: !!document.getElementById('cg-coach') }
  })
  const text = await labels()
  check('a normal game has the normal starting deck and no campaign', !g.campaign && g.cards === 9 && !g.militia && !g.coach, g)
  check('with popularity, money, shop and New game', g.bar && text.includes('New game') && text.some(t => /^Shop/.test(t)) && !text.includes('Leave campaign'), text)
  await reload()
  await pg.click('#ui-tab-packs'); await pg.click('.pk-collection'); await pg.waitForSelector('.cv-cell')
  check('Militia is not in the collection', !(await pg.locator('.cv-name', { hasText: /^Militia$/ }).count()))

  // ---------- the other screen sizes ----------
  await journey({ width: 1920, height: 1080 }, false)
  await journey({ width: 844, height: 390 }, false)

  if (REAL.v === 2) {
    await ctx.close()
    ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
    await ctx.addInitScript(NOFILM)
    pg = await ctx.newPage()
    pg.on('pageerror', e => errors.push(String(e.stack || e)))
    await pg.goto(base); await ready()
    await pg.click('.cg-entry .cg-go')
    check('the shipped branching campaign starts', await pg.waitForSelector('#cg .cg-story, #cg .cg-start', { timeout: 10000 }).then(() => true, () => false))
    const spoken = await pg.waitForFunction(() => /audio\/campaign\/[0-9a-f]{12}\.mp3/.test(__coach.state.src || ''), null, { timeout: 15000 }).then(() => true, () => false)
    check('and its first page is spoken from a recording', spoken, await pg.evaluate(() => __coach.state))
    check('with its picture', await pg.waitForFunction(() => document.querySelector('.cg-pic img')?.naturalWidth > 0, null, { timeout: 10000 }).then(() => true, () => false))
  }

  await film()

  await browser.close(); server.close()
  check('no page errors', !errors.length, errors.slice(0, 5))
  console.log(`\ncampaign: pass ${pass} fail ${fail}`)
  process.exit(fail ? 1 : 0)
}
// The opening film. The test browser has no H.264, so a small stand-in answers for the file.
async function film() {
  const STAND_IN = fs.readFileSync(path.join(UI, 'tests', 'fixtures', 'film.webm'))
  let asked = 0
  const visit = async ({ missing = false, motion = 'no-preference' } = {}) => {
    if (ctx) await ctx.close()
    ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, reducedMotion: motion })
    pg = await ctx.newPage()
    pg.on('pageerror', e => errors.push(String(e.stack || e)))
    await pg.route('**/film/opening.mp4', r => { asked++; return missing ? r.fulfill({ status: 404, body: '' }) : r.fulfill({ status: 200, contentType: 'video/webm', body: STAND_IN }) })
    await pg.goto(base); await ready()
  }
  const up = () => pg.locator('.cg-film').count()
  const playing = () => pg.waitForFunction(() => document.querySelector('.cg-film video')?.currentTime > .2, null, { timeout: 8000 }).then(() => true, () => false)
  const after = () => pg.waitForSelector('#cg .cg-story, #cg .cg-start', { timeout: 8000 }).then(() => true, () => false)
  const gone = () => pg.waitForSelector('.cg-film', { state: 'detached', timeout: 8000 }).then(() => true, () => false)

  await visit()
  check('film: not fetched by the start menu', asked === 0, asked)
  await pg.click('.cg-entry .cg-go')
  check('film: a new campaign plays it, before the first page', await playing() && !(await pg.locator('.cg-story').count()))
  check('film: at the effects volume, with a Skip button', await pg.evaluate(() => { const v = document.querySelector('.cg-film video'); return !v.muted && Math.abs(v.volume - .4) < .01 }) && await pg.isVisible('.cg-filmskip'))
  await pg.keyboard.press('Escape')
  check('film: Escape skips it and the story starts, the campaign staying open', await gone() && await after())
  await reload(); await pg.click('.cg-entry .cg-go'); await pg.waitForSelector('#cg .cg-story, #cg .cg-start')
  check('film: not when a saved campaign is continued', !(await up()))
  await pg.click('#cg .cg-burger'); await pg.click('.cg-replay')
  check('film: Replay the opening plays it', await playing())
  await pg.keyboard.press('Enter')
  check('film: Enter skips it', await gone() && await after())
  await visit(); await pg.click('.cg-entry .cg-go'); await playing(); await pg.click('.cg-filmskip')
  check('film: the Skip button skips it', await gone() && await after())
  await visit(); await pg.click('.cg-entry .cg-go')
  check('film: at its end the desk takes over', await playing() && await gone() && await after())
  await visit({ missing: true }); await pg.click('.cg-entry .cg-go')
  check('film: a missing file is passed over', await after() && await gone())
  await visit({ motion: 'reduce' }); const before = asked; await pg.click('.cg-entry .cg-go')
  check('film: reduced motion does not play it by itself', await after() && !(await up()) && asked === before)
  await pg.click('#cg .cg-burger'); await pg.click('.cg-replay')
  check('film: but Replay still does', await playing())
}
main().catch(async e => { console.error(e); if (errors.length) console.error(errors.slice(0, 5)); try { await shot('crash') } catch (x) { /* gone */ } process.exit(1) })
