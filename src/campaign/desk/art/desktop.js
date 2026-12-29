// The desktop itself: wallpaper, dock icons, window bar, paper and wood textures, the trash can, portraits in comic ink.
// Art only, ported from the desktop prototype.
function inkFace(uri){
  if(!/^data:image\/svg\+xml;base64,/.test(uri))return uri;
  let t=atob(uri.split(',')[1]).replace(/<metadata>[\s\S]*?<\/metadata>/g,'');
  const bg=t.match(/<rect width="120" height="120" fill="([^"]+)"\/>/);if(!bg)return uri;
  let fig=t.slice(t.indexOf(bg[0])+bg[0].length,t.lastIndexOf('</svg>'));
  fig=fig.replace(/<(path|ellipse|rect|circle)\b([^>]*?)\/>/g,(m,tag,a)=>/stroke=|fill="none"/.test(a)||(tag==='circle'&&+(a.match(/ r="([\d.]+)"/)||[0,9])[1]<4)?m:`<${tag}${a} stroke="#0b0714" stroke-width="1.8" paint-order="stroke"/>`);
  const SH='M70 8C92 24 96 46 80 66C70 80 72 92 84 98C92 106 90 114 90 124H124V8Z';
  const sil=(c,x)=>`<g transform="translate(${x} 0)" filter="url(#${c})"><use href="#f"/></g>`;
  const flood=(id,col,r)=>`<filter id="${id}" x="-20%" y="-20%" width="140%" height="140%"><feMorphology in="SourceAlpha" operator="dilate" radius="${r}" result="d"/><feFlood flood-color="${col}"/><feComposite operator="in" in2="d"/></filter>`;
  const s=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="360" height="360"><defs>
   <pattern id="h" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(22)"><circle cx="2.5" cy="2.5" r="1.35" fill="#0b0714"/></pattern>
   ${flood('ink','#0b0714',2.2)}${flood('m','#ff2d73',2.2)}${flood('c','#2dd7ff',2.2)}${flood('w','#fff',0)}
   <mask id="k" maskUnits="userSpaceOnUse" x="0" y="0" width="120" height="120"><use href="#f" filter="url(#w)"/></mask></defs>
   ${bg[0]}<path d="M0 74L120 26V120H0Z" fill="#2a1450" opacity=".22"/><rect width="120" height="120" fill="url(#h)" opacity=".2"/>
   <g opacity=".85">${sil('m',-2.2)}${sil('c',2.2)}</g>${sil('ink',0)}<g id="f">${fig}</g>
   <g mask="url(#k)"><path d="${SH}" fill="#3c1048" opacity=".38"/><path d="${SH}" fill="url(#h)" opacity=".32"/></g></svg>`;
  return 'data:image/svg+xml,'+encodeURIComponent(s);
}
let seed=7; const R=()=>(seed=(seed*16807)%2147483647)/2147483647, rr=(a,b)=>a+(b-a)*R();
function tex(w,h,fn){const c=document.createElement('canvas');c.width=w;c.height=h;fn(c.getContext('2d'),w,h);return 'url('+c.toDataURL()+')';}
function speck(g,w,h,n,cols,s){for(let i=0;i<n;i++){g.fillStyle=cols[(R()*cols.length)|0];g.fillRect(R()*w,R()*h,rr(.6,s),rr(.6,s));}}
const K='#0b0714';
function paperTex(base,shade){return tex(900,640,(g,w,h)=>{g.fillStyle=base;g.fillRect(0,0,w,h);
  /* two-step flat shadow along the lower right, with a halftone falloff */
  g.fillStyle=shade;g.beginPath();g.moveTo(w,h*.34);g.lineTo(w,h);g.lineTo(w*.12,h);g.quadraticCurveTo(w*.7,h*.88,w,h*.34);g.fill();
  for(let y=4;y<h;y+=9)for(let x=4+((y/9|0)%2)*4.5;x<w;x+=9){const d=(x/w)*.55+(y/h)*.75-.62;if(d<=0)continue;g.fillStyle='rgba(74,40,40,.3)';g.beginPath();g.arc(x,y,Math.min(3,d*6),0,6.3);g.fill();}
  speck(g,w,h,5000,['rgba(80,55,25,.2)','rgba(255,250,225,.3)'],2);
  g.strokeStyle='rgba(74,46,30,.35)';g.lineWidth=1.4;for(let i=0;i<70;i++){const x=R()*w,y=R()*h;g.beginPath();g.moveTo(x,y);g.lineTo(x+rr(-12,12),y+rr(-4,4));g.stroke();}});}
const svgURL=(w,h,inner,fit='')=>`url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" ${fit}>${inner}</svg>`)}")`;
const pat=(id,col,n,r,rot)=>`<pattern id="${id}" width="${n}" height="${n}" patternUnits="userSpaceOnUse" patternTransform="rotate(${rot})"><circle cx="${n/2}" cy="${n/2}" r="${r}" fill="${col}"/></pattern>`;
function deskArt(){
  let g=`<defs>${pat('k',K,9,2.6,20)}${pat('w','#ffb765',10,2.6,15)}<pattern id="h" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(42)"><rect width="2.6" height="9" fill="#0b0714"/></pattern></defs>
   <rect width="1340" height="760" fill="#3d2718"/>`;
  for(const y of [190,372,560])g+=`<path d="M0 ${y}Q420 ${y-7} 760 ${y+2}T1340 ${y-3}" stroke="#0b0714" stroke-width="5" fill="none"/><path d="M0 ${y+6}Q420 ${y-1} 760 ${y+8}T1340 ${y+3}" stroke="#6d4526" stroke-width="3" fill="none"/>`;
  for(let i=0;i<150;i++){const y=rr(34,750),x=rr(-60,1300);g+=`<path d="M${x} ${y}q${rr(30,70)} ${rr(-5,5)} ${rr(70,220)} ${rr(-3,3)}" stroke="${R()<.6?'#1d1009':'#8a5a34'}" stroke-width="${rr(1.5,3.4)}" stroke-linecap="round" fill="none" opacity=".75"/>`;}
  for(const [x,y] of [[250,290],[1010,610],[1180,130]])g+=`<g fill="none" stroke="#1d1009" stroke-width="3.5"><ellipse cx="${x}" cy="${y}" rx="34" ry="13"/><ellipse cx="${x}" cy="${y}" rx="17" ry="6"/></g>`;
  return svgURL(1340,760,g);
}
let textured=false
// the materials, drawn once into CSS variables on the desk
function textures(el){
  const v=el.style
  textures.cache||=[['--wood',deskArt()],['--paper',paperTex('#e3d2a6','#cbb182')],['--manila',paperTex('#c59f60','#a57d48')],['--index',paperTex('#eee2be','#d6c194')]]
  for(const [k,u] of textures.cache)v.setProperty(k,u)
}
const staticURL=(()=>{const c=document.createElement('canvas');c.width=c.height=160;const g=c.getContext('2d'),d=g.createImageData(160,160);for(let i=0;i<d.data.length;i+=4){const v=R()*255;d.data[i]=d.data[i+1]=d.data[i+2]=v;d.data[i+3]=R()<.5?255:0}g.putImageData(d,0,0);return c.toDataURL()})();
function wallArt(){
  let s=`<rect width="1280" height="720" fill="#14192c"/><path d="M0 0H760L300 720H0Z" fill="#171f36"/><path d="M0 720V420Q340 500 640 410T1280 360V720Z" fill="#1d1a36"/>
   <defs>${pat('a','#2f4d68',14,3.6,25)}${pat('b','#4a2d62',11,3,20)}${pat('k',K,9,2.6,20)}</defs>
   <circle cx="640" cy="330" r="420" fill="url(#a)" opacity=".5"/><circle cx="640" cy="330" r="250" fill="#14192c" opacity=".55"/><path d="M0 720V430Q340 510 640 420T1280 370V720Z" fill="url(#b)" opacity=".55"/>`;
  /* a huge worn robot head, stencilled */
  s+=`<g fill="none" stroke="#3f6a86" stroke-width="12" opacity=".34" stroke-linejoin="round" stroke-linecap="round" transform="translate(640 340)"><rect x="-150" y="-110" width="300" height="240" rx="56"/><path d="M0-110V-178M-150-20h-44v70h44M150-20h44v70h-44M-70 70h140"/><circle cx="0" cy="-196" r="20"/><circle cx="-62" cy="-8" r="30"/><circle cx="62" cy="-8" r="30"/></g>`;
  for(let i=0;i<70;i++){const x=rr(0,1280),y=rr(0,720);s+=`<path d="M${x} ${y}l${rr(-40,40)} ${rr(-6,6)}" stroke="${R()<.5?'#6a8cb0':K}" stroke-width="${rr(1,2.4)}" opacity=".3"/>`;}
  for(const [x,y,r] of [[190,540,46],[1080,170,30]])s+=`<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="#7a5a2c" stroke-width="7" opacity=".3"/>`;
  s+=`<path d="M0 0H300L0 250ZM1280 720H960L1280 470Z" fill="url(#k)" opacity=".7"/>`;
  return svgURL(1280,720,s,'preserveAspectRatio="xMidYMid slice"');
}
let wallCache;
const wallpaper=()=>`<div class="kwall" aria-hidden="true"><div class="kwart" style='background-image:${wallCache||(wallCache=wallArt())}'></div>
  <svg class="kwref" viewBox="0 0 400 420" preserveAspectRatio="xMidYMax meet"><path d="M40 420Q50 320 140 296Q92 250 100 170Q84 90 150 66Q170 30 214 46Q262 26 288 74Q330 96 306 176Q310 256 262 296Q354 320 366 420Z" fill="#9fc8e8" opacity=".045"/><g fill="none" stroke="#bfe8ff" stroke-width="7" opacity=".09"><circle cx="162" cy="178" r="36"/><circle cx="248" cy="178" r="36"/><path d="M198 172q7-8 14 0"/></g></svg>
  <div class="kwstatic" style="background-image:url(${staticURL})"></div><div class="kwglare"></div></div>`;
function dockIcon(name){
  const o=`stroke="#0b0714" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"`;
  const art={
   webcam:`<path d="M22 52h20l5 8H17z" fill="#5a5470" ${o}/><path d="M28 44h8v10h-8z" fill="#3a3450" ${o}/><circle cx="32" cy="27" r="22" fill="#c9c0d8" ${o}/><path d="M48 12a22 22 0 0 1-30 33q28-4 30-33z" fill="#7f769a"/><circle cx="32" cy="27" r="13" fill="#17324a" ${o}/><circle cx="32" cy="27" r="6" fill="#3fd9ff"/><circle cx="28" cy="22" r="3.4" fill="#fff"/><circle cx="49" cy="10" r="4.5" fill="#ff4438" ${o}/>`,
   prompt:`<rect x="5" y="9" width="54" height="46" rx="8" fill="#8a7f9c" ${o}/><rect x="11" y="15" width="42" height="34" rx="4" fill="#0c2014" ${o}/><path d="M18 24l9 8-9 8M31 41h14" fill="none" stroke="#8dffa7" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`,
   map:`<path d="M5 14l17-6 20 6 17-6v42l-17 6-20-6-17 6z" fill="#e8d6a4" ${o}/><path d="M22 8v42l20 6V14z" fill="#c9ae74" ${o}/><path d="M11 44q10-14 19-8t15-10" fill="none" stroke="#0b0714" stroke-width="3" stroke-dasharray="5 5"/><circle cx="47" cy="24" r="7.5" fill="#e0353a" ${o}/>`,
   internet:`<circle cx="32" cy="32" r="26" fill="#57b6ee" ${o}/><path d="M50 14a26 26 0 0 1-36 36q36-2 36-36z" fill="#2c6ea8"/><path d="M11 22q10 6 14-2t12-2l-4-10M14 46q10-8 18 0t-2 11M42 30q10-4 14 6-6 12-10 8z" fill="#5fc47c" ${o}/><ellipse cx="32" cy="32" rx="26" ry="26" fill="none" ${o}/><path d="M16 20q4-8 12-10" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>`,
   chat:`<path d="M5 14q0-7 8-7h24q8 0 8 7v14q0 7-8 7H24L11 45l3-10H13q-8 0-8-7z" fill="#ff86a8" ${o}/><path d="M23 33q0-7 8-7h20q8 0 8 7v12q0 7-8 7h-1l3 9-13-9H31q-8 0-8-7z" fill="#8dffa7" ${o}/><path d="M33 39h.1M41 39h.1M49 39h.1" stroke="#0b0714" stroke-width="5.5" stroke-linecap="round"/>`
  }[name];
  return `<svg class="kico" viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">${art||''}</svg>`;
}
export { inkFace, textures, wallpaper, dockIcon }
