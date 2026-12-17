// Seeded AI-vs-AI snapshot. POOLX="Card A,Card B" forces those cards to status manual (keeps the shop pool of an older build when cards were automated since). Usage: RACE_DIR=<dir> node snapshot.cjs <out.json> [games=20] [firstSeed=1]
// Math.random is replaced by a seeded PRNG (re-seeded per game); the full game log is captured.
const {chromium}=require('/opt/node22/lib/node_modules/playwright');
const fs=require('fs');
const DIR=process.env.RACE_DIR;const out=process.argv[2];const N=+(process.argv[3]||20),S0=+(process.argv[4]||1);
(async()=>{
  const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox','--allow-file-access-from-files']});
  const page=await browser.newPage();const errors=[];
  page.on('pageerror',e=>errors.push('pageerror: '+(e.message||'').slice(0,200)));
  page.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource|favicon/.test(m.text()))errors.push('console: '+m.text().slice(0,200))});
  await page.addInitScript(()=>{let s=1;window.__seed=v=>{s=v>>>0};Math.random=()=>{s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296}});
  await page.goto('file://'+DIR+'/race-prototype.html');
  await page.waitForFunction(()=>typeof newGame==='function'&&typeof simGame==='function');
  const games=[];
  for(let i=0;i<N;i++){
    const seed=S0+i;
    const r=await page.evaluate(async ([seed,POOLX])=>{POOLX.forEach(n=>{const c=CARDS[slug(n)];if(c)c.status='manual'});
      const cap=[];const o=window.log;window.log=function(m){cap.push(m);return o(m)};
      __seed(seed);
      const res=await simGame([makeAI('medium'),makeAI('medium')],'auto');
      window.log=o;
      return {seed,winner:res.winner,hung:!!res.hung,vp:res.players.map(p=>p.vp),round:G.round,log:cap.slice().reverse().reverse()};
    },[seed,(process.env.POOLX||'').split(',').filter(Boolean)]);
    games.push(r);process.stdout.write(`seed ${seed}: winner ${r.winner} vp ${r.vp} round ${r.round} log ${r.log.length}${r.hung?' HUNG':''}\n`);
  }
  fs.writeFileSync(out,JSON.stringify({errors,games}));
  console.log('errors',errors.length,errors.slice(0,5));
  await browser.close();
})().catch(e=>{console.error(e);process.exit(2)});
