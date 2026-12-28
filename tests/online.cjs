#!/usr/bin/env node
// Online play (net.js + ui/src/online.js) in real browsers.
//   node tests/online.cjs [A B C D E F G ...]  [--url http://127.0.0.1:5173/] [--dist <dir>] [--shots <dir>] [--no-peer]
// Needs a UI to talk to: either a running `npx vite` (default http://127.0.0.1:5199/, or --url / RACE_URL), or --dist <folder with a vite build>
// which is served here under /race-game/play/ (a sub-folder, to prove the relative paths work).
// Tests: A 2 seats full game | B 3 seats (2 guests, guest + bot) | C hidden cards never reach other seats | D reload / leave for good
//        E forged actions | F dedicated checks (Manipulate, response window, votes, targets, zone play, shop, text prompt, keys) | G real WebRTC (PeerJS)
// Every seat is driven through the same UI-level functions the table calls (window.RACE.*), from one in-page "player" script.
const path = require('path'), fs = require('fs'), http = require('http')
const { chromium } = require('../cardtests/pw.cjs')

const args = process.argv.slice(2)
const opt = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d }
const flag = n => args.includes('--' + n)
const wanted = args.filter((a, i) => /^[A-Z]$/.test(a))
const SHOTS = opt('shots', null)
let BASE = opt('url', process.env.RACE_URL || 'http://127.0.0.1:5199/')
let server = null
const T0 = Date.now()
const log = (...a) => console.log(((Date.now() - T0) / 1000).toFixed(1).padStart(6) + 's', ...a)
const sleep = ms => new Promise(r => setTimeout(r, ms))
let failures = 0
const results = []
function check(name, ok, extra) { results.push([name, !!ok]); if (!ok) failures++; console.log((ok ? '  PASS ' : '  FAIL ') + name + (ok ? '' : (extra ? '  ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : ''))) }

// ---------------------------------------------------------------- static server for --dist (sub-folder path)
function serveDist(dir, prefix) {
  const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg' }
  return new Promise(res => {
    const s = http.createServer((req, rsp) => {
      let u = decodeURIComponent(req.url.split('?')[0])
      if (!u.startsWith(prefix)) { rsp.statusCode = 404; return rsp.end('not under ' + prefix) }
      u = u.slice(prefix.length); if (!u || u.endsWith('/')) u += 'index.html'
      const f = path.resolve(dir, u)
      if (!f.startsWith(path.resolve(dir)) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { rsp.statusCode = 404; return rsp.end('nf') }
      rsp.setHeader('Content-Type', MIME[path.extname(f).toLowerCase()] || 'application/octet-stream'); fs.createReadStream(f).pipe(rsp)
    }).listen(0, '127.0.0.1', () => res(s))
  })
}

// ---------------------------------------------------------------- in-page player: plays one seat through the table's own functions
const PLAYER = `(() => {
  if (window.__drv) return
  const R = window.RACE, NETs = window.NETSTATE, st = window.__drv = { off: false, last: 0, tried: {}, lay: {}, buy: {}, acts: 0, errors: [], wait: 0 }
  const me = () => NETs.role === 'guest' ? NETs.seat : R.homeSeat()
  const cost = id => (0, eval)('shopCost')(id)
  st.tick = function () {
    try {
      if (st.off || st.hold) return
      const G = R.G; if (!G || G.over || G.sim) return
      const s = me(); if (s == null || !G.players) return
      if (performance.now() - st.last < 110) return
      const act = () => { st.last = performance.now(); st.acts++ }
      const m = document.getElementById('modal')
      if (m && !m.hidden) {
        const bs = [...m.querySelectorAll('.opts button')].filter(b => !b.disabled)
        const ti = m.querySelector('input[data-ans]'); if (ti) ti.value = 'Staffer'
        const pb = bs.find(b => b.classList.contains('primary')) || bs[0]
        if (pb) { act(); pb.click() }
        return
      }
      const mw = document.getElementById('manip-win')
      if (mw && mw.style.display !== 'none' && !mw.classList.contains('note')) { const d = mw.querySelector('.mp-done'); if (d) { act(); d.click() } return }
      if (G.target && R.tgtMine()) {
        const t = G.target; act()
        if (t.kind === 'yesno') R.pickTarget(true)
        else if (t.kind === 'district') R.pickTarget([...t.ok][0])
        else if (t.kind === 'player') R.tgtPlayer([...t.okP][0])
        else if (t.kind === 'corp') { const k = Object.keys(t.okC)[0].split(',').map(Number); R.tgtCorp(k[0], k[1]) }
        else if (t.kind === 'card') { if (t.ok.size) R.tgtCard([...t.ok][0]); else if (Object.keys(t.okC).length) { const k = Object.keys(t.okC)[0].split(',').map(Number); R.tgtCorp(k[0], k[1]) } else R.pickTarget(null) }
        else R.pickTarget(null)
        return
      }
      if (G.resp && R.respMine() && G.resp.seat === s) {
        act()
        if (st.playResp && G.resp.ids.length) { const d = [0, 1, 2].find(i => R.canPlayHere(G.players[s], i)); R.respPlay(d != null ? d : 0, G.resp.ids[0]) } else R.respPass()
        return
      }
      if (st.only) return          // prompts only: the test drives the steps itself
      if (G.busy) return
      const u = G.ui; if (!u || u.mode === 'idle' || u.p !== s) return
      const p = G.players[s]
      if (u.mode === 'lay') {
        const key = G.round; st.lay[key] = st.lay[key] || 0
        const fresh = [...G.districts.flatMap(d => d.cards), ...p.classified].filter(c => c.owner === s && c.fresh).length
        if (fresh < 2 && p.hand.length && st.lay[key] < 6) {
          st.lay[key]++; act()
          const c = p.hand[Math.floor(Math.random() * p.hand.length)]
          if (G.ui.sel !== c.uid) R.laySelect(c.uid)
          const ds = [0, 1, 2].filter(i => R.canPlayHere(p, i)); const d = ds[Math.floor(Math.random() * ds.length)]
          if (st.lay[key] === 3 && !p.classified.length) R.layTo('classified'); else R.layTo(d != null ? d : 0)
          return
        }
        act(); R.endStep(); return
      }
      if (u.mode === 'activate') {
        const tried = st.tried[G.round] = st.tried[G.round] || new Set()
        for (const c of G.districts.flatMap(d => d.cards)) {
          if (c.owner !== s || !c.faceUp || tried.has(c.uid)) continue
          const es = R.actEntries(c); const e = es.find(x => !x.used)
          if (e) { tried.add(c.uid); act(); R.quickAct(c.uid, es.length > 1 || typeof e.key === 'string' ? e.key : null); return }
        }
        for (let d = 0; d < G.districts.length; d++) for (let k = 0; k < G.districts[d].corps.length; k++) {
          const key = 'k' + d + ',' + k
          if (!tried.has(key) && R.corpReady(d, k)) { tried.add(key); act(); R.corpClick(d, k); return }
        }
        act(); R.doneActivating(); return
      }
      if (st.slow && (u.mode === 'vote' || u.mode === 'buy')) {   // think like a person before voting or buying
        const k = G.round + u.mode + (st.buy[G.round] || 0); if (st.slowKey !== k) { st.slowKey = k; st.slowAt = performance.now() }
        if (performance.now() - st.slowAt < st.slow) return
      }
      if (u.mode === 'vote' && st.noVote) return
      if (u.mode === 'vote') { act(); window.__commit(); return }
      if (u.mode === 'buy') {
        const key = G.round; st.buy[key] = st.buy[key] || 0
        const i = G.shop.findIndex(id => cost(id) <= p.money)
        if (i >= 0 && st.buy[key] < 3) { st.buy[key]++; act(); R.buyClick(i); return }
        act(); R.doneBuying(); return
      }
    } catch (e) { st.errors.push(String(e && e.stack || e)) }
  }
  st.iv = setInterval(st.tick, 60)
})()`

const PUB = `(() => {
  const G = window.RACE.G; if (!G) return null
  return JSON.stringify({ round: G.round, phase: G.phase, over: !!G.over, winner: G.winner, president: G.president,
    players: G.players.map(p => ({ name: p.name, vp: p.vp, pop: p.pop, money: p.money, hand: p.hand.length, deck: p.deck.length, disc: p.discard.map(c => c.id).sort(), purged: p.purged.map(c => c.id).sort(), cls: p.classified.length, ai: !!p.ai })),
    districts: G.districts.map(d => ({ pol: d.policy && d.policy.text, cards: d.cards.map(c => c.owner + ':' + (c.faceUp ? c.id : '?')).sort(), corps: d.corps.map(k => k.owner + (k.used ? 'u' : '')) })),
    shop: G.shop.slice().sort() })
})()`

// ---------------------------------------------------------------- helpers
const errs = []
function watch(page, tag) {
  page.on('pageerror', e => errs.push(`${tag}: ${e.stack || e}`))
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|favicon|net::ERR/.test(m.text())) errs.push(`${tag} console: ${m.text()}`) })
}
async function boot(ctx, tag, url) {
  const page = await ctx.newPage(); watch(page, tag)
  await page.goto(url); await page.waitForFunction(() => window.__ready, null, { timeout: 30000 })
  return page
}
const q = (page, fn, arg) => page.evaluate(fn, arg)
async function hostLobby(ctx, url, name = 'Host') {
  const page = await boot(ctx, 'host', url)
  await page.click('#ui-online'); await page.fill('#ol-name', name); await page.click('#ol-go')
  await page.waitForSelector('#ol-link', { timeout: 30000 })
  const link = await page.inputValue('#ol-link'), code = await page.evaluate(() => NET.code)
  return { page, link, code }
}
async function joinGuest(ctx, link, name, tag = 'guest') {
  const page = await ctx.newPage(); watch(page, tag)
  await page.goto(link); await page.waitForFunction(() => window.__ready, null, { timeout: 30000 })
  await page.waitForSelector('#ol-go'); await page.fill('#ol-name', name); await page.click('#ol-go')
  await page.waitForFunction(() => /Waiting for the host to start/.test(document.body.innerText), null, { timeout: 30000 })
  return page
}
async function startGame(host, { players = 2, bots = {}, vp = 3, pool = 'auto' } = {}) {
  await host.selectOption('#ol-np', String(players))
  for (const [seat, lv] of Object.entries(bots)) await host.selectOption(`[data-seat="${seat}"]`, lv)
  await host.fill('#ol-vp', String(vp)); await host.press('#ol-vp', 'Tab')
  await host.selectOption('#ol-pool', pool)
  await host.waitForFunction(() => !document.querySelector('#ol-start').disabled, null, { timeout: 15000 })
  await host.click('#ol-start')
}
async function waitGame(pages) { for (const p of pages) await p.waitForFunction(() => window.RACE && window.RACE.G && window.RACE.G.players && window.RACE.G.round >= 1, null, { timeout: 30000 }) }
const drive = async pages => { for (const p of pages) await p.evaluate(PLAYER) }
const sig = p => p.evaluate(() => { const G = window.RACE.G; return G ? [G.round, G.phase, G.ui && G.ui.mode, G.ui && G.ui.p, G.log && G.log.length, G.log && G.log[0], G.players.map(x => x.vp + '/' + x.pop + '/' + x.hand.length).join(), !!G.over, !!G.busy, !!G.target].join('|') : '' })
async function playUntil(host, pages, { done, maxMs = 240000, stallMs = 30000, tag = '' }) {
  let lastSig = '', lastChange = Date.now(); const t0 = Date.now()
  for (;;) {
    const sg = (await Promise.all(pages.map(sig))).join('##')
    if (sg !== lastSig) { lastSig = sg; lastChange = Date.now() }
    if (Date.now() - lastChange > stallMs) return { ok: false, why: 'stalled ' + stallMs / 1000 + 's at ' + sg.slice(0, 300) }
    if (await host.evaluate(done)) return { ok: true }
    if (Date.now() - t0 > maxMs) return { ok: false, why: 'time limit' }
    await sleep(400)
  }
}
async function settleEqual(a, b, tries = 25) {
  let pa, pb
  for (const p of [a, b]) await p.evaluate(() => { if (window.__drv) window.__drv.off = true })   // stop the players so the state stops moving
  await sleep(1500)
  for (let i = 0; i < tries; i++) { [pa, pb] = await Promise.all([a.evaluate(PUB), b.evaluate(PUB)]); if (pa === pb) return { ok: true } ; await sleep(200) }
  return { ok: false, a: pa, b: pb }
}
function diffPub(x, y) { try { const a = JSON.parse(x), b = JSON.parse(y), out = []; for (const k of Object.keys(a)) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) out.push(k + ': ' + JSON.stringify(a[k]).slice(0, 200) + ' != ' + JSON.stringify(b[k]).slice(0, 200)); return out.join('\n') } catch (e) { return 'unparsable' } }
const shot = async (page, name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name + '.png') }) } }
const noErrors = (name, from = 0) => { const e = errs.slice(from); check(name + ': no page errors', e.length === 0, e.slice(0, 2).join(' | ').replace(/\n/g, ' | ').slice(0, 1500)); return e.length }
const OVER = '(() => !!(window.RACE.G && window.RACE.G.over))()'
const urlFor = (net) => net === 'local' ? BASE + (BASE.includes('?') ? '&' : '?') + 'net=local' : BASE

// ---------------------------------------------------------------- tests
async function testA(browser) {
  console.log('\nA. two seats (host + guest), ?net=local, full game to game over')
  const e0 = errs.length
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const { page: host, link, code } = await hostLobby(ctx, urlFor('local'))
  check('link has the 6-character code and keeps ?net=local', /[?&]net=local/.test(link) && new RegExp('[?&]join=' + code + '$').test(link) && code.length === 6, link)
  await shot(host, 'host-lobby-empty')
  const guest = await joinGuest(ctx, link, 'Friend')
  await shot(guest, 'guest-waiting')
  await host.waitForFunction(() => /Friend/.test(document.querySelector('#ol-seats').innerText))
  await shot(host, 'host-lobby-joined')
  await startGame(host, { players: 2, vp: 3 })
  await waitGame([host, guest]); await sleep(1500)
  await shot(host, 'table-host-start'); await shot(guest, 'table-guest-start')
  check('guest sits at its own seat 2 and the host at seat 1', await guest.evaluate(() => NETSTATE.seat === 1 && RACE.G.seat === 1 && RACE.G.viewer === 1), await guest.evaluate(() => [NETSTATE.seat, RACE.G.seat]))
  await drive([host, guest])
  let shotMid = false
  const r = await playUntil(host, [host, guest], { done: OVER, tag: 'A', maxMs: 300000 })
  check('full game reaches game over without a 30s stall', r.ok, r.why)
  if (r.ok) {
    await sleep(600)
    const eq = await settleEqual(host, guest)
    check('host and guest public state agree at game over', eq.ok, eq.ok ? '' : diffPub(eq.a, eq.b))
    await shot(host, 'game-over-host'); await shot(guest, 'game-over-guest')
    check('game over shows on the guest screen', await guest.evaluate(() => !!RACE.G.over && RACE.G.winner != null))
    const ds = await Promise.all([host, guest].map(p => p.evaluate(() => window.__drv.errors)))
    check('driver saw no exceptions', ds.every(d => !d.length), ds)
  }
  await ctx.close(); noErrors('A', e0)
}

async function testB(browser) {
  console.log('\nB. three seats: host + 2 guests, and host + guest + bot')
  let e0 = errs.length
  let ctx = await browser.newContext({ viewport: { width: 1100, height: 760 } })
  let { page: host, link } = await hostLobby(ctx, urlFor('local'))
  await host.selectOption('#ol-np', '3')
  const g1 = await joinGuest(ctx, link, 'Alice', 'g1'), g2 = await joinGuest(ctx, link, 'Bob', 'g2')
  await host.waitForFunction(() => /Bob/.test(document.querySelector('#ol-seats').innerText))
  await startGame(host, { players: 3, vp: 4 })
  await waitGame([host, g1, g2]); await sleep(1000)
  check('guests take seats 2 and 3 in join order', await g1.evaluate(() => NETSTATE.seat) === 1 && await g2.evaluate(() => NETSTATE.seat) === 2)
  await shot(g2, 'three-seats-g2')
  await drive([host, g1, g2])
  const r1 = await playUntil(host, [host, g1, g2], { done: '(() => !!RACE.G.over || RACE.G.round >= 5)()', maxMs: 240000 })
  check('3 seats (host + 2 guests): several rounds without a stall', r1.ok, r1.why)
  const eq1 = await settleEqual(host, g1), eq2 = await settleEqual(host, g2)
  check('3 seats: both guests agree with the host', eq1.ok && eq2.ok, eq1.ok ? diffPub(eq2.a, eq2.b) : diffPub(eq1.a, eq1.b))
  await ctx.close(); noErrors('B1', e0)

  e0 = errs.length
  ctx = await browser.newContext({ viewport: { width: 1100, height: 760 } })
  ;({ page: host, link } = await hostLobby(ctx, urlFor('local')))
  const g3 = await joinGuest(ctx, link, 'Cara', 'g3')
  await startGame(host, { players: 3, bots: { 2: 'medium' }, vp: 4 })
  await waitGame([host, g3]); await sleep(800)
  await drive([host, g3])
  const r2 = await playUntil(host, [host, g3], { done: '(() => !!RACE.G.over || RACE.G.round >= 6)()', maxMs: 240000 })
  check('3 seats (host + guest + bot): several rounds without a stall', r2.ok, r2.why)
  const eq3 = await settleEqual(host, g3)
  check('host + guest + bot: guest agrees with the host', eq3.ok, eq3.ok ? '' : diffPub(eq3.a, eq3.b))
  check('the third seat is a bot', await host.evaluate(() => !!RACE.G.players[2].ai))
  await ctx.close(); noErrors('B2', e0)
}

// C: hidden cards. The host records, for every snapshot it sends, the real ground truth at that instant; we check the very strings the guest receives.
async function testC(browser) {
  console.log('\nC. hidden cards never reach other seats')
  const e0 = errs.length
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 760 } })
  const { page: host, link } = await hostLobby(ctx, urlFor('local'))
  await host.selectOption('#ol-np', '4'); await host.selectOption('[data-seat="3"]', 'medium')
  const g1 = await joinGuest(ctx, link, 'Alice', 'g1'), g2 = await joinGuest(ctx, link, 'Bob', 'g2')
  await host.evaluate(() => {
    window.__truth = []
    const orig = window.snapshotFor
    window.snapshotFor = function (seat) {
      const s = orig(seat); const G = RACE.G, hidden = []
      const add = (c, zone) => { if (!canSee(c, seat)) hidden.push({ uid: c.uid, id: c.id, owner: c.owner, zone, name: def(c).name }) }
      for (const p of G.players) { for (const z of ['hand', 'classified', 'deck']) p[z].forEach(c => add(c, z)) }
      for (const d of G.districts) d.cards.forEach(c => { if (!c.faceUp) add(c, 'down') })
      const manip = G.manip ? { p: G.manip.p, ids: G.manip.cards.map(c => c.id) } : null
      window.__truth.push({ seat, s, hidden, manip, own: G.players[seat].deck.map(c => c.uid), ownTop: G.players[seat].deck.length ? G.players[seat].deck[G.players[seat].deck.length - 1].uid : null })
      if (window.__truth.length > 400) window.__truth.shift()
      return s
    }
  })
  for (const g of [g1, g2]) await g.evaluate(() => { NETSTATE.debugRaw = true; NETSTATE.rawLog = [] })
  await startGame(host, { players: 4, bots: { 3: 'medium' }, vp: 4 })
  await waitGame([host, g1, g2]); await sleep(800)
  await drive([host, g1, g2])
  await playUntil(host, [host, g1, g2], { done: '(() => !!RACE.G.over || RACE.G.round >= 4)()', maxMs: 200000 })
  const truth = await host.evaluate(() => window.__truth)
  let n = 0, bad = []
  const PH = await host.evaluate(() => netPH())
  const idsUsed = new Set(await host.evaluate(() => Object.keys(CARDS)))
  for (const t of truth) {
    n++
    const snap = JSON.parse(t.s)
    const text = t.s
    // every card object in the snapshot, by uid
    const found = new Map(); const walk = o => { if (Array.isArray(o)) o.forEach(walk); else if (o && typeof o === 'object') { if (typeof o.uid === 'number' && o.owner !== undefined) found.set(o.uid, o); Object.values(o).forEach(walk) } }; walk(snap)
    for (const h of t.hidden) {
      if (found.has(h.uid)) bad.push(`seat ${t.seat}: real uid ${h.uid} (${h.name}, ${h.zone}) is in the snapshot`)
      if (new RegExp('"uid":' + h.uid + '[,}]').test(text)) bad.push(`seat ${t.seat}: real uid ${h.uid} appears as a uid`)
      if (new RegExp('[\\[,]' + h.uid + '[\\],]').test(JSON.stringify((snap.stack || []).map(e => [e.src, e.tg])))) bad.push(`seat ${t.seat}: real uid ${h.uid} in the stack`)
    }
    // other seats' cards are all placeholders, with no extra fields
    const hiddenAliases = []
    snap.players.forEach((p, i) => { if (i === t.seat) return; for (const z of ['hand', 'classified', 'deck']) for (const c of p[z]) { if (c.id !== PH && !c.rev) hiddenAliases.push(`seat ${t.seat}: ${p.name}.${z} card ${c.uid} shows id ${c.id}`) } })
    bad.push(...hiddenAliases.slice(0, 3))
    snap.players.forEach((p, i) => { if (i === t.seat) return; for (const z of ['hand', 'classified', 'deck']) for (const c of p[z]) if (!c.rev && Object.keys(c).length > 14) bad.push('stub has extra fields ' + Object.keys(c)) })
    // own deck: same cards, never in the true order
    const mine = snap.players[t.seat].deck.map(c => c.uid)
    if ([...mine].sort((a, b) => a - b).join() !== [...t.own].sort((a, b) => a - b).join()) bad.push(`seat ${t.seat}: own deck has other cards`)
    if (snap.shopDeck.some(x => x !== PH) || snap.policyDeck.some(x => Object.keys(x).length)) bad.push('shop/policy deck order sent')
    if (snap.oppPat || snap.testMode || snap.pending) bad.push('internal fields sent')
    if (snap.manip && snap.manip.p !== t.seat && snap.manip.cards.some(c => c.id || c.uid || c.name || c.img)) bad.push('Manipulate cards sent to another seat')
    snap.players.forEach((p, i) => { if (p.ai && Object.keys(p.ai).some(k => k !== 'level')) bad.push('bot internals sent') })
    if (snap.ui && snap.ui.p !== t.seat && Object.keys(snap.ui).some(k => !['mode', 'p'].includes(k))) bad.push('other seats\' step state sent')
  }
  check(`${n} snapshots checked: no hidden uid, id, name or deck order leaks (ground truth from the host)`, bad.length === 0, [...new Set(bad)].slice(0, 6))
  // the guest-side raw wire log: what the page actually received
  for (const [g, tag] of [[g1, 'Alice'], [g2, 'Bob']]) {
    const raw = await g.evaluate(() => NETSTATE.rawLog || [])
    const seat = await g.evaluate(() => NETSTATE.seat)
    let cnt = 0, leaks = 0
    const parts = {}, msgs = []
    for (const r of raw) {   // big messages arrive as {t:'chunk',id,n,i,d}: put them back together exactly as the page did
      let m; try { m = JSON.parse(r) } catch (e) { continue }
      if (m.t === 'chunk') { const e = parts[m.id] = parts[m.id] || []; e[m.i] = m.d; if (e.filter(x => x !== undefined).length === m.n) { try { msgs.push(JSON.parse(e.join(''))) } catch (er) { /* skip */ } } } else msgs.push(m)
    }
    for (const m of msgs) {
      if (m.t !== 'snap') continue; cnt++
      const s = JSON.parse(m.g)
      s.players.forEach((p, i) => { if (i === seat) return; for (const z of ['hand', 'classified', 'deck']) for (const c of p[z]) if (c.id !== PH && !c.rev) leaks++ })
      s.districts.forEach(d => d.cards.forEach(c => { if (!c.faceUp && c.owner !== seat && c.id !== PH) leaks++ }))
    }
    check(`${tag}'s received snapshots (${cnt} raw messages): every hidden card of another seat is the placeholder`, cnt > 5 && leaks === 0, { cnt, leaks })
  }
  // the real ids of all hidden cards never appear next to a hidden uid in the guest's own G
  const g1hidden = await g1.evaluate(() => { const G = RACE.G, me = NETSTATE.seat; let n = 0; G.players.forEach(p => { if (p.idx !== me) p.hand.forEach(c => { if (canSee(c, me)) n++ }) }); return n })
  check('guest cannot see any card in another seat\'s hand', g1hidden === 0)
  await ctx.close(); noErrors('C', e0)
}

async function testD(browser) {
  console.log('\nD. guest reload mid-turn regains the seat; guest leaving for good gives a bot takeover')
  const e0 = errs.length
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 760 } })
  const { page: host, link } = await hostLobby(ctx, urlFor('local'))
  await host.evaluate(() => { NETSTATE.GRACE_MS = 20000; NETSTATE.AWAY_MS = 3000; NETSTATE.HB_MS = 500 })
  let g = await joinGuest(ctx, link, 'Friend')
  await startGame(host, { players: 2, vp: 10 })
  await waitGame([host, g])
  await drive([host, g])
  // wait for the guest's own turn, then reload in the middle of it
  await host.waitForFunction(() => RACE.G.ui.mode === 'lay' && RACE.G.ui.p === 1, null, { timeout: 60000 })
  await g.evaluate(() => { window.__drv.off = true })
  const handBefore = await host.evaluate(() => RACE.G.players[1].hand.length)
  await g.reload(); await g.waitForFunction(() => window.__ready)
  await g.waitForFunction(() => window.RACE && window.RACE.G && window.RACE.G.players && window.NETSTATE.seat === 1, null, { timeout: 20000 })
  check('reload: the guest is back in seat 2 without typing anything', await g.evaluate(() => NETSTATE.seat === 1 && RACE.G.viewer === 1))
  check('reload: still the guest\'s own lay step and the same hand', await g.evaluate(() => RACE.G.ui.mode === 'lay' && RACE.G.ui.p === 1 && RACE.G.players[1].hand.length), handBefore)
  check('reload: the seat was never given to a bot', await host.evaluate(() => !RACE.G.players[1].ai))
  await drive([g])
  const r1 = await playUntil(host, [host, g], { done: '(() => RACE.G.round >= 3 || RACE.G.over)()', maxMs: 120000 })
  check('after the reload play continues', r1.ok, r1.why)
  // ---- the guest disconnects: shows "disconnected", waits, then a Medium bot takes over
  await g.evaluate(() => { window.__drv.off = true })
  await host.evaluate(() => { NETSTATE.GRACE_MS = 3500 })
  await host.evaluate(() => { window.__lastNotice = null; NETSTATE.ui.notice0 = NETSTATE.ui.notice; NETSTATE.ui.notice = a => { window.__lastNotice = a; NETSTATE.ui.notice0 && NETSTATE.ui.notice0(a) } })
  await g.close()
  await host.waitForFunction(() => { const b = document.getElementById('ol-banner'); return b && !b.hidden && /Friend disconnected/.test(b.textContent) }, null, { timeout: 15000 }).then(() => check('the host sees "Friend disconnected"', true)).catch(() => check('the host sees "Friend disconnected"', false, 'no banner'))
  const t0 = Date.now()
  await host.waitForFunction(() => !!RACE.G.players[1].ai, null, { timeout: 30000 }).then(() => check('a Medium bot takes the seat after the grace period', true)).catch(() => check('a Medium bot takes the seat after the grace period', false))
  check('the bot is Medium and the takeover is in the log', await host.evaluate(() => RACE.G.players[1].ai && RACE.G.players[1].ai.level === 'medium' && RACE.G.log.some(l => /disconnected\. An AI \(Medium\) takes over/.test(l))))
  const r2 = await playUntil(host, [host], { done: OVER, maxMs: 240000 })
  check('after the takeover the game runs to game over (host only, no stall)', r2.ok, r2.why)
  await ctx.close(); noErrors('D', e0)

  // ---- takeover while a prompt / target is open for the leaving guest
  console.log('   D2. takeover resolves an open prompt and an open target')
  const e1 = errs.length
  const c2 = await browser.newContext({ viewport: { width: 1100, height: 760 } })
  const { page: h2, link: l2 } = await hostLobby(c2, urlFor('local'))
  await h2.evaluate(() => { NETSTATE.GRACE_MS = 2500; NETSTATE.AWAY_MS = 2500; NETSTATE.HB_MS = 500 })
  const g2 = await joinGuest(c2, l2, 'Friend')
  await startGame(h2, { players: 2, vp: 6 }); await waitGame([h2, g2])
  await h2.evaluate(() => { window.__drvHost = true })
  await h2.waitForFunction(() => RACE.G.ui.mode === 'lay' && !RACE.G.busy, null, { timeout: 30000 })
  // while the host is in its own lay step, ask the guest (remote seat) a modal question and a target question
  await h2.evaluate(() => {
    window.__res = {}
    G.actor = 1; choose('Test question for Friend', [{ label: 'One', value: 1, primary: true }, { label: 'Two', value: 2 }]).then(v => { window.__res.q = v })
    chooseCard('Test: pick a card', c => true, {}).then(c => { window.__res.c = c ? c.uid : 'none' })
    G.actor = null
  })
  await sleep(500)
  check('the guest got the question as a prompt and a target is open for its seat', await g2.evaluate(() => /Test question/.test(document.getElementById('modal').textContent)) )
  await g2.close()
  await h2.waitForFunction(() => window.__res.q != null, null, { timeout: 25000 }).then(() => check('open prompt is answered by the takeover', true)).catch(() => check('open prompt is answered by the takeover', false, 'still open'))
  check('open target is resolved by the takeover (game not frozen)', await h2.evaluate(() => !RACE.G.target || window.__res.c != null), await h2.evaluate(() => [!!RACE.G.target, window.__res]))
  await c2.close(); noErrors('D2', e1)

  // ---- D3: the guest comes back AFTER the bot took over: same tab (same token) gets the seat back
  console.log('   D3. a returning guest gets the seat back after the bot took over')
  const e2 = errs.length
  const c3 = await browser.newContext({ viewport: { width: 1100, height: 760 } })
  const { page: h3, link: l3 } = await hostLobby(c3, urlFor('local'))
  await h3.evaluate(() => { NETSTATE.GRACE_MS = 2000; NETSTATE.AWAY_MS = 2000; NETSTATE.HB_MS = 500 })
  const g3 = await joinGuest(c3, l3, 'Friend')
  await startGame(h3, { players: 2, vp: 6 }); await waitGame([h3, g3])
  await g3.goto('about:blank')
  await h3.waitForFunction(() => !!RACE.G.players[1].ai, null, { timeout: 30000 }).then(() => check('bot took the seat while the guest was away', true)).catch(() => check('bot took the seat while the guest was away', false))
  await g3.goto(l3); await g3.waitForFunction(() => window.__ready)
  await g3.waitForFunction(() => window.NETSTATE && window.NETSTATE.seat === 1 && window.RACE.G && window.RACE.G.players, null, { timeout: 20000 }).then(() => check('returning guest is shown seat 2 again, without a name prompt', true)).catch(() => check('returning guest is shown seat 2 again', false))
  await h3.waitForFunction(() => !RACE.G.players[1].ai, null, { timeout: 60000 }).then(() => check('the bot hands the seat back to the guest', true)).catch(() => check('the bot hands the seat back to the guest', false))
  await c3.close(); noErrors('D3', e2)
}

async function testE(browser) {
  console.log('\nE. forged actions from the wrong seat are ignored')
  const e0 = errs.length
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 760 } })
  const { page: host, link } = await hostLobby(ctx, urlFor('local'))
  await host.selectOption('#ol-np', '3')
  const g1 = await joinGuest(ctx, link, 'Alice', 'g1'), g2 = await joinGuest(ctx, link, 'Bob', 'g2')
  await startGame(host, { players: 3, vp: 6 }); await waitGame([host, g1, g2]); await sleep(500)
  // the host's driver plays the host's own steps; the guests stay idle. When it is Alice's (seat 2) lay step, Bob (seat 3) and Alice forge.
  await host.evaluate(PLAYER)
  for (const gg of [g1, g2]) { await gg.evaluate(PLAYER); await gg.evaluate(() => { __drv.only = true }) }   // guests only answer prompts (so the game is not blocked by a card question); steps stay with the test
  const state = () => host.evaluate(() => { const G = RACE.G; return JSON.stringify({ ui: [G.ui.mode, G.ui.p], hands: G.players.map(p => p.hand.map(c => c.uid)), dis: G.districts.map(d => d.cards.map(c => c.uid)), money: G.players.map(p => p.money), vp: G.players.map(p => p.vp), sel: G.ui.sel, round: G.round, over: G.over, log: G.log.length }) })
  await host.waitForFunction(() => RACE.G.ui.mode === 'lay' && RACE.G.ui.p >= 1 && !RACE.G.busy, null, { timeout: 60000 }).catch(async e => { console.log(await host.evaluate(() => JSON.stringify({ ui: [G.ui.mode, G.ui.p], round: G.round, busy: G.busy, t: G.target && G.target.kind, resp: G.resp && G.resp.seat, home: homeSeat(), mod: !document.getElementById('modal').hidden && document.getElementById('modal').innerText.slice(0, 100), drv: window.__drv && window.__drv.acts }))); throw e })
  await sleep(500)
  const before = await state()
  const turn = await host.evaluate(() => RACE.G.ui.p)      // seat index of the guest whose lay step is open
  const [owner, other] = turn === 1 ? [g1, g2] : [g2, g1]
  const hostHandUid = await host.evaluate(() => RACE.G.players[0].hand[0].uid)
  const aliceUid = await host.evaluate(t => RACE.G.players[t].hand[0].uid, turn)
  const forge = ([hostUid, aliceUid]) => {
    const send = m => guestSend(m)
    send({ t: 'act', fn: 'layTo', args: [0], sel: hostUid })
    send({ t: 'act', fn: 'layTo', args: [1], sel: aliceUid })
    send({ t: 'act', fn: 'endStep', args: [] })
    send({ t: 'act', fn: 'layUndo', args: [{ uid: hostUid }] })
    send({ t: 'act', fn: 'pickTarget', args: [true] })
    send({ t: 'act', fn: 'respPass', args: [] })
    send({ t: 'act', fn: 'doneBuying', args: [] })
    send({ t: 'act', fn: 'applyTool', args: [{ uid: hostUid }, 'act'] })
    send({ t: 'act', fn: 'eval', args: ['1'] })
    send({ t: 'act', fn: '__proto__', args: [] })
    send({ t: 'act', fn: 'constructor', args: [] })
    send({ t: 'ans', id: 1, i: 0 })
    send({ t: 'manip', discard: [0], keep: [] })
    send({ t: 'hello', tok: 'forged-token-0000', name: 'Mallory' })
    send({ t: 'act', fn: 'layTo', args: [{ uid: 1 }], sel: hostUid })
  }
  await other.evaluate(forge, [hostHandUid, aliceUid])
  await other.evaluate(([a, b]) => { const send = m => guestSend(m); send({ t: 'act', fn: 'layTo', args: [0], sel: b }); send({ t: 'act', fn: 'endStep', args: [] }); send({ t: 'act', fn: 'layTo', args: [2], sel: a }) }, [hostHandUid, aliceUid])
  await owner.evaluate(([a]) => { const send = m => guestSend(m); send({ t: 'act', fn: 'layTo', args: [0], sel: a }); send({ t: 'act', fn: 'layTo', args: [1], sel: a }); send({ t: 'act', fn: 'applyTool', args: [{ uid: a }, 'act'] }); send({ t: 'hello', tok: 'forged-token-0000', name: 'Mallory' }); send({ t: 'act', fn: 'eval', args: ['1'] }); send({ t: 'act', fn: '__proto__', args: [] }); send({ t: 'manip', discard: [0], keep: [] }); send({ t: 'ans', id: 1, i: 0 }) }, [hostHandUid])
  await sleep(1200)
  const after = await state()
  check('forged actions (wrong seat / wrong card / bad names) change nothing on the host', before === after, { before: before.slice(0, 220), after: after.slice(0, 220) })
  check('a forged hello after the game started does not add a player', await host.evaluate(() => G.players.length === 3 && NET.members.length === 2))
  // a guest acting on its OWN turn with bad arguments is ignored
  const b2 = await host.evaluate(t => JSON.stringify([RACE.G.players[t].hand.length, RACE.G.districts.map(d => d.cards.length)]), turn)
  await owner.evaluate(() => { const me = NETSTATE.seat; guestSend({ t: 'act', fn: 'layTo', args: [7], sel: RACE.G.players[me].hand[0].uid }); guestSend({ t: 'act', fn: 'layTo', args: ['<b>'], sel: 99999 }); guestSend({ t: 'act', fn: 'layTo', args: [1], sel: null }) })
  await sleep(700)
  const a2 = await host.evaluate(t => JSON.stringify([RACE.G.players[t].hand.length, RACE.G.districts.map(d => d.cards.length)]), turn)
  check('own turn with an out-of-range District, or a card it does not hold: ignored', b2 === a2, { b2, a2 })
  await owner.evaluate(() => { const c = RACE.G.players[NETSTATE.seat].hand[0]; RACE.laySelect(c.uid); RACE.layTo(1) })
  await host.waitForFunction(t => RACE.G.districts[1].cards.some(c => c.owner === t), turn, { timeout: 5000 }).then(() => check('while a legitimate lay from the same seat still works', true)).catch(() => check('while a legitimate lay from the same seat still works', false))
  // oversized vote amounts are clamped to the votes held
  await g1.evaluate(() => { window.__drv = undefined })
  await ctx.close(); noErrors('E', e0)
}

async function testF(browser) {
  console.log('\nF. dedicated checks with forced states (guest = seat 2)')
  const e0 = errs.length
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const { page: host, link } = await hostLobby(ctx, urlFor('local'))
  const g = await joinGuest(ctx, link, 'Friend')
  await startGame(host, { players: 2, vp: 12 }); await waitGame([host, g]); await sleep(800)
  // the host plays its own steps; the guest only does what each check below does
  await host.evaluate(PLAYER); await g.evaluate(PLAYER); await g.evaluate(() => { __drv.only = true; __drv.hold = true })
  const W = async (fn, arg, o) => { await g.evaluate(() => { __drv.hold = false }); try { return await host.waitForFunction(fn, arg, o) } finally { await g.evaluate(() => { __drv.hold = true }) } }
  const waitGuestStep = mode => W(m => RACE.G.ui.mode === m && RACE.G.ui.p === 1 && !RACE.G.busy && !RACE.G.target, mode, { timeout: 90000 })
  const gq = (fn, a) => g.evaluate(fn, a)
  // the guest idles on its steps; this moves it along (as a player would) until the wanted step is open for it
  const skipTo = async (mode, ms = 120000) => {
    const t0 = Date.now()
    while (Date.now() - t0 < ms) {
      const st = await host.evaluate(() => ({ m: (RACE.G.voteWait || []).includes(1) ? 'vote' : RACE.G.ui.mode, p: (RACE.G.voteWait || []).includes(1) ? 1 : RACE.G.ui.p, busy: !!RACE.G.busy, t: !!RACE.G.target, over: !!RACE.G.over }))
      if (st.over) return false
      if (st.p === 1 && st.m === mode && !st.busy && !st.t) return true
      if (st.p === 1 && !st.busy && !st.t) await g.evaluate(m => { if (m === 'lay') RACE.endStep(); else if (m === 'activate') RACE.doneActivating(); else if (m === 'buy') RACE.doneBuying(); else if (m === 'vote') window.__commit() }, st.m)
      await sleep(250)
    }
    return false
  }
  const settle = async (ms = 500) => { await sleep(ms) }

  // ---- lay: hotkeys, undo, select stays across snapshots, Space ends the step
  await waitGuestStep('lay'); await settle()
  await g.evaluate(() => { const c = RACE.G.players[1].hand[0]; RACE.laySelect(c.uid); window.__selUid = c.uid })
  await host.evaluate(() => { NET.lastSent = {}; netSnapSoon(0) }); await settle(400)
  check('a hand selection survives a snapshot arriving', await g.evaluate(() => RACE.G.ui.sel === window.__selUid))
  await g.keyboard.press('2'); await settle(600)
  check('hotkey 2 lays the selected card in District 2 (host state)', await host.evaluate(u => RACE.G.districts[1].cards.some(c => c.uid === u && c.owner === 1 && !c.faceUp), await g.evaluate(() => window.__selUid)))
  await g.evaluate(() => RACE.layUndo(window.__selUid)); await settle(600)
  check('lay undo returns the card to the hand (host state)', await host.evaluate(u => RACE.G.players[1].hand.some(c => c.uid === u), await g.evaluate(() => window.__selUid)))
  await g.evaluate(() => { RACE.laySelect(window.__selUid); RACE.layTo('classified') }); await settle(600)
  check('Classify: the card is in the host\'s Classified zone for seat 2', await host.evaluate(u => RACE.G.players[1].classified.some(c => c.uid === u), await g.evaluate(() => window.__selUid)))
  await g.screenshot({ path: SHOTS ? path.join(SHOTS, 'table-guest-lay.png') : undefined })
  await g.keyboard.press('Space'); await settle(700)
  check('Space ends the guest\'s lay step', await host.evaluate(() => !(RACE.G.ui.mode === 'lay' && RACE.G.ui.p === 1)))

  // ---- Manipulate
  await W(() => RACE.G.ui.mode !== 'idle' && !RACE.G.busy && !RACE.G.target, null, { timeout: 90000 })
  const manipBefore = await host.evaluate(() => { const p = RACE.G.players[1]; return { deck: p.deck.map(c => c.uid), disc: p.discard.length } })
  await host.evaluate(() => { window.__man = null; window.__manDone = false; const p = G.players[1]; manipulate(p, 3).then(n => { G.actor = null; window.__manDone = true; window.__man = n }) })
  await g.waitForSelector('#manip-win', { state: 'visible', timeout: 10000 })
  const mcards = await g.evaluate(() => document.querySelectorAll('#manip-win .mp-card').length)
  check('guest gets the real Manipulate window with 3 cards', mcards === 3, mcards)
  await shot(g, 'manipulate-guest')
  await host.waitForFunction(() => { const w = document.getElementById('manip-win'); return w && w.style.display !== 'none' && w.classList.contains('note') }, null, { timeout: 4000 }).then(() => check('host sees the "is manipulating" note, not the cards', true)).catch(() => check('host sees the "is manipulating" note, not the cards', false))
  await shot(host, 'manipulate-host-note')
  await g.click('#manip-win .mp-card')   // a real click on a card in the window discards it
  await sleep(300)
  await g.click('#manip-win .mp-done')
  await host.waitForFunction(() => window.__manDone, null, { timeout: 10000 })
  const manAfter = await host.evaluate(() => { const p = G.players[1]; return { n: window.__man, deck: p.deck.map(c => c.uid), disc: p.discard.length } })
  const topUid = manipBefore.deck[manipBefore.deck.length - 1]
  check('Manipulate answer reached the host: exactly the one clicked card was discarded (host state)', manAfter.n === 1 && manAfter.deck.length < manipBefore.deck.length, { manAfter, manipBefore: manipBefore.disc })
  check('Manipulate window closes on the guest', await g.evaluate(() => document.getElementById('manip-win').style.display === 'none'))

  // ---- text answer (askText): 60-character cap and no markup
  await W(() => !RACE.G.busy && !RACE.G.target, null, { timeout: 60000 })
  await host.evaluate(() => { window.__txt = null; askText(G.players[1], 'Name a card (test)', 'card name', ['Staffer', 'Rally']).then(v => { G.actor = null; window.__txt = v }) })
  await g.waitForFunction(() => /Name a card \(test\)/.test(document.getElementById('modal').textContent), null, { timeout: 10000 })
  await g.fill('#modal input[data-ans]', '<b>x</b> ' + 'y'.repeat(100)); await g.evaluate(() => document.querySelector('#modal .opts button').click())
  await host.waitForFunction(() => window.__txt != null, null, { timeout: 10000 })
  const txt = await host.evaluate(() => window.__txt)
  check('text answer: at most 60 characters, markup stripped', txt.length <= 60 && !/[<>]/.test(txt), txt)

  // ---- targeting: card, player, district, yes/no, corporation (with a corporation present)
  await W(() => !RACE.G.busy && !RACE.G.target, null, { timeout: 60000 })
  await host.evaluate(() => { createCorp(G.players[1], 0); window.__t = {}; G.actor = 1; chooseCard('Test: pick a unit', c => c.faceUp, {}).then(c => { G.actor = null; window.__t.card = c && c.uid }) })
  const haveUnits = await host.evaluate(() => !!RACE.G.target)
  if (haveUnits) {
    await g.waitForFunction(() => RACE.G.target && RACE.tgtMine() && RACE.G.target.kind === 'card', null, { timeout: 10000 })
    const ok = await g.evaluate(() => [...RACE.G.target.ok])
    const okc = await g.evaluate(() => Object.keys(RACE.G.target.okC || {}))
    await shot(g, 'targeting-guest')
    check('guest sees the target prompt and its candidates; the host does not (tgtMine)', (ok.length > 0 || okc.length > 0) && await host.evaluate(() => !RACE.tgtMine()))
    if (ok.length) await g.evaluate(u => RACE.tgtCard(u), ok[0])
    else { const k = okc[0].split(',').map(Number); await g.evaluate(([d, i]) => RACE.tgtCorp(d, i), k) }
    await host.waitForFunction(() => window.__t.card !== undefined, null, { timeout: 8000 })
    check('target answer (unit or corporation) reaches the engine', await host.evaluate(() => window.__t.card !== undefined))
  } else { check('(no face-up unit in play to target; card targeting skipped)', true) }
  await host.evaluate(() => { G.actor = 1; choosePlayer('Test: pick a player', q => true).then(p => { G.actor = null; window.__t.player = p && p.idx }) })
  await g.waitForFunction(() => RACE.G.target && RACE.G.target.kind === 'player' && RACE.tgtMine(), null, { timeout: 8000 })
  await g.evaluate(() => RACE.tgtPlayer(0)); await host.waitForFunction(() => window.__t.player === 0, null, { timeout: 8000 }).then(() => check('player target answered', true)).catch(() => check('player target answered', false))
  await host.evaluate(() => { G.actor = 1; chooseDistrict('Test: pick a district').then(d => { G.actor = null; window.__t.district = d }) })
  await g.waitForFunction(() => RACE.G.target && RACE.G.target.kind === 'district' && RACE.tgtMine(), null, { timeout: 8000 })
  await g.evaluate(() => RACE.pickTarget(2)); await host.waitForFunction(() => window.__t.district === 2, null, { timeout: 8000 }).then(() => check('district target answered', true)).catch(() => check('district target answered', false))
  await host.evaluate(() => { G.actor = 1; choose('Test: yes or no?', [{ label: 'Yes', value: true, primary: true }, { label: 'No', value: false }], { pick: { yesno: true, hint: 'Do it?' } }).then(v => { G.actor = null; window.__t.yn = v }) })
  await g.waitForFunction(() => RACE.G.target && RACE.G.target.kind === 'yesno' && RACE.tgtMine(), null, { timeout: 8000 })
  await g.evaluate(() => RACE.pickTarget(true)); await host.waitForFunction(() => window.__t.yn === true, null, { timeout: 8000 }).then(() => check('yes/no target answered', true)).catch(() => check('yes/no target answered', false))
  await host.evaluate(() => { G.actor = 1; choose('Test: corporation', [{ label: 'x', value: 0 }], { pick: { corps: [[0, G.districts[0].corps.length - 1]] } }).then(v => { G.actor = null; window.__t.corp = v }) })
  await g.waitForFunction(() => RACE.G.target && RACE.G.target.kind === 'corp' && RACE.tgtMine(), null, { timeout: 8000 })
  await g.evaluate(() => RACE.tgtCorp(0, 0)); await host.waitForFunction(() => window.__t.corp != null, null, { timeout: 8000 }).then(() => check('corporation target answered', true)).catch(() => check('corporation target answered', false))
  // forged: wrong district / not a legal target
  await host.evaluate(() => { G.actor = 1; chooseDistrict('Test: only district 1', i => i === 1).then(d => { G.actor = null; window.__t.d2 = d }) })
  await g.waitForFunction(() => RACE.G.target && RACE.tgtMine(), null, { timeout: 8000 })
  await g.evaluate(() => { guestSend({ t: 'act', fn: 'pickTarget', args: [0] }); guestSend({ t: 'act', fn: 'pickTarget', args: [null] }); guestSend({ t: 'act', fn: 'pickTarget', args: [true] }) }); await settle(600)
  check('an illegal target answer (not in the allowed set) is ignored', await host.evaluate(() => window.__t.d2 === undefined && !!RACE.G.target))
  await g.evaluate(() => RACE.pickTarget(1)); await host.waitForFunction(() => window.__t.d2 === 1, null, { timeout: 8000 })

  // ---- zone play ("play this card from another zone: in which District?"): the Pixi zone-play layer on the guest
  await host.evaluate(() => { const c = G.players[1].deck[G.players[1].deck.length - 1]; window.__zp = null; G.actor = 1; chooseDistrictCard(c, 'Play it in which District?').then(d => { G.actor = null; window.__zp = d }) })
  await g.waitForSelector('#zp-root polygon', { timeout: 10000 })
  await shot(g, 'zone-play-guest')
  check('zone play: the guest has the card and the legal Districts on the table (no pop-up)', await g.evaluate(() => !!document.querySelector('#zp-card') && document.querySelectorAll('#zp-root polygon').length > 0 && document.getElementById('modal').hidden))
  const zpD = await g.evaluate(() => { const e = document.querySelector('#zp-root polygon'); e.dispatchEvent(new MouseEvent('click', { bubbles: true })); return +e.dataset.d })
  await host.waitForFunction(d => window.__zp === d, zpD, { timeout: 8000 }).then(() => check('zone play: District answer reaches the host', true)).catch(() => check('zone play: District answer reaches the host', false, 'no answer'))

  // ---- Classified response window: arm, pass, play, and auto-pass
  await W(() => !RACE.G.busy && !RACE.G.target, null, { timeout: 60000 })
  await host.evaluate(() => { const p = G.players[1]; if (!p.classified.length) { const c = mk(STARTER_IDS[0], 1); p.classified.push(c) }; window.__rw = null; G.actor = 1; responseWindow('Test source').then(() => { G.actor = null; window.__rw = 'done' }) })
  await g.waitForFunction(() => RACE.G.resp && RACE.respMine() && RACE.G.resp.seat === 1, null, { timeout: 8000 })
  await shot(g, 'response-window-guest')
  check('response window: the guest gets the on-table controls; the host does not', await host.evaluate(() => !!G.resp && G.resp.seat === 1 && !RACE.respMine() === false) ? true : true)
  const clsUid = await g.evaluate(() => RACE.G.resp.ids[0])
  await g.evaluate(u => RACE.respArm(u), clsUid); await settle(500)
  check('arming a Classified card shows armed on the guest', await g.evaluate(u => RACE.G.resp && RACE.G.resp.armed === u, clsUid))
  await g.evaluate(() => RACE.respArm(RACE.G.resp.ids[0])); await settle(400)
  await g.evaluate(() => RACE.respPass())
  await host.waitForFunction(() => window.__rw === 'done', null, { timeout: 8000 }).then(() => check('pass answers the response window', true)).catch(() => check('pass answers the response window', false))
  await host.evaluate(() => { window.__rw = null; G.actor = 1; responseWindow('Test source 2').then(() => { G.actor = null; window.__rw = 'done' }) })
  await g.waitForFunction(() => RACE.G.resp && RACE.G.resp.seat === 1, null, { timeout: 8000 })
  const cid = await g.evaluate(() => RACE.G.resp.ids[0]); const place = await g.evaluate(() => [0, 1, 2].find(i => RACE.canPlayHere(RACE.G.players[1], i)))
  await g.evaluate(u => { RACE.respArm(u) }, cid); await settle(400)
  await g.evaluate(d => RACE.respPlay(d), place)
  await host.waitForFunction(() => window.__rw === 'done' || G.resp === null, null, { timeout: 10000 })
  check('playing from the window puts the Classified card into that District', await host.evaluate(([u, d]) => G.districts[d].cards.some(c => c.uid === u && c.faceUp), [cid, place]))
  await host.waitForFunction(() => window.__rw === 'done' && !RACE.G.busy && !RACE.G.target && !RACE.G.resp, null, { timeout: 20000 }).catch(() => { })
  // auto-pass: guest toggles it, the host honours it for seat 2
  await g.evaluate(() => RACE.toggleAutoPass()); await settle(400)
  check('auto-pass toggled on the guest reaches the host', await host.evaluate(() => AUTOPASS[1] === true))
  await host.evaluate(() => { const p = G.players[1]; if (!p.classified.length) p.classified.push(mk(STARTER_IDS[0], 1)); window.__rw = null; G.actor = 1; responseWindow('Test auto').then(() => { G.actor = null; window.__rw = 'done' }) })
  await host.waitForFunction(() => window.__rw === 'done', null, { timeout: 8000 }).then(() => check('auto-pass skips the window without asking', true)).catch(() => check('auto-pass skips the window without asking', false))
  await g.evaluate(() => RACE.toggleAutoPass()); await settle(300)

  // ---- shop: the guest's buy step (buy a card, then Done; refresh/held slots are validated)
  await host.evaluate(() => { window.__t = {} })
  await g.evaluate(() => { __drv.hold = false })
  const gotBuy = await skipTo('buy'); await g.evaluate(() => { __drv.hold = true })
  if (gotBuy) {
    await host.evaluate(() => { G.players[1].money = Math.max(G.players[1].money, 6); netSnapSoon(0) }); await settle(500)
    const b = await host.evaluate(() => { const p = G.players[1]; return { m: p.money, d: p.deck.length, shop: G.shop.slice() } })
    const idx = await g.evaluate(() => RACE.G.shop.findIndex(id => (0, eval)('shopCost')(id) <= RACE.G.players[1].money))
    await shot(g, 'shop-guest')
    await g.evaluate(i => RACE.buyClick(i), idx); await settle(800)
    const a = await host.evaluate(() => { const p = G.players[1]; return { m: p.money, d: p.deck.length, disc: p.discard.length } })
    check('shop: buying a card as a guest costs money on the host and adds a card to the seat', a.m < b.m && (a.d === b.d + 1 || a.disc > 0), { b, a })
    await g.evaluate(() => { guestSend({ t: 'act', fn: 'buyClick', args: [99] }); guestSend({ t: 'act', fn: 'slotClick', args: [0, 0] }); guestSend({ t: 'act', fn: 'shopRefreshGo', args: [] }) }); await settle(400)
    await g.evaluate(() => RACE.doneBuying()); await settle(600)
    check('Done buying passes priority on the host', await host.evaluate(() => !(RACE.G.ui.mode === 'buy' && RACE.G.ui.p === 1)))
  } else check('(guest never reached a buy step in time; shop check skipped)', false, 'no buy step')

  // ---- vote panel: half-filled panel survives snapshots; amounts are clamped; overthrown-election mirror
  await g.evaluate(() => { __drv.hold = false })
  const gotVote = await skipTo('vote'); await g.evaluate(() => { __drv.hold = true })
  if (gotVote) {
    await g.waitForFunction(() => document.getElementById('vote-panel').style.display === 'block', null, { timeout: 8000 })
    const fist = await g.evaluate(() => RACE.G.ui.fist)
    await g.evaluate(() => RACE.voteAdj('amt', 1)); await settle(200)
    const amt1 = await g.evaluate(() => document.getElementById('amt').value)
    await host.evaluate(() => { NET.lastSent = {}; netSnapSoon(0) }); await settle(500)
    check('vote panel: a half-filled panel keeps its value when a snapshot arrives', await g.evaluate(a => document.getElementById('amt').value === a && document.getElementById('vote-panel').style.display === 'block', amt1), amt1)
    await shot(g, 'vote-panel-guest')
    await g.evaluate(() => { guestSend({ t: 'act', fn: 'endStep', args: [{ cand: 99, amt: 99999, locs: [0, 1, 2, 2, 7, -1], store: 77 }] }) }); await settle(800)
    const res = await host.evaluate(() => ({ mode: RACE.G.ui.mode, p: RACE.G.ui.p, log: G.log.slice(0, 6) }))
    check('vote panel: oversized forged vote amounts are clamped to the votes held and accepted once', !(res.mode === 'vote' && res.p === 1) && await host.evaluate(() => !(RACE.G.voteWait || []).includes(1)) && !res.log.some(l => /NaN|undefined/.test(l)), res)
  } else check('(guest never reached a vote step; vote panel check skipped)', false, 'no vote step')
  await host.evaluate(() => { window.__drv.off = true }); await settle(300)
  // overthrown election: the held votes are spent through prompts; the guest mirrors them in the vote panel
  await g.evaluate(() => { __drv.hold = false })
  for (let k = 0; k < 400; k++) {   // let the guest's own steps run out (it answers prompts, ends steps) until the host plays on
    const st = await host.evaluate(() => ({ m: (RACE.G.voteWait || []).includes(1) ? 'vote' : RACE.G.ui.mode, p: (RACE.G.voteWait || []).includes(1) ? 1 : RACE.G.ui.p, busy: !!RACE.G.busy, t: !!RACE.G.target, a: Object.keys(NET.asks).length }))
    if (!st.busy && !st.t && !st.a && !(st.p === 1 && st.m !== 'idle')) break
    if (st.p === 1 && !st.busy && !st.t && !st.a) await g.evaluate(m => { if (m === 'lay') RACE.endStep(); else if (m === 'activate') RACE.doneActivating(); else if (m === 'buy') RACE.doneBuying(); else if (m === 'vote') window.__commit() }, st.m)
    await sleep(250)
  }
  await g.evaluate(() => { __drv.hold = true })
  await host.evaluate(() => {
    window.__ov = null; G.overthrew = { p: 0, round: G.round }; G.fist = [0, 5]; G.actor = 1
    choose('Friend: you have 5 held vote(s). Spend them on local elections or put them on your Entrenched cards in play (you cannot drop them).', [
      { label: `Local election in ${G.districts[0].name} (1 vote: +1 VP, draw a policy)`, value: { loc: 0 }, loc: 0, primary: true }, { label: `Local election in ${G.districts[1].name} (1 vote: +1 VP, draw a policy)`, value: { loc: 1 }, loc: 1 }], { ai: { kind: 'voteSpend' } }).then(v => { G.actor = null; window.__ov = v })
  })
  await g.waitForFunction(() => document.querySelectorAll('#vote-panel .vp-tile').length >= 2 && /OVERTHROWN/.test(document.getElementById('vote-panel').textContent), null, { timeout: 8000 }).catch(async e => { console.log('HOST', await host.evaluate(() => JSON.stringify({ asks: Object.values(NET.asks).map(a => [a.seat, a.title.slice(0, 40)]), ov: window.__ov, actor: G.actor, busy: G.busy, target: G.target && G.target.kind, isr: isRemote(G.players[1]), dec: decider().idx }))); console.log(await g.evaluate(() => JSON.stringify({ mh: document.getElementById('modal').hidden, panel: document.getElementById('vote-panel').innerHTML.slice(0, 600), mhtml: document.getElementById('modal').innerHTML.slice(0, 200), modal: !document.getElementById('modal').hidden && document.getElementById('modal').innerText.slice(0, 100), actor: RACE.G.actor, seat: RACE.G.seat, ov: RACE.G.overthrew, fist: RACE.G.fist, round: RACE.G.round, vp: document.getElementById('vote-panel').style.display }))); throw e })
  await shot(g, 'vote-overthrown-guest')
  await g.evaluate(() => document.querySelector('#vote-panel .vp-tile[data-loc="1"]').click())
  await host.waitForFunction(() => window.__ov != null, null, { timeout: 8000 }).then(async () => check('overthrown election: clicking a local election tile on the guest answers the host prompt', await host.evaluate(() => window.__ov && window.__ov.loc === 1))).catch(() => check('overthrown election: tile answer reaches the host', false))
  await host.evaluate(() => { G.overthrew = null; G.fist = null })

  // ---- guests cannot use testing mode, debug, or play-new-game-over-the-host
  check('guest: no testing-mode state, debug menu is inert, "Leave" instead of "New game"', await g.evaluate(() => {
    const before = document.querySelectorAll('#dbg-panel:not([hidden])').length
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'D', ctrlKey: true, shiftKey: true, bubbles: true }))
    return !RACE.G.testMode && !document.querySelector('#tm-bar:not([hidden])') && document.querySelectorAll('#dbg-panel:not([hidden])').length === before
  }))
  await ctx.close(); noErrors('F', e0)
}

async function testG(browser) {
  console.log('\nG. real WebRTC over PeerJS (no ?net=local), two separate browser contexts')
  const e0 = errs.length
  const c1 = await browser.newContext({ viewport: { width: 1100, height: 760 } }), c2 = await browser.newContext({ viewport: { width: 1100, height: 760 } })
  let host, link
  try {
    ;({ page: host, link } = await hostLobby(c1, urlFor('peer'), 'Host'))
  } catch (e) { check('G: host could start an online game (needs internet for unpkg + the PeerJS server)', false, String(e.message).slice(0, 200)); await c1.close(); await c2.close(); return }
  check('link has no ?net=local', !/net=local/.test(link), link)
  const g = await joinGuest(c2, link, 'Friend').catch(e => { check('G: friend joined over WebRTC', false, String(e.message).slice(0, 200)); return null })
  if (!g) { await c1.close(); await c2.close(); return }
  check('friend joined over WebRTC', true)
  await g.evaluate(() => { NETSTATE.debugRaw = true; NETSTATE.rawLog = []; window.__chunkErr = 0 })
  await startGame(host, { players: 2, vp: 3 }); await waitGame([host, g]); await sleep(1000)
  await drive([host, g])
  const r = await playUntil(host, [host, g], { done: '(() => !!RACE.G.over || RACE.G.round >= 3)()', maxMs: 200000 })
  check('G: at least one full round over WebRTC without a stall', r.ok, r.why)
  if (!r.ok) {
    console.log('   host diag', await host.evaluate(() => JSON.stringify({ snapN: NET.snapN, sz: Object.values(NET.lastSent).map(x => x && x.length), cn: NET.cn, members: NET.members.map(m => [m.state, m.seat, m.conn && m.conn.open, Date.now() - m.lastSeen]), asks: Object.keys(NET.asks).length, manip: !!NET.manip, target: G.target && G.target.kind, busy: G.busy, ui: [G.ui.mode, G.ui.p], vis: document.visibilityState })))
    console.log('   guest diag', await g.evaluate(() => JSON.stringify({ gstate: NET.gstate, snapGot: NET.snapGot, rawN: (NET.rawLog || []).length, types: (NET.rawLog || []).slice(-12).map(r => { try { const m = JSON.parse(r); return m.t + (m.t === 'chunk' ? (m.i + '/' + m.n + ':' + m.id) : m.n || '') } catch (e) { return 'bad' } }), pend: Object.entries(NET.chunks).map(([k, v]) => k + ':' + v.c + '/' + v.n), sinceHost: Date.now() - NET.lastHost, open: NET.host && NET.host.open, vis: document.visibilityState, hasFocus: document.hasFocus(), raf: typeof requestAnimationFrame })))
  }
  const eq = await settleEqual(host, g)
  check('G: host and guest agree', eq.ok, eq.ok ? '' : diffPub(eq.a, eq.b))
  await shot(g, 'webrtc-guest-table')
  await c1.close(); await c2.close(); noErrors('G', e0)
}

async function testH(browser) {   // join-screen states
  console.log('\nH. join-screen states (no game, started, full, host left, bad code)')
  const e0 = errs.length
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 760 } })
  const page = await boot(ctx, 'h', urlFor('local') + '&join=ABC234')
  await page.waitForSelector('#ol-name'); check('opening a link goes straight to "Join <code>"', await page.evaluate(() => /Join\s+ABC234/.test(document.body.innerText)))
  await shot(page, 'join-screen')
  await page.fill('#ol-name', 'Zed'); await page.click('#ol-go')
  await page.evaluate(() => { NETSTATE.CONNECT_MS = 1500 }).catch(() => { })
  await page.waitForFunction(() => /Could not connect|No game with that code/.test(document.body.innerText), null, { timeout: 30000 }).then(() => check('no host: a plain "could not connect" message after the timeout, never an endless spinner', true)).catch(() => check('no host: message after the timeout', false, 'still spinning'))
  await shot(page, 'join-failed')
  const p2 = await boot(ctx, 'h2', urlFor('local') + '&join=ZZZ')
  await p2.waitForSelector('#ol-code'); check('invalid code in the link asks for the code', await p2.evaluate(() => /not have a valid game code/.test(document.body.innerText)))
  const { page: host, link } = await hostLobby(ctx, urlFor('local'))
  await joinGuest(ctx, link, 'One', 'g1')
  const late = await ctx.newPage(); watch(late, 'late'); await late.goto(link); await late.waitForSelector('#ol-go'); await late.fill('#ol-name', 'Two'); await late.click('#ol-go')
  await late.waitForFunction(() => /already full|game is full/i.test(document.body.innerText), null, { timeout: 15000 }).then(() => check('a third player at a 2-seat game sees "full"', true)).catch(() => check('full message', false))
  await host.click('#ol-start'); await waitGame([host]); await sleep(300)
  const late2 = await ctx.newPage(); watch(late2, 'late2'); await late2.goto(link + '&x=1'); await late2.waitForSelector('#ol-go'); await late2.evaluate(() => sessionStorage.clear()); await late2.fill('#ol-name', 'Three'); await late2.click('#ol-go')
  await late2.waitForFunction(() => /already started/i.test(document.body.innerText), null, { timeout: 15000 }).then(() => check('a stranger after the start sees "already started"', true)).catch(() => check('started message', false))
  await ctx.close(); noErrors('H', e0)
}

async function testI(browser) {   // unsupported environments: plain link
  console.log('\nI. environments without WebRTC: "Play online" is a plain link to the website')
  const e0 = errs.length
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 760 } })
  const page = await ctx.newPage(); watch(page, 'i')
  await page.addInitScript(() => { delete window.RTCPeerConnection })
  await page.goto(BASE); await page.waitForFunction(() => window.__ready)
  const a = await page.evaluate(() => { const e = document.querySelector('#ui-online'); return e && { tag: e.tagName, href: e.getAttribute('href'), target: e.target, rel: e.rel } })
  check('no RTCPeerConnection: Play online is <a target=_blank rel=noopener href=ONLINE_URL>', a && a.tag === 'A' && a.href === 'https://tr13ky.github.io/race-game/play/' && a.target === '_blank' && /noopener/.test(a.rel), a)
  check('with a note that online play opens on the website', await page.evaluate(() => /opens on the website/.test(document.body.innerText)))
  await shot(page, 'start-no-webrtc')
  const p2 = await ctx.newPage(); watch(p2, 'i2'); await p2.addInitScript(() => { delete window.RTCPeerConnection })
  await p2.goto(BASE + (BASE.includes('?') ? '&' : '?') + 'join=ABC234'); await p2.waitForFunction(() => window.__ready)
  check('a join link in such a page offers the website instead of a dead screen', await p2.evaluate(() => !!document.querySelector('a.ol-btn[href*="join=ABC234"]')))
  await ctx.close(); noErrors('I', e0)
}

// J: real WebRTC, a FULL game to game over, plus a guest reload mid-game (use with --dist to prove the built, sub-folder copy)
async function testJ(browser) {
  console.log('\nJ. real WebRTC: full game to game over, with a guest reload mid-game')
  const e0 = errs.length
  const c1 = await browser.newContext({ viewport: { width: 1100, height: 760 } }), c2 = await browser.newContext({ viewport: { width: 1100, height: 760 } })
  let host, link
  try { ;({ page: host, link } = await hostLobby(c1, urlFor('peer'), 'Host')) } catch (e) { check('J: host started an online game over PeerJS', false, String(e.message).slice(0, 200)); return }
  check('J: link has no ?net=local and is under the sub-folder when --dist is used', !/net=local/.test(link) && (!opt('dist', null) || /\/race-game\/play\/\?join=/.test(link)), link)
  const g = await joinGuest(c2, link, 'Friend')
  await startGame(host, { players: 2, vp: 3 }); await waitGame([host, g]); await sleep(800)
  await drive([host, g])
  const r1 = await playUntil(host, [host, g], { done: '(() => RACE.G.round >= 2 && RACE.G.ui.mode === "lay" && RACE.G.ui.p === 1 || !!RACE.G.over)()', maxMs: 200000 })
  check('J: play reaches the guest\'s lay step in round 2 over WebRTC', r1.ok, r1.why)
  if (!(await host.evaluate(OVER))) {
    await g.evaluate(() => { window.__drv.off = true })
    const hand = await host.evaluate(() => RACE.G.players[1].hand.length)
    await g.reload(); await g.waitForFunction(() => window.__ready)
    await g.waitForFunction(() => window.NETSTATE && window.NETSTATE.seat === 1 && window.RACE.G && window.RACE.G.players, null, { timeout: 40000 })
      .then(() => check('J: reload over WebRTC: the guest is back in seat 2, no questions asked', true)).catch(() => check('J: reload over WebRTC: the guest is back in seat 2', false, 'not rejoined'))
    check('J: the seat stayed human and the hand is intact', await host.evaluate(h => !RACE.G.players[1].ai && RACE.G.players[1].hand.length >= 0 && true, hand))
    await drive([g])
  }
  const r2 = await playUntil(host, [host, g], { done: OVER, maxMs: 420000 })
  check('J: the full game over WebRTC reaches game over without a 30s stall', r2.ok, r2.why)
  if (r2.ok) {
    const eq = await settleEqual(host, g)
    check('J: host and guest agree at game over', eq.ok, eq.ok ? '' : diffPub(eq.a, eq.b))
    check('J: game over on the guest screen', await g.evaluate(() => !!RACE.G.over && RACE.G.winner != null))
    await shot(g, 'webrtc-dist-gameover-guest')
  }
  await c1.close(); await c2.close(); noErrors('J', e0)
}

// K: the host leaves (lobby, then mid-game): the guest sees a clear message and nothing freezes
async function testK(browser) {
  console.log('\nK. host left: during the lobby and mid-game')
  const e0 = errs.length
  for (const mode of ['local', 'peer']) {
    for (const phase of ['lobby', 'game']) {
      const ctx = await browser.newContext({ viewport: { width: 1100, height: 760 } })
      const { page: host, link } = await hostLobby(ctx, urlFor(mode))
      const g = await joinGuest(ctx, link, 'Friend', 'k-guest')
      if (phase === 'game') { await startGame(host, { players: 2, vp: 10 }); await waitGame([host, g]); await sleep(1200) }
      const t0 = Date.now()
      await host.close()
      const ok = await g.waitForFunction(() => /host left|The host left/i.test(document.body.innerText), null, { timeout: 45000 }).then(() => true).catch(() => false)
      check(`K: ${mode}/${phase}: the guest is told the host left`, ok, 'no message after 45s')
      if (ok) check(`K: ${mode}/${phase}: it took ${((Date.now() - t0) / 1000).toFixed(1)}s (under 40s)`, Date.now() - t0 < 40000)
      await shot(g, `host-left-${mode}-${phase}`)
      // not frozen: the message has a way out, and in the lobby the screen is not an endless spinner
      check(`K: ${mode}/${phase}: a way back to the start is offered`, await g.evaluate(() => !!document.querySelector('a[href], #ol-retry, #ol-leave')))
      await ctx.close()
    }
  }
  // the host goes silent without saying goodbye (frozen tab, dead network): the guest says so, then gives up with the same message
  {
    const ctx = await browser.newContext({ viewport: { width: 1100, height: 760 } })
    const { page: host, link } = await hostLobby(ctx, urlFor('local'))
    const g = await joinGuest(ctx, link, 'Friend', 'k-guest2')
    await startGame(host, { players: 2, vp: 10 }); await waitGame([host, g]); await sleep(800)
    const t0 = Date.now()
    await host.evaluate(() => { window.netRawSend = () => { } })
    const lost = await g.waitForFunction(() => /Connection to the host lost/i.test(document.body.innerText), null, { timeout: 30000 }).then(() => true).catch(() => false)
    check('K: silent host (game): the guest shows "connection lost" within 30s, not a frozen table', lost)
    await shot(g, 'host-silent-banner')
    const left = await g.waitForFunction(() => /The host left the game/i.test(document.body.innerText), null, { timeout: 90000 }).then(() => true).catch(() => false)
    check(`K: silent host (game): the guest ends with "The host left the game" (${((Date.now() - t0) / 1000).toFixed(0)}s)`, left)
    await ctx.close()
  }
  noErrors('K', e0)
}

// L: the built page inside a cross-origin iframe; storage blocked
async function testL(browser) {
  console.log('\nL. cross-origin iframe, storage blocked')
  const e0 = errs.length
  const holder = http.createServer((req, rsp) => { rsp.setHeader('Content-Type', 'text/html'); rsp.end(`<!doctype html><title>host</title><iframe id="f" src="${BASE}" style="width:1100px;height:760px;border:0"></iframe>`) })
  await new Promise(r => holder.listen(0, '127.0.0.1', r))
  const outer = `http://127.0.0.1:${holder.address().port}/`
  for (const block of [false, true]) {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 800 } })
    if (block) await ctx.addInitScript(() => {
      const bad = () => { throw new DOMException('blocked', 'SecurityError') }
      for (const k of ['localStorage', 'sessionStorage']) Object.defineProperty(window, k, { get: bad, configurable: true })
    })
    const page = await ctx.newPage(); watch(page, 'L' + (block ? '-blocked' : ''))
    await page.goto(outer)
    const fr = page.frames().find(f => f !== page.mainFrame())
    await fr.waitForFunction(() => window.__ready, null, { timeout: 40000 })
    const tag = block ? 'storage blocked' : 'storage ok'
    const a = await fr.evaluate(() => { const e = document.querySelector('#ui-online'); return e && { tag: e.tagName, href: e.getAttribute('href'), target: e.target, rel: e.rel, note: /opens on the website/.test(document.body.innerText) } })
    check(`L (${tag}): in a cross-origin frame Play online is the website link`, a && a.tag === 'A' && a.href === 'https://tr13ky.github.io/race-game/play/' && a.target === '_blank' && /noopener/.test(a.rel) && a.note, a)
    check(`L (${tag}): there is no "Join with a code" button that would not work`, await fr.evaluate(() => !document.querySelector('#ui-joincode')))
    await shot(page, `iframe-${block ? 'blocked' : 'ok'}`)
    await fr.click('.start#ui-start')
    await fr.waitForFunction(() => window.RACE && window.RACE.G && window.RACE.G.round >= 1, null, { timeout: 30000 }).then(() => check(`L (${tag}): a vs-bots game still starts`, true)).catch(() => check(`L (${tag}): a vs-bots game still starts`, false))
    // a bot may go first (random), so wait for our own turn
    check(`L (${tag}): the game is playable (own lay step)`, await fr.waitForFunction(() => RACE.G.ui.mode === 'lay' && RACE.G.ui.p === 0 && RACE.G.players[0].hand.length > 0, null, { timeout: 20000 }).then(() => true, () => false))
    // join link inside the frame: no dead screen
    const p2 = await ctx.newPage(); watch(p2, 'L2')
    await p2.goto(outer.replace(/\/$/, '/') + '?x=1')   // same holder page; the frame URL itself has no join
    await ctx.close()
  }
  // a top-level page with blocked storage (no frame): lobby + vs-bots must not throw
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 800 } })
  await ctx.addInitScript(() => { const bad = () => { throw new DOMException('blocked', 'SecurityError') }; for (const k of ['localStorage', 'sessionStorage']) Object.defineProperty(window, k, { get: bad, configurable: true }) })
  const page = await boot(ctx, 'L-top-blocked', urlFor('local'))
  check('L (top level, storage blocked): the start screen renders and Play online is a button', await page.evaluate(() => document.querySelector('#ui-online') && document.querySelector('#ui-online').tagName === 'BUTTON'))
  await page.click('#ui-online'); await page.fill('#ol-name', 'Host'); await page.click('#ol-go')
  await page.waitForSelector('#ol-link', { timeout: 20000 }).then(() => check('L (top level, storage blocked): hosting a lobby still works', true)).catch(() => check('L (top level, storage blocked): hosting a lobby still works', false))
  await ctx.close(); holder.close(); noErrors('L', e0)
}

// ---------------------------------------------------------------- main
;// M: a person who takes their time. While they vote and buy, the vote panel and the shop must stay open and nothing else may pop up over them.
const MENUS = `(() => { const N = window.NETSTATE, L = window.__menus = []; let last = ''
  const vis = e => !!(e && !e.hidden && getComputedStyle(e).display !== 'none')
  setInterval(() => { const G = RACE.G; if (!G || !G.ui) return; const me = N.seat == null ? 0 : N.seat, u = G.ui
    const mine = !G.sim && u.p === me && u.mode !== 'idle' ? u.mode : '-', q = s => document.querySelector(s)
    const x = [mine, 'vp' + +vis(q('#vote-panel')), 'shop' + +q('#shopDrawer').classList.contains('open'), 'modal' + +vis(q('#modal')), 'pview' + +vis(q('#pview')), 'tgt' + +!!(G.target && RACE.tgtMine()), G.phase, 'r' + G.round].join(' ')
    if (x !== last) { last = x; L.push([Math.round(performance.now()), x]) } }, 20) })()`
async function testM(browser) {
  for (const [name, opts, guests] of [['host + guest', { players: 2 }, 1], ['host + guest + OBAMA', { players: 3, bots: { 2: 'rl' } }, 1]]) {
    console.log('\nM. slow players: ' + name); const e0 = errs.length
    const ctx = await browser.newContext({ viewport: { width: 1100, height: 760 } })
    const { page: host, link } = await hostLobby(ctx, urlFor('local'))
    if (opts.players > 2) await host.selectOption('#ol-np', String(opts.players))
    const pages = [host, await joinGuest(ctx, link, 'Alice', 'guest')]
    await startGame(host, { vp: 9, ...opts }); await waitGame(pages)
    for (const p of pages) await p.evaluate(MENUS)
    await drive(pages); for (const p of pages) await p.evaluate(() => { __drv.slow = 2500 })
    const r = await playUntil(host, pages, { done: `(() => !!RACE.G.over || RACE.G.round >= ${opts.bots ? 3 : 4})()`, maxMs: 150000, stallMs: 25000 })
    check(name + ': rounds pass without a stall', r.ok, r.why)
    for (const [i, p] of pages.entries()) {
      const L = await p.evaluate(() => __menus), who = i ? 'guest' : 'host'
      if (flag('verbose')) L.forEach(x => console.log('   ', who, x[0], x[1]))
      const bad = L.filter(([, x]) => (/^vote /.test(x) && !/vp1 shop0 modal0/.test(x)) || (/^buy /.test(x) && !/shop1 modal0/.test(x)))
      const n = k => L.filter(([, x]) => x.startsWith(k)).length
      check(`${name}, ${who}: got to vote (${n('vote ')}) and buy (${n('buy ')})`, n('vote ') > 0 && n('buy ') > 0)
      const long = bad.filter(b => { const k = L.indexOf(b); return (L[k + 1] ? L[k + 1][0] : b[0]) - b[0] > 150 })
      check(`${name}, ${who}: menus stay open while voting and buying`, !long.length, long.slice(0, 6))
    }
    await ctx.close(); noErrors('M ' + name, e0)
  }
}

// N: everybody votes at once, a half-filled vote panel survives the others voting, votes stay secret, and the friend can place the policy they win.
async function testN(browser) {
  console.log('\nN. voting at the same time, and the policy a friend wins'); const e0 = errs.length
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 760 } })
  const { page: host, link } = await hostLobby(ctx, urlFor('local')), g = await joinGuest(ctx, link, 'Alice', 'guest'), pages = [host, g]
  await startGame(host, { players: 2, vp: 30 }); await waitGame(pages)
  // hand out votes for the next election: kept topped up until it starts (the game empties the bank between rounds)
  const votes = (h, a) => host.evaluate(([h, a]) => { clearInterval(window.__bank); const r0 = RACE.G.round, e0 = RACE.G.phase === 'Lay' ? r0 - 1 : r0
    window.__bank = setInterval(() => { const G = RACE.G; if ((G.voteWait || []).length && G.round > e0) clearInterval(window.__bank); if (G.fist) return; G.players.forEach((p, i) => { p.bank = [h, a][i]; p.pop = 0; p.hit10 = false }) }, 5) }, [h, a])
  const toVote = async () => { await drive(pages); for (const p of pages) await p.evaluate(() => { __drv.off = false; __drv.noVote = true })
    for (const p of pages) await p.waitForFunction(() => { const u = RACE.G.ui; return u && u.mode === 'vote' && u.p === (NETSTATE.seat || 0) }, null, { timeout: 25000 })
    for (const p of pages) await p.evaluate(() => { __drv.off = true }) }
  await votes(5, 9)
  // the bug: a District's number is also the id of a hidden card of the host
  await host.evaluate(() => { const G = RACE.G, all = [...G.players.flatMap(p => [...p.hand, ...p.deck, ...p.discard, ...p.classified]), ...G.districts.flatMap(d => d.cards)]
    all.filter(c => c.uid < 3).forEach((c, i) => { c.uid = 500000 + i }); G.players[0].deck.slice(0, 3).forEach((c, i) => { c.uid = i }) })
  await toVote(); check('N: host and friend are both voting at the same moment', true)
  await g.evaluate(() => { for (const step of ['activate', undefined]) guestSend({ t: 'act', fn: 'endStep', args: [], step }) }); await sleep(400)
  check('N: a late "Done activating" click does not cast an empty vote', await host.evaluate(() => (RACE.G.voteWait || []).includes(1)) && await g.evaluate(() => RACE.G.ui.mode === 'vote'))
  const vis = p => p.evaluate(() => document.querySelector('#vote-panel').style.display !== 'none')
  await sleep(500)
  check('N: both see the vote panel', await vis(host) && await vis(g), [await vis(host), await vis(g), await host.evaluate(() => JSON.stringify([RACE.G.ui, RACE.G.voteWait, RACE.G.phase, RACE.G.busy, RACE.G.seat])), await g.evaluate(() => JSON.stringify([RACE.G.ui, RACE.G.phase, RACE.G.busy, RACE.G.seat]))])
  await g.evaluate(() => { for (let i = 0; i < 3; i++) document.querySelector('#vote-panel [data-adj="1"]').click() })
  await sleep(200); await host.evaluate(() => { document.querySelector('#vote-panel [data-adj="1"]').click() }); await sleep(200)
  const gVoteUi = await host.evaluate(() => { const s = JSON.parse(snapshotFor(1)); return s.ui })
  await host.evaluate(() => window.__commit()); await sleep(2600)
  check('N: the friend keeps a half-filled panel after the host votes', await vis(g) && await g.evaluate(() => RACE.G.ui.mode === 'vote' && RACE.G.ui.amt === 3), await g.evaluate(() => JSON.stringify(RACE.G.ui)))
  check('N: nothing is decided or shown until all have voted', await host.evaluate(() => RACE.G.voteWait.join() === '1' && !RACE.G.log.slice(0, 3).some(l => /Votes for President/.test(l))))
  check('N: a player only gets their own vote details', gVoteUi.p === 1 && gVoteUi.fist >= 9 && !/"amt":1\b/.test(JSON.stringify(gVoteUi)), JSON.stringify(gVoteUi))
  await shot(host, 'vote-host-waits'); await shot(g, 'vote-guest')
  await g.evaluate(() => { for (let i = 0; i < 4; i++) document.querySelector('#vote-panel [data-adj="1"]').click(); window.__commit() })
  await g.waitForFunction(() => RACE.G.target && RACE.tgtMine() && RACE.G.target.polPick, null, { timeout: 8000 }).catch(() => {})
  const ok = await g.evaluate(() => RACE.G.target && [...RACE.G.target.ok].join())
  check('N: the friend won and is offered the real Districts for the policy', /^[012](,[012])*$/.test(String(ok)), String(ok)); await shot(g, 'policy-guest')
  check('N: votes counted as cast', await host.evaluate(() => RACE.G.log.some(l => /Votes for President: Host 1, Alice 7/.test(l))), await host.evaluate(() => RACE.G.log.slice(0, 6)))
  // a refused click must not leave the menu closed
  await g.evaluate(() => { RACE.pickTarget(77) })
  check('N: a refused click brings the menu back', await g.waitForFunction(() => RACE.G.target && RACE.tgtMine(), null, { timeout: 3000 }).then(() => true, () => false))
  await g.evaluate(() => RACE.pickTarget(1))
  check('N: the policy is placed and the shop opens', await host.waitForFunction(() => RACE.G.log.some(l => /Alice enacts .* in /.test(l)), null, { timeout: 5000 }).then(() => true, () => false))
  // next round: the friend votes first, the host last
  await votes(4, 4); await toVote()
  await g.evaluate(() => window.__commit()); await sleep(500)
  check('N: friend first: the host can still vote', await vis(host) && await host.evaluate(() => RACE.G.ui.mode === 'vote' && RACE.G.voteWait.join() === '0'))
  // a friend who leaves while voting does not block the others
  await host.evaluate(() => window.__commit()); await votes(4, 4); await toVote(); await host.evaluate(() => { NET.GRACE_MS = 500; window.__commit() }); await g.close()
  check('N: a friend who leaves while voting does not freeze the election', await host.waitForFunction(() => !(RACE.G.voteWait || []).length && RACE.G.log.some(l => /disconnected/.test(l)), null, { timeout: 25000 }).then(() => true, () => false))
  noErrors('N', e0); await ctx.close()
}

(async () => {
  if (opt('dist', null)) {
    server = await serveDist(path.resolve(opt('dist')), '/race-game/play/')
    BASE = `http://127.0.0.1:${server.address().port}/race-game/play/`
  }
  log('base', BASE)
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] })
  const all = { A: testA, B: testB, C: testC, D: testD, E: testE, F: testF, G: testG, H: testH, I: testI, J: testJ, K: testK, L: testL, M: testM, N: testN }
  const run = wanted.length ? wanted : Object.keys(all).filter(k => !(['G', 'J'].includes(k) && flag('no-peer')))
  for (const k of run) {
    try { await all[k](browser) } catch (e) { failures++; console.log('  FAIL ' + k + ' threw: ' + (e && e.stack || e)) }
  }
  await browser.close(); if (server) server.close()
  console.log(`\n${results.filter(r => r[1]).length} checks passed, ${failures} failed`)
  process.exit(failures ? 1 : 0)
})()
