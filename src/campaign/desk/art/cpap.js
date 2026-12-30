// Jim's CPAP machine drawn close, in the colours of the room's picture: the little one on a link and the big one on its page.
const IK='#0b0714'
const dP=(d,f,w=5,x='')=>`<path d="${d}" fill="${f}" stroke="${w?IK:'none'}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round" ${x}/>`;
const dL=(d,c,w,x='')=>`<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${x}/>`;
const HT='<defs><pattern id="htk" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(20)"><circle cx="3.5" cy="3.5" r="2" fill="#07040c"/></pattern><radialGradient id="cpg"><stop offset="0" stop-color="#7dff9a" stop-opacity=".55"/><stop offset="1" stop-color="#7dff9a" stop-opacity="0"/></radialGradient></defs>'
// drawn around x 1092..1206, y 332..396: the pale case with its rounded top, the dark screen, the knob and the green lamp
const machine = () => dP('M1094 396L1096 344Q1098 334 1112 333L1188 332Q1204 332 1205 346L1206 396Z','#8c97a2',5)
  +dP('M1096 350Q1097 334 1112 333L1188 332Q1204 332 1205 348Q1150 358 1096 350Z','#c3d2d0',4)
  +`<rect x="1105" y="362" width="56" height="25" rx="4" fill="#0c1a14" stroke="${IK}" stroke-width="4"/>`+dL('M1111 375h11l4-9 6 17 5-12 4 4h14','#7dff9a',2.6)
  +`<circle cx="1184" cy="375" r="11" fill="#4a4a5e" stroke="${IK}" stroke-width="4"/>`+dL('M1184 375v-8','#e6eef0',3)+`<path d="M1164 358L1205 350L1206 396H1152Z" fill="url(#htk)" opacity=".4"/>`
const lamp = () => `<circle cx="1190" cy="348" r="24" fill="url(#cpg)"/><circle cx="1190" cy="348" r="5.5" fill="#8dffa7" stroke="${IK}" stroke-width="2.5"/>`
const THUMB=`<svg viewBox="1074 312 150 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect x="1050" y="290" width="200" height="140" fill="#2f3f58"/><rect x="1050" y="290" width="200" height="140" fill="url(#htk)" opacity=".35"/><rect x="1050" y="390" width="200" height="40" fill="#7a5030"/><path d="M1050 390h200" stroke="#0b0714" stroke-width="5"/>
  <ellipse cx="1156" cy="397" rx="66" ry="7" fill="#05030a" opacity=".55"/>@@CPAP@@${dL('M1100 358C1076 352 1080 392 1100 394',IK,11)}${dL('M1100 358C1076 352 1080 392 1100 394','#93a7b4',6)}${dP('M1096 388q18-9 24 6q2 13-14 14t-16-10Z','#9ac8dc',3.5)}</svg>`;
function diagram(){
  const N='#0b0714';
  const mach=(x,y,k)=>`<g transform="translate(${x} ${y}) scale(${k}) translate(-1092 -332)">${machine()}${lamp()}<path d="M1098 356Q1150 366 1202 352" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" opacity=".8"/></g>`;
  const hose=d=>`<path d="${d}" fill="none" stroke="${N}" stroke-width="50" stroke-linecap="round"/><path d="${d}" fill="none" stroke="#93a7b4" stroke-width="33" stroke-linecap="round"/><path d="${d}" fill="none" stroke="#3a4a58" stroke-width="33" stroke-dasharray="7 14"/><path d="${d}" fill="none" stroke="#eaffff" stroke-width="4" opacity=".7" transform="translate(-3 -8)"/>`;
  /* the mask from the room, big: local origin = where the hose plugs in */
  const mask=(x,y,k)=>`<g transform="translate(${x} ${y}) scale(${k})" stroke-linejoin="round" stroke-linecap="round">
    <path d="M26-58C62-108 112-104 140-86M34 62C74 100 118 92 146 70" fill="none" stroke="${N}" stroke-width="22"/><path d="M26-58C62-108 112-104 140-86M34 62C74 100 118 92 146 70" fill="none" stroke="#5b6f86" stroke-width="10"/>
    <path d="M-6-52Q74-112 112-6Q128 82 22 98Q-78 108-72 20Q-60-30-6-52Z" fill="#9ac8dc" stroke="${N}" stroke-width="10"/>
    <path d="M10-34Q68-70 90 0Q100 58 24 72Q-44 80-42 26Q-34-12 10-34Z" fill="#c9e8f2" stroke="${N}" stroke-width="5"/>
    <path d="M62-70Q112-44 112-6Q128 82 22 98Q92 58 62-70Z" fill="url(#htk)" opacity=".75"/><path d="M-48 4Q-30-28 4-40" fill="none" stroke="#fff" stroke-width="11"/>
    <rect x="-30" y="-24" width="58" height="50" rx="14" fill="#55688a" stroke="${N}" stroke-width="8"/><circle cx="-1" cy="1" r="12" fill="#2a2d36" stroke="${N}" stroke-width="5"/></g>`;
  const arrow=(d,w=13)=>`<path d="${d}" fill="none" stroke="${N}" stroke-width="${w+10}" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="#8dffd0" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const wifi=(x,y,k)=>{const w='M-78-20Q0-92 78-20M-48 14Q0-30 48 14M-20 46Q0 30 20 46';
    return `<g transform="translate(${x} ${y}) scale(${k})" stroke-linecap="round" stroke-linejoin="round"><path d="M0-112L30-74L82-98L80-46L126-30L90 8L118 52L62 56L58 108L14 80L-26 112L-42 68L-102 76L-84 30L-128-2L-80-28L-92-84L-38-72Z" fill="#f2d95a" stroke="${N}" stroke-width="8"/><path d="M62 56L58 108L14 80L-26 112L-42 68Z" fill="url(#htk)" opacity=".4"/><path d="${w}" fill="none" stroke="${N}" stroke-width="28"/><circle cx="0" cy="72" r="19" fill="${N}"/><path d="${w}" fill="none" stroke="#ff5548" stroke-width="15"/><circle cx="0" cy="72" r="11" fill="#ff5548"/></g>`};
  const panel=(w,h,floor)=>`<rect x="14" y="12" width="${w-22}" height="${h-18}" rx="16" fill="${N}" opacity=".55"/><rect x="6" y="4" width="${w-22}" height="${h-18}" rx="16" fill="#4a3f78"/><path d="M6 ${floor}L${w-16} ${floor-14}V${h-30}Q${w-16} ${h-14} ${w-32} ${h-14}H22Q6 ${h-14} 6 ${h-30}Z" fill="#8a5a38" stroke="${N}" stroke-width="7"/><path d="M6 ${floor+20}L${w-16} ${floor+6}" stroke="#c99a62" stroke-width="5"/><path d="M${w*.55} 4H${w-32}Q${w-16} 4 ${w-16} 20V${h*.7}Z" fill="url(#htk)" opacity=".35"/><rect x="6" y="4" width="${w-22}" height="${h-18}" rx="16" fill="none" stroke="${N}" stroke-width="9"/>`;
  const inked=g=>`<g style="filter:drop-shadow(-4px 0 0 rgba(255,45,115,.75)) drop-shadow(4px 0 0 rgba(45,215,255,.65)) drop-shadow(10px 12px 0 rgba(11,7,20,.55))">${g}</g>`;
  const shade=(x,y,rx)=>`<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="16" fill="${N}" opacity=".55"/>`;
  return `<svg class="kdia wide" viewBox="0 0 1000 430" aria-label="Diagram of a CPAP machine with its hose, mask and Wi-Fi">${panel(1000,430,344)}
    ${shade(250,372,200)}${shade(770,384,120)}
    ${inked(hose('M370 300C470 330 470 130 580 140S660 270 732 262')+mach(70,186,3)+mask(752,262,1.15)+wifi(232,106,.82))}
    ${arrow('M398 238Q420 190 452 162M427 160L454 160L452 188')}${arrow('M520 84Q574 62 632 90M610 65L634 91L600 98')}${arrow('M668 162Q702 188 714 214M687 205L715 216L718 185')}
    ${arrow('M900 224q18-16 34 0t34-4M950 202l19 18-21 15',11)}${arrow('M908 276q18-16 34 0t34 0M960 259l17 17-19 17',11)}${arrow('M894 326q18-10 30 8t32 8M942 323l16 20-24 9',11)}
  </svg><svg class="kdia tall" viewBox="0 0 500 770" aria-label="Diagram of a CPAP machine with its hose, mask and Wi-Fi">${panel(500,770,388)}
    ${shade(220,414,190)}${shade(330,724,130)}
    ${inked(hose('M370 332C480 350 450 500 290 470S80 520 122 600S180 612 236 608')+mach(48,224,3)+mask(262,608,1.2)+wifi(250,112,.86))}
    ${arrow('M432 392Q452 440 428 484M413 462L427 486L449 466')}${arrow('M250 432Q180 432 130 462M140 437L128 464L156 473')}${arrow('M68 520Q52 560 66 598M45 578L67 601L82 573')}
    ${arrow('M418 570q18-16 30 0t28-4M462 548l17 18-20 14',11)}${arrow('M422 626q18-14 30 0t28 0M462 609l17 17-19 17',11)}${arrow('M410 680q16-8 26 10t30 10M452 681l16 20-24 9',11)}
  </svg>`;
}
export const cpapThumb = () => THUMB.replace('@@CPAP@@', machine() + lamp()).replace('aria-hidden="true">', 'aria-hidden="true">' + HT)
export const cpapDiagram = () => '<svg width="0" height="0" style="position:absolute" aria-hidden="true">' + HT + '</svg>' + diagram()
