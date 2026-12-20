// Procedural warm 2.5D tabletop: a trapezoid (narrower at the far/top edge), brass rim, lamps, vignette. Original art only.
// Shared tabletop geometry: lanes in table.js/hud.js are cut from the same trapezoid so they line up with the felt.
export function geom(W, H) {
  const topY = H * 0.035, topHalf = W * 0.36, botHalf = W * 0.47, cx = W / 2
  return { topY, topHalf, botHalf, cx, half: y => topHalf + (botHalf - topHalf) * (y - topY) / (H + 6 - topY) }
}
export function makeBackground(W, H, s) {
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const cv = document.createElement('canvas'); cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr)
  const c = cv.getContext('2d'); c.scale(dpr, dpr)
  // outside the table
  let g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#120c07'); g.addColorStop(1, '#0a0705'); c.fillStyle = g; c.fillRect(0, 0, W, H)
  const { topY, topHalf, botHalf, cx } = geom(W, H)
  const path = () => { c.beginPath(); c.moveTo(cx - topHalf, topY); c.lineTo(cx + topHalf, topY); c.lineTo(cx + botHalf, H + 6); c.lineTo(cx - botHalf, H + 6); c.closePath() }
  // table surface
  path(); g = c.createLinearGradient(0, topY, 0, H); g.addColorStop(0, '#2a1e14'); g.addColorStop(0.5, '#3d2c1b'); g.addColorStop(1, '#4b3520'); c.fillStyle = g; c.fill()
  c.save(); path(); c.clip()
  g = c.createRadialGradient(cx, H * 0.45, 20, cx, H * 0.45, W * 0.55); g.addColorStop(0, 'rgba(170,120,60,.30)'); g.addColorStop(1, 'rgba(170,120,60,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H)
  // perspective guide lines (very faint) converge toward the far edge
  c.strokeStyle = 'rgba(255,214,150,.045)'; c.lineWidth = 1
  for (let i = 1; i < 8; i++) { const t = i / 8; c.beginPath(); c.moveTo(cx - topHalf + (-botHalf + topHalf) * 0 + (cx - topHalf - (cx - botHalf)) * 0, topY); c.moveTo(cx + (t * 2 - 1) * topHalf, topY); c.lineTo(cx + (t * 2 - 1) * botHalf, H); c.stroke() }
  for (let i = 1; i < 6; i++) { const y = topY + (H - topY) * Math.pow(i / 6, 1.35); const k = (y - topY) / (H - topY), hw = topHalf + (botHalf - topHalf) * k; c.beginPath(); c.moveTo(cx - hw, y); c.lineTo(cx + hw, y); c.stroke() }
  // faint center emblem ring
  c.strokeStyle = 'rgba(214,168,75,.07)'; c.lineWidth = 2 * s
  c.beginPath(); c.ellipse(cx, H * 0.48, W * 0.12, H * 0.09, 0, 0, Math.PI * 2); c.stroke()
  c.restore()
  // brass rim
  path(); c.lineWidth = 7 * s; g = c.createLinearGradient(0, topY, 0, H); g.addColorStop(0, '#5a3e17'); g.addColorStop(0.5, '#a87c34'); g.addColorStop(1, '#d9ab4f'); c.strokeStyle = g; c.stroke()
  c.save(); path(); c.lineWidth = 1.5; c.strokeStyle = 'rgba(255,230,160,.55)'; c.stroke(); c.restore()
  // inner dark lip
  c.save(); path(); c.clip(); path(); c.lineWidth = 16 * s; c.strokeStyle = 'rgba(0,0,0,.35)'; c.stroke(); c.restore()
  // amber lamps at the far corners
  for (const lx of [cx - topHalf - 6, cx + topHalf + 6]) {
    g = c.createRadialGradient(lx, topY + 6, 2, lx, topY + 6, 90 * s); g.addColorStop(0, 'rgba(255,180,70,.55)'); g.addColorStop(1, 'rgba(255,180,70,0)'); c.fillStyle = g; c.fillRect(lx - 100 * s, 0, 200 * s, 200 * s)
    c.beginPath(); c.arc(lx, topY + 6, 9 * s, 0, 7); c.fillStyle = '#ffcf7a'; c.fill(); c.lineWidth = 3 * s; c.strokeStyle = '#8a5f20'; c.stroke()
  }
  // vignette
  g = c.createRadialGradient(cx, H * 0.5, Math.min(W, H) * 0.3, cx, H * 0.5, Math.hypot(W, H) * 0.62); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.72)'); c.fillStyle = g; c.fillRect(0, 0, W, H)
  return cv
}
