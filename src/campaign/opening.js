// The opening scene: who you are and why you run against dead presidents. One page at a time over the campaign screen,
// typed in and read out. The pages are story.opening in the campaign data.
import { coach } from './coach.js'
import { ROBOT } from './campaign.js'

const TYPE_MS = 24   // per letter

function h(tag, cls, parent, text) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text != null) e.textContent = text
  if (parent) parent.append(e)
  return e
}

// Returns { next, skip, stop }. done() is called after the last page or Skip; stop() removes the scene without it.
export function showOpening(parent, pages, done) {
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const root = h('div', 'cg-story', parent)
  const stage = h('div', 'cg-stage', root)
  const bot = h('div', 'cg-bot', stage)
  const face = h('img', '', bot); face.src = ROBOT; face.alt = 'A friendly robot in a suit, the candidate'
  const side = h('div', 'cg-page', stage)
  const count = h('div', 'cg-kicker', side)
  const text = h('div', 'cg-said', side)
  const read = h('p', 'cg-sr', side); read.setAttribute('aria-live', 'polite')   // screen readers get the whole page at once
  const row = h('div', 'cg-storyrow', side)
  const button = (cls, label, run) => { const b = h('button', cls, row, label); b.type = 'button'; b.onclick = run; return b }
  const skip = button('cg-plain cg-skip', 'Skip', () => end())
  const next = button('cg-go cg-next', 'Next', () => step())
  let at = 0, timer = 0

  function page() {
    clearInterval(timer)
    text.replaceChildren()
    coach.quote(text, pages[at])
    const p = text.querySelector('p'), full = p.textContent
    read.textContent = full
    count.textContent = `Candidate briefing ${at + 1} of ${pages.length}`
    next.textContent = at === pages.length - 1 ? 'Begin training' : 'Next'
    p.setAttribute('aria-hidden', 'true')
    if (still) return
    // the rest is there but unseen, so nothing moves while it types
    p.textContent = ''
    const out = h('span', '', p), rest = h('span', 'cg-rest', p, full)
    let n = 0
    const finish = () => { clearInterval(timer); out.textContent = full; rest.textContent = '' }
    timer = setInterval(() => {
      if (++n >= full.length) return finish()
      out.textContent = full.slice(0, n); rest.textContent = full.slice(n)
    }, TYPE_MS)
    p.onclick = finish
  }
  function stop() { clearInterval(timer); root.remove() }
  function end() { stop(); coach.hush(); done() }
  function step() {
    if (at === pages.length - 1) return end()
    at++; page()
    next.focus({ preventScroll: true })
  }
  page()
  next.focus({ preventScroll: true })
  return { next: step, skip: () => end(), stop }
}
