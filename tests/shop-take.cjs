#!/usr/bin/env node
// The free shop take (click a shop card that cannot be bought -> "Move X out of the shop to your...") is off in normal, tutorial and
// online games, and stays in testing mode and while the debug panel is open. Everything that uses the shop by the rules still works.
// Real mouse clicks; the positions are set up in the page first.
// Usage: node tests/shop-take.cjs [vite build folder] [sections: bot testing tutorial online buy effects]
const { start, cardAt, textAt } = require('./puzzle-common.cjs')
let pass = 0, fail = 0
const check = (name, ok, detail) => { if (ok) { pass++; console.log('ok  ', name) } else { fail++; console.log('FAIL', name, detail === undefined ? '' : JSON.stringify(detail).slice(0, 900)) } }

// ---------- in the page ----------
const seen = () => {
  const G = RACE.G, m = document.getElementById('modal'), t = G.target
  return { mode: G.ui.mode, p: G.ui.p, busy: !!G.busy, modal: m.hidden ? null : [...m.querySelectorAll('button')].map(b => b.textContent.trim()).slice(0, 14),
    title: m.hidden ? null : m.textContent.slice(0, 120), target: t ? { kind: t.kind, ok: [...(t.ok || [])], shop: t.okShop && Object.keys(t.okShop) } : null, log: G.log.slice(-4).concat(G.log.slice(0, 2)) }
}
// everything the free take would change
const zones = () => {
  const G = RACE.G
  return JSON.stringify([G.shop, G.shopDiscard, G.players.map(p => [p.money, ...['hand', 'deck', 'discard', 'purged', 'classified'].map(z => p[z].map(c => c.uid))]), G.districts.map(d => d.cards.map(c => c.uid))])
}
const offered = () => { const m = document.getElementById('modal'); return !m.hidden && /out of the shop/.test(m.textContent) }
const viewing = () => { const e = document.getElementById('pview'); return !!e && !e.hidden && getComputedStyle(e).display !== 'none' }

const wait = (pg, ms = 500) => pg.waitForTimeout(ms)
const idle = async pg => {                      // wait for the table to come to rest (or to ask something)
  let prev = ''
  for (let i = 0; i < 80; i++) {
    await wait(pg, 350)
    const now = JSON.stringify(await pg.evaluate(seen))
    if (now === prev) return
    prev = now
  }
}
const drawerOpen = pg => pg.evaluate(() => document.querySelector('#shopDrawer').classList.contains('open'))
const openShop = async pg => { if (!await drawerOpen(pg)) { const p = await textAt(pg, '^Shop \\('); await pg.mouse.click(p.x, p.y); await wait(pg, 700) } }
// (not by clicking Close: in testing mode the TEST bar lies over that button)
const closeShop = async pg => { if (await drawerOpen(pg)) { await pg.evaluate(() => RACE.toggleDrawer('shopDrawer', false)); await wait(pg, 500) } }
const closeView = async pg => { const b = pg.locator('#pview button:text("Close")'); if (await b.count() && await b.first().isVisible()) { await b.first().click(); await wait(pg, 300) } }
const shopCard = (pg, id) => pg.locator(id ? `#shopGrid .card[data-id="${id}"]` : '#shopGrid .card[data-id]').first()
const button = async (pg, re) => {
  const b = pg.locator('#modal:not([hidden]) button', { hasText: re }).first()
  await b.waitFor({ timeout: 8000 }).catch(async () => { throw new Error(`no button ${re}: ${JSON.stringify(await pg.evaluate(seen))}`) })
  await b.click(); await idle(pg)
}
const clickCard = async (pg, uid) => { const p = await cardAt(pg, uid); if (!p) throw new Error('card not on the table ' + uid); await pg.mouse.move(p.x, p.y); await pg.mouse.click(p.x, p.y); await idle(pg) }
const clickLane = async (pg, i) => { const p = await pg.evaluate(i => { const m = __table.m, y = m.myFrontY + 60 * m.s; return { x: m.laneC(i, y), y } }, i); await pg.mouse.click(p.x, p.y); await idle(pg) }

// a shop card click that must only show the card
const onlyShows = async (pg, name, id) => {
  await openShop(pg)
  const before = await pg.evaluate(zones)
  await shopCard(pg, id).click(); await wait(pg, 900)
  const r = { offered: await pg.evaluate(offered), viewing: await pg.evaluate(viewing), same: before === await pg.evaluate(zones) }
  check(`${name}: shows the card only`, !r.offered && r.viewing && r.same, r)
  await closeView(pg); await closeShop(pg)
}
// a shop card click that must still offer the menu; takes the card into the hand
const takes = async (pg, name) => {
  await openShop(pg)
  const hand = await pg.evaluate(() => RACE.G.players[RACE.G.ui.p].hand.length)
  await shopCard(pg).click(); await wait(pg, 900)
  const menu = await pg.evaluate(offered)
  if (menu) await button(pg, /^Hand$/)
  check(`${name}: the menu is offered and takes the card`, menu && await pg.evaluate(() => RACE.G.players[RACE.G.ui.p].hand.length) === hand + 1, await pg.evaluate(seen))
  await closeShop(pg)
}

async function main() {
  const args = process.argv.slice(3), t = await start(process.argv[2]), { errors } = t
  const want = s => !args.length || args.includes(s)
  let pg
  const section = async (name, fn) => {
    if (!want(name)) return
    console.log('\n--', name)
    pg = await t.fresh()
    try { await fn() } catch (e) { check(`${name}: ran to the end`, false, String(e.message || e).slice(0, 700)) }
  }

  // ---------- a bot game at the Activate step, with cards of mine on the table ----------
  // Russian Bot FARM always has a usable Activate, so the engine does not end the Activate step by itself while we look.
  // The hand is set in the Activate step: ending the Lay step discards the hand.
  const newGame = async ({ testing = false, mine = [], hand, shop } = {}) => {
    await pg.goto(t.base); await t.ready()
    // "Testing mode" is in the Debug menu (Ctrl+Shift+D on the start screen); it is closed again, so it cannot be what offers the take
    if (testing) {
      await pg.keyboard.press('Control+Shift+D')
      await pg.locator('#dbg-panel').getByLabel('Testing mode').check({ timeout: 8000 })
      await pg.keyboard.press('Control+Shift+D'); await pg.locator('#dbg-panel').waitFor({ state: 'hidden', timeout: 8000 })
    }
    await pg.evaluate(() => { let n = 7; Math.random = () => { n = (n * 48271) % 2147483647; return n / 2147483647 } })
    await pg.click('#ui-start')
    await pg.waitForFunction(() => RACE.G && RACE.G.ui.mode === 'lay' && RACE.G.ui.p === 0 && !RACE.G.busy, null, { timeout: 90000 })
    await wait(pg, 1500)
    const uids = await pg.evaluate(mine => {
      const g = n => (0, eval)(n), C = g('CARDS'), id = n => { const k = Object.keys(C).find(k => C[k].name === n); if (!k) throw new Error('no card ' + n); return k }
      const out = {}
      for (const n of mine) { const c = g('mk')(id(n), 0); c.faceUp = true; RACE.G.districts[n === 'Russian Bot FARM' ? 1 : 0].cards.push(c); out[n] = c.uid }
      out.ids = Object.fromEntries(Object.keys(C).map(k => [C[k].name, k]))
      const me = RACE.G.players[0]
      while (me.hand.length) me.deck.push(me.hand.pop())       // or ending the Lay step discards it, which can ask things (Intern)
      // the bot's cards are cleared away, so nothing of its can silence, kill or move what is being tested
      const bot = RACE.G.players[1], clear = c => { c.faceUp = false; c.fresh = false; bot.deck.unshift(c) }
      for (const d of RACE.G.districts) { for (const c of d.cards.filter(c => c.owner === 1)) clear(c); d.cards = d.cards.filter(c => c.owner !== 1) }
      for (const z of ['hand', 'classified']) while (bot[z].length) clear(bot[z].pop())
      render(); RACE.endStep()
      return out
    }, [...new Set([...mine, 'Russian Bot FARM'])])
    await pg.waitForFunction(() => RACE.G.ui.mode === 'activate' && RACE.G.ui.p === 0 && !RACE.G.busy && !RACE.G.target, null, { timeout: 60000 })
    Object.assign(uids, await pg.evaluate(([hand, shop]) => {
      const g = n => (0, eval)(n), C = g('CARDS'), id = n => Object.keys(C).find(k => C[k].name === n)
      const out = {}, p = RACE.G.players[0]
      if (hand) { while (p.hand.length) p.deck.push(p.hand.pop()); for (const n of hand) { const c = g('mk')(id(n), 0); p.hand.push(c); out[n] = c.uid } }
      if (shop) RACE.G.shop = shop.map(id)
      render()
      return out
    }, [hand, shop]))
    await idle(pg)
    return uids
  }
  const activate = async uid => { await clickCard(pg, uid); if ((await pg.evaluate(seen)).modal?.some(b => /^Activate/.test(b))) await button(pg, /^Activate/) }

  await section('bot', async () => {
    await newGame({ mine: ['AI'] })
    await onlyShows(pg, 'bot game, Activate step, first shop card')
    await openShop(pg); const n = await pg.locator('#shopGrid .card[data-id]').count(); await closeShop(pg)
    check('bot game: the shop has cards to try', n > 1, n)
    await onlyShows(pg, 'bot game, again', null)
    await openShop(pg); const before = await pg.evaluate(zones)
    await shopCard(pg).dblclick(); await wait(pg, 700)
    check('bot game: double-click takes nothing', !await pg.evaluate(offered) && before === await pg.evaluate(zones))
    await closeView(pg)
    await pg.keyboard.press('Control+Shift+D'); await wait(pg)
    check('bot game: the debug panel opens', await pg.locator('#dbg-panel').isVisible())
    await takes(pg, 'bot game with the debug panel open')
    await pg.keyboard.press('Control+Shift+D'); await wait(pg)
    await onlyShows(pg, 'bot game, debug panel closed again')
  })

  await section('testing', async () => {
    await newGame({ testing: true, mine: ['AI'] })
    check('testing mode is on', await pg.evaluate(() => !!RACE.G.testMode))
    await takes(pg, 'testing mode')
  })

  // ---------- the tutorial ----------
  await section('tutorial', async () => {
    await pg.goto(t.base); await t.ready()
    await pg.selectOption('#ui-lv1', 'tutorial'); await pg.click('#ui-start')
    await pg.waitForFunction(() => RACE.G && window.__tutorial && window.__tutorial.visible, null, { timeout: 90000 })
    await wait(pg, 1500)
    const shopBefore = await pg.evaluate(zones)
    // the player's own click, through whatever the tutorial lets through
    await openShop(pg).catch(() => {})
    if (await drawerOpen(pg)) { await shopCard(pg).click({ force: true }); await wait(pg, 900) }
    check('tutorial, as the coach leaves it: no menu, nothing taken', !await pg.evaluate(offered) && shopBefore === await pg.evaluate(zones))
    await closeView(pg)
    // and the shop card's own click handler at an Activate step, past the coach's click guard
    await pg.evaluate(() => { const G = RACE.G; G.ui = { mode: 'activate', p: 0, done() {} }; G.busy = false; G.target = null; render() })
    await wait(pg)
    const before = await pg.evaluate(zones)
    await pg.evaluate(() => document.querySelector('#shopGrid .card[data-id]').click()); await wait(pg, 900)
    check('tutorial, Activate step: the card is only shown', !await pg.evaluate(offered) && await pg.evaluate(viewing) && before === await pg.evaluate(zones), await pg.evaluate(seen))
    check('tutorial: it was the tutorial game', await pg.evaluate(() => !!RACE.G.tutorial))
  })

  // ---------- buying and refreshing in the Buy step ----------
  const toBuy = async () => {
    for (let i = 0; i < 80; i++) {
      const s = await pg.evaluate(seen)
      if (s.mode === 'buy' && s.p === 0 && !s.busy) return
      await pg.evaluate(() => {
        const G = RACE.G, m = document.getElementById('modal')
        if (!m.hidden) { const b = m.querySelector('.opts button.primary:not([disabled])') || m.querySelector('.opts button:not([disabled]), button'); if (b) b.click() }
        else if (G.resp && RACE.respMine()) RACE.respPass()
        else if (G.target && RACE.tgtMine()) { const t = G.target; RACE.pickTarget(t.kind === 'yesno' ? false : t.cancel || t.optional ? null : [...t.ok][0]) }
        else if (!G.busy && G.ui.mode !== 'idle' && G.ui.mode !== 'buy' && G.ui.p === 0) { if (G.ui.mode === 'vote') RACE.commitVotes(); else RACE.endStep() }
      })
      await wait(pg)
    }
    throw new Error('no Buy step: ' + JSON.stringify(await pg.evaluate(seen)))
  }
  await section('buy', async () => {
    await newGame({ shop: ['AI', 'Viking', 'Intern', 'Coyote'] })
    await toBuy(); await idle(pg)
    // Bull is put on the table now: put there earlier it would be cleared away at the end of the turn
    await pg.evaluate(() => { const C = (0, eval)('CARDS'), c = (0, eval)('mk')(Object.keys(C).find(k => C[k].name === 'Bull'), 0); c.faceUp = true; RACE.G.districts[0].cards.push(c); render() })
    await idle(pg)
    const money = () => pg.evaluate(() => RACE.G.players[0].money)
    await pg.evaluate(() => { RACE.G.players[0].money = 0; render() }); await wait(pg)
    await onlyShows(pg, 'Buy step, a card that costs too much')
    await pg.evaluate(() => { RACE.G.players[0].money = 30; render() }); await wait(pg)
    await openShop(pg)
    const refresh = pg.locator('#shopRefreshBar button', { hasText: /refresh shop cards/ })
    check('Buy step: Bull offers a shop refresh', await refresh.count() === 1)
    const shopWas = await pg.evaluate(() => RACE.G.shop.slice())
    await refresh.click(); await wait(pg)
    await shopCard(pg).click(); await wait(pg)
    check('refresh: clicking marks a card', await pg.evaluate(() => RACE.G.ui.rsel?.size === 1))
    await pg.locator('#shopRefreshBar button', { hasText: 'Refresh marked' }).click(); await idle(pg)
    const r = await pg.evaluate(() => ({ shop: RACE.G.shop, gone: RACE.G.shopDiscard.length, log: RACE.G.log.filter(l => /refresh/i.test(l)).length }))
    check('refresh: the marked card is replaced', r.gone >= 1 && r.log >= 1 && JSON.stringify(r.shop) !== JSON.stringify(shopWas), r)
    await openShop(pg)
    const was = { money: await money(), shop: await pg.evaluate(() => RACE.G.shop.length), deck: await pg.evaluate(() => RACE.G.players[0].deck.length + RACE.G.players[0].discard.length) }
    await shopCard(pg).click(); await idle(pg)
    const now = { money: await money(), shop: await pg.evaluate(() => RACE.G.shop.length), deck: await pg.evaluate(() => RACE.G.players[0].deck.length + RACE.G.players[0].discard.length) }
    check('Buy step: clicking an affordable card buys it', now.money < was.money && now.shop === was.shop - 1 && now.deck === was.deck + 1, { was, now })
  })

  // ---------- card effects that use the shop ----------
  // AI: "Discard a card from hand, gain $2", used to put a card into the discard pile from hand
  const discardWithAI = async u => {
    await activate(u.AI)
    const s = await pg.evaluate(seen)
    if (s.target?.kind === 'card' && !s.target.shop) await clickCard(pg, s.target.ok[0])
  }
  const pickShop = async id => {
    await idle(pg)
    check('the shop opens for the pick', await drawerOpen(pg), await pg.evaluate(seen))
    await shopCard(pg, id).click(); await idle(pg)
  }
  const mineZones = () => pg.evaluate(() => { const p = RACE.G.players[0], C = (0, eval)('CARDS'), n = z => p[z].map(c => C[c.id].name); return { money: p.money, pop: p.pop, hand: n('hand'), deck: n('deck'), discard: n('discard'), play: RACE.G.districts.flatMap(d => d.cards).filter(c => c.owner === 0).map(c => C[c.id].name), shop: RACE.G.shop.map(i => C[i].name), sdis: RACE.G.shopDiscard.map(i => C[i].name) } })
  const count = (z, name) => [...z.deck, ...z.discard, ...z.hand].filter(n => n === name).length

  await section('effects', async () => {
    const step = async (name, fn) => {
      pg = await t.fresh()
      try { await fn() } catch (e) { check(`${name}: ran to the end`, false, [String(e.message || e).slice(0, 500), await pg.evaluate(seen).catch(() => null)]) }
    }
    await step('Intern buy', async () => {
      const u = await newGame({ mine: ['AI'], hand: ['Intern'], shop: ['Viking', 'Coyote'] })
      await pg.evaluate(() => { RACE.G.players[0].money = 30; render() })
      const was = await mineZones()
      await discardWithAI(u)
      await button(pg, /Buy a card from the shop/)
      await pickShop(u.ids.Coyote)
      const now = await mineZones()
      check('Intern: buys the picked card and pays for it', count(now, 'Coyote') === count(was, 'Coyote') + 1 && !now.shop.includes('Coyote') && now.money < was.money + 2, { was, now })
      await idle(pg); await onlyShows(pg, 'after the Intern buy')
    })
    await step('Intern refresh', async () => {
      const u = await newGame({ mine: ['AI'], hand: ['Intern'], shop: ['Viking', 'Coyote'] })
      await discardWithAI(u)
      await button(pg, /Refresh a card in the shop/)
      await pickShop(u.ids.Coyote)
      const now = await mineZones()
      check('Intern: refreshes the picked card', now.sdis.includes('Coyote') && now.shop.length === 2, now)
    })
    await step('Houthi Pirates', async () => {
      const u = await newGame({ mine: ['AI'], hand: ['Houthi Pirates'], shop: ['Viking', 'Coyote'] })
      await pg.evaluate(() => { RACE.G.players[0].money = 30; render() })
      const was = await mineZones()
      await discardWithAI(u)
      if (!(await pg.evaluate(seen)).target?.shop) await button(pg, /Yes|Buy/)
      await pickShop(u.ids.Viking)
      const now = await mineZones()
      check('Houthi Pirates: buys the picked card', count(now, 'Viking') === count(was, 'Viking') + 1 && !now.shop.includes('Viking'), { was, now })
    })
    await step('Foreign Aid', async () => {
      const u = await newGame({ mine: ['AI'], hand: ['Foreign Aid'] })
      await pg.evaluate(() => { RACE.G.players[1].vp = 6; render() })
      const was = await mineZones()
      await discardWithAI(u)
      const now = await mineZones()
      check('Foreign Aid: takes cards from the $1 shop pile into the discard pile', now.discard.length >= was.discard.length + 3, { was, now })
    })
    await step('Trading Card Scalper', async () => {
      const u = await newGame({ mine: ['AI'], hand: ['Trading Card Scalper'], shop: ['Viking', 'Coyote'] })
      await discardWithAI(u)
      await pickShop(u.ids.Viking)
      for (let i = 0; i < 4; i++) {
        const s = await pg.evaluate(seen)
        if (s.target?.kind === 'district') await clickLane(pg, s.target.ok[0]); else break
      }
      const now = await mineZones()
      check('Trading Card Scalper: plays the picked shop card', now.play.includes('Viking') && !now.shop.includes('Viking'), [now, await pg.evaluate(seen)])
    })
    await step('Hyperstition', async () => {
      const u = await newGame({ mine: ['Hyperstition'], shop: ['Viking', 'Coyote'] })
      await pg.evaluate(() => { RACE.G.players[0].pop = 5; render() })
      await activate(u.Hyperstition)
      await pickShop(u.ids.Viking)
      for (let i = 0; i < 6; i++) {
        const s = await pg.evaluate(seen)
        if (s.modal && /wager/.test(s.title)) await button(pg, /^3$/)
        else if (s.target?.kind === 'district') await clickLane(pg, s.target.ok[0])
        else break
      }
      const now = await mineZones()
      check('Hyperstition: the auctioned shop card is played', now.play.includes('Viking') && !now.shop.includes('Viking'), [now, await pg.evaluate(seen)])
    })
    await step('Russian Bot FARM', async () => {
      const u = await newGame({ mine: ['Russian Bot FARM'] })
      const theirs = () => pg.evaluate(() => { const C = (0, eval)('CARDS'); return [...RACE.G.districts.flatMap(d => d.cards), ...['hand', 'deck', 'discard'].flatMap(z => RACE.G.players[1][z])].filter(c => c.owner === 1 && C[c.id].name === 'AI').length })
      const was = await theirs()
      await activate(u['Russian Bot FARM'])
      for (let i = 0; i < 4; i++) {
        const s = await pg.evaluate(seen)
        if (s.modal) await button(pg, /BIDEN|Trump|OBAMA|Rival|Bot|^[A-Z]{3,}/)
        else if (s.target?.kind === 'player') { const p = await textAt(pg, '^(BIDEN|TRUMP|OBAMA|Trump|Biden|Obama)'); await pg.mouse.click(p.x - 70, p.y); await idle(pg) }
        else if (s.target?.kind === 'district') await clickLane(pg, s.target.ok[0])
        else break
      }
      await idle(pg)
      check('Russian Bot FARM: the other player plays an AI', await theirs() === was + 1, await pg.evaluate(seen))
    })
  })

  // ---------- online: host and guest (two tabs of one browser) ----------
  await section('online', async () => {
    const ctx = pg.context(), host = pg
    const watch = p => { p.on('pageerror', e => errors.push(String(e.stack || e))); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()) }) }
    await host.goto(t.base + '?net=local'); await t.ready()
    await host.click('#ui-online'); await host.fill('#ol-name', 'Host'); await host.click('#ol-go'); await host.waitForSelector('#ol-link', { timeout: 30000 })
    const guest = await ctx.newPage(); watch(guest)
    await guest.goto(await host.inputValue('#ol-link')); await guest.waitForFunction('window.__ready', null, { timeout: 60000 })
    await guest.fill('#ol-name', 'Friend'); await guest.click('#ol-go')
    await host.waitForFunction(() => !document.querySelector('#ol-start').disabled && /Friend/.test(document.querySelector('#ol-seats').innerText), null, { timeout: 30000 })
    await host.click('#ol-start')
    await guest.waitForFunction(() => window.RACE.G && window.RACE.G.netGuest, null, { timeout: 30000 }); await wait(host, 2500)
    // put a seat on a step on the host; the engine's end-of-step is replaced by a record
    const step = async (seat, mode, money) => {
      await host.bringToFront()
      await host.evaluate(([seat, mode, money]) => {
        const G = RACE.G
        document.getElementById('modal').hidden = true; hidePview()
        for (const p of G.players) p.money = money
        window.__ended = []; G.busy = false; G.target = null; G.resp = null; G.actor = null; G.phase = mode
        G.ui = { mode, p: seat, sel: null, done: v => window.__ended.push(v === undefined ? 'undef' : v) }
        render()
      }, [seat, mode, money])
      await wait(host, 1500)
    }
    const ended = () => host.evaluate(() => window.__ended.slice())
    const click = async (p, name, buys) => {
      await p.bringToFront(); await wait(p, 600)
      await openShop(p)
      const before = await host.evaluate(zones)
      await shopCard(p).click(); await wait(p, 1500)
      const same = before === await host.evaluate(zones), menu = await p.evaluate(offered) || await host.evaluate(offered), view = await p.evaluate(viewing), e = await ended()
      if (buys) check(`${name}: buys (reaches the host's buy step)`, e.length === 1 && !menu, { e, menu })
      else check(`${name}: shows the card only`, same && !menu && view && (p === host || !await host.evaluate(viewing)), { same, menu, view })
      await closeView(p); await closeShop(p)
    }
    await step(0, 'activate', 10); await click(host, 'online host, own Activate step')
    await host.keyboard.press('Control+Shift+D'); await wait(host)
    check('online: no debug panel for the host', !await host.locator('#dbg-panel').isVisible())
    await step(1, 'activate', 10); await click(guest, 'online guest, own Activate step')
    await click(guest, 'online guest, again')
    await step(0, 'activate', 10); await click(guest, "online guest, the host's turn")
    await step(1, 'buy', 0); await click(guest, 'online guest, Buy step, too expensive')
    await step(0, 'buy', 0); await click(host, 'online host, Buy step, too expensive')
    await step(1, 'buy', 30); await click(guest, 'online guest, Buy step', true)
    await step(0, 'buy', 30); await click(host, 'online host, Buy step', true)

    // a card effect's shop pick by the guest: AI discards Intern, the guest chooses "Buy" and clicks the shop card
    // (cards and step are set in one go: with nothing to activate the engine would end the step at once)
    await host.bringToFront()
    const ai = await host.evaluate(() => {
      const G = RACE.G, g = n => (0, eval)(n), C = g('CARDS'), make = n => g('mk')(Object.keys(C).find(k => C[k].name === n), 1), p = G.players[1]
      const c = make('AI'); c.faceUp = true; G.districts[0].cards.push(c)
      while (p.hand.length) p.deck.push(p.hand.pop())
      p.hand.push(make('Intern'))
      G.shop = ['Viking', 'Coyote'].map(n => Object.keys(C).find(k => C[k].name === n))
      for (const q of G.players) q.money = 30
      document.getElementById('modal').hidden = true; hidePview()
      window.__ended = []; G.busy = false; G.target = null; G.resp = null; G.actor = null; G.phase = 'activate'
      G.ui = { mode: 'activate', p: 1, sel: null, done: v => window.__ended.push(v === undefined ? 'undef' : v) }
      render()
      return c.uid
    })
    await guest.bringToFront(); await wait(guest, 1500)
    const at = await cardAt(guest, ai)
    await guest.mouse.click(at.x, at.y); await wait(guest, 800)
    const press = async re => { await guest.locator('#modal:not([hidden]) button', { hasText: re }).first().click().catch(async () => { throw new Error(`guest has no button ${re}: ${JSON.stringify([await guest.evaluate(seen), await host.evaluate(seen)])}`) }); await wait(guest, 1500) }
    await press(/^Activate/)
    let s = await guest.evaluate(seen)
    if (s.target?.kind === 'card' && !s.target.shop) { const c = await cardAt(guest, s.target.ok[0]); await guest.mouse.click(c.x, c.y); await wait(guest, 1500) }
    await press(/Buy a card from the shop/)
    const owned = () => host.evaluate(() => { const p = RACE.G.players[1]; return [...p.deck, ...p.discard, ...p.hand].filter(c => c.id === 'coyote').length })
    const had = await owned()
    check("online guest: the shop opens for the card's pick", await drawerOpen(guest))
    await shopCard(guest, 'coyote').click(); await wait(guest, 2000)
    check('online guest: picks a shop card for a card effect', await owned() === had + 1 && await host.evaluate(() => !RACE.G.shop.includes('coyote')), await guest.evaluate(seen))
    await closeShop(guest)
    await click(guest, 'online guest, after the pick')
    await host.bringToFront()
  })

  check('no console errors', errors.length === 0, errors.slice(0, 6))
  console.log(`\n${pass} passed, ${fail} failed`); await t.close(); process.exitCode = fail ? 1 : 0
}
main().catch(e => { console.error(e); process.exit(1) })
