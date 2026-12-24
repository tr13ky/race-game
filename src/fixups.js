// Wording fixes for legacy DOM panels (core.js is shared with the bots/tests; fix wording here): pile viewer notes, "You's" possessives, "You has".
import { portraitUrl } from './look.js'

const HINT = /(Most recent first\.\s*)?Click (a card|cards?) to (enlarge( it| them)?|move it to another zone)\.?\s*/gi
function fix(root) {
  const q = s => root.querySelectorAll(s)
  q('#pview .box h3, #modal h3').forEach(h => { if (/^You's /.test(h.textContent)) h.firstChild.textContent = h.firstChild.textContent.replace(/^You's /, 'Your ') })
  q('#pview p.muted, #modal p.muted').forEach(p => {
    if (!/enlarge|move it to another zone/i.test(p.textContent) && !/^Most recent first\.?$/i.test(p.textContent.trim())) return
    if (p.closest('.rules, .guide, .help, #ovl')) return
    const t = p.textContent.replace(HINT, '').replace(/^Most recent first\.?\s*$/i, '').trim()
    if (!t) p.remove(); else p.textContent = t
  })
  q('#shopHead span > b').forEach(b => {
    const n = b.nextSibling
    if (b.textContent === 'You' && n && n.nodeType === 3 && /^\s*has\s/.test(n.textContent)) n.textContent = n.textContent.replace(/^(\s*)has/, '$1have')
  })
}
// The old DOM panels draw avatars through core.js botAvatar(): give them the new portrait too while that switch is on.
function portraits() {
  const orig = window.botAvatar; if (!orig) return
  window.botAvatar = (p, sz) => {
    const url = portraitUrl(p), n = sz || 56
    return url ? `<span class="bav pxav"><img src="${url}" alt="" width="${n}" height="${n}" style="border-radius:50%"></span>` : orig(p, sz)
  }
}
export function installFixups() {
  portraits()
  const root = document.getElementById('legacy-root'); if (!root) return
  let busy = false
  const mo = new MutationObserver(() => { if (busy) return; busy = true; queueMicrotask(() => { try { fix(root) } finally { busy = false } }) })
  mo.observe(root, { childList: true, subtree: true, characterData: true })
  fix(root)
}
