#!/usr/bin/env node
// Ghostly Grifter (designer note 2026-12-17): being put into discard does not count as being killed. Usage: node grifter-notkilled.cjs <repoDir>
const fs=require('fs'),path=require('path'),os=require('os');
const {chromium}=require('../cardtests/pw.cjs');
const dir=path.resolve(process.argv[2]||'.');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'grif-'));
for(const f of ['engine.js','ai.js','net.js','rl.js'])if(fs.existsSync(path.join(dir,f)))fs.copyFileSync(path.join(dir,f),path.join(tmp,f));
fs.cpSync(path.join(dir,'data'),path.join(tmp,'data'),{recursive:true});
fs.copyFileSync(path.join(dir,'core.js'),path.join(tmp,'core.js'));fs.writeFileSync(path.join(tmp,'race-prototype.html'),require(path.join(__dirname,'../pagebuild.cjs')).buildHtml(dir));
for(const d of ['cards','icons','rl'])if(fs.existsSync(path.join(dir,d)))fs.symlinkSync(path.join(dir,d),path.join(tmp,d),'junction');
(async()=>{
  const b=await chromium.launch();const page=await b.newPage();const errs=[];page.on('pageerror',e=>errs.push(String(e)));
  await page.goto('file://'+path.join(tmp,'race-prototype.html'));
  await page.waitForFunction(()=>typeof newGame==='function'&&typeof mk==='function',null,{timeout:30000});
  const run=(name,how)=>page.evaluate(async([name,how])=>{
    window.loop=async function(){};
    newGame(['Me','Opp'],false,{sim:true,pool:'all',ai:[]});
    G.over=false;G.pending=[];G.popQ=[];G.log=[];G.phase='Buy';
    const id=Object.keys(CARDS).find(k=>CARDS[k].name===name);
    const c=mk(id,0);c.faceUp=true;G.districts[0].cards=[c];
    let killedEv=0,repl=0;const fe=window.fireEvent;window.fireEvent=function(n,...r){if(n==='killed')killedEv++;return fe.call(this,n,...r)};
    const re=window.replaceEvent;window.replaceEvent=async function(n,...r){if(n==='killOrPurge')repl++;return re.call(this,n,...r)};
    const src=mk(Object.keys(CARDS).find(k=>CARDS[k].name==='Protestor'),1);src.faceUp=true;G.districts[1].cards=[src];const x={p:G.players[1],card:src,did:false};G.actor=1;
    if(how==='kill')await killOrPurge(x,c,'discard');else await sendTo(x,c,'discard',false);
    window.fireEvent=fe;window.replaceEvent=re;
    return {killedEv,repl,inDiscard:G.players[0].discard.includes(c),inPlay:inPlay(c),lastOwner:!!x.lastOwner,pending:G.pending.filter(e=>e.c===c).length};
  },[name,how]);
  let pass=0,fail=0;const t=(l,ok,r)=>{ok?pass++:fail++;console.log((ok?'PASS ':'FAIL ')+l+(ok?'':' '+JSON.stringify(r)))};
  for(const how of ['kill','sendTo']){
    const g=await run('Ghostly Grifter',how);
    t(`Grifter (${how}): ends in discard`,g.inDiscard&&!g.inPlay,g);
    t(`Grifter (${how}): no killed event`,g.killedEv===0,g);
    t(`Grifter (${how}): no killOrPurge replacement, no lastOwner`,g.repl===0&&!g.lastOwner,g);
    t(`Grifter (${how}): its own discard trigger still fires`,g.pending===1,g);
    const u=await run('Protestor',how);
    t(`Control Protestor (${how}): killed event + replacement + lastOwner`,u.killedEv===1&&u.repl===1&&u.lastOwner&&u.inDiscard,u);
  }
  {// ruling 2026-12-21: purged Grifter goes to its owner's discard (its purge trigger still fires, not a kill)
    const r=await page.evaluate(async()=>{window.loop=async function(){};newGame(['Me','Opp'],false,{sim:true,pool:'all',ai:[]});G.over=false;G.pending=[];G.popQ=[];G.log=[];G.phase='Buy';
      const c=mk(Object.keys(CARDS).find(k=>CARDS[k].name==='Ghostly Grifter'),0);c.faceUp=true;G.districts[0].cards=[c];purge(c);
      const pr=mk(Object.keys(CARDS).find(k=>CARDS[k].name==='Protestor'),0);pr.faceUp=true;G.districts[1].cards=[pr];purge(pr);
      return {gDisc:G.players[0].discard.includes(c),gPurged:G.players[0].purged.includes(c),pDisc:G.players[0].discard.includes(pr),pPurged:G.players[0].purged.includes(pr),trig:G.pending.filter(e=>e.c===c).length}});
    t('Grifter purged: ends in discard, not purge pile',r.gDisc&&!r.gPurged,r);
    t('Grifter purged: both its purge and discard triggers queued',r.trig===2,r);
    t('Control Protestor purged: stays purged',r.pPurged&&!r.pDisc,r);
  }
  if(errs.length){console.log('PAGE ERRORS',errs.slice(0,3));fail++}
  console.log(`\n${pass} passed, ${fail} failed`);await b.close();process.exit(fail?1:0);
})();
