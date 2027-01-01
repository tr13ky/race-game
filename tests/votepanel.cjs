#!/usr/bin/env node
// The vote panel at the price of a local election (1 vote): defaults, counter, disabling, the overthrown election.
// Also the choice of 1, then 2, then 3 votes (off by default): Debug menu, and for the next game.
// Usage: node tests/votepanel.cjs [vite build folder] [screenshot folder]
const http = require('http'), fs = require('fs'), path = require('path')
const { chromium } = require('../../cardtests/pw.cjs')
const dir = path.resolve(process.argv[2] || 'dist'), shots = process.argv[3] ? path.resolve(process.argv[3]) : null
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp' }
let pass = 0, fail = 0
const check = (name, ok, detail) => { if (ok) pass++; else { fail++; console.log('FAIL', name, detail === undefined ? '' : JSON.stringify(detail)) } }
const server = http.createServer((q, r) => {
  const p = decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'), f = path.join(dir, p)
  if (!f.startsWith(dir) || !fs.existsSync(f)) { r.statusCode = 404; return r.end() }
  r.setHeader('Content-Type', TYPES[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(r)
})

// a vote step for seat 0 with `fist` votes and control of the first two Districts
const openVote = (pg, fist) => pg.evaluate(fist => {
  const G = RACE.G
  G.districts.forEach((d, i) => { d.cards = []; if (i < 2) { const c = mk('voter', 0); c.faceUp = true; d.cards.push(c) } })
  G.ui = { mode: 'vote', p: 0, fist, cand: 0, amt: fist, locs: [0, 1], plan: [0, 1], canStore: false, done: v => { window.__done = v } }
  G.busy = false; window.render()
}, fist)
const panel = pg => pg.evaluate(() => {
  const el = document.getElementById('vote-panel')
  return {
    shown: el.style.display === 'block', left: el.querySelector('.vp-count b')?.textContent, pres: el.querySelector('.vp-step b')?.textContent,
    tiles: [...el.querySelectorAll('.vp-tile')].map(b => ({ on: b.classList.contains('on'), off: b.disabled, cost: b.querySelector('.cost').textContent, title: b.title })),
    cands: el.querySelectorAll('.vp-cand').length,
  }
})

server.listen(0, '127.0.0.1', async () => {
  const browser = await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }))
  const errors = []
  try {
    for (const np of [2, 3, 4]) {
      const pg = await browser.newPage({ viewport: { width: 1600, height: 900 } })
      pg.on('pageerror', e => errors.push(String(e.stack || e)))
      await pg.goto(`http://127.0.0.1:${server.address().port}/`); await pg.waitForFunction('window.__ready')
      await pg.selectOption('#ui-np', String(np))
      for (let i = 1; i < np; i++) await pg.selectOption('#ui-lv' + i, 'easy')
      check('next-game choice is off by default', await pg.evaluate(() => !document.querySelector('#ui-rise').checked))
      // the 3-player game is started with the next-game choice on
      if (np === 3) {
        await pg.evaluate(() => document.querySelector('#ui-rise').click())
        check('start screen says each further local policy costs 1 more', /Each further local policy in a turn costs 1 more/.test(await pg.textContent('#ui-note')))
      }
      await pg.click('#ui-start')
      // any step is enough to stand on: the test writes its own vote step (the deal is random, and so is who is asked first)
      await pg.waitForFunction(() => window.RACE?.G?.round >= 1 && RACE.G.ui.mode !== 'idle' && RACE.G.ui.p === 0 && !RACE.G.busy, null, { timeout: 90000 })
        .catch(async e => { throw new Error(np + ' players never reached a step: ' + await pg.evaluate(() => JSON.stringify([RACE.G?.phase, RACE.G?.ui.mode, RACE.G?.ui.p, RACE.G?.busy, document.querySelector('#modal')?.textContent.slice(0, 120), RACE.G?.target?.title]))) })
      const tag = np + ' players: '
      const flags = await pg.evaluate(() => [!!RACE.G.localRising, !!RACE.G.debugChanged])
      check(tag + 'the next-game choice reaches the game', String(flags) === (np === 3 ? 'true,true' : 'false,false'), flags)
      await pg.evaluate(() => { RACE.G.localRising = false })
      await openVote(pg, 2); await pg.waitForTimeout(400)
      let s = await panel(pg)
      check(tag + 'nothing pre-selected, 2 votes left', s.shown && s.pres === '0' && s.left === '2' && s.tiles.every(t => !t.on), s)
      check(tag + 'controlled Districts can be picked, the third cannot', s.tiles.map(t => t.off).join() === 'false,false,true', s.tiles)
      check(tag + 'a tile costs 1 vote', s.tiles.every(t => t.cost === '1' && /: 1 vote, \+1 VP/.test(t.title)), s.tiles)
      check(tag + 'candidates', s.cands === (np === 2 ? 0 : np), s.cands)
      await pg.click('#vote-panel [data-loc="0"]'); await pg.click('#vote-panel [data-adj="1"]'); await pg.waitForTimeout(300)
      s = await panel(pg)
      check(tag + 'one tile and one President vote use both votes; the other tile is disabled', s.left === '0' && s.pres === '1' && s.tiles[0].on && s.tiles[1].off, s)
      await pg.click('#vote-panel [data-adj="-1"]'); await pg.click('#vote-panel [data-loc="1"]'); await pg.waitForTimeout(300)
      s = await panel(pg)
      check(tag + '2 votes buy two local elections', s.left === '0' && s.tiles[0].on && s.tiles[1].on, s)
      await pg.evaluate(() => window.__commit()); await pg.waitForTimeout(200)
      const v = await pg.evaluate(() => { const v = window.__done; window.__done = null; return v })
      check(tag + 'commit sends both', !!v && v.amt === 0 && String(v.locs) === '0,1', v)
      // the Debug menu's choice switched on: 1, then 2, then 3 votes
      const costs = s => s.tiles.map(t => t.cost).join(), click = async sel => { await pg.click('#vote-panel ' + sel); await pg.waitForTimeout(250) }
      const debugBox = async () => { await pg.evaluate(() => RACE.debug.open()); await pg.click('#dbg-rise'); await pg.waitForTimeout(250) }
      await openVote(pg, 3); await pg.waitForTimeout(400)
      await pg.evaluate(() => RACE.debug.open())
      check(tag + 'debug: the box is off by default', !(await pg.isChecked('#dbg-rise')))
      await debugBox(); await pg.evaluate(() => RACE.debug.close())
      const g = await pg.evaluate(() => [RACE.G.localRising, RACE.G.debugChanged, RACE.G.log.some(l => /^Debug: local elections cost 1, then 2, then 3 votes/.test(l))])
      check(tag + 'debug on reaches the game and is logged', String(g) === 'true,true,true', g)
      await openVote(pg, 3); await pg.waitForTimeout(400)
      s = await panel(pg)
      check(tag + 'rising: the first local election costs 1 vote', costs(s) === '1,1,1' && s.left === '3' && s.tiles.every(t => !t.on), s)
      await click('[data-loc="1"]'); s = await panel(pg)
      check(tag + 'one chosen: the others show the price of the next one', s.left === '2' && costs(s) === '2,1,2' && /: 2 votes, /.test(s.tiles[0].title), s)
      await click('[data-adj="1"]'); s = await panel(pg)
      check(tag + '1 vote left cannot pay for a second one', s.left === '1' && s.pres === '1' && s.tiles[0].off && !s.tiles[1].off, s)
      await click('[data-adj="-1"]'); await click('[data-loc="0"]'); s = await panel(pg)
      check(tag + '3 votes buy two, priced 1 then 2 in District order', s.left === '0' && s.tiles[0].on && s.tiles[1].on && costs(s) === '1,2,3', s)
      if (shots) { await pg.mouse.move(5, 5); await pg.waitForTimeout(200); await pg.screenshot({ path: path.join(shots, `vote-panel-${np}p.png`) }) }
      await click('[data-loc="0"]'); s = await panel(pg)
      check(tag + 'taking one off prices the other again', s.left === '2' && !s.tiles[0].on && s.tiles[1].on && costs(s) === '2,1,2', s)
      await click('[data-loc="0"]')
      await pg.evaluate(() => window.__commit()); await pg.waitForTimeout(200)
      const w = await pg.evaluate(() => window.__done)
      check(tag + 'rising: commit sends both', !!w && w.amt === 0 && String(w.locs) === '0,1', w)
      // the base price, set in the Debug menu during a vote step
      const setBase = async v => { await pg.evaluate(() => RACE.debug.open()); await pg.selectOption('#dbg-base', v); await pg.waitForTimeout(250) }
      await pg.evaluate(() => { RACE.G.localRising = false })
      await openVote(pg, 3); await pg.waitForTimeout(400)
      await setBase('2'); s = await panel(pg)
      check(tag + 'base 2: the tiles show 2', costs(s) === '2,2,2' && await pg.evaluate(() => RACE.G.localBase === 2), s)
      await setBase('1'); s = await panel(pg)
      check(tag + 'base back to 1: the tiles show 1', costs(s) === '1,1,1' && await pg.evaluate(() => RACE.G.localBase === 1), s)
      await pg.evaluate(() => { RACE.debug.close(); RACE.G.localRising = true })
      // switched during the vote step
      await openVote(pg, 3); await pg.waitForTimeout(400)
      await click('[data-loc="0"]'); await click('[data-loc="1"]')
      await debugBox(); s = await panel(pg)
      check(tag + 'debug off: 1 vote each at once', await pg.evaluate(() => RACE.G.localRising === false) && costs(s) === '1,1,1' && s.left === '1' && s.tiles[0].on && s.tiles[1].on, s)
      await pg.evaluate(() => RACE.debug.close())
      await openVote(pg, 2); await pg.waitForTimeout(300)
      await click('[data-loc="0"]'); await click('[data-loc="1"]')
      await debugBox(); s = await panel(pg)
      check(tag + 'debug on again: the plan is cut to what the votes pay for', s.left === '1' && s.tiles[0].on && !s.tiles[1].on && s.tiles[1].off && costs(s) === '1,2,2', s)
      if (shots && np === 2) { await pg.locator('#dbg-rise').scrollIntoViewIfNeeded(); await pg.screenshot({ path: path.join(shots, 'debug-menu.png') }) }
      await pg.evaluate(() => RACE.debug.close())
      // the overthrown election: the panel mirrors the engine's prompt
      await pg.evaluate(() => {
        const G = RACE.G
        G.overthrew = { p: 0, round: G.round }; G.fist = [1, 0, 0, 0]; G.actor = 0; G.ui = { mode: 'idle' }
        choose('You: you have 1 held vote(s).', [0, 1].map(i => ({ label: `Local election in ${G.districts[i].name} (1 vote: +1 VP, draw a policy)`, value: { loc: i }, loc: i }))).then(x => { window.__pick = x })
        window.render()
      })
      await pg.waitForTimeout(500)
      s = await panel(pg)
      check(tag + 'overthrown: 1 vote is enough for either District', s.shown && s.left === '1' && s.tiles.map(t => t.off).join() === 'false,false,true', s)
      if (shots && np === 2) await pg.screenshot({ path: path.join(shots, 'vote-panel-overthrown.png') })
      await pg.click('#vote-panel [data-loc="1"]'); await pg.waitForTimeout(200)
      check(tag + 'overthrown: a tile answers the prompt', await pg.evaluate(() => window.__pick?.loc === 1))
      // one already won: the prompt asks 2 votes, and so does every tile
      await pg.evaluate(() => {
        const G = RACE.G
        window.__pick = null; G.fist = [2, 0, 0, 0]
        choose('You: you have 2 held vote(s).', [{ label: `Local election in ${G.districts[0].name} (2 votes: +1 VP, draw a policy)`, value: { loc: 0 }, loc: 0 }]).then(x => { window.__pick = x })
        window.render()
      })
      await pg.waitForTimeout(500)
      s = await panel(pg)
      check(tag + 'overthrown: the tiles show the next price', s.tiles.map(t => t.cost).join() === '2,2,2' && /: 2 votes, /.test(s.tiles[0].title) && s.tiles.map(t => t.off).join() === 'false,true,true', s)
      await pg.click('#vote-panel [data-loc="0"]'); await pg.waitForTimeout(200)
      await pg.close()
    }
    check('no page errors', !errors.length, errors.slice(0, 3))
  } catch (e) { check('ran to the end', false, String(e.message || e).slice(0, 500)) }
  console.log(`votepanel: ${pass} passed, ${fail} failed`)
  await browser.close(); server.close(); process.exit(fail ? 1 : 0)
})
