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
    dark: [4, 14, 48], main: [16, 62, 140], light: [70, 128, 186], paper: [206, 216, 214],
    edge: ['#0f3f8f'], line: '#c3d2dc', glow: '#1a5cc066', tint: '#0a4fa8', blend: 'color', alpha: .95,
    rays: ['#a9cbe6', '#04123a'], dots: '#5f86b4', sweep: '#cfe4f633', grain: [.82, .86, .88],
    box: 0x0a1c38,
  },
  'poster-green': {
    dark: [8, 18, 8], main: [38, 66, 26], light: [104, 118, 56], paper: [204, 200, 156],
    edge: ['#2c441a'], line: '#bdba86', glow: '#4f6e2255', tint: '#33501a', blend: 'color', alpha: .95,
    rays: ['#c4c488', '#0a1606'], dots: '#66753f', sweep: '#dfe0a833', grain: [.84, .84, .68],
    box: 0x10180a,
  },
  'poster-purple': {
    dark: [22, 4, 46], main: [92, 18, 116], light: [160, 70, 168], paper: [220, 194, 222],
    edge: ['#7a1a80', '#3c1270'], line: '#d2b2d8', glow: '#8a2aa866', tint: '#5a1488', blend: 'color', alpha: .95,
    rays: ['#dba6dc', '#16042e'], dots: '#8a62a6', sweep: '#ecc8f033', grain: [.88, .78, .9],
    box: 0x1c0830,
  },
  'poster-bw': {   // no colour anywhere: the tint covers the faction bar too
    dark: [0, 0, 0], main: [92, 92, 92], light: [172, 172, 172], paper: [255, 255, 255],
    edge: ['#050505'], line: '#ffffff', glow: '#ffffff77', tint: '#808080', blend: 'color', alpha: 1,
    rays: ['#ffffff', '#000000'], dots: '#8c8c8c', sweep: '#ffffff55', grain: [.95, .95, .95],
    bar: true, box: 0x0c0c0c,
  },
}
export const hex = rgb => '#' + rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')
