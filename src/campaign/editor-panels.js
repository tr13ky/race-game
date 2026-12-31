// The side panel's forms: one for each kind of box, and the campaign settings.
import * as D from './data.js'
import { h, btn, img, select, stepper, plural } from './editor-dom.js'
import { ICON } from './editor-cards.js'
import { effectRows, condEditor, gotoRow } from './editor-rows.js'
import { pickPicture } from './editor-pictures.js'
import { preview } from './puzzle-box.js'
import { roomPanel } from './editor-room.js'
import { desktopPanel } from './editor-desktop.js'

const BRAIN_LABEL = { easy: 'Easy (plays like Biden)', medium: 'Medium (plays like Bernie)', hard: 'Hard (plays like Trump)', overthrow: 'Overthrow hunter (DeSantis)', rl: 'Very hard (Obama)', lincoln: 'Hardest (Abe Lincoln)' }
const FEATURE_LABEL = {
  popularity: ['Popularity', 'Bonuses at +3 and -3, locked at -10'],
  money: ['Money', 'Unused cards earn money'], shop: ['Shop', 'Buy cards between turns'], classified: ['Classified', 'Face-down cards'],
  policies: ['New policies', 'Election winners draw policies'], overthrow: ['Overthrow', 'Win by holding Districts'],
}

export const president = id => D.PRESIDENTS.find(p => p.id === id) || { id, name: id, years: '', portrait: null, policy: [], note: '' }
export function portrait(parent, src, name, cls = '') {
  const box = h('div', 'ce-face ' + cls, parent)
  const initials = () => { box.textContent = String(name).split(' ').map(w => w[0]).join('').slice(0, 3) || '?' }
  if (src) img('', box, src).onerror = initials
  else initials()
  return box
}

// A part of the panel that folds. It remembers being open while the editor is.
function section(E, parent, key, title, summary, { open = false, hint } = {}) {
  const s = h('section', 'ce-sec', parent); s.dataset.path = key
  const isOpen = E.open.has(key) ? E.open.get(key) : open
  const head = btn('ce-shead', s, null, () => { E.open.set(key, !isOpen); E.redraw() })
  head.setAttribute('aria-expanded', String(isOpen)); head.dataset.sec = key
  h('i', 'ce-caret', head, isOpen ? '\u25be' : '\u25b8')
  h('h3', '', head, title)
  const sum = h('span', 'ce-sum', head, summary || '')
  if (!isOpen) return null
  const body = h('div', 'ce-sbody', s); body.head = sum
  if (hint) h('p', 'ce-hint', body, hint)
  return body
}
function field(parent, label, cls = '') {
  const f = h('label', 'ce-field ' + cls, parent); h('span', '', f, label)
  return f
}
// a text box that saves as it is typed, without redrawing the panel underneath the cursor
function text(E, parent, label, value, key, onInput, { rows = 0, placeholder = '', cls = '' } = {}) {
  const f = field(parent, label, cls)
  const i = h(rows ? 'textarea' : 'input', '', f)
  if (rows) i.rows = rows
  i.value = value || ''; i.placeholder = placeholder; i.dataset.f = key.split('|')[0]
  i.oninput = () => { onInput(i.value); E.changed({ redraw: false, coalesce: key }) }
  return i
}
function pages(E, parent, list, key, label = 'Page', { speakers = false } = {}) {
  const box = h('div', 'ce-pages', parent)
  list.forEach((page, i) => {
    const line = h('div', 'ce-line', box)
    const head = h('div', 'ce-lhead', line)
    h('b', '', head, `${label} ${i + 1}`)
    const src = D.pageImage(page)
    const count = h('small', '', head)
    const up = btn('ce-link', head, 'up', () => { list.splice(i - 1, 0, ...list.splice(i, 1)); E.changed() }, `Move ${label} ${i + 1} up`); up.disabled = !i
    btn('ce-link', head, 'Listen', () => {
      if (!window.speechSynthesis) return E.say('This browser cannot read aloud.', true)
      window.speechSynthesis.cancel(); window.speechSynthesis.speak(new SpeechSynthesisUtterance(t.value))
    })
    // a picture for this page alone; without one the box's picture stays up
    const choose = () => pickPicture(E, { title: `${label} ${i + 1}: picture`, value: src, none: 'No picture of its own', done: v => { list[i] = D.makePage(D.pageText(list[i]), v, D.pageSpeaker(list[i])); E.changed() } })
    const pic = btn('ce-link ce-pagepicbtn', head, 'Picture', choose, `A picture for ${label.toLowerCase()} ${i + 1} only`); pic.dataset.a = 'page-picture'
    btn('ce-link', head, 'Remove', () => { list.splice(i, 1); E.changed() }, `Remove ${label.toLowerCase()} ${i + 1}`).dataset.a = 'remove-page'
    if (src) {
      const thumb = btn('ce-pagepic', line, null, choose, 'Change the picture of this page'); img('', thumb, src, `Picture of ${label.toLowerCase()} ${i + 1}`)
    }
    const t = h('textarea', '', line); t.value = D.pageText(page); t.rows = 3; t.dataset.page = i; t.setAttribute('aria-label', `${label} ${i + 1}`)
    t.placeholder = 'What is said or shown'
    const measure = () => { const n = t.value.trim() ? t.value.trim().split(/\s+/).length : 0; count.textContent = n ? plural(n, 'word') : 'empty'; count.classList.toggle('long', n > 45) }
    t.oninput = () => { list[i] = D.makePage(t.value, D.pageImage(list[i]), D.pageSpeaker(list[i])); measure(); E.changed({ redraw: false, coalesce: `${key}:${i}` }) }
    if (speakers) {
      const s = h('input', 'ce-wide ce-speaker', line); s.value = D.pageSpeaker(list[i]) || ''; s.dataset.speaker = i
      s.placeholder = 'Speaker on this page (empty = same as above)'; s.setAttribute('aria-label', `Speaker of ${label.toLowerCase()} ${i + 1}`)
      s.oninput = () => { list[i] = D.makePage(t.value, D.pageImage(list[i]), s.value); E.changed({ redraw: false, coalesce: `${key}:${i}:speaker` }) }
    }
    measure()
  })
  btn('ce-btn small', box, `+ Add ${label.toLowerCase()}`, () => { list.push(''); E.changed(); E.focus(`textarea[data-page="${list.length - 1}"]`) }).dataset.a = 'add-page'
}
function pictureRow(E, parent, value, label, set, { faces = false, none, fallback } = {}) {
  const row = h('div', 'ce-picrow', parent)
  const b = btn('ce-thumb', row, null, () => pickPicture(E, { title: label, value, faces, none, done: v => { set(v); E.changed() } }))
  b.dataset.a = 'picture'
  const shown = value || fallback
  if (shown) img('', b, shown, label)
  else h('span', '', b, '+')
  const words = h('div', '', row)
  h('b', '', words, label)
  const r = h('div', 'ce-row', words)
  btn('ce-btn small', r, value ? 'Change' : 'Choose or upload', () => b.click())
  if (value) btn('ce-link', r, none ? 'use the usual one' : 'remove', () => { set(null); E.changed() })
}

// title, start marker, test run, duplicate, delete: the same on every kind of box
function head(E, parent, id, n) {
  const top = h('div', 'ce-phead', parent)
  const line = h('div', 'ce-row', top)
  h('i', `ce-kind t-${n.type}`, line, { fight: 'Fight', scene: 'Choice scene', room: 'Room', puzzle: 'Puzzle', branch: 'Auto branch', end: 'Ending' }[n.type] || n.type)
  if (E.data.start.node === id) h('i', 'ce-flag start', line, 'The story starts here')
  else btn('ce-btn small', line, 'Start the story here', () => { E.data.start.node = id; E.changed() }).dataset.a = 'set-start'
  h('span', 'ce-sp', line)
  btn('ce-x', line, '\u00d7', () => E.openNode(null), 'Close this panel')
  const t = h('input', 'ce-title', top); t.value = n.title || ''; t.placeholder = E.titleOf(id); t.dataset.f = 'title'
  t.setAttribute('aria-label', n.type === 'room' ? 'Room name' : 'Box title'); t.title = n.type === 'room' ? 'The name of the room. The player sees it.' : 'The name on the map. The player never sees it.'
  t.oninput = () => { n.title = t.value; E.changed({ redraw: false, coalesce: `title:${id}` }) }
  const acts = h('div', 'ce-row', top)
  btn('ce-btn go', acts, '\u25b6 Play from here', () => E.playFrom(id)).dataset.a = 'play-from'
  btn('ce-btn', acts, 'Duplicate', () => E.duplicate(id)).dataset.a = 'duplicate'
  btn('ce-btn danger', acts, 'Delete', () => E.remove(id)).dataset.a = 'delete'
}

export function drawNodePanel(E, parent, id) {
  const n = D.boxAt(E.data, id)
  head(E, parent, id, n)
  const body = h('div', 'ce-pbody', parent)
  E.problemsAt(body, id)
  if (n.type === 'scene') scene(E, body, id, n)
  else if (n.type === 'fight') fight(E, body, id, n)
  else if (n.type === 'branch') branch(E, body, id, n)
  else if (n.type === 'end') ending(E, body, id, n)
  else if (n.type === 'puzzle') puzzle(E, body, id, n)
  else if (n.type === 'room') roomPanel(E, body, id, n.room, { section, pictureRow })
}

// ---------- puzzle ----------
function puzzle(E, body, id, n) {
  const p = D.puzzleOf(n)
  const which = section(E, body, 'puzzle', 'The puzzle', p ? p.name : 'none yet', { open: true, hint: 'The player gets a board and has to win this turn. Their campaign deck and money are not used and do not change.' })
  if (which) {
    if (p) {
      h('rt-x', 'ce-pzname', which, p.name)
      preview(which, p.position, E.CARDS)
    } else h('p', 'ce-note', which, n.puzzle ? 'This puzzle is missing. Choose another.' : 'No puzzle yet.')
    const row = h('div', 'ce-row', which)
    btn('ce-btn' + (p ? '' : ' go'), row, p ? 'Choose another' : 'Choose a puzzle', () => E.pickPuzzle(id)).dataset.a = 'choose-puzzle'
    btn('ce-btn', row, 'Make a new puzzle', () => E.makePuzzle(id, true)).dataset.a = 'new-puzzle'
    if (p) {
      if (p.custom) btn('ce-btn', row, 'Edit', () => E.makePuzzle(id, false)).dataset.a = 'edit-puzzle'
      btn('ce-btn', row, 'Try it', () => E.tryPuzzle(id)).dataset.a = 'try-puzzle'
    }
  }
  const before = section(E, body, 'intro', 'Before the puzzle', n.intro.length ? plural(n.intro.length, 'page') : 'nothing', { open: true, hint: 'Optional. Shown and read out before the puzzle.' })
  if (before) pages(E, before, n.intro, `intro:${id}`)
  const rules = section(E, body, 'rules', 'Tries', n.tries ? plural(n.tries, 'try').replace('trys', 'tries') : 'no limit', { open: true })
  if (rules) {
    const row = h('div', 'ce-row', rules)
    h('span', 'ce-word', row, 'Failed tries before it counts as failed')
    stepper(row, n.tries, { min: 0, max: 20, label: 'tries', onChange: v => { n.tries = v; E.changed() } })
    h('span', 'ce-word', row, n.tries ? '' : 'No limit')
    const check = (key, text) => {
      const l = h('label', 'ce-check', rules)
      const k = h('input', '', l); k.type = 'checkbox'; k.checked = !!n[key]; k.dataset.a = key
      h('span', '', l, text)
      k.onchange = () => { n[key] = k.checked; E.changed() }
    }
    check('canSkip', 'The player can give up (that counts as failed)')
    if (D.canFail(n)) check('countLoss', 'Failing it counts as one loss')
  }
  const res = section(E, body, 'after', 'What happens after', '', { open: true })
  if (!res) return
  const w = h('div', 'ce-card win', res)
  h('b', '', w, 'If the player solves it')
  gotoRow(E, w, id, 'win', n.win)
  effectRows(E, w, n.win, `eff:${id}:w`)
  const fails = D.canFail(n)
  const lo = h('div', 'ce-card lose' + (fails ? '' : ' off'), res)
  h('b', '', lo, 'If the player fails')
  if (!fails) {
    h('p', 'ce-note', lo, 'This cannot happen: tries have no limit and there is no "Give up". Set a number of tries or allow giving up.')
    return
  }
  const seg = h('div', 'ce-seg col', lo)
  for (const [mode, label] of [['go', 'The story goes somewhere else'], ['life', 'Lose a life, then try the puzzle again']]) {
    const b = btn('', seg, label, () => { n.lose.mode = mode; E.changed() }); b.dataset.mode = mode
    b.setAttribute('aria-pressed', String(n.lose.mode === mode))
  }
  if (n.lose.mode === 'life' && !E.data.lives) {
    const note = h('div', 'ce-note', lo, 'Lives are switched off, so the player just tries again. ')
    btn('ce-link', note, 'Set lives in Campaign settings', () => E.openSettings())
  }
  if (n.lose.mode === 'go') gotoRow(E, lo, id, 'lose', n.lose)
  effectRows(E, lo, n.lose, `eff:${id}:l`)
}

// ---------- choice scene ----------
function scene(E, body, id, n) {
  const who = section(E, body, 'scene', 'What the player sees', plural(n.text.length, 'page'), { open: true })
  if (who) {
    text(E, who, 'Who is speaking', n.speaker, `speaker|${id}`, v => { n.speaker = v }, { placeholder: 'For example: Jim, your new boss', cls: 'full' })
    headingRow(E, who, id, n, 'who is speaking, else the box title')
    pictureRow(E, who, n.image, 'Picture', v => { n.image = v })
    const seg = h('div', 'ce-row', who)
    h('span', 'ce-word', seg, 'Shown as')
    const styles = h('div', 'ce-seg', seg)
    for (const [v, t] of [['window', 'Window'], ['chat', 'Chat'], ['terminal', 'Terminal']]) {
      const b = btn('', styles, t, () => { if (v === 'window') delete n.style; else n.style = v; E.changed() }); b.dataset.style = v
      b.setAttribute('aria-pressed', String((n.style || 'window') === v))
    }
    if (n.style) h('p', 'ce-hint', who, 'The chat and terminal looks are not made yet: for now it shows as a window.')
    pages(E, who, n.text, `text:${id}`, 'Page', { speakers: true })
  }
  const ch = section(E, body, 'choices', 'What the player can do', n.choices.length ? plural(n.choices.length, 'choice') : 'just "Continue"', { open: true })
  if (!ch) return
  n.choices.forEach((c, i) => {
    const card = h('div', 'ce-card', ch); card.dataset.choice = i
    const top = h('div', 'ce-lhead', card)
    h('b', '', top, `Choice ${i + 1}`)
    const move = by => { n.choices.splice(i + by, 0, ...n.choices.splice(i, 1)); E.changed() }
    const up = btn('ce-link', top, 'up', () => move(-1), `Move choice ${i + 1} up`); up.disabled = !i
    const dn = btn('ce-link', top, 'down', () => move(1), `Move choice ${i + 1} down`); dn.disabled = i === n.choices.length - 1
    btn('ce-link', top, 'Remove', () => { n.choices.splice(i, 1); E.changed() }, `Remove choice ${i + 1}`).dataset.a = 'remove-choice'
    const t = h('input', 'ce-wide', card); t.value = c.text; t.placeholder = 'What the button says'; t.dataset.choicetext = i; t.setAttribute('aria-label', `Choice ${i + 1} text`)
    t.oninput = () => { c.text = t.value; E.changed({ redraw: false, coalesce: `choice:${id}:${i}` }) }
    gotoRow(E, card, id, `choice:${i}`, c)
    effectRows(E, card, c, `eff:${id}:c${i}`)
    condEditor(E, card, c.if, v => { if (v) c.if = v; else { delete c.if; c.if = null; c.hide = false } }, `cond:${id}:c${i}`, { addLabel: '+ Only allowed if\u2026' })
    if (c.if) {
      const l = h('label', 'ce-check', card)
      const k = h('input', '', l); k.type = 'checkbox'; k.checked = !!c.hide
      h('span', '', l, 'Hide this choice when it is not allowed (otherwise it shows greyed out)')
      k.onchange = () => { c.hide = k.checked; E.changed() }
      if (!c.hide) {
        const why = h('input', 'ce-wide', card); why.value = c.why || ''; why.placeholder = "Why it's locked (empty: the reason is made up for you)"
        why.dataset.why = i; why.setAttribute('aria-label', `Why choice ${i + 1} is locked`)
        why.oninput = () => { if (why.value) c.why = why.value; else delete c.why; E.changed({ redraw: false, coalesce: `choice:${id}:${i}:why` }) }
      }
    }
  })
  btn('ce-btn go', ch, '+ Add choice', () => {
    // the first choice takes over where "Continue" was going
    const first = !n.choices.length
    n.choices.push({ text: '', if: null, hide: false, to: first ? n.next?.to ?? null : null, effects: first ? n.next?.effects || [] : [] })
    if (first) n.next = { to: null, effects: [] }
    E.changed(); E.focus(`input[data-choicetext="${n.choices.length - 1}"]`)
  }).dataset.a = 'add-choice'
  if (!n.choices.length) {
    const card = h('div', 'ce-card', ch)
    h('b', '', card, 'With no choices the player gets one "Continue" button.')
    n.next ||= { to: null, effects: [] }
    gotoRow(E, card, id, 'next', n.next, 'Continue goes to')
    effectRows(E, card, n.next, `eff:${id}:n`)
  }
}

// ---------- auto branch ----------
function branch(E, body, id, n) {
  h('p', 'ce-hint', body, 'The player sees nothing here. The first rule that is true decides where the story goes.')
  n.rules.forEach((r, i) => {
    const card = h('div', 'ce-card', body); card.dataset.rule = i
    const top = h('div', 'ce-lhead', card)
    h('b', '', top, i ? `Otherwise, if (rule ${i + 1})` : 'If (rule 1)')
    const move = by => { n.rules.splice(i + by, 0, ...n.rules.splice(i, 1)); E.changed() }
    const up = btn('ce-link', top, 'up', () => move(-1), `Move rule ${i + 1} up`); up.disabled = !i
    const dn = btn('ce-link', top, 'down', () => move(1), `Move rule ${i + 1} down`); dn.disabled = i === n.rules.length - 1
    btn('ce-link', top, 'Remove', () => { n.rules.splice(i, 1); E.changed() }, `Remove rule ${i + 1}`)
    condEditor(E, card, r.if, v => { r.if = v }, `cond:${id}:r${i}`, { need: true, addLabel: '+ Add the check' })
    gotoRow(E, card, id, `rule:${i}`, r, 'then go to')
    effectRows(E, card, r, `eff:${id}:r${i}`)
  })
  btn('ce-btn go', body, '+ Add rule', () => { n.rules.push({ if: { what: 'losses', op: '>=', value: 3 }, to: null, effects: [] }); E.changed() }).dataset.a = 'add-rule'
  const card = h('div', 'ce-card', body)
  h('b', '', card, n.rules.length ? 'In every other case' : 'Always (there are no rules yet)')
  n.else ||= { to: null, effects: [] }
  gotoRow(E, card, id, 'else', n.else, 'go to')
  effectRows(E, card, n.else, `eff:${id}:e`)
}

// the name at the top of the player's window, when the box title is only for the map
function headingRow(E, parent, id, n, usual) {
  text(E, parent, `Name at the top of the window (empty: ${usual})`, n.heading || '', `heading|${id}`, v => { if (v) n.heading = v; else delete n.heading }, { cls: 'full' })
}

// ---------- ending ----------
function ending(E, body, id, n) {
  const chips = h('div', 'ce-seg', body)
  for (const [v, t] of [[true, 'A good ending'], [false, 'A bad ending']]) {
    const b = btn('', chips, t, () => { n.good = v; E.changed() }); b.setAttribute('aria-pressed', String(!!n.good === v))
  }
  const s = section(E, body, 'ending', 'What the player sees', plural(n.text.length, 'page'), { open: true, hint: 'After this the player sees their numbers (fights won, losses, turns, minutes, top path) and "New campaign".' })
  if (!s) return
  headingRow(E, s, id, n, 'the box title')
  pictureRow(E, s, n.image, 'Picture', v => { n.image = v })
  pages(E, s, n.text, `text:${id}`)
}

// ---------- fight ----------
// ---------- the player's decks ----------
function addDeck(E, after) {
  const data = E.data
  E.askName('New deck', 'It starts as a copy of your main deck. You change its cards in Campaign settings.', `Deck ${D.playerDecks(data).length + 1}`, name => {
    if (D.playerDecks(E.data).some(d => d.name === name)) { E.say('There is already a deck with that name.', true); return E.redraw() }
    const id = D.newDeckId(E.data)
    E.data.decks = [...(E.data.decks || []), { id, name, cards: D.clone(E.data.start.deck) }]
    after?.(id)
    E.open.set('decks', true)
    E.changed()
  }, () => E.redraw())
}
function renameDeck(E, deck) {
  E.askName('Rename deck', 'The player sees this name.', deck.name, name => {
    if (name === deck.name) return
    if (D.playerDecks(E.data).some(d => d.name === name)) return E.say('There is already a deck with that name.', true)
    if (deck.id === D.MAIN) E.data.start.deckName = name
    else E.data.decks.find(d => d.id === deck.id).name = name
    E.changed()
  })
}
function duplicateDeck(E, deck) {
  let name = `${deck.name} (copy)`
  for (let n = 2; D.playerDecks(E.data).some(d => d.name === name); n++) name = `${deck.name} (copy ${n})`
  E.data.decks = [...(E.data.decks || []), { id: D.newDeckId(E.data), name, cards: D.clone(deck.cards) }]
  E.changed()
}
function deleteDeck(E, deck) {
  const remove = to => {
    D.deckRefs(E.data, deck.id, (holder, key) => { holder[key] = to })
    E.data.decks = E.data.decks.filter(d => d.id !== deck.id)
    E.changed()
    E.say(`Deck "${deck.name}" deleted.`, false, { undo: true })
  }
  const used = D.deckRefs(E.data, deck.id)
  if (!used) return remove(D.MAIN)
  const m = E.modal(`Delete "${deck.name}"?`)
  h('p', '', m.body, `It is used in ${plural(used, 'place')}. Which deck should be used there instead?`)
  let to = D.MAIN
  select('ce-wide', m.body, D.playerDecks(E.data).filter(d => d.id !== deck.id).map(d => [d.id, d.name]), to, v => { to = v }, 'Use this deck instead').dataset.a = 'deck-instead'
  const row = h('div', 'ce-row end', m.body)
  btn('ce-btn', row, 'Cancel', m.close)
  btn('ce-btn danger', row, 'Delete the deck', () => { m.close(); remove(to) }).dataset.a = 'confirm'
}
// near the top of a fight: which of the player's decks is used in it
function playerDeckRow(E, body, r) {
  const data = E.data, now = r.playerDeck || D.MAIN, gone = !D.deckById(data, now)
  const row = h('div', 'ce-deckrow', body)
  h('b', '', row, 'Player uses')
  const s = select('ce-to', row, [...D.playerDecks(data).map(d => [d.id, d.name]), ...(gone ? [[now, 'A deck that was deleted']] : []), ['\u0000new', '+ New deck\u2026']], now, v => {
    if (v !== '\u0000new') { r.playerDeck = v; return E.changed() }
    s.value = now
    addDeck(E, id => { r.playerDeck = id })
  }, 'Player uses')
  s.dataset.a = 'player-deck'
  if (D.hasDecks(data)) btn('ce-btn small', row, 'Edit decks', () => E.openDecks(), 'Change the cards of the decks, in Campaign settings')
}
function playerDecksSection(E, body) {
  const data = E.data, many = D.hasDecks(data)
  const sec = section(E, body, 'decks', 'Player decks', many ? plural(data.decks.length + 1, 'deck') : 'just one', { open: true,
    hint: 'The player never picks a deck: each fight says which one is used. Every deck keeps what was bought, won and purged while it was in use. Money is shared.' })
  if (!sec) return
  for (const deck of D.playerDecks(data)) {
    const main = deck.id === D.MAIN
    const card = h('div', 'ce-card ce-pdeck', sec); card.dataset.deck = deck.id
    const top = h('div', 'ce-row', card)
    h('b', '', top, deck.name)
    const used = Object.values(data.nodes).filter(n => n.type === 'fight' && D.fightDeck(data, n) === deck.id).length
    h('small', 'ce-hint', top, used ? `used in ${plural(used, 'fight')}` : 'no fight uses it')
    h('span', 'ce-sp', top)
    btn('ce-btn small', top, 'Rename', () => renameDeck(E, deck)).dataset.a = 'rename-deck'
    btn('ce-btn small', top, 'Duplicate', () => duplicateDeck(E, deck)).dataset.a = 'duplicate-deck'
    if (main) h('p', 'ce-hint', card, 'Its cards are under "Starting deck and money" above.')
    else {
      btn('ce-btn small danger', top, 'Delete', () => deleteDeck(E, deck)).dataset.a = 'delete-deck'
      E.cards.deckEditor(card, deck.cards, { key: `pdeck-${deck.id}`, what: deck.name })
    }
  }
  btn('ce-btn go', sec, '+ Add deck', () => addDeck(E)).dataset.a = 'add-deck'
}

function fight(E, body, id, r) {
  const p = president(r.president)
  playerDeckRow(E, body, r)
  const who = section(E, body, 'president', 'Who you fight', r.name || p.name, { open: true })
  if (who) {
    const row = h('div', 'ce-herorow', who)
    const b = btn('ce-who', row, null, () => E.pickPresident('Which president is this fight against?', q => {
      r.president = q.id
      if (!r.policyNote) r.policyNote = q.note || ''
      E.changed()
    }), 'Change president')
    b.dataset.a = 'president'
    portrait(b, r.portrait || p.portrait, r.name || p.name, 'big'); h('small', '', b, 'Change president')
    const fields = h('div', 'ce-fields', row)
    text(E, fields, 'Name shown (empty = the president)', r.name, `name|${id}`, v => { r.name = v }, { placeholder: p.name, cls: 'full' })
    select('', field(fields, 'Opponent skill'), D.BRAINS.map(x => [x, BRAIN_LABEL[x] || x]), r.brain, v => { r.brain = v; E.changed() })
    const vp = h('div', 'ce-field', fields); h('span', '', vp, 'VP to win')
    stepper(vp, r.vp, { min: 1, max: 30, label: 'VP to win', onChange: v => { r.vp = v; E.changed() } })
    const turns = h('div', 'ce-field ce-turns', fields); h('span', '', turns, 'Win in')
    const row2 = h('div', 'ce-row', turns)
    if (r.turns) {
      stepper(row2, r.turns, { min: 1, max: 99, label: 'turns to win in', onChange: v => { r.turns = v; E.changed() } })
      h('span', 'ce-word', row2, 'turns')
    }
    const free = h('label', 'ce-check', row2), none = h('input', '', free); none.type = 'checkbox'; none.checked = !r.turns; none.dataset.a = 'no-limit'
    h('span', '', free, 'No limit')
    none.onchange = () => { r.turns = none.checked ? 0 : D.defaultTurns(r.vp); E.changed() }
    text(E, who, "Words above the opponent's name (empty: Simulation and its number)", r.kicker || '', `kicker|${id}`, v => { if (v) r.kicker = v; else delete r.kicker }, { cls: 'full' })
    pictureRow(E, who, r.portrait, 'Face', v => { r.portrait = v }, { faces: true, none: "The president's own face", fallback: p.portrait })
    text(E, who, 'Lesson name (short line under the name)', r.lesson, `lesson|${id}`, v => { r.lesson = v }, { placeholder: 'What this fight teaches', cls: 'full' })
    const l = h('label', 'ce-check', who)
    const k = h('input', '', l); k.type = 'checkbox'; k.checked = !!r.checkpoint; k.dataset.a = 'checkpoint'
    h('span', '', l, 'Checkpoint: after too many losses the player comes back to this fight')
    k.onchange = () => { r.checkpoint = k.checked; E.changed() }
  }

  const res = section(E, body, 'after', 'What happens after', '', { open: true })
  if (res) {
    r.win ||= { to: null, effects: [] }
    r.lose ||= { mode: 'retry', to: null, effects: [] }
    const w = h('div', 'ce-card win', res)
    h('b', '', w, 'If the player wins')
    gotoRow(E, w, id, 'win', r.win)
    effectRows(E, w, r.win, `eff:${id}:w`)
    const lo = h('div', 'ce-card lose', res)
    h('b', '', lo, 'If the player loses')
    const seg = h('div', 'ce-seg col', lo)
    for (const [mode, label] of [['retry', 'Try the same fight again'], ['life', 'Lose a life, then try again'], ['go', 'The story goes somewhere else']]) {
      const b = btn('', seg, label, () => { r.lose.mode = mode; E.changed() }); b.dataset.mode = mode
      b.setAttribute('aria-pressed', String((r.lose.mode || 'retry') === mode))
    }
    if (r.lose.mode === 'life' && !E.data.lives) {
      const note = h('div', 'ce-note', lo, 'Lives are switched off, so this is a plain retry. ')
      btn('ce-link', note, 'Set lives in Campaign settings', () => E.openSettings())
    }
    if (r.lose.mode === 'go') gotoRow(E, lo, id, 'lose', r.lose)
    effectRows(E, lo, r.lose, `eff:${id}:l`)
  }

  const fs = section(E, body, 'features', 'What is switched on', D.FEATURES.filter(f => (f === 'popularity' ? r.features[f] !== false : r.features[f])).length + ' of ' + D.FEATURES.length)
  if (fs) {
    const chips = h('div', 'ce-chips', fs)
    for (const f of D.FEATURES) {
      const on = f === 'popularity' ? r.features[f] !== false : !!r.features[f]   // popularity is on unless said otherwise
      const b = btn('ce-toggle' + (on ? ' on' : ''), chips, null, () => { r.features[f] = !on; E.changed() })
      b.dataset.feature = f; b.setAttribute('aria-pressed', String(on))
      h('i', '', b, on ? 'ON' : 'OFF')
      const t = h('span', '', b); h('b', '', t, FEATURE_LABEL[f][0]); h('small', '', t, FEATURE_LABEL[f][1])
    }
  }
  const od = section(E, body, 'deck', "Opponent's deck", plural(r.deck.length, 'card'), { hint: 'Click a card to swap it. Use + and \u2212 for copies.' })
  if (od) E.cards.deckEditor(od, r.deck, { key: 'deck', what: "the opponent's deck", opponent: true })
  const pk = section(E, body, 'pick', 'Card pick before the fight', r.pick.length ? plural(r.pick.length, 'card') : 'none', { hint: 'The player chooses one of these and adds it to their deck. Leave empty for no pick.' })
  if (pk) E.cards.slotRow(pk, r.pick, { key: 'pick', what: 'the card pick', get: e => e, set: (i, e) => { r.pick[i] = e }, make: e => e })
  const sh = section(E, body, 'shop', 'Shop', r.shop.length ? `${r.shop.length} for sale` : 'empty', { hint: 'These cards are for sale in this fight only. Each one can be bought once.' })
  if (sh) E.cards.slotRow(sh, r.shop, { key: 'shop', what: 'the shop', get: s => s.card, set: (i, e) => { r.shop[i] = { ...r.shop[i], card: e } }, make: e => ({ card: e }), priced: true })
  const po = section(E, body, 'policies', 'Policies in play', plural(r.policies.filter(x => x !== null).length, 'policy').replace('policys', 'policies'), { hint: 'A rule that sits in a District from the start. Click a District to choose.' })
  if (po) E.cards.drawPolicies(po, r, p)
  const said = Object.values(r.lines || {}).filter(x => x.trim()).length
  const li = section(E, body, 'lines', 'Voice lines', said ? plural(said, 'line') : 'none', { hint: 'What the narrator says. Leave a box empty to stay quiet. Short is best: about 25 words.' })
  if (li) { r.lines ||= {}; E.cards.drawLines(li, r) }
}

// ---------- Jim's computer ----------
export const drawDesktop = (E, parent) => desktopPanel(E, parent, { section, pictureRow })

// ---------- campaign settings ----------
export function drawSettings(E, parent) {
  const data = E.data
  const top = h('div', 'ce-phead', parent)
  const line = h('div', 'ce-row', top)
  h('h3', '', line, 'Campaign settings'); h('span', 'ce-sp', line)
  btn('ce-x', line, '\u00d7', () => E.openNode(null), 'Close this panel')
  const body = h('div', 'ce-pbody', parent)
  E.problemsAt(body, null)

  const st = section(E, body, 'start', 'Starting deck and money', `${plural(data.start.deck.length, 'card')}, $${data.start.money}`, { open: true, hint: 'What the player begins with. What they buy, win or purge carries on.' })
  if (st) {
    E.cards.deckEditor(st, data.start.deck, { key: 'start', what: 'your starting deck' })
    const row = h('div', 'ce-row', st); img('ce-ic', row, ICON.money, 'money')
    stepper(row, data.start.money, { min: 0, max: 99, label: 'starting money', onChange: v => { data.start.money = v; E.changed() } })
  }
  playerDecksSection(E, body)
  const op = section(E, body, 'story', 'Opening', plural(data.story.opening.length, 'page'), { open: true, hint: 'Shown and read out when a new campaign starts, one page at a time. No pages: no opening.' })
  if (op) pages(E, op, data.story.opening, 'opening')
  const lv = section(E, body, 'lives', 'Lives', data.lives ? plural(data.lives, 'life').replace('lifes', 'lives') : 'off', { open: true, hint: 'How many losses before the player goes back to the last checkpoint. Off means no lives.' })
  if (lv) {
    const row = h('div', 'ce-row', lv)
    stepper(row, data.lives || 0, { min: 0, max: 20, label: 'lives', onChange: v => { data.lives = v; E.changed() } })
    h('span', 'ce-word', row, data.lives ? 'lives' : 'Off')
    if (data.lives) {
      const said = (key, label, hint) => text(E, lv, label, data[key] || '', key, v => { if (v) data[key] = v; else delete data[key] }, { placeholder: hint, cls: 'full' })
      said('lifeText', 'Said when a life is lost. If filled in, the player also sees which bot they are (Bot 1, Bot 2...)', 'Empty: "You lost a life."')
      said('outText', 'Said when all lives are gone', 'Empty: "No lives left."')
    }
  }
  data.counters ||= []
  const co = section(E, body, 'counters', 'Your own counters', data.counters.length ? String(data.counters.length) : 'none', { open: true, hint: 'Numbers you make up and track, for example "Bribes taken". Change them on any way out and check them in conditions.' })
  if (co) {
    data.counters.forEach((name, i) => {
      const row = h('div', 'ce-row', co)
      h('b', 'ce-counter', row, name)
      const hide = h('label', 'ce-check', row), tick = h('input', '', hide); tick.type = 'checkbox'; tick.checked = !!data.hidden?.includes(name)
      h('span', '', hide, 'Secret from the player')
      tick.onchange = () => { data.hidden = (data.hidden || []).filter(x => x !== name); if (tick.checked) data.hidden.push(name); E.changed() }
      btn('ce-btn small', row, 'Rename', () => E.askName('Rename counter', '', name, to => {
        if (data.counters.includes(to)) return E.say('There is already a counter with that name.', true)
        data.counters[i] = to; renameCounter(data, name, to); E.changed()
      }))
      btn('ce-btn small danger', row, 'Delete', () => { data.counters.splice(i, 1); E.changed(); E.say(`Counter "${name}" deleted.`, false, { undo: true }) })
    })
    btn('ce-btn small', co, '+ New counter', () => E.askName('New counter', 'For example "Bribes taken".', '', to => {
      if (!data.counters.includes(to)) data.counters.push(to)
      E.changed()
    })).dataset.a = 'new-counter'
  }
}
function renameCounter(data, from, to) {
  if (data.hidden) data.hidden = data.hidden.map(x => (x === from ? to : x))
  const walk = v => {
    if (!v || typeof v !== 'object') return
    if (v.what === `counter:${from}`) v.what = `counter:${to}`
    if (v.counter?.name === from) v.counter.name = to
    Object.values(v).forEach(walk)
  }
  walk(data.nodes); walk(data.rooms); walk(data.desktop)
}
