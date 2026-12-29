// Small DOM helpers shared by the campaign editor's files.
export function h(tag, cls, parent, text) {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text != null) e.textContent = text
  if (parent) parent.append(e)
  return e
}
export function btn(cls, parent, label, onClick, title) {
  const b = h('button', cls, parent, label); b.type = 'button'
  if (title) { b.title = title; b.setAttribute('aria-label', title) }
  if (onClick) b.addEventListener('click', onClick)
  return b
}
export function img(cls, parent, src, alt = '') {
  const i = h('img', cls, parent); i.src = src; i.alt = alt; i.draggable = false
  return i
}
export function select(cls, parent, options, value, onChange, label) {
  const s = h('select', cls, parent)
  for (const [v, t] of options) s.append(new Option(t, v))
  s.value = value; if (label) { s.setAttribute('aria-label', label); s.title = label }
  s.onchange = () => onChange(s.value)
  return s
}
export function stepper(parent, value, { min = 0, max = 999, label, onChange }) {
  const box = h('div', 'ce-step', parent)
  const down = btn('', box, '\u2212', () => onChange(Math.max(min, value - 1)), `Less ${label}`)
  h('output', '', box, String(value))
  const up = btn('', box, '+', () => onChange(Math.min(max, value + 1)), `More ${label}`)
  down.disabled = value <= min; up.disabled = value >= max
  return box
}
export const plural = (n, word) => `${n} ${n === 1 ? word : word + 's'}`
