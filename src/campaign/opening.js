// The opening scene: a new chat. Someone vibecoding sends their prompts to you, the robot who is to be the first robot
// president. One prompt at a time over the campaign screen, typed in and read out, then you think about it.
// The prompts are story.opening in the campaign data.
import { coach } from './coach.js'
import { ROBOT } from './campaign.js'
import { pageText, pageImage } from './data.js'
import { cardShaped } from './desk/dom.js'

const THINK_MS = 1400

function h(tag, cls, parent, text) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text != null) e.textContent = text
  if (parent) parent.append(e)
  return e
}

// Returns { next, skip, stop }. done() is called after the last page or Skip; stop() removes the scene without it.
export function showOpening(parent, pages, done) {
  const root = h('div', 'cg-story', parent)
  const chat = h('div', 'cg-chat', root)
  const head = h('div', 'cg-chathead', chat)
  h('b', '', head, 'New chat')
  const count = h('div', 'cg-kicker', head)
  const talk = h('div', 'cg-talk', chat)
  const lines = h('div', 'cgd-lines', talk)
  const text = h('div', 'cg-said', lines)
  const reply = h('div', 'cg-reply', lines)
  const bot = h('div', 'cg-bot', reply)
  const face = h('img', '', bot); face.src = ROBOT; face.alt = 'You: a friendly robot in a suit'
  const think = h('div', 'cg-think', reply, 'Thinking...'); think.setAttribute('aria-hidden', 'true')
  const read = h('p', 'cg-sr', chat); read.setAttribute('aria-live', 'polite')   // screen readers get the whole prompt at once
  const row = h('div', 'cg-storyrow', chat)
  const button = (cls, label, run) => { const b = h('button', cls, row, label); b.type = 'button'; b.onclick = run; return b }
  button('cg-plain cg-skip', 'Skip', () => end())
  const next = button('cg-go cg-next', 'Next', () => step())
  let at = 0, timer = 0, finish = null, pic = null

  const quiet = () => { finish?.(true); clearTimeout(timer); think.classList.remove('on') }
  function page() {
    quiet()
    // what was said before stays above, dimmed
    const was = text.querySelector('p')?.textContent
    if (was) {
      const m = h('div', 'cgd-past')
      h('span', 'cg-gt', m, '>').setAttribute('aria-hidden', 'true'); h('p', '', m, was)
      lines.insertBefore(m, text)
    }
    text.replaceChildren()
    count.textContent = `${at + 1} of ${pages.length}`
    next.textContent = at === pages.length - 1 ? 'Start' : 'Next'
    pic?.remove(); pic = null
    const own = pageImage(pages[at]), words = pageText(pages[at])
    // one robot only: large beside the words on the first page, gone after it
    const src = own === ROBOT ? null : own
    lines.classList.toggle('first', at === 0 && !src)
    bot.hidden = at > 0
    if (src) {
      const box = pic = h('div', 'cg-pic', talk), i = h('img', '', box)
      i.alt = ''; i.onload = () => box.classList.toggle('card', cardShaped(i)); i.onerror = () => box.remove(); i.src = src
      talk.insertBefore(box, lines)
    }
    finish = null; read.textContent = ''
    if (at) requestAnimationFrame(() => { talk.scrollTop = talk.scrollHeight })
    if (!words.trim()) return
    finish = coach.quote(text, words, { type: true, done: () => {
      think.classList.add('on')
      timer = setTimeout(() => think.classList.remove('on'), THINK_MS)
    } })
    const p = text.querySelector('p')
    read.textContent = p.textContent
    p.setAttribute('aria-hidden', 'true')
    p.onclick = () => p.finish?.()
  }
  function stop() { quiet(); root.remove() }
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
