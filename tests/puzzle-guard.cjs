#!/usr/bin/env node
// During a Daily puzzle nothing outside the rules may change the game; in a normal game the same things still work.
// Also: a rival that is asked something unexpected complains and does not crash.
// Usage: node tests/puzzle-guard.cjs [vite build folder]
const { PUZZLES, start, state, cardAt, textAt } = require('./puzzle-common.cjs')
let pass = 0, fail = 0
const check = (name, ok, detail) => { if (ok) { pass++; console.log('ok  ', name) } else { fail++; console.log('FAIL', name, detail === undefined ? '' : JSON.stringify(detail).slice(0, 800)) } }

async function main() {
  const t = await start(process.argv[2]), { pg, errors } = t
  const wait = (ms = 500) => pg.waitForTimeout(ms)
  const snap = () => pg.evaluate(state)
  const buttons = () => pg.evaluate(() => { const m = document.getElementById('modal'); return m.hidden ? [] : [...m.querySelectorAll('.opts button')].map(b => b.textContent.trim()) })
  const shown = sel => pg.evaluate(sel => { const e = document.querySelector(sel); return !!e && !e.hidden && getComputedStyle(e).display !== 'none' }, sel)
  const closeAll = async () => {
    for (const s of ['#pview button:text("Close")', '#modal button:text-is("Close")', '#st-ovl .st-done', '.drawer.open header button']) {
      const l = pg.locator(s); if (await l.count() && await l.first().isVisible()) { await l.first().click(); await wait(300) }
    }
  }
  const find = (fn, arg) => pg.evaluate(fn, arg)
  const uidOf = (id, owner = 0) => find(([id, owner]) => RACE.G.districts.flatMap(d => d.cards).find(c => c.id === id && c.owner === owner)?.uid, [id, owner])
  const click = async (p, opts) => { if (!p) throw new Error('nothing to click'); await pg.mouse.click(p.x, p.y, opts); await wait() }
  const shopCard = async () => { await click(await textAt(pg, '^Shop \\(')); await pg.locator('#shopGrid .card[data-id]').first().click(); await wait() }

  // ---------- in a puzzle ----------
  const i = PUZZLES.findIndex(p => p.id === 'unpaid-intern')
  await t.openPuzzle(i)
  const first = await snap()
  const unchanged = async (name, act, also) => {
    await act()
    const extra = also ? await also() : true
    check(`puzzle: ${name} changes nothing`, extra === true && await snap() === first, extra === true ? await snap() : extra)
    await closeAll()
  }
  const intern = await uidOf('intern'), hoa = await uidOf('hoa')
  const onlyClose = async () => { const b = await buttons(); return b.every(x => x === 'Close' || /^Activate/.test(x)) || b }
  await unchanged('clicking a shop card (shows it, no "Move to" menu)', shopCard, async () => (await buttons()).length === 0 && await shown('#pview') || [await buttons(), await shown('#pview')])
  await unchanged('right-click on a shop card', async () => { await click(await textAt(pg, '^Shop \\(')); await pg.locator('#shopGrid .card[data-id]').first().click({ button: 'right' }); await wait() }, onlyClose)
  await unchanged('double-click on a shop card', async () => { await click(await textAt(pg, '^Shop \\(')); await pg.locator('#shopGrid .card[data-id]').first().dblclick(); await wait() }, onlyClose)
  for (const [how, opts] of [['click', undefined], ['right-click', { button: 'right' }], ['double-click', { clickCount: 2 }]]) {
    await unchanged(`${how} on a card with no Activate (no "Mark activated")`, async () => click(await cardAt(pg, intern), opts), async () => (await buttons()).join() === 'Close' || await buttons())
  }
  await unchanged('Ctrl+Shift+D (debug panel)', async () => { await pg.keyboard.press('Control+Shift+D'); await wait() }, async () => !(await shown('#dbg-panel')) || 'debug panel shown')
  await unchanged('F2 and backtick (test panel)', async () => { await pg.keyboard.press('F2'); await pg.keyboard.press('Backquote'); await wait() }, async () => !(await shown('#tm-panel')) || 'test panel shown')
  await unchanged('P (auto-pass)', async () => { await pg.keyboard.press('p'); await wait() })
  await unchanged('the other hotkeys (s l ? d 1 2 3 4 c Tab Escape)', async () => { for (const k of ['s', 's', 'l', 'l', '?', 'd', '1', '2', '3', '4', 'c', 'Tab', 'Escape']) await pg.keyboard.press(k); await wait() })
  // what the debug panel and the Tools button would call
  await unchanged('the hand tools behind the panels (tools, move, sandbox, card editor, manual card changes)', async () => {
    await find(([intern, hoa]) => {
      const g = n => (0, eval)(n), c = g('findCard')(intern), a = g('findCard')(hoa)
      playerTools(); moveMenu(c); sandboxHand(0); openEditor(); toggleAutoPass(); RACE.debug.open()
      for (const v of ['act', 'a+', 'v+', 'keep', 'ctlL', 'dis', 'pur', 'hand', 'top', 'cls', 'moveto']) applyTool(c, v)
      for (const v of ['a+', 'v+', 'dis']) applyTool(a, v)
    }, [intern, hoa]); await wait()
  }, async () => (await buttons()).length === 0 && !(await shown('#editor')) && !(await shown('#dbg-panel')) || await buttons())
  await unchanged('the piles, the Classified slots, the portraits and Settings', async () => {
    for (const label of ['^Deck ', '^Discard ', '^Purged ', '^Deck ', '^Disc ', '^Purge ', '^Class ']) {
      const p = await textAt(pg, label); if (p) { await click({ x: p.x, y: p.y + 45 }); await closeAll() }
    }
    for (const n of [0, 1]) { const p = await textAt(pg, '^Classified$', n); if (p) { await click(p); await closeAll() } }
    for (const label of ['^You$', '^Rival$']) { const p = await textAt(pg, label); if (p) { await click({ x: p.x - 70, y: p.y }); await closeAll() } }
    await click(await textAt(pg, '^Settings$')); await closeAll()
    await click(await textAt(pg, '^Log$'))
  })
  check('puzzle: no New game button', !(await textAt(pg, '^New game$')))

  // ---------- the rival is asked something unexpected ----------
  const before = errors.length
  const answers = await find(async () => {
    const G = RACE.G, rival = G.players[1], cards = G.districts.flatMap(d => d.cards)
    const out = {}
    G.actor = 1
    out.two = await choose('Rival: pick one', [{ label: 'a', value: 'a' }, { label: 'b', value: 'b' }])
    out.may = await choose('Rival: do it?', [{ label: 'yes', value: true }, { label: 'no', value: false }])
    G.actor = null
    out.card = aiPickCard(rival, 'Rival: a card', cards.slice(0, 2), false)?.uid === cards[0].uid
    out.district = aiPickDistrict(rival, 'Rival: a District', [1, 2])
    out.act = aiWantsActivate(cards[0], rival)
    const asked = 5
    G.actor = 1
    out.vote = (await choose('Rival: you have 2 held vote(s).', [{ label: 'local', value: { loc: 0 } }, { label: 'card', value: cards[0] }], { ai: { kind: 'voteSpend' } })).loc
    out.only = await choose('Rival: one thing', [{ label: 'a', value: 'a' }])
    G.actor = null
    return { ...out, asked }
  })
  await wait()
  const said = errors.splice(before)
  check('rival: gets harmless answers', answers.two === 'a' && answers.may === false && answers.card === true && answers.district === 1 && answers.act === false && answers.vote === 0 && answers.only === 'a', answers)
  check('rival: complains once for each real choice, and not for votes or a forced answer', said.length === answers.asked && said.every(e => /the rival was asked something unexpected/.test(e)), said)

  // ---------- the same things in a normal game (after leaving the puzzle) ----------
  await Promise.all([pg.waitForEvent('load'), pg.click('.dp-quit')]); await t.ready()
  const newGame = async (testing, frozen) => {   // frozen: the table stops redrawing before "Done laying"
    await pg.goto(t.base); await t.ready()
    await pg.evaluate(testing => { const c = document.querySelector('#ui-tm'); if (c.checked !== testing) c.click() }, testing)
    await pg.evaluate(() => { let n = 7; Math.random = () => { n = (n * 48271) % 2147483647; return n / 2147483647 } })   // the same deal every run
    await pg.click('#ui-start')
    await pg.waitForFunction(() => RACE.G && RACE.G.ui.mode === 'lay' && RACE.G.ui.p === 0 && !RACE.G.busy, null, { timeout: 90000 }).catch(async e => {
      console.log(await pg.evaluate(() => JSON.stringify(RACE.G ? [RACE.G.phase, RACE.G.ui.mode, RACE.G.ui.p, RACE.G.busy, !!RACE.G.target, RACE.G.log.slice(0, 5), document.getElementById('modal').textContent.slice(0, 200)] : document.body.innerText.slice(0, 300))), errors)
      throw e
    })
    await wait(1500)
    // two cards of mine on the table, one with no Activate and one with, then on to the Activate step
    const uids = await find(() => ['intern', 'hoa'].map(id => { const c = (0, eval)('mk')(id, 0); c.faceUp = true; RACE.G.districts[0].cards.push(c); return c.uid }))
    await find(frozen => { render(); if (frozen) __table.app.ticker.stop(); RACE.endStep() }, !!frozen)
    await pg.waitForFunction(() => RACE.G.ui.mode === 'activate' && RACE.G.ui.p === 0 && !RACE.G.busy && !RACE.G.target, null, { timeout: 60000 })
    await wait(1500)
    return uids
  }
  let [a] = await newGame(false)
  check('normal game: no puzzle guard on the page', await find(() => !document.body.classList.contains('dp-on') && RACE.G.puzzle == null))
  await shopCard()
  check('normal game: a shop card click only shows the card (no free take)', !(await buttons()).includes('Hand') && await shown('#pview'), await buttons())
  await closeAll()
  await click(await cardAt(pg, a))
  check('normal game: "Mark activated" is offered', (await buttons()).includes('Mark activated'), await buttons())
  await pg.click('#modal button:text("Mark activated")'); await wait(1200)
  check('normal game: and it marks the card', await find(u => (0, eval)('findCard')(u).activated, a))
  await closeAll()
  await pg.keyboard.press('p'); await wait()
  check('normal game: P still toggles auto-pass', await find(() => (0, eval)('clsAutoPass')(RACE.G.players[0]) === true))
  await pg.keyboard.press('p'); await wait()
  await pg.keyboard.press('Control+Shift+D'); await wait()
  check('normal game: Ctrl+Shift+D opens the debug panel', await shown('#dbg-panel'))
  await pg.keyboard.press('Control+Shift+D'); await wait()
  await find(() => { openEditor() }); await wait()
  check('normal game: the card editor still opens', await shown('#editor'))
  await find(() => closeEditor())
  await find(() => { playerTools() }); await wait()
  check('normal game: the hand tools still open', (await buttons()).includes('Draw 1'), await buttons())
  await pg.click('#modal button:text-is("Done")'); await wait()
  await newGame(true)
  await pg.keyboard.press('F2'); await wait()
  check('normal game in testing mode: F2 opens the test panel', await shown('#tm-panel'))
  await pg.keyboard.press('F2'); await wait()
  await shopCard()
  check('normal game in testing mode: a shop card click still offers "Move to"', (await buttons()).includes('Hand'), await buttons())
  const hand = await find(() => RACE.G.players[0].hand.length)
  await pg.click('#modal button:text-is("Hand")'); await wait(1200)
  check('normal game in testing mode: and it moves the card', await find(() => RACE.G.players[0].hand.length) === hand + 1)


  // ---------- a phase button that is not redrawn yet (slow computer) ----------
  // The engine ends the Activate step by itself (auto-pass) and the vote starts before the table draws its next frame: a click on the
  // old "Done activating" must not end the vote step with no votes (it crashed the count and froze the game).
  await t.openPuzzle(PUZZLES.findIndex(p => p.id === 'landing-party'))
  await wait(1500)
  const done = await textAt(pg, '^Done activating$')
  // auto-pass only fires with nothing left to activate, so no "unused activations" question: turn that question off here
  await find(() => { (0, eval)('setPref')('warn', false); __table.app.ticker.stop(); (0, eval)('endStep')() })   // endStep(): what auto-pass calls
  await pg.waitForFunction(() => RACE.G.ui.mode === 'vote' && !RACE.G.busy, null, { timeout: 30000 })
  const errs = errors.length
  await click(done)
  check('stale "Done activating": the vote step is still open', await find(() => RACE.G.ui.mode === 'vote') && errors.length === errs, [await find(() => [RACE.G.phase, RACE.G.ui.mode]), errors.slice(errs)])
  await find(() => __table.app.ticker.start())
  let commit; while (!(commit = await textAt(pg, '^Commit votes$'))) await wait(20)
  // a press that was meant for "Done activating" lands just as the button changes: nothing is committed
  await pg.mouse.click(commit.x, commit.y); await pg.keyboard.press('Space'); await wait(100)
  check('"Commit votes" just drawn: a click and Space commit nothing', await find(() => RACE.G.ui.mode === 'vote') && errors.length === errs, await find(() => [RACE.G.phase, RACE.G.ui.mode]))
  await wait(700)
  await click(commit)
  check('stale "Done activating": then "Commit votes" finishes the puzzle', !!await pg.waitForSelector('#dp-over h2', { timeout: 30000 }).catch(() => null), errors.slice(errs))

  // the same with "Done laying" (a double click): the second click must not end the Activate step that has just started
  await newGame(false, true)
  const laid = errors.length
  await click(await textAt(pg, '^Done laying$'))
  check('stale "Done laying": the Activate step is still open', await find(() => RACE.G.ui.mode === 'activate' && RACE.G.ui.p === 0) && errors.length === laid, [await find(() => [RACE.G.phase, RACE.G.ui.mode]), errors.slice(laid)])

  check('no other console errors', errors.length === 0, errors)
  console.log(`\n${pass} passed, ${fail} failed`); await t.close(); process.exitCode = fail ? 1 : 0
}
main().catch(e => { console.error(e); process.exit(1) })
