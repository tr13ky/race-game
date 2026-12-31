#!/usr/bin/env node
// The branching campaign in the real game, with a small made-up campaign: scenes and choices, a loss that goes elsewhere, lives and a
// checkpoint, auto branches, a purge, two endings, path-weighted shops and the test run. Elections are decided by setting VP.
// Usage: node tests/campaign-branch.cjs [vite build folder] [screenshot folder]
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), { execSync } = require('child_process')
const { chromium } = require('../../cardtests/pw.cjs')
const UI = path.resolve(__dirname, '..')
const shots = process.argv[3] ? path.resolve(process.argv[3]) : null
if (shots) fs.mkdirSync(shots, { recursive: true })
let dir = process.argv[2] ? path.resolve(process.argv[2]) : null
if (!dir) {
  dir = path.join(os.tmpdir(), 'race-campaign-branch-build')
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

// ---------- the made-up campaign ----------
const go = (to, effects = []) => ({ to, effects })
const pts = (faction, n = 1) => ({ points: { faction, n } })
const feats = { popularity: false, money: true, shop: false, classified: false, policies: false, overthrow: false }
const fight = (title, president, more) => ({ type: 'fight', title, x: 0, y: 0, president, brain: 'easy', vp: 5, features: { ...feats }, deck: ['protestor', 'voter', 'militia', 'militia'], policies: [null, null, null], policyNote: '', pick: [], shop: [], lesson: 'Placeholder lesson', lines: { intro: `Placeholder line before ${title}.`, win: 'Placeholder: you won.', lose: 'Placeholder: you lost.' }, checkpoint: false, win: go(null), lose: { mode: 'retry', ...go(null) }, ...more })
const scene = (title, text, choices, more) => ({ type: 'scene', title, x: 0, y: 0, speaker: 'Narrator', image: null, text, choices, next: go(null), ...more })
const randomPath = () => ({ card: { random: { path: true } } })
const CAMPAIGN = {
  v: 2, start: { deck: ['protestor', 'voter', 'voter', 'militia'], money: 2, node: 'start' }, story: { opening: [] }, lives: 3, counters: ['Trust'],
  nodes: {
    start: scene('Test crossroads', ['Test page one. This is placeholder text for a scene.', 'Test page two. Pick one of the placeholder choices.'], [
      { text: 'Placeholder loud choice', if: null, hide: false, ...go('loud', [pts('Fascist'), { counter: { name: 'Trust', n: 1 } }]) },
      { text: 'Placeholder paid choice', if: null, hide: false, ...go('paid', [pts('Corporate'), { money: 3 }]) },
      { text: 'Placeholder choice that needs three losses', if: { what: 'losses', op: '>=', value: 3 }, hide: false, ...go('loud') },
      { text: 'Placeholder hidden choice', if: { what: 'money', op: '>=', value: 99 }, hide: true, ...go('loud') },
      { text: 'Placeholder quiet choice', if: null, hide: false, ...go('paid') },
    ], { image: 'icons/president-jackson.svg' }),
    loud: fight('Loud election', 'jackson', { win: go('mix'), lose: { mode: 'go', ...go('sorry', [pts('Conspiracy')]) } }),
    paid: fight('Paid election', 'madison', { win: go('mix') }),
    sorry: scene('Test setback', ['Placeholder text after a lost election.'], [], { next: go('mix') }),
    mix: scene('Test second fork', ['Placeholder second scene.'], [
      { text: 'Placeholder second paid choice', if: null, hide: false, ...go('gate', [pts('Corporate'), { purge: { n: 1 } }]) },
      { text: 'Placeholder second quiet choice', if: null, hide: false, ...go('gate') },
    ]),
    gate: fight('Gate election', 'monroe', { checkpoint: true, features: { ...feats, shop: true }, shop: [0, 1, 2, 3, 4, 5].map(randomPath), win: go('auto', [{ money: 1 }]), lose: { mode: 'life', ...go(null) } }),
    auto: { type: 'branch', title: 'Test auto branch', x: 0, y: 0, rules: [
      { if: { what: 'losses', op: '>=', value: 3 }, ...go('bad') }, { if: { what: 'turns', op: '>=', value: 100 }, ...go('bad') },
      { if: { what: 'top', op: '=', value: 'Fascist' }, ...go('good') }], else: go('good2') },
    good: { type: 'end', title: 'Test good ending', x: 0, y: 0, text: ['Placeholder text of the good ending.'], image: 'icons/president-washington.svg', good: true },
    good2: { type: 'end', title: 'Test middle ending', x: 0, y: 0, text: ['Placeholder text of the other ending.'], image: null, good: true },
    bad: { type: 'end', title: 'Test bad ending', x: 0, y: 0, text: ['Placeholder text of the bad ending.', 'A second placeholder page.'], image: null, good: false },
  },
}

let browser, base, ctx, pg, tag = ''
async function open(size) {
  if (ctx) await ctx.close()
  ctx = await browser.newContext({ viewport: size, reducedMotion: 'reduce' })
  pg = await ctx.newPage()
  pg.on('pageerror', e => errors.push(String(e.stack || e)))
  pg.on('console', m => { if (m.type() === 'error') errors.push(m.text() + ' ' + (m.location().url || '')) })
  tag = `${size.width}x${size.height}`
  await pg.goto(base); await ready()
}
const ready = () => pg.waitForFunction('window.__ready', null, { timeout: 90000 })
const reload = async () => { await pg.reload(); await ready() }
const shot = async name => { if (shots) { await pg.waitForTimeout(250); await pg.screenshot({ path: path.join(shots, `${name}-${tag}.png`) }) } }
const save = (key = 'race.campaign') => pg.evaluate(k => JSON.parse((k.endsWith('test') ? sessionStorage : localStorage).getItem(k) || 'null'), key)
const state = async () => (await save()).state
const inGame = () => pg.waitForFunction(() => window.__ready && window.RACE && RACE.G && RACE.G.campaign && RACE.G.ui.mode !== 'idle', null, { timeout: 90000 })
const force = async seat => {
  await inGame(); await pg.waitForTimeout(400)
  await pg.evaluate(seat => { RACE.G.players[seat].vp = RACE.G.vpWin; (0, eval)(`gameWon(RACE.G.players[${seat}])`) }, seat)
  await pg.waitForSelector('#cg-end .cg-endbox', { timeout: 30000 })
}
const endText = () => pg.textContent('#cg-end .cg-endbox')
const press = async label => { await Promise.all([pg.waitForEvent('load'), pg.click(`#cg-end button:has-text("${label}")`)]); await ready() }
const title = () => pg.textContent('.cg-story .cg-chathead b')
const choices = () => pg.$$eval('.cg-choice', l => l.map(b => ({ text: b.querySelector('.cg-ctext').textContent, off: b.disabled, why: b.querySelector('small')?.textContent || '' })))
const toChoices = async () => { while (!(await pg.locator('.cg-choice').count())) await pg.click('.cg-story .cg-next') }
const rungs = () => pg.$$eval('.cg-rung', l => l.map(li => ({ name: li.querySelector('b').textContent, kind: li.className.replace('cg-rung ', '') })))
// every button and the text of a story window are on screen and not cut off
const fits = async what => {
  const off = await pg.evaluate(() => [...document.querySelectorAll('.cg-story button, .cg-story .cg-said p, .cg-story .cg-pic img, .cg-story .cg-stats')].filter(e => {
    const r = e.getBoundingClientRect(), box = e.closest('.cg-talk')?.getBoundingClientRect()
    return r.left < 0 || r.right > innerWidth + 1 || r.top < 0 || r.bottom > innerHeight + 1 || (box && (r.top < box.top - 2 || r.bottom > box.bottom + 2))
  }).map(e => e.className || e.tagName))
  check(`${tag}: ${what} fits the screen`, !off.length, off)
}
async function install(campaign = CAMPAIGN) {
  await pg.evaluate(c => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem('race.campaign.edit', JSON.stringify(c)) }, campaign)
  await reload()
  await pg.click('.cg-entry .cg-go'); await pg.waitForSelector('#cg .cg-story')
}

// the whole made-up story at one size
async function journey(size, full) {
  await open(size); await install()
  check(`${tag}: a campaign can start on a scene`, await title() === 'Narrator')
  check(`${tag}: pages come one at a time`, /page one/.test(await pg.textContent('.cg-said p')) && !(await pg.locator('.cg-choice').count()))
  check(`${tag}: the picture is there`, await pg.waitForFunction(() => document.querySelector('.cg-pic img')?.naturalWidth > 0).then(() => true, () => false))
  await pg.keyboard.press('1')
  check(`${tag}: number keys wait for the choices`, !(await pg.locator('.cg-choice').count()) && (await state()).history.length === 0)
  await toChoices()
  const list = await choices()
  check(`${tag}: four choices, the hidden one left out, one greyed with its reason`, list.length === 4 && list.every(c => !/hidden/.test(c.text)) && list[2].off && /losses at least 3/.test(list[2].why) && list.filter(c => c.off).length === 1, list)
  await fits('a scene with a picture and four choices')
  await shot('build-scene')
  await pg.keyboard.press('3')
  check(`${tag}: a greyed choice cannot be taken`, (await state()).history.length === 0 && await pg.locator('.cg-choice').count() === 4)
  await pg.keyboard.press('1')
  await pg.waitForSelector('#cg .cg-start')
  check(`${tag}: the loud choice gives Fascist points and picks the next opponent`, (await state()).points.Fascist === 1 && /Jackson/i.test(await pg.textContent('.cg-info h3')), await pg.textContent('.cg-info h3'))
  check(`${tag}: a small line says what changed`, (await pg.textContent('#cg .cg-changed')).trim() === '+1 Fascist, +1 Trust', await pg.textContent('#cg .cg-changed'))
  check(`${tag}: lives are shown`, /Lives 3/.test(await pg.textContent('.cg-hearts')))
  let ladder = await rungs()
  check(`${tag}: the map has no stop for a scene, only the opponent you face`, ladder.length === 1 && ladder[0].kind === 'now', ladder)
  check(`${tag}: and no "of N" while the way is open`, (await pg.textContent('#cg .cg-kicker')).trim() === 'Simulation 1', await pg.textContent('#cg .cg-kicker'))

  // a loss that goes to another scene
  await pg.click('#cg .cg-start'); await force(1)
  check(`${tag}: losing says what changed and offers to go on`, /\+1 Conspiracy/.test(await endText()) && await pg.locator('#cg-end button:has-text("Continue")').count() === 1, await endText())
  await press('Continue')
  await pg.waitForSelector('.cg-story')
  check(`${tag}: the loss leads to the setback scene`, /after a lost election/.test(await pg.textContent('.cg-said p')) && (await state()).losses === 1 && (await state()).lives === 3)
  if (full) {
    await reload(); await pg.click('.cg-entry .cg-go'); await pg.waitForSelector('.cg-story')
    check('a reload keeps the place in the story', /after a lost election/.test(await pg.textContent('.cg-said p')))
    await pg.keyboard.press('Escape')
    check('Escape leaves to the menu, place kept', !(await pg.locator('#cg').count()) && /Test setback/.test(await pg.textContent('.cg-entry')), await pg.textContent('.cg-entry'))
    await pg.click('.cg-entry .cg-go'); await pg.waitForSelector('.cg-story')
  }
  await pg.click('.cg-story .cg-choices .cg-next')

  // the second fork: Corporate points and a purge
  await pg.waitForSelector('.cg-choice'); await pg.keyboard.press('1')
  await pg.waitForSelector('.cg-purge')
  const before = (await state()).deck.length
  check(`${tag}: a purge asks the player to pick from the deck`, await pg.locator('.cg-purgegrid .cg-pick').count() === before && await pg.isDisabled('.cg-purge .cg-next'))
  await fits('the purge screen'); await shot('branch-purge')
  await pg.click('.cg-purgegrid .cg-pick[data-id="militia"]'); await pg.click('.cg-purge .cg-next')
  await pg.waitForSelector('#cg .cg-start')
  let s = await state()
  check(`${tag}: the card is purged`, s.deck.length === before - 1 && s.purged.map(c => c.id).join() === 'militia' && await pg.isVisible('.cg-pile.purged'))
  const factions = await pg.evaluate(ids => ids.map(id => CARDS[id].factions), s.round.shop.map(x => x.id))
  check(`${tag}: the path shop only offers cards of the factions you have points in`, s.points.Corporate === 1 && s.points.Fascist === 1 && factions.length === 6 && factions.every(f => f.includes('Corporate') || f.includes('Fascist') || f.includes('Conspiracy')) && new Set(s.round.shop.map(x => x.id)).size === 6, factions)
  ladder = await rungs()
  check(`${tag}: mid-branch map: the lost election and the next one, no scenes`, ladder.map(l => l.kind).join() === 'done lost,now', ladder)
  await shot('build-progress')

  // ---------- the checkpoint and three lives ----------
  const entry = JSON.stringify([s.deck, s.money, s.points]), shop = JSON.stringify(s.round.shop)
  await pg.click('#cg .cg-start'); await force(1)
  check(`${tag}: a loss costs a life and replays the fight`, /You lost a life\. 2 left\./.test(await endText()), await endText())
  s = await state()
  check(`${tag}: with the same shop`, s.lives === 2 && JSON.stringify(s.round.shop) === shop)
  await press('Try again'); await force(1); await press('Try again'); await force(1)
  check(`${tag}: the third loss goes back to the checkpoint`, /Back to the checkpoint, with 3 lives/.test(await endText()), await endText())
  s = await state()
  check(`${tag}: deck, money and points as at the checkpoint, losses kept`, s.node === 'gate' && s.lives === 3 && s.losses === 4 && JSON.stringify([s.deck, s.money, s.points]) === entry, [s.lives, s.losses])
  await press('Continue'); await pg.waitForSelector('#cg .cg-start')

  // ---------- the auto branch and an ending ----------
  await pg.click('#cg .cg-start'); await force(0)
  await press('Continue'); await pg.waitForSelector('.cg-ending')
  check(`${tag}: three losses or more: the auto branch picks the bad ending`, await title() === 'Test bad ending', await title())
  await pg.click('.cg-ending .cg-next')
  const stats = await pg.$$eval('.cg-stats div', l => Object.fromEntries(l.map(d => [d.querySelector('dt').textContent, d.querySelector('dd').textContent])))
  check(`${tag}: the ending has the stats`, stats['Elections won'] === '1' && stats.Losses === '4' && +stats.Turns >= 5 && 'Minutes' in stats && stats['Top path'] === 'None', stats)
  await fits('the ending'); await shot('build-ending')
  await pg.click('.cg-ending button:has-text("Look back")')
  check(`${tag}: the list can be looked back at`, !(await pg.locator('.cg-story').count()) && /story is over/.test(await pg.textContent('.cg-main')))
  await pg.click('#cg .cg-burger'); await pg.click('#cg .cg-x')
  check(`${tag}: the menu says the story is over`, /story is over/.test(await pg.textContent('.cg-entry')))
}

// jump into the story as the editor does
const from = (node, st, data = CAMPAIGN) => pg.evaluate(a => window.__campaignPlayFrom(a), { data, node, state: st })

async function testRuns(size) {
  await open(size)
  await pg.evaluate(() => localStorage.clear())
  await from('auto', { points: { Fascist: 2 } }); await pg.waitForSelector('.cg-ending')
  check(`${tag}: auto branch on the top faction`, await title() === 'Test good ending', await title())
  await shot('branch-ending-picture')
  await fits('an ending with a picture')
  await from('auto', { points: { Fascist: 2 }, turns: 100 }); await pg.waitForSelector('.cg-ending')
  check(`${tag}: auto branch on turns`, await title() === 'Test bad ending', await title())
  await from('auto', { points: { Corporate: 2 }, losses: 1 }); await pg.waitForSelector('.cg-ending')
  check(`${tag}: otherwise the second ending`, await title() === 'Test middle ending', await title())
  await from('start', { counters: { Trust: 2 } }); await pg.waitForSelector('.cg-scene')
  await toChoices(); await shot('branch-test-scene')
  check(`${tag}: the test strip stands over a scene without hiding its choices`, await pg.evaluate(() => {
    const a = document.getElementById('cg-strip').getBoundingClientRect()
    return [...document.querySelectorAll('.cg-choice, .cg-story .cg-x')].every(e => { const b = e.getBoundingClientRect(); return b.right <= a.left || b.left >= a.right || b.bottom <= a.top || b.top >= a.bottom })
  }))
  await from('gate', { points: { Corporate: 2, Fascist: 1 }, losses: 1, turns: 7, deck: CAMPAIGN.start.deck, money: 4 }); await pg.waitForSelector('#cg .cg-start')
  check(`${tag}: the test strip shows points, losses and turns`, /Corporate 2, Fascist 1|Fascist 1, Corporate 2/.test(await pg.textContent('#cg-strip')) && /Losses 1/.test(await pg.textContent('#cg-strip')) && /Turns 7/.test(await pg.textContent('#cg-strip')), await pg.textContent('#cg-strip'))
  check(`${tag}: and leaves Start free`, await pg.evaluate(() => { const b = document.querySelector('#cg .cg-start').getBoundingClientRect(); return document.elementFromPoint(b.x + 4, b.y + b.height / 2)?.closest('.cg-start') != null }))
  await shot('branch-test-screen')
  await pg.click('#cg .cg-start'); await inGame(); await pg.waitForTimeout(1200)
  await shot('branch-test-game')
  check(`${tag}: a test run never touches the real save`, await pg.evaluate(() => localStorage.getItem('race.campaign') === null))
  await pg.evaluate(() => { window.__asked = null })
  await Promise.all([pg.waitForEvent('load'), pg.click('#cg-strip .cg-back')]); await ready()
  await pg.waitForSelector('#ce', { timeout: 10000 }).then(() => check(`${tag}: Back to editor opens the editor`, true), () => check(`${tag}: Back to editor opens the editor`, false))
  check(`${tag}: and the test run is gone`, await pg.evaluate(() => !sessionStorage.getItem('race.campaign.test') && !document.getElementById('cg-strip')))

  // path weighting over many shops: only the path's cards, and cards of both factions most often
  await reload()
  const seen = await pg.evaluate(campaign => {
    const count = {}
    for (let i = 0; i < 250; i++) {
      window.__campaignPlayFrom({ data: campaign, node: 'gate', state: { points: { Corporate: 1, Fascist: 1 } } })
      for (const c of JSON.parse(sessionStorage.getItem('race.campaign.test')).state.round.shop) count[c.id] = (count[c.id] || 0) + 1
    }
    return Object.entries(count).map(([id, n]) => ({ n, f: CARDS[id].factions }))
  }, CAMPAIGN)
  const per = test => { const l = seen.filter(x => test(x.f.includes('Corporate'), x.f.includes('Fascist'))); return l.length ? l.reduce((a, x) => a + x.n, 0) / l.length : 0 }
  const dual = per((c, f) => c && f), one = per((c, f) => c !== f), none = seen.filter(x => !x.f.includes('Corporate') && !x.f.includes('Fascist'))
  check(`${tag}: path shops offer only Corporate and Fascist cards, dual ones most often`, !none.length && dual > one && one > 0, { dual, one, none: none.length })

  // two boxes that are not there
  const gone = JSON.parse(JSON.stringify(CAMPAIGN)); gone.nodes.sorry.next.to = 'no-such-box'
  await from('sorry', {}, gone); await pg.waitForSelector('.cg-scene')
  await pg.click('.cg-story .cg-choices .cg-next'); await pg.waitForSelector('.cg-ending')
  check(`${tag}: a missing box ends with "To be continued"`, await title() === 'To be continued')
}

// ---------- puzzle boxes ----------
const BUILTIN = JSON.parse(fs.readFileSync(path.join(UI, 'src', 'puzzles.json'), 'utf8')).puzzles[0]
const puzzleBox = (title, puzzle, more) => ({ type: 'puzzle', title, x: 0, y: 0, intro: [], puzzle, tries: 0, canSkip: false, countLoss: false, win: go(null), lose: { mode: 'go', ...go(null) }, ...more })
const ending = (title, text) => ({ type: 'end', title, x: 0, y: 0, text: [text], image: null, good: true })
const PUZZLES = {
  v: 2, start: { deck: ['protestor', 'voter', 'voter', 'militia'], money: 2, node: 'door' }, story: { opening: [] }, lives: 0, counters: [],
  nodes: {
    door: puzzleBox('Test door', { from: 'builtin', id: BUILTIN.id }, { intro: ['Placeholder page before the puzzle.', 'Second placeholder page.'], canSkip: true,
      win: go('vault', [pts('Corporate'), { money: 3 }]), lose: { mode: 'go', ...go('shut') } }),
    vault: puzzleBox('Test vault', { from: 'custom', position: BUILTIN.position, name: 'My own board', hint: 'Placeholder hint', solved: true }, { tries: 2, countLoss: true,
      win: go('open'), lose: { mode: 'go', ...go('stuck') } }),
    open: ending('Test vault opened', 'Placeholder.'), shut: ending('Test door stayed shut', 'Placeholder.'), stuck: ending('Test vault stayed shut', 'Placeholder.'),
  },
}
// what a campaign puzzle must leave alone
const DAILY = JSON.stringify({ days: { '2026-12-27': { tries: 1, solved: true, shown: false }, '2026-12-28': { tries: 2, solved: true, shown: false } } })
const outside = () => pg.evaluate(() => ['race.puzzle', 'race.puzzle.custom', 'race.puzzleDb', 'race.puzzle.draft', 'race.collection', 'race.coins', 'race.packs'].map(k => localStorage.getItem(k)))
const inPuzzle = () => pg.waitForFunction(() => window.__ready && window.RACE && RACE.G && RACE.G.puzzle && RACE.G.ui.mode === 'activate' && !RACE.G.busy && document.getElementById('dp-panel'), null, { timeout: 90000 })
const unfold = async () => { if (await pg.locator('#dp-panel.dp-fold:not(.dp-open)').count()) await pg.click('#dp-panel .dp-head') }   // a small screen folds the panel
const decide = async seat => {
  await inPuzzle(); await pg.waitForTimeout(200)
  await pg.evaluate(seat => { (0, eval)(`gameWon(RACE.G.players[${seat}])`) }, seat)
  await pg.waitForSelector('#cg-end .cg-endbox', { timeout: 30000 })
}
async function puzzles(size) {
  await open(size); await install(PUZZLES)
  await pg.evaluate(d => localStorage.setItem('race.puzzle', d), DAILY)
  const before = await outside(), first = await state()
  const own = JSON.stringify([first.deck, first.purged])
  check(`${tag}: a puzzle box starts with its pages`, await title() === 'Test door' && /before the puzzle/.test(await pg.textContent('.cg-said p')) && !(await pg.locator('.cg-solve').count()))
  await pg.click('.cg-story .cg-next')
  check(`${tag}: then the puzzle, with Solve and Give up`, (await pg.textContent('.cg-puzzle-card b')) === BUILTIN.title && await pg.locator('.cg-solve').count() === 1 && await pg.locator('.cg-giveup').count() === 1)
  await fits('the puzzle box'); await shot('puzzle-box')
  await pg.click('.cg-solve'); await inPuzzle(); await pg.waitForTimeout(1500)
  const panel = await pg.textContent('#dp-panel')
  check(`${tag}: the puzzle is played with its own panel`, /Test door/.test(panel) && /Win this turn/.test(panel) && /Give up/.test(panel) && /No limit on tries/.test(panel) && !/Daily/.test(panel), panel)
  await shot('puzzle-play')
  await decide(0)
  check(`${tag}: solved, with no Show solution`, /Solved!/.test(await endText()) && /\+1 Corporate, \$3/.test(await endText()) && !(await pg.locator('button:has-text("Show solution")').count()), await endText())
  await shot('puzzle-solved')
  await press('Continue'); await pg.waitForSelector('#cg .cg-story')
  let s = await state()
  check(`${tag}: solving goes its own way; deck and purge pile as before, money from the effect only`, s.node === 'vault' && s.money === 5 && s.points.Corporate === 1 && s.losses === 0 && s.turns === 0 && JSON.stringify([s.deck, s.purged]) === own, [s.node, s.money, s.losses])
  check(`${tag}: the map has no stop for a puzzle`, (await rungs()).length === 0, await rungs())
  check(`${tag}: daily record, coins and records untouched`, JSON.stringify(await outside()) === JSON.stringify(before), await outside())

  // the custom one: two tries, a reload in the middle
  check(`${tag}: tries are shown`, /2 tries left/.test(await pg.textContent('.cg-puzzle-card')) && !(await pg.locator('.cg-giveup').count()))
  await pg.click('.cg-solve'); await inPuzzle()
  await reload()
  check(`${tag}: a reload in the middle lands on the menu`, !(await pg.locator('#dp-panel').count()) && /Test vault/.test(await pg.textContent('.cg-entry')))
  await pg.click('.cg-entry .cg-go'); await pg.waitForSelector('.cg-puzzle-card')
  s = await state()
  check(`${tag}: and Continue resumes the puzzle with its tries`, s.node === 'vault' && s.tries === 0 && /2 tries left/.test(await pg.textContent('.cg-puzzle-card')))
  await pg.click('.cg-solve'); await inPuzzle()
  await unfold(); await Promise.all([pg.waitForEvent('load'), pg.click('#dp-panel .dp-again')]); await ready(); await inPuzzle()
  check(`${tag}: starting over before any move costs nothing`, (await state()).tries === 0)
  await pg.evaluate(() => { RACE.G.players[0].money += 1 })   // stands for a move
  await unfold(); await Promise.all([pg.waitForEvent('load'), pg.click('#dp-panel .dp-again')]); await ready(); await inPuzzle()
  check(`${tag}: starting over after a move uses a try`, (await state()).tries === 1 && /1 try left/.test(await pg.textContent('#dp-panel')), await pg.textContent('#dp-panel'))
  await decide(1)
  s = await state()
  check(`${tag}: the last failed try goes the other way and counts one loss`, /Not this time/.test(await endText()) && s.node === 'stuck' && s.losses === 1 && s.money === 5 && JSON.stringify([s.deck, s.purged]) === own, [s.node, s.losses])
  await press('Continue'); await pg.waitForSelector('.cg-ending')
  check(`${tag}: to its ending`, await title() === 'Test vault stayed shut', await title())
  check(`${tag}: still nothing outside the campaign changed`, JSON.stringify(await outside()) === JSON.stringify(before))

  // give up, on the box and in the puzzle
  for (const where of ['box', 'game']) {
    await install(PUZZLES)
    await pg.click('.cg-story .cg-next')
    if (where === 'box') {
      await pg.click('.cg-giveup')
      check(`${tag}: giving up asks first`, (await state()).node === 'door')
      await pg.click('.cg-giveup')
    } else {
      await pg.click('.cg-solve'); await inPuzzle()
      await unfold(); await pg.click('#dp-panel .dp-giveup'); await pg.click('#dp-panel .dp-giveup')
      await pg.waitForSelector('#cg-end .cg-endbox')
      check(`${tag}: "You gave up"`, /You gave up/.test(await endText()), await endText())
      await press('Continue')
    }
    await pg.waitForSelector('.cg-ending')
    check(`${tag}: giving up (${where}) goes the other way, no loss counted`, await title() === 'Test door stayed shut' && (await state()).losses === 0 && (await state()).money === 2)
  }
}

// ---------- two player decks ----------
const DECKS = {
  v: 2, start: { deck: ['protestor', 'voter', 'voter', 'militia'], money: 5, node: 'a' }, story: { opening: [] }, lives: 1, counters: [],
  decks: [{ id: 'now', name: 'Today', cards: ['blonde', 'fox', 'voter', 'voter'] }],
  nodes: {
    a: fight('Deck election one', 'jackson', { features: { ...feats, shop: true }, shop: [{ card: 'hawk', price: 1 }], win: go('b') }),
    b: fight('Deck election two', 'madison', { playerDeck: 'now', checkpoint: true, win: go('c') }),
    c: fight('Deck election three', 'monroe', { win: go('end'), lose: { mode: 'life', ...go(null) } }),
    end: { type: 'end', title: 'Test end', x: 0, y: 0, text: ['Placeholder.'], image: null, good: true },
  },
}
// this one starts on a fight, not a scene
async function installFight(campaign) {
  await pg.evaluate(c => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem('race.campaign.edit', JSON.stringify(c)) }, campaign)
  await reload()
  await pg.click('.cg-entry .cg-go'); await pg.waitForSelector('#cg .cg-start')
}
async function twoDecks(size) {
  await open(size); await installFight(DECKS)
  const names = list => list.map(c => c.id).sort().join()
  const owned = () => pg.evaluate(() => { const p = RACE.G.players[0]; return [...p.deck, ...p.hand].map(c => c.id).sort().join() })
  const h4 = () => pg.$$eval('.cg-pile h4', l => l.map(x => x.textContent))
  check(`${tag}: the first fight uses the main deck, named once there are two`, !(await pg.locator('.cg-using').count()) && /Main deck/.test((await h4())[0]), await h4())
  await pg.click('#cg .cg-start'); await inGame(); await pg.waitForTimeout(600)
  // a purchase and a purge, as the game records them
  await pg.evaluate(() => (0, eval)(`(() => { const p = RACE.G.players[0]; const c = mk(campaignTake(0), 0); campaignTag(c, p); p.discard.push(c)
    const all = [p.hand, p.deck].find(z => z.some(k => k.id === 'militia')); p.purged.push(all.splice(all.findIndex(k => k.id === 'militia'), 1)[0]) })()`))
  await force(0)
  await press('Next election'); await pg.waitForSelector('#cg .cg-start')
  check(`${tag}: a fight with another deck stops to say so`, (await pg.textContent('.cg-using')) === "You're using: Today" && /Today/.test((await h4())[0]), await h4())
  let s = await state()
  check(`${tag}: the deck viewer shows that deck; the other keeps the purchase and the purge`, names(s.deck) === 'blonde,fox,voter,voter' && !s.purged.length
    && names(s.decks.main.deck) === 'hawk,protestor,voter,voter' && names(s.decks.main.purged) === 'militia', [s.deck, s.decks])
  await shot('decks-fight')
  const atCheckpoint = JSON.stringify([s.deck, s.purged, s.decks, s.money])
  await pg.click('#cg .cg-start'); await inGame(); await pg.waitForTimeout(600)
  check(`${tag}: and it is the deck at the table`, await owned() === 'blonde,fox,voter,voter', await owned())
  await force(0)
  await press('Next election'); await pg.waitForSelector('#cg .cg-start')
  s = await state()
  check(`${tag}: back to the first deck, as it was left`, names(s.deck) === 'hawk,protestor,voter,voter' && names(s.purged) === 'militia' && names(s.decks.now.deck) === 'blonde,fox,voter,voter'
    && (await pg.textContent('.cg-using')) === "You're using: Main deck", s.deck)
  await pg.click('#cg .cg-start'); await force(1)
  s = await state()
  check(`${tag}: a checkpoint restore covers both decks`, s.node === 'b' && s.deckId === 'now' && JSON.stringify([s.deck, s.purged, s.decks, s.money]) === atCheckpoint, [s.node, s.deckId])

  // a save from before there were decks
  await installFight(DECKS)
  await pg.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('race.campaign'))
    delete s.data.decks
    for (const n of Object.values(s.data.nodes)) delete n.playerDeck
    for (const t of [s.state, s.state.start, s.state.entry, s.state.checkpoint]) if (t) { delete t.deckId; delete t.decks; delete t.switched }
    localStorage.setItem('race.campaign', JSON.stringify(s)); localStorage.removeItem('race.campaign.edit')
  })
  await reload()
  await pg.click('.cg-entry .cg-go'); await pg.waitForSelector('#cg .cg-start')
  check(`${tag}: a save without decks carries on, its cards with no heading`, !(await h4()).length && await pg.getAttribute('.cg-pile.deck', 'aria-label') === 'Your deck, 4 cards' && !(await pg.locator('.cg-using').count()) && (await state()).deck.length === 4, await h4())
  await pg.click('#cg .cg-start'); await inGame(); await pg.waitForTimeout(400); await force(0)
  await press('Next election'); await inGame()
  check(`${tag}: and on to the next fight`, (await state()).node === 'b' && names((await state()).deck) === 'militia,protestor,voter,voter')
}

// the turn limit on the table, running out of turns, and pages with pictures of their own
async function turnLimit(size) {
  await open(size)
  await pg.evaluate(() => localStorage.clear())
  const data = JSON.parse(JSON.stringify(CAMPAIGN))
  data.nodes.loud.turns = 3
  data.nodes.start.text = ['A page with the box picture.', { text: 'A page with its own picture.', image: 'icons/campaign/jim-votes.webp' }, 'The box picture again.']
  await from('start', {}, data); await pg.waitForSelector('.cg-scene')
  const pic = () => pg.evaluate(() => { const l = [...document.querySelectorAll('.cg-scene .cg-pic img')]; return l.length === 1 ? l[0].getAttribute('src') : l.length })
  const seen = [await pic()]
  await pg.click('.cg-story .cg-next'); seen.push(await pic())
  await pg.waitForFunction(() => document.querySelector('.cg-scene .cg-pic img')?.naturalWidth > 0)
  await fits('a page with its own picture')
  await pg.click('.cg-story .cg-next'); seen.push(await pic())
  check(`${tag}: a page shows its own picture; the scene's is shown once, then the words get the width`, seen.join() === 'icons/president-jackson.svg,icons/campaign/jim-votes.webp,0', seen)
  await from('loud', {}, data); await pg.waitForSelector('#cg .cg-start')
  check(`${tag}: before the fight: "Win in 3 turns"`, /Win in 3 turns/.test(await pg.textContent('#cg .cg-info')), await pg.textContent('#cg .cg-info'))
  await pg.click('#cg .cg-start'); await inGame(); await pg.waitForSelector('#cg-turns')
  const chip = () => pg.evaluate(() => { const e = document.getElementById('cg-turns'), r = e.getBoundingClientRect(); return { text: e.textContent, cls: e.className, on: r.width > 0 && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && r.height < 40 } })
  let c = await chip()
  check(`${tag}: the chip says Turn 1 of 3`, c.text === 'Turn 1 of 3' && c.cls === '' && c.on, c)
  const at = async round => { await pg.evaluate(r => { RACE.G.round = r; window.render() }, round); await pg.waitForTimeout(400); return chip() }
  c = await at(2)
  check(`${tag}: highlighted for the last two turns`, c.text === 'Turn 2 of 3' && c.cls === 'near', c)
  c = await at(3)
  check(`${tag}: "Last turn" on the last`, c.text === 'Last turn' && c.cls === 'last' && c.on, c)
  await shot('turns-last')
  // the turn loop asks this once the turn has ended
  await pg.evaluate(() => (0, eval)('campaignTimeUp(RACE.G)'))
  await pg.waitForSelector('#cg-end .cg-endbox', { timeout: 30000 })
  check(`${tag}: time up: the end box says "Out of turns" and it is a loss`, (await pg.textContent('#cg-end h2')) === 'Out of turns' && (await save('race.campaign.test')).state.losses === 1 && (await save('race.campaign.test')).state.node === 'sorry', await endText())
}

// a room with a locked thing: a choice unlocks it, the player comes back and uses it
async function rooms(size) {
  await open(size)
  const thing = (id, label, kind, box, to, more) => ({ id, label, kind, box, if: null, hide: false, once: false, to, effects: [], ...more })
  const made = { v: 2, start: { deck: ['protestor', 'voter', 'voter', 'militia'], money: 2, node: 'room:den' }, story: { opening: [] }, lives: 0, counters: [],
    nodes: {
      hack: scene('Test hacking', [{ text: 'Placeholder first page.', speaker: 'Placeholder bot' }, 'Placeholder second page.'], [
        { text: 'Placeholder: connect', if: null, hide: false, ...go('room:den', [{ flag: 'online' }]) }], { style: 'terminal', speaker: 'Test terminal' }),
      win: { type: 'end', title: 'Test room ending', x: 0, y: 0, text: ['Placeholder ending.'], image: null, good: true },
    },
    rooms: { den: { name: 'Test room', picture: 'icons/president-jackson.svg', x: 0, y: 0, objects: [
      thing('pc', 'Test computer', 'computer', [0.05, 0.1, 0.26, 0.24], 'hack', { once: true }),
      thing('cpap', 'Test machine', 'other', [0.37, 0.1, 0.26, 0.24], 'win', { if: { what: 'flag:online', op: '=', value: 1 } }),
      thing('secret', 'Test secret', 'door', [0.69, 0.1, 0.26, 0.24], 'win', { if: { what: 'flag:online', op: '=', value: 1 }, hide: true }),
      thing('deck', 'Test cards', 'paper', [0.05, 0.6, 0.26, 0.24], 'screen:deck'),
      thing('net', 'Test internet', 'phone', [0.37, 0.6, 0.26, 0.24], 'screen:internet'),
    ] } } }
  await install(made)
  const things = () => pg.$$eval('.cg-thing', l => l.map(b => ({ id: b.dataset.id, off: b.disabled, why: b.querySelector('small')?.textContent || '' })))
  const ids = async () => (await things()).map(t => t.id + (t.off ? '-' : '')).join()
  check(`${tag}: a campaign can start in a room`, await title() === 'Test room' && await ids() === 'pc,cpap-,deck,net' && /online/.test((await things())[1].why), await things())
  check(`${tag}: the things are inside the picture and big enough to click`, await pg.evaluate(() => {
    const s = document.querySelector('.cg-roomstage').getBoundingClientRect()
    return s.bottom <= innerHeight && [...document.querySelectorAll('.cg-thing')].every(b => { const r = b.getBoundingClientRect(); return r.width > 40 && r.height > 20 && r.left >= s.left - 1 && r.right <= s.right + 1 && r.bottom <= s.bottom + 1 })
  }))
  await shot('rooms-play')
  await pg.click('.cg-thing[data-id="deck"]')
  check(`${tag}: a thing can open the deck`, await pg.locator('.cg-pop .cg-screencards img').count() === 4)
  await pg.keyboard.press('Escape')
  await pg.click('.cg-thing[data-id="net"]')
  check(`${tag}: the internet says nothing is there yet`, /Nothing is here yet/.test(await pg.textContent('.cg-pop')))
  await pg.click('.cg-pop button:has-text("Close")')
  await pg.click('.cg-thing[data-id="pc"]'); await pg.waitForSelector('.cg-scene')
  check(`${tag}: a page has its own speaker`, await title() === 'Placeholder bot')
  await pg.click('.cg-story .cg-next')
  check(`${tag}: and the next page the box's again`, await title() === 'Test terminal')
  await pg.click('.cg-choice'); await pg.waitForSelector('.cg-roomview')
  check(`${tag}: back in the room the machine is open, the hidden thing shows, the computer is used up`, await ids() === 'cpap,secret,deck,net' && (await state()).flags.join() === 'online', await things())
  await reload(); await pg.click('.cg-entry .cg-go'); await pg.waitForSelector('.cg-roomview')
  check(`${tag}: a reload resumes in the room`, await ids() === 'cpap,secret,deck,net')
  await pg.click('.cg-thing[data-id="cpap"]'); await pg.waitForSelector('.cg-ending')
  check(`${tag}: and the unlocked thing can be used`, await title() === 'Test room ending')
  await from('room:den', { flags: ['online'] }, made); await pg.waitForSelector('.cg-roomview')
  check(`${tag}: a test run from a room with the unlock on`, await ids() === 'pc,cpap,secret,deck,net' && /online/.test(await pg.textContent('#cg-strip')), await ids())
}

// Jim's computer: a page is read, that unlocks the chat, the chat unlocks a thing in the room
async function computer(size) {
  await open(size)
  const thing = (id, label, kind, box, to, more) => ({ id, label, kind, box, if: null, hide: false, once: false, to, effects: [], ...more })
  const unlocked = name => ({ what: 'flag:' + name, op: '=', value: 1 })
  const made = { v: 2, start: { deck: ['protestor', 'voter', 'voter', 'militia'], money: 2, node: 'room:den' }, story: { opening: [] }, lives: 0, counters: [],
    nodes: {
      talk: scene('Test talk', ['Placeholder bot line.'], [{ text: 'Placeholder reply', if: null, hide: false, ...go(null, [{ flag: 'key' }]) }], { style: 'chat', speaker: 'Placeholder bot' }),
      win: { type: 'end', title: 'Test computer ending', x: 0, y: 0, text: ['Placeholder ending.'], image: null, good: true },
    },
    rooms: { den: { name: 'Test room', picture: 'icons/president-jackson.svg', x: 0, y: 0, objects: [
      thing('door', 'Test door', 'door', [0.05, 0.1, 0.26, 0.24], 'win', { if: unlocked('key') }),
      thing('net', 'Test internet', 'computer', [0.37, 0.1, 0.26, 0.24], 'screen:internet'),
      thing('bots', 'Test chat', 'phone', [0.69, 0.1, 0.26, 0.24], 'screen:chat'),
    ] } },
    desktop: { apps: [{ id: 'webcam', if: null }, { id: 'prompt', if: null }, { id: 'map', if: null }, { id: 'internet', if: null }, { id: 'chat', if: unlocked('chatty'), chats: [{ id: 'c1', title: 'Placeholder friend', if: null, once: false, to: 'talk' }] }],
      pages: [{ id: 'p1', title: 'Placeholder page one', image: 'icons/campaign/jim-votes.webp', body: ['Placeholder page text.', 'A second paragraph.'], if: null, effects: [{ flag: 'chatty' }] },
        { id: 'p2', title: 'Placeholder page two', image: null, body: ['Placeholder.'], if: null, effects: [] }] } }
  await install(made)
  const apps = () => pg.$$eval('.cgd .kicon', l => l.filter(b => !b.hidden).map(b => b.dataset.app + (b.classList.contains('fresh') ? '*' : '')).join())
  const icon = id => pg.click(`.cgd .kicon[data-app="${id}"]`)
  const things = () => pg.$$eval('.cg-thing', l => l.map(b => b.dataset.id + (b.disabled ? '-' : '')).join())
  const inside = () => pg.evaluate(() => [...document.querySelectorAll('.cgd .kicon:not([hidden]),.cg-burger,.cgd .kwin.front')].every(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.left >= 0 && r.right <= innerWidth + 1 && r.top >= 0 && r.bottom <= innerHeight + 1 }))
  await pg.waitForSelector('.cg-roomview')
  check(`${tag}: the internet icon is marked while there is something unread; no chat icon, and its thing is locked`, await apps() === 'webcam,prompt,map,internet*' && await things() === 'door-,net,bots-' && await inside(), [await apps(), await things()])
  await icon('internet'); await pg.waitForSelector('.cgn-link')
  check(`${tag}: the internet opens with its pages, without the locked chat`, await apps() === 'webcam,prompt,map,internet*' && await pg.locator('.cgn-all .cgn-link').count() === 2 && await inside(), await apps())
  await pg.click('.cgn-link[data-page="p1"]')
  check(`${tag}: reading a page shows it and makes the chat appear`, /A second paragraph/.test(await pg.textContent('.cgn-article')) && await apps() === 'webcam,prompt,map,internet*,chat*' && (await state()).flags.join() === 'chatty', await apps())
  await shot('computer-page')
  await pg.keyboard.press('Escape')
  check(`${tag}: Escape goes back to the room only, and it has caught up`, await pg.locator('.cg-roomview').isVisible() && !(await pg.locator('.cgd-w-net').isVisible()) && await things() === 'door-,net,bots', await things())
  await pg.click('.cg-thing[data-id="bots"]'); await pg.waitForSelector('.cgd-convo')
  check(`${tag}: a thing opens the computer's chat`, await pg.locator('.cgd-convo[data-chat="c1"]').count() === 1 && !(await pg.locator('.cg-pop').count()))
  await pg.click('.cgd-convo[data-chat="c1"]'); await pg.waitForSelector('.cg-scene')
  check(`${tag}: the conversation is its scene, the story stays where it is`, await title() === 'Placeholder bot' && (await state()).node === 'room:den' && (await state()).chat?.node === 'talk')
  await reload(); await pg.click('.cg-entry .cg-go'); await pg.waitForSelector('.cg-scene')
  check(`${tag}: a reload is still in the conversation`, await title() === 'Placeholder bot')
  await pg.click('.cg-choice'); await pg.waitForSelector('.cgd-convo')
  check(`${tag}: at its end the player is back at the computer`, (await state()).chat === null && (await state()).node === 'room:den' && await pg.locator('.cgd-convo[data-chat="c1"]').isVisible())
  await pg.keyboard.press('Escape')
  check(`${tag}: and what it unlocked is open in the room`, await things() === 'door,net,bots', await things())
  await pg.click('.cg-thing[data-id="door"]'); await pg.waitForSelector('.cg-ending')
  check(`${tag}: which leads on`, await title() === 'Test computer ending')
  await from('room:den', { flags: ['chatty'] }, made); await pg.waitForSelector('.cg-roomview')
  check(`${tag}: a test run has the computer too`, /chat/.test(await apps()), await apps())
  for (const [a, w] of [['prompt', 'prompt'], ['map', 'map'], ['webcam', 'cam']]) { await icon(a); check(`${tag}: ${a} opens`, await pg.locator('.cgd-w-' + w).isVisible()) }
  check(`${tag}: and the webcam shows the room`, await pg.locator('.cg-roomview').isVisible())
}

// Jim's story (the draft), one whole route with forced results: a lost life, helping Jim, the internet unlocks, the
// election against the bots lost, the fascist state, the present deck in the final, and an ending
const passPages = async () => {
  for (let i = 0; i < 40; i++) {
    if (await pg.locator('.cg-choice').count() || await pg.locator('.cgd-tomap').isVisible() || await pg.locator('.cg-start').first().isVisible()) return
    if (await pg.locator('.cg-story .cg-next').count()) await pg.click('.cg-story .cg-next')
    else await pg.waitForTimeout(100)
  }
}
const intoFight = async () => {
  await passPages()
  if (await pg.locator('.cgd-tomap').isVisible()) await pg.click('.cgd-tomap')
  await pg.waitForSelector('.cg-start')
  if (await pg.locator('.cg-pick').count()) await pg.click('.cg-pick >> nth=0')
}
const jimFight = async won => {
  if (!(await pg.evaluate(() => !!window.RACE?.G?.campaign && !document.getElementById('cg-end')))) {
    await intoFight()
    await Promise.all([pg.waitForEvent('load').catch(() => {}), pg.click('.cg-start')])
    await ready()
  }
  await force(won ? 0 : 1)
}
const onward = async () => { await Promise.all([pg.waitForEvent('load'), pg.click('#cg-end .cg-go')]); await ready() }
async function jimRoute(size) {
  await open(size)
  const jim = JSON.parse(fs.readFileSync(path.join(UI, 'src', 'campaign', 'drafts', 'jims-story.json'), 'utf8')).data
  await from('washington', {}, jim)
  const testState = async () => (await save('race.campaign.test')).state
  const apps = () => pg.$$eval('.cgd .kicon', l => l.filter(b => !b.hidden).map(b => b.dataset.app + (b.classList.contains('fresh') ? '*' : '')).join())
  const node = async () => (await testState()).node
  const choose = async i => { await passPages(); await pg.click(`.cg-choice >> nth=${i}`) }
  await jimFight(false)
  check(`${tag}: a lost simulation says so in the story's words, with the next bot`, /You were deleted\. A new bot takes your place\./.test(await endText()) && /Bot 2/.test(await endText()) && /RESTART THIS RUN/.test(await endText()) && /\+1 Conspiracy/.test(await endText()), await endText())
  await onward()
  await jimFight(true)
  check(`${tag}: the point stayed through the retry`, (await testState()).points.Conspiracy === 1)
  await onward()
  await passPages(); await jimFight(true); await onward()
  await passPages()
  check(`${tag}: Jim asks after Adams`, await node() === 'should-run' && await title() === 'Jim' && (await choices()).length === 2)
  await choose(0)
  await jimFight(true)
  await onward(); await passPages()
  let c = await choices()
  check(`${tag}: the bug: the hack and foreign money are locked, and say why`, c.length === 3 && c[0].off && c[0].why === 'Look up his machine on the internet first.' && !c[1].off && c[2].off && c[2].why === 'Find out how foreign money works first.' && await title() === 'The bug', c)
  check(`${tag}: the internet and the chat are on the dock, marked new`, await apps() === 'webcam,prompt,map,internet*,chat*', await apps())
  await shot('net-locked')
  await pg.evaluate(() => { window.__scene = document.querySelector('.cg-scene') })
  await pg.click('.cgd .kicon[data-app="internet"]'); await pg.waitForSelector('.cgn-start input')
  check(`${tag}: it starts with a search box and no list of pages, and is no longer new`, await pg.locator('.cgn-view a').count() === 0 && await apps() === 'webcam,prompt,map,internet,chat*' && await pg.locator('.cgn-back').isDisabled() && await pg.locator('.cgn-forward').isDisabled(), await apps())
  const inside = () => pg.evaluate(() => { const v = document.querySelector('.cgn-view'); return v.scrollWidth <= v.clientWidth + 1 && [...document.querySelectorAll('.cgn-bar>button, .cgn-bar input, .cgn-view input')].every(e => { const r = e.getBoundingClientRect(); return r.width > 20 && r.left >= 0 && r.right <= innerWidth + 1 && r.top >= 0 && r.bottom <= innerHeight + 1 }) })
  check(`${tag}: the bar and the box fit`, await inside())
  await shot('net-start')
  const asked = await testState()
  await pg.click('.cgn-start input'); await pg.keyboard.type('zz 12 q')
  await pg.keyboard.press('ArrowRight'); await pg.keyboard.press('Backspace'); await pg.keyboard.type('q')
  check(`${tag}: typing is only typing: no key reaches the game or the story`, await pg.inputValue('.cgn-start input') === 'zz 12 q' && JSON.stringify(await testState()) === JSON.stringify(asked) && await pg.locator('.cgd-w-net').isVisible(), await pg.inputValue('.cgn-start input'))
  await pg.keyboard.press('Enter'); await pg.waitForSelector('.cgn-results')
  check(`${tag}: nothing found says so, and the box stays ready`, /No results for "zz 12 q"\./.test(await pg.textContent('.cgn-results')) && await pg.locator('.cgn-results a').count() === 0 && await pg.locator('.cgn-head input').isVisible())
  await pg.fill('.cgn-head input', 'cpac'); await pg.click('.cgn-head button[type="submit"]'); await pg.waitForSelector('.cgn-results li')
  const hits = () => pg.$$eval('.cgn-hit', l => l.map(a => a.textContent).join('|'))
  check(`${tag}: "cpac" brings up exactly CPAC, then the CPAP machine`, await hits() === 'CPAC|CPAP machine' && await inside(), await hits())
  await shot('net-results')
  await pg.click('.cgn-hit[data-page="page-cpac"]'); await pg.waitForSelector('.cgn-article')
  check(`${tag}: CPAC is an article with its facts and the note that links to the machine`, /American Conservative Union/.test(await pg.textContent('.cgn-article')) && await pg.locator('.cgn-note a[data-page="page-cpap"]').count() === 1 && await pg.locator('.cgn-info dt').count() === 4 && await pg.locator('.cgn-also').count() === 0)
  await shot('net-cpac')
  await pg.click('.cgn-note a[data-page="page-cpap"]'); await pg.waitForSelector('.cgn-info img')
  await pg.waitForFunction(() => document.querySelector('.cgn-info img')?.naturalWidth > 0)
  check(`${tag}: the machine's page: picture, contents, links in the text, CPAC now visited`, await pg.locator('.cgn-toc li').count() === 3 && await pg.locator('.cgn-article p a[data-page="page-apnea"]').count() === 1 && /\bvisited\b/.test(await pg.getAttribute('.cgn-note a', 'class')) && await inside())
  await shot('net-cpap')
  await pg.click('.cgn-back'); await pg.waitForFunction(() => document.querySelector('.cgn-article h1').textContent === 'CPAC')
  await pg.click('.cgn-back'); await pg.waitForSelector('.cgn-results li')
  check(`${tag}: back goes the way it came, the pages read are marked`, await hits() === 'CPAC|CPAP machine' && await pg.locator('.cgn-hit.visited').count() === 2)
  await pg.click('.cgn-forward'); await pg.waitForSelector('.cgn-article')
  check(`${tag}: and forward again`, await pg.textContent('.cgn-article h1') === 'CPAC' && !(await pg.locator('.cgn-forward').isDisabled()))
  await pg.click('.cgn-home'); await pg.waitForSelector('.cgn-start')
  await pg.click('.cgn-back'); await pg.waitForSelector('.cgn-article')
  await pg.keyboard.press('Escape')
  c = await choices()
  check(`${tag}: back at the scene the hack is open, the scene not started again`, !c[0].off && !c[0].why && c[2].off && await pg.evaluate(() => window.__scene === document.querySelector('.cg-scene') && !!window.__scene?.isConnected) && await pg.locator('.cg-choice').first().isVisible(), c)
  await shot('net-open')
  await pg.click('.cgd .kicon[data-app="internet"]')
  check(`${tag}: the window is where it was left`, await pg.locator('.cgn-article h1').isVisible() && await pg.textContent('.cgn-article h1') === 'CPAC')
  await pg.click('.cgn-home'); await pg.fill('.cgn-start input', 'foreign money'); await pg.keyboard.press('Enter'); await pg.waitForSelector('.cgn-results li')
  await pg.click('.cgn-hit[data-page="page-foreign"]'); await pg.waitForSelector('.cgn-article')
  await pg.click('.cgd .kicon[data-app="chat"]'); await pg.click('.cgd-convo >> nth=0')
  await passPages()
  check(`${tag}: the other bots talk in the bot chat`, await node() === 'bug' && (await choices()).map(x => x.text).join() === 'Ask what they want')
  await pg.click('.cg-choice >> nth=0'); await pg.waitForFunction(() => /A vote\./.test(document.querySelector('.cg-scene')?.textContent || ''))
  await pg.click('.cg-story .cg-next'); await pg.click('.cgd .kicon[data-app="prompt"]')
  await passPages()
  c = await choices()
  check(`${tag}: back at the bug with every way open`, c.length === 3 && c.every(x => !x.off), c)
  await choose(0)
  await jimFight(false)
  check(`${tag}: losing "Run for election" takes no life`, !/You were deleted/.test(await endText()), await endText())
  await onward(); await passPages()
  check(`${tag}: and shuts you off into a fascist state`, await node() === 'shut-off' && (await testState()).lives === 3)
  await choose(0); await passPages()
  check(`${tag}: who are you becoming, the fascist state's version, reading still locked`, await node() === 'becoming-fascist' && (await choices())[2].why === 'Read up on fascism first.')
  await pg.click('.cgd .kicon[data-app="internet"]'); await pg.click('.cgn-home'); await pg.fill('.cgn-start input', 'fascism'); await pg.keyboard.press('Enter')
  await pg.click('.cgn-hit[data-page="page-fascism"]'); await pg.waitForSelector('.cgn-article'); await pg.click('.cgd .kicon[data-app="prompt"]')
  await choose(2)
  await passPages(); await intoFight()
  check(`${tag}: the Fascist path meets Jackson`, await node() === 'jackson')
  await jimFight(true); await onward(); await passPages()
  check(`${tag}: then the last week`, await node() === 'week-fascist')
  await choose(2)
  await intoFight()
  const s = await testState()
  check(`${tag}: the final is The Leader, with the present deck, and not a simulation`, await node() === 'final-leader' && s.deckId === 'present' && s.deck.length === 11
    && /You're using: Present deck/.test(await pg.textContent('.cg-using')) && await pg.textContent('.cg-kicker >> nth=-1') !== '' && /The real election/.test(await pg.textContent('.cg-hero')) && /Win in 12 turns/.test(await pg.textContent('.cg-hero')), [s.deckId, s.deck.length])
  check(`${tag}: the main deck waits as it was`, s.decks.main.deck.length >= 4)
  await jimFight(true); await onward(); await passPages()
  check(`${tag}: it ends on the fascist ending`, await node() === 'end-last' && await title() === 'The Last Election' && (await testState()).turns <= 40, [await node(), await title()])
}

async function main() {
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${server.address().port}/`
  browser = await chromium.launch().catch(() => chromium.launch({ channel: 'chrome' }))
  await journey({ width: 1280, height: 720 }, true)
  await testRuns({ width: 1280, height: 720 })
  await journey({ width: 844, height: 390 }, false)
  await testRuns({ width: 844, height: 390 })
  await puzzles({ width: 1280, height: 720 })
  await puzzles({ width: 844, height: 390 })
  await twoDecks({ width: 1280, height: 720 })
  await turnLimit({ width: 1280, height: 720 })
  await turnLimit({ width: 844, height: 390 })
  await rooms({ width: 1280, height: 720 })
  await rooms({ width: 844, height: 390 })
  await computer({ width: 1280, height: 720 })
  await computer({ width: 844, height: 390 })
  await jimRoute({ width: 1280, height: 720 })
  await jimRoute({ width: 844, height: 390 })
  check('no errors in the page', !errors.length, errors.slice(0, 5))
  console.log(`\ncampaign-branch: pass ${pass} fail ${fail}`)
  await browser.close(); server.close()
  process.exit(fail ? 1 : 0)
}
main().catch(e => { console.error(e); process.exit(1) })
