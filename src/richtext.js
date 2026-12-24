// Inline resource icons instead of the words money / popularity / Attack / corporation ($ too): richText() for the Pixi table,
// installRichDom() for the HTML overlays. Text tokens {money|vote|pop|atk|corp} become icons; the plain word "vote" stays a word.
import { Container, Sprite, Texture, CanvasTextMetrics } from 'pixi.js'
import { mkText } from './card.js'
import { tex } from './assets.js'

const WORD = { money: 'money', popularity: 'pop', pop: 'pop', attack: 'atk', atk: 'atk', corporation: 'corp', corporations: 'corp', corp: 'corp', corps: 'corp' }
const NEEDS = /money|popularity|\bpop\b|attack|atk|corp|\$|\{vote\}/i
const url = k => `icons/${k}.png`

// Card and policy names are kept as words ("Dark Money", "Pop Primaries").
let re = null, reDone = false
function matcher() {
  if (reDone) return re
  const names = []
  /* global CARDS, POLICIES */
  if (typeof CARDS !== 'undefined') { reDone = true; for (const d of Object.values(CARDS)) if (d.name) names.push(d.name) }
  if (typeof POLICIES !== 'undefined') for (const p of POLICIES) if (p.name) names.push(p.name)
  const keep = [...new Set(names)].filter(n => NEEDS.test(n)).sort((a, b) => b.length - a.length).map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  re = new RegExp(`(${keep.length ? '(?<!\\w)(?:' + keep.join('|') + ')(?!\\w)' : '(?!)'})|\\{(money|vote|pop|atk|corp)\\}|(\\$)|\\b(money|popularity|pop|attack|atk|corporations?|corps?)\\b`, 'gi')
  return re
}

// [{t: 'text'} | {i: iconKey}]
export function tokenize(str) {
  const s = String(str ?? ''), out = []; let last = 0, buf = ''
  for (const m of s.matchAll(matcher())) {
    buf += s.slice(last, m.index); last = m.index + m[0].length
    if (m[1]) { buf += m[1]; continue }
    if (buf) { out.push({ t: buf }); buf = '' }
    out.push({ i: m[2] ? m[2].toLowerCase() : m[3] ? 'money' : WORD[m[4].toLowerCase()] })
  }
  buf += s.slice(last); if (buf) out.push({ t: buf })
  return out
}

export function iconSprite(k, size) {
  const sp = new Sprite(Texture.EMPTY); sp.width = sp.height = size
  const set = t => { if (!sp.destroyed) { sp.texture = t; sp.width = sp.height = size } }; const t = tex(url(k), set); if (t) set(t)
  return sp
}

// A Container laid out from its top-left corner; rtW / rtH are its layout size. maxHeight cuts whole words / icons and ends with an ellipsis.
export function richText(str, { size = 14, fill = 0xffffff, weight = '700', wrapWidth = 0, align = 'left', maxHeight = 0 } = {}) {
  const probe = mkText('', size, fill, weight); probe.style.stroke = { color: 0, width: 0 }
  const style = probe.style
  const width = s => CanvasTextMetrics.measureText(s, style).width
  const lineH = CanvasTextMetrics.measureText('Mg', style).height, isz = Math.round(size * 1.15), gap = Math.max(1, Math.round(size * 0.08))
  const atomW = a => a.i ? isz + 2 * gap : width(a.t)
  const space = width('a a') - width('aa')
  // words: runs of text and icons with no space between them; null = forced line break
  const words = []; let cur = []
  const end = () => { if (cur.length) { words.push(cur); cur = [] } }
  const toks = tokenize(str)
  toks.forEach((tk, n) => {
    if (tk.i) { cur.push(tk); return }
    const parts = tk.t.split(/(\n|[^\S\n]+)/).filter(Boolean)
    parts.forEach((part, k) => {
      if (part === '\n') { end(); words.push(null) } else if (!/^\s+$/.test(part)) cur.push({ t: part })
      else if (k === parts.length - 1 && toks[n + 1]?.i && /\d$/.test(cur[cur.length - 1]?.t || '')) cur.push({ t: ' ' })   // "1 [coin]" never wraps apart
      else end()
    })
  })
  end()
  let lines = [{ words: [], w: 0 }]
  for (const wd of words) {
    let L = lines[lines.length - 1]
    if (!wd) { lines.push({ words: [], w: 0 }); continue }
    const w = wd.reduce((s, a) => s + atomW(a), 0)
    if (wrapWidth && L.words.length && L.w + space + w > wrapWidth) lines.push(L = { words: [], w: 0 })
    L.w += (L.words.length ? space : 0) + w; L.words.push(wd)
  }
  const max = maxHeight ? Math.max(1, Math.floor(maxHeight / lineH)) : 0
  if (max && lines.length > max) {
    lines = lines.slice(0, max)
    const L = lines[max - 1], dots = width('\u2026')
    while (L.words.length > 1 && wrapWidth && L.w + dots > wrapWidth) L.w -= space + L.words.pop().reduce((s, a) => s + atomW(a), 0)
    L.words.push([...(L.words.pop() || []), { t: '\u2026' }]); L.w += dots
  }
  const c = new Container(), total = Math.max(0, ...lines.map(l => l.w))
  lines.forEach((L, n) => {
    let x = align === 'center' ? (total - L.w) / 2 : align === 'right' ? total - L.w : 0, run = ''
    const y = n * lineH
    const flush = () => {
      if (!run) return
      const t = mkText(run, size, fill, weight); t.style.stroke = { color: 0, width: 0 }; t.position.set(x, y); c.addChild(t)
      x += width(run); run = ''
    }
    L.words.forEach((wd, k) => {
      if (k) run += ' '
      for (const a of wd) {
        if (!a.i) { run += a.t; continue }
        flush()
        const sp = iconSprite(a.i, isz); sp.position.set(x + gap, y + (lineH - isz) / 2); c.addChild(sp); x += isz + 2 * gap
      }
    })
    flush()
  })
  probe.destroy()
  c.rtW = total; c.rtH = lines.length * lineH
  return c
}

// HTML overlays (banner, prompts, pile viewer, log, vote panel, shop, ...): swap words for icons in text nodes only, so attributes
// (title=, data-*) and form controls are never touched and core.js stays as it is.
const SKIP = 'rt-x,script,style,svg,select,option,textarea,input,pre,title,[contenteditable],#tm-panel,#tm-bar,#dbg-panel,.tm-setup'
function swap(node) {
  const p = node.parentElement
  if (!p || !/money|popularity|pop|attack|atk|corp|\$|\{vote\}/i.test(node.data) || p.closest(SKIP)) return
  const toks = tokenize(node.data)
  if (!toks.some(t => t.i)) return
  const w = document.createElement('rt-x')   // one element, so a flex parent keeps the sentence (and its spaces) together
  for (const t of toks) {
    if (!t.i) { w.append(t.t); continue }
    const img = document.createElement('img'); img.className = 'ric'; img.src = url(t.i); img.alt = ''; w.append(img)
  }
  node.replaceWith(w)
}
function walk(n) {
  if (n.nodeType === 3) return swap(n)
  if (n.nodeType !== 1 || n.matches(SKIP)) return
  const it = document.createTreeWalker(n, NodeFilter.SHOW_TEXT), all = []
  while (it.nextNode()) all.push(it.currentNode)
  all.forEach(swap)
}
export function installRichDom() {
  new MutationObserver(ms => { for (const m of ms) { if (m.type === 'characterData') { if (m.target.isConnected) swap(m.target) } else m.addedNodes.forEach(n => { if (n.isConnected) walk(n) }) } })
    .observe(document.body, { childList: true, subtree: true, characterData: true })
  walk(document.body)
}
