// Jim's room: the owner's picture, whole, with small things moving on top of it. Nothing is cut out of it: a patch only
// holds the pixels it changes (tools/campaign-art.py), and until the first step of motion none of them shows, so a still
// room (reduced motion) is the picture itself. The story's states (online, asleep, hacked) are inked overlays.
// Everything here is in the picture's own pixels, 1344 x 756. Object boxes are in BOXES, as parts of the whole.
import room from './pic/room.webp'
import eyesHalf from './pic/eyes-half.webp'
import eyesShut from './pic/eyes-shut.webp'
import keysA from './pic/keys-a.webp'
import keysB from './pic/keys-b.webp'
import keysC from './pic/keys-c.webp'
import noSteam from './pic/nosteam.webp'

const W = 1344, H = 756, INK = '#0b0714'
const PX = {
  binder: [470, 542, 122, 112], trash: [289, 495, 99, 119], notes: [488, 160, 110, 112], tv: [328, 190, 142, 248],
  cpap: [861, 328, 98, 128], door: [183, 121, 114, 295], computer: [604, 505, 218, 58], bed: [954, 316, 244, 186],
}
const BOXES = Object.fromEntries(Object.entries(PX).map(([k, [x, y, w, h]]) => [k, [x / W, y / H, w / W, h / H]]))
// where Jim's face is, across the picture: what a narrow window looks at
const JIM = 712 / W
// the part of the picture that is Jim, for the window after an election
const BUST = [545, 152, 336, 410]

// each thing's own edge, for the glow when it is pointed at
const EDGE = {
  binder: 'M495 544L586 544Q591 547 590 553L581 648Q580 653 573 653L478 653Q472 652 472 646L473 632Z',
  trash: 'M292 514Q294 498 340 498Q386 500 385 515L376 600Q372 612 339 612Q308 612 303 600Z',
  notes: 'M491 167L546 162L551 166L592 169L588 217L570 219L569 263L516 270L512 215L496 214Z',
  tv: 'M340 195L348 191L382 228Q398 222 410 228L441 192L449 197L420 235L462 238Q470 240 470 250V322Q470 334 460 335L462 345H474V436H326V345L338 343V335Q330 332 330 322V250Q331 238 345 237L374 236Z',
  cpap: 'M866 345Q868 330 884 330L945 328Q958 330 958 344L958 384H952V456H866V384H862Z',
  door: 'M184 122H296V415H184Z',
  computer: 'M621 505H808L822 558Q822 563 815 563L610 563Q604 562 606 556Z',
  bed: 'M958 318Q974 314 975 330V364Q1050 372 1152 372Q1150 340 1163 339Q1177 340 1176 356L1196 370V500L1182 501L1176 462H998L992 488H976L958 470Z',
}

const pct = (v, of) => (v / of * 100).toFixed(3) + '%'
const at = (x, y, w, h) => `left:${pct(x, W)};top:${pct(y, H)};width:${pct(w, W)};height:${pct(h, H)}`
const img = (src, x, y, w, h, cls) => `<image href="${src}" x="${x}" y="${y}" width="${w}" height="${h}" class="${cls}"/>`
const line = (d, c, w, more = '') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${more}/>`
const shape = (d, fill, w = 4, more = '') => `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="${w}" stroke-linejoin="round" ${more}/>`
const flat = (d, fill, more = '') => `<path d="${d}" fill="${fill}" ${more}/>`
const tube = (d, w, fill, rib) => line(d, INK, w + 6) + line(d, fill, w) + line(d, rib, w, 'stroke-dasharray="2.5 6" style="stroke-linecap:butt"') + line(d, '#dff6f0', 1.6, 'transform="translate(-2 -2)" opacity=".8"')

const DEFS = `<defs><pattern id="rm-dots" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(30)"><circle cx="3" cy="3" r="1.5" fill="#12081c"/></pattern>
<linearGradient id="rm-light" x1="0" x2="1"><stop offset="0" stop-color="#e9fff6"/><stop offset="1" stop-color="#7fe6c4"/></linearGradient>
<radialGradient id="rm-red"><stop offset="0" stop-color="#ff3b30" stop-opacity=".55"/><stop offset="1" stop-color="#ff3b30" stop-opacity="0"/></radialGradient></defs>`

// the door once Jim is online: the leaf swung in, the hallway's cold light round it and across the boards
const ajar = () => `<g class="ajar">
${shape('M185 123H295V414H185Z', 'url(#rm-light)', 4)}${flat('M262 123H295V414H262Z', 'url(#rm-dots)', 'opacity=".18"')}
${shape('M185 123L262 136V404L185 414Z', '#69465f', 4)}
${shape('M196 140L250 149V236L196 232Z', '#76506c', 3)}${shape('M196 255L250 257V386L196 392Z', '#76506c', 3)}
${flat('M186 125L232 133L186 250Z', 'url(#rm-dots)', 'opacity=".55"')}
<ellipse cx="249" cy="268" rx="5" ry="7" fill="#e3b45c" stroke="${INK}" stroke-width="2.5"/>
${line('M262 136V404', '#b9ffe2', 4)}
${flat('M262 414H295L352 476L258 486L232 411Z', '#8dffd0', 'opacity=".2"')}${flat('M264 414H294L322 444L256 450Z', '#d8fff0', 'opacity=".2"')}
</g>`

// asleep at the desk: lids shut, the mask over nose and mouth, straps to the ears, the hose back to the machine
const asleep = () => `<g class="asleep">
${tube('M866 369C846 376 842 396 846 426C838 456 786 448 760 424C738 404 722 394 716 362', 10, '#8fc9c6', '#2f5a63')}
${[['M694 322Q672 318 651 300', 'M696 341Q672 338 653 316'], ['M737 322Q760 318 779 300', 'M735 341Q760 338 777 316']].flat().map(d => line(d, INK, 8) + line(d, '#66808f', 3.6)).join('')}
${shape('M715 298C725 299 732 312 739 326C748 344 737 355 715 355C693 355 682 344 691 326C698 312 705 299 715 298Z', 'rgba(176,232,226,.74)', 4.2)}
${line('M715 307C722 308 727 318 731 328C736 339 729 345 715 345C701 345 694 339 699 328C703 318 708 308 715 307Z', '#2f5a63', 2.2, 'opacity=".75"')}
${flat('M726 312C738 328 748 346 728 353C737 340 733 326 726 312Z', 'url(#rm-dots)', 'opacity=".6"')}
${line('M695 334C697 324 703 312 709 305', '#f4fffd', 3.4)}
<rect x="703" y="342" width="24" height="17" rx="5" fill="#55707c" stroke="${INK}" stroke-width="3.4"/>${line('M710 350h10', '#bfffe0', 2.4)}
</g>`

// the machine when somebody else is in it: red screen and lamp, a signal going out
const hacked = () => `<g class="hacked">
<circle cx="912" cy="358" r="92" fill="url(#rm-red)" style="mix-blend-mode:screen"/>
<rect x="873.5" y="355.5" width="46" height="20" rx="3" fill="#220607"/>
${line('M877 366h11l4-7 6 14 5-11 4 4h9', '#ff5248', 2.4)}
<circle cx="945.5" cy="343" r="6" fill="#ff4438" stroke="${INK}" stroke-width="2.5"/>
<g class="wifi">${['M888 310q22-22 45 0', 'M898 320q12-12 24 0'].map(d => line(d, INK, 10) + line(d, '#ff5548', 5)).join('')}<circle cx="910" cy="326" r="4.5" fill="#ff5548" stroke="${INK}" stroke-width="2"/></g>
</g>`

function html() {
  const eyes = (src, cls) => img(src, 654, 258, 124, 60, cls)
  return `<div class="cgd-room"><img class="base" src="${room}" alt="" draggable="false">
<svg class="fx" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${DEFS}
<g class="live">${img(noSteam, 848, 424, 38, 54, 'nosteam')}<g class="steam" opacity=".72">${line('', '#efe9dc', 3.2)}${line('', '#efe9dc', 2.4)}</g>
<g class="ekg"><rect x="874" y="356" width="45" height="19" rx="3"/><path/></g></g>
${img(keysA, 620, 450, 190, 110, 'keys k0')}${img(keysB, 620, 450, 190, 110, 'keys k1')}${img(keysC, 620, 450, 190, 110, 'keys k2')}
${eyes(eyesHalf, 'lid half')}${eyes(eyesShut, 'lid shut')}
${ajar()}${asleep()}${hacked()}
${Object.entries(EDGE).map(([k, d]) => `<g class="obj" data-obj="${k}"><path d="${d}"/></g>`).join('')}
</svg>
<canvas class="tvc live" width="48" height="38" style="${at(338, 247, 97, 77)}"></canvas>
<i class="lampglow live" style="${at(427, 372, 180, 170)}"></i></div>`
}

/* ---------- ambient motion, on twos ---------- */
function drawTV(stage, mode, tick) {
  const c = stage.querySelector('.tvc'); if (!c) return
  stage.classList.add('tv' + mode)
  for (let i = 0; i < 3; i++) if (i !== mode) stage.classList.remove('tv' + i)
  const g = c.getContext('2d'), w = c.width, h = c.height, d = g.createImageData(w, h)
  for (let y = 0; y < h; y++) {
    const band = Math.abs(y - (tick * 2) % (h + 14) + 7) < 4 ? 70 : 0
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, v = Math.random()
      let r, gr, b
      if (mode === 0) { const l = v * 170 + 45 + band; r = l * .84; gr = l * .98; b = l * 1.05 }
      else if (mode === 1) { const col = [[220, 220, 200], [220, 200, 60], [60, 210, 210], [70, 200, 90], [210, 70, 180], [210, 70, 60], [60, 80, 200]][(x * 7 / w) | 0], k = .55 + v * .35 + band / 300; r = col[0] * k; gr = col[1] * k; b = col[2] * k }
      else { const l = (Math.sin((y + Math.sin(x / 6 + tick) * 3) * .9 - tick * 1.3) > .2 ? 170 : 35) + v * 70; r = l * .5; gr = l; b = l * .75 }
      d.data[i] = r; d.data[i + 1] = gr; d.data[i + 2] = b; d.data[i + 3] = 255
    }
  }
  g.putImageData(d, 0, 0)
}

function steam(stage, tick) {
  stage.querySelectorAll('.steam path').forEach((p, n) => {
    const x0 = n ? 874 : 864
    let d = ''
    for (let i = 0; i <= 10; i++) {
      const u = i / 10, x = x0 + Math.sin(u * 6.5 - tick * .32 + n * 2.3) * (1.5 + u * 6), y = 479 - u * (n ? 40 : 48)
      d += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1)
    }
    p.setAttribute('d', d)
  })
}

function ekg(stage, tick) {
  const ph = (tick % 24) / 24
  let d = ''
  for (let i = 0; i <= 39; i++) {
    const u = ((i / 39 - ph) % 1 + 1) % 1
    const v = u > .38 && u < .44 ? -(u - .38) / .06 * 6 : u >= .44 && u < .52 ? -6 + (u - .44) / .08 * 13 : u >= .52 && u < .58 ? 7 - (u - .52) / .06 * 7 : 0
    d += (i ? 'L' : 'M') + (877 + i) + ' ' + (366 + v).toFixed(1)
  }
  stage.querySelector('.ekg path')?.setAttribute('d', d)
}

// stage carries the room's state as classes; this only moves what is alive
function step(stage, tick, { typing = false, tvMode = 0 } = {}) {
  stage.classList.add('moving')
  drawTV(stage, tvMode, tick)
  steam(stage, tick)
  ekg(stage, tick)
  // a tired blink now and then: half, shut, shut, half
  const b = tick % 47, sleeping = stage.classList.contains('sleep')
  stage.classList.toggle('lid-half', !sleeping && (b === 0 || b === 3))
  stage.classList.toggle('lid-shut', !sleeping && (b === 1 || b === 2))
  // fingers only while his line is being typed, with a tired pause
  const k = typing && !sleeping && tick % 9 !== 8 ? tick % 6 : -1
  for (let i = 0; i < 3; i++) stage.classList.toggle('k' + i, k === i * 2 || k === i * 2 + 1)
  const lamp = stage.querySelector('.lampglow')
  if (lamp && tick % 2 === 0) lamp.style.opacity = (Math.random() < .06 ? .05 : .55 + Math.random() * .45).toFixed(2)
}

export const Art = { BOXES, JIM, BUST, room: html, step, drawTV, picture: room, size: [W, H] }
