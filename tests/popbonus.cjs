#!/usr/bin/env node
// Popularity bonus = NET change, simultaneous changes batched.  Usage: node popbonus.cjs <repoDir>
const fs=require('fs'),path=require('path'),os=require('os');
const {chromium}=require('../cardtests/pw.cjs');
const dir=path.resolve(process.argv[2]||'.');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'popbonus-'));
for(const f of ['engine.js','ai.js','net.js','rl.js'])if(fs.existsSync(path.join(dir,f)))fs.copyFileSync(path.join(dir,f),path.join(tmp,f));
fs.cpSync(path.join(dir,'data'),path.join(tmp,'data'),{recursive:true});
fs.copyFileSync(path.join(dir,'core.js'),path.join(tmp,'core.js'));fs.writeFileSync(path.join(tmp,'race-prototype.html'),require(path.join(__dirname,'../pagebuild.cjs')).buildHtml(dir));
for(const d of ['cards','icons','rl'])if(fs.existsSync(path.join(dir,d)))fs.symlinkSync(path.join(dir,d),path.join(tmp,d),'junction');
(async()=>{
  const b=await chromium.launch();const page=await b.newPage();const errs=[];page.on('pageerror',e=>errs.push(String(e)));
  await page.goto('file://'+path.join(tmp,'race-prototype.html'));
  await page.waitForFunction(()=>typeof newGame==='function'&&typeof mk==='function',null,{timeout:30000});
  // scenario: start pop, list of events; each event = array of pop deltas applied together, then flushPending.
  const run=(start,events)=>page.evaluate(async([start,events])=>{
    window.loop=async function(){};
    newGame(['Me','Opp'],false,{sim:true,pool:'all',ai:[]});
    G.over=false;G.pending=[];G.popQ=[];G.log=[];
    const p=G.players[0];p.pop=start;p.net=0;p.upHit=false;p.downHit=false;p.popDirty=false;p.popStart=start;p.upop=start;
    const id=Object.keys(CARDS).find(k=>CARDS[k].atk!=null&&!CARDS[k].rule?.abilities?.length)||Object.keys(CARDS)[0];
    const c=mk(id,0);c.faceUp=true;G.districts[0].cards=[c];
    window.chooseCard=async(t,f)=>f(c)?c:null;
    const seen=[];
    for(const ev of events){for(const n of ev)addPop(p,n);
      // nothing may be queued before the batch is settled
      seen.push(G.popQ.length);await flushPending()}
    return {votes:c.votes,atk:c.atkMod,up:p.upHit,down:p.downHit,pop:p.pop,queuedMid:seen,log:G.log.filter(l=>/Net popularity/.test(String(l))).map(String)};
  },[start,events]);
  let pass=0,fail=0;const t=(name,r,exp)=>{const ok=r.votes===exp.v&&r.atk===exp.a;ok?pass++:fail++;console.log((ok?'PASS ':'FAIL ')+name+`  votes=${r.votes} atk=${r.atk} (want ${exp.v}/${exp.a})`+(ok?'':'  '+JSON.stringify(r)))};
  t('same reveal +4/-5 (start 2) -> nothing',await run(2,[[4,-5]]),{v:0,a:0});
  t('same reveal -5/+4 order swapped -> nothing',await run(2,[[-5,4]]),{v:0,a:0});
  t('same reveal +3 -> vote only',await run(0,[[1,2]]),{v:1,a:0});
  t('same reveal +5/-3 -> net +2 nothing',await run(0,[[5,-3]]),{v:0,a:0});
  t('+3 then later -6 -> vote then Attack',await run(2,[[3],[-6]]),{v:1,a:1});
  t('-3 -> Attack only',await run(0,[[-1,-2]]),{v:0,a:1});
  t('each bonus once per turn',await run(0,[[3],[3],[-6],[-6]]),{v:1,a:1});
  t('bar end: start 9, +3 -> vote (capped at 10)',await run(9,[[3]]),{v:1,a:0});
  t('bar end: start -9, -3 -> Attack',await run(-9,[[-3]]),{v:0,a:1});
  t('+2 then +1 separate events -> vote',await run(0,[[2],[1]]),{v:1,a:0});
  const r=await run(0,[[3]]);const lg=r.log.some(l=>/Net popularity \+3 this turn.*\+1 vote/.test(l));lg?pass++:fail++;console.log((lg?'PASS ':'FAIL ')+'log line: '+JSON.stringify(r.log));
  const m=(await run(0,[[1,1,1]])).queuedMid[0]===0;m?pass++:fail++;console.log((m?'PASS ':'FAIL ')+'nothing queued before settle');
  if(errs.length){fail++;console.log('FAIL page errors',errs)}
  console.log(`${pass} passed, ${fail} failed`);await b.close();process.exit(fail?1:0);
})();
