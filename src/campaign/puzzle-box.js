// The campaign's puzzle boxes outside the story itself: choosing a puzzle for a box, the puzzle maker on behalf of a box,
// and trying a puzzle out. The box being worked on waits in sessionStorage (race.campaign.box), so it survives the page
// reloads a test game needs.
import * as D from './data.js'
import { reloadInto, raceRef, startHook } from './campaign.js'
import { openEditor as openMaker, closeEditor as closeMaker } from '../puzzle-editor.js'
import { startBoxPuzzle } from '../puzzle.js'
import { loadDraft, draftKey, repair } from '../puzzle-draft.js'
import { cleanPosition, positionKey, blankDraft } from '../puzzle-data.js'
import { getStore } from '../puzzle-store.js'
import { h, btn, img } from './editor-dom.js'

const BOX = 'race.campaign.box'
const table = name => (0, eval)(name)
const clean = position => cleanPosition(position, table('CARDS'), table('POLICIES'))
let memory = null
function readBox() {
  try { return JSON.parse(sessionStorage.getItem(BOX)) || memory } catch (e) { return memory }
}
function writeBox(v) {
  memory = v
  try { if (v) sessionStorage.setItem(BOX, JSON.stringify(v)); else sessionStorage.removeItem(BOX) } catch (e) { /* blocked */ }
}

// ---------- the puzzle maker, for a box ----------
function draftFrom(node) {
  const p = node.puzzle?.from === 'custom' ? node.puzzle : null
  if (!p) return blankDraft()
  const players = p.position.players || []
  const d = { title: p.name, hint: p.hint, author: '', position: p.position, popStart: players.map(x => (x.popStart !== undefined && x.popStart !== x.pop ? x.popStart : null)) }
  const out = repair(d)
  if (p.solved) out.solved = draftKey(out.position)
  return out
}
// id: the box's id. node: the box as it is now ("Make a new puzzle" starts empty, "Edit" from what it holds).
export function makePuzzle(id, node, { fresh = false } = {}) {
  writeBox({ node: id, draft: fresh ? blankDraft() : draftFrom(node) })
  if (raceRef().G) return reloadInto({ screen: 'maker' })   // the maker's test game needs an unused page
  showMaker()
}
const toEditor = attach => {
  const node = readBox()?.node
  closeMaker(); writeBox(null)
  window.__campaignEditor?.({ node, attach })
}
export function showMaker() {
  if (!readBox()) return false
  openMaker(raceRef(), startHook(), {
    box: {
      load: () => readBox()?.draft,
      save: draft => writeBox({ node: readBox()?.node, draft }),
      back: () => toEditor(),
      use: (draft, position) => toEditor({ from: 'custom', position, name: draft.title.trim(), hint: draft.hint.trim(), solved: !!draft.solved && draftKey(draft.position) === draft.solved }),
      test: puzzle => testPuzzle(puzzle),
    },
  })
  return true
}
export function testPuzzle(puzzle) {
  const race = raceRef()
  if (race.G) return reloadInto({ screen: 'boxtest', puzzle })
  const key = positionKey(puzzle.position)
  startBoxPuzzle(race, startHook(), 'boxtest', { title: puzzle.title || 'Your puzzle', hint: puzzle.hint, position: clean(puzzle.position), custom: true }, {
    sub: 'Testing your puzzle',
    again: () => reloadInto({ screen: 'boxtest', puzzle }),
    leave: () => reloadInto({ screen: 'maker' }),
    solved: () => {
      const box = readBox()
      if (!box) return
      try { if (positionKey(clean(box.draft.position)) === key) { box.draft.solved = draftKey(box.draft.position); writeBox(box) } } catch (e) { /* the draft changed */ }
    },
  })
}
// "Try it" on a box: play what it holds, with no effect on anything, and come back to the box.
export function tryPuzzle(id, node) {
  const p = D.puzzleOf(node)
  if (!p) return false
  if (raceRef().G) { reloadInto({ screen: 'try', node: id, puzzle: node.puzzle }); return true }
  const position = p.custom ? clean(D.clone(p.position)) : p.position
  startBoxPuzzle(raceRef(), startHook(), 'boxtry', { title: p.name, hint: p.hint, position, custom: p.custom }, {
    sub: 'Trying it out',
    again: () => reloadInto({ screen: 'try', node: id, puzzle: node.puzzle }),
    leave: () => reloadInto({ screen: 'editor', node: id }),
  })
  return true
}
// after the reload a test game asked for
export function resumeBox(go) {
  if (go.screen === 'maker') return showMaker()
  if (go.screen === 'boxtest') { testPuzzle(go.puzzle); return true }
  if (go.screen === 'try') {
    try { if (tryPuzzle(go.node, { puzzle: go.puzzle })) return true } catch (e) { console.warn(e) }
    window.__campaignEditor?.({ node: go.node })
    return true
  }
  return false
}

// ---------- choosing one ----------
// A small picture of a position: the points, then the cards in your hand and on the board.
export function preview(parent, position, CARDS) {
  const box = h('div', 'ce-pzprev', parent)
  const [you, rival] = position.players
  h('small', '', box, `You ${you.vp || 0} VP, rival ${rival.vp || 0}. First to ${position.vpTarget} wins.`)
  const idOf = c => (typeof c === 'string' ? c : c.id)
  const board = (position.districts || []).flatMap(d => d.cards || [])
  const rows = [['Your hand', [...(you.hand || []), ...(you.classified || [])]], ['On the board', board]]
  for (const [label, cards] of rows) {
    if (!cards.length) continue
    const row = h('div', 'ce-pzcards', box)
    h('span', '', row, label)
    for (const c of cards.slice(0, 9)) {
      const def = CARDS[idOf(c)]
      if (def?.img) img(typeof c === 'object' && c.owner === 1 ? 'rival' : '', row, def.img, def.name).title = def.name
    }
    if (cards.length > 9) h('b', '', row, `+${cards.length - 9}`)
  }
  return box
}
const linkId = text => {
  const t = String(text).trim()
  const m = /[?&]puzzle=([A-Za-z0-9_-]{1,64})/.exec(t) || /^([0-9]{13}-[a-z0-9]{8})$/.exec(t)
  return m ? m[1] : null
}
// E: the editor (modal, say, CARDS). done(puzzle) gets what goes into the box.
export function pickPuzzle(E, done) {
  const m = E.modal('Choose a puzzle', { wide: true })
  const take = puzzle => { m.close(); done(puzzle) }
  const row = (parent, title, position, puzzle) => {
    const r = h('div', 'ce-pzrow', parent)
    const words = h('div', 'ce-pzwords', r)
    h('rt-x', 'ce-pzname', words, title)
    preview(words, position, E.CARDS)
    const b = btn('ce-btn go', r, 'Use', () => take(puzzle))
    b.dataset.a = 'use-puzzle'; b.setAttribute('aria-label', `Use ${title}`)
    return r
  }
  h('h4', 'ce-gtitle', m.body, 'From a share link')
  const paste = h('div', 'ce-row', m.body)
  const input = h('input', 'ce-wide', paste); input.placeholder = 'Paste a puzzle link'; input.dataset.a = 'puzzle-link'; input.setAttribute('aria-label', 'Puzzle link')
  const note = h('p', 'ce-hint', m.body, '')
  const get = btn('ce-btn', paste, 'Get it', async () => {
    const id = linkId(input.value)
    if (!id) { note.textContent = 'That does not look like a puzzle link.'; return }
    get.disabled = true; note.textContent = 'Loading...'
    try {
      const store = await getStore()
      if (!store) note.textContent = 'Player puzzles cannot be reached from here.'
      else {
        const p = await store.get(id)
        if (!p) note.textContent = 'That puzzle was not found.'
        else return take({ from: 'custom', position: p.position, name: p.title, hint: p.hint, solved: true })
      }
    } catch (e) { note.textContent = e.message || 'Could not load the puzzle.' }
    get.disabled = false
  })
  get.dataset.a = 'get-link'
  h('h4', 'ce-gtitle', m.body, 'Yours')
  const mine = h('div', 'ce-pzlist', m.body)
  const draft = loadDraft()
  let draftPosition = null
  try { draftPosition = clean(draft.position) } catch (e) { /* not playable yet */ }
  const hasCards = p => p && (p.players[0].hand.length || p.districts.some(d => d.cards.length))
  if (hasCards(draftPosition)) {
    const title = draft.title.trim() || 'Your unfinished puzzle'
    row(mine, title, draftPosition, { from: 'custom', position: draftPosition, name: draft.title.trim(), hint: draft.hint.trim(), solved: !!draft.solved && draftKey(draft.position) === draft.solved }).dataset.puzzle = 'draft'
  }
  const none = h('p', 'ce-hint', mine, mine.childElementCount ? '' : 'Puzzles you have made show here. Or press "Make a new puzzle".')
  getStore().then(store => store?.list({ sort: 'mine' })).then(page => {
    for (const p of page?.items || []) {
      if (!p.mine) continue
      row(mine, p.title, p.position, { from: 'custom', position: p.position, name: p.title, hint: p.hint, solved: true }).dataset.puzzle = p.id
      none.textContent = ''
    }
  }).catch(e => console.warn(e))
  h('h4', 'ce-gtitle', m.body, 'Built into the game')
  const list = h('div', 'ce-pzlist', m.body)
  for (const p of D.builtinPuzzles()) row(list, p.title || p.id, p.position, { from: 'builtin', id: p.id }).dataset.puzzle = p.id
}
