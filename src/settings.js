// Settings panel drawn over the Pixi table (the legacy #ovl overlay is display:none!important in this UI, so the old openSettings() showed nothing).
import { LOOKS, look, setLook } from './look.js'
const CSS = `
#st-ovl{position:fixed;inset:0;z-index:60;background:rgba(0,0,0,.6);display:grid;place-items:center;font:15px system-ui,sans-serif;color:#f0e6d2}
#st-ovl .st-box{position:relative;background:#1d150e;border:1px solid #8a6a32;border-radius:14px;padding:18px 22px;width:min(480px,94vw);max-height:90vh;overflow:auto;box-shadow:0 12px 40px #000a}
#st-ovl h3{margin:0 0 4px;color:#e8c46a;font-size:20px}
#st-ovl .st-sub{margin:0 0 12px;color:#b8a888;font-size:13px}
#st-ovl .st-x{position:absolute;top:10px;right:12px;width:30px;height:30px;border-radius:6px;background:#2d2217;color:#f0e6d2;border:1px solid #8a6a32;font-size:18px;line-height:1;cursor:pointer}
#st-ovl .st-x:hover{border-color:#f6dd9a}
#st-ovl label{display:flex;align-items:center;gap:10px;padding:6px 0;cursor:pointer}
#st-ovl label.st-row{justify-content:space-between}
#st-ovl input[type=checkbox]{accent-color:#d9a93a;width:16px;height:16px}
#st-ovl input[type=range]{accent-color:#d9a93a;flex:1;margin:0 8px}
#st-ovl select{background:#2d2217;color:#f0e6d2;border:1px solid #8a6a32;border-radius:6px;padding:3px 6px;max-width:240px}
#st-ovl .st-val{min-width:44px;text-align:right;color:#e8c46a}
#st-ovl hr{border:0;border-top:1px solid #4a3920;margin:8px 0}
#st-ovl .st-foot{display:flex;justify-content:space-between;align-items:center;margin-top:12px}
#st-ovl .st-dbg{background:#2d2217;color:#f0e6d2;border:1px solid #8a6a32;border-radius:6px;padding:5px 12px;font-size:13px;cursor:pointer}
#st-ovl .st-dbg[hidden]{visibility:hidden;display:block}
#st-ovl .st-done{background:#d9a93a;color:#1b1206;border:1px solid #f6dd9a;border-radius:6px;font-weight:700;padding:6px 18px;font-size:14px;cursor:pointer}`
const CHECKS = [
  ['hover', 'Hover previews (cards, corporations, opponents)'],
  ['warn', 'Warn about unused activations when ending the Activate step'],
  ['log', 'Show the game log'],
  ['chatter', 'Speech bubbles (bot chatter and avatar quips)'],
  ['tips', 'Tooltips (how-to hints and bonus explanations)'],
  ['sfx', 'Sound effects'],
  ['bgm', 'Background music (starts after your first click)'],
]
let ovl = null
const tracks = () => { try { return (0, eval)('BGM_TRACKS') } catch (e) { return [] } }
const bgm = () => { try { return (0, eval)('BGM') } catch (e) { return null } }
export function installSettings(R) {
  if (!document.getElementById('st-css')) { const s = document.createElement('style'); s.id = 'st-css'; s.textContent = CSS; document.head.appendChild(s) }
  const P = R.PREF
  const close = () => { if (!ovl) return; ovl.remove(); ovl = null; document.removeEventListener('keydown', onKey, true) }
  const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close() } }
  const pct = v => Math.round(+v || 0) + '%'
  R.openSettings = () => {
    close()
    const sel = P.bgmTrack || 'auto'
    ovl = document.createElement('div'); ovl.id = 'st-ovl'
    ovl.innerHTML = `<div class="st-box" role="dialog" aria-label="Settings"><button class="st-x" aria-label="Close" title="Close (Esc)">&times;</button>
      <h3>Settings</h3><p class="st-sub">Saved in this browser.</p>
      ${CHECKS.map(([k, t]) => `<label><input type="checkbox" data-k="${k}" ${P[k] ? 'checked' : ''}> ${t}</label>`).join('')}
      <hr>
      ${LOOKS.map(([k, t]) => `<label><input type="checkbox" data-look="${k}" ${look(k) ? 'checked' : ''}> ${t}</label>`).join('')}
      <hr>
      <label class="st-row">Music volume <input type="range" min="0" max="100" step="1" value="${P.bgmVol ?? 20}" data-r="bgmVol" aria-label="Music volume"><span class="st-val" data-v="bgmVol">${pct(P.bgmVol ?? 20)}</span></label>
      <label class="st-row">Sound effects volume <input type="range" min="0" max="100" step="1" value="${P.vol ?? 40}" data-r="vol" aria-label="Sound effects volume"><span class="st-val" data-v="vol">${pct(P.vol ?? 40)}</span></label>
      <label class="st-row">Music track <select data-s="bgmTrack" aria-label="Music track"><option value="auto" ${sel === 'auto' ? 'selected' : ''}>Auto (rotate)</option>${tracks().map(t => `<option value="${R.esc(t.file)}" ${sel === t.file ? 'selected' : ''}>${R.esc(t.name)}</option>`).join('')}</select></label>
      <div class="st-foot"><button class="st-dbg">Debug menu</button><button class="st-done">Done</button></div></div>`
    document.body.appendChild(ovl)
    ovl.addEventListener('mousedown', e => { if (e.target === ovl) close() })
    ovl.querySelector('.st-x').onclick = close
    ovl.querySelector('.st-done').onclick = close
    // phones have no Ctrl+Shift+D; not offered in online games, puzzles and the tutorial
    const dbg = ovl.querySelector('.st-dbg')
    dbg.hidden = !!(window.NETSTATE?.role || document.body.classList.contains('dp-on') || R.G?.tutorial)
    dbg.onclick = () => { close(); R.debug.open() }
    ovl.querySelectorAll('input[data-k]').forEach(el => el.onchange = () => R.setPref(el.dataset.k, el.checked))
    ovl.querySelectorAll('input[data-look]').forEach(el => el.onchange = () => setLook(el.dataset.look, el.checked))
    ovl.querySelector('select').onchange = e => R.setPref('bgmTrack', e.target.value)
    ovl.querySelectorAll('input[type=range]').forEach(el => {
      el.oninput = () => { R.setPref(el.dataset.r, +el.value); ovl.querySelector(`[data-v="${el.dataset.r}"]`).textContent = pct(el.value) }
    })
    document.addEventListener('keydown', onKey, true)
    ovl.querySelector('.st-x').focus()
  }
}
