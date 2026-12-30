// The campaign editor (Debug menu > Campaign editor, or the button on the campaign screen on this computer). A map of the
// story: one box per fight, choice scene, auto branch and ending, lines for where each way out leads. Click a box for its
// form. There is a list of campaigns (library.js); players get one of them. Every change is saved in this browser at once, in
// that campaign's own copy, and can be undone. On the dev server each campaign can also be written to its own file.
// Files: map.js (the map), editor-panels.js (forms), editor-rows.js (effects, conditions, goes-to), editor-cards.js
// (decks, shops, policies, voice lines), editor-pictures.js, editor-desktop.js (Jim's computer).
import './editor.css'
import './editor-room.css'
import * as D from './data.js'
import { openLibrary, devServer } from './library.js'
import { h, btn, img, select, plural } from './editor-dom.js'
import { createMap, layout, boxHeight, BOX_W, TYPE_LABEL } from './map.js'
import { cardForms } from './editor-cards.js'
import { drawNodePanel, drawSettings, drawDesktop, president, portrait } from './editor-panels.js'
import { pickPuzzle, makePuzzle, tryPuzzle } from './puzzle-box.js'

const W = window
const VIEW_KEY = 'race.campaign.editview'
const UNDO_STEPS = 150
const STORE_NEARLY_FULL = 4_200_000   // characters; browsers give a page about 5 million
let current = null

// The undo history lives as long as the page. Pictures are kept once and referred to, so 150 steps stay small.
const pictures = [], pictureAt = new Map()
const pack = data => JSON.stringify(data, (k, v) => {
  if (typeof v !== 'string' || v.length < 200 || !v.startsWith('data:')) return v
  if (!pictureAt.has(v)) pictureAt.set(v, pictures.push(v) - 1)
  return '\u0001' + pictureAt.get(v)
})
const unpack = text => JSON.parse(text, (k, v) => (typeof v === 'string' && v[0] === '\u0001' ? pictures[+v.slice(1)] : v))
const hist = { id: null, past: [], future: [], cur: null, key: null, at: 0 }
let lastTest = null

const local = () => ['127.0.0.1', 'localhost'].includes(location.hostname)
// the game's card and policy tables (classic scripts: not properties of window)
const game = name => { try { return (0, eval)(`typeof ${name} !== "undefined" ? ${name} : null`) } catch (e) { return null } }
function cardTable() {
  const all = game('CARDS') || {}
  return all.militia ? all : { ...all, militia: { name: 'Militia', cost: 0, atk: 2, pop: -1, factions: ['Citizen'], campaign: 1, img: 'cards/militia.webp' } }
}

const blank = from => ({
  v: 2, start: { ...D.clone(from.start), node: 'scene-1' }, story: { opening: [] }, lives: 0, counters: [], decks: D.clone(from.decks || []),
  nodes: { 'scene-1': { ...D.newNode('scene'), title: 'First scene', x: 0, y: 0 } },
})

// an outcome only leads somewhere when it is used: a fight's loss goes on only in "go" mode
function outsOf(n) {
  const list = D.outs(n)
  // a thing that stays in its room draws no line back to it
  if (n.type === 'room') return list
  if ((n.type !== 'fight' && n.type !== 'puzzle') || D.lossGoes(n)) return list
  return list.map(o => (o.key === 'lose' ? { ...o, out: { ...o.out, to: null } } : o))
}
function arrange(data) {
  const all = D.boxes(data), pos = layout(all, data.start.node, outsOf)
  for (const [id, p] of Object.entries(pos)) Object.assign(all[id], p)
}
// attach: a puzzle that was made for the box "node"
export function openEditor({ node, attach } = {}) {
  if (current) { if (node) current.openNode(node); return current }
  const CARDS = cardTable()
  const ac = new AbortController(), signal = ac.signal
  const opener = document.activeElement
  const setup = document.getElementById('ui-setup'), wasInert = setup?.inert
  const canWrite = !!import.meta.env?.DEV && local()

  // an old single copy that cannot be read is worth a word, the one time the list takes it over
  let broken = false
  try {
    const raw = !localStorage.getItem(D.MOVED) && localStorage.getItem(D.KEY)
    if (raw) broken = !D.migrate(JSON.parse(raw))
  } catch (e) { broken = true }
  const lib = openLibrary({ server: canWrite ? devServer : null, prepare: arrange })
  let openId = lib.open
  const first = lib.entry(openId)
  let data = first.data, campName = first.name
  if (hist.id !== openId || pack(data) !== hist.cur) Object.assign(hist, { id: openId, past: [], future: [], cur: pack(data), key: null })
  let panel = null   // null | { kind: 'node', id } | { kind: 'settings' } | { kind: 'desktop' } | { kind: 'warnings' }
  let problems = [], modals = [], closed = false
  let saveTimer = 0, checkTimer = 0, mapTimer = 0, toastTimer = 0, saveState = first.edited ? 'saved' : 'shipped'

  const root = h('rt-x', 'ce')
  root.id = 'ce'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'Campaign editor')

  // ---------- top rows ----------
  const top = h('div', 'ce-top', root)
  const campBtn = btn('ce-btn ce-camp', top, null, () => campaignList()); campBtn.dataset.a = 'campaigns'; campBtn.setAttribute('aria-haspopup', 'dialog')
  const status = h('div', 'ce-status', top); status.setAttribute('aria-live', 'polite')
  h('span', 'ce-sp', top)
  const tool = (parent, a, label, run, title, cls = '') => { const b = btn('ce-btn ' + cls, parent, label, run, title); b.dataset.a = a; return b }
  tool(top, 'settings', 'Campaign settings', () => openPanel({ kind: 'settings' }), 'Starting deck, opening, lives and counters')
  if (canWrite) tool(top, 'write', 'Save to game files', saveToFiles, "Write this campaign into its own file in the game's folder")
  tool(top, 'export', 'Export', exportFile, 'Download this campaign as a file')
  tool(top, 'import', 'Import', () => file.click(), 'Add a campaign file to your list')
  const resetBtn = tool(top, 'reset', 'Reset', reset, 'Go back to this campaign as last saved in the game files')
  tool(top, 'close', '\u00d7', close, 'Close the editor', 'ce-close')
  const file = h('input', '', top); file.type = 'file'; file.accept = '.json,application/json'; file.hidden = true; file.dataset.a = 'import-file'
  file.onchange = () => { const f = file.files[0]; file.value = ''; if (f) f.text().then(t => importText(t, f.name)) }

  const bar = h('div', 'ce-toolbar', root)
  for (const [type, label] of Object.entries(TYPE_LABEL)) {
    const b = tool(bar, 'add-' + type, '', () => addNode(type), `Add a ${label.toLowerCase()} in the middle of the map`, 'ce-addnode')
    h('i', 't-' + type, b); h('span', '', b, '+ ' + label)
  }
  h('span', 'ce-gap', bar)
  const undoBtn = tool(bar, 'undo', '\u21b6 Undo', undo, 'Undo (Ctrl+Z)')
  const redoBtn = tool(bar, 'redo', '\u21b7 Redo', redo, 'Redo (Ctrl+Y)')
  h('span', 'ce-gap', bar)
  tool(bar, 'tidy', 'Tidy up', tidy, 'Put the boxes in neat columns')
  tool(bar, 'fit', 'Fit', () => map.fit(), 'Show the whole map')
  tool(bar, 'computer', "Jim's computer", () => openPanel(panel?.kind === 'desktop' ? null : { kind: 'desktop' }), "Jim's computer: its apps, internet pages and conversations")
  tool(bar, 'scratch', 'Start from scratch', scratch, 'An empty map with one scene. Undo brings everything back.')
  h('span', 'ce-sp', bar)
  const warnBtn = tool(bar, 'warnings', 'Warnings', () => openPanel(panel?.kind === 'warnings' ? null : { kind: 'warnings' }), 'What still needs fixing', 'ce-warnbtn')

  const banner = h('div', 'ce-banner', root); banner.hidden = true
  const body = h('div', 'ce-body', root)
  const stage = h('div', 'ce-stage', body)
  const side = h('div', 'ce-side', body); side.hidden = true
  const toast = h('div', 'ce-toast', root); toast.hidden = true; toast.setAttribute('aria-live', 'polite')
  document.body.append(root)
  if (setup) setup.inert = true

  // ---------- names ----------
  const clip = (t, n) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '\u2026' : s }
  // boxes and rooms by the id a "to" uses (rooms are "room:...")
  const boxOf = id => D.boxAt(data, id)
  const all = () => D.boxes(data)
  function titleOf(id) {
    const n = boxOf(id)
    if (!n) return 'A deleted box'
    if (n.title?.trim()) return n.title.trim()
    if (n.type === 'fight') return n.name || president(n.president).name
    if (n.type === 'scene') return n.speaker || clip(D.pageText(n.text[0]), 24) || 'New scene'
    if (n.type === 'end') return clip(D.pageText(n.text[0]), 24) || 'New ending'
    if (n.type === 'puzzle') return D.puzzleOf(n)?.name || 'New puzzle'
    if (n.type === 'room') return 'New room'
    return 'Auto branch'
  }
  function boxOptions() {
    const seen = new Map()
    return Object.keys(all()).map(id => {
      const t = clip(titleOf(id), 40), n = (seen.get(t) || 0) + 1
      seen.set(t, n)
      return [id, n > 1 ? `${t} (${n})` : t]
    })
  }
  function describe(id) {
    const n = boxOf(id), info = { title: titleOf(id), sub: '', pic: null, flags: [] }
    if (n.type === 'fight') {
      const p = president(n.president)
      info.pic = n.portrait || p.portrait
      const who = n.name || p.name
      const goal = `${n.vp} VP${n.turns ? ', ' + plural(n.turns, 'turn') : ''}`
      info.sub = info.title === who ? `First to ${goal}${n.lesson ? ', ' + n.lesson : ''}` : `vs ${who}, first to ${goal}`
      if (n.checkpoint) info.flags.push('CHECKPOINT')
      const deck = D.fightDeck(data, n)
      if (deck !== D.MAIN) info.flags.push(clip(D.deckName(data, deck), 18))
    } else if (n.type === 'scene') {
      if (D.chatsOf(data).some(c => c.to === id)) info.flags.push('chat')   // its way in is the computer
      info.pic = n.image || n.text.map(D.pageImage).find(Boolean)
      info.sub = clip(n.text.map(D.pageText).find(t => t.trim()), 44) || 'No text yet'
    } else if (n.type === 'room') {
      info.pic = n.room.picture
      info.sub = n.objects.length ? plural(n.objects.length, 'thing') + ' to click' : 'Nothing to click yet'
    } else if (n.type === 'puzzle') {
      const p = D.puzzleOf(n)
      // the box always says which puzzle it holds
      info.sub = !n.puzzle ? 'No puzzle chosen yet' : !p ? 'This puzzle is missing' : info.title === p.name ? (p.custom ? 'Your own puzzle' : 'Built-in puzzle') : `Puzzle: ${p.name}`
    } else if (n.type === 'branch') info.sub = n.rules.length ? `${plural(n.rules.length, 'rule')}, player sees nothing` : 'Player sees nothing'
    else { info.pic = n.image; info.sub = n.good ? 'Good ending' : 'Bad ending' }
    return info
  }
  function outText(n, o) {
    const kind = o.key.split(':')[0]
    if (kind === 'obj') {
      const name = (o.out.if ? '(if) ' : '') + (o.out.label.trim() || o.label)
      const screen = D.screenName(o.out.to)
      return { text: screen ? `${name}: ${screen}` : o.out.to && o.out.to === D.ROOM + Object.keys(data.rooms).find(k => data.rooms[k] === n.room) ? `${name}: stays here` : name, kind: 'choice' }
    }
    if (kind === 'win') return { text: n.type === 'puzzle' ? 'Solved' : 'Win', kind }
    if (kind === 'lose' && n.type === 'puzzle') {
      if (!D.canFail(n)) return { text: 'Cannot fail', kind: 'lose stay off', off: 'With no limit on tries and no "Give up", this puzzle cannot be failed.' }
      return n.lose.mode === 'life' ? { text: 'Failed: a life, try again', kind: 'lose stay' } : { text: 'Failed', kind: 'lose' }
    }
    if (kind === 'lose') return { text: n.lose.mode === 'go' ? 'Lose' : n.lose.mode === 'life' ? 'Lose: a life, try again' : 'Lose: try again', kind: n.lose.mode === 'go' ? 'lose' : 'lose stay' }
    if (kind === 'choice') return { text: (o.out.if ? '(if) ' : '') + (o.out.text.trim() || o.label), kind }
    if (kind === 'rule') return { text: 'If ' + o.label, kind }
    if (kind === 'else') return { text: n.rules.length ? 'Otherwise' : 'Always', kind }
    return { text: 'Continue', kind }
  }

  const keepView = v => { try { sessionStorage.setItem(VIEW_KEY, JSON.stringify({ ...v, id: openId })) } catch (e) { /* blocked */ } }

  // ---------- the map ----------
  const marks = () => {
    const out = {}
    for (const p of problems) if (p.node && out[p.node] !== 'error') out[p.node] = p.level
    return out
  }
  const map = createMap(stage, {
    model: () => ({ nodes: all(), start: data.start.node, selected: panel?.kind === 'node' ? panel.id : null, marks: marks() }),
    outs: outsOf, describe, outText,
    onView: v => { zoomLabel && (zoomLabel.textContent = Math.round(v.z * 100) + '%'); keepView(v) },
    onSelect: id => { E.thing = null; openPanel(id ? { kind: 'node', id } : null) },
    onMoved: () => changed({ redraw: false, map: true }),
    onConnect: connect,
    onUnlink: (id, key) => { const to = titleOf(outsOf(boxOf(id)).find(o => o.key === key)?.out.to); connect(id, key, null); say(`Line to ${to} removed.`, false, { undo: true }) },
    onNew: (type, at, from) => addNode(type, at, from),
    onOutMenu: (id, key, point) => {
      const o = outsOf(boxOf(id)).find(x => x.key === key)
      const items = [{ label: 'Connect to a box\u2026', a: 'out-connect', run: () => pickBox(id, key) }, ...map.newItems(besides(id), { id, key })]
      if (o?.out.to && boxOf(o.out.to)) items.unshift({ label: `Show ${clip(titleOf(o.out.to), 24)}`, run: () => openNode(o.out.to) }, { label: 'Remove this line', cls: 'danger', a: 'out-remove', run: () => { connect(id, key, null); say('Line removed.', false, { undo: true }) } })
      items.push({ label: 'Open this box', run: () => openPanel({ kind: 'node', id }) })
      map.openMenu(point, outText(boxOf(id), o).text, items)
    },
  })
  const mapbar = h('div', 'ce-mapbar', map.el)
  btn('', mapbar, '\u2212', () => map.zoomBy(1 / 1.25), 'Zoom out').dataset.a = 'zoom-out'
  const zoomLabel = h('output', '', mapbar, '100%')
  btn('', mapbar, '+', () => map.zoomBy(1.25), 'Zoom in').dataset.a = 'zoom-in'
  btn('', mapbar, 'Fit', () => map.fit(), 'Show the whole map')
  const legend = h('div', 'ce-legend', map.el)
  for (const [k, t] of [['win', 'Win'], ['lose', 'Lose'], ['choice', 'Choice or thing'], ['rule', 'Auto rule'], ['next', 'Continue']]) { const s = h('span', 'k-' + k, legend); h('i', '', s); s.append(t) }
  h('em', '', legend, 'Drag a dot onto a box to connect. Drop it on empty space for a new box.')

  // ---------- saving and messages ----------
  function say(text, bad = false, { undo: withUndo = false } = {}) {
    toast.replaceChildren(); h('span', '', toast, text)
    if (withUndo) btn('ce-btn small', toast, 'Undo', () => { toast.hidden = true; if (typeof withUndo === 'function') withUndo(); else undo() }).dataset.a = 'toast-undo'
    toast.hidden = false; toast.classList.toggle('bad', bad)
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { toast.hidden = true }, bad || withUndo ? 6000 : 2500)
  }
  const STATUS = { saved: ['ok', 'Saved in this browser'], saving: ['', 'Saving\u2026'], shipped: ['', 'Showing the campaign that ships with the game'], files: ['ok', 'Saved to the game files'], failed: ['bad', 'NOT saved in this browser'] }
  function setStatus(state) {
    saveState = state
    status.className = 'ce-status ' + STATUS[state][0]
    status.textContent = state === 'shipped' && openId !== lib.playersId() ? 'Same as its saved file' : STATUS[state][1]
  }
  function showBanner(kind) {
    banner.replaceChildren(); banner.hidden = !kind
    if (!kind) return
    h('span', '', banner, kind === 'full'
      ? 'This browser cannot store any more. Your work is still here while this page is open: export it now so nothing is lost. Smaller or fewer pictures, or "Save to game files", free up room.'
      : 'Browser storage is almost full. Export a copy to be safe. "Save to game files" moves pictures out of the browser.')
    btn('ce-btn go', banner, 'Export now', exportFile)
  }
  function flush() {
    if (!saveTimer) return
    clearTimeout(saveTimer); saveTimer = 0
    if (!lib.save(openId, data)) { setStatus('failed'); showBanner('full'); return }
    setStatus('saved')
    let used = 0
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); used += k.length + localStorage.getItem(k).length } } catch (e) { used = 0 }
    showBanner(used > STORE_NEARLY_FULL ? 'near' : null)
  }
  function scheduleSave() {
    setStatus('saving'); clearTimeout(saveTimer)
    saveTimer = setTimeout(flush, 180)
  }
  function check() {
    clearTimeout(checkTimer); checkTimer = 0
    // messages name an untitled box by its id: say what the map says instead
    problems = D.validate(data, CARDS).map(p => (p.node && boxOf(p.node) && !boxOf(p.node).title ? { ...p, msg: p.msg.replace(`"${p.node}"`, `"${titleOf(p.node)}"`) } : p))
    const n = problems.length, bad = problems.some(p => p.level === 'error')
    warnBtn.textContent = n ? `! ${plural(n, 'warning')}` : '\u2713 No warnings'
    warnBtn.className = 'ce-btn ce-warnbtn' + (bad ? ' error' : n ? ' warn' : ' ok')
    map.marks(marks())
    if (panel?.kind === 'warnings') drawPanel()
    else for (const box of side.querySelectorAll('.ce-problems')) fillProblems(box)
  }
  const checkSoon = () => { clearTimeout(checkTimer); checkTimer = setTimeout(check, 250) }

  // Every change goes through here. redraw: the panel too. coalesce: typing in one field is one undo step.
  function changed({ redraw = true, coalesce = null, map: mapNow = false } = {}) {
    const next = pack(data), now = Date.now()
    if (next !== hist.cur) {
      if (!(coalesce && coalesce === hist.key && now - hist.at < 1500)) { hist.past.push(hist.cur); if (hist.past.length > UNDO_STEPS) hist.past.shift() }
      hist.cur = next; hist.future = []; hist.key = coalesce; hist.at = now
      scheduleSave()
    }
    drawHistory()
    clearTimeout(mapTimer)
    if (redraw) { map.draw(); drawPanel(); check() }
    else {
      if (mapNow) map.draw()
      else mapTimer = setTimeout(map.draw, 150)
      checkSoon()
    }
  }
  function drawHistory() { undoBtn.disabled = !hist.past.length; redoBtn.disabled = !hist.future.length }
  function step(from, to) {
    if (!from.length) return
    map.cancel()
    to.push(hist.cur); hist.cur = from.pop(); hist.key = null
    data = unpack(hist.cur)
    data.name = campName   // renaming is not one of the steps
    if (panel?.kind === 'node' && !boxOf(panel.id)) panel = null
    scheduleSave(); drawHistory(); map.draw(); drawPanel(); check()
  }
  function undo() { step(hist.past, hist.future) }
  function redo() { step(hist.future, hist.past) }

  // ---------- boxes ----------
  function besides(id) { const n = boxOf(id); return { x: n.x + BOX_W + 130, y: n.y } }
  function freeSpot({ x, y }, hgt) {
    x = Math.round(x / 10) * 10; y = Math.round(y / 10) * 10
    const hits = () => Object.values(all()).find(n => Math.abs(n.x - x) < BOX_W + 20 && y < n.y + boxHeight(outsOf(n)) + 20 && n.y < y + hgt + 20)
    for (let i = 0, n = hits(); n && i < 300; i++, n = hits()) y = n.y + boxHeight(outsOf(n)) + 30
    return { x, y }
  }
  // put a new box or room into the campaign; its id as a "to" uses it
  function place(type, n) {
    if (type !== 'room') { const id = D.newId(data, type); data.nodes[id] = n; return id }
    const key = D.newRoomId(data)
    data.rooms = { ...data.rooms, [key]: n }
    return D.ROOM + key
  }
  function addNode(type, at, from) {
    const n = type === 'room' ? D.roomBox(D.newRoom()) : D.newNode(type)
    if (!at) {
      const sel = panel?.kind === 'node' ? boxOf(panel.id) : null
      const c = map.centre()
      at = sel ? { x: sel.x + BOX_W + 130, y: sel.y } : { x: c.x - BOX_W / 2, y: c.y - 60 }
    }
    Object.assign(n, freeSpot(at, boxHeight(outsOf(n))))
    const none = !Object.keys(all()).length
    const id = place(type, type === 'room' ? n.room : n)
    if (none || !boxOf(data.start.node)) data.start.node = id
    if (from && boxOf(from.id)) D.setOut(boxOf(from.id), from.key, id)
    panel = { kind: 'node', id }
    changed(); showPanelFor(id)
    return id
  }
  function connect(from, key, to) {
    const n = boxOf(from)
    if (!n) return
    D.setOut(n, key, to)
    changed()
  }
  function pickBox(id, key) {
    const m = modal('Where does it go?')
    for (const [other, label] of boxOptions()) {
      if (other === id) continue
      const b = btn('ce-pickbox', m.body, null, () => { m.close(); connect(id, key, other); map.reveal(other) })
      b.dataset.id = other
      h('i', 't-' + boxOf(other).type, b); h('span', '', b, label)
    }
    if (Object.keys(all()).length < 2) h('p', '', m.body, 'There is no other box yet.')
  }
  function newBoxFor(from, key, point) {
    const m = modal('New box')
    for (const [type, label] of Object.entries(TYPE_LABEL)) {
      const b = btn('ce-pickbox', m.body, null, () => {
        m.close()
        const back = panel
        const id = addNode(type, besides(from), { id: from, key })
        // stay on the box being worked on: the new one is one "Open" away
        if (back) { panel = back; map.select(back.id); drawPanel(); say(`${label} added and connected.`); map.reveal(id); map.reveal(from) }
      })
      b.dataset.a = 'new-' + type
      h('i', 't-' + type, b); h('span', '', b, label)
    }
  }
  function remove(id) {
    const n = boxOf(id)
    if (!n) return
    const name = titleOf(id), after = outsOf(n).map(o => o.out.to).find(to => to && to !== id && boxOf(to))
    for (const other of Object.values(all())) for (const o of D.outs(other)) if (o.out?.to === id) D.setOut(other, o.key, null)
    if (D.isRoom(id)) {
      delete data.rooms[id.slice(D.ROOM.length)]
      if (!D.hasRooms(data)) delete data.rooms
    } else delete data.nodes[id]
    if (data.start.node === id) data.start.node = after || Object.keys(all())[0] || null
    for (const c of D.chatsOf(data)) if (c.to === id) c.to = null
    const cam = D.deskApp(data, 'webcam')
    if (cam?.to === id) delete cam.to
    if (panel?.id === id) panel = null
    changed()
    say(`Deleted "${clip(name, 30)}".`, false, { undo: true })
  }
  function duplicate(id) {
    const room = D.isRoom(id), raw = D.clone(room ? boxOf(id).room : data.nodes[id]), n = room ? D.roomBox(raw) : raw
    delete raw.first
    n.title = `${titleOf(id)} (copy)`
    Object.assign(n, freeSpot({ x: n.x + 30, y: n.y + boxHeight(outsOf(n)) + 30 }, boxHeight(outsOf(n))))
    const copy = place(n.type, raw)
    // "stay in this room" stays in the copy
    if (room) for (const o of raw.objects) if (o.to === id) o.to = copy
    panel = { kind: 'node', id: copy }
    changed(); showPanelFor(copy); say('Box copied.')
  }
  function tidy() {
    arrange(data); changed({ redraw: false, map: true }); map.fit({ min: 0.45, focus: data.start.node })
    say('Boxes tidied up.', false, { undo: true })
  }
  function scratch() {
    ask('Start from scratch?', 'You get an empty map with one scene. Your starting deck stays. Undo brings everything back.', 'Start from scratch', () => {
      data = blank(data); panel = { kind: 'node', id: 'scene-1' }
      changed(); map.fit(); map.reveal('scene-1'); say('Empty story ready.', false, { undo: true })
    })
  }

  // ---------- side panel ----------
  const open = new Map()
  let scrolls = '', scrollMemo = new Map()
  const panelKey = () => (panel ? panel.kind + (panel.id || '') : '')
  function openPanel(next) {
    if (next?.kind === 'node' && !boxOf(next.id)) next = null
    const fresh = JSON.stringify(next) !== JSON.stringify(panel)
    panel = next
    map.select(panel?.kind === 'node' ? panel.id : null)
    if (fresh) drawPanel()
    if (panel?.kind === 'node') map.reveal(panel.id)
  }
  function showPanelFor(id) { drawPanel(); map.select(id); map.reveal(id) }
  function openNode(id) {
    openPanel(id ? { kind: 'node', id } : null)
    if (id && boxOf(id)) map.show(id, { zoom: Math.max(map.view.z, 0.75) })
  }
  const focusLater = selector => side.querySelector(selector)?.focus()
  function drawPanel() {
    const key = panelKey(), pbody = side.querySelector('.ce-pbody')
    if (pbody && scrolls) scrollMemo.set(scrolls, pbody.scrollTop)
    const active = document.activeElement && side.contains(document.activeElement) ? document.activeElement : null
    const place = active ? [...side.querySelectorAll('button,input,select,textarea')].indexOf(active) : -1
    side.replaceChildren(); side.hidden = !panel
    root.classList.toggle('with-panel', !!panel)
    side.classList.toggle('room', panel?.kind === 'node' && D.isRoom(panel.id))
    scrolls = key
    E.flash = E.flash || null
    if (!panel) return
    if (panel.kind === 'node') drawNodePanel(E, side, panel.id)
    else if (panel.kind === 'settings') drawSettings(E, side)
    else if (panel.kind === 'desktop') drawDesktop(E, side)
    else drawWarnings()
    E.flash = null
    const now = side.querySelector('.ce-pbody')
    if (now) now.scrollTop = scrollMemo.get(key) || 0
    if (place >= 0) side.querySelectorAll('button,input,select,textarea')[place]?.focus({ preventScroll: true })
  }
  const atDesk = p => !p.node && String(p.path).startsWith('desktop')
  const whereOf = p => (p.node && boxOf(p.node) ? titleOf(p.node) : atDesk(p) ? "Jim's computer" : 'Campaign settings')
  function drawWarnings() {
    const head = h('div', 'ce-phead', side)
    const line = h('div', 'ce-row', head)
    h('h3', '', line, 'Warnings'); h('span', 'ce-sp', line)
    btn('ce-x', line, '\u00d7', () => openPanel(null), 'Close this panel')
    const list = h('div', 'ce-pbody', side)
    if (!problems.length) h('p', 'ce-hint', list, 'Nothing to fix.')
    else h('p', 'ce-hint', list, 'Red ones stop a test run or "Save to game files". Click one to go there.')
    for (const p of [...problems].sort((a, b) => (a.level === 'error' ? 0 : 1) - (b.level === 'error' ? 0 : 1))) {
      const b = btn('ce-problem ' + p.level, list, null, () => jump(p))
      b.dataset.node = p.node || ''
      h('b', '', b, whereOf(p)); h('span', '', b, p.msg)
    }
  }
  const SECTION_OF = { decks: 'decks', puzzle: 'puzzle', intro: 'intro', win: 'after', lose: 'after', president: 'president', brain: 'president', vp: 'president', deck: 'deck', pick: 'pick', shop: 'shop', policies: 'policies', features: 'features', 'start': 'start', story: 'story', text: 'scene' }
  function sectionFor(p) {
    const [key, part] = String(p.path).split('.')
    if (key === 'desktop') return part
    if (key.startsWith('obj')) return 'things'
    if (key.startsWith('choice')) return 'choices'
    return SECTION_OF[key]
  }
  function scrollToSection(key) {
    if (!key) return
    if (!side.querySelector(`[data-path="${key}"] .ce-sbody`)) { open.set(key, true); drawPanel() }
    side.querySelector(`[data-path="${key}"]`)?.scrollIntoView({ block: 'nearest' })
  }
  function jump(p) {
    if (p.node && boxOf(p.node)) openNode(p.node)
    else openPanel({ kind: atDesk(p) ? 'desktop' : 'settings' })
    scrollToSection(sectionFor(p))
  }
  function fillProblems(box) {
    const id = box.dataset.node || null
    const mine = problems.filter(p => (p.node || null) === id && atDesk(p) === !!box.dataset.desk)
    box.replaceChildren(); box.hidden = !mine.length
    for (const p of mine) {
      const b = btn('ce-problem ' + p.level, box, null, () => scrollToSection(sectionFor(p)))
      h('b', '', b, p.level === 'error' ? 'Fix this' : 'Check this'); h('span', '', b, p.msg)
    }
  }
  function problemsAt(parent, id, { desk = false } = {}) {
    const box = h('div', 'ce-problems', parent); box.dataset.node = id || ''
    if (desk) box.dataset.desk = '1'
    fillProblems(box)
  }

  // ---------- modals ----------
  function modal(title, { wide = false, onClose } = {}) {
    const from = document.activeElement
    map.closeMenu(); toast.hidden = true
    const wrap = h('div', 'ce-modal', root)
    const box = h('div', 'ce-panel' + (wide ? ' wide' : ''), wrap)
    const head = h('div', 'ce-mhead', box)
    h('h3', '', head, title)
    const m = { el: wrap, panel: box, head, body: null }
    m.close = () => {
      const i = modals.indexOf(m); if (i < 0) return
      modals.splice(i, 1); wrap.remove(); onClose?.()
      if (from?.isConnected) from.focus({ preventScroll: true })
    }
    btn('ce-x', head, '\u00d7', m.close, 'Close')
    m.body = h('div', 'ce-mbody', box)
    wrap.addEventListener('pointerdown', e => { if (e.target === wrap) m.close() })
    modals.push(m)
    return m
  }
  function ask(title, text, yes, run) {
    const m = modal(title)
    h('p', '', m.body, text)
    const row = h('div', 'ce-row end', m.body)
    btn('ce-btn', row, 'Cancel', m.close)
    const ok = btn('ce-btn go', row, yes, () => { m.close(); run() })
    ok.dataset.a = 'confirm'; ok.focus()
  }
  function askName(title, hint, value, done, cancelled) {
    let answered = false
    const m = modal(title, { onClose: () => { if (!answered) cancelled?.() } })
    if (hint) h('p', 'ce-hint', m.body, hint)
    const i = h('input', 'ce-wide', m.body); i.value = value; i.maxLength = 40; i.dataset.a = 'name'
    const row = h('div', 'ce-row end', m.body)
    btn('ce-btn', row, 'Cancel', m.close)
    const ok = () => { const v = i.value.trim(); if (!v) return i.focus(); answered = true; m.close(); done(v) }
    btn('ce-btn go', row, 'OK', ok).dataset.a = 'confirm'
    i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); ok() } }
    i.focus(); i.select()
  }
  function pickPresident(title, done) {
    const m = modal(title, { wide: true })
    const grid = h('div', 'ce-presidents', m.body)
    D.PRESIDENTS.forEach((p, i) => {
      const b = btn('ce-pres', grid, null, () => { m.close(); done(p) })
      b.dataset.president = p.id
      portrait(b, p.portrait, p.name)
      const t = h('span', 'ce-itext', b)
      h('b', '', t, `${i + 1}. ${p.name}`); h('small', '', t, p.years)
    })
  }

  // what the form files get to work with
  const E = {
    CARDS, POLICIES: game('POLICY_DATA') || [], PFAC: game('POLICY_FACTIONS') || {}, open, flash: null,
    get data() { return data },
    changed, redraw: drawPanel, say, modal, ask, askName, pickPresident, titleOf, boxOptions, connect, openNode: id => (id ? openNode(id) : openPanel(null)),
    openSettings: () => { open.set('lives', true); openPanel({ kind: 'settings' }); scrollToSection('lives') },
    openDecks: () => { open.set('decks', true); openPanel({ kind: 'settings' }); scrollToSection('decks') },
    newBoxFor, remove, duplicate, playFrom, problemsAt, focus: focusLater,
    otherCampaigns: () => lib.entries().filter(e => e.id !== openId),
    // a new scene shown as a chat, put on the map and named by this conversation; the panel stays
    newChatScene: c => {
      const n = { ...D.newNode('scene'), style: 'chat', title: c.title.trim() }
      Object.assign(n, freeSpot(map.centre(), boxHeight(outsOf(n))))
      c.to = place('scene', n)
      changed(); map.reveal(c.to); say('Chat scene added to the map. "Open" writes what is said.')
    },
    pickPuzzle: id => pickPuzzle(E, puzzle => attachPuzzle(id, puzzle)),
    makePuzzle: (id, fresh) => { const n = data.nodes[id]; if (leaveFor()) makePuzzle(id, n, { fresh }) },
    tryPuzzle: id => { const n = data.nodes[id]; if (leaveFor()) tryPuzzle(id, n) },
    uploads() {
      const found = new Set()
      JSON.stringify([data.story, data.nodes, data.rooms, data.desktop], (k, v) => { if (typeof v === 'string' && (v.startsWith('data:image') || v.startsWith('icons/campaign/'))) found.add(v); return v })
      return found
    },
  }
  E.cards = cardForms(E)

  function attachPuzzle(id, puzzle) {
    const n = data.nodes[id]
    if (n?.type !== 'puzzle') return
    n.puzzle = D.clone(puzzle)
    changed()
  }
  // The puzzle maker and a test game take the editor's place: save first, and stay if that did not work.
  function leaveFor() {
    flush()
    if (saveState === 'failed') { say('This browser cannot store any more, so the editor stays open. Export first.', true); return false }
    keepView(map.view)
    close()
    document.querySelector('#cg .cg-x')?.click()
    return true
  }

  // ---------- test run ----------
  function playFrom(id) {
    check()
    const bad = problems.find(p => p.level === 'error' && (p.node === id || !p.node))
    if (bad) return say(`Fix this first: ${bad.msg}`, true)
    const t = lastTest ? D.clone(lastTest) : { points: {}, counters: {}, flags: [], losses: 0, turns: 0, minutes: 0, money: data.start.money }
    // a fight always uses its own deck; anywhere else it is the one "last played", which you can pick
    const node = boxOf(id), fixed = node.type === 'fight'
    t.flags ||= []
    const lists = t.lists || {}
    delete t.lists
    const useList = deck => { t.deckId = deck; t.deck = lists[deck] = lists[deck] || D.clone(D.deckById(data, deck).cards) }
    useList(fixed ? D.fightDeck(data, node) : D.deckById(data, t.deckId) ? t.deckId : D.MAIN)
    const m = modal(`Play from "${clip(titleOf(id), 40)}"`, { wide: true })
    m.panel.classList.add('play')
    h('p', 'ce-hint', m.body, 'A test run. Pretend the player arrives here with these. Your real campaign save is not touched.')
    const grid = h('div', 'ce-testgrid', m.body)
    const num = (label, get, set, key) => {
      const l = h('label', 'ce-field', grid); h('span', '', l, label)
      const i = h('input', 'ce-num', l); i.type = 'number'; i.value = get(); i.dataset.test = key
      i.oninput = () => set(Math.round(+i.value) || 0)
    }
    for (const f of D.POLICY_FACTIONS) num(`${f} points`, () => t.points[f] || 0, v => { t.points[f] = v }, f)
    num('Losses so far', () => t.losses, v => { t.losses = Math.max(0, v) }, 'losses')
    num('Money', () => t.money, v => { t.money = Math.max(0, v) }, 'money')
    num('Turns played', () => t.turns, v => { t.turns = Math.max(0, v) }, 'turns')
    num('Minutes played', () => t.minutes, v => { t.minutes = Math.max(0, v) }, 'minutes')
    for (const c of data.counters) num(c, () => t.counters[c] || 0, v => { t.counters[c] = v }, c)
    const flags = D.flagNames(data)
    if (flags.length) {
      h('h4', 'ce-gtitle', m.body, 'Already unlocked')
      const row = h('div', 'ce-row', m.body)
      for (const name of flags) {
        const l = h('label', 'ce-check', row), k = h('input', '', l); k.type = 'checkbox'; k.checked = t.flags.includes(name); k.dataset.flag = name
        h('span', '', l, name)
        k.onchange = () => { t.flags = t.flags.filter(x => x !== name); if (k.checked) t.flags.push(name) }
      }
    }
    h('h4', 'ce-gtitle', m.body, D.hasDecks(data) && fixed ? `Deck for this fight: ${D.deckName(data, t.deckId)}` : 'Deck')
    if (D.hasDecks(data) && !fixed) {
      const row = h('div', 'ce-row', m.body)
      h('span', 'ce-word', row, 'Deck last played')
      select('', row, D.playerDecks(data).map(d => [d.id, d.name]), t.deckId, v => { useList(v); drawDeck() }, 'Deck last played').dataset.test = 'deck'
    }
    const deckBox = h('div', '', m.body)
    const drawDeck = () => {
      deckBox.replaceChildren()
      const forms = cardForms({ ...E, flash: null, modal, say, changed: drawDeck })
      forms.deckEditor(deckBox, t.deck, { key: 'test', what: 'the test deck' })
    }
    drawDeck()
    let computer = false
    if (data.desktop) {
      const l = h('label', 'ce-check', m.body), k = h('input', '', l); k.type = 'checkbox'; k.dataset.a = 'at-computer'
      h('span', '', l, "Open Jim's computer first")
      k.onchange = () => { computer = k.checked }
    }
    const row = h('div', 'ce-row end ce-sticky', m.body)
    btn('ce-btn', row, 'Cancel', m.close)
    const go = btn('ce-btn go', row, '\u25b6 Start test', () => {
      const hook = W.__campaignPlayFrom
      if (!hook) return say('Playing from a box is not ready in this version yet.', true)
      lists[t.deckId] = t.deck
      lastTest = D.clone({ ...t, deck: undefined, lists })
      const args = { data: D.clone(data), node: id, state: D.clone(t), computer }
      keepView(map.view)
      close()
      hook(args)
    })
    go.dataset.a = 'start-test'; go.focus()
  }

  // ---------- the list of campaigns ----------
  const GIVE = 'In your local game now, on the live site the next time you say ship.'
  function drawName() {
    campBtn.replaceChildren()
    h('span', 'ce-word', campBtn, 'Campaign:'); h('b', '', campBtn, campName); h('span', '', campBtn, '\u25be')
    campBtn.title = `${campName}. Click for your list of campaigns.`
    resetBtn.hidden = !lib.saved(openId)
  }
  function attempt(run) {
    try { return run() } catch (e) { say(`That did not work: ${e.message}`, true); return undefined }
  }
  // save the open one first; false when this browser cannot keep it
  function kept() {
    flush()
    if (saveState !== 'failed') return true
    say('This browser cannot store any more, so nothing was changed. Export a copy first.', true)
    return false
  }
  function load(id) {
    const e = lib.entry(id) || lib.entry(lib.playersId())
    openId = e.id; lib.open = e.id; data = e.data; campName = e.name; panel = null; lastTest = null
    map.cancel()
    Object.assign(hist, { id: openId, past: [], future: [], cur: pack(data), key: null })
    setStatus(e.edited ? 'saved' : 'shipped'); drawName(); drawHistory(); map.draw(); drawPanel(); check()
    map.fit({ min: 0.55, focus: data.start.node })
  }
  const switchTo = id => { if (kept()) load(id) }
  const when = t => (t ? new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '')
  function campaignList() {
    if (!kept()) return
    const m = modal('Your campaigns'); m.el.classList.add('camps')
    const list = h('div', 'ce-camplist', m.body)
    const fill = () => {
      list.replaceChildren()
      for (const e of lib.entries()) {
        const row = h('div', 'ce-camprow' + (e.id === openId ? ' open' : ''), list); row.dataset.camp = e.id
        const name = h('div', 'ce-row', row)
        h('b', '', name, e.name)
        if (e.players) h('i', 'ce-badge', name, 'Players get this one')
        const boxes = Object.keys(D.boxes(e.data)).length
        h('p', 'ce-hint', row, [`${boxes} ${boxes === 1 ? 'box' : 'boxes'}`, e.changed ? `changed ${when(e.changed)}` : '',
          !e.file ? 'only in this browser' : e.edited && lib.canWrite ? 'has changes not saved to the game files' : '', e.id === openId ? 'open now' : ''].filter(Boolean).join(', '))
        const acts = h('div', 'ce-row', row)
        const act = (a, label, run, title, cls = '') => { const b = btn('ce-btn small ' + cls, acts, label, run, title); b.dataset.a = a; return b }
        act('camp-open', 'Open', () => { m.close(); if (e.id !== openId) switchTo(e.id) }, `Open ${e.name}`, 'go')
        const ren = act('camp-rename', 'Rename', () => rename(e, fill), `Rename ${e.name}`)
        ren.disabled = e.file && !lib.canWrite
        act('camp-duplicate', 'Duplicate', () => attempt(() => { lib.create(`${e.name} (copy)`, e.data); fill(); say('Campaign copied.') }), `Duplicate ${e.name}`)
        if (e.players) continue
        if (lib.canWrite) act('camp-give', 'Give players this one', () => give(e, m), GIVE)
        if (!e.file || lib.canWrite) act('camp-delete', 'Delete', () => { m.close(); removeCampaign(e) }, `Delete ${e.name}`, 'danger')
      }
    }
    fill()
    const row = h('div', 'ce-row', m.body)
    btn('ce-btn go', row, '+ New campaign', () => askName('New campaign', 'An empty map with one scene. Its starting deck is the one of the open campaign.', 'New campaign', name => attempt(() => {
      if (!kept()) return
      const id = lib.create(name, blank(data))
      m.close(); load(id); say(`"${campName}" is ready.`)
    }))).dataset.a = 'camp-new'
    btn('ce-btn', row, 'Import', () => { m.close(); file.click() }, 'Add a campaign file to your list')
  }
  function rename(e, after) {
    askName('Rename campaign', 'Only you see this name.', e.name, name => attempt(() => {
      if (!lib.rename(e.id, name)) return
      if (e.id === openId) { campName = data.name = name; drawName() }
      after()
    }))
  }
  function removeCampaign(e) {
    attempt(() => {
      if (e.id === openId) load(lib.playersId())
      const back = lib.remove(e.id)
      say(`Deleted "${clip(e.name, 30)}".`, false, { undo: () => attempt(() => { back(); say(`"${clip(e.name, 30)}" is back.`) }) })
    })
  }
  function give(e, m) {
    const bad = D.validate(e.data, CARDS).find(p => p.level === 'error')
    if (bad) return say(`Fix this in "${e.name}" first: ${bad.msg}`, true)
    const old = lib.entry(lib.playersId()).name
    ask(`Give players "${clip(e.name, 30)}"?`, `${GIVE} "${old}" stays in your list, so you can swap back.`, 'Give players this one', () => attempt(() => {
      lib.give(e.id)
      m.close(); load(openId); say(`Players get "${clip(e.name, 30)}" now.`)
    }))
  }

  // ---------- files ----------
  function saveToFiles() {
    check()
    const bad = problems.find(p => p.level === 'error')
    if (bad) { jump(bad); return say(`Not saved. Fix this first (${whereOf(bad)}): ${bad.msg}`, true) }
    try {
      data.name = campName
      const out = lib.saveFile(openId, data)
      openId = hist.id = out.id; lib.open = out.id
      if (out.pictures) { data = out.data; changed() }   // pictures are files now
      flush()
      drawName()
      say(out.pictures ? `Saved to the game files, with ${plural(out.pictures, 'picture')}.` : 'Saved to the game files.')
      setStatus('files')
    } catch (e) { say(`Not saved: ${e.message}`, true) }
  }
  function exportFile() {
    const a = h('a'); a.href = URL.createObjectURL(new Blob([D.exportJson({ ...data, name: campName })], { type: 'application/json' }))
    a.download = openId === lib.playersId() ? 'race-campaign.json' : `race-campaign-${openId}.json`; document.body.append(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
    say(`Downloaded ${a.download}.`)
  }
  // a file is a new campaign in the list; nothing is replaced
  function importText(text, fileName = '') {
    let d, raw
    try { raw = JSON.parse(String(text).replace(/^\uFEFF/, '')); d = D.importJson(text) } catch (e) { return say(`Not imported. ${e.message}`, true) }
    if (!kept()) return
    attempt(() => {
      if (raw.v !== 2) arrange(d)
      const own = fileName.replace(/\.json$/i, '')
      const id = lib.create(raw.name || (/^race-campaign/.test(own) ? '' : own) || 'Imported campaign', d)
      load(id); say(`Imported as "${campName}".`)
    })
  }
  function reset() {
    ask('Reset to the saved file?', `"${campName}" goes back to how it was last saved in the game files. Undo brings your changes back.`, 'Reset', () => {
      data = lib.saved(openId); data.name = campName
      panel = null; changed(); map.fit({ min: 0.55, focus: data.start.node }); say('Reset done.', false, { undo: true })
    })
  }

  // ---------- keys, close ----------
  const typing = t => t && (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && !['checkbox', 'radio', 'file', 'button'].includes(t.type)))
  window.addEventListener('keydown', e => {
    e.stopPropagation()   // no game hotkeys underneath
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey
    if (e.key === 'Escape') {
      e.preventDefault()
      if (modals.length) modals[modals.length - 1].close()
      else if (map.menuOpen) map.closeMenu()
      else if (typing(e.target)) e.target.blur()
      else if (panel) openPanel(null)
      else close()
    } else if (mod && (k === 'z' || k === 'y')) {
      if (typing(e.target) || modals.length) return
      e.preventDefault()
      if (k === 'y' || e.shiftKey) redo(); else undo()
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && !modals.length && !typing(e.target) && e.target.tagName !== 'SELECT' && panel?.kind === 'node') {
      e.preventDefault()
      // in a room with a thing picked, the key removes the thing, not the room
      const [room, thing] = (E.thing || '').split('|'), r = room === panel.id ? boxOf(panel.id)?.room : null
      if (r?.objects.some(o => o.id === thing)) {
        r.objects = r.objects.filter(o => o.id !== thing); E.thing = null; changed()
        say('Thing removed.', false, { undo: true })
      } else remove(panel.id)
    } else if (e.key === 'Tab') {
      const box = modals.length ? modals[modals.length - 1].el : root
      const all = [...box.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea, [tabindex="0"]')].filter(b => b.offsetParent)
      if (!all.length) return
      const at = all.indexOf(document.activeElement)
      if (at < 0 || (e.shiftKey ? at === 0 : at === all.length - 1)) { e.preventDefault(); all[e.shiftKey ? all.length - 1 : 0].focus() }
    }
  }, { capture: true, signal })
  window.addEventListener('pagehide', flush, { signal })

  function close() {
    if (closed) return
    flush()
    closed = true; current = null
    ac.abort(); clearTimeout(toastTimer); clearTimeout(checkTimer); clearTimeout(mapTimer); W.speechSynthesis?.cancel()
    map.destroy(); root.remove()
    if (setup) setup.inert = wasInert
    opener?.isConnected && opener.focus?.({ preventScroll: true })
  }

  setStatus(saveState); drawName(); drawHistory(); map.draw(); check()
  let view = null
  try { view = JSON.parse(sessionStorage.getItem(VIEW_KEY)) } catch (e) { view = null }
  if (view && view.id === openId && Number.isFinite(view.x) && Number.isFinite(view.z)) map.setView({ x: view.x, y: view.y, z: view.z })
  else map.fit({ min: 0.55, focus: data.start.node })
  if (node && boxOf(node)) { openPanel({ kind: 'node', id: node }); map.reveal(node) }
  if (node && attach) { attachPuzzle(node, attach); say('Puzzle added to the box.') }
  if (broken) say('Your saved copy in this browser could not be read, so this is the shipped campaign.', true)
  if (lib.problem) say(`Your other campaigns could not be read: ${lib.problem}`, true)
  map.el.focus({ preventScroll: true })
  current = { close, el: root, openNode }
  return current
}

// "Back to editor" after a test run: the same box, zoom and place
W.__campaignEditor = ({ node, attach } = {}) => openEditor({ node, attach })

// A button on the campaign screen's header, only when the game runs on this computer.
function headerButton() {
  const top = document.querySelector('#cg .cg-top')
  if (!top || top.querySelector('[data-a="campaign-editor"]')) return
  const b = h('button', 'cg-plain', null, 'Campaign editor'); b.type = 'button'; b.dataset.a = 'campaign-editor'
  b.onclick = () => openEditor()
  top.insertBefore(b, top.querySelector('.cg-x'))
}
if (local() && typeof MutationObserver !== 'undefined') new MutationObserver(headerButton).observe(document.body, { childList: true })
