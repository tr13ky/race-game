// The four Propaganda looks: one palette each, read by finishes.js (SVG filters and the CSS custom properties of finishes.css),
// foil-fx.js (the inks on the Pixi table). Keys are the finish keys of collection.js.
// dark / main / light / paper = the inks on the art. edge / line = border and inner line. tint = the frame.
// All four are built like the first red one: art in the main colour with a dark second ink on cream paper, the frame in the
// dark ink's hue. The text box, the type line and the two faction-coloured bottom corners stay as printed.
export const POSTERS = {
  poster: {
    dark: [20, 32, 72], main: [196, 40, 32], light: [226, 126, 80], paper: [244, 228, 186],
    edge: ['#b51e27'], glow: '#e0343455', tint: '#27458f', rays: ['#ffe9a8', '#5c0a12'], dots: '#7d86b4',
    table: { edge: ['#c8281f'], line: '#f4e3b6' },   // in a game Red keeps the printed frame, as in its first version (Colin, Dec 29)
  },
  'poster-blue': {
    dark: [8, 16, 50], main: [24, 76, 164], light: [104, 156, 208], paper: [244, 228, 186],
    edge: ['#153f94'], glow: '#2a62c855', tint: '#1c4a9c', rays: ['#ffe9a8', '#081a4c'], dots: '#7d8fb4',
  },
  'poster-green': {
    dark: [12, 30, 22], main: [50, 94, 38], light: [136, 156, 84], paper: [244, 228, 186],
    edge: ['#35591f'], glow: '#5c8a3055', tint: '#3a6a2c', rays: ['#ffe9a8', '#0c2412'], dots: '#8a9a70',
  },
  'poster-purple': {
    dark: [30, 10, 58], main: [112, 30, 138], light: [186, 104, 176], paper: [244, 228, 186],
    edge: ['#661a88'], glow: '#9434b455', tint: '#642c9a', rays: ['#ffe9a8', '#240844'], dots: '#9a7db4',
  },
}
for (const p of Object.values(POSTERS)) Object.assign(p, { line: '#f3e3bd', blend: 'color', alpha: .75, sweep: '#fff3d255', grain: [.96, .9, .74] })
// Card areas, in 400 x 560 card pixels
export const TEXT_BOX = 'M0 331H62L80 349H322L340 331H400V514H331L312 532H88L69 514H0Z'
export const TYPE_COLORS = 'M0 281H400V307H0Z M0 529H56L72 560H0Z M400 529H346L330 560H400Z'   // the type line and the bottom corners
export const COST_TAG = 'M326 304L346 296L391 339L368 357L329 322Z'
export const STICKER = 'M298 494H393V546H298Z'   // "Put in Discard", on some cards
export const hex = rgb => '#' + rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')
