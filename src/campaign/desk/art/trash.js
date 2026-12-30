// The trash can seen close, three-quarter view. Art only.
const IK='#0b0714'
const dP=(d,f,w=5,x='')=>`<path d="${d}" fill="${f}" stroke="${w?IK:'none'}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round" ${x}/>`;
const dL=(d,c,w,x='')=>`<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${x}/>`;
const dE=(x,y,rx,ry,f,w=0,a='')=>`<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${f}" ${w?`stroke="${IK}" stroke-width="${w}"`:''} ${a}/>`;
const HT=`<defs><pattern id="kk" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(20)"><circle cx="3.5" cy="3.5" r="2" fill="#07040c"/></pattern></defs>`;
export function trashCan(){
  let n=41;const r=()=>(n=(n*16807)%2147483647)/2147483647;
  const ball=(x,y,k,c='#efe7cc')=>{const p=[];for(let i=0;i<11;i++){const a=i/11*6.283,q=k*(.8+r()*.34);p.push([x+Math.cos(a)*q,y+Math.sin(a)*q*.92]);}
    const d='M'+p.map(a=>a[0].toFixed(0)+' '+a[1].toFixed(0)).join('L')+'Z',m=[x+k*(r()*.3-.15),y+k*(r()*.3-.15)];
    return dE(x+k*.3,y+k*.7,k,k*.4,IK,0,'opacity=".4"')+dP(d,c,6)+dP(`M${m}L${p[1]}L${p[2]}L${p[3]}L${p[4]}Z`,'#8d80a0',0,'opacity=".55"')+dP(`M${m}L${p[2]}L${p[3]}L${p[4]}Z`,'url(#htk)',0,'opacity=".55"')
      +dL(`M${p[6]}L${m}L${p[9]}M${m}L${p[2]}M${m}L${p[4]}`,IK,3.5)+dL(`M${p[7]}L${p[8]}`,'#fff',5);};
  const top='M354 208A286 112 0 0 0 926 208',body='M354 208L438 592A202 76 0 0 0 842 592L926 208A286 112 0 0 1 354 208Z';
  let art=dE(700,622,300,88,'#05030a',0,'opacity=".55"')+dE(640,208,286,112,'#3a4356',8)
   +dP('M372 214Q420 128 640 122Q860 128 908 214Q860 170 640 166Q420 170 372 214Z','#1a1f2c',0)
   +dP('M380 190Q640 60 900 190L880 260Q640 300 400 260Z','url(#htk)',0,'opacity=".6"');
  for(const [x,y,k,c] of [[500,200,62,'#d9cfae'],[760,188,70],[630,176,66,'#e4dabc'],[566,238,70],[708,246,74,'#f6f0dc'],[830,232,52,'#d9cfae'],[446,236,48],[640,292,60,'#f2d95a']])art+=ball(x,y,k,c);
  art+=dP(body,'#6f7a99',9)+dP('M760 312L926 208L842 592Q800 640 740 655Z','#4d5674',0)+dP('M780 310L926 208L842 592L770 650Z','url(#htk)',0,'opacity=".75"');
  for(let i=1;i<10;i++){const a=i/10*3.1416,tx=640-286*Math.cos(a),ty=208+112*Math.sin(a),bx=640-202*Math.cos(a),by=592+76*Math.sin(a);
    art+=dL(`M${tx+(bx-tx)*.09} ${ty+(by-ty)*.09}L${tx+(bx-tx)*.91} ${ty+(by-ty)*.91}`,IK,15)+dL(`M${tx+(bx-tx)*.11+2} ${ty+(by-ty)*.11}L${tx+(bx-tx)*.89+2} ${ty+(by-ty)*.89}`,'#232a3a',7);}
  art+=dP(body,'none',9)+dL('M448 576A194 74 0 0 0 832 576',IK,7)+dL(top,IK,30)+dL(top,'#b4bdd6',17)+dL('M354 208A286 112 0 0 1 926 208',IK,18)+dL('M354 208A286 112 0 0 1 926 208','#8796b0',8)
   +dL('M366 244L440 578','#ffb765',12)+dL('M906 262L834 580','#cfe0ff',7,'opacity=".7"')+dL('M420 272Q470 298 540 310','#fff',6)
   +ball(322,626,52)+ball(958,638,42,'#d9cfae');
  return `<svg viewBox="250 70 780 650" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${HT}${art}</svg>`;
}
