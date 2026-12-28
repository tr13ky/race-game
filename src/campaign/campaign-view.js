// The campaign screen: the ladder of presidents on the left; on the right the next opponent, the card pick, your cards and Start.
// Also used for the editor's test run (slot 'test').
import './campaign.css'
import { load, newCampaign, replayFrom, setPick, play, clearTest, president, cardTable, refreshEntry } from './campaign.js'
import { coach } from './coach.js'
import { openingOf } from './data.js'
import { showOpening } from './opening.js'

const DISTRICTS = ['Capital', 'Heartland', 'Coast']
const words = t => String(t).replace(/\{(\w+)\}/g, (_, k) => ({ money: 'money', vote: 'votes', pop: 'popularity', atk: 'Attack', corp: 'corporations' }[k] || k))
let current = null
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

  const root = h('rt-x', 'cg')   // rt-x: our words stay words
  root.id = 'cg'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'Campaign')
  const top = h('div', 'cg-top', root)
  h('h2', '', top, 'Campaign')
  if (test) h('span', 'cg-testnote', top, 'Test run. Your real campaign is not touched.')
  h('span', 'cg-sp', top)
  const replay = test ? null : button('cg-link cg-replay', top, 'Replay the opening', () => tell(() => replay.focus({ preventScroll: true })))
  if (!test) button('cg-plain cg-new', top, 'New campaign', askRestart)
  button('cg-x', top, '\u00d7', () => close()).setAttribute('aria-label', test ? 'End test' : 'Back to start menu')
  const body = h('div', 'cg-body', root)
  const ladder = h('ol', 'cg-ladder', body)
  const main = h('div', 'cg-main', body)
  document.body.append(root)
  if (setup) setup.inert = true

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
    ask('Start a new campaign?', 'Your progress, deck and money are thrown away.', 'New campaign', () => { introSaid.clear(); newCampaign(); tell() })
  }
  // The opening scene over this screen, then the ladder. Never for the editor's test run.
  let story = null
  function tell(after) {
    const pages = test ? [] : openingOf(load(slot)?.data)
    const done = () => {
      story = null; top.inert = body.inert = false
      draw()
      ladder.querySelector('.now')?.scrollIntoView({ block: 'nearest' })
      after?.()
    }
    if (!pages.length) return done()
    coach.hush()
    top.inert = body.inert = true
    story = showOpening(root, pages, done)
  }
  function zoom(id) {
    const p = popup()
    p.wrap.classList.add('cg-zoom')
    const i = h('img', '', p.box); i.src = CARDS[id].img; i.alt = CARDS[id].name
    button('cg-plain', p.box, 'Close', p.close).focus()
  }
  function cardThumb(parent, id, n) {
    const b = button('cg-thumb', parent, null, () => zoom(id))
    const i = h('img', '', b); i.src = CARDS[id].img; i.alt = CARDS[id].name
    if (n > 1) h('b', '', b, '\u00d7' + n)
    b.title = CARDS[id].name
    return b
  }
  function pile(parent, label, entries, cls) {
    const box = h('div', 'cg-pile ' + cls, parent)
    h('h4', '', box, `${label} (${entries.length})`)
    const row = h('div', 'cg-thumbs', box)
    const counts = new Map()
    for (const e of entries) counts.set(e.id, (counts.get(e.id) || 0) + 1)
    for (const [id, n] of counts) cardThumb(row, id, n)
    if (!entries.length) h('span', 'cg-none', row, 'Nothing')
  }

  function draw() {
    const save = load(slot)
    if (!save) { newCampaign(); return draw() }
    const rounds = save.data.rounds, at = save.current, done = at >= rounds.length
    if (replay) replay.hidden = !openingOf(save.data).length
    ladder.replaceChildren()
    rounds.forEach((r, i) => {
      const pres = president(r.president), state = i < at ? 'done' : i === at ? 'now' : 'locked'
      const li = h('li', 'cg-rung ' + state, ladder)
      const b = button('', li, null, state === 'done' && !test ? () => ask(`Play round ${i + 1} again?`, `You go back to the deck and money you had before ${pres.name}. Your progress after it is lost.`, 'Play again', () => { replayFrom(slot, i); draw() }) : null)
      b.disabled = state === 'locked' || (test && state === 'done')
      h('span', 'cg-n', b, state === 'done' ? '\u2713' : String(i + 1))
      face(b, pres)
      const t = h('span', 'cg-rtext', b)
      h('b', '', t, pres.name); h('small', '', t, words(r.lesson || ''))
      b.setAttribute('aria-label', `Simulation ${i + 1}, ${pres.name}, ${state === 'done' ? 'won' : state === 'now' ? 'next' : 'locked'}`)
      if (state === 'now') li.setAttribute('aria-current', 'step')
    })

    main.replaceChildren()
    const scroll = h('div', 'cg-scroll', main), foot = h('div', 'cg-foot', main)
    const state = save.snapshots[at]
    if (done) {
      h('h3', 'cg-won', scroll, 'You won every election.')
      h('p', 'cg-sub', scroll, 'Click a president on the left to play that round again.')
      yours(scroll, state, true)
      if (!test) button('cg-go cg-start', foot, 'New campaign', askRestart)
      else button('cg-go cg-start', foot, 'End test', () => close())
      return
    }
    const round = rounds[at], pres = president(round.president), feats = round.features || {}
    const hero = h('div', 'cg-hero', scroll)
    face(hero, pres, 'big')
    const info = h('div', 'cg-info', hero)
    h('div', 'cg-kicker', info, `Simulation ${at + 1} of ${rounds.length}`)
    h('h3', '', info, pres.name)
    h('div', 'cg-years', info, pres.years)
    h('div', 'cg-concept', info, words(round.lesson || ''))
    h('div', 'cg-goal', info, `First to ${round.vp} VP wins`)
    if (round.lines.intro) coach.quote(h('div', 'cg-quote', info), round.lines.intro, { auto: !introSaid.has(slot + at) })
    introSaid.add(slot + at)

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

    const picked = round.pick.includes(save.picked[at]) ? save.picked[at] : null
    let start = null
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
        const i = h('img', '', b); i.src = CARDS[id].img; i.alt = CARDS[id].name
        b.setAttribute('aria-pressed', String(picked === id))
        b.dataset.id = id
      }
    }
    yours(scroll, state, feats.money !== false)
    const need = round.pick.length > 0 && !picked
    start = button('cg-go cg-start', foot, need ? 'Choose a card first' : 'Start election', () => { close(true); play(slot) })
    start.disabled = need
    if (!need) start.focus({ preventScroll: true })
  }
  function yours(parent, state, showMoney) {
    const box = h('div', 'cg-yours', parent)
    pile(box, 'Your deck', state.deck, 'deck')
    if (state.purged.length) pile(box, 'Purged', state.purged, 'purged')
    if (showMoney || state.money > 0) {
      const m = h('div', 'cg-money', box)
      h('h4', '', m, 'Money')
      const v = h('div', '', m); const i = h('img', '', v); i.src = 'icons/money.png'; i.alt = 'Money'; h('b', '', v, String(state.money))
    }
  }

  window.addEventListener('keydown', e => {
    if (document.getElementById('ce') || document.getElementById('st-ovl')?.offsetParent) return
    if (!e.ctrlKey) e.stopPropagation()   // no game hotkeys underneath
    if (story) {
      if (e.key === 'Escape') { e.preventDefault(); story.skip() }
      else if (e.key === 'ArrowRight') { e.preventDefault(); story.next() }
      return
    }
    if (e.key === 'Escape') { e.preventDefault(); const p = root.querySelector('.cg-pop'); if (p) p.remove(); else close() }
  }, { capture: true, signal: ac.signal })

  function close(toGame) {
    story?.stop(); ac.abort(); root.remove(); current = null
    if (setup) setup.inert = false
    if (toGame) return
    coach.hush()
    if (test) clearTest()
    refreshEntry()   // the menu's Continue line may be out of date
  }
  current = { close, el: root }
  if (opening) tell()
  else {
    draw()
    ladder.querySelector('.now')?.scrollIntoView({ block: 'nearest' })
    if (askNew) askRestart()
  }
  return current
}
