// A/B: AI from NEW build vs AI from OLD build, both playing on the NEW build's engine.
// Usage: node ab.cjs <newDir> <oldDir> [games=400] [level=hard]
// The old ai.js is loaded inside a function scope (its game hooks stripped) and the AI entry points are
// dispatched per seat (p.ai.useOld). Seats alternate every game. Prints win% of the NEW AI.
const {chromium}=require('/opt/node22/lib/node_modules/playwright');const fs=require('fs');
const [NEWD,OLDD]=[process.argv[2],process.argv[3]];const N=+(process.argv[4]||400),LV=process.argv[5]||'hard';
(async()=>{
  let old=fs.readFileSync(OLDD+'/ai.js','utf8');
  const a=old.indexOf('/* ---------- hooks into the game'),b=old.indexOf('/* ---------- choices');
  old=old.slice(0,a)+old.slice(b)+'\n;return {aiChoose,aiPickCard,aiPickDistrict,aiWantsActivate,aiStep,makeAI};';
  const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--allow-file-access-from-files']});
  const page=await browser.newPage();const errors=[];
  page.on('pageerror',e=>errors.push((e.message||'').slice(0,200)));
  await page.goto('file://'+NEWD+'/race-prototype.html');
  await page.waitForFunction(()=>typeof newGame==='function'&&typeof simGame==='function');
  await page.evaluate(src=>{
    const OLD=new Function(src.replace(/^"use strict";/,''))();window.__OLD=OLD;
    const NEW={};const idx={aiChoose:0,aiPickCard:0,aiPickDistrict:0,aiWantsActivate:1,aiStep:1};
    for(const f of Object.keys(idx)){NEW[f]=window[f];window[f]=function(...a){const p=a[idx[f]];return ((p&&p.ai&&p.ai.useOld)?OLD:NEW)[f](...a)}}
  },old);
  let nw=0,od=0,dr=0,hung=0;
  for(let i=0;i<N;i++){
    const r=await page.evaluate(async ([i,lv])=>{
      const newSeat=i%2;const mk=(isNew)=>{const a=(isNew?makeAI:__OLD.makeAI)(lv);if(!isNew)a.useOld=true;return a};
      const ais=[0,1].map(s=>mk(s===newSeat));
      const res=await simGame(ais,'auto');
      return {w:res.winner,newSeat,hung:!!res.hung};
    },[i,LV]);
    if(r.hung){hung++;continue}
    if(r.w==null)dr++;else if(r.w===r.newSeat)nw++;else od++;
  }
  const dec=nw+od;
  console.log(`A/B ${LV}: new AI wins ${nw}, old AI wins ${od}, draws/none ${dr}, hung ${hung}; new win% = ${(100*nw/dec).toFixed(1)}% of ${dec} decided; errors ${errors.length}`);
  await browser.close();
})().catch(e=>{console.error(e);process.exit(2)});
