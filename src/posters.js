// The five Propaganda looks: one palette each, read by finishes.js (SVG filters and the CSS custom properties of finishes.css),
// foil-fx.js (the inks on the Pixi table) and aim.js (its text box). Keys are the finish keys of collection.js.
// dark / main / light / paper = the inks on the art. edge / line = border and inner line. tint = the frame and text panel.
export const POSTERS = {
  poster: {   // red: the first Propaganda look; on the table its frame stays as printed
    dark: [20, 32, 72], main: [196, 40, 32], light: [226, 126, 80], paper: [244, 228, 186],
    steps: [[.10, .14, .31], [.76, .11, .14], [.78, .12, .14], [.84, .20, .15], [.95, .72, .48], [.96, .90, .74], [.97, .93, .80]],
    edge: ['#b51e27'], line: '#f3e3bd', glow: '#e0343455', tint: '#27458f', blend: 'color', alpha: .7,
    rays: ['#ffe9a8', '#5c0a12'], dots: '#7d86b4', sweep: '#fff3d255', grain: [.96, .9, .74],
    table: { edge: ['#c8281f'], line: '#f4e3b6' },
  },
  'poster-blue': {
    dark: [12, 50, 132], main: [46, 134, 222], light: [146, 208, 245], paper: [250, 242, 214],
    edge: ['#1877e8'], line: '#fbf3da', glow: '#2f8cff88', tint: '#1565b0', blend: 'screen', alpha: .72,
    rays: ['#e8f8ff', '#0b3a8c'], dots: '#8fc0ee', sweep: '#e4f6ff66', grain: [.95, .96, .88],
    box: 0x17558c,
  },
  'poster-green': {
    dark: [24, 34, 16], main: [88, 108, 40], light: [172, 166, 90], paper: [238, 230, 188],
    edge: ['#5d7025'], line: '#e8dfae', glow: '#8aa52e66', tint: '#55691f', blend: 'color', alpha: .95,
    rays: ['#f0eab0', '#1d2a0c'], dots: '#8d9a62', sweep: '#f4f0c455', grain: [.93, .9, .72],
    box: 0x1c240e,
  },
  'poster-purple': {
    dark: [52, 12, 100], main: [186, 30, 158], light: [242, 112, 206], paper: [252, 228, 244],
    edge: ['#e0249f', '#7a24d0'], line: '#fbe0f4', glow: '#d63ad877', tint: '#8a1fb4', blend: 'color', alpha: .95,
    rays: ['#ffd0f4', '#3a0a72'], dots: '#b58ad8', sweep: '#ffdcf866', grain: [.99, .88, .96],
    box: 0x2e0c42,
  },
  'poster-bw': {   // no colour anywhere: the tint covers the faction bar too
    dark: [0, 0, 0], main: [92, 92, 92], light: [172, 172, 172], paper: [255, 255, 255],
    edge: ['#050505'], line: '#ffffff', glow: '#ffffff77', tint: '#808080', blend: 'color', alpha: 1,
    rays: ['#ffffff', '#000000'], dots: '#8c8c8c', sweep: '#ffffff55', grain: [.95, .95, .95],
    bar: true, box: 0x0c0c0c,
  },
}
export const hex = rgb => '#' + rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')
