// The campaign screen: everything happens on the desktop inside Jim's computer (desk/). The map window has what you have
// faced and who is next, its folder the next opponent, the card pick, your cards and Start. Scenes, purges and endings
// (scene.js) open in the prompt or chat window, rooms in the webcam window. Also used for a test run (slot 'test').
// The desk is loaded when the campaign is first opened, so the start menu stays fast.
import './campaign.css'
import { ROBOT, load, newCampaign, advance, move, replayFrom, setPick, play, clearTest, opponent, cardTable, refreshEntry, count, backToEditor, livesLine, botName, takeWanted } from './campaign.js'
import { coach } from './coach.js'
import { openingOf, puzzleOf, deckName, hasDecks, toBeContinued } from './data.js'
import { artFor } from './art.js'
import * as S from './story.js'
import { showOpening } from './opening.js'
import { playFilm, filmWanted, filmOff } from './film.js'
import { showScene, showEnding, showPurge, showPuzzle } from './scene.js'
import { testStrip } from './strip.js'

const DISTRICTS = ['Capital', 'Heartland', 'Coast']
const words = t => String(t).replace(/\{(\w+)\}/g, (_, k) => ({ money: 'money', vote: 'votes', pop: 'popularity', atk: 'Attack', corp: 'corporations' }[k] || k))
let current = null
let desks = null, loading = null   // the desk's code, once loaded
const loadDesk = () => (loading ||= Promise.all([import('./desk/index.js'), import('./desk/screens.js'), import('./desk/apps.js'), import('./desk/intro.js'), import('./desk/art/paper.js')])
  .then(async ([a, b, c, d, e]) => {
    // the robot is there as soon as the first window is
    const robot = new Image(); robot.src = ROBOT
    await robot.decode().catch(() => {})
    return (desks = { ...a, ...b, ...c, ...d, ...e })
  }))
const introSaid = new Set()

// A room behind a door that has no picture and is not Jim's own is the basement hallway.
function isHall(data, id) {
  const rooms = data.rooms || {}, room = id?.startsWith('room:') && rooms[id.slice(5)]
  const own = data.desktop?.apps.find(a => a.id === 'webcam')?.to || 'room:' + Object.keys(rooms)[0]
  return !!room && !room.picture && id !== own && Object.values(rooms).some(r => r.objects.some(o => o.kind === 'door' && o.to === id))
}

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
  let film = null     // the opening film, while it is up

  const root = h('rt-x', 'cg')   // rt-x: our words stay words
  root.id = 'cg'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'Campaign')
  // a small menu in the corner: the way out and starting over
  const corner = h('div', 'cg-menu'); corner.hidden = true   // until the desk's styles are here
  if (test) h('span', 'cg-testnote', corner, 'Test run. Your real campaign is not touched.')
  const burger = button('cg-burger', corner, null, () => menu(top.hidden))
  burger.setAttribute('aria-label', 'Menu'); burger.setAttribute('aria-haspopup', 'true'); burger.setAttribute('aria-expanded', 'false')
  burger.innerHTML = '<svg viewBox="0 0 20 16" aria-hidden="true"><path d="M2 3h16M2 8h16M2 13h16" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>'
  const top = h('div', 'cg-top', corner); top.hidden = true
  const menu = open => { top.hidden = !open; burger.setAttribute('aria-expanded', String(open)) }
  top.addEventListener('click', () => menu(false))
  root.addEventListener('pointerdown', e => { if (!corner.contains(e.target)) menu(false) })
  if (!test) button('cg-link cg-replay', top, 'Replay the opening', () => tell(() => burger.focus({ preventScroll: true }), true))
  if (!test) button('cg-plain cg-new', top, 'New campaign', askRestart)
  button('cg-x', top, '\u00d7', () => close()).setAttribute('aria-label', test ? 'End test' : 'Back to start menu')
  root.append(corner)
  document.body.append(root)
  if (setup) setup.inert = true
  let desk = null, mapBox, ladder, tally, main, log, mapTimer = 0
  let net = null, peek = null   // the internet window; a picture of a room looked at from afar
  let view = null, at = ''      // the step on the screen (null during the opening) and where it is
  function build() {
    desk = desks.createDesk(root, { onApp })
    corner.hidden = false
    mapBox = h('div', 'cgd-map', desk.body('map'))
    const paper = desks.sheetArt()
    mapBox.style.setProperty('--holes', paper.side); mapBox.style.setProperty('--rings', paper.rings); mapBox.style.setProperty('--folds', paper.folds)
    root.style.setProperty('--doodle', desks.DOODLE)
    const left = h('div', 'cgd-left', mapBox)
    ladder = h('ol', 'cg-ladder', left)
    tally = h('div', 'cgd-tally', left)
    main = h('div', 'cg-main', mapBox)
    log = h('div', 'cgd-log', desk.body('prompt'))
    desk.cam.onScreen(name => screen({ binder: 'deck', trash: 'purge', notes: 'rules' }[name]))
    net = desks.internet(desk.body('net'), {
      get: () => { const s = load(slot); return { data: s.data, state: s.state } },
      read: id => {
        let out
        move(slot, s => (out = S.readPage(s, id)).state)
        const changed = out.changed && out.page.effects.length > 0
        if (changed) refresh(); else drawDock(load(slot))
        return changed ? out.state.notes : []
      },
    })
  }
  // the screens close up: the binder, the trash can, the notes
  function screen(name) {
    const save = load(slot)
    if (!save) return
    if (name === 'map') return desk.open('map')
    // the internet and the chat are windows of their own once the desktop has them
    const has = id => desks.computer(save.data, save.state).apps.some(a => a.id === id)
    if ((name === 'internet' || name === 'chat') && has(name)) { desk.open(name === 'chat' ? 'chat' : 'net'); return onApp(name) }
    const p = popup()
    p.wrap.classList.add('cgd-close', 's-' + name)
    const features = save.state.round?.features
    desks.fillScreen(p.box, name, { state: save.state, data: save.data, cards: CARDS, features, zoom: id => zoom(id, features) })
    button('cg-go cgd-done', p.box, 'Close', p.close).focus()
  }
  // the dock: what the computer has now, plus the window the story is using
  function drawDock(save) {
    const list = view ? [...desks.computer(save.data, save.state).apps] : ['webcam', 'prompt', 'map'].map(id => ({ id }))
    const need = view?.type === 'scene' && view.node.style === 'chat' ? 'chat' : view?.type === 'room' ? 'webcam' : view?.type === 'fight' ? 'map' : 'prompt'
    if (!list.some(a => a.id === need)) list.push({ id: need })
    desk.dock(list)
  }
  // an icon was pressed: the window is open, now put in it what it shows
  function onApp(id) {
    peek?.remove(); peek = null
    if (id === 'net') id = 'internet'   // the dock names its window, the story names the app
    let save = load(slot)
    if (!view || !save?.data.desktop) return
    const before = desks.computer(save.data, save.state).apps.find(a => a.id === id)
    if (before?.fresh) { move(slot, s => S.seeApp(s, id)); save = load(slot) }
    if (id === 'internet') { net.draw(); net.focus() }
    if (id === 'chat') drawChats(save)
    if (id === 'webcam' && before?.to && before.to !== save.state.node && !S.webcamDark(save.state)) {
      const picture = S.nodeOf({ ...save.state, chat: null, node: before.to })?.room?.picture
      if (picture) { peek = h('img', 'cgd-peek', desk.body('cam')); peek.alt = ''; peek.onerror = () => peek?.remove(); peek.src = picture }
    }
    drawDock(save)
  }
  // the conversations, unless one is being held
  function drawChats(save) {
    const body = desk.body('chat')
    const names = desks.seenBots(save.data, save.state)
    if (names.length) desks.botList(body, names, desks.ink)
    if (save.state.chat || (view?.type === 'scene' && view.node.style === 'chat')) return body.querySelector(':scope>.cgd-chats')?.remove()
    desks.chatList(body, desks.computer(save.data, save.state).chats, id => { move(slot, s => S.openChat(s, id).state); draw() })
  }
  // something done at the computer changed things: everything is brought up to date, the scene underneath is not restarted
  function refresh() {
    const step = advance(slot)
    if (!step || !view) return
    const { save } = step, state = save.state
    drawLadder(save, step.view)
    drawTally(save)
    drawDock(save)
    desk.cam.dark(S.webcamDark(state))
    if (test) testStrip(state)
    if (at !== `${step.view.type}|${state.node}|${state.chat?.node || ''}`) { draw(); return }
    view = step.view
    if (view.type === 'scene') story?.update?.(view)
    if (view.type === 'room') { story?.stop(); story = desk.cam.showRoom(view, { onClose: () => close(), use: id => useThing(view, id), hall: id => isHall(save.data, id) }) }
    if (view.type === 'fight') { main.replaceChildren(); const scroll = h('div', 'cg-scroll', main), foot = h('div', 'cg-foot', main); folder(save, view, '', scroll, foot) }
    net.draw()
  }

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
  function restart() { introSaid.clear(); looking = false; clearStory(); newCampaign(); net?.reset(); tell(null, filmWanted()) }
  // started at once, inside the player's click, so it may have sound
  function startFilm() {
    if (test || filmOff()) return
    coach.hush()
    film?.stop()
    film = playFilm(root)
  }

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
  // The opening film if asked for (or already running), then the opening scene over this screen, then the campaign.
  // Never for a test run.
  function tell(after, withFilm) {
    if (withFilm) startFilm()
    const mine = film
    if (!mine) return pagesOf(after)
    // the desk waits underneath, its windows where the film's last picture has them
    clearStory()
    view = null
    main.hidden = true
    drawDock(load(slot))
    desk.show('idle')
    desk.cam.state({})
    desk.cam.dark(false)
    mine.done.then(() => {
      if (ac.signal.aborted || film !== mine) return
      film = null
      setTimeout(() => { if (!ac.signal.aborted && !film) pagesOf(after) }, mine.fade())
    })
  }
  function pagesOf(after) {
    const pages = test ? [] : openingOf(load(slot)?.data)
    const done = () => {
      clearStory()
      draw()
      after?.()
    }
    if (!pages.length) return done()
    coach.hush()
    log.replaceChildren()
    view = null
    drawDock(load(slot))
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
    button('cg-go cgd-done', p.box, 'Close', p.close).focus()
  }
  function cardThumb(parent, id, n, features) {
    const b = button('cg-thumb', parent, null, () => zoom(id, features))
    const i = h('img', '', b); i.src = artFor(CARDS, id, features); i.alt = CARDS[id].name
    if (n > 1) h('b', '', b, '\u00d7' + n)
    return b
  }
  // the cards speak for themselves: a heading only for the pile that needs telling apart
  function pile(parent, label, entries, cls, features, heading = true) {
    const box = h('div', 'cg-pile ' + cls, parent)
    box.setAttribute('role', 'group'); box.setAttribute('aria-label', `${label}, ${entries.length} cards`)
    if (heading) h('h4', '', box, `${label} (${entries.length})`)
    const row = h('div', 'cg-thumbs', box)
    const counts = new Map()
    for (const e of entries) counts.set(e.id, (counts.get(e.id) || 0) + 1)
    for (const [id, n] of counts) cardThumb(row, id, n, features)
    if (!entries.length) h('span', 'cg-none', row, 'Nothing')
  }

  // ---------- the map: the opponents behind you and the one you face, nothing else ----------
  function rung(kind, { mark, pres, title, sub, onClick, label }) {
    const li = h('li', 'cg-rung ' + kind, ladder)
    const b = button('', li, null, onClick)
    b.disabled = !onClick && kind !== 'now'
    if (ladder.children.length > 1) li.insertAdjacentHTML('afterbegin', desks.wayArrow(kind.startsWith('done')))
    if (kind === 'now') b.insertAdjacentHTML('beforeend', desks.nowRing())
    h('span', 'cg-n', b, mark)
    face(b, pres)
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
      if (x.type === 'scene' || x.type === 'room' || x.type === 'puzzle') return
      const pres = opponent(x), n = ++fights
      rung(x.won ? 'done' : 'done lost', { mark: x.won ? '\u2713' : '\u2717', pres, title: pres.name, sub: words(x.lesson || ''),
        onClick: canReplay && x.snap ? () => ask(`Play round ${n} again?`, `You go back to the deck and money you had before ${pres.name}. Your progress after it is lost.`, 'Play again', () => { looking = false; replayFrom(slot, i); draw() }) : null,
        label: `Simulation ${n}, ${pres.name}, ${x.won ? 'won' : 'lost'}` })
    })
    if (view.type !== 'fight') return
    const pres = opponent(view.node), at = ++fights
    rung('now', { mark: String(at), pres, title: pres.name, sub: words(view.node.lesson || ''), label: `Simulation ${at}, ${pres.name}, next` })
  }
  const scrollNow = () => ladder.querySelector('.now')?.scrollIntoView({ block: 'nearest' })

  // ---------- the right side ----------
  function draw() {
    clearStory()
    const step = advance(slot)
    if (!step) { if (test) return close(); newCampaign(); return draw() }
    const { save } = step, state = save.state
    view = step.view; at = `${view.type}|${state.node}|${state.chat?.node || ''}`
    if (test) testStrip(state)
    drawLadder(save, view)
    drawTally(save)
    peek?.remove(); peek = null
    desk.body('chat').replaceChildren()
    net.draw()
    drawDock(save)
    const online = !!state.flags?.includes('online')
    desk.cam.stopRoom()
    desk.cam.state({ online })
    desk.cam.dark(S.webcamDark(state))
    desk.next(null)

    const note = [state.notice ? livesLine(state.notice, save.data) : '', state.notes.join(', ')].filter(Boolean).join('  ')
    main.replaceChildren()
    main.hidden = !['fight', 'end', 'tbc'].includes(view.type)
    const scroll = h('div', 'cg-scroll', main), foot = h('div', 'cg-foot', main)
    const wanted = takeWanted()
    // after the step is on the screen: the computer opens where it was asked for
    if (wanted !== null) queueMicrotask(() => {
      const c = desks.computer(save.data, load(slot).state)
      const id = c.apps.find(a => a.id === wanted)?.id || c.apps.find(a => a.fresh)?.id || c.apps[0]?.id
      if (id && !ac.signal.aborted) { desk.open(id === 'internet' ? 'net' : id === 'webcam' ? 'cam' : id); onApp(id) }
    })
    if (view.type === 'fight') return drawFight(save, view, note, scroll, foot)
    // a chat scene is in the bot chat, everything else that is said in the prompt window
    const where = view.type === 'scene' && view.node.style === 'chat' ? 'chat' : 'prompt'
    const windowFor = () => { desk.show(where === 'chat' ? 'chat' : 'talk'); return desk.body(where) }

    if (view.type === 'scene') {
      coach.hush()
      desk.cam.state({ online, talk: true })
      const to = windowFor()
      const met = where === 'chat' ? desks.botList(to, desks.seenBots(save.data, state), desks.ink) : null
      over(() => showScene(to, { view, note, ink: desks.ink, onSpeaker: met, onClose: () => close(), onChoose: i => { move(slot, s => S.choose(s, i)); draw() } }))
      return
    }
    if (view.type === 'room') {
      coach.hush()
      desk.show('room')
      over(() => desk.cam.showRoom(view, { note, onClose: () => close(), use: id => useThing(view, id), hall: id => isHall(save.data, id) }))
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
        title: tbc ? 'To be continued' : node.heading || node.title || 'The end', good, note, onClose: () => close(),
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
  function useThing(room, id) {
    const to = room.objects.find(o => o.id === id)?.to
    move(slot, s => S.use(s, id))
    draw()
    if (to?.startsWith('screen:')) screen(to.slice(7))
  }

  // the next opponent's folder: who, the goal, the card pick, your cards and Start
  function folder(save, view, note, scroll, foot) {
    const state = save.state, round = view.round, pres = opponent(round), feats = round.features || {}
    const n = count(state)
    let start = null
    if (note) h('div', 'cg-changed', scroll, note)
    const hero = h('div', 'cg-hero', scroll)
    face(hero, pres, 'big')
    hero.insertAdjacentHTML('beforeend', desks.paperclip())
    const info = h('div', 'cg-info', hero)
    h('div', 'cg-kicker', info, view.node.kicker || `Simulation ${n}`)
    h('h3', '', info, pres.name)
    h('div', 'cg-years', info, pres.years)
    h('div', 'cg-concept', info, words(round.lesson || ''))
    h('div', 'cg-goal', info, `First to ${round.vp} VP wins`)
    if (round.turns) h('div', 'cg-goal cg-limit', info, `Win in ${round.turns} ${round.turns === 1 ? 'turn' : 'turns'}`)
    if (state.switched) h('div', 'cg-using', info, `You're using: ${deckName(save.data, state.deckId)}`)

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
    return start
  }
  function drawFight(save, view, note, scroll, foot) {
    const state = save.state, round = view.round, said = `${slot}|${state.node}|${state.visits[state.node]}`
    // Jim says his line in the prompt window first; the map opens when it is typed, or at once if it was said before
    const fresh = !introSaid.has(said)
    introSaid.add(said)
    let next = null
    const toMap = () => {
      clearTimeout(mapTimer); next?.remove()
      desk.show('map'); desk.next('map'); scrollNow(); desk.cam.state({ online: !!load(slot).state.flags?.includes('online') })
      const start = main.querySelector('.cg-start')
      if (start && !start.disabled && !root.querySelector('.cg-pop')) start.focus({ preventScroll: true })
    }
    folder(save, view, note, scroll, foot)
    if (round.lines.intro) {
      if (fresh) { desk.show('talk'); desk.cam.state({ talk: true }) }
      const quote = h('div', 'cg-quote', log)
      if (fresh) next = button('cg-go cgd-tomap', log, 'Next', () => toMap())
      coach.quote(quote, round.lines.intro, { auto: fresh, type: fresh, done: () => { if (fresh) mapTimer = setTimeout(toMap, 1200) } })
      next?.focus({ preventScroll: true })
    }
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
    const bot = botName(save.data, state)
    if (bot) h('b', 'cgd-botname', tally, bot)
    if (state.money > 0 || state.round?.features?.money !== false) {
      const coins = h('div', 'cgd-coins', tally); coins.setAttribute('aria-hidden', 'true')
      for (let i = 0; i < 2; i++) { const c = h('img', '', coins); c.src = 'icons/money.png'; c.alt = '' }
      h('b', '', coins, String(state.money))
    }
    const deck = button('cgd-deck', tally, null, () => screen('deck'))
    deck.setAttribute('aria-label', `Your deck, ${state.deck.length} cards`)
    for (const e of state.deck.slice(0, 3)) { const i = h('img', '', deck); i.src = artFor(CARDS, e.id, state.round?.features); i.alt = '' }
    h('b', '', deck, String(state.deck.length))
  }
  function yours(parent, state, showMoney, { data, features } = {}) {
    const box = h('div', 'cg-yours', parent)
    // a name shows only when the story has more decks than one
    const name = hasDecks(data) ? deckName(data, state.deckId || 'main') : 'Your deck'
    pile(box, name, state.deck, 'deck', features, name !== 'Your deck')
    if (state.purged.length) pile(box, 'Purged', state.purged, 'purged', features)
    if (showMoney || state.money > 0) {
      const m = h('div', 'cg-money', box)
      m.setAttribute('role', 'group'); m.setAttribute('aria-label', `Money ${state.money}`)
      const v = h('div', '', m); const i = h('img', '', v); i.src = 'icons/money.png'; i.alt = ''; h('b', '', v, String(state.money))
    }
  }

  window.addEventListener('keydown', e => {
    const editor = document.getElementById('ce')
    // an editor or settings window on top of this screen keeps its keys
    if ((editor && editor.offsetParent !== null && root.compareDocumentPosition(editor) & Node.DOCUMENT_POSITION_FOLLOWING) || document.getElementById('st-ovl')?.offsetParent) return
    if (!e.ctrlKey) e.stopPropagation()   // no game hotkeys underneath
    if (film) {
      if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); film.skip() }
      else if (e.key === 'Tab') e.preventDefault()
      return
    }
    // words typed into the internet are only words
    if (e.key !== 'Escape' && e.target.matches?.('.cgn input')) return
    const pop = root.querySelector('.cg-pop')
    if (e.key === 'Escape' && !top.hidden) { e.preventDefault(); menu(false); burger.focus(); return }
    if (e.key === 'Escape' && pop) { e.preventDefault(); pop.remove(); return }
    const turn = pop && { ArrowLeft: '.cgd-turn .prev', ArrowRight: '.cgd-turn .next' }[e.key]
    if (turn) { e.preventDefault(); pop.querySelector(turn)?.click(); return }
    if (!desk) { if (e.key === 'Escape') { e.preventDefault(); close() } return }
    if (!pop && !desk.away && story?.key(e)) { e.preventDefault(); return }
    // Escape comes back from a window looked at on the side, then closes as ever
    if (e.key === 'Escape') { e.preventDefault(); if (!desk.back()) close() }
  }, { capture: true, signal: ac.signal })

  function close(toGame) {
    clearTimeout(mapTimer); film?.stop(); film = null; story?.stop(); story = null; desk?.destroy(); ac.abort(); root.remove(); current = null
    if (setup) setup.inert = false
    if (toGame) return
    coach.hush()
    if (test) { clearTest(); testStrip(null) }
    refreshEntry()   // the menu's Continue line may be out of date
  }
  current = { close, el: root }
  openCampaign.close = () => current?.close()
  if (opening && filmWanted()) startFilm()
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
