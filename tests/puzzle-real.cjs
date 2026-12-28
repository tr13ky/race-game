#!/usr/bin/env node
// Every puzzle in src/puzzles.json, played in the built game with real mouse clicks only:
// the written solution must end in "Solved!", and a losing line (found by the solver's own engine) in "Not this time".
// Usage: node tests/puzzle-real.cjs [vite build folder] [puzzle ids...]
// The page is only READ to find where to click; nothing calls into the game.
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), { execSync, execFileSync } = require('child_process')
const UI = path.resolve(__dirname, '..')
const PUZZLES = require(path.join(UI, 'src/puzzles.json')).puzzles

// ---------- child process: one losing line per puzzle, random playouts in the solver's headless engine ----------
const KINDS = [['shop buy', /^buy /], ['hand play', /^from hand, play/], ['Classified', /^play Classified/]]
async function losingLines(ids) {
  const S = require('../tools/puzzle/solver.cjs'), out = {}
  for (const p of PUZZLES.filter(p => ids.includes(p.id))) {
    let seed = 3, best = null, score = -1
    const rnd = () => (seed = seed * 48271 % 2147483647) / 2147483647
    for (let n = 0; n < 150; n++) {
      S.start(p, 1); let d = await S.next(); const line = []
      // the rival's own decisions (its held votes) are not clicks: the UI takes the first option by itself
      while (!d.done && line.length < 60) { const o = d.options[d.rival ? 0 : Math.floor(rnd() * d.options.length)]; if (!d.rival) line.push(o.label); o.run(); d = await S.next() }
      if (!d.done || d.won || line.some(l => /^mark |no target/.test(l))) continue
      const got = KINDS.filter(([, re]) => line.some(l => re.test(l))).length
      if (got > score) { best = line; score = got }
    }
    out[p.id] = best
  }
  process.stdout.write('\n@@' + JSON.stringify(out))
  process.exit(0)
}

// ---------- in the page: what has to be clicked for one of the solver's labels ----------
const find = label => {
  const R = window.RACE, G = R.G, g = n => (0, eval)(n), def = g('def'), me = G.players[0], T = window.__table
  // (the engine may end the turn by itself before "done activating" is pressed)
  if (document.getElementById('dp-over')) return label === 'done activating' ? { skip: true } : { over: true }
  const strip = s => String(s).replace(/<[^>]*>/g, '').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
  const where = c => { const d = g('districtOf')(c); if (d >= 0) return G.districts[d].name; const p = G.players[c.owner]; return p.hand.includes(c) ? 'hand' : p.discard.includes(c) ? 'discard' : p.purged.includes(c) ? 'purge pile' : p.classified.includes(c) ? 'Classified' : 'deck' }
  const nameOf = c => { const x = []; if (g('inPlay')(c)) { if (g('isUnit')(c) && c.atkMod) x.push((c.atkMod > 0 ? '+' : '') + c.atkMod + ' attack'); if (c.votes) x.push(c.votes + ' vote') } return (c.owner ? "Rival's " : '') + def(c).name + ' (' + where(c) + (x.length ? ', ' + x.join(', ') : '') + ')' }
  const dist = n => G.districts.findIndex(d => d.name === n)
  const rest = label.replace(/^(target|choose|player): /, '')
  const canvas = T.app.canvas
  const inside = (n, root) => { for (; n; n = n.parent) if (n === root) return true; return false }
  // a point of a box where the click really lands on `root` (nothing drawn or laid over it)
  const point = (box, root) => {
    for (const fy of [0.5, 0.3, 0.7, 0.15, 0.85]) for (const fx of [0.5, 0.3, 0.7, 0.15, 0.85]) {
      const x = box.x + box.width * fx, y = box.y + box.height * fy
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight || document.elementFromPoint(x, y) !== canvas) continue
      const hit = T.app.renderer.events.rootBoundary.hitTest(x, y)
      if (!root || (hit && inside(hit, root))) return { x, y }
    }
    return null
  }
  const card = c => { const v = T.views.get('c' + c.uid); return v && point(v.getBounds(), v) }
  const phase = () => ({ x: T.m.W - 141 * T.m.s, y: T.m.H - 37 * T.m.s })
  // A District is picked on the table, or on the outline drawn over it (zoneplay.js, an SVG polygon).
  const lane = d => { const m = T.m; for (let y = m.laneBottom - 12; y > m.stripY + m.stripH + 8; y -= 16) for (const f of [0.5, 0.15, 0.85, 0.3, 0.7]) {
    const x = m.laneL(d, y) + (m.laneR(d, y) - m.laneL(d, y)) * f, el = document.elementFromPoint(x, y)
    if (el?.tagName === 'polygon') return { x, y }
    if (el !== canvas) continue
    const h = T.app.renderer.events.rootBoundary.hitTest(x, y); if (h && inside(h, T.layers.lanes)) return { x, y } } return null }
  const pixiText = (...words) => { const walk = n => { if (words.includes(n.text)) return n; for (const c of n.children || []) { const f = walk(c); if (f) return f } return null }; for (const l of [T.layers.lanes, T.layers.hud]) { const t = walk(l); if (t) return point(t.getBounds(), t.parent) } return null }
  const at = (p, more) => p ? { ...p, more } : null
  const dom = (sel, test) => { const els = [...document.querySelectorAll(sel)]; const i = els.findIndex(e => e.getClientRects().length && !e.disabled && test(strip(e.textContent), e)); return i < 0 ? null : { sel, nth: i } }

  if (G.resp) {
    if (label === 'pass') return phase()
    const m = /^play Classified (.+) to (\w+)$/.exec(label); if (!m) return { differs: 'the UI opens a Classified response window here' }
    const armed = G.resp.armed != null && g('findCard')(G.resp.armed)
    if (armed && def(armed).name === m[1]) return at(lane(dist(m[2])))
    const u = G.resp.ids.find(u => def(g('findCard')(u)).name === m[1]); return u == null ? null : at(card(g('findCard')(u)), true)
  }
  // with nothing left to activate the engine ends the step by itself (auto-pass, a moment later), and the election may be asking already.
  // Never click then: the button may have turned into "Commit votes" by the time the mouse gets there.
  if (label === 'done activating' && G.phase !== 'Activate') return { skip: true }
  if (label === 'done activating' && !G.resp && !G.target && G.ui?.mode === 'activate' && !g('hasActsLeft')(me)) return null
  // held votes after an overthrow: the vote panel mirrors the engine's prompt, which it hides
  const held = /^choose: Local election in (.+?) \(/.exec(label)
  if (held) {
    const tile = document.querySelector(`#vote-panel.over .vp-tile[data-loc="${dist(held[1])}"]`)
    if (tile) return { sel: `#vote-panel .vp-tile[data-loc="${tile.dataset.loc}"]`, nth: 0 }
  }
  // DOM prompts (modal, banner) and the shop drawer
  const n = label.startsWith('buy ') ? label.slice(4) : label.startsWith('from hand, play ') ? label.slice(16) : rest.replace(/ \([^)]*\)$/, '')
  for (const sel of ['#modal button', '#tbanner button']) {
    const bare = s => s.replace(/\$|\bcorporation\b/g, '').replace(/\s+/g, ' ')   // money and corporations are drawn as icons on the buttons
    const hit = dom(sel, t => t === rest) || dom(sel, t => t === n) || dom(sel, t => bare(t) === bare(rest)) || dom(sel, t => t.startsWith(n)) || (label === 'done activating' && dom(sel, t => t === 'End step'))
    if (hit) return hit
  }
  // "no target" / "choose: None": the step does nothing (never Cancel, which takes the Activate back)
  if (G.target && (label === 'no target' || label === 'choose: None')) return at(pixiText(G.target.noneLabel || 'None', 'None', 'Skip', 'Done'))
  if (label.startsWith('buy ') || (label.startsWith('choose: ') && G.target?.okShop)) {   // a card picked in the shop drawer: buy, refresh
    const name = n.replace(/ \(\$\d+\)$/, '')
    return dom('#shopGrid .shopc.can-pick', (t, e) => { const i = +(/\((\d+)\)/.exec(e.querySelector('.card').getAttribute('onclick')) || [])[1]; return g('CARDS')[G.shop[i]].name === name })
  }
  const t = G.target
  if (t) {
    if (t.kind === 'yesno' && (label === 'yes' || label === 'no')) return at(pixiText(label === 'yes' ? 'Yes' : 'Skip'))
    if (t.kind === 'district' && label.startsWith('to ')) return at(lane(dist(label.slice(3))))
    const tc = /^target: (your|Rival's) corporation in (\w+)$/.exec(label)
    if (tc && t.okC) {   // a corporation is picked by clicking its slot on the District
      const key = Object.keys(t.okC).find(k => { const [d, i] = k.split(',').map(Number); return d === dist(tc[2]) && (G.districts[d].corps[i].owner ? "Rival's" : 'your') === tc[1] })
      const q = key && T.targetPoint('c' + key); return q ? at({ x: q.x, y: q.y }) : null
    }
    if (t.kind === 'player') {   // a player is picked by clicking the portrait
      const i = G.players.findIndex(p => p.name === rest), q = i >= 0 && T.targetPoint('p' + i)
      return q ? at({ x: q.x, y: q.y }) : null
    }
    const cards = [...(t.ok || [])].map(u => typeof u === 'number' ? g('findCard')(u) : null).filter(Boolean)
    let c = label.startsWith('from hand, play ') ? cards.find(c => me.hand.includes(c) && def(c).name === n) : cards.find(c => nameOf(c) === rest)
    if (c) return at(card(c))
    return null
  }
  const u = G.ui; if (!u || G.busy) return null
  if (u.mode === 'activate') {
    if (label === 'done activating') return phase()
    const ac = /^activate your corporation in (\w+)$/.exec(label)
    if (ac) {
      const d = dist(ac[1]), i = G.districts[d].corps.findIndex(c => c.owner === 0 && !c.used), q = i >= 0 && T.targetPoint('c' + d + ',' + i)
      return q ? at({ x: q.x, y: q.y }) : null
    }
    // "using X": the Activate that card X grants; otherwise one of the card's own
    const m = /^activate (.+?)(?: using (.+?))?(?: \[(.+)\])?$/.exec(label); if (!m) return null
    for (const c of g('allInPlay')()) if (c.owner === 0 && nameOf(c) === m[1]) {
      const v = T.views.get('c' + c.uid); if (!v || !v.lay) return null
      const acts = v.spec.acts || [], by = a => (/\(granted by (.+)\)$/.exec(strip(a.text)) || [])[1]
      const i = acts.findIndex(a => by(a) === m[2] && (!m[3] || strip(a.text) === m[3])), r = v.lay.acts[i]
      if (!r) return null
      const a = v.toGlobal({ x: r.x, y: r.y }), b = v.toGlobal({ x: r.x + r.w, y: r.y + r.h })
      return at(point({ x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y }, v))
    }
    const c = [...me.hand, ...me.discard, ...me.purged, ...me.classified].find(c => nameOf(c) === m[1])
    const ask = dom('#modal button', t => t.startsWith('Activate')); if (ask) return ask
    // from the discard or purge pile: the "Activate" button drawn over that pile
    if (c && (me.discard.includes(c) || me.purged.includes(c))) {
      const pill = T.layers.hud.children.find(n => n.label === 'pilepill-' + (me.discard.includes(c) ? 'discard' : 'purged'))
      // with one choice the pill activates it at once; with several it asks first
      const pile = me.discard.includes(c) ? me.discard : me.purged, choices = pile.flatMap(k => g('canZoneAct')(k, me) ? g('zoneActs')(k).filter(a => g('zoneActOK')(k, a, me)) : [])
      return pill ? at(point(pill.getBounds(), pill), choices.length > 1) : null
    }
    if (c) { const p = card(c); if (p) return { ...p, more: true } }
    return null
  }
  if (u.mode === 'vote') {
    if (label === 'done activating') return { skip: true }   // the UI ends a step with nothing left by itself
    const m = /^vote: (\d+) for President(?:, local election in (.+))?$/.exec(label); if (!m) return null
    const amt = +(document.querySelector('#vote-panel .vp-step b') || {}).textContent, want = +m[1]
    const locs = m[2] ? m[2].split(' and ').map(dist) : [], on = [...document.querySelectorAll('#vote-panel .vp-tile.on')].map(b => +b.dataset.loc)
    const off = on.find(d => !locs.includes(d)); if (off != null) return { sel: `#vote-panel .vp-tile[data-loc="${off}"]`, nth: 0, more: true }
    if (amt > want) return { sel: '#vote-panel button[data-adj="-1"]', nth: 0, more: true }
    const add = locs.find(d => !on.includes(d)); if (add != null) return { sel: `#vote-panel .vp-tile[data-loc="${add}"]`, nth: 0, more: true }
    if (amt < want) return { sel: '#vote-panel button[data-adj="1"]', nth: 0, more: true }
    return { ...phase(), commit: true }
  }
  return null
}

async function main() {
  const { chromium } = require('../../cardtests/pw.cjs')
  let dir = process.argv[2] ? path.resolve(process.argv[2]) : null
  if (!dir) {
    dir = path.join(os.tmpdir(), 'race-puzzle-build')
    execSync(`npx vite build --outDir "${dir}" --emptyOutDir --logLevel error`, { cwd: UI, stdio: 'inherit' })
  }
  const ids = process.argv.length > 3 ? process.argv.slice(3) : PUZZLES.map(p => p.id)
  const lost = JSON.parse(execFileSync(process.execPath, [__filename, '--lines', ...ids], { encoding: 'utf8', maxBuffer: 1 << 24 }).split('\n@@')[1])
  const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp' }
  const server = http.createServer((q, r) => {
    const p = decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'), f = path.join(dir, p)
    if (p === '/favicon.ico') { r.statusCode = 204; return r.end() }
    if (!f.startsWith(dir) || !fs.existsSync(f)) { r.statusCode = 404; return r.end() }
    r.setHeader('Content-Type', TYPES[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(r)
  })
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  let pass = 0, fail = 0

  async function run(id, line, expect) {
    const i = PUZZLES.findIndex(p => p.id === id)
    const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } }), pg = await ctx.newPage(), errors = []
    pg.on('pageerror', e => errors.push(e.message)); pg.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
    // the date that picks puzzle i: that many days after 1 January 2026
    await pg.clock.setFixedTime(new Date(2026, 0, 1 + i, 12))
    await pg.goto(`http://127.0.0.1:${server.address().port}/`); await pg.waitForFunction('window.__ready', null, { timeout: 90000 })
    await pg.click('#ui-tab-puzzles'); await pg.click('.dp-entry button')
    await pg.waitForFunction(() => RACE.G && RACE.G.ui.mode === 'activate' && !RACE.G.busy, null, { timeout: 60000 })
    const problems = []
    if (await pg.evaluate(() => RACE.G.puzzle) !== id) problems.push('another puzzle was loaded')
    for (const label of line) {
      let done = false, last = ''
      for (let k = 0; k < 40 && !done; k++) {
        await pg.waitForTimeout(450)
        const hit = await pg.evaluate(find, label)
        if (!hit) continue
        if (hit.over) break
        if (hit.differs) { problems.push(`"${label}": ${hit.differs}`); break }
        if (hit.skip) { done = true; break }
        // click only what has stopped moving
        const now = JSON.stringify([hit.sel, hit.nth, Math.round(hit.x), Math.round(hit.y)])
        if (now !== last) { last = now; continue }
        if (hit.commit) await pg.waitForTimeout(600)   // "Commit votes" ignores a press while it is new
        if (hit.sel) await pg.locator(hit.sel).nth(hit.nth).click({ timeout: 5000 })
        else await pg.mouse.click(hit.x, hit.y)
        done = !hit.more; last = ''
        // "done activating" may first ask about unused activations
        if (done && label === 'done activating') { await pg.waitForTimeout(300); const end = pg.locator('#modal button:text("End step")'); if (await end.count()) await end.click() }
      }
      if (!done) { problems.push(`could not do "${label}" in the UI`); break }
    }
    const end = await pg.waitForSelector('#dp-over h2', { timeout: 8000 }).then(h => h.textContent()).catch(() => null)
    if (end !== expect) {
      problems.push(`ended with ${end || 'no end box'}`)
      problems.push(await pg.evaluate(() => JSON.stringify({ mode: RACE.G.ui.mode, phase: RACE.G.phase, resp: !!RACE.G.resp, target: RACE.G.target && [RACE.G.target.kind, RACE.G.target.title], modal: document.getElementById('modal').hidden ? '' : document.getElementById('modal').textContent.slice(0, 150), vp: RACE.G.players.map(p => p.vp), log: RACE.G.log.slice(0, 6) })))
      await pg.screenshot({ path: path.join(os.tmpdir(), `race-puzzle-${id}.png`) })
    }
    problems.push(...errors.slice(0, 3))
    await ctx.close()
    const kinds = KINDS.filter(([, re]) => line.some(l => re.test(l))).map(k => k[0])
    if (problems.length) { fail++; console.log('FAIL', id, expect, kinds.join('+'), '\n     ' + problems.join('\n     ') + '\n     line: ' + JSON.stringify(line)) }
    else { pass++; console.log('ok  ', id, '->', expect, kinds.length ? `(${kinds.join(', ')})` : '') }
  }

  try {
    for (const id of ids) {
      await run(id, PUZZLES.find(p => p.id === id).solution, 'Solved!')
      if (lost[id]) await run(id, lost[id], 'Not this time')
      else console.log('--  ', id, 'no losing line found by random play')
    }
  } finally {
    console.log(`\n${pass} passed, ${fail} failed`); await browser.close(); server.close(); process.exitCode = fail ? 1 : 0
  }
}

module.exports = { find }   // puzzle-random.cjs clicks the same way
if (require.main === module) {
  if (process.argv[2] === '--lines') losingLines(process.argv.slice(3))
  else main().catch(e => { console.error(e); process.exit(1) })
}
