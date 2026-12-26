// "Player puzzles": the community list (Top rated / Newest / Mine), and opening a ?puzzle=ID link.
// Titles and names come from strangers: they only ever go in as text.
import './puzzle-list.css'
import { getStore, storeReason } from './puzzle-store.js'
import { startCustom } from './puzzle.js'
import { el, button, userText, ratingText, customRecord, copyLinkButton, dropPuzzleParam } from './puzzle-ui.js'
import { ONLINE_URL } from './online.js'

const TABS = [['top', 'Top rated'], ['new', 'Newest'], ['mine', 'Mine']]
const EMPTY = { top: 'No puzzles yet. Be the first to make one.', new: 'No puzzles yet. Be the first to make one.', mine: 'You have not published a puzzle yet.' }
let root, RACE, onStart, tab, turn = 0

export function openList(race, start, opts = {}) {
  close()
  RACE = race; onStart = start; tab = TABS.some(t => t[0] === opts.tab) ? opts.tab : 'top'
  root = el('div'); root.id = 'pl'
  root.addEventListener('keydown', e => e.stopPropagation())
  const page = el('div', 'pl-page'), head = el('div', 'pl-head')
  head.append(button('Back', 'pl-btn pl-back', () => { close(); dropPuzzleParam() }), el('h2', '', 'Player puzzles'))
  const tabs = el('div', 'pl-tabs'); tabs.setAttribute('role', 'tablist')
  for (const [key, label] of TABS) {
    const b = button(label, 'pl-tab', () => { tab = key; load() }); b.dataset.tab = key; b.setAttribute('role', 'tab'); tabs.append(b)
  }
  page.append(head, el('p', 'pl-note'), tabs, el('div', 'pl-rows'), el('div', 'pl-foot'))
  root.append(page)
  document.body.append(root)
  if (opts.link) openLink(opts.link); else load()
}
function close() { turn++; document.getElementById('pl')?.remove(); root = null }

function play(row) {
  close()
  const { id, title, author, hint, solution, position, mine } = row
  startCustom(RACE, onStart, 'custom', { id, title, author, hint, solution, position, mine }, tab)
}

// No database here: say why. True when there is nothing more to do.
function unavailable(store) {
  if (store) return false
  root.querySelector('.pl-tabs').hidden = true
  const rows = root.querySelector('.pl-rows'), p = el('p', 'pl-state')
  if (storeReason() === 'embedded') {
    const a = el('a', 'pl-btn go', 'Open the game on the website'); a.href = ONLINE_URL; a.target = '_blank'; a.rel = 'noopener'
    p.textContent = 'Player puzzles do not work inside this page.'
    rows.replaceChildren(p, a)
  } else { p.textContent = 'Sharing is not switched on yet. You can still build and test puzzles.'; rows.replaceChildren(p) }
  return true
}
function state(text, retry) {
  const rows = root.querySelector('.pl-rows'), p = el('p', 'pl-state', text)
  p.setAttribute('role', 'status')
  rows.replaceChildren(p)
  if (retry) rows.append(button('Try again', 'pl-btn go pl-retry', retry))
}

async function openLink(id) {
  const mine = ++turn
  state('Loading the puzzle...')
  try {
    const store = await getStore()
    if (mine !== turn || unavailable(store)) return
    const row = await store.get(id)
    if (mine !== turn) return
    if (row) return play(row)
    dropPuzzleParam()
    root.querySelector('.pl-note').textContent = 'That puzzle was not found. It may have been deleted.'
    load()
  } catch (e) {
    if (mine === turn) state(e.message || 'Could not load the puzzle.', () => openLink(id))
  }
}

async function load(after) {
  const mine = ++turn, sort = tab
  root.querySelectorAll('.pl-tab').forEach(b => { b.classList.toggle('on', b.dataset.tab === sort); b.setAttribute('aria-selected', String(b.dataset.tab === sort)) })
  const rows = root.querySelector('.pl-rows'), foot = root.querySelector('.pl-foot')
  foot.replaceChildren()
  if (after) foot.append(el('p', 'pl-state', 'Loading...')); else state('Loading...')
  try {
    const store = await getStore()
    if (mine !== turn || unavailable(store)) return
    const page = await store.list({ sort, after })
    if (mine !== turn) return
    if (!after) rows.replaceChildren()
    foot.replaceChildren()
    for (const r of page.items) rows.append(rowEl(store, r))
    if (page.next) foot.append(button('Show more', 'pl-btn pl-more', () => load(page.next)))
    else if (!rows.querySelector('.pl-row')) state(EMPTY[sort])
  } catch (e) {
    if (mine !== turn) return
    const text = e.message || 'Could not load the puzzles.'
    if (!after) return state(text, () => load())
    foot.replaceChildren(el('p', 'pl-state', text), button('Try again', 'pl-btn pl-retry', () => load(after)))
  }
}

function rowEl(store, r) {
  const row = el('article', 'pl-row'); row.dataset.id = r.id
  const info = el('div', 'pl-info'), name = el('div', 'pl-title'), meta = el('div', 'pl-meta')
  name.append(userText(r.title))
  if (r.author) { const by = el('span', 'pl-by'); by.append('by ', userText(r.author)); meta.append(by) }
  const rating = el('span', 'pl-rating', r.count > 0 ? `\u2605 ${ratingText(r.sum, r.count)}` : 'New')
  rating.setAttribute('aria-label', r.count > 0 ? `${(r.sum / r.count).toFixed(1)} stars from ${r.count} ratings` : 'Not rated yet')
  meta.append(rating)
  if (customRecord(r.id).solved) meta.append(el('span', 'pl-solved', 'Solved'))
  info.append(name, meta)
  const acts = el('div', 'pl-acts')
  acts.append(button('Play', 'pl-btn go pl-play', () => play(r)), copyLinkButton(r.id, 'pl-btn pl-copy'))
  if (tab === 'mine' && r.mine) {
    const del = el('span', 'pl-del')
    const ask = () => del.replaceChildren(button('Delete', 'pl-btn pl-delete', () => {
      const yes = button('Yes, delete', 'pl-btn danger pl-delete-yes', async () => {
        yes.disabled = true
        try {
          await store.remove(r.id)
          const list = row.parentNode
          row.remove()
          if (list && !list.querySelector('.pl-row') && !root?.querySelector('.pl-more')) state(EMPTY.mine)
        } catch (e) { del.replaceChildren(el('span', 'pl-bad', e.message || 'Could not delete it.'), button('OK', 'pl-btn', ask)) }
      })
      del.replaceChildren(el('span', '', 'Delete for good?'), yes, button('No', 'pl-btn pl-delete-no', ask))
    }))
    ask()
    acts.append(del)
  }
  row.append(info, acts)
  return row
}
