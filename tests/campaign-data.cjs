#!/usr/bin/env node
// Campaign data (ui/src/campaign/data.js, rounds.json, presidents.json), in node. Usage: node tests/campaign-data.cjs
const fs = require('fs'), path = require('path'), { pathToFileURL } = require('url')
const URL_ = pathToFileURL(path.resolve(__dirname, '..', 'src', 'campaign', 'data.js')).href
const root = path.resolve(__dirname, '..', '..')

let pass = 0, fail = 0
const check = (name, ok, detail) => { if (ok) { pass++; console.log('ok  ', name) } else { fail++; console.log('FAIL', name, detail === undefined ? '' : JSON.stringify(detail)) } }

const store = new Map()
let blocked = false
globalThis.localStorage = {
  getItem: k => { if (blocked) throw new Error('blocked'); return store.has(k) ? store.get(k) : null },
  setItem: (k, v) => { if (blocked) throw new Error('blocked'); store.set(k, String(v)) },
  removeItem: k => { if (blocked) throw new Error('blocked'); store.delete(k) },
  get length() { if (blocked) throw new Error('blocked'); return store.size },
  key: i => [...store.keys()][i] ?? null,
}

async function main() {
  const D = await import(URL_)
  const CARDS = D.parseCards(fs.readFileSync(path.join(root, 'core.js'), 'utf8'))
  let shipped = D.loadShipped()
  // what ships is whatever the owner has made: only that it is sound and starts (campaign-story starts it too). Then
  // the list-of-rounds checks run on a kept copy of the last list
  const S = await import(pathToFileURL(path.resolve(__dirname, '..', 'src', 'campaign', 'story.js')).href)
  check('rounds.json starts', !!S.enter(S.begin(D.migrate(shipped), 1, { CARDS })).view.type && S.enter(S.begin(D.migrate(shipped), 1, { CARDS })).view.type !== 'tbc')
  const drafts = fs.readdirSync(path.join(root, 'ui', 'src', 'campaign', 'drafts')).filter(f => f.endsWith('.json'))
    .map(f => ({ file: f, ...JSON.parse(fs.readFileSync(path.join(root, 'ui', 'src', 'campaign', 'drafts', f), 'utf8')) }))
  check('the two drafts that come with the game', drafts.map(d => `${d.id}.json=${d.file}:${d.name}`).join() === "jims-story.json=jims-story.json:Jim's story (built by Claude),ten-presidents.json=ten-presidents.json:Ten presidents")
  for (const d of drafts) check(`draft ${d.name}: no problems`, D.validate(d.data, CARDS).length === 0, D.validate(d.data, CARDS))
  check('the shipped file loads and has no errors', !!D.migrate(shipped) && !D.validate(shipped, CARDS).some(p => p.level === 'error'), D.validate(shipped, CARDS))
  check('and survives export and import', JSON.stringify(D.importJson(D.exportJson(shipped))) === JSON.stringify(D.migrate(shipped)))
  if (shipped.v === 2) {
    D.setShipped(JSON.parse(fs.readFileSync(path.join(__dirname, 'campaign-v1.json'), 'utf8')))
    shipped = D.loadShipped()
  }

  check('card table read from core.js', Object.keys(CARDS).length > 140 && CARDS.protestor.starter === 1 && CARDS.militia.atk === 2 && !!CARDS['russain-bot-farm'])
  const problems = D.validate(shipped, CARDS)
  check('the shipped campaign has no problems', problems.length === 0, problems)
  check('ten rounds, in the order of the presidents', shipped.rounds.length === 10 && shipped.rounds.every((r, i) => r.president === D.PRESIDENTS[i].id))
  check('47 presidencies with unique ids', D.PRESIDENTS.length === 47 && new Set(D.PRESIDENTS.map(p => p.id)).size === 47)
  check('presidents: suggested policies are usable', D.PRESIDENTS.every(p => p.name && p.years && p.note && p.policy.length && p.policy.every(x => D.POLICY_IDS.includes(x))))
  check('presidents: portraits exist', D.PRESIDENTS.every(p => !p.portrait || fs.existsSync(path.join(p.portrait.startsWith('icons/') ? root : path.join(root, 'ui', 'public'), p.portrait))))
  check('player start', shipped.start.money === 0 && shipped.start.deck.join() === 'protestor,voter,voter,militia')
  check("Washington's deck", shipped.rounds[0].deck.join() === 'protestor,voter,militia,militia')
  check('features come in one at a time', shipped.rounds.map(r => D.FEATURES.filter(f => r.features[f]).length).join() === '0,1,3,4,4,4,4,5,6,6')
  const first = Object.values(shipped.rounds[0].lines).join(' ')
  check('round 1 lines: no popularity, money or shop', !/popular|money|shop|dollar|\{pop\}|\{money\}/i.test(first), first)
  const lines = shipped.rounds.flatMap(r => Object.entries(r.lines).filter(([, l]) => l).map(([k, l]) => [r.id, k, l]))
  check('voice lines: known events, short, no em-dashes', lines.every(([, k, l]) => D.EVENTS.includes(k) && l.split(/\s+/).length <= 30 && !/[\u2013\u2014]/.test(l)), lines.filter(([, , l]) => l.split(/\s+/).length > 25))
  check('every round has intro, win and lose', shipped.rounds.every(r => r.lines.intro && r.lines.win && r.lines.lose))

  // policy factions match data/policies.js
  const src = fs.readFileSync(path.join(root, 'data', 'policies.js'), 'utf8')
  const facs = new Function(src + '\nreturn POLICY_DATA.map(p => p.f)')()
  check('policy factions match data/policies.js', facs.length === 28 && facs.every((f, i) => D.policyFaction(i + 1) === f), facs)

  // pools and prices
  const pool = D.poolFor({ cost: 1, faction: 'Fascist' }, { CARDS })
  check('pool filters by cost and faction', pool.length > 1 && pool.every(id => CARDS[id].cost === 1 && CARDS[id].factions.includes('Fascist')), pool)
  const all = D.poolFor({}, { CARDS }), opp = D.poolFor({}, { CARDS, opponent: true })
  check('pool has no starters, tokens or militia', ['intern', 'voter', 'ai', 'militia'].every(id => !all.includes(id)) && all.includes('bull'))
  check('opponent pool has no shop cards', D.SHOP_CARDS.every(id => !opp.includes(id)) && opp.length < all.length)
  check('prices', D.priceOf('intern', CARDS) === 2 && D.priceOf('militia', CARDS) === 2 && D.priceOf('blonde', CARDS) === 1 && D.priceOf({ card: 'blonde', price: 4 }, CARDS) === 4 && D.priceOf({ card: 'silence', price: 0 }, CARDS) === 0 && D.priceOf({ random: { cost: 1 } }, CARDS) === null)

  // random slots
  const data = D.loadShipped()
  const F1 = { random: { cost: 1, faction: 'Fascist' } }
  data.rounds[0].shop = [{ card: 'blonde' }, { card: F1 }, { card: F1 }, { card: F1, price: 7 }]
  data.rounds[0].deck.push({ random: { cost: 99 } }, { random: {} })
  data.rounds[0].pick = [{ random: { cost: 2 } }, { random: { cost: 2 } }]
  data.rounds[0].policies = [{ random: { faction: 'Fascist' } }, { random: { faction: 'Fascist' } }, null]
  const a = D.rollRandom(data, 42, CARDS), b = D.rollRandom(data, 42, CARDS)
  check('same seed, same result', JSON.stringify(a) === JSON.stringify(b))
  check('another seed, another result', new Set([1, 2, 3, 4, 5].map(s => JSON.stringify(D.rollRandom(data, s, CARDS).rounds[0]))).size > 1)
  const r = a.rounds[0]
  check('everything is resolved', a.rounds.every(x => [...x.deck, ...x.pick, ...x.shop.map(s => s.card)].every(e => typeof e === 'string') && x.shop.every(s => Number.isFinite(s.price)) && x.policies.every(p => p === null || Number.isInteger(p))))
  check('a slot with no match is left out', r.deck.length === 5, r.deck)
  let dup = null
  for (let s = 0; s < 200 && !dup; s++) {
    const x = D.rollRandom(data, s, CARDS).rounds[0], ids = x.shop.map(y => y.card)
    if (new Set(ids).size !== ids.length || x.pick[0] === x.pick[1] || x.policies[0] === x.policies[1] || D.SHOP_CARDS.includes(x.deck[4])) dup = x
  }
  check('no doubles in a shop, pick or policies', !dup, dup)
  check('random shop prices', r.shop[0].price === 1 && r.shop[1].price === 1 && r.shop[3].price === 7, r.shop)
  check('rolling does not change the data', data.rounds[0].shop[1].card.random.cost === 1)

  // checks
  const bad = D.loadShipped()
  bad.rounds[0].deck = []; bad.rounds[1].vp = 0; bad.rounds[2].deck.push('nope'); bad.rounds[3].shop.push({ card: { random: { cost: 99 } } }); bad.rounds[4].policies = [5, null, null]
  const got = D.validate(bad, CARDS), has = (n, p, level) => got.some(x => x.round === n && x.path.startsWith(p) && x.level === level && x.msg)
  check('validate: empty deck, VP, unknown card, no match, removed policy', has(0, 'deck', 'error') && has(1, 'vp', 'error') && has(2, 'deck.', 'error') && has(3, 'shop.', 'warn') && has(4, 'policies.0', 'error') && got.length === 5, got)
  check('validate: broken data is one error', D.validate({ v: 2 }, CARDS).length === 1)

  // turn limits and pages
  const tm = D.migrate(shipped)
  check('older fights get max(8, VP + 3) turns', Object.values(tm.nodes).filter(n => n.type === 'fight').every(n => n.turns === Math.max(8, n.vp + 3)))
  check('new fights have it written in; 0 (no limit) and a number are kept', D.newNode('fight').turns === 8 && [0, 3].every(t => { const x = D.clone(tm); x.nodes.washington.turns = t; return D.migrate(x).nodes.washington.turns === t }) && D.defaultTurns(9) === 12)
  const pg = D.clone(tm)
  pg.nodes.sc = { ...D.newNode('scene'), text: ['Words.', { text: 'With a picture.', image: 'icons/campaign/jim-votes.webp' }, { text: '', image: 'icons/money.png' }], next: { to: 'washington', effects: [] } }
  pg.story.opening = [{ text: 'Hello.', image: 'icons/money.png' }]
  pg.start.node = 'sc'
  const back = D.importJson(D.exportJson(pg))
  check('pages with pictures are kept by migrate, export and import', JSON.stringify(back.nodes.sc.text) === JSON.stringify(pg.nodes.sc.text) && JSON.stringify(back.story.opening) === JSON.stringify(pg.story.opening))
  check('and are no problem', D.validate(pg, CARDS).length === 0, D.validate(pg, CARDS))
  check('a page: its words, its picture', D.pageText(back.nodes.sc.text[1]) === 'With a picture.' && D.pageImage(back.nodes.sc.text[1]) === 'icons/campaign/jim-votes.webp' && D.pageImage('x') === null && D.makePage('a', null) === 'a')
  check('the opening tells a page with a picture', D.openingOf(back).length === 1 && D.pageText(D.openingOf(back)[0]) === 'Hello.')

  const text = D.exportJson(shipped)
  check('export and import (an old file comes back as the new kind)', JSON.stringify(D.importJson(text)) === JSON.stringify(D.migrate(shipped)) && JSON.stringify(D.importJson(D.exportJson(D.importJson(text)))) === JSON.stringify(D.migrate(shipped)))
  for (const junk of ['x', '{}', '[1]']) {
    let msg = ''
    try { D.importJson(junk) } catch (e) { msg = e.message }
    check('import refuses ' + junk, !!msg)
  }

  // ---------- the campaigns in this browser ----------
  const L = await import(pathToFileURL(path.resolve(__dirname, '..', 'src', 'campaign', 'library.js')).href)
  const ladder = D.loadShipped()
  const former = JSON.parse(fs.readFileSync(path.join(root, 'ui', 'src', 'campaign', 'former.json'), 'utf8'))
  const jim = drafts.find(d => d.id === 'jims-story').data
  check('former.json ends with the last list of rounds', JSON.stringify(former.at(-1)) === JSON.stringify(ladder))
  const plays = () => D.loadCampaign({ CARDS })
  const names = lib => lib.entries().map(e => e.name).join('|')

  // the old single copy, before the editor has taken it over
  D.setShipped(jim)
  const moved = D.migrate(ladder); for (const n of Object.values(moved.nodes)) { n.x += 40; n.y += 7 }
  for (const [name, copy] of [...former.map((f, i) => [`list ${i + 1}`, f]), ...former.map((f, i) => [`list ${i + 1}, as boxes`, D.migrate(f)]), ['boxes moved on the map', moved], ["today's file", jim]]) {
    store.clear(); store.set(D.KEY, JSON.stringify(copy))
    const quiet = plays().start.node === jim.start.node
    const lib = L.openLibrary()
    check('no edit: an untouched copy, ' + name, quiet && names(lib) === 'My campaign' && plays().start.node === jim.start.node && store.get(D.KEY) === JSON.stringify(copy), names(lib))
  }
  // a copy from before the story, or with that time's lines, after they were brought up to date
  for (const set of JSON.parse(fs.readFileSync(path.join(root, 'ui', 'src', 'campaign', 'old-lines.json'), 'utf8'))) {
    const was = D.clone(ladder)
    if (set.opening.length) was.story.opening = [...set.opening]; else delete was.story
    for (const r of was.rounds) Object.assign(r.lines, set.rounds[r.id])
    D.upgradeLines(was)
    store.clear(); store.set(D.KEY, JSON.stringify(D.migrate(was)))
    check(`no edit: the ${set.from} lines after upgrading`, names(L.openLibrary()) === 'My campaign')
  }

  const mine = D.migrate(jim); mine.lives = 9
  const raw = JSON.stringify(mine)
  store.clear(); store.set(D.KEY, raw); store.set(D.KEY + '.base', D.fingerprint(jim))
  check('before the editor opens: work made on the players\' file plays', plays().lives === 9)
  let lib = L.openLibrary()
  check('it moves to that campaign, and the old copy is kept', names(lib) === 'My campaign' && lib.entries()[0].data.lives === 9 && lib.entries()[0].edited && plays().lives === 9 && store.get(D.KEY) === raw)
  lib = L.openLibrary()
  check('and only once', lib.entries().length === 1)

  store.clear(); store.set(D.KEY, raw); store.set(D.KEY + '.base', 'something.else')
  check('work on a file that is not there any more does not play', plays().lives === jim.lives)
  lib = L.openLibrary()
  check('it becomes "Unsaved campaign", the old copy kept', names(lib) === 'My campaign|Unsaved campaign' && lib.entries()[1].data.lives === 9 && !lib.entries()[1].file && lib.entries()[0].data.lives === jim.lives && store.get(D.KEY) === raw, names(lib))
  store.clear(); store.set(D.KEY, raw)
  check('the same when it cannot be told at all', names(L.openLibrary()) === 'My campaign|Unsaved campaign')
  store.clear(); store.set(D.KEY, raw); store.set(D.KEY + '.base', 'x')
  const other = D.migrate(jim); other.lives = 4
  store.set(D.KEY + '.kept', JSON.stringify([{ who: 'mine', base: 'y', text: JSON.stringify(other) }]))
  check('versions put aside before come along', names(L.openLibrary()) === 'My campaign|Unsaved campaign|Unsaved campaign 2')

  // a stand-in for the dev server with one draft
  store.clear()
  const ten = drafts.find(d => d.id === 'ten-presidents')
  let files = { players: { data: jim, changed: 1 }, drafts: [{ id: ten.id, name: ten.name, data: ten.data, changed: 2 }] }
  const sent = []
  const server = (action, body) => { if (action === 'list') return D.clone(files); sent.push(action); throw new Error('not here') }
  lib = L.openLibrary({ server })
  check('the list: the players\' one first, then drafts', names(lib) === 'My campaign|Ten presidents' && lib.entries()[0].players && !lib.entries()[1].players)
  const own = lib.entry('my-campaign').data, two = lib.entry('ten-presidents').data
  own.lives = 8; lib.save('my-campaign', own)
  two.lives = 2; lib.save('ten-presidents', two)
  check('two campaigns\' edits never mix', lib.entry('my-campaign').data.lives === 8 && lib.entry('ten-presidents').data.lives === 2 && plays().lives === 8 && lib.entry('ten-presidents').data.start.node === ten.data.start.node)
  lib.save('my-campaign', D.migrate(jim))
  check('undone back to the file, there is no copy', !store.has(D.RECORD + 'my-campaign') && !lib.entry('my-campaign').edited)
  const spot = lib.entry('ten-presidents').data; spot.nodes.washington.x += 500; lib.save('ten-presidents', spot)
  check('moved boxes are kept too', lib.entry('ten-presidents').data.nodes.washington.x === spot.nodes.washington.x)
  // the file changes underneath an edited copy
  files.drafts[0].data = { ...ten.data, lives: 6 }
  lib = L.openLibrary({ server })
  check('a changed file and an edited copy: both are there', names(lib) === 'My campaign|Ten presidents|Unsaved campaign' && lib.entry('ten-presidents').data.lives === 6 && lib.entries()[2].data.lives === 2, names(lib))

  // without the dev server: the players' one and the browser's own
  store.clear()
  lib = L.openLibrary()
  const made = lib.create('Night mode', D.migrate(jim))
  check('without the dev server a new campaign lives in the browser', names(lib) === 'My campaign|Night mode' && !lib.entry(made).file && made === 'night-mode')
  check('a second one of that name gets another', lib.create('Night mode', D.migrate(jim)) === 'night-mode-2' && lib.entry('night-mode-2').name === 'Night mode 2')
  check('rename', lib.rename(made, 'Day mode') && lib.entry(made).name === 'Day mode')
  let msg = ''
  try { lib.rename(made, 'Night mode 2') } catch (e) { msg = e.message }
  check('not to a name that is taken', !!msg)
  const undo = lib.remove(made)
  const gone = names(lib)
  undo()
  check('delete and undo', gone === 'My campaign|Night mode 2' && lib.entry(made).name === 'Day mode')
  for (const run of [() => lib.remove('my-campaign'), () => lib.give(made), () => lib.saveFile(made, lib.entry(made).data)]) {
    msg = ''
    try { run() } catch (e) { msg = e.message }
    check('refused without the dev server, or for the players\' one: ' + msg, !!msg)
  }
  lib.open = made
  check('the open one is remembered', L.openLibrary().open === made)
  check('ids are plain', ['../x', 'a/b', 'A', '', '.trash', 'x'.repeat(60)].every(i => D.cleanId(i) === null) && L.slug('../../Jim\'s Story!') === 'jims-story' && L.slug('CON') === 'con-c' && L.slug('???') === 'campaign')
  const set = globalThis.localStorage.setItem
  globalThis.localStorage.setItem = () => { throw new Error('full') }
  check('a full store is told, not hidden', lib.save(made, { ...lib.entry(made).data, lives: 3 }) === false)
  globalThis.localStorage.setItem = set
  blocked = true
  check('blocked storage: the file plays', plays().lives === jim.lives && L.openLibrary().entries().length === 1)
  blocked = false

  // every line of the players' campaign and the drafts is recorded, and nothing else is left over
  const { createHash } = require('crypto')
  const linesOf = d => [...Object.values(d.nodes || {}).flatMap(n => (n.type === 'fight' ? Object.values(n.lines) : n.type === 'puzzle' ? n.intro : n.text || [])), ...(d.rounds || []).flatMap(r => Object.values(r.lines)), ...(d.story?.opening || []), 'To be continued.']
  const spoken = [JSON.parse(fs.readFileSync(path.join(root, 'ui', 'src', 'campaign', 'rounds.json'), 'utf8')), ...drafts.map(d => d.data)].flatMap(linesOf)
    .map(D.pageText).filter(t => t && t.trim()).map(t => createHash('sha256').update(t).digest('hex').slice(0, 12))
  const voice = path.join(root, 'audio', 'campaign'), keys = JSON.parse(fs.readFileSync(path.join(voice, 'index.json'), 'utf8')).keys
  const want = [...new Set(spoken)].sort().join(), have = fs.readdirSync(voice).filter(f => f.endsWith('.mp3')).map(f => f.slice(0, -4))
  check('voice: the index is exactly the lines, one file each', keys.join() === want && have.sort().join() === want)
  store.clear(); D.setShipped(ladder)

  // ---------- the opening story ----------
  const story = shipped.story.opening
  check('the shipped story: three pages, no em-dashes', story.length === 3 && /first robot president/.test(story[0]) && !story.some(p => /[\u2013\u2014]/.test(p)), story)
  const bare = D.loadShipped(); delete bare.story
  check('story is optional: validate, import, export', D.validate(bare, CARDS).length === 0 && D.importJson(D.exportJson(bare)).story.opening.join() === shipped.story.opening.join())
  check('data without a story tells the shipped one', D.openingOf(bare).join() === story.join() && D.openingOf(undefined).join() === story.join())
  const told = D.loadShipped(); told.story.opening = ['One.', '  ', 'Two.']
  check('its own story is kept by export, import and the dice', D.importJson(D.exportJson(told)).story.opening.length === 3 && D.rollRandom(told, 7, CARDS).story.opening.join('|') === 'One.|  |Two.' && D.openingOf(told).join('|') === 'One.|Two.')
  check('no pages: no opening', D.openingOf({ story: { opening: [] } }).length === 0)
  check('an empty page is a warning', D.validate(told, CARDS).some(p => p.path === 'story' && p.level === 'warn' && p.round === null))
  for (const bad of [null, [], { opening: 'x' }, { opening: [1] }]) check('a broken story is refused ' + JSON.stringify(bad), !!D.shapeError({ ...D.loadShipped(), story: bad }))

  // lines of campaigns and editor copies that hold earlier shipped lines
  const sets = JSON.parse(fs.readFileSync(path.join(root, 'ui', 'src', 'campaign', 'old-lines.json'), 'utf8'))
  check('both earlier sets of shipped lines are kept', ['b27f093', 'afb6a4c'].every(f => sets.some(s => s.from === f)))
  for (const set of sets) {
    const was = D.loadShipped()
    if (set.opening.length) was.story.opening = [...set.opening]; else delete was.story
    for (const r of was.rounds) Object.assign(r.lines, set.rounds[r.id])
    was.rounds[1].lines.win = 'My own words.'
    if (was.story) was.story.opening[1] = 'My own page.'
    store.set(D.KEY, JSON.stringify(was))
    const up = D.realEdit() || D.loadShipped()
    const same = up.rounds.every((r, i) => D.EVENTS.every(e => (i === 1 && e === 'win') || r.lines[e] === shipped.rounds[i].lines[e]))
    check(`${set.from}: unedited old lines become the shipped ones, edited ones stay`, same && up.rounds[1].lines.win === 'My own words.')
    check(`${set.from}: and the opening pages`, D.openingOf(up).join('|') === (was.story ? [story[0], 'My own page.', story[2]] : story).join('|'), D.openingOf(up))
    store.delete(D.KEY)
  }

  // the unlock that darkens the webcam is checked like any other
  {
    const d = JSON.parse(fs.readFileSync(path.join(root, 'ui', 'src', 'campaign', 'drafts', 'jims-story.json'), 'utf8')).data
    check("webcam dark: Jim's story has no problems", D.validate(d, CARDS).length === 0, D.validate(d, CARDS))
    d.desktop.webcamDarkAfter = 'nobody'
    check('webcam dark: an unlock nothing gives is warned about, and listed with the others', D.validate(d, CARDS).some(p => p.level === 'warn' && /nothing unlocks "nobody"/.test(p.msg)) && D.flagNames(d).includes('nobody'))
  }

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
}
main().catch(e => { console.error(e); process.exit(1) })
