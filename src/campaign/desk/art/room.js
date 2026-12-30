// Jim's room, drawn for 1280x720: art only (returns markup), ported from the desktop prototype. Object boxes are in BOXES.
// The caller puts room() inside an element id="stage" and DEFS once beside it, and calls step() about 12 times a second.
export const Art=(()=>{
let sd=11;const R=()=>(sd=(sd*16807)%2147483647)/2147483647,rr=(a,b)=>a+(b-a)*R();
const INK='#0a060f';
const DEFS=`<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
<pattern id="htk" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(20)"><circle cx="3.5" cy="3.5" r="2" fill="#07040c"/></pattern>
<pattern id="htg" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(20)"><circle cx="3.5" cy="3.5" r="1.7" fill="#8dffb0"/></pattern>
<pattern id="htm" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(30)"><circle cx="4" cy="4" r="2" fill="#ff4fb0"/></pattern>
<pattern id="htw" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(15)"><circle cx="4" cy="4" r="2.2" fill="#ffb765"/></pattern>
<pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(42)"><rect width="2" height="7" fill="#07040c"/></pattern>
<pattern id="hatchg" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(-48)"><rect width="1.6" height="8" fill="#8dffb0"/></pattern>
<radialGradient id="gG"><stop offset="0" stop-color="#7dff9a" stop-opacity=".55"/><stop offset="1" stop-color="#7dff9a" stop-opacity="0"/></radialGradient>
<radialGradient id="gW"><stop offset="0" stop-color="#ffb765" stop-opacity=".75"/><stop offset="1" stop-color="#ffb765" stop-opacity="0"/></radialGradient>
<radialGradient id="gM"><stop offset="0" stop-color="#ff3ea5" stop-opacity=".4"/><stop offset="1" stop-color="#ff3ea5" stop-opacity="0"/></radialGradient>
<radialGradient id="gC"><stop offset="0" stop-color="#3fd9ff" stop-opacity=".45"/><stop offset="1" stop-color="#3fd9ff" stop-opacity="0"/></radialGradient>
</defs></svg><style>
.art{position:absolute;display:block;overflow:visible}
.depth{position:absolute;left:0;top:0;width:1280px;height:720px;transform-origin:0 0;transition:translate .25s ease-out;pointer-events:none}
.obj{position:absolute;transition:transform .16s,filter .16s}
.obj.on{transform:translateY(-2px);filter:drop-shadow(4px 0 0 #eaffd8) drop-shadow(-4px 0 0 #eaffd8) drop-shadow(0 4px 0 #eaffd8) drop-shadow(0 -4px 0 #eaffd8) drop-shadow(0 0 14px rgba(125,255,154,.95))}
.voted-note{display:none}#stage.voted .voted-note{display:block}
.obj.dimon{filter:drop-shadow(4px 0 0 #0b0714) drop-shadow(-4px 0 0 #0b0714) drop-shadow(0 4px 0 #0b0714) drop-shadow(0 -4px 0 #0b0714) drop-shadow(2.5px 0 0 #f4ecd8) drop-shadow(-2.5px 0 0 #f4ecd8) drop-shadow(0 2.5px 0 #f4ecd8) drop-shadow(0 -2.5px 0 #f4ecd8)}
.obj.shake{animation:artshake .4s steps(8)}
@keyframes artshake{15%{translate:-6px 0}35%{translate:6px 0}55%{translate:-4px 0}75%{translate:3px 0}}
.obj.wake{animation:artwake .85s steps(1)}
@keyframes artwake{0%{filter:brightness(3) drop-shadow(-8px 0 0 #ff2d73) drop-shadow(8px 0 0 #2dd7ff);translate:-7px 0}18%{filter:none;translate:5px 0}34%{filter:brightness(2.4) hue-rotate(90deg) drop-shadow(0 0 18px #8dffa7);translate:-3px 0}52%{filter:none;translate:0 0}68%{filter:brightness(2) drop-shadow(0 0 22px #8dffa7)}84%{filter:drop-shadow(0 0 10px #8dffa7)}}
.tvc{position:absolute;border-radius:16px;image-rendering:pixelated}
.tvshine{position:absolute;border-radius:16px;background:linear-gradient(150deg,rgba(230,250,255,.28),transparent 34%),radial-gradient(ellipse 75% 75% at 50% 50%,transparent 55%,rgba(5,3,12,.85));box-shadow:inset 0 0 10px 3px rgba(0,0,0,.7)}
.head,.breathe,.hand,.fg{transform-box:view-box}
.jimsvg .lid,.asleep,.ajar,.cp-wifi,.nt0,.nt1,.nt2,.r-red{display:none}
#stage.sleep .asleep{display:inline}
#stage.sleep .awake,#stage.sleep .cp-mask{display:none}
#stage.online .ajar{display:inline}
#stage.n1 .nt0,#stage.n2 .nt1,#stage.n3 .nt2{display:inline}
#stage.red .cp-wifi,#stage.red .r-red{display:inline}
#stage.red .r-red{display:block}
#stage.red .cp-led{fill:#ff4438}
#stage.red .cp-wave{stroke:#ff5548}
#stage.red .cp-glow{filter:hue-rotate(-130deg) saturate(3)}
#stage.red.knows-cpap .cp-wifi{animation:artblink 1s steps(2) infinite}
@keyframes artblink{50%{opacity:.2}}
.rfx{position:absolute;left:0;top:0;width:1280px;height:720px;pointer-events:none}
.rfx.light{mix-blend-mode:screen}
.rfx.light div{position:absolute;border-radius:50%}
.rfx.dots{background:radial-gradient(circle,#05030a 30%,transparent 44%) 0 0/6px 6px;-webkit-mask-image:radial-gradient(ellipse 66% 72% at 53% 50%,transparent 54%,#000 108%);mask-image:radial-gradient(ellipse 66% 72% at 53% 50%,transparent 54%,#000 108%);opacity:.7}
.rfx.vig{background:radial-gradient(ellipse 78% 84% at 53% 50%,transparent 56%,rgba(3,1,10,.4) 80%,rgba(3,1,10,.8) 100%)}
.rfx.grain{mix-blend-mode:overlay;opacity:.26}
@media (prefers-reduced-motion:reduce){#stage .cp-wifi,.obj.shake,.obj.wake{animation:none!important}}
</style>`;
const P=(d,fill,sw=4,extra='')=>`<path d="${d}" fill="${fill}" stroke="${sw?INK:'none'}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round" ${extra}/>`;
const F=(d,fill,extra='')=>`<path d="${d}" fill="${fill}" ${extra}/>`;
const L=(d,col,w,extra='')=>`<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
const RC=(x,y,w,h,fill,sw=4,rx=2,extra='')=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${sw?INK:'none'}" stroke-width="${sw}" ${extra}/>`;
const EL=(cx,cy,rx,ry,fill,sw=0,extra='')=>`<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}" ${sw?`stroke="${INK}" stroke-width="${sw}"`:''} ${extra}/>`;
const svg=(x,y,w,h,inner,cls='',style='')=>`<svg class="art ${cls}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;${style}" viewBox="${x} ${y} ${w} ${h}">${inner}</svg>`;
const obj=(k,x,y,w,h,inner,extra='')=>`<div class="obj" data-obj="${k}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px"><svg class="art" style="left:0;top:0;width:${w}px;height:${h}px" viewBox="${x} ${y} ${w} ${h}">${inner}</svg>${extra}</div>`;

/* depth: far things get 3px lines and a navy wash, desk things 7px lines */
const FILLED=/(fill="(?!none)[^"]*" stroke="#0a060f" stroke-width=")([\d.]+)/g;
const thin=h=>h.replace(FILLED,(m,a,w)=>a+Math.min(+w,3.2));
const heavy=h=>h.replace(FILLED,(m,a,w)=>a+(+w>=4&&+w<7?7:+w));
const LIT=['#0a060f','#8dffa7','#8dffa8','#7dff9a','#8dffb0','#ff5548','#ff4438','#eafff6','#bfffe6','#7dffc8','#8dffd0','#9dffc0'];
const navy=(h,f=1)=>h.replace(/#[0-9a-f]{6}\b/gi,c=>LIT.includes(c.toLowerCase())?c:'#'+[.70,.72,.86].map((k,i)=>Math.round(parseInt(c.substr(1+i*2,2),16)*(1-(1-k)*f)).toString(16).padStart(2,'0')).join(''));
const far=(h,f)=>navy(thin(h),f);
/* the CPAP machine alone, drawn around x 1092..1206, y 332..396 */
function cpapMachine(){
  return P('M1092 396 L1096 354 Q1098 338 1116 336 L1184 332 Q1204 332 1204 350 L1206 396Z','#8b93a3',5)+P('M1096 354 Q1098 338 1116 336 L1184 332 Q1204 332 1204 350 Q1150 364 1096 354Z','#bcc4d0',4)
   +RC(1104,366,54,22,'#06120c',4,3)+L('M1110 378h9l4-7 6 14 5-10 4 3h12','#7dff9a',2.5,'class="cp-wave"')+EL(1184,374,11,11,'#2a2d36',4)+L('M1184 374v-8','#cfd6dd',3)+F('M1160 366L1204 350L1206 396H1150Z','url(#htk)','opacity=".45"');
}
const cpapLed=()=>`<circle class="cp-glow" cx="1190" cy="350" r="26" fill="url(#gG)"/><circle class="cp-led" cx="1190" cy="351" r="5.5" fill="#8dffa7" stroke="${INK}" stroke-width="2.5"/>`;
const cpapWifi=()=>`<g class="cp-wifi">${L('M1124 310q24-22 48 0','#ff5548',6)}${L('M1135 321q13-12 26 0','#ff5548',6)}${EL(1148,329,4,4,'#ff5548')}</g>`;
/* ---------- Jim (local coords: head centre 0,0) ---------- */
function chair(){
  let s=P('M-150 330 L-166 70 Q-170 -40 -96 -54 Q0 -72 96 -54 Q170 -40 166 70 L150 330Z','#17131f',7)+F('M-140 300L-152 74Q-154 -26 -94 -38Q-40 -48 0 -48L-20 300Z','#211b2e')+L('M-154 70Q-156 -34 -94 -44','#ff9a4a',5)+L('M154 60Q156 -30 98 -44','#ff3ea5',5);
  s+=F('M20 -60Q120 -50 138 30Q150 90 120 130L160 200L150 300L90 300L70 60Z','#07040c','opacity=".6"')+L('M-112 -20V260M112 -20V260','#3b3152',9)+F('M40 -60Q170 -50 166 70L150 330H40Z','url(#htk)','opacity=".6"');
  return s;
}
function torso(){
  // one body shape from the shoulders down to the keyboard: dropped shoulder seams, soft creases, the pocket's top edge
  const B='M-42 106 C-58 118 -84 122 -108 134 C-150 154 -160 196 -166 236 C-172 268 -168 298 -142 306 L142 306 C168 298 172 268 166 236 C160 196 150 154 108 134 C84 122 58 118 42 106Z';
  let s=P(B,'#5a3b92',7);
  s+=F('M-108 134C-150 154 -160 196 -166 236C-170 262 -168 288 -152 300L-148 260Q-150 180 -108 134Z','#6c4aa6')+F('M108 134C150 154 160 196 166 236C172 268 168 298 142 306L122 306C142 250 140 180 108 134Z','#432a6e');
  for(const m of [-1,1]){const d=`M${m*84} 124C${m*112} 154 ${m*120} 196 ${m*112} 244`;s+=L(d,'#2f1d52',4)+L(d,'#8663c2',1.8,'stroke-dasharray="5 6" transform="translate('+(-m*5)+' 0)"');}
  s+=F('M-76 306L-60 252Q0 244 60 252L76 306Z','#4e3282')+L('M-76 304L-60 252Q0 244 60 252L76 304',INK,4.5)+L('M-55 259Q0 251 55 259M-57 260L-69 300M57 260L69 300','#8663c2',2,'stroke-dasharray="5 5"');
  s+=L('M-84 196q18 14 22 34M84 200q-20 12-22 32M-30 232q14 8 34 4','#432a6e',4)+L('M-90 194q18 8 24 22','#7a55b8',3);
  s+=L('M-154 200C-146 172 -130 150 -104 138','#ffb25c',3.5)+L('M156 204C150 176 138 154 112 140','#ff3ea5',3.5);
  return s;
}
/* the neck, and the hood lying down around it: a thick soft roll open in a V over its darker lining, two drawstrings */
function neck(){
  let s=P('M-64 90C-62 136 -30 168 0 190C30 168 62 136 64 90Z','#2a1948',4);
  s+=P('M-34 70L-36 122Q-14 148 0 150Q14 148 36 122L34 70Z','#a87262',4.5)+F('M-34 70L-35 104Q0 130 35 104L34 70Z','#7d5058');
  const roll=(m,c,hi,low)=>{const g=`<g transform="scale(${m} 1)">`;
    return g+P('M36 82C62 72 100 82 114 104C128 128 116 156 86 170C62 180 30 182 2 196L-6 182C14 172 34 156 44 138C54 118 52 100 36 82Z',c,6)
      +F('M110 126C112 148 98 162 78 170C54 179 30 180 6 192L2 188C26 172 56 170 78 160C96 152 106 140 110 126Z',low)
      +L('M56 86C82 84 102 96 106 116C108 130 100 142 88 150',hi,6)
      +L('M46 136C38 148 24 162 4 176','#8663c2',2.5)+L('M104 104Q88 108 80 120M92 160Q82 150 66 150M40 178Q44 168 38 160','#2f1d52',3.5)+'</g>';};
  s+=roll(1,'#5f409a','#7f5dbc','#44296f')+roll(-1,'#69489f','#9270cc','#4b2f7c');
  s+=L('M-106 100C-122 126 -112 154 -86 168','#ffb25c',3)+L('M106 100C122 126 112 154 86 168','#ff3ea5',3);
  for(const [d,x,y,a] of [['M-17 176C-26 196 -16 218 -24 244',-24,244,10],['M17 176C28 194 18 212 25 234',25,234,-9]]){
    s+=L(d,INK,8)+L(d,'#e6ddc8',3.6)+`<g transform="translate(${x} ${y}) rotate(${a})">${EL(0,0,5,4.5,'#e6ddc8',2.5)}${RC(-4.5,3,9,17,'#b9b2c8',2.8,2)}${L('M0 8v9','#6f6882',1.6)}</g>`;}
  for(const x of [-17,17])s+=EL(x,174,7,7,'#cfd6dd',3)+EL(x,174,3,3,'#1b1030')+L(`M${x-4} 170q4-3 7 0`,'#fff',1.6);
  return s;
}
function ears(){
  const e=(m)=>`<g transform="scale(${m} 1)">${P('M76 -14 C104 -34 116 -6 106 18 C100 38 86 42 74 32Z','#b98470',5)}${L('M86 -6q16 -4 10 16q-4 10 -12 10',INK,3)}</g>`;
  return e(-1)+e(1);
}
const FACE='M-80 -56 C-86 -16 -84 20 -74 46 C-64 80 -40 106 -14 112 C0 115 14 114 24 110 C52 98 70 74 78 44 C86 14 84 -22 80 -56 C60 -108 -60 -108 -80 -56Z';
function faceBase(){
  let s=P(FACE,'#b98470',7);
  s+=`<clipPath id="fc"><path d="${FACE}"/></clipPath><g clip-path="url(#fc)">`;
  s+=F('M-90 -80C-40 -46 40 -46 90 -80V-30C40 -22 -40 -22 -90 -30Z','#94625c','opacity=".75"');  // hair shadow
  s+=F('M-60 86C-34 98 -20 98 0 98C22 98 36 96 58 82C46 104 22 116 0 117C-28 116 -46 102 -60 86Z','#9a675c'); // under the jaw
  s+=L('M-78 -50C-83 -14 -80 18 -70 44C-60 76 -40 99 -16 108','#f7b36a',6)+L('M78 -50C83 -14 80 18 72 43C64 68 48 92 24 106','#c4607e',6);
  s+=F('M-70 46C-40 58 -26 50 0 52C28 50 44 58 72 44C64 84 36 112 2 114C-34 112 -62 84 -70 46Z','url(#htk)','opacity=".12"');
  s+='</g>'+L(FACE,INK,7);
  // stubble
  sd=77;let t='';for(let i=0;i<85;i++){const a=rr(-1,1),x=a*62,y=rr(56,108)-a*a*30;if(Math.abs(x)<30&&y<80&&y>58)continue;t+=`M${x.toFixed(1)} ${y.toFixed(1)}l${rr(-1,1).toFixed(1)} ${rr(1.6,3.6).toFixed(1)}`;}
  s+=L(t,'#3d1c38',1.9,'opacity=".55"');
  return s;
}
function nose(){return F('M2 10C6 26 20 36 20 46C18 56 4 58 -6 52C2 50 6 44 4 36Z','#a47062')+L('M-3 6C-2 22 -12 36 -14 44C-13 54 -3 54 3 52C9 56 20 54 19 44',INK,4.5)+F('M-10 52Q2 62 16 52Q4 56 -10 52Z','#7a4260')+L('M-9 18l-3 16','#f2c096',3);}
const LENS=[[-41,4],[41,4]];
function glassesFrame(){
  let s='';for(const [x,y] of LENS)s+=`<circle cx="${x}" cy="${y}" r="35" fill="none" stroke="${INK}" stroke-width="9.5"/><circle cx="${x}" cy="${y}" r="35" fill="none" stroke="#8a78a8" stroke-width="2.2"/><path d="M${x-30} ${y+19}A35 35 0 0 0 ${x+30} ${y+19}" fill="none" stroke="#9dffc0" stroke-width="3" stroke-linecap="round"/>`;
  return s+L('M-8 -2Q0 -12 8 -2',INK,7)+L('M-75 -2L-92 -8M75 -2L92 -8',INK,7);
}
function eyesAwake(){
  let s='';
  for(const [x,y] of LENS){const m=x<0?1:-1;
    s+=`<circle cx="${x}" cy="${y}" r="34" fill="#2b6a55" opacity=".3"/>`;
    s+=`<g class="eye">${F(`M${x-22} ${y+2}Q${x} ${y-15} ${x+22} ${y+2}Q${x} ${y+21} ${x-22} ${y+2}Z`,'#e8f6da')}<circle cx="${x+m*4}" cy="${y+5}" r="8.5" fill="#1b3a2c"/><circle cx="${x+m*4}" cy="${y+5}" r="4" fill="${INK}"/><circle cx="${x+m*4-3}" cy="${y+2}" r="2.4" fill="#fff"/>
      ${F(`M${x-24} ${y+1}Q${x} ${y-18} ${x+24} ${y+1}Q${x} ${y-5} ${x-24} ${y+1}Z`,'#a87462')}${L(`M${x-24} ${y+2}Q${x} ${y-9} ${x+24} ${y+2}`,INK,5)}${L(`M${x-20} ${y-10}Q${x} ${y-18} ${x+20} ${y-10}`,INK,2.5)}</g>`;
    s+=`<g class="lid">${L(`M${x-22} ${y+3}Q${x} ${y+12} ${x+22} ${y+3}`,INK,5)}</g>`;
    s+=L(`M${x-17} ${y+20}Q${x} ${y+27} ${x+17} ${y+20}`,'#5a2f52',3.6)+L(`M${x-10} ${y+27}Q${x} ${y+31} ${x+11} ${y+27}`,'#5a2f52',2.4);
    // screen reflections
    s+=`<g class="glint">${F(`M${x-27} ${y-12}Q${x-18} ${y-28} ${x+2} ${y-30}L${x-28} ${y+4}Z`,'#c9ffd8','opacity=".55"')}${L(`M${x+9} ${y+18}h17M${x+15} ${y+24}h9M${x+14} ${y+12}h10`,'#8dffb0',2.6,'opacity=".9"')}</g>`;}
  return s;
}
const brows=()=>F('M-78 -48C-62 -66 -34 -64 -10 -46L-13 -36C-34 -49 -56 -52 -76 -36Z',INK)+F('M10 -34C32 -48 56 -46 78 -34L75 -24C56 -32 34 -32 13 -23Z',INK)+L('M-4 -34l3 12M5 -33l-1 10',INK,2.5);
const mouth=()=>P('M8 78 Q22 71 30 76 Q31 90 19 90 Q9 90 8 78Z','#d96a7e',3.5)+L('M19 79v7','#8a2f48',2)+L('M-30 77 Q-18 71 -6 76 Q8 81 20 76 Q28 72 36 72',INK,5.5)+L('M-35 73l5 5 -5 4',INK,3)+L('M-12 92q10 5 20 2','#5a2f42',3.5)+L('M-22 66q20-8 46-2','#d59a80',2.5,'opacity=".8"');
function hair(){
  let s=P('M-84 14 C-108 -8 -110 -46 -98 -62 L-124 -68 L-96 -86 C-98 -108 -82 -122 -66 -124 L-80 -148 L-40 -134 C-28 -152 4 -156 20 -142 L44 -166 L48 -136 C76 -138 98 -118 98 -96 L124 -92 L104 -74 C112 -46 104 -10 84 14 C86 -14 80 -34 70 -40 L76 -18 C58 -30 46 -46 42 -60 C38 -44 24 -34 10 -30 C20 -44 20 -56 16 -66 C2 -46 -26 -36 -44 -36 C-34 -46 -30 -54 -30 -62 C-46 -48 -60 -42 -70 -30 L-66 -46 C-78 -30 -84 -10 -84 14Z','#4a2c26',7);
  s+=F('M-98 -62C-96 -108 -60 -134 -18 -136C-52 -118 -74 -96 -78 -62C-80 -52 -86 -48 -92 -42Z','#a4572e')+F('M-60 -122C-30 -140 4 -142 20 -132C-6 -130 -32 -120 -48 -102Z','#c4742f');
  s+=F('M98 -96C106 -66 102 -30 90 -4C90 -34 80 -52 62 -66C74 -74 82 -86 78 -110C90 -108 96 -104 98 -96Z','#2a1630')+F('M20 -142C52 -130 70 -106 72 -84C58 -106 36 -118 8 -120Z','#6e3f2c');
  s+=L('M-66 -96C-44 -116 -20 -118 0 -108M-20 -92C4 -108 30 -106 46 -90M36 -130C50 -122 60 -110 62 -98M-86 -52C-82 -72 -70 -84 -56 -90',INK,3.2);
  s+=L('M-92 -80C-84 -112 -56 -130 -30 -133','#ffb25c',4)+L('M96 -88C104 -66 102 -40 94 -20','#ff3ea5',4)+L('M2 -148C-4 -168 8 -180 22 -176M46 -150C62 -168 76 -166 80 -156',INK,4.5);
  return s;
}
const headAwake=()=>ears()+faceBase()+nose()+mouth()+eyesAwake()+brows()+glassesFrame()+hair()+L('M-80 20C-83 40 -73 62 -60 78','#ff9a4a',4)+L('M80 26C77 48 68 66 56 80','#3fd9ff',4);
function headAsleep(){
  let s=ears()+faceBase();
  for(const [x,y] of LENS)s+=F(`M${x-23} ${y+4}Q${x} ${y-10} ${x+23} ${y+4}Q${x} ${y+9} ${x-23} ${y+4}Z`,'#a87462')+L(`M${x-22} ${y+6}Q${x} ${y+17} ${x+22} ${y+6}`,INK,5.5)+L(`M${x-10} ${y+14}l-3 7M${x+2} ${y+17}v7M${x+13} ${y+14}l3 7`,INK,2.5)+L(`M${x-15} ${y+28}Q${x} ${y+34} ${x+15} ${y+28}`,'#5a2f52',3);
  s+=L('M-72 -24Q-48 -38 -16 -26M16 -26Q46 -36 72 -22',INK,9);
  // CPAP straps and mask
  s+=L('M-30 34C-52 14 -72 -6 -88 -30M34 34C56 14 74 -6 90 -30M-32 82C-54 76 -68 60 -82 40M36 82C56 76 70 60 84 40',INK,10)+L('M-30 34C-52 14 -72 -6 -88 -30M34 34C56 14 74 -6 90 -30M-32 82C-54 76 -68 60 -82 40M36 82C56 76 70 60 84 40','#5b6f86',5);
  s+=P('M2 16 C20 18 30 36 40 56 C54 84 36 98 2 98 C-32 98 -50 84 -36 56 C-26 36 -16 18 2 16Z','rgba(160,225,235,.62)',5.5)+L('M-22 56C-18 42 -10 30 -2 28','#f2ffff',4)+RC(-14,70,32,24,'#4a5a72',4,7)+L('M-6 74h16','#9dffc0',3);
  s+=hair();
  return s;
}
/* glasses pushed up on the hair while asleep */
const glassesUp=()=>`<g transform="translate(8 -84) rotate(-11) scale(.82)"><circle cx="-41" cy="4" r="34" fill="#1f4a3c" opacity=".75"/><circle cx="41" cy="4" r="34" fill="#1f4a3c" opacity=".75"/>${glassesFrame()}${L('M-60 -8l14 -12M24 -8l14 -12','#c9ffd8',5)}</g>`;
/* close-up portrait used by the other screens */
const bust=(asleep)=>chair()+torso()+neck()+(asleep?headAsleep()+glassesUp():headAwake());

function arm(m){ // m=1 left of picture, -1 right. Local to Jim: shoulder, out and down to the elbow, then the forearm comes down and in to the cuff
  const P2=d=>d.replace(/(-?\d+) (-?\d+)/g,(_,x,y)=>(x*m)+' '+y);
  const c=m>0?'#68469f':'#4a3180';
  const shape=P2('M-106 134 C-146 152 -172 186 -182 224 C-188 254 -170 270 -150 266 C-132 262 -116 252 -100 246 L-58 222 C-68 210 -84 196 -100 184 C-112 172 -112 154 -106 134 Z');
  let s=F(P2('M-112 140 C-156 158 -190 198 -192 232 C-194 264 -170 282 -148 276 L-98 254 L-66 234 L-100 220Z'),'#05030a','opacity=".35"')+P(shape,c,6);
  s+=F(P2('M-180 232C-182 254 -168 265 -151 263C-132 259 -116 249 -101 243L-64 222L-70 214L-104 231C-124 241 -140 250 -154 248C-168 246 -176 241 -180 232Z'),m>0?'#47306e':'#2f1e58');
  if(m>0)s+=F(P2('M-106 136C-146 154 -171 188 -181 224C-185 242 -181 254 -172 260C-170 240 -164 220 -154 200C-142 176 -124 154 -96 142Z'),'#d98a5e')+F(P2('M-96 142C-124 154 -142 176 -154 200C-164 220 -170 240 -172 260L-160 254C-156 234 -148 214 -138 196C-126 174 -110 158 -90 148Z'),'url(#htw)');
  s+=L(P2('M-100 184 C-120 190 -134 202 -142 216 M-112 204 L-138 198 M-104 214 L-116 236'),INK,4);
  s+=L(P2('M-94 194 C-82 202 -74 208 -68 214'),m>0?'#ffb25c':'#ff3ea5',3.5)+L(P2('M-176 226 C-170 198 -152 172 -126 154'),m>0?'#ffb25c':'#ff3ea5',5);
  s+=L(P2('M-172 244 Q-156 238 -142 248 M-164 222 Q-150 224 -142 234'),'#2a1a48',4);
  return `<g transform="translate(${JX} ${JY})">${s}</g>`;
}
// a hand typing, as the camera sees it: the wrist comes out of the cuff at the top, a broad back, four fingers fanning down
// over the keys (the middle one longest, the little one short and set further back), the thumb in to the space bar. Gaps
// open only towards the tips. Drawn around the wrist with the thumb at +x; m=1 left of picture, -1 the mirror of it.
// One skin colour (the face's), one flat shadow with strokes that thicken, a thin rim of light on the outer edge
const SKIN='#b98470',SHADE='#99655b',CREASE='#6e433f',NAIL='#d6a795',WX=76,WY=516,TILT=-20;
// a tapered stroke: thin at its start, w wide at its end
const taper=(x,y,x2,y2,w)=>{const d=Math.hypot(x2-x,y2-y)||1,nx=-(y2-y)/d*w/2,ny=(x2-x)/d*w/2,f=v=>v.toFixed(1);return F(`M${f(x)} ${f(y)}L${f(x2+nx)} ${f(y2+ny)}Q${f(x2+(x2-x)/d*w/2)} ${f(y2+(y2-y)/d*w/2)} ${f(x2-nx)} ${f(y2-ny)}Z`,CREASE,'opacity=".8"')};
// one finger from its root (under the palm) to the middle of its tip; w and v: its width there
function finger(bx,by,tx,ty,w,v){
  const l=Math.hypot(tx-bx,ty-by),dx=(tx-bx)/l,dy=(ty-by)/l;
  // u along the finger, k across it (k<0: the outer side)
  const p=(u,k)=>{k-=2.6*Math.sin(Math.PI*Math.min(u,1.15)*.87);return `${(bx+dx*l*u-dy*-k).toFixed(1)} ${(by+dy*l*u-dx*k).toFixed(1)}`;};
  const at=(u,side)=>p(u,side*((w+(v-w)*u)/2));
  const end=v*.52/l;
  const d=`M${at(0,-1)}L${p(.56,-(w+v)/4-.5)}L${at(.9,-1)}C${p(1+end*1.25,-v*.58)} ${p(1+end*1.25,v*.58)} ${at(.9,1)}L${p(.56,(w+v)/4+.5)}L${at(0,1)}Z`;
  // a small nail, set inside the round tip
  const nail=`M${p(.88,-v*.24)}Q${p(.85,0)} ${p(.88,v*.24)}C${p(.98,v*.3)} ${p(1+end*.55,v*.2)} ${p(1+end*.55,0)}C${p(1+end*.55,-v*.2)} ${p(.98,-v*.3)} ${p(.88,-v*.24)}Z`;
  return F(d,INK,`stroke="${INK}" stroke-width="2.6" stroke-linejoin="round" transform="translate(-.7 1.1)"`)+F(d,SKIN,`stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"`)
    +F(nail,NAIL)+L(`M${p(.88,-v*.24)}Q${p(.85,0)} ${p(.88,v*.24)}`,CREASE,1.2)+L(`M${p(.53,-v*.22)}L${p(.56,0)}L${p(.54,v*.22)}`,CREASE,1.4);
}
function hand(m){
  const rim=m>0?'#ffb25c':'#ff3ea5';
  // the thumb, from the inner edge of the palm, its tip turned in
  const th='M15 2C27 7 33 17 38 29C44 41 53 51 54 63C55 77 41 79 36 70C33 63 33 56 28 50C24 46 18 43 13 39Z';
  let s=F(th,INK,`stroke="${INK}" stroke-width="3.6" stroke-linejoin="round" transform="translate(.8 1)"`)+F(th,SKIN,`stroke="${INK}" stroke-width="2" stroke-linejoin="round"`)
    +F('M28 50C33 56 33 64 37 71C41 76 47 76 51 73C45 70 41 63 38 55C35 49 30 45 24 42Z',SHADE)
    +F('M43 62C46 60 50 63 50.5 67C51 71 48 72.5 46 71C43.500 69 42 65 43 62Z',NAIL)+L('M43.5 62C47 60 50 63 51 66',CREASE,1.3)+L('M38 49l7-3',CREASE,1.4);
  // fingers, little first: root, tip, width at both
  [[-23,30,-36,75,16,12],[-10,35,-16,95,18,13.5],[5,37,4,103,18.5,14],[20,33,22,94,18.5,14]].forEach(f=>{s+=`<g class="fg">${finger(...f)}</g>`;});
  // the back of the hand over their roots; inked at its sides only, so it runs on into the fingers
  const back='M-19 -4C-23 10 -30 20 -33 32L-35 46Q-27 49 -18 51Q-10 49 -2 56Q6 52 13 55Q21 49 28 48C31 36 29 16 20 -4Z';
  s+=F(back,SKIN);
  s+=F('M-19 -4C-23 10 -30 20 -33 32L-34.5 43Q-29 45 -24 48C-24 36 -22 24 -15 14C-12 8 -12 2 -12 -4Z',SHADE)
    +taper(-31,24,-22,21,2.6)+taper(-33,32,-23,28,3.2)+taper(-33,40,-23,35,3.6);
  s+=L('M-19 -4C-23 10 -30 20 -33 32L-35 45',INK,3.6)+L('M20 -4C26 8 29 18 31 28',INK,2.6)+L('M31 28C33 36 31 44 28 50',INK,1.8);
  // three knuckles and two cords
  s+=taper(-5,44,-14,44,2.8)+taper(13,42,3,43,2.8)+taper(27,38,19,39,2.4)+L('M-7 14L-9 33M7 13L8 34',CREASE,1.2,'opacity=".5"');
  // rim of light, and its colour slipping off the print
  s+=L('M-18.5 4C-22 13 -28 21 -30.5 32L-31.5 41',rim,2.4);
  // ribbed cuff closing the sleeve
  s+=P('M-25 -20Q0 -27 25 -20L22 3Q0 11 -21 3Z','#7a55b8',4.5)+L('M-15 -20L-13 5M-5 -22L-4 8M6 -22L5 8M16 -20L14 5','#44296f',2.6)+L('M-21 -17L-19 1',rim,2.2);
  return `<g transform="translate(${JX-m*WX} ${WY}) scale(${m} 1) rotate(${TILT})">${s}</g>`;
}
function keyboard(){
  let s=F('M668 578L926 578L946 640L646 640Z','#000','opacity=".55"')+P('M672 568 L912 568 L934 626 L650 626Z','#2b2836',5)+P('M650 626 L934 626 L932 640 L652 640Z','#17141f',4);
  for(let r=0;r<4;r++){const y=573+r*13,x0=676-r*5.4,w=232+r*11;const n=13-r;for(let i=0;i<n;i++){const kw=w/n;if(!r&&i>4&&i<9)continue;s+=`<rect x="${x0+i*kw}" y="${y}" width="${!r&&i===4?kw*5-3:kw-3}" height="9.5" rx="2" fill="${(i+r)%7==3?'#ff5a7a':'#57546a'}" stroke="${INK}" stroke-width="1.6"/>`;if((i*3+r)%5==0)s+=`<rect x="${x0+i*kw+2}" y="${y+1.5}" width="${kw-8}" height="2" fill="#9dffc0" opacity=".8"/>`;}}
  return s;
}

/* ---------- the room ---------- */
const FL=440; /* where the back wall meets the floor */
const cab=(d,c,w)=>L(d,INK,w+4)+L(d,c,w);
const shadow=(cx,cy,rx,ry,o=.55)=>EL(cx,cy,rx,ry,'#05030a',0,`opacity="${o}"`);
// wall and floor carried on past the 1280x720 picture, for a window of another shape (no random marks: back() keeps its own)
function beyond(){
  const L0=-900,W=3080,side=(x,w,c)=>`<rect x="${x}" y="-600" width="${w}" height="${FL+600}" fill="${c}"/>`;
  let s=side(L0,900+1,'#151126')+side(1279,901,'#130f22')+side(0,1280,'#1b1630')+``;
  for(let x=-850;x<2180;x+=124)if(x<-40||x>1320)s+=L(`M${x} -600V${FL}`,'#0b0716',2.6,'opacity=".8"')+L(`M${x+5} -600V${FL}`,'#463d66',1.4,'opacity=".5"');
  s+=F(`M${L0} -600H-40V280L${L0} 660Z`,'url(#hatch)','opacity=".55"')+F(`M2180 -600H1320V250L2180 640Z`,'url(#hatch)','opacity=".55"');
  s+=`<rect x="${L0}" y="${FL-18}" width="${W}" height="18" fill="#2e2342" stroke="${INK}" stroke-width="3.2"/>`+L(`M${L0} ${FL-15}H2180`,'#6a5a90',2,'opacity=".7"')+L(`M${L0} ${FL+2}H2180`,INK,5);
  return s;
}
// floorboards: every long edge runs to one vanishing point, equal widths, end joints staggered, grain, knots, nail heads.
// Carried past the picture on both sides for a wide window
function floor(){
  const VX=640,HY=208,Y1=1100,BW=40; // BW: a board's width where the floor meets the wall
  const px=(a,y)=>+(VX+(a-VX)*(y-HY)/(FL-HY)).toFixed(1);
  let q=91;const rnd=()=>(q=(q*16807)%2147483647)/2147483647;
  const tones=['#4a2f2c','#52352f','#442a29','#4e312c','#56382f'];
  let fills='',grainD='',lightD='',gap='',edge='',nails='',knots='',last=-1;
  for(let a=-920;a<2200;a+=BW){
    let c;do c=rnd()*tones.length|0;while(c===last);last=c;
    const b=a+BW;
    fills+=F(`M${a} ${FL}H${b}L${px(b,Y1)} ${Y1}H${px(a,Y1)}Z`,tones[c]);
    gap+=`M${a} ${FL}L${px(a,Y1)} ${Y1}`;edge+=`M${a+2.5} ${FL}L${px(a+2.5,Y1)} ${Y1}`;
    for(let k=0;k<7;k++){const u=a+BW*(.18+rnd()*.64),y0=FL+rnd()*rnd()*520,y1=Math.min(Y1,y0+20+rnd()*90),u2=u+(rnd()-.5)*5;
      const d=`M${px(u,y0)} ${y0.toFixed(1)}Q${px((u+u2)/2+(rnd()-.5)*7,(y0+y1)/2)} ${((y0+y1)/2).toFixed(1)} ${px(u2,y1)} ${y1.toFixed(1)}`;k<5?grainD+=d:lightD+=d;}
    // end joints: a board is the same true length wherever it lies, so it shrinks with distance
    const T=.00125;for(let t=1/(Y1-HY)+rnd()*T;t<1/(FL-HY);t+=T*(.85+rnd()*.3)){
      const y=HY+1/t,k=(y-HY)/(FL-HY);if(y<FL+8)continue;
      gap+=`M${px(a,y)} ${y.toFixed(1)}H${px(b,y)}`;edge+=`M${px(a+2.5,y+2.6)} ${(y+2.6).toFixed(1)}H${px(b-1,y+2.6)}`;
      for(const u of [a+BW*.24,a+BW*.76])for(const dy of [-5*k,6*k])nails+=EL(px(u,y+dy),+(y+dy).toFixed(1),+(1.3*k).toFixed(1),+(1*k).toFixed(1),'#140a10');
    }
    if(rnd()<.3){const u=a+BW*(.3+rnd()*.4),y=FL+30+rnd()*270,k=(y-HY)/(FL-HY),ang=(Math.atan2(u-VX,FL-HY)*-180/Math.PI).toFixed(1);
      knots+=`<g transform="translate(${px(u,y)} ${y.toFixed(1)}) rotate(${ang}) scale(${k.toFixed(2)})">${EL(0,0,3.6,7,'#24120f')}<ellipse rx="6" ry="12" fill="none" stroke="#24120f" stroke-width="1.3" opacity=".7"/></g>`;}
  }
  return `<clipPath id="flc"><rect x="-900" y="${FL}" width="3080" height="${Y1-FL}"/></clipPath><g clip-path="url(#flc)">${fills}${L(grainD,'#2a1614',1.5,'opacity=".6"')}${L(lightD,'#7a5042',1.3,'opacity=".55"')}${L(edge,'#7a5042',1.3,'opacity=".6"')}${L(gap,'#170c14',2.6)}${knots}${nails}${F(`M-900 ${FL}H2180V${FL+34}H-900Z`,'#12080f','opacity=".35"')}</g>`;
}
function back(){
  let s=`<rect x="-40" y="-30" width="1360" height="${FL+30}" fill="#1b1630"/>`;
  s+=F(`M-40 -30H300L240 ${FL}H-40Z`,'#151126')+F(`M1010 -30H1320V${FL}H1070Z`,'#130f22');
  s+=EL(690,260,420,260,'#221f3a')+EL(690,270,300,200,'#242c42')+EL(690,280,200,150,'#263a41');
  sd=11;
  for(let x=-10;x<1320;x+=rr(100,150)){const d=rr(-4,4);s+=L(`M${x} -30L${x+d} ${FL}`,'#0b0716',rr(2,3.2),'opacity=".8"')+L(`M${x+5} -30L${x+5+d} ${FL}`,'#463d66',1.4,'opacity=".5"');}
  for(let i=0;i<70;i++){const x=rr(0,1280),y=rr(0,FL-40);s+=L(`M${x} ${y}l${rr(-3,3)} ${rr(8,34)}`,'#4a4170',1.2,'opacity=".45"');}
  s+=F('M-40 -30H330L-40 280Z','url(#hatch)','opacity=".55"')+F('M1320 -30H1030L1320 250Z','url(#hatch)','opacity=".55"');
  s+=floor();
  /* skirting board */
  s+=RC(-40,FL-18,1360,18,'#2e2342',3.2,0)+L(`M-40 ${FL-15}H1320`,'#6a5a90',2,'opacity=".7"')+L(`M-40 ${FL+2}H1320`,INK,5);
  return s;
}
function windowHigh(){
  let s=RC(842,26,136,108,'#3a3450',5,4)+RC(852,36,116,88,'#15386a',3,2);
  s+=EL(938,62,30,30,'url(#gC)')+EL(938,62,17,17,'#eef7dc',2.5)+EL(945,57,14,14,'#15386a');
  for(const [x,y] of [[868,52],[890,84],[876,104],[956,100],[912,48]])s+=EL(x,y,1.6,1.6,'#eef7dc');
  s+=F('M852 124V104L872 110L884 96L902 112L920 100L936 116L952 106L968 114V124Z','#0a0d1c');
  s+=L('M910 36V124M852 80H968',INK,6)+RC(834,132,152,11,'#4a4264',3.5,2);
  s+=F('M856 143H964L1050 440H900Z','#8fc8ff','opacity=".045"');
  return s;
}
function poster(){
  return `<g transform="rotate(3 1140 190)">${RC(1098,130,84,118,'#c9b98f',3.2)}${RC(1105,137,70,104,'#1b3550',0)}${EL(1140,172,22,22,'#ff5a7a')}${F('M1105 241L1128 196L1146 222L1156 206L1175 232V241Z','#0d1a2a')}${F('M1105 137H1175V170L1105 224Z','url(#htm)','opacity=".3"')}<rect x="1122" y="124" width="36" height="12" fill="#d9cc9a" opacity=".65" transform="rotate(-6 1140 130)"/></g>`;
}
/* door standing on the floor in its own stretch of wall */
function door(){
  const X=60,Y=92,W=132;  /* opening: X..X+W, Y..FL */
  let s=RC(X-10,Y-12,W+20,FL-Y+12,'#6a4a3c',3.6,3)+L(`M${X-6} ${Y-8}H${X+W+6}`,'#a5785c',2.5)+RC(X,Y,W,FL-Y,'#140e1c',3,0);
  const leaf=(pts)=>P(pts,'#54384e',3.6);
  const shut=`<g>${leaf(`M${X} ${Y}H${X+W}V${FL}H${X}Z`)}${RC(X+16,Y+18,W-32,118,'#6a4860',3,3)}${RC(X+16,Y+156,W-32,168,'#6a4860',3,3)}
    ${L(`M${X+20} ${Y+22}H${X+W-20}M${X+20} ${Y+160}H${X+W-20}`,'#a57a92',2.5)}${F(`M${X} ${Y}H${X+70}L${X} ${FL-90}Z`,'url(#hatch)','opacity=".45"')}
    ${EL(X+W-20,Y+182,10,10,'#e0b070',3.2)}${EL(X+W-23,Y+179,3,3,'#fff0c8')}${RC(X+W-24,Y+198,8,17,'#c99a62',2.5,2)}
    ${L(`M${X+2} ${Y+44}v30M${X+2} ${FL-74}v30`,'#c9ced8',5)}</g>`;
  const e=X+W-30; /* free edge when ajar */
  const ajar=`<g class="ajar">${RC(X,Y,W,FL-Y,'#bfffe6',3,0)}${F(`M${e+14} ${Y}H${X+W}V${FL}H${e+14}Z`,'#f2fff8')}
    ${leaf(`M${X} ${Y}L${e} ${Y+12}V${FL-7}L${X} ${FL}Z`)}
    ${P(`M${X+14} ${Y+22}L${e-13} ${Y+30}V${Y+134}L${X+14} ${Y+134}Z`,'#6a4860',3)}${P(`M${X+14} ${Y+158}L${e-13} ${Y+158}V${FL-28}L${X+14} ${FL-22}Z`,'#6a4860',3)}
    ${EL(e-13,Y+184,8,10,'#e0b070',3.2)}${L(`M${e} ${Y+12}V${FL-7}`,'#8dffd0',4)}
    ${F(`M${e} ${Y+2}H${X+W+2}L${X+W+40} ${FL}H${e-6}Z`,'#8dffd0','opacity=".14"')}
    ${F(`M${e} ${FL}H${X+W}L${X+W+44} ${FL+96}L${X+38} ${FL+104}Z`,'#8dffd0','opacity=".2"')}${F(`M${e+4} ${FL}H${X+W}L${X+W+18} ${FL+50}L${e-22} ${FL+54}Z`,'#c9ffe8','opacity=".22"')}</g>`;
  return obj('door',48,76,208,480,`<g>${far(shut,.35)}${ajar}</g>`);
}
/* television on its cabinet, between the door and Jim */
function tv(){
  let c=shadow(318,468,106,11)+P('M226 362L240 348H392L404 362Z','#6a4636',3.2)+RC(226,362,178,100,'#46302a',3.6,3)+RC(238,376,72,72,'#2a1c1e',3,3)+RC(318,376,74,72,'#2a1c1e',3,3)+EL(300,412,4,4,'#c99a62',2)+EL(328,412,4,4,'#c99a62',2)+RC(234,462,10,8,'#2e1f1a',2.5)+RC(386,462,10,8,'#2e1f1a',2.5)+F('M226 380H404V462L226 462Z','url(#hatch)','opacity=".35"');
  let s=L('M250 208L200 148M290 208L352 146',INK,9)+L('M250 208L200 148M290 208L352 146','#b7b2a0',4)+EL(199,147,8,8,'#ff5a6a',3)+EL(353,145,8,8,'#7de9ff',3)+P('M238 222q6-24 32-24t32 24Z','#27202c',4);
  s+=RC(166,214,232,162,'#7a543a',5,22)+F('M172 232q4-14 20-12H376q14 0 16 14V250H172Z','#a07a54')+F('M330 220h62v150h-62Z','#54382a')+F('M330 220h62v150h-62Z','url(#htk)','opacity=".55"');
  s+=RC(182,230,160,128,'#14100f',5,24)+EL(368,252,12,12,'#e0cf9a',4)+L('M368 252l5-7',INK,3)+EL(368,282,12,12,'#e0cf9a',4)+L('M368 282l-8-3',INK,3);
  for(let y=306;y<352;y+=9)s+=L(`M356 ${y}h24`,INK,4);
  s+=L('M186 376l-10 14M378 376l10 14',INK,10);
  const k=.72,tx=x=>315+k*(x-282),ty=y=>352+k*(y-386);
  const scr=`left:${(tx(188)-228).toFixed(1)}px;top:${(ty(236)-168).toFixed(1)}px;width:${148*k}px;height:${116*k}px`;
  return obj('tv',228,168,182,304,far(c,.3)+`<g transform="translate(315 352) scale(${k}) translate(-282 -386)">${far(s,.3)}</g>`,`<canvas class="tvc" width="74" height="58" style="${scr}"></canvas><div class="tvshine" style="${scr}"></div>`);
}
/* bed along the right of the back wall, seen from its long side and a little from above. A point of it is u along the bed
   from the headboard, v back into the room (0 near edge, 1 far), h above the mattress: depth runs up and to the left */
function bed(){
  const at=(u,v,h=0)=>`${(1022+u-30*v).toFixed(1)} ${(462-62*v-h).toFixed(1)}`;
  const quad=(pts,fill,sw=3.6)=>P('M'+pts.map(p=>at(...p)).join('L')+'Z',fill,sw);
  const post=(u,v,top,c)=>{const [x,y]=at(u,v,top).split(' ').map(Number),h=top+80;return RC(x-6,y,14,h,c,3.6,3)+EL(x+1,y-2,10,9,'#b88866',3.6);};
  const W=232;
  let s=post(0,1,66,'#6c4232')+post(W,1,40,'#6c4232');
  // mattress: top, near side, wooden rail
  s+=quad([[0,0],[W,0],[W,1],[0,1]],'#e4e0f6')+quad([[0,0],[W,0],[W,0,-30],[0,0,-30]],'#b9b4d2')+quad([[0,0,-30],[W,0,-30],[W,0,-50],[0,0,-50]],'#7a4c38');
  // pillow across the head of the bed, leaning up on the headboard: its long side goes back into the room
  const body=`M${at(14,.04,44)}Q${at(2,.5,66)} ${at(16,.96,46)}Q${at(26,1.04,50)} ${at(40,.82,38)}Q${at(66,1.04,42)} ${at(86,.94,8)}Q${at(108,.5,8)} ${at(94,.05,6)}Q${at(100,0,-4)} ${at(78,.04,-2)}Q${at(40,-.04,-4)} ${at(18,.06,2)}Q${at(2,.02,20)} ${at(14,.04,44)}Z`;
  s+=F(`M${at(30,-.02)}L${at(112,.04)}L${at(108,.9)}L${at(60,.9)}Z`,'#4c4676','opacity=".4"')+P(body,'#cfcae6',4);
  s+=P(`M${at(14,.04,44)}Q${at(2,.5,66)} ${at(16,.96,46)}Q${at(26,1.04,50)} ${at(40,.82,38)}Q${at(66,1.04,42)} ${at(86,.94,8)}Q${at(108,.5,8)} ${at(94,.05,6)}Q${at(48,0,6)} ${at(14,.04,44)}Z`,'#fffdf6',3);
  // the dent where his head has been: a soft hollow under the dip in its edge
  s+=F(`M${at(40,.82,38)}C${at(64,.76,22)} ${at(70,.46,18)} ${at(54,.28,26)}C${at(34,.34,40)} ${at(28,.62,44)} ${at(40,.82,38)}Z`,'#e2def2')+L(`M${at(54,.28,26)}C${at(68,.44,19)} ${at(65,.66,22)} ${at(54,.76,28)}`,'#a29cc6',2.4)+L(`M${at(40,.82,38)}Q${at(44,.72,33)} ${at(45,.64,31)}`,'#a29cc6',2);
  s+=L(`M${at(20,.14,40)}L${at(32,.3,38)}M${at(22,.84,46)}L${at(34,.72,44)}M${at(86,.14,10)}L${at(74,.3,16)}M${at(80,.86,16)}L${at(70,.74,24)}`,'#a9a4c4',2.4);
  // blanket: over the foot half and down the near side, its top turned back
  s+=P(`M${at(122,0,8)}C${at(150,0,12)} ${at(200,0,8)} ${at(W,0,6)}L${at(W,1,6)}C${at(190,1,10)} ${at(150,1,8)} ${at(122,1,8)}Z`,'#4696c0',3.6);
  s+=P(`M${at(122,0,8)}C${at(160,0,12)} ${at(200,0,8)} ${at(W,0,6)}L${at(W,0,-40)}Q${at(200,0,-50)} ${at(176,0,-40)}T${at(124,0,-44)}Z`,'#377fa8',3.6);
  s+=P(`M${at(118,0,8)}Q${at(125,0,13)} ${at(134,0,10)}L${at(134,1,9)}Q${at(125,1,14)} ${at(118,1,7)}Z`,'#f6f8ff',3.2)+P(`M${at(118,0,8)}Q${at(125,0,13)} ${at(134,0,10)}L${at(134,0,-24)}Q${at(127,0,-29)} ${at(120,0,-22)}Z`,'#dfe2f4',3.2);
  for(const v of [.34,.68])s+=L(`M${at(136,v,11)}C${at(164,v,14)} ${at(200,v,10)} ${at(W-10,v,9)}`,'#2a6a94',4);
  s+=L(`M${at(168,0,8)}L${at(168,1,10)}M${at(204,0,7)}L${at(204,1,9)}M${at(168,0,8)}L${at(166,0,-38)}M${at(204,0,7)}L${at(204,0,-42)}M${at(134,0,-14)}H${1022+W-4}`,'#2a6a94',4);
  s+=F(`M${at(172,0,-16)}L${at(W,0,-18)}L${at(W,0,-40)}Q${at(200,0,-50)} ${at(172,0,-40)}Z`,'url(#htk)','opacity=".55"');
  // headboard: the end of the bed, running back into the room; then the footboard
  s+=quad([[0,0,-50],[0,0,54],[0,1,54],[0,1,-50]],'#7a4c38')+quad([[0,0,54],[11,0,54],[11,1,54],[0,1,54]],'#b88866',3)+L(`M${at(0,.12,40)}L${at(0,.88,40)}L${at(0,.88,-20)}M${at(0,.12,40)}L${at(0,.12,-20)}M${at(0,.5,38)}L${at(0,.5,-30)}`,'#4a2e24',3);
  s+=quad([[W,0,-50],[W,0,28],[W,1,28],[W,1,-50]],'#7a4c38')+quad([[W,0,28],[W+11,0,28],[W+11,1,28],[W,1,28]],'#b88866',3);
  s+=post(0,0,66,'#8a5a42')+post(W,0,40,'#8a5a42');
  return EL(1140,520,160,34,'#05030a',0,'opacity=".45"')+EL(1140,522,176,42,'url(#htk)',0,'opacity=".55"')+navy(thin(s),.18);
}
/* CPAP machine on its nightstand, between Jim and the bed */
function cpap(){
  const n=shadow(985,514,66,9)+P('M928 408L938 396H1034L1042 408Z','#7a543e',3.2)+RC(928,408,114,102,'#54362c',3.6,3)+RC(940,420,90,34,'#2a1a18',3,3)+RC(940,462,90,34,'#2a1a18',3,3)+L('M974 437h22M974 479h22','#c99a62',5)+RC(932,508,9,8,'#2e1f1a',2.5)+RC(1029,508,9,8,'#2e1f1a',2.5)+F('M928 420H1042V510L928 510Z','url(#hatch)','opacity=".35"');
  const hose='M934 390C912 392 920 420 912 440';
  const mask=`<g class="cp-mask">${L(hose,INK,13)}${L(hose,'#93a7b4',8)}${L(hose,'#3a4a58',8,'stroke-dasharray="2.5 5"')}${P('M899 437q20-10 29 6q4 17-15 20q-21 2-20-12Z','#9ac8dc',3.5)}${L('M906 445q9-2 12 7','#eaffff',2.5)}</g>`;
  return obj('cpap',826,296,164,222,`<g transform="translate(-62 0)">${far(n,.3)+mask}<g transform="translate(-162 4)">${thin(cpapMachine())}${cpapLed()}${cpapWifi()}</g></g>`);
}
function notes(){
  const note=(x,y,w,h,c,rot,lines,cls)=>{let t='';lines.forEach((l,i)=>t+=L(`M${x+8} ${y+18+i*11} q${l/4} -4 ${l/2} 0 t${l/2} 0`,'#1b1420',3,'opacity=".8"'));
    return `<g class="${cls}" transform="rotate(${rot} ${x+w/2} ${y+h/2})"><rect x="${x+4}" y="${y+6}" width="${w}" height="${h}" fill="#000" opacity=".45"/>${RC(x,y,w,h,c,3,1)}${F(`M${x+w-15} ${y+h}L${x+w} ${y+h-15}V${y+h}Z`,'rgba(0,0,0,.25)')}${t}<rect x="${x+w/2-15}" y="${y-6}" width="30" height="11" fill="#e8ddb0" opacity=".75"/></g>`;};
  return obj('notes',420,120,136,152,far(
    note(428,138,62,60,'#f2d95a',-7,[42,36,44,24],'nt0')+note(492,146,56,58,'#7fe0c0',6,[36,38,28],'nt1')+note(452,206,66,58,'#ff86a8',-2,[48,40,46,18],'nt2'),.25));
}
/* ---------- Jim, placed in the room (drawn in his own round-3 space, then moved and scaled) ---------- */
const JX=792,JY=266,NX=690,NY=282,K=.88;
const JT=`translate(${NX} ${NY}) scale(${K}) translate(${-JX} ${-JY})`;
const jat=(inner,cls)=>`<g transform="translate(${JX} ${JY})"><g class="${cls}">${inner}</g></g>`;
const full=(inner,cls='')=>svg(0,0,1280,720,inner,cls);
function chairBack(){
  const SH='M-150 330 L-166 70 Q-170 -40 -96 -54 Q-120 -190 0 -186 Q120 -190 96 -54 Q170 -40 166 70 L150 330Z';
  return full(EL(NX,420,250,230,'url(#gG)')+`<g transform="${JT}"><g transform="translate(${JX+22} ${JY-22})">${F(SH,'#04020a','opacity=".5"')}${L(SH,'url(#htk)',16,'opacity=".45"')}</g>${jat(chair(),'')}</g>`);
}
const jimBody=()=>jat(torso(),'breathe')+arm(1)+arm(-1)+jat(neck(),'breathe')+`<g class="awake">${jat(headAwake(),'head')}</g><g class="asleep"><g transform="translate(${JX-10} ${JY+18}) rotate(-13)"><g class="breathe">${headAsleep()+glassesUp()}</g></g></g>`;
/* ---------- desk and the things on it ---------- */
function desk(){
  let s=F('M330 494H1112L1240 760H214Z','#05030a','opacity=".45"');
  s+=P('M342 496L1118 492L1196 760H262Z','#4a2f1c',7);
  s+=F('M342 500L1118 496L1122 510L336 514Z','#7a5030')+L('M344 499L1114 495','#e0a060',3,'opacity=".75"');
  sd=5;for(let i=0;i<80;i++){const y=rr(522,712),x=rr(330,1080);s+=L(`M${x} ${y}q${rr(20,55)} ${rr(-4,4)} ${rr(40,130)} ${rr(-3,3)}`,R()<.6?'#1d1009':'#94623a',rr(1.2,2.8),'opacity=".55"');}
  s+=shadow(NX,508,190,18);
  s+=EL(470,590,190,100,'#ffb765',0,'opacity=".13"')+EL(465,575,120,56,'#ffb765',0,'opacity=".16"')+EL(465,580,160,80,'url(#htw)',0,'opacity=".2"');
  s+=EL(NX,540,210,60,'#7dff9a',0,'opacity=".11"')+EL(NX,532,130,36,'#7dff9a',0,'opacity=".12"');
  s+=F('M1118 492L1196 760H980L1090 492Z','url(#hatch)','opacity=".4"')+F('M262 760L290 660L520 760Z','url(#hatch)','opacity=".6"');
  s+=EL(590,672,28,9,'none',0,'stroke="#1d1009" stroke-width="3" opacity=".6"');
  // mouse, its nose to the camera: the palm's hump toward Jim, buttons and wheel at our end, cable off the desk's near edge
  let ms=shadow(880,652,36,34,.5)+L('M875 672C875 692 858 700 864 722C870 742 888 748 888 790',INK,9)+L('M875 672C875 692 858 700 864 722C870 742 888 748 888 790','#6a6e86',3.5);
  ms+=P('M848 624C846 598 859 586 877 586C895 586 908 598 906 624L899 660C896 674 887 680 875 680C863 680 854 674 852 660Z','#14141d',5);
  ms+=P('M851 618C850 593 861 578 877 578C893 578 904 593 903 618L896 652C893 664 886 668 875 668C864 668 858 664 855 652Z','#2e2f41',4);
  ms+=F('M858 604C860 588 868 582 877 582C886 582 895 588 896 604C888 596 866 596 858 604Z','#565973')+L('M852 622Q877 638 902 622',INK,3)+L('M877 630V668',INK,3);
  ms+=RC(871,637,12,23,'#0c0c14',2.5,6)+RC(873.5,640,7,17,'#7de9ff',0,3.5)+L('M874 644h6M874 649h6M874 653h6',INK,1.8);
  ms+=L('M854 614Q855 594 866 584','#9dffc0',3,'opacity=".8"');
  s+=`<g transform="translate(6 6)">${ms}</g>`;
  return full(heavy(s));
}
// a closed ring binder lying on the desk, square to it: its sides run to the desk's own vanishing point
function binder(){
  const Y=696,x=(a,y)=>+(738+(a-738)*(y+810)/(Y+810)).toFixed(1);
  const L0=404,R0=524,FY=594;                          // near corners at Y, far edge at FY
  const pt=(a,y,d=0)=>`${x(a,y)} ${y+d}`;
  const th=y=>+(22*(y+810)/(Y+810)).toFixed(1);        // thickness, smaller far away
  let s=F(`M${pt(L0-6,FY+10)}L${pt(R0+10,FY+6)}L${pt(R0+14,Y,30)}L${pt(L0+2,Y,28)}Z`,'#000','opacity=".5"');
  // the spine, the side we can see: rounded, two rivets
  s+=P(`M${pt(R0,FY)}Q${x(R0,FY)+9} ${FY+th(FY)/2} ${pt(R0,FY,th(FY))}L${pt(R0,Y,22)}Q${x(R0,Y)+10} ${Y+11} ${pt(R0,Y)}Z`,'#6e1c30',5);
  for(const y of [FY+22,Y-18])s+=EL(x(R0,y)+2,y+12,2.6,3.4,'#d9b25c',1.8);
  // near end: lower board, the pages with the rings in them, upper board
  s+=P(`M${pt(L0,Y)}H${x(R0,Y)}Q${x(R0,Y)+10} ${Y+11} ${pt(R0,Y,22)}H${x(L0,Y)}Z`,'#511426',5);
  s+=P(`M${pt(L0+7,Y,5)}H${x(R0-8,Y)}V${Y+17}H${x(L0+7,Y)}Z`,'#efe4c6',2.5)+L(`M${pt(L0+9,Y,9)}H${x(R0-10,Y)}M${pt(L0+9,Y,13)}H${x(R0-24,Y)}`,'#a2916c',1.4);
  for(const a of [R0-24,R0-14])s+=L(`M${a} ${Y+17}q-5-12 6-12`,INK,4.5)+L(`M${a} ${Y+17}q-5-12 6-12`,'#dfe4ee',2);
  // front cover
  s+=P(`M${pt(L0,FY)}L${pt(R0,FY)}L${pt(R0,Y)}L${pt(L0,Y)}Z`,'#97304a',5);
  s+=L(`M${pt(R0-17,FY,3)}L${pt(R0-17,Y,-3)}`,'#4c1122',4.5)+L(`M${pt(R0-21,FY,3)}L${pt(R0-21,Y,-3)}`,'#c45a70',2);
  s+=L(`M${pt(L0+4,Y,-5)}L${pt(L0+4,FY,4)}L${pt(R0-24,FY,4)}`,'#ffa486',2.5);
  s+=F(`M${pt(L0+70,Y,-2)}L${pt(R0-23,FY+40)}L${pt(R0-23,Y,-2)}Z`,'url(#htk)','opacity=".4"');
  // a small embossed emblem
  const cx=x(L0+51,645),cy=645;
  s+=EL(cx+1,cy+1.5,19,15,'none',0,'stroke="#c45a70" stroke-width="2.5"')+EL(cx,cy,19,15,'none',0,'stroke="#5c1528" stroke-width="3"')+P(`M${cx} ${cy-10}l3 7h9l-7 5 3 8-8-5-8 5 3-8-7-5h9Z`,'#7c223a',0);
  return obj('binder',370,584,190,132,s);
}
function trash(){
  const ball=(x,y,r,c)=>{sd=x|0;let d='';for(let i=0;i<9;i++){const a=i/9*6.283,k=r*rr(.72,1.18);d+=(i?'L':'M')+(x+Math.cos(a)*k).toFixed(1)+' '+(y+Math.sin(a)*k).toFixed(1);}return P(d+'Z',c,3.5)+L(`M${x-r*.5} ${y-r*.2}L${x+r*.1} ${y+r*.1}L${x+r*.5} ${y-r*.4}M${x-r*.1} ${y+r*.6}L${x+r*.1} ${y+r*.1}`,INK,2);};
  let s=shadow(100,710,88,14,.6)+EL(96,556,70,18,'#14121c',5);
  s+=ball(68,550,16,'#eee4c2')+ball(122,552,14,'#d9cca0');
  s+=P('M26 556 Q96 586 166 556 L150 700 Q96 718 42 700Z','#5f6d84',6);
  for(const x of [50,73,96,119,142])s+=L(`M${x} 578L${96+(x-96)*.8} 698`,INK,7)+L(`M${x+1} 580L${97+(x-96)*.8} 696`,'#1c2030',3);
  s+=F('M120 572L166 556L150 700L112 710Z','url(#htk)','opacity=".6"')+L('M26 556Q96 586 166 556','#c4d2e6',6)+L('M34 572L48 694','#ffb765',5,'opacity=".8"');
  return obj('trash',190,528,112,166,`<g transform="translate(244 614) scale(.74) translate(-96 -628)">${heavy(s)}</g>`);
}
function props(){
  let l=shadow(240,600,52,13,.6)+P('M204 596q34-16 68 0v6q-34 12-68 0Z','#3a5f56',5);
  l+=L('M238 590L206 506L262 432',INK,15)+L('M238 590L206 506L262 432','#5f9484',7)+EL(206,506,9,9,'#c99a62',4)+EL(262,432,9,9,'#c99a62',4);
  l+=P('M256 420 Q290 396 318 420 L358 468 Q316 500 250 480Z','#3a5f56',6)+F('M262 424Q288 406 310 422L322 436Q290 420 260 438Z','#7ab4a0')+EL(304,480,54,13,'#ffd9a0',4,'transform="rotate(-6 304 480)"')+EL(304,482,26,8,'#fff6dd',0,'transform="rotate(-6 304 480)"');
  let m=shadow(560,612,42,10)+L('M582 566q28 0 22 22q-6 16-26 12',INK,15)+L('M582 566q28 0 22 22q-6 16-26 12','#c9c0d8',7)+P('M526 552h60l-4 52q-26 12-52 0Z','#c9c0d8',5)+EL(556,552,30,9,'#2a1208',5)+F('M566 560l20-6-4 50-18 6Z','#7f769a')+L('M540 576q14 8 30 0M542 590h24','#ff3ea5',4)+F('M530 560v40l10 4v-44Z','#ffe2b8','opacity=".7"')
    +`<g class="steam">${L('M546 536q-10-14 0-26t0-26','#cfe8ff',3,'opacity=".35"')}${L('M566 538q10-14 0-24t2-20','#cfe8ff',3,'opacity=".25"')}</g>`;
  const can=(x,y,c1,c2,rot)=>`<g transform="rotate(${rot} ${x+17} ${y+56})">${shadow(x+20,y+66,28,7)}${P(`M${x} ${y+6}q17-9 34 0v54q-17 9-34 0Z`,c1,4.5)}${EL(x+17,y+6,17,5,'#b9c2cc',4)}${L(`M${x+11} ${y+6}h10`,INK,2.5)}${F(`M${x+2} ${y+28}q16 12 30-6v14q-14 16-30 8Z`,c2)}${F(`M${x+22} ${y+10}h11v50l-11 3Z`,'url(#htk)','opacity=".7"')}${L(`M${x+6} ${y+14}v44`,'#fff',3,'opacity=".6"')}</g>`;
  return full(heavy(`<g transform="translate(404 576) scale(.8) translate(-238 -598)">${l}</g><g transform="translate(868 550) scale(.92) translate(-556 -582)">${m}</g>${can(960,556,'#8a2a6a','#ffb765',5)}`));
}
/* what the vote against the other bots leaves on the desk */
function votedNote(){
  const bot=(x,y,c,e)=>`<g transform="translate(${x} ${y})">${L('M0 -17v-8',INK,3)}${EL(0,-26,4,4,'#ff5a5a',2.5)}${RC(-18,-17,36,31,c,3.5,9)}${RC(-12,-9,24,12,'#232a3d',0,6)}${EL(-6,-3,3,3,e)}${EL(6,-3,3,3,e)}${L('M-6 8q6 4 12 0',INK,2)}${F('M6 -17Q18 -15 18 -6V8Q17 14 10 14Q16 2 6 -17Z','url(#htk)','opacity=".6"')}</g>`;
  const s=`<g transform="rotate(-5 1074 650)">${RC(1010,618,140,82,'#000',0,2,'opacity=".45"')}${RC(1002,608,140,82,'#efe4c6',4,2)}${F('M1142 660V690H1104Z','#c9b98f')}${F('M1002 608H1142V690H1002Z','url(#htw)','opacity=".2"')}${bot(1032,660,'#ff8ac0','#ff8ac0')}${bot(1073,656,'#9ac94a','#ffe14a')}${bot(1114,660,'#ffab8a','#ffd9a0')}<rect x="1046" y="599" width="52" height="17" fill="#e8ddaa" opacity=".9" stroke="${INK}" stroke-width="2" transform="rotate(4 1072 607)"/></g>`;
  return svg(0,0,1280,720,s,'voted-note');
}
/* sleeping hose from Jim's mask to the machine */
function hose(){
  const d=`M${NX+3} ${NY+80} C${NX+10} 470 760 490 812 450 S834 388 872 390`;
  return full(`<g class="asleep">${L(d,INK,19)}${L(d,'#93a7b4',11)}${L(d,'#3a4a58',11,'stroke-dasharray="3 6"')}${L(d,'#c9ffd8',2,'opacity=".7" transform="translate(0 -4)"')}</g>`);
}
function fore(){
  const c=(d,w,col)=>L(d,'#05030a',w+6)+L(d,col,w);
  return full(c('M-40 56 C60 24 130 -10 180 -40',16,'#15111f')+c('M960 -40 C1040 36 1180 4 1320 60',13,'#171222')+c('M1080 -40 C1130 16 1210 30 1320 24',8,'#2a1122'),'foresvg');
}
/* grain */
const grain=(()=>{try{const c=document.createElement('canvas');c.width=c.height=192;const g=c.getContext('2d'),d=g.createImageData(192,192);let q=9;for(let i=0;i<d.data.length;i+=4){q=(q*16807)%2147483647;const v=128+(q/2147483647-.5)*150;d.data[i]=d.data[i+1]=d.data[i+2]=v;d.data[i+3]=255}g.putImageData(d,0,0);return c.toDataURL()}catch(e){return ''}})();
function room(){
  const layer=(d,h)=>`<div class="depth" data-d="${d}">${h}</div>`;
  const glow=(x,y,w,h,c,extra='')=>`<div ${extra} style="left:${x-w/2}px;top:${y-h/2}px;width:${w}px;height:${h}px;background:radial-gradient(closest-side,${c},transparent)"></div>`;
  return layer(-5,svg(-40,-30,1360,790,beyond()+back()+far(windowHigh(),.3)+far(poster(),.6)+bed())+door()+tv()+notes()+cpap())
    +layer(-7,chairBack())
    +layer(4,desk()+full(`<g transform="${JT}">${heavy(keyboard())}${jimBody()}</g>`,'jimsvg')+full(`<g transform="${JT}"><g class="hand hl">${hand(1)}</g><g class="hand hr">${hand(-1)}</g></g>`,'handsvg')+props()+binder()+trash()+votedNote()+hose())
    +layer(10,fore())
    +`<div class="rfx light">${glow(470,500,460,340,'rgba(255,165,80,.3)')+glow(468,462,130,80,'rgba(255,215,150,.6)')+glow(NX,230,560,400,'rgba(60,150,170,.1)')+glow(NX,420,380,300,'rgba(70,255,140,.07)','id="gface"')+glow(300,300,340,270,'rgba(90,190,255,.17)','id="gtv"')+glow(922,380,300,250,'rgba(255,40,30,.55)','class="r-red"')+glow(1180,330,420,360,'rgba(255,50,160,.09)')}</div>`
    +`<div class="rfx dots"></div><div class="rfx vig"></div><div class="rfx grain" style="background:url(${grain})"></div>`;
}
/* ---------- ambient motion, on twos ---------- */
function drawTV(mode=0,tick=0){
  const tvc=document.querySelector('.tvc');if(!tvc)return;const g=tvc.getContext('2d'),w=tvc.width,h=tvc.height,d=g.createImageData(w,h);
  for(let y=0;y<h;y++){
    const band=Math.abs(y-(tick*3)%(h+20)+10)<6?70:0,shift=Math.random()<.05?60:0;
    for(let x=0;x<w;x++){
      const i=(y*w+x)*4;let r,gr,b,v=Math.random();
      if(mode===0){const l=v*170+25+band+shift;r=l*.82;gr=l*.98;b=l*1.08}
      else if(mode===1){const c=[[220,220,200],[220,200,60],[60,210,210],[70,200,90],[210,70,180],[210,70,60],[60,80,200]][(x*7/w)|0],k=.55+v*.35+band/300;r=c[0]*k;gr=c[1]*k;b=c[2]*k}
      else{const l=(Math.sin((y+Math.sin(x/9+tick)*4)*.8-tick*1.3)>.2?170:35)+v*70;r=l*.5;gr=l;b=l*.75}
      d.data[i]=r;d.data[i+1]=gr;d.data[i+2]=b;d.data[i+3]=255;
    }
  }
  g.putImageData(d,0,0);
}
const tr=(e,x,y)=>e.setAttribute('transform',`translate(${x} ${y})`);
function step(tick,o={}){
  const stage=document.querySelector('#stage');if(!stage)return;
  const q=s=>stage.querySelectorAll(s);
  drawTV(o.tvMode||0,tick);
  const sleeping=stage.classList.contains('sleep'),fast=!!o.typing,every=fast?1:3,active=!sleeping&&(fast||(tick%48)<30);
  // one finger of each hand up at a time, in a ragged order
  q('.fg').forEach((f,n)=>{const k=Math.floor(tick/every),up=active&&[2,0,3,1,3,0,2,1][(k+(n>3?3:0))%8]===n%4;tr(f,n%4===0?(up?1:0):0,up?-8:0)});
  q('.hl.hand').forEach(e=>tr(e,0,active&&Math.floor(tick/every)%2?(fast?-4:-1):0));
  q('.hr.hand').forEach(e=>tr(e,0,active&&!(Math.floor(tick/every)%2)?(fast?-4:-1):0));
  const br=Math.sin(tick/(sleeping?5:9));
  q('.breathe').forEach(b=>tr(b,0,(br*(sleeping?4:1.6)).toFixed(1)));
  q('.head').forEach(h=>tr(h,0,(br*1.6+(fast&&tick%4<2?2.5:0)).toFixed(1)));
  const blink=tick%41<2;
  q('.jimsvg .eye').forEach(e=>e.style.display=blink?'none':'');
  q('.jimsvg .lid').forEach(e=>e.style.display=blink?'inline':'none');
  const now=performance.now(),b=now<(o.blinkUntil||0),v=b?(tick%3<2?1:.05):.62+.38*Math.sin(tick/8);
  q('.cp-led').forEach(e=>e.style.opacity=v);q('.cp-glow').forEach(e=>e.style.opacity=b?v*1.6:v);
  const a=stage.querySelector('#gface'),t=stage.querySelector('#gtv');
  if(a)a.style.opacity=.82+Math.random()*.18;if(t)t.style.opacity=.6+Math.random()*.4;
}
const BOXES={binder:[.291,.819,.145,.171],trash:[.152,.74,.086,.221],notes:[.33,.172,.1,.203],tv:[.178,.235,.142,.414],cpap:[.675,.469,.096,.244],door:[.041,.114,.114,.497]};
const CROP=[402,0,576,720];
return {DEFS,room,BOXES,CROP,step,drawTV,bust,svg,cpapMachine,cpapLed,cpapWifi};
})();
