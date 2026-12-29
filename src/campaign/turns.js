// The turn limit on the table: "Turn 3 of 8", highlighted for the last two turns, "Last turn" on the last one.
// spot = where the HUD puts it, in CSS pixels: above the big button, or top left on a phone
export function turnChip(G, spot) {
  const limit = G?.campaign?.turns
  let el = document.getElementById('cg-turns')
  if (!limit) return el?.remove()
  if (!el) {
    el = document.createElement('rt-x'); el.id = 'cg-turns'; el.setAttribute('role', 'status')
    document.body.append(el)
  }
  for (const side of ['left', 'top', 'right', 'bottom']) el.style[side] = spot[side] === undefined ? '' : spot[side] + 'px'
  el.style.fontSize = spot.size + 'px'
  const at = Math.min(limit, Math.max(1, G.round)), left = limit - at
  const text = left ? `Turn ${at} of ${limit}` : 'Last turn'
  if (el.textContent !== text) el.textContent = text
  el.className = left === 0 ? 'last' : left === 1 ? 'near' : ''
  el.title = `Win by the end of turn ${limit}, or you lose.`
}
