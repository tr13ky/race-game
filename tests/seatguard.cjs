#!/usr/bin/env node
// Nothing this screen does may act for another seat (bot or online player), and the vote/Attack icon follows only the placer's mouse.
//   node ui/tests/seatguard.cjs [dev-server url]     (default http://127.0.0.1:5193/)
const { chromium } = require('../../cardtests/pw.cjs')
const BASE = process.argv[2] || 'http://127.0.0.1:5193/'
let fails = 0
const check = (n, ok, x) => { if (!ok) fails++; console.log((ok ? '  PASS ' : '  FAIL ') + n + (ok || x === undefined ? '' : '  ' + JSON.stringify(x))) }
const sleep = ms => new Promise(r => setTimeout(r, ms))

// in the page: put seat `seat` on step `mode` with cards and corporations on both sides; engine steps are replaced by a spy
const SETUP = ([seat, mode]) => {
  const G = RACE.G
  document.getElementById('modal').hidden = true; document.getElementById('modal').innerHTML = ''; hidePview()
  if (!window.__seeded) {
    window.__seeded = true
    for (const p of G.players) {
      const c = p.deck.pop(); c.faceUp = true; c.owner = p.idx; G.districts[p.idx].cards.push(c)
      p.discard.push(p.deck.pop())
      G.districts[0].corps.push({ kind: 'corp', owner: p.idx, val: 1, used: false })
      p.money = 50
    }
  }
  for (const d of G.districts) for (const k of d.corps) k.used = false
  window.__ended = []
  G.busy = false; G.target = null; G.resp = null; G.actor = null
  G.phase = mode; G.viewer = G.seat
  G.ui = { mode, p: seat, sel: null, done: v => window.__ended.push(v === undefined ? 'undef' : v) }
  render()
}
const state = () => { const G = RACE.G; return JSON.stringify([window.__ended, G.busy, G.shop.length, G.players.map(p => [p.money, p.hand.length, p.deck.length, p.discard.length]), G.districts.map(d => [d.cards.map(c => [c.uid, c.atkMod, c.votes, c.activated]), d.corps.map(k => k.used)]), G.ui.mode]) }
const buttons = () => { const m = document.getElementById('modal'); return m.hidden ? [] : [...m.querySelectorAll('button')].map(b => b.textContent.trim()) }

// every way in, while seat `other` is on step: none may change the game or open a menu with actions
async function attack(page, other, label) {
  const run = async (name, mode, fn, arg) => {
    await page.evaluate(SETUP, [other, mode]); await sleep(120)
    const before = await page.evaluate(state)
    await fn(arg); await sleep(200)
    const after = await page.evaluate(state), bs = (await page.evaluate(buttons)).filter(t => !/^close$/i.test(t))
    check(`${label}: ${name}`, before === after && !bs.length, { before, after, bs })
  }
  const js = code => () => page.evaluate(code)
  const oppCard = `RACE.G.districts.flatMap(d => d.cards).find(c => c.owner === ${other} && c.faceUp).uid`
  await run('shop card click (buy step)', 'buy', async () => { await page.evaluate(() => toggleDrawer('shopDrawer', true)); await sleep(300); await page.click('#shopGrid .card >> nth=0') })
  await run('shop: no Buy / refresh buttons', 'buy', async () => check(`${label}: shop has no buttons`, !(await page.$('#shopGrid button, #shopSlots button, #shopRefreshBar button, #shopDone:not([hidden])'))))
  await run('buyClick / doneBuying', 'buy', js('buyClick(0); doneBuying(); RACE.doneBuying()'))
  await run('D key', 'buy', () => page.keyboard.press('d'))
  await run('shop card click (activate step)', 'activate', async () => { await page.click('#shopGrid .card >> nth=0') })
  await page.evaluate(() => { hidePview(); toggleDrawer('shopDrawer', false) })
  await run('click their corporation on the table', 'activate', async () => {
    const p = await page.evaluate(o => { const k = RACE.G.districts[0].corps.findIndex(c => c.owner === o); const b = window.__table.stripObjs[0].corps[k].getBounds(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 } }, other)
    await page.mouse.click(p.x, p.y)
  })
  await run('corpClick / doneActivating / endStep', 'activate', js(`RACE.corpClick(0, RACE.G.districts[0].corps.findIndex(c => c.owner === ${other})); RACE.doneActivating(); RACE.endStep()`))
  await run('click their card', 'activate', js(`RACE.cardClick(${oppCard})`))
  await run('right-click their card', 'activate', js(`RACE.openCardMenu(${oppCard})`))
  await run('open their discard pile and click a card', 'activate', async () => { await page.evaluate(o => RACE.openPile(o, 'discard'), other); const c = await page.$('#modal:not([hidden]) .pgrid .card, #pview:not([hidden]) .pgrid .card'); if (c) await c.click() })
  await run('quickAct on their card', 'activate', js(`RACE.quickAct(${oppCard})`))
  await run('Space / Enter', 'activate', async () => { await page.keyboard.press(' '); await page.keyboard.press('Enter') })
  await run('take back their face-down card (lay step)', 'lay', js(`(() => { const G = RACE.G, c = G.players[${other}].deck.pop(); c.fresh = true; c.faceUp = false; G.districts[2].cards.push(c); window.__f = c.uid; RACE.cardClick(c.uid); if (!G.districts[2].cards.includes(c)) window.__ended.push('taken back'); G.districts[2].cards.splice(G.districts[2].cards.indexOf(c), 1); G.players[${other}].deck.push(c) })()`))
  await run('answer their Classified response window', 'activate', js(`(() => { RACE.G.resp = { seat: ${other}, src: 'x', ids: [1], armed: null, res: () => window.__ended.push('passed') }; RACE.respPass(); window.respPass() })()`))
  await page.keyboard.press(' '); await sleep(100)
  check(`${label}: Space does not pass their response window`, await page.evaluate(() => !window.__ended.includes('passed')))
  await page.evaluate(() => { RACE.G.resp = null })
}

async function own(page, seat, label) {
  await page.evaluate(SETUP, [seat, 'buy']); await sleep(120)
  await page.evaluate(() => buyClick(0)); check(`${label}: own buy still works`, await page.evaluate(() => window.__ended.length === 1))
  await page.evaluate(SETUP, [seat, 'activate']); await sleep(120)
  await page.evaluate(s => RACE.openCardMenu(RACE.G.districts.flatMap(d => d.cards).find(c => c.owner === s && c.faceUp).uid), seat); await sleep(150)
  check(`${label}: own card menu still opens`, await page.evaluate(() => !document.getElementById('modal').hidden))
  await page.evaluate(SETUP, [seat, 'activate']); await sleep(120)
  await page.evaluate(s => RACE.corpClick(0, RACE.G.districts[0].corps.findIndex(c => c.owner === s)), seat); await sleep(400)
  check(`${label}: own corporation still activates`, await page.evaluate(s => RACE.G.districts[0].corps.find(c => c.owner === s).used, seat))
  // the corporation's District resource may ask for a placement: answer it
  for (let i = 0; i < 3; i++) { await page.evaluate(() => { if (RACE.G.target && RACE.tgtMine()) pickTarget([...RACE.G.target.ok].map(findCard)[0] || null) }); await sleep(250) }
}

// the net-popularity vote: whose mouse carries the icon
async function cursor(page, seat, local, label) {
  await page.evaluate(SETUP, [seat, 'activate']); await sleep(150)
  await page.mouse.move(600, 500)
  await page.evaluate(s => { window.__done = false; popBonus(RACE.G.players[s], 'up', 3).then(() => { window.__done = true }) }, seat); await sleep(400)
  const n = await page.evaluate(() => document.querySelectorAll('.popcursor').length)
  check(`${label}: vote icon ${local ? 'on' : 'NOT on'} this mouse`, local ? n === 1 : n === 0, n)
}

;(async () => {
  const browser = await chromium.launch()
  const errors = []
  const watch = p => p.on('pageerror', e => errors.push(e.message))
  const open = async (ctx, url) => { const p = await ctx.newPage(); watch(p); await p.goto(url); await p.waitForFunction(() => window.__ready, null, { timeout: 60000 }); return p }

  console.log('local game vs bot')
  let ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } })
  let page = await open(ctx, BASE)
  await page.selectOption('#ui-lv1', 'medium'); await page.click('#ui-start')
  await page.waitForFunction(() => RACE.G && RACE.G.ui.mode === 'lay' && RACE.G.ui.p === 0 && !RACE.G.busy); await sleep(600)     // the bot's own step is over
  await attack(page, 1, 'local')
  await own(page, 0, 'local')
  await cursor(page, 1, false, 'local, bot gains a vote')
  check('local: the bot placed its own vote', await page.evaluate(() => window.__done && RACE.G.districts.flatMap(d => d.cards).some(c => c.owner === 1 && c.votes >= 1)))
  await cursor(page, 0, true, 'local, you gain a vote')

  // bots still play their own turns: the human only ends steps, for two rounds
  await page.reload(); await page.waitForFunction(() => window.__ready)
  await page.selectOption('#ui-lv1', 'medium'); await page.click('#ui-start')
  for (let i = 0; i < 400; i++) {
    const r = await page.evaluate(() => {
      const G = RACE.G, m = document.getElementById('modal')
      if (!m.hidden) { const b = m.querySelector('.opts button.primary:not([disabled])') || m.querySelector('.opts button:not([disabled]), button'); if (b) b.click() }
      else if (G.resp && RACE.respMine()) RACE.respPass()
      else if (G.target && RACE.tgtMine()) { const t = G.target; RACE.pickTarget(t.kind === 'yesno' ? false : t.cancel || t.optional ? null : [...t.ok][0]) }
      else if (!G.busy && G.ui.mode !== 'idle' && G.ui.p === 0) { if (G.ui.mode === 'vote') RACE.commitVotes(); else if (G.ui.mode === 'buy') RACE.doneBuying(); else RACE.endStep() }
      return G.round
    })
    if (r >= 3) break
    await sleep(150)
  }
  const bot = await page.evaluate(() => ({ round: RACE.G.round, acts: RACE.G.log.filter(l => l.startsWith(RACE.G.players[1].name)).length }))
  check('local: the bot plays its own turns (two rounds)', bot.round >= 3 && bot.acts >= 2, bot)
  await ctx.close()

  console.log('online game (?net=local), host and guest')
  ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } })
  const host = await open(ctx, BASE + '?net=local')
  await host.click('#ui-online'); await host.fill('#ol-name', 'Host'); await host.click('#ol-go'); await host.waitForSelector('#ol-link', { timeout: 30000 })
  const guest = await open(ctx, await host.inputValue('#ol-link'))
  await guest.fill('#ol-name', 'Friend'); await guest.click('#ol-go')
  await host.waitForFunction(() => !document.querySelector('#ol-start').disabled && /Friend/.test(document.querySelector('#ol-seats').innerText), null, { timeout: 20000 })
  await host.click('#ol-start')
  await guest.waitForFunction(() => window.RACE.G && window.RACE.G.netGuest, null, { timeout: 30000 }); await sleep(800)

  await host.bringToFront()
  // wait until only people are on step (the bot-free two-seat game: whoever starts)
  await host.waitForFunction(() => RACE.G && RACE.G.ui.mode === 'lay' && !RACE.G.busy)
  await attack(host, 1, 'host')
  await own(host, 0, 'host')
  await cursor(host, 1, false, 'host, the friend gains a vote')
  await sleep(600); await guest.bringToFront()
  check('guest: is asked to place its own vote', await guest.evaluate(() => !!RACE.G.target && RACE.tgtMine()))
  await guest.evaluate(() => RACE.tgtCard([...RACE.G.target.ok][0])); await sleep(600)
  check('host: the friend\'s vote was placed', await host.evaluate(() => window.__done === true))
  await host.bringToFront(); await cursor(host, 0, true, 'host, you gain a vote')
  await sleep(500); await guest.bringToFront()
  check('guest: no vote icon while the host places', await guest.evaluate(() => !document.querySelector('.popcursor') && !RACE.tgtMine()))
  await host.bringToFront(); await host.evaluate(() => pickTarget([...RACE.G.target.ok].map(findCard)[0])); await sleep(400)

  // the guest's screen during the host's turn
  await host.evaluate(SETUP, [0, 'activate']); await sleep(800); await guest.bringToFront()
  const h0 = await host.evaluate(state)
  await guest.evaluate(() => { const G = RACE.G, c = G.districts[0].cards[0]; RACE.openCardMenu(c.uid); RACE.cardClick(c.uid); RACE.openPile(0, 'discard'); buyClick(0); RACE.corpClick(0, 0); RACE.quickAct(c.uid); RACE.doneActivating(); RACE.endStep() })
  await sleep(600)
  check('guest: no action menu and nothing happens on the host\'s turn', h0 === await host.evaluate(state) && !(await guest.evaluate(buttons)).filter(t => !/^close$/i.test(t)).length, await guest.evaluate(buttons))
  // and the guest's own clicks still reach the host
  await host.evaluate(SETUP, [1, 'buy']); await sleep(900)
  await guest.evaluate(() => buyClick(0)); await sleep(900)
  check('guest: own buy still reaches the host', await host.evaluate(() => window.__ended.length === 1), await host.evaluate(() => window.__ended))

  check('no page errors', !errors.length, errors.slice(0, 5))
  await browser.close()
  console.log(fails ? `${fails} FAILED` : 'all passed')
  process.exit(fails ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
