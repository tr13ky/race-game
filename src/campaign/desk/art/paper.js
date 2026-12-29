// Drawn things on the desk, ported from the desktop prototype: the route sheet's marks, the folder's clip, lives as
// chips, money as coins, the little drawings on the binder's scrap page. Art only, no words.
let seed = 7; const R=()=>(seed=(seed*16807)%2147483647)/2147483647, rr=(a,b)=>a+(b-a)*R();
const K='#0b0714';
const OFS='drop-shadow(-2px 0 0 rgba(255,45,115,.75)) drop-shadow(2px 0 0 rgba(45,215,255,.7))';
function wob(pts,j=3){let d=`M${pts[0][0]} ${pts[0][1]}`;for(let i=1;i<pts.length;i++){const[a,b]=pts[i-1],[c,e]=pts[i];d+=` Q${(a+c)/2+rr(-j,j)*2} ${(b+e)/2+rr(-j,j)*2} ${c+rr(-j,j)/2} ${e+rr(-j,j)/2}`;}return d;}
function ring(cx,cy,rx,ry,col,wid,turns=1.12,j=2.5){let p=[],a0=rr(0,6);const n=Math.round(14*turns);for(let i=0;i<=n;i++){const a=a0+i/14*6.283,k=1+(i/n-.5)*.09;p.push([cx+Math.cos(a)*rx*k+rr(-j,j),cy+Math.sin(a)*ry*k+rr(-j,j)]);}
  let d=`M${p[0]}`;for(let i=1;i<p.length-1;i++)d+=` Q${p[i]} ${(p[i][0]+p[i+1][0])/2},${(p[i][1]+p[i+1][1])/2}`;return `<path d="${d}" fill="none" stroke="${col}" stroke-width="${wid}" stroke-linecap="round" opacity=".93"/>`;}
const line=(pts,col,w,extra='')=>`<path d="${wob(pts,5)}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
const IK='#0b0714';
const dP=(d,f,w=5,x='')=>`<path d="${d}" fill="${f}" stroke="${w?IK:'none'}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round" ${x}/>`;
const dL=(d,c,w,x='')=>`<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${x}/>`;
const dE=(x,y,rx,ry,f,w=0,a='')=>`<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${f}" ${w?`stroke="${IK}" stroke-width="${w}"`:''} ${a}/>`;
const dR=(x,y,w,h,f,sw=5,r=3,a='')=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${f}" ${sw?`stroke="${IK}" stroke-width="${sw}"`:''} ${a}/>`;
/* robot bust, centre x 0, shoulders end at y 80, antenna top at -86 */
const dRobot=(body='#8a6ac0',head='#d9d2e8')=>dE(12,80,76,9,IK,0,'opacity=".35"')
  +dP('M-68 80Q-62 30 -22 26H22Q62 30 68 80Z',body)+dP('M22 28Q62 32 68 80H34Q44 46 22 28Z',IK,0,'opacity=".35"')+dP('M22 28Q62 32 68 80H34Q44 46 22 28Z','url(#htk)',0)
  +dL('M-60 70Q-52 38 -24 32','#ffb765',5)+dR(-12,8,24,22,'#6b6486',5,2)+dL('M-10 18h20',IK,3)
  +dL('M0 -58V-74',IK,7)+dE(0,-80,8,8,'#ff5a5a',4)+dR(-62,-34,14,30,'#6b6486',5,6)+dR(48,-34,14,30,'#6b6486',5,6)
  +dR(-48,-58,96,72,head,6,24)+dP('M22 -55Q46 -48 46 -26V-8Q44 12 22 12H6Q34 4 34 -20Z','#8f86ad',0)+dP('M22 -55Q46 -48 46 -26V-8Q44 12 22 12H6Q34 4 34 -20Z','url(#htk)',0,'opacity=".7"')
  +dR(-34,-42,68,30,'#171a30',4,13)+dE(-16,-27,8,8,'#7dffd0')+dE(16,-27,8,8,'#7dffd0')+dE(-13,-30,2.5,2.5,'#fff')+dE(19,-30,2.5,2.5,'#fff')
  +dL('M-16 0Q0 10 16 0',IK,4)+dL('M-38 -46Q-28 -52 -14 -53','#fff',4)+dL('M-44 -20V-2',  '#ff9a4a',4);
/* the old television on its cabinet leg */
const dTV=()=>dE(8,66,86,10,IK,0,'opacity=".35"')+dL('M-24 -52L-54 -86M10 -52L46 -84',IK,8)+dL('M-24 -52L-54 -86M10 -52L46 -84','#b7b2a0',3.5)+dE(-56,-88,6,6,'#ff5a6a',3)+dE(48,-86,6,6,'#7de9ff',3)
  +dL('M-52 50l-10 14M52 50l10 14',IK,10)+dR(-76,-52,152,104,'#8a5e40',6,18)+dP('M36 -48H64Q73 -46 73 -36V40Q72 49 62 49H36Z','#54382a',0)+dP('M36 -48H64Q73 -46 73 -36V40Q72 49 62 49H36Z','url(#htk)',0,'opacity=".8"')
  +dR(-64,-40,94,80,'#14100f',5,18)+dR(-57,-33,80,66,'#9fd8e8',0,14)+dP('M-57 4Q-30 -8 -4 6T23 0V20Q20 33 8 33H-42Q-57 32 -57 18Z','#3a7a94',0)+dP('M-57 4Q-30 -8 -4 6T23 0V20Q20 33 8 33H-42Q-57 32 -57 18Z','url(#htk)',0,'opacity=".6"')
  +dL('M-48 -22Q-34 -30 -18 -29','#fff',5)+dL('M-57 -8h80M-50 18h66','#eafcff',2.5,'opacity=".7"')+dE(52,-22,9,9,'#e0cf9a',4)+dL('M52 -22l4 -6',IK,3)+dE(52,6,9,9,'#e0cf9a',4)+dL('M40 24h24M40 33h24',IK,4)+dL('M-70 -40Q-66 -47 -54 -47','#d8a878',4);
/* a domed government house */
const dHouse=()=>dE(10,64,84,9,IK,0,'opacity=".35"')+dL('M0 -62V-82',IK,6)+dP('M2 -82h26l-6 8 6 8H2Z','#e0403f',4)
  +dP('M-32 -30Q-30 -64 0 -64Q30 -64 32 -30Z','#e9dfc0')+dP('M8 -62Q30 -54 32 -30H16Q22 -50 8 -62Z','url(#htk)',0)+dR(-44,-32,88,14,'#cbbd98',5,2)
  +dR(-66,-18,132,72,'#f4ead0')+[-50,-24,2,28].map(x=>dR(x,-8,18,52,'#cbbd98',4,2)+dL(`M${x+9} -2v40`,IK,2.5)).join('')+dR(-76,52,152,12,'#9d8f74',5,2)
  +dP('M50 -16H64V50H50Z','url(#hatch)',0,'opacity=".75"')+dL('M-62 -12V46','#ffb765',4);
/* a huddle of bot heads */
const dCrowd=()=>dE(8,58,90,9,IK,0,'opacity=".35"')+[[-50,-18,'#ff8ac0'],[46,-22,'#9ac94a'],[-2,-36,'#d9d2e8'],[-28,20,'#ffab8a'],[30,18,'#8fd0e8']].map(([x,y,c])=>
  `<g transform="translate(${x} ${y})">`+dL('M0 -22v-9',IK,5)+dE(0,-34,5,5,'#ff5a5a',3)+dP('M-30 40Q-26 14 0 14T30 40Z','#4a3c6c',4.5)+dR(-27,-23,54,42,c,5,14)+dP('M12 -21Q27 -16 26 -2V6Q24 17 12 17H4Q20 10 18 -6Z','url(#htk)',0)+dR(-18,-13,36,17,'#171a30',0,8)+dE(-8,-5,4,4,'#7dffd0')+dE(9,-5,4,4,'#7dffd0')+dL('M-8 10q8 4 16 0',IK,3)+'</g>').join('');
/* ballot box */
const dBox=()=>dE(10,62,74,10,IK,0,'opacity=".35"')+`<g transform="rotate(9 0 -42)">`+dR(-26,-78,52,58,'#fffaea',5,2)+dL('M-13 -62l7 8 14-16','#c22433',7)+dL('M-14 -40h28',IK,4)+'</g>'
  +dP('M-62 -20L-44 -36H62L46 -20Z','#b06a76')+dP('M46 -20L62 -36V44L46 60Z','#5c1729')+dR(-62,-20,108,80,'#8e2a42',6,2)+dL('M-30 -28h50',IK,7)+dP('M16 -17H43V57H0Z','url(#htk)',0,'opacity=".75"')+dR(-44,4,48,30,'#efe4c6',4,2)+dL('M-35 14h30M-35 24h22',IK,3.5)+dL('M-56 -14V52','#ff9ab0',4);

const HT=`<defs><pattern id="htk" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(20)"><circle cx="3.5" cy="3.5" r="2" fill="#07040c"/></pattern></defs>`
const svg=(w,h,inner,cls='',more='')=>`<svg class="${cls}" viewBox="0 0 ${w} ${h}" aria-hidden="true" ${more}>${inner}</svg>`
const uri=(w,h,inner,fit='')=>`url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" ${fit}>${inner}</svg>`)}")`

// the map's paper: holes down both sides, the two folds, coffee rings
export function sheetArt(){
  seed=11
  let holes=''
  for(let y=14;y<300;y+=27)holes+=`<circle cx="15" cy="${y}" r="6" fill="#120d08"/>`
  const rings=ring(70,60,26,23,'#7a4a1c',6,1.02,1).replace('.93','.26')+ring(76,56,24,22,'#7a4a1c',2,.7,1).replace('.93','.22')
  const side=uri(30,297,holes+`<path d="M29 0V297" stroke="#7d6a45" stroke-width="1.2" stroke-dasharray="3 5" fill="none"/>`)
  return {side,rings:uri(150,130,rings),
    folds:'linear-gradient(90deg,transparent 33.1%,rgba(90,55,30,.45) 33.1% 33.4%,rgba(255,248,220,.6) 33.4% 33.7%,rgba(120,80,40,.12) 33.7% 66.3%,rgba(90,55,30,.45) 66.3% 66.6%,rgba(255,248,220,.6) 66.6% 66.9%,transparent 66.9%),linear-gradient(180deg,transparent 49.6%,rgba(90,55,30,.38) 49.6% 50%,rgba(255,248,220,.5) 50% 50.5%,rgba(120,80,40,.08) 50.5%)'}
}
// the red ring round the next opponent
export function nowRing(){ seed=23; return svg(240,240,ring(120,120,100,96,'#d3262a',9,2.6,4)+ring(120,120,111,106,'#d3262a',4,1.1,4),'cgd-ring') }
// the hand-drawn way from one stop to the next
export function wayArrow(done){ const c=done?K:'#4f4434'
  return svg(60,30,`<path d="M3 17Q18 9 30 15T52 15" fill="none" stroke="${c}" stroke-width="4.5" stroke-linecap="round" ${done?'':'stroke-dasharray="10 9"'}/><path d="M45 7L55 15L44 24" fill="none" stroke="${c}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>`,'cgd-way') }
// you, a tin pawn on the sheet
export const pawn=()=>svg(80,110,`<defs><linearGradient id="tin" x1="0" x2="1"><stop offset="0" stop-color="#e9d9ae"/><stop offset=".35" stop-color="#a99a74"/><stop offset="1" stop-color="#2c3a2c"/></linearGradient></defs>
  <ellipse cx="52" cy="98" rx="28" ry="11" fill="#000" opacity=".35"/><ellipse cx="38" cy="94" rx="24" ry="9" fill="#232018"/><ellipse cx="38" cy="89" rx="24" ry="9" fill="url(#tin)"/>
  <path d="M20 88 Q22 60 30 54 L47 54 Q55 60 57 88 Q38 97 20 88Z" fill="url(#tin)" stroke="#1c1710" stroke-width="2"/><circle cx="38" cy="71" r="6" fill="#b4222a" stroke="#1c1710" stroke-width="2"/>
  <rect x="31" y="47" width="15" height="9" fill="#453d2b"/><rect x="17" y="18" width="43" height="32" rx="9" fill="url(#tin)" stroke="#1c1710" stroke-width="2.5"/><rect x="22" y="26" width="33" height="15" rx="6" fill="#0b160e"/>
  <circle cx="31" cy="33.5" r="4" fill="#8dffa7"/><circle cx="46" cy="33.5" r="4" fill="#8dffa7"/><path d="M38 18V7" stroke="#453d2b" stroke-width="3"/><circle cx="38" cy="6" r="5" fill="#d3262a" stroke="#1c1710" stroke-width="2"/>`,'cgd-pawn')
export const paperclip=()=>svg(34,70,`<path d="M9 52V14a8 8 0 0 1 16 0v42a12 12 0 0 1 -23 0V20" fill="none" stroke="#5d6166" stroke-width="3.4" stroke-linecap="round"/><path d="M8 50V15" stroke="#e8ecef" stroke-width="1.2"/>`,'cgd-clip')
// the four scraps on the binder's lined page
export function scraps(){
  const scrap=(rot,bg,art)=>`<span style="rotate:${rot}deg">${svg(200,152,HT+dR(8,10,190,140,IK,0,3,'opacity=".3"')+dR(2,2,190,140,bg,5,3)+`<path d="M192 40V142H90Z" fill="url(#htk)" opacity=".3"/><g transform="translate(97 80) scale(.72)">${art}</g>`+dR(70,-6,54,18,'#dccb92',3,1),'','overflow="visible"')}</span>`
  return scrap(-4,'#fffaea',dRobot('#57b6ee'))+scrap(4,'#f2d95a',dHouse())+scrap(3,'#f6b8c8',dCrowd())+scrap(-4,'#a8f0d0',dBox())
}


// the bot chat's wall
export const DOODLE=(()=>{const c='#8fb8e8';const g=(x,y,r,k,inner)=>`<g transform="translate(${x} ${y}) rotate(${r}) scale(${k})" fill="none" stroke="${c}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${inner}</g>`;
  const bot='<rect x="-24" y="-18" width="48" height="38" rx="12"/><path d="M0-18V-32M-8 8q8 7 16 0"/><circle cx="0" cy="-36" r="4"/><circle cx="-10" cy="-3" r="4"/><circle cx="10" cy="-3" r="4"/>';
  const star='<path d="M0-22l6 15 17 1-13 11 5 17-15-10-15 10 5-17-13-11 17-1z"/>';
  const vote='<path d="M-24-4h48v30h-48zM-12-4v-26h24V-4M-6-18l5 5 9-11"/>';
  const bolt='<path d="M6-28L-12 4h12l-6 26L14-8H2z"/>';
  const loop='<path d="M-34 6q14-30 26-8t-6 16q-10-14 16-20t30 14M28 0l10 9-13 4"/>';
  const say='<path d="M-28-20h56v30H-4l-14 14 2-14h-12zM-14-6h.1M0-6h.1M14-6h.1"/>';
  return uri(360,320,g(52,62,-12,1,bot)+g(186,40,10,.8,star)+g(296,92,8,1,vote)+g(132,148,-6,1,say)+g(250,206,14,.9,bolt)+g(64,246,0,1,loop)+g(180,272,-10,.75,bot)+g(322,276,-14,.7,star)+g(330,176,0,.8,'<circle r="18"/><path d="M-6-4h.1M7-4h.1M-8 7q8 6 16 0"/>'));})();
