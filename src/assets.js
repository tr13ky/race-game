import { Assets, Texture, Rectangle } from 'pixi.js'
import { portraitUrl } from './look.js'

const loaded = new Map(), pending = new Map(), crops = new Map(), avatars = new Map()

// Returns the texture if it is already loaded; otherwise starts loading (once) and calls cb(texture) when ready.
export function tex(url, cb) {
  const t = loaded.get(url)
  if (t) return t
  if (!pending.has(url)) pending.set(url, Assets.load(url).catch(() => new Promise(r => setTimeout(r, 1500)).then(() => Assets.load(url + '?retry=1'))).then(t => { loaded.set(url, t); return t }).catch(() => null))
  if (cb) pending.get(url).then(t => t && cb(t))
  return null
}

// "Collapsed" in-play look: just the art window of the printed 400x560 card.
export const CROP = { y0: 30 / 560, h: 280 / 560 }
export function crop(url, t) {
  let c = crops.get(url)
  if (!c) {
    const w = t.source.pixelWidth, h = t.source.pixelHeight
    c = new Texture({ source: t.source, frame: new Rectangle(0, Math.round(h * CROP.y0), w, Math.round(h * CROP.h)) })
    crops.set(url, c)
  }
  return c
}

// The new portrait if that switch is on and there is one for this player. Otherwise the avatars.js SVG, rasterised once per avatar+state.
export function avatarTex(RACE, p, cb) {
  const url = portraitUrl(p)
  if (url) {
    const smooth = t => { t.source.autoGenerateMipmaps = true; return t }     // 256px drawn at about 70px
    const t = tex(url, cb && (t => cb(smooth(t))))
    return t && smooth(t)
  }
  const state = RACE.avatarStateFor ? RACE.avatarStateFor(p) : 'idle'
  const key = p.avatar + '|' + state
  const hit = avatars.get(key)
  if (hit && hit.tex) return hit.tex
  if (!hit) {
    const entry = { tex: null, cbs: [] }; avatars.set(key, entry)
    try {
      const svg = RACE.renderAvatarSVG(p.avatar, state, 128)
      const m = String(svg).match(/<svg[\s\S]*?<\/svg>/)   // first animation frame
      const one = (m ? m[0] : String(svg)).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" ')
      const src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(one)
      const img = new Image()
      img.onload = () => {
        const cv = document.createElement('canvas'); cv.width = cv.height = 256
        cv.getContext('2d').drawImage(img, 0, 0, 256, 256)
        entry.tex = Texture.from(cv); entry.cbs.forEach(f => f(entry.tex))
      }
      img.src = src
    } catch (e) { /* no avatar: the table draws a plain circle */ }
  }
  if (cb) avatars.get(key).cbs.push(cb)
  return null
}
