// The campaign screen: everything happens on the desktop inside Jim's computer (desk/). The map window has what you have
// done and the next stop, its folder the next opponent, the card pick, your cards and Start. Scenes, purges and endings
// (scene.js) open in the prompt or chat window, rooms in the webcam window. Also used for a test run (slot 'test').
// The desk is loaded when the campaign is first opened, so the start menu stays fast.
import './campaign.css'
import { ROBOT, load, newCampaign, advance, move, replayFrom, setPick, play, clearTest, opponent, cardTable, refreshEntry, count, backToEditor, livesLine } from './campaign.js'
import { coach } from './coach.js'
import { openingOf, puzzleOf, deckName, hasDecks, toBeContinued } from './data.js'
import { artFor } from './art.js'
import * as S from './story.js'
import { showOpening } from './opening.js'
import { showScene, showEnding, showPurge, showPuzzle } from './scene.js'
import { testStrip } from './strip.js'

const DISTRICTS = ['Capital', 'Heartland', 'Coast']
const words = t => String(t).replace(/\{(\w+)\}/g, (_, k) => ({ money: 'money', vote: 'votes', pop: 'popularity', atk: 'Attack', corp: 'corporations' }[k] || k))
let current = null
let desks = null, loading = null   // the desk's code, once loaded
const loadDesk = () => (loading ||= Promise.all([import('./desk/index.js'), import('./desk/screens.js'), import('./desk/apps.js'), import('./desk/intro.js')])
  .then(([a, b, c, d]) => (desks = { ...a, ...b, ...c, ...d })))
const introSaid = new Set()

function h(tag, cls, parent, text) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text != null) e.textContent = text
  if (parent) parent.append(e)
  return e
}
function button(cls, parent, label, onClick) {
  const b = h('button', cls, parent, label); b.type = 'button'
  if (onClick) b.addEventListener('click', onClick)
  return b
}
function face(parent, pres, cls) {
  const box = h('div', 'cg-face ' + (cls || ''), parent)
  const initials = () => { box.textContent = pres.name.split(' ').map(w => w[0]).join('').slice(0, 3) }
  if (pres.portrait) { const i = h('img', '', box); i.src = pres.portrait; i.alt = ''; i.onerror = initials } else initials()
  return box
}

export function openCampaign({ slot = 'real', askNew = false, opening = false } = {}) {
  current?.close(true)
  const test = slot === 'test', CARDS = cardTable()
  const setup = document.getElementById('ui-setup')
  const ac = new AbortController()
  let story = null    // the opening, a scene, a purge or an ending on top of this screen
  let looking = false // an ending was put aside to look back

  const root = h('rt-x', 'cg')   // rt-x: our words stay words
  root.id = 'cg'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'Campaign')
  // the tray at the end of the dock
  const top = h('div', 'cg-top')
  if (test) h('span', 'cg-testnote', top, 'Test run. Your real campaign is not touched.')
  const replay = test ? null : button('cg-link cg-replay', top, 'Replay the opening', () => tell(() => replay.focus({ preventScroll: true })))
  if (!test) button('cg-plain cg-new', top, 'New campaign', askRestart)
  button('cg-x', top, '\u00d7', () => close()).setAttribute('aria-label', test ? 'End test' : 'Back to start menu')
  root.append(top)
  document.body.append(root)
  if (setup) setup.inert = true
  let desk = null, mapBox, ladder, tally, main, log, mapTimer = 0
  function build() {
    desk = desks.createDesk(root, top, { onApp })
    mapBox = h('div', 'cgd-map', desk.body('map'))
    const left = h('div', 'cgd-left', mapBox)
    ladder = h('ol', 'cg-ladder', left)
    tally = h('div', 'cgd-tally', left)
    main = h('div', 'cg-main', mapBox)
    log = h('div', 'cgd-log', desk.body('prompt'))
    desk.cam.onScreen(name => screen({ binder: 'deck', trash: 'purge', notes: 'rules' }[name]))
  }
  // the screens close up: the binder, the trash can, the notes
  function screen(name) {
    const save = load(slot)
    if (!save) return
    if (name === 'map') return desk.open('map')
    // the internet and the chat are windows of their own once the desktop has them
    const apps = desks.desktopApps(save.data, save.state)
    if (name === 'internet' && apps.internet) return desk.open('net')
    if (name === 'chat' && apps.chat) return desk.open('chat')
    const p = popup()
    p.wrap.classList.add('cgd-close', 's-' + name)
    const features = save.state.round?.features
    desks.fillScreen(p.box, name, { state: save.state, data: save.data, cards: CARDS, features, zoom: id => zoom(id, features) })
    button('cg-plain', p.box, 'Close', p.close).focus()
  }
  function onApp() {}
  function drawApps(save) {
    const apps = desks.desktopApps(save.data, save.state)
    desk.app('internet', apps.internet)
    desk.app('chat', apps.chat || boxStyle === 'chat')
    if (apps.internet) desks.drawInternet(desk.body('net'), apps.pages, { read: p => { if (p.effects?.length) { move(slot, s => S.apply(s, p.effects)); drawApps(load(slot)) } } })
  }
  let boxStyle = null

  function popup(title) {
    const wrap = h('div', 'cg-pop', root), box = h('div', 'cg-popbox', wrap)
    if (title) h('h3', '', box, title)
    wrap.addEventListener('click', e => { if (e.target === wrap) wrap.remove() })
    return { wrap, box, close: () => wrap.remove() }
  }
  function ask(title, text, yes, run) {
    const p = popup(title)
    h('p', '', p.box, text)
    const row = h('div', 'cg-row', p.box)
    button('cg-plain', row, 'Cancel', p.close)
    const ok = button('cg-go', row, yes, () => { p.close(); run() }); ok.dataset.a = 'confirm'; ok.focus()
  }
  function askRestart() {
    ask('Start a new campaign?', 'Your progress, deck and money are thrown away.', 'New campaign', restart)
  }
  function restart() { introSaid.clear(); looking = false; clearStory(); newCampaign(); tell() }

  function clearStory() {
    story?.stop(); story = null
    clearTimeout(mapTimer)
    if (mapBox) mapBox.inert = false
    log?.replaceChildren()
  }
  function over(make) {
    story?.stop()
    mapBox.inert = true
    story = make()
  }
  // The opening scene over this screen, then the campaign. Never for a test run.
  function tell(after) {
    const pages = test ? [] : openingOf(load(slot)?.data)
    const done = () => {
      clearStory()
      draw()
      after?.()
    }
    if (!pages.length) return done()
    coach.hush()
    log.replaceChildren()
    desk.show('talk')
    desk.cam.state({ talk: true })
    over(() => {
      const o = showOpening(desk.body('prompt'), pages, done)
      return { ...o, key: e => (e.key === 'Escape' ? (o.skip(), true) : e.key === 'ArrowRight' ? (o.next(), true) : false) }
    })
  }
  // features: of the fight this screen is about, so its cards look the way they will at the table
  function zoom(id, features) {
    const p = popup()
    p.wrap.classList.add('cg-zoom')
    const i = h('img', '', p.box); i.src = artFor(CARDS, id, features); i.alt = CARDS[id].name
    button('cg-plain', p.box, 'Close', p.close).focus()
  }
  function cardThumb(parent, id, n, features) {
    const b = button('cg-thumb', parent, null, () => zoom(id, features))
    const i = h('img', '', b); i.src = artFor(CARDS, id, features); i.alt = CARDS[id].name
    if (n > 1) h('b', '', b, '\u00d7' + n)
    return b
  }
  function pile(parent, label, entries, cls, features) {
    const box = h('div', 'cg-pile ' + cls, parent)
    h('h4', '', box, `${label} (${entries.length})`)
    const row = h('div', 'cg-thumbs', box)
    const counts = new Map()
    for (const e of entries) counts.set(e.id, (counts.get(e.id) || 0) + 1)
    for (const [id, n] of counts) cardThumb(row, id, n, features)
    if (!entries.length) h('span', 'cg-none', row, 'Nothing')
  }

  // ---------- the list on the left ----------
  function rung(state, kind, { mark, pres, title, sub, onClick, label }) {
    const li = h('li', 'cg-rung ' + kind, ladder)
    const b = button('', li, null, onClick)
    b.disabled = !onClick && kind !== 'now'
    h('span', 'cg-n', b, mark)
    if (pres) face(b, pres); else h('div', 'cg-face cg-talkface', b, '>')
    const t = h('span', 'cg-rtext', b)
    h('b', '', t, title); h('small', '', t, sub)
    b.setAttribute('aria-label', label)
    if (kind === 'now') li.setAttribute('aria-current', 'step')
    return li
  }
  function drawLadder(save, view) {
    const state = save.state
    ladder.replaceChildren()
    let fights = 0
    const canReplay = !test && !save.data.lives
    state.history.forEach((x, i) => {
      if (x.type === 'scene') return rung(state, 'done scene', { mark: '\u2713', title: x.title || x.speaker || 'Scene', sub: x.choice, label: `${x.title || 'Scene'}, done` })
      if (x.type === 'room') return rung(state, 'done scene room', { mark: '\u2713', title: x.title || 'Room', sub: x.choice, label: `${x.title || 'Room'}, done` })
      if (x.type === 'puzzle') return rung(state, x.won ? 'done puzzle' : 'done puzzle lost', { mark: x.won ? '\u2713' : '\u2717', title: x.title || 'Puzzle', sub: x.won ? 'Solved' : 'Not solved', label: `${x.title || 'Puzzle'}, ${x.won ? 'solved' : 'not solved'}` })
      const pres = opponent(x), n = ++fights
      rung(state, x.won ? 'done' : 'done lost', { mark: x.won ? '\u2713' : '\u2717', pres, title: pres.name, sub: words(x.lesson || ''),
        onClick: canReplay && x.snap ? () => ask(`Play round ${n} again?`, `You go back to the deck and money you had before ${pres.name}. Your progress after it is lost.`, 'Play again', () => { looking = false; replayFrom(slot, i); draw() }) : null,
        label: `Simulation ${n}, ${pres.name}, ${x.won ? 'won' : 'lost'}` })
    })
    const node = ['fight', 'scene', 'puzzle', 'room'].includes(view.type) ? view.node : null
    if (!node) return
    const step = (n, kind, mark) => {
      if (n.type === 'fight') {
        const pres = opponent(n), at = ++fights
        rung(state, kind, { mark: mark || String(at), pres, title: pres.name, sub: words(n.lesson || ''), label: `Simulation ${at}, ${pres.name}, ${kind === 'now' ? 'next' : 'locked'}` })
      } else {
        const name = n.title || n.speaker || (n.type === 'puzzle' ? 'Puzzle' : n.type === 'room' ? 'Room' : 'Scene')
        rung(state, `${kind} ${n.type}`, { mark: mark || '\u00b7', title: name, sub: n.type === 'puzzle' ? 'Puzzle' : '', label: `${name}, ${kind === 'now' ? 'next' : 'later'}` })
      }
    }
    step(node, 'now')
    for (const a of S.ahead(state)) step(a.node, 'locked')
  }
  const scrollNow = () => ladder.querySelector('.now')?.scrollIntoView({ block: 'nearest' })

  // ---------- the right side ----------
  function draw() {
    clearStory()
    const step = advance(slot)
    if (!step) { if (test) return close(); newCampaign(); return draw() }
    const { save, view } = step, state = save.state
    if (replay) replay.hidden = !openingOf(save.data).length
    if (test) testStrip(state)
    drawLadder(save, view)
    drawTally(save)
    boxStyle = view.node?.style || null
    drawApps(save)
    const online = !!state.flags?.includes('online')
    desk.cam.stopRoom()
    desk.cam.state({ online })
    desk.next(null)

    const note = [state.notice ? livesLine(state.notice) : '', state.notes.join(', ')].filter(Boolean).join('  ')
    main.replaceChildren()
    main.hidden = !['fight', 'end', 'tbc'].includes(view.type)
    const scroll = h('div', 'cg-scroll', main), foot = h('div', 'cg-foot', main)
    if (view.type === 'fight') return drawFight(save, view, note, scroll, foot)
    // a chat scene is in the bot chat, everything else that is said in the prompt window
    const where = view.type === 'scene' && view.node.style === 'chat' ? 'chat' : 'prompt'
    const windowFor = () => { desk.show(where === 'chat' ? 'chat' : 'talk'); return desk.body(where) }

    if (view.type === 'scene') {
      coach.hush()
      desk.cam.state({ online, talk: true })
      const to = windowFor()
      over(() => showScene(to, { view, note, onClose: () => close(), onChoose: i => { move(slot, s => S.choose(s, i)); draw() } }))
      return
    }
    if (view.type === 'room') {
      coach.hush()
      desk.show('room')
      over(() => desk.cam.showRoom(view, { note, onClose: () => close(), use: id => useThing(view, id) }))
      return
    }
    if (view.type === 'puzzle') {
      coach.hush()
      const p = puzzleOf(view.node)
      // a puzzle that is gone (a built-in one that no longer ships) is passed as solved, so the story goes on
      const settle = what => { move(slot, s => S.puzzleDone(s, what)); draw() }
      const to = windowFor()
      over(() => showPuzzle(to, { view, info: p && { name: p.name }, note, onClose: () => close(),
        onPlay: () => { close(true); play(slot) }, onGiveUp: () => settle({ gaveUp: true }), onMissing: () => settle({ solved: true }) }))
      return
    }
    if (view.type === 'purge') {
      coach.hush()
      const to = windowFor()
      over(() => showPurge(to, { n: view.n, deck: view.deck, deckName: view.deckName, cards: CARDS, note, onClose: () => close(), onDone: tags => { move(slot, s => S.purge(s, tags)); draw() } }))
      return
    }
    // an ending, or nowhere to go
    const tbc = view.type === 'tbc', node = view.node
    const good = !tbc && !!node.good
    h('h3', 'cg-won', scroll, tbc || toBeContinued(node) ? 'To be continued.' : 'The story is over.')
    h('p', 'cg-sub', scroll, state.history.some(x => x.snap) && !test && !save.data.lives ? 'Click an election on the left to play from there again.' : '')
    yours(scroll, state, true, { data: save.data })
    if (!test) button('cg-plain', foot, 'New campaign', askRestart)
    else button('cg-plain', foot, 'Back to editor', backToEditor)
    const show = () => {
      const st = S.stats(state)
      desk.show('talk')
      over(() => showEnding(desk.body('prompt'), {
        title: tbc ? 'To be continued' : node.title || 'The end', good, note, onClose: () => close(),
        text: tbc ? ['To be continued.'] : node.text, image: tbc ? null : node.image,
        stats: [['Elections won', st.won], ['Losses', st.losses], ['Turns', st.turns], ['Minutes', st.minutes], ['Top path', st.top || 'None']],
        actions: [['Look back', () => { looking = true; clearStory(); desk.show('map') }],
          test ? ['Back to editor', backToEditor, 'cg-go cg-start'] : ['New campaign', restart, 'cg-go cg-start']],
      }))
    }
    button('cg-go cg-start', foot, 'Show the ending', () => { looking = false; show() })
    desk.show('map')
    if (!looking) show()
  }

  // a thing clicked in a room: what it changes happens, then it leads on, or opens a screen over the room
  function useThing(view, id) {
    const to = view.objects.find(o => o.id === id)?.to
    move(slot, s => S.use(s, id))
    draw()
    if (to?.startsWith('screen:')) screen(to.slice(7))
  }

  function drawFight(save, view, note, scroll, foot) {
    const state = save.state, round = view.round, pres = opponent(round), feats = round.features || {}
    const n = count(state), said = `${slot}|${state.node}|${state.visits[state.node]}`
    if (note) h('div', 'cg-changed', scroll, note)
    const hero = h('div', 'cg-hero', scroll)
    face(hero, pres, 'big')
    const info = h('div', 'cg-info', hero)
    h('div', 'cg-kicker', info, `Simulation ${n}`)
    h('h3', '', info, pres.name)
    h('div', 'cg-years', info, pres.years)
    h('div', 'cg-concept', info, words(round.lesson || ''))
    h('div', 'cg-goal', info, `First to ${round.vp} VP wins`)
    if (round.turns) h('div', 'cg-goal cg-limit', info, `Win in ${round.turns} ${round.turns === 1 ? 'turn' : 'turns'}`)
    if (state.switched) h('div', 'cg-using', info, `You're using: ${deckName(save.data, state.deckId)}`)
    // Jim says his line in the prompt window first; the map opens when it is typed, or at once if it was said before
    const fresh = !introSaid.has(said)
    introSaid.add(said)
    const toMap = () => { clearTimeout(mapTimer); next?.remove(); desk.show('map'); desk.next('map'); desk.cam.state({ online: !!state.flags?.includes('online') }); if (start && !start.disabled && !root.querySelector('.cg-pop')) start.focus({ preventScroll: true }) }
    let next = null, start = null
    if (round.lines.intro) {
      if (fresh) { desk.show('talk'); desk.cam.state({ talk: true }) }
      const quote = h('div', 'cg-quote', log)
      if (fresh) next = button('cg-go cgd-tomap', log, 'Next', () => toMap())
      coach.quote(quote, round.lines.intro, { auto: fresh, type: fresh, done: () => { if (fresh) mapTimer = setTimeout(toMap, 1200) } })
      next?.focus({ preventScroll: true })
    }

    const policies = (round.policies || []).map((id, d) => ({ p: (0, eval)('POLICIES').find(x => x.id === id), d })).filter(x => x.p)
    if (policies.length) {
      const box = h('div', 'cg-policy', scroll)
      for (const { p, d } of policies) {
        const row = h('div', 'cg-pol', box)
        h('b', '', row, `Policy in the ${DISTRICTS[d]}`)
        h('span', '', row, words(p.text))
      }
      if (round.policyNote) h('small', '', box, round.policyNote)
    }

    const picked = round.pick.includes(state.pick) ? state.pick : null
    if (round.pick.length) {
      const box = h('div', 'cg-picks', scroll)
      h('h4', '', box, round.pick.length > 1 ? 'Choose one card for your deck' : 'A card for your deck')
      const row = h('div', 'cg-pickrow', box)
      for (const id of round.pick) {
        const b = button('cg-pick', row, null, () => {
          setPick(slot, id)
          for (const c of row.children) c.setAttribute('aria-pressed', String(c === b))
          start.disabled = false; start.textContent = 'Start election'
        })
        const i = h('img', '', b); i.src = artFor(CARDS, id, feats); i.alt = CARDS[id].name
        b.setAttribute('aria-pressed', String(picked === id))
        b.dataset.id = id
      }
    }
    yours(scroll, state, feats.money !== false, { data: save.data, features: feats })
    const need = round.pick.length > 0 && !picked
    start = button('cg-go cg-start', foot, need ? 'Choose a card first' : 'Start election', () => {
      start.disabled = true
      desks.fightIntro(root, { you: ROBOT, them: pres.portrait, goal: `First to ${round.vp} VP wins` }, () => { if (current?.el !== root) return; close(true); play(slot) })
    })
    start.disabled = need
    desks.ink(mapBox)
    if (!next) toMap()
  }
  // lives, money and the deck, as things on the desk with a number each
  function drawTally(save) {
    const state = save.state
    tally.replaceChildren()
    if (save.data.lives) {
      const l = h('div', 'cg-hearts', tally)
      h('span', 'cg-sr', l, `Lives ${state.lives}`)
      for (let i = 0; i < state.lives; i++) h('i', '', l).setAttribute('aria-hidden', 'true')
      h('b', '', l, String(state.lives)).setAttribute('aria-hidden', 'true')
    }
    const deck = button('cgd-deck', tally, null, () => screen('deck'))
    deck.setAttribute('aria-label', `Your deck, ${state.deck.length} cards`)
    for (const e of state.deck.slice(0, 3)) { const i = h('img', '', deck); i.src = artFor(CARDS, e.id, state.round?.features); i.alt = '' }
    h('b', '', deck, String(state.deck.length))
  }
  function yours(parent, state, showMoney, { data, features } = {}) {
    const box = h('div', 'cg-yours', parent)
    // with one deck it is just "Your deck"
    pile(box, hasDecks(data) ? deckName(data, state.deckId || 'main') : 'Your deck', state.deck, 'deck', features)
    if (state.purged.length) pile(box, 'Purged', state.purged, 'purged', features)
    if (showMoney || state.money > 0) {
      const m = h('div', 'cg-money', box)
      h('h4', '', m, 'Money')
      const v = h('div', '', m); const i = h('img', '', v); i.src = 'icons/money.png'; i.alt = 'Money'; h('b', '', v, String(state.money))
    }
  }

  window.addEventListener('keydown', e => {
    const editor = document.getElementById('ce')
    // an editor or settings window on top of this screen keeps its keys
    if ((editor && editor.offsetParent !== null && root.compareDocumentPosition(editor) & Node.DOCUMENT_POSITION_FOLLOWING) || document.getElementById('st-ovl')?.offsetParent) return
    if (!e.ctrlKey) e.stopPropagation()   // no game hotkeys underneath
    const pop = root.querySelector('.cg-pop')
    if (e.key === 'Escape' && pop) { e.preventDefault(); pop.remove(); return }
    if (!desk) { if (e.key === 'Escape') { e.preventDefault(); close() } return }
    if (!pop && story?.key(e)) { e.preventDefault(); return }
    if (e.key === 'Escape') { e.preventDefault(); close() }
  }, { capture: true, signal: ac.signal })

  function close(toGame) {
    clearTimeout(mapTimer); story?.stop(); story = null; desk?.destroy(); ac.abort(); root.remove(); current = null
    if (setup) setup.inert = false
    if (toGame) return
    coach.hush()
    if (test) { clearTest(); testStrip(null) }
    refreshEntry()   // the menu's Continue line may be out of date
  }
  current = { close, el: root }
  openCampaign.close = () => current?.close()
  const start = () => {
    if (ac.signal.aborted) return
    build()
    if (opening) tell()
    else {
      draw()
      if (askNew) askRestart()
    }
  }
  if (desks) start()
  else {
    if (!opening) advance(slot)   // the story moves on at once; only the looks are loaded after
    loadDesk().then(start)
  }
  return current
}
