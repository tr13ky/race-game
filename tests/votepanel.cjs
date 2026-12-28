#!/usr/bin/env node
// The vote panel at the current price of a local election: defaults, counter, disabling, the overthrown election.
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
      await pg.click('#ui-start')
      // any step is enough to stand on: the test writes its own vote step (the deal is random, and so is who is asked first)
      await pg.waitForFunction(() => window.RACE?.G?.round >= 1 && RACE.G.ui.mode !== 'idle' && RACE.G.ui.p === 0 && !RACE.G.busy, null, { timeout: 90000 })
        .catch(async e => { throw new Error(np + ' players never reached a step: ' + await pg.evaluate(() => JSON.stringify([RACE.G?.phase, RACE.G?.ui.mode, RACE.G?.ui.p, RACE.G?.busy, document.querySelector('#modal')?.textContent.slice(0, 120), RACE.G?.target?.title]))) })
      await openVote(pg, 2); await pg.waitForTimeout(400)
      let s = await panel(pg)
      const tag = np + ' players: '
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
      if (shots) await pg.screenshot({ path: path.join(shots, `vote-panel-${np}p.png`) })
      await pg.evaluate(() => window.__commit()); await pg.waitForTimeout(200)
      const v = await pg.evaluate(() => window.__done)
      check(tag + 'commit sends both', !!v && v.amt === 0 && String(v.locs) === '0,1', v)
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
      await pg.close()
    }
    check('no page errors', !errors.length, errors.slice(0, 3))
  } catch (e) { check('ran to the end', false, String(e.message || e).slice(0, 500)) }
  console.log(`votepanel: ${pass} passed, ${fail} failed`)
  await browser.close(); server.close(); process.exit(fail ? 1 : 0)
})
