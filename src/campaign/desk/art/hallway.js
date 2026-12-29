// The basement hallway behind a door, as the desktop prototype drew it: 1280x720, its own ids (hw-). Art only.
export function hallwaySVG(){
let sd=31;const R=()=>(sd=(sd*16807)%2147483647)/2147483647,rr=(a,b)=>a+(b-a)*R();
const K='#07060d';
const P=(d,f,sw=4,x='')=>`<path d="${d}" fill="${f}" stroke="${sw?K:'none'}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round" ${x}/>`;
const F=(d,f,x='')=>`<path d="${d}" fill="${f}" ${x}/>`;
const L=(d,c,w,x='')=>`<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${x}/>`;
const E=(cx,cy,rx,ry,f,sw=0,x='')=>`<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${f}" ${sw?`stroke="${K}" stroke-width="${sw}"`:''} ${x}/>`;
const dots=(id,col,n,r,rot)=>`<pattern id="${id}" width="${n}" height="${n}" patternUnits="userSpaceOnUse" patternTransform="rotate(${rot})"><circle cx="${n/2}" cy="${n/2}" r="${r}" fill="${col}"/></pattern>`;
let s=`<svg class="hallway" xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720" preserveAspectRatio="xMidYMid slice"><defs>
${dots('hw-dk','#05040b',7,2,20)}${dots('hw-lt','#ffd58a',8,2,15)}${dots('hw-bl','#7fc8ff',8,1.8,30)}
<pattern id="hw-ht" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(42)"><rect width="2" height="7" fill="#05040b"/></pattern>
<pattern id="hw-sl" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="1.4" fill="#000"/></pattern>
<radialGradient id="hw-gw"><stop offset="0" stop-color="#ffd58a" stop-opacity=".75"/><stop offset="1" stop-color="#ffd58a" stop-opacity="0"/></radialGradient>
<radialGradient id="hw-gb"><stop offset="0" stop-color="#8fd4ff" stop-opacity=".55"/><stop offset="1" stop-color="#8fd4ff" stop-opacity="0"/></radialGradient>
<radialGradient id="hw-vg" cx=".5" cy=".48" r=".62"><stop offset=".55" stop-color="#02010a" stop-opacity="0"/><stop offset="1" stop-color="#02010a" stop-opacity=".95"/></radialGradient>
<filter id="hw-nz" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="1" seed="4"/><feColorMatrix values="2.6 0 0 0 -.8  2.6 0 0 0 -.72  2.6 0 0 0 -.62  0 0 0 0 1"/></filter>
<clipPath id="hw-scr"><rect x="832" y="366" width="96" height="72" rx="14"/></clipPath></defs>
<style>.hw-band{animation:hwroll 2.4s steps(14) infinite}.hw-bulb{animation:hwflick 3.7s steps(1) infinite}@keyframes hwroll{from{transform:translateY(-20px)}to{transform:translateY(90px)}}@keyframes hwflick{0%,100%{opacity:1}41%{opacity:.45}44%{opacity:1}72%{opacity:.7}74%{opacity:1}}@media (prefers-reduced-motion:reduce){.hallway .hw-band,.hallway .hw-bulb{animation:none}}</style>`;
/* shell: back wall 440..840 x 170..500 */
s+=F('M0 0H1280V720H0Z','#141a30');
s+=P('M0 0H1280L840 170H440Z','#0e1122',5);
s+=P('M0 0L440 170V500L0 720Z','#1b2440',5)+P('M1280 0L840 170V500L1280 720Z','#18203a',5);
s+=P('M440 170H840V500H440Z','#253253',5)+P('M0 720L440 500H840L1280 720Z','#27222e',5);
/* floor boards and ceiling beams */
for(let i=0;i<=10;i++){const x=440+i*40;s+=L(`M${x} 500L${640+(x-640)*3.2} 720`,K,3,'opacity=".7"');}
for(const y of [522,556,610,690]){const t=(y-500)/220;s+=L(`M${440-440*t} ${y}H${840+440*t}`,'#0d0a14',2.5,'opacity=".6"');}
for(const t of [.22,.5,.82])s+=P(`M${440*t} ${170*t}H${1280-440*t}L${1280-440*t-30} ${170*t+22*(1.3-t)}H${440*t+30}Z`,'#1f1a26',4);
/* brickwork, patchy */
for(let y=188;y<500;y+=26){s+=L(`M444 ${y}H836`,'#151d36',3);for(let x=450+((y/26|0)%2)*30;x<830;x+=62)s+=L(`M${x} ${y}v26`,'#151d36',3);}
for(const [x,y] of [[470,214],[532,370],[746,266],[688,448],[784,396]])s+=P(`M${x} ${y}h44v18h-44z`,'#34456c',2.5);
/* pipes */
const pipe=(d,w,c)=>L(d,K,w+8)+L(d,c,w)+L(d,'#9ab4d8',2,'opacity=".4" transform="translate(0 -3)"');
s+=pipe('M0 70L440 196H600Q616 196 616 180V170',15,'#4a5578')+pipe('M1280 40L840 188H760V220',11,'#6a3f4c')+pipe('M760 220V330Q760 352 784 352H838',8,'#2b3553');
/* far doorway, shut, with a thin line of light under it */
s+=P('M476 250H566V500H476Z','#0c0d1a',6)+P('M486 260H556V500H486Z','#2a2233',3)+P('M496 276h50v82h-50zM496 376h50v100h-50z','#332a3e',3)+E(546,384,5,5,'#c99a62',2.5)+L('M488 497H554','#ff5f8f',4);
/* bulb light */
s+=`<g class="hw-bulb">${E(648,214,300,240,'url(#hw-gw)',0,'opacity=".55"')}${E(648,214,190,170,'url(#hw-lt)',0,'opacity=".14"')}${E(648,560,250,70,'#ffd58a',0,'opacity=".12"')}${E(648,560,160,44,'#ffd58a',0,'opacity=".12"')}</g>`;
s+=L('M648 0C640 60 654 90 648 150',K,6)+P('M636 146h24v26h-24z','#57546a',4)+`<g class="hw-bulb">${E(648,196,58,58,'url(#hw-gw)')}${P('M638 172H658C660 186 678 192 678 210A30 30 0 0 1 618 210C618 192 636 186 638 172Z','#ffe9a8',4)}${L('M638 208l5-12 5 12 5-12 5 12','#c4641f',3)}${E(632,200,5,10,'#fffdf0')}</g>`;
/* stairs going up on the right, in front of the right wall */
const n=8;for(let i=0;i<n;i++){const x=906+i*48,y=604-i*58,d=i*5;
  s+=P(`M${x} ${y}H1290V${y+58}H${x}Z`,i%2?'#3a2a2c':'#423033',4)+P(`M${x-8} ${y-10}H1290V${y+6}H${x-8}Z`,'#7a5642',4)+L(`M${x} ${y-7}H1280`,'#ffcf8a',2.5,`opacity="${.75-i*.08}"`)+F(`M${x+2} ${y+30}H1280V${y+56}H${x+2}Z`,'url(#hw-ht)','opacity=".55"');}
s+=F('M906 662H1290V720H906Z','#1c1418')+P('M898 662H1290V678H898Z','#2a1d20',4);
s+=F('M1060 420L1280 180V720H1150Z','url(#hw-dk)','opacity=".55"');
for(const i of [0,2,4,6])s+=L(`M${928+i*48} ${594-i*58}v-112`,K,12)+L(`M${928+i*48} ${594-i*58}v-112`,'#6a4a3c',6);
s+=L('M912 486L1250 78',K,20)+L('M912 486L1250 78','#8a6248',11)+L('M914 480L1248 77','#ffcf8a',2.5,'opacity=".6"');
/* washing machine, left */
s+=E(262,650,178,22,'#000',0,'opacity=".55"');
s+=P('M108 372L142 344H398L380 372Z','#c9d2dc',6)+P('M380 372L398 344V610L380 646Z','#5d6b84',6)+P('M108 372H380V646H108Z','#9aa8bc',6);
s+=P('M108 372H380V424H108Z','#b8c4d2',4)+P('M124 386h78v26h-78z','#4a5670',3)+E(272,398,15,15,'#38405a',4)+L('M272 398l8-10','#eef4ff',3.5)+E(322,398,8,8,'#ff5a6a',3)+E(350,398,8,8,'#38405a',3);
s+=E(244,532,92,92,'#dde5ee',6)+E(244,532,70,70,'#4a5670',5)+E(244,532,58,58,'#10162a',3)+F('M192 548q26-24 54-4t50-8a54 54 0 0 1-104 12z','#6a3f6e')+F('M214 556q30-20 64 2a40 40 0 0 1-64-2z','#3a6f7c')+L('M206 508q12-24 40-28','#cfefff',7,'opacity=".75"')+P('M322 514h16v36h-16z','#7a879e',3);
s+=F('M310 372H380V646H250Q360 600 310 372Z','url(#hw-dk)','opacity=".55"')+L('M108 380V640','#ffb765',3,'opacity=".35"');
s+=P('M166 344q4-40 34-44t40 18q34-12 48 26z','#5a3b92',5)+L('M196 318q16 8 14 26M246 322q-8 10-4 22','#2f1e58',4)+P('M300 286h44v58h-44z','#c4642f',5)+P('M310 268h24v18h-24z','#e6d9b4',4)+P('M306 300h32v26h-32z','#e6d9b4',3);
/* boxes */
const box=(x,y,w,h,c,t)=>P(`M${x} ${y}l18-18h${w}l-18 18z`,t,4.5)+P(`M${x+w} ${y}l18-18v${h}l-18 18z`,'#4a3326',4.5)+P(`M${x} ${y}h${w}v${h}h${-w}z`,c,5)+P(`M${x+w/2-11} ${y}h22v${h*.4}h-22z`,'#d9c795',2.5)+F(`M${x+w*.62} ${y+3}h${w*.36}v${h-6}h${-w*.5}z`,'url(#hw-dk)','opacity=".45"');
s+=E(882,588,110,14,'#000',0,'opacity=".55"')+box(800,510,140,76,'#8a6440','#a8825a')+box(822,450,100,44,'#7a5638','#9a744e');
s+=box(20,596,150,108,'#6f4f34','#8d6b48')+box(46,516,104,64,'#7d5a3a','#9d7a52')+L('M60 520l14 -18M112 596l22-16',K,3);
/* old screen with static, on the small box stack */
s+=E(880,404,130,104,'url(#hw-gb)')+P('M814 360q0-12 14-12h112q14 0 14 12v82q0 12-14 12H828q-14 0-14-12z','#a89a76',6)+P('M954 366l12 8v66l-12 8z','#6e6248',4);
s+=`<g clip-path="url(#hw-scr)"><rect x="832" y="366" width="96" height="72" filter="url(#hw-nz)"/><rect class="hw-band" x="832" y="366" width="96" height="14" fill="#cfefff" opacity=".45"/></g><rect x="832" y="366" width="96" height="72" rx="14" fill="none" stroke="${K}" stroke-width="6"/>`;
s+=E(941,378,6,6,'#38405a',3)+E(941,398,6,6,'#38405a',3)+E(941,432,3.5,3.5,'#8dffa7')+L('M858 348L836 312M900 348l26-42',K,8)+L('M858 348L836 312M900 348l26-42','#b7b2a0',3);
/* cable to the screen, floor drain */
s+=L('M838 444C770 480 800 540 732 512S640 500 570 500',K,9)+L('M838 444C770 480 800 540 732 512S640 500 570 500','#2a1a30',4)+E(700,682,34,9,'#0d0a14',3)+L('M680 682h40M688 677h24M688 687h24','#4a445c',2);
/* hatching, grime, wet drips */
s+=F('M0 0H300L0 260Z','url(#hw-ht)','opacity=".6"')+F('M0 720V540L240 720Z','url(#hw-ht)','opacity=".6"')+F('M0 0L440 170V500L0 720Z','url(#hw-dk)','opacity=".3"')+F('M440 170H530L470 500H440Z','url(#hw-ht)','opacity=".5"')+F('M840 170H760L840 500Z','url(#hw-ht)','opacity=".5"');
for(let i=0;i<60;i++){const x=rr(20,1260),y=rr(60,480);s+=L(`M${x} ${y}l${rr(-2,2)} ${rr(6,30)}`,'#6a86b8',1.2,'opacity=".25"');}
for(let i=0;i<80;i++)s+=E(rr(0,1280),rr(505,715),rr(1,3),1,'#6a6480',0,'opacity=".35"');
/* the cheap camera: cold cast, scanlines, rounded lens with red/blue fringe */
const lens='M120 14Q640-22 1160 14Q1262 26 1268 120Q1296 360 1268 600Q1262 694 1160 706Q640 742 120 706Q18 694 12 600Q-16 360 12 120Q18 26 120 14Z';
s+=`<rect width="1280" height="720" fill="#1d5cff" opacity=".07"/><rect width="1280" height="720" filter="url(#hw-nz)" opacity=".09" style="mix-blend-mode:overlay"/><rect width="1280" height="720" fill="url(#hw-sl)" opacity=".17"/><rect width="1280" height="720" fill="url(#hw-vg)"/>`;
s+=F('M-20-20H1300V740H-20Z'+lens,'#020106','fill-rule="evenodd"')+L(lens,'#ff3ea5',3,'opacity=".45" transform="translate(-3 0)"')+L(lens,'#3fd9ff',3,'opacity=".45" transform="translate(3 0)"')+L(lens,K,9);
s+=E(1210,62,9,9,'#ff4438',3);
return s+'</svg>';
}
