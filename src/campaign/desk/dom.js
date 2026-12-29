// the two helpers every desk screen is built with
export function h(tag, cls, parent, text) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text != null) e.textContent = text
  if (parent) parent.append(e)
  return e
}
export function button(cls, parent, label, onClick) {
  const b = h('button', cls, parent, label); b.type = 'button'
  if (onClick) b.addEventListener('click', onClick)
  return b
}
export const still = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
// a picture of a card (5 by 7) is shown large enough to read
export const cardShaped = img => { const k = img.naturalHeight / img.naturalWidth; return k > 1.3 && k < 1.55 }
