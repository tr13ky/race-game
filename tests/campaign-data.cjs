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
}

async function main() {
  const D = await import(URL_)
  const CARDS = D.parseCards(fs.readFileSync(path.join(root, 'core.js'), 'utf8'))
  let shipped = D.loadShipped()
  // what ships may be either kind ("Save to game files" writes the branching one): check the file itself, then
  // run the list-of-rounds checks on a kept copy of the last list
  const file = fs.readFileSync(path.join(root, 'ui', 'src', 'campaign', 'rounds.json'), 'utf8')
  check('rounds.json is in the export layout', file === D.exportJson(shipped))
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

  // storage, export, import
  check('no edit: shipped', !D.hasEdit() && D.loadRounds().rounds.length === 10)
  const edit = D.loadShipped(); edit.rounds.pop()
  check('saved edit is loaded', D.saveEdit(edit) && D.hasEdit() && D.loadRounds().rounds.length === 9)
  edit.rounds[0].deck = []; D.saveEdit(edit)
  check('with CARDS an unplayable edit is passed over', D.loadRounds().rounds.length === 9 && D.loadRounds({ CARDS }).rounds.length === 10)
  for (const junk of ['{nonsense', 'null', '{"v":1}', '{"v":1,"start":{"deck":[],"money":0},"rounds":[{}]}']) {
    store.set(D.KEY, junk)
    check('broken edit: shipped ' + junk, D.loadRounds().rounds.length === 10 && !D.hasEdit())
  }
  D.saveEdit(edit); D.resetEdit()
  check('reset', !D.hasEdit() && D.loadRounds().rounds.length === 10)
  blocked = true
  check('blocked storage', D.saveEdit(edit) === false && D.loadRounds().rounds.length === 10 && (D.resetEdit(), true))
  blocked = false
  const text = D.exportJson(shipped)
  check('export and import (an old file comes back as the new kind)', JSON.stringify(D.importJson(text)) === JSON.stringify(D.migrate(shipped)) && JSON.stringify(D.importJson(D.exportJson(D.importJson(text)))) === JSON.stringify(D.migrate(shipped)))
  for (const junk of ['x', '{}', '[1]']) {
    let msg = ''
    try { D.importJson(junk) } catch (e) { msg = e.message }
    check('import refuses ' + junk, !!msg)
  }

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
    const up = D.loadRounds()
    const same = up.rounds.every((r, i) => D.EVENTS.every(e => (i === 1 && e === 'win') || r.lines[e] === shipped.rounds[i].lines[e]))
    check(`${set.from}: unedited old lines become the shipped ones, edited ones stay`, same && up.rounds[1].lines.win === 'My own words.')
    check(`${set.from}: and the opening pages`, D.openingOf(up).join('|') === (was.story ? [story[0], 'My own page.', story[2]] : story).join('|'), D.openingOf(up))
    D.resetEdit()
  }

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
}
main().catch(e => { console.error(e); process.exit(1) })
