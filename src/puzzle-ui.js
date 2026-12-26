// Small helpers shared by the puzzle screens.
export function el(tag, cls, text) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text != null) e.textContent = text
  return e
}
export function button(text, cls, onclick) {
  const b = el('button', cls, text); b.type = 'button'
  if (onclick) b.onclick = onclick
  return b
}
// A player's own words: always textContent, inside <rt-x> so richtext.js never turns their words into icons.
export function userText(text, cls) { return el('rt-x', cls, text) }

const ICONS = { money: 'money', popularity: 'pop', attack: 'atk', corporations: 'corp', votes: 'vote' }
export function icon(word) {
  const i = el('img', 'ric'); i.src = `icons/${ICONS[word]}.png`; i.alt = word; i.title = word; i.setAttribute('aria-label', word)
  return i
}

export const ratingText = (sum, count) => (count > 0 ? `${(sum / count).toFixed(1)} (${count})` : 'New')

// ---------- own record of player puzzles: localStorage race.puzzle.custom = { id: { tries, solved, shown } } ----------
const KEY = 'race.puzzle.custom'
let memory = {}, blocked = false
function readAll() {
  if (!blocked) {
    try { const v = JSON.parse(localStorage.getItem(KEY) || '{}'); memory = v && typeof v === 'object' && !Array.isArray(v) ? v : {} } catch (e) { if (e instanceof SyntaxError) memory = {}; else blocked = true }
  }
  return memory
}
export function customRecord(id) {
  const all = readAll(), r = (Object.hasOwn(all, id) && all[id]) || {}
  return { tries: Number.isFinite(r.tries) && r.tries > 0 ? Math.floor(r.tries) : 0, solved: r.solved === true, shown: r.shown === true }
}
// A solved puzzle never changes again.
export function updateCustom(id, change) {
  const r = customRecord(id)
  if (r.solved || id === '__proto__') return r
  change(r)
  memory[id] = r
  try { localStorage.setItem(KEY, JSON.stringify(memory)) } catch (e) { blocked = true }
  return r
}
export const recordsForReload = () => (blocked ? memory : null)
export function restoreRecords(m) { if (m) { memory = m; blocked = true } }

// ?puzzle=ID links: the address of this page with only what is needed to open one puzzle.
export function puzzleLink(id) {
  const now = new URLSearchParams(location.search), q = new URLSearchParams()
  if (now.get('puzzles') === 'local') q.set('puzzles', 'local')
  q.set('puzzle', id)
  return location.href.split(/[?#]/)[0] + '?' + q
}
export function dropPuzzleParam() {
  const u = new URL(location.href)
  if (!u.searchParams.has('puzzle')) return
  u.searchParams.delete('puzzle')
  try { history.replaceState(null, '', u) } catch (e) { /* some frames do not allow it */ }
}
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true } catch (e) { /* try the old way */ }
  const t = el('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0'
  document.body.append(t); t.select()
  let ok = false
  try { ok = document.execCommand('copy') } catch (e) { /* ignore */ }
  t.remove()
  return ok
}
// "Copy link" button; where the clipboard is blocked the address is shown to copy by hand.
export function copyLinkButton(id, cls) {
  const b = button('Copy link', cls)
  b.onclick = async () => {
    if (await copyText(puzzleLink(id))) { b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy link' }, 2500); return }
    let out = b.parentNode.querySelector('.pp-linkout')
    if (!out) { out = el('input', 'pp-linkout'); out.readOnly = true; out.value = puzzleLink(id); b.parentNode.append(out) }
    out.select()
  }
  return b
}
