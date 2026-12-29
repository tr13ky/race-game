// A card opened from a pile list (.pgrid: the #pview viewer, or the Activate step's list in #modal) goes IN FRONT of the list,
// which stays as it was. The card menu (#modal) is raised over the viewer; a read-only card gets its own layer (#cardfront).
const $ = id => document.getElementById(id)
const CARD = '#pview .pgrid [data-uid], #modal .pgrid [data-uid]'
const over = () => document.body.classList.contains('card-over-list')
const closeBtn = () => [...document.querySelectorAll('#modal:not([hidden]) .opts button')].find(b => /^close$/i.test(b.textContent.trim()))

// what closes the card in front of a list, or null when there is none
export function pileCardCloser() {
  if ($('cardfront')) return () => $('cardfront').remove()
  const b = over() && closeBtn()
  return b ? () => b.click() : null
}

// The Activate step's list lives in #modal, where the card menu has to go: move the list to the viewer, docked in the same place.
function toViewer() {
  const m = $('modal'), box = m.querySelector('.box'), top = box.scrollTop
  window.openPview(box.querySelector('h3').innerHTML, '')
  const v = $('pview'), dst = v.querySelector('.box')
  dst.insertBefore(box.querySelector('.mhtml'), dst.querySelector('.opts'))
  v.classList.add('docked')
  m.hidden = true; m.innerHTML = ''
  dst.scrollTop = top
}

function open(uid) {
  const R = window.RACE, c = R.findCard(uid); if (!c) return
  if (!$('modal').hidden && $('modal').querySelector('.pgrid')) toViewer()
  const v = $('pview'), list = v.querySelector('.box'), top = list.scrollTop, tgt = v.dataset.tgt
  if ($('modal').hidden) R.openCardMenu(c.uid)
  else if (c.faceUp || window.canSee(c, R.G.viewer)) window.showCard(c.id)      // a prompt waits in #modal: the menu would wipe it
  if (v.querySelector('.insp')) {      // the read-only viewer took the list's place: give it its own layer and put the list back
    const f = document.createElement('div'); f.id = 'cardfront'
    f.append(v.querySelector('.box'))
    const b = f.querySelector('.opts button'); b.removeAttribute('onclick'); b.onclick = () => f.remove()
    document.body.appendChild(f)
    v.replaceChildren(list); v.dataset.tgt = tgt; list.scrollTop = top
  } else if (!$('modal').hidden && $('modal').querySelector('.insp .tools')) document.body.classList.add('card-over-list')
}

export function installPileCard() {
  const stop = e => { e.preventDefault(); e.stopImmediatePropagation() }
  window.addEventListener('contextmenu', e => {
    if (e.defaultPrevented || e.target.closest?.('input, textarea, [contenteditable]')) return
    if (!e.target.closest?.('#pview, #modal')?.querySelector('.pgrid')) return
    e.preventDefault()      // no browser menu over a list
    const card = e.target.closest(CARD)
    if (card) { stop(e); open(+card.dataset.uid) }      // and no cancel of the target pick the list is showing
  }, true)
  window.addEventListener('dblclick', e => {      // core.js opens the card menu on a double-click too
    const card = e.target.closest?.(CARD)
    if (card) { stop(e); if (!pileCardCloser()) open(+card.dataset.uid) }
  }, true)
  let inside = false      // the press began on the card in front (a drag out of it is not a click outside)
  window.addEventListener('pointerdown', e => { inside = !!e.target.closest?.('#modal .box, #cardfront .box') }, true)
  window.addEventListener('click', e => {
    const t = e.target
    if ($('cardfront')) { if (!inside && !t.closest('#cardfront .box')) { stop(e); $('cardfront').remove() } return }
    if (over()) {
      const b = t.closest('#modal .box button')
      // an action goes on with the table: the list would cover it, and is out of date
      if (b) { if (b !== closeBtn()) { document.body.classList.remove('card-over-list'); window.RACE.hidePview() } }
      else if (!inside && !t.closest('#modal .box')) { stop(e); pileCardCloser()?.() }
      return
    }
    const card = t.closest('#pview.docked .pgrid [data-uid]')      // the moved Activate list: a click opens the card menu, as before
    if (card) { stop(e); open(+card.dataset.uid) }
  }, true)
  window.addEventListener('keydown', e => {      // Escape: the card first, then the list
    const close = e.key === 'Escape' && pileCardCloser()
    if (close) { stop(e); close() }
  }, true)
  // the card goes with its list, and the raised #modal drops back as soon as it holds anything else
  const tidy = new MutationObserver(() => {
    const v = $('pview'), m = $('modal')
    if (v.hidden) { v.classList.remove('docked'); $('cardfront')?.remove() }
    if (over() && (v.hidden || m.hidden || !m.querySelector('.insp .tools'))) document.body.classList.remove('card-over-list')
  })
  for (const id of ['pview', 'modal']) tidy.observe($(id), { attributes: true, attributeFilter: ['hidden'], childList: true })
}
